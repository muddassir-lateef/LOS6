-- Crowd scouting banter, the admin side (0075):
--   scout_state.banter_auto   the crew's switch: off = saves and visits no longer rewrite the banter
--                             (an admin's "Generate now" still does)
--   scout_banter.report       the full report an admin asks for: every team-vs-team matchup and a
--                             report card per player (rarer and bigger, so only on demand)
--   scout_banter.cost_usd     what the last generations cost, for the dashboard

alter table scout_state add column if not exists banter_auto boolean not null default true;
grant update (banter_auto) on scout_state to authenticated;

alter table scout_banter add column if not exists report jsonb;
alter table scout_banter add column if not exists report_at timestamptz;
alter table scout_banter add column if not exists cost_usd numeric(10, 5) not null default 0;
alter table scout_banter add column if not exists runs int not null default 0;

-- claim, now with the switch and an admin's force (the server checks the admin before forcing)
drop function if exists public.scout_banter_claim();
create or replace function public.scout_banter_claim(p_force boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    b public.scout_banter;
    h text := public.scout_banter_hash();
    c uuid := gen_random_uuid();
begin
    select * into b from public.scout_banter where id = 1 for update;
    if not p_force and not coalesce((select banter_auto from public.scout_state where id = 1), true) then return jsonb_build_object('status', 'off', 'hash', h); end if;
    if not p_force and b.hash = h and b.status = 'done' then return jsonb_build_object('status', 'fresh', 'hash', h); end if;
    if b.status = 'running' and b.started_at > now() - interval '3 minutes' then return jsonb_build_object('status', 'busy', 'hash', h); end if;
    update public.scout_banter set status = 'running', claim = c, started_at = now(), error = null where id = 1;
    return jsonb_build_object('status', 'go', 'hash', h, 'claim', c);
end $$;
revoke all on function public.scout_banter_claim(boolean) from public, anon, authenticated;
grant execute on function public.scout_banter_claim(boolean) to service_role;

-- what a generation cost (added up), and the full report
create or replace function public.scout_banter_cost(p_usd numeric) returns void
language sql security definer set search_path = '' as $$
    update public.scout_banter set cost_usd = cost_usd + greatest(0, p_usd), runs = runs + 1 where id = 1;
$$;
revoke all on function public.scout_banter_cost(numeric) from public, anon, authenticated;
grant execute on function public.scout_banter_cost(numeric) to service_role;

create or replace function public.scout_banter_store_report(p_data jsonb) returns void
language sql security definer set search_path = '' as $$
    update public.scout_banter set report = p_data, report_at = now() where id = 1;
$$;
revoke all on function public.scout_banter_store_report(jsonb) from public, anon, authenticated;
grant execute on function public.scout_banter_store_report(jsonb) to service_role;

-- the first generation, done before this migration (2,114 in, 3,244 out at $0.22 / $0.66 per million)
update scout_banter set cost_usd = 0.00261, runs = 1 where id = 1 and runs = 0 and status = 'done';
