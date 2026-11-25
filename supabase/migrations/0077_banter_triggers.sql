-- Crowd scouting banter: what makes it rewrite itself (on top of 0075/0076).
--   scout_banter.pending          something worth new jabs happened since the last generation
--   scout_state.banter_on_edits   the crew's second switch: off (default) = only a person's FIRST
--                                 submission asks for new jabs; on = their later edits do too
-- A new captain or a finished series also asks. The switch banter_auto (0076) still stops all of it,
-- and an admin's "Generate now" ignores both.

alter table scout_state add column if not exists banter_on_edits boolean not null default false;
grant update (banter_on_edits) on scout_state to authenticated;

alter table scout_banter add column if not exists pending boolean not null default false;

create or replace function public.scout_banter_want() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    -- (nested ifs: plpgsql doesn't promise to skip the second half of an "and", and other tables' rows
    -- have no status or score)
    if tg_op = 'UPDATE' then
        if tg_table_name = 'scout_responses' then
            if not coalesce((select banter_on_edits from public.scout_state where id = 1), false) then return null; end if;
        elsif tg_table_name = 'series' then
            if new.status is not distinct from old.status and new.score_a = old.score_a and new.score_b = old.score_b then return null; end if;
        end if;
    end if;
    update public.scout_banter set pending = true where id = 1 and not pending;
    return null;
end $$;

drop trigger if exists scout_banter_want on public.scout_responses;
create trigger scout_banter_want after insert or update on public.scout_responses
    for each row execute function public.scout_banter_want();
drop trigger if exists scout_banter_want on public.team_captains;
create trigger scout_banter_want after insert or update or delete on public.team_captains
    for each statement execute function public.scout_banter_want();
drop trigger if exists scout_banter_want on public.series;
create trigger scout_banter_want after update on public.series
    for each row execute function public.scout_banter_want();

-- claim: an automatic request only goes when something is pending (and the switch is on); taking the
-- claim clears pending, a failed run sets it again so the next visit retries
create or replace function public.scout_banter_claim(p_force boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    b public.scout_banter;
    h text := public.scout_banter_hash();
    c uuid := gen_random_uuid();
begin
    select * into b from public.scout_banter where id = 1 for update;
    if not p_force and not coalesce((select banter_auto from public.scout_state where id = 1), true) then return jsonb_build_object('status', 'off', 'hash', h); end if;
    if not p_force and not b.pending and b.status <> 'failed' and b.data is not null then return jsonb_build_object('status', 'fresh', 'hash', h); end if;
    if b.status = 'running' and b.started_at > now() - interval '3 minutes' then return jsonb_build_object('status', 'busy', 'hash', h); end if;
    update public.scout_banter set status = 'running', claim = c, started_at = now(), error = null, pending = false where id = 1;
    return jsonb_build_object('status', 'go', 'hash', h, 'claim', c);
end $$;
revoke all on function public.scout_banter_claim(boolean) from public, anon, authenticated;
grant execute on function public.scout_banter_claim(boolean) to service_role;
