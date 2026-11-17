-- 0060: an automation run survives a reload (or a closed tab).
--
-- A run used to live only in the browser tab that claimed it: reloading that tab dropped the rest
-- of its steps, and the row stayed 'running', so the automation couldn't fire again for 6 minutes.
-- Now the run's progress is in the row, and the tab running it keeps a heartbeat:
--   run_tab         which browser tab runs it (an id kept in that tab's sessionStorage)
--   run_heartbeat   refreshed every few seconds by that tab
--   run_event       the event that started it (its {placeholders}), so another tab can carry on
--   run_step        the step it is on (steps before it are done)
--   run_wait_until  the end of the wait it is in
-- A reloaded tab takes its own run back at once (automation_takeover with its old tab id); a run
-- whose heartbeat stopped for 15 s (the tab was closed) is taken over by another open dashboard.
-- With no dashboard open, nothing runs, as before. Every takeover is one atomic update, so only
-- one tab ever carries a run on.

alter table automations add column if not exists run_tab text;
alter table automations add column if not exists run_heartbeat timestamptz;
alter table automations add column if not exists run_event jsonb;
alter table automations add column if not exists run_wait_until timestamptz;

-- A run counts as alive while its tab beats (15 s grace); rows from before this have no heartbeat.
create or replace function public.automation_alive(a public.automations) returns boolean
language sql stable set search_path = '' as $$
    select a.run_status in ('running', 'asking')
       and coalesce(a.run_heartbeat, a.run_started_at, '-infinity'::timestamptz) > now() - interval '15 seconds'
$$;

drop function if exists public.automation_claim(uuid, text);
drop function if exists public.automation_claim(uuid, text, text, jsonb);
create or replace function public.automation_claim(p_id uuid, p_event text, p_tab text default null, p_data jsonb default null) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare test boolean := p_event like 'test:%'; t timestamptz;
begin
    if not public.is_admin() then
        raise exception 'Only the crew can run automations' using errcode = '42501';
    end if;
    update public.automations a set
        last_event = p_event, last_run_at = now(), runs = runs + 1,
        run_status = 'running', run_step = 0, run_note = null, run_by = auth.uid(), run_started_at = now(), run_ended_at = null, cancel_at = null,
        run_tab = p_tab, run_heartbeat = now(), run_event = p_data, run_wait_until = null
    where a.id = p_id
      and (a.enabled or test)
      and not public.automation_alive(a)
      and (test or a.last_run_at is null or a.last_run_at < now() - make_interval(secs => a.cooldown_secs))
      and (a.last_event is distinct from p_event or a.last_run_at < now() - interval '15 seconds')
    returning a.run_started_at into t;
    return t;
end $$;
revoke all on function public.automation_claim(uuid, text, text, jsonb) from public, anon;
grant execute on function public.automation_claim(uuid, text, text, jsonb) to authenticated;

-- Carries on a run from another tab. p_from = the tab id the caller had before reloading: its own
-- run is taken back at once; anyone else's only once its heartbeat has stopped. p_started must be
-- the run the caller saw (so a newer run is never taken). A run that was stopped meanwhile
-- (Stop all, switched off) is marked cancelled instead. Returns the row to carry on with, or null.
create or replace function public.automation_takeover(p_id uuid, p_started timestamptz, p_tab text, p_from text default null)
returns public.automations
language plpgsql security definer set search_path = '' as $$
declare r public.automations;
begin
    if not public.is_admin() then
        raise exception 'Only the crew can run automations' using errcode = '42501';
    end if;
    select * into r from public.automations where id = p_id and run_started_at = p_started for update;
    if r.id is null or r.run_status not in ('running', 'asking') then return null; end if;
    if not ((p_from is not null and r.run_tab = p_from) or not public.automation_alive(r)) then return null; end if;
    if (r.cancel_at is not null and r.cancel_at > r.run_started_at)
       or (not r.enabled and coalesce(r.run_event->>'key', '') not like 'test:%') then
        update public.automations set run_status = 'cancelled', run_step = null, run_note = 'Cancelled', run_ended_at = now(), run_tab = null
        where id = p_id;
        return null;
    end if;
    update public.automations set run_tab = p_tab, run_heartbeat = now(), run_by = auth.uid()
    where id = p_id returning * into r;
    return r;
end $$;
revoke all on function public.automation_takeover(uuid, timestamptz, text, text) from public, anon;
grant execute on function public.automation_takeover(uuid, timestamptz, text, text) to authenticated;
