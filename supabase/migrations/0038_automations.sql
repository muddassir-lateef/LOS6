-- Automations: "when this happens → do these steps", made by the crew (or Copilot,
-- after an Allow) and run by the dashboard (apps/hub/src/lib/automations.ts).
-- They only run while a dashboard is open; there's no server job.
--   automation_claim()      every open dashboard sees an event; the first to claim it
--                           runs it, so a recipe fires once however many tabs are open
--   automations_stop_all()  switches every automation off and cancels anything running
-- Limits: 10 automations, 10 steps each, 5–600 s before one can run again.

create table if not exists automations (
    id              uuid primary key default gen_random_uuid(),
    name            text not null check (char_length(name) between 1 and 60),
    enabled         boolean not null default false,
    trigger         jsonb not null check (jsonb_typeof(trigger) = 'object'),
    steps           jsonb not null check (jsonb_typeof(steps) = 'array' and jsonb_array_length(steps) between 1 and 10),
    cooldown_secs   int not null default 10 check (cooldown_secs between 5 and 600),
    created_by      uuid default auth.uid() references profiles on delete set null,
    created_at      timestamptz not null default now(),
    updated_at      timestamptz not null default now(),
    -- the last run (shown live on every dashboard)
    last_event      text,
    last_run_at     timestamptz,
    runs            int not null default 0,
    run_status      text not null default 'idle' check (run_status in ('idle', 'running', 'asking', 'done', 'failed', 'cancelled')),
    run_step        int,
    run_note        text,
    run_by          uuid references profiles on delete set null,
    run_started_at  timestamptz,
    run_ended_at    timestamptz,
    cancel_at       timestamptz
);
alter table automations enable row level security;
drop policy if exists "automations: staff" on automations;
create policy "automations: staff" on automations for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on automations from anon, authenticated;
grant select, insert, update, delete on automations to authenticated;

create or replace function public.automations_cap() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    if (select count(*) from public.automations) >= 10 then
        raise exception 'There are already 10 automations. Delete one you don''t need first.' using errcode = '54000';
    end if;
    return new;
end $$;
drop trigger if exists automations_cap on automations;
create trigger automations_cap before insert on automations for each row execute function public.automations_cap();

-- One dashboard wins each event. A test run (p_event 'test:…') works while switched off
-- and skips the wait, but never while the same automation is already running.
-- Returns the run's start time (the runner compares cancel_at to it), or null if not claimed.
drop function if exists public.automation_claim(uuid, text);
create or replace function public.automation_claim(p_id uuid, p_event text) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare test boolean := p_event like 'test:%'; t timestamptz;
begin
    if not public.is_admin() then
        raise exception 'Only the crew can run automations' using errcode = '42501';
    end if;
    update public.automations set
        last_event = p_event, last_run_at = now(), runs = runs + 1,
        run_status = 'running', run_step = 0, run_note = null, run_by = auth.uid(), run_started_at = now(), run_ended_at = null, cancel_at = null
    where id = p_id
      and (enabled or test)
      and (run_status not in ('running', 'asking') or run_started_at < now() - interval '6 minutes')
      and (test or last_run_at is null or last_run_at < now() - make_interval(secs => cooldown_secs))
      and (last_event is distinct from p_event or last_run_at < now() - interval '15 seconds')
    returning run_started_at into t;
    return t;
end $$;
revoke all on function public.automation_claim(uuid, text) from public, anon;
grant execute on function public.automation_claim(uuid, text) to authenticated;

create or replace function public.automations_stop_all() returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
    if not public.is_admin() then
        raise exception 'Only the crew can stop automations' using errcode = '42501';
    end if;
    update public.automations set enabled = false, cancel_at = now(), updated_at = now() where true;
    get diagnostics n = row_count;
    return n;
end $$;
revoke all on function public.automations_stop_all() from public, anon;
grant execute on function public.automations_stop_all() to authenticated;

do $$ begin
    alter publication supabase_realtime add table automations;
exception when duplicate_object then null; end $$;
