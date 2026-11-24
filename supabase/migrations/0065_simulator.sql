-- The simulator (dashboard → Live → Simulator): rehearse whole sets on the real system (Show flow,
-- overlays, predictions, the road to the Grand Final) and then put the event back exactly as it was.
--
--   sim_start():   copies everything a set changes into sim_state.snapshot (series results, the game
--                  log, drafts, the series timer, polls with their votes and coins, predictor crowns,
--                  the coin race, the run sheet's times, the broadcast state).
--   sim_jump(min): "time passes": every timer, poll and countdown moves that many minutes into the
--                  past, so a game can last 40 minutes in a few seconds.
--   sim_end():     puts all of it back from the snapshot; clips saved during the simulation go.
--
-- User triggers are paused while it copies back or moves times (sim_triggers; foreign keys stay), so
-- restoring doesn't recount scores, pay coins twice or lock predictions. Crew and admins only.

create table if not exists sim_state (
    id          int primary key default 1 check (id = 1),
    started_at  timestamptz,
    started_by  uuid references profiles on delete set null,
    shifted_min int not null default 0,
    snapshot    jsonb
);
insert into sim_state (id) values (1) on conflict (id) do nothing;
alter table sim_state enable row level security;
drop policy if exists "sim: staff read" on sim_state;
create policy "sim: staff read" on sim_state for select to authenticated using (public.is_admin());
revoke all on sim_state from anon;
grant select on sim_state to authenticated;
do $$ begin
    alter publication supabase_realtime add table sim_state;
exception when duplicate_object then null; end $$;

-- Pauses (or resumes) the user triggers on the tables the simulator restores or moves in time. Foreign
-- keys stay checked. Owner-only (it's called from the functions below, which run as the owner).
create or replace function public.sim_triggers(p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare t text;
begin
    foreach t in array array['series', 'series_games', 'series_clock', 'series_drafts', 'polls', 'poll_votes', 'coin_ledger', 'day_awards', 'coin_race', 'hub_state'] loop
        execute format('alter table public.%I %s trigger user', t, case when p_on then 'enable' else 'disable' end);
    end loop;
end $$;
revoke all on function public.sim_triggers(boolean) from public, anon, authenticated;

create or replace function public.sim_start() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    snap jsonb;
begin
    if not public.is_admin() then raise exception 'Only crew and admins can run the simulator' using errcode = '42501'; end if;
    perform pg_advisory_xact_lock(hashtext('los6_sim'));
    if (select started_at from public.sim_state where id = 1) is not null then
        raise exception 'A simulation is already running: end it first' using errcode = '22023';
    end if;
    snap := jsonb_build_object(
        'series',         (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.series x),
        'series_games',   (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.series_games x),
        'series_clock',   (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.series_clock x),
        'series_drafts',  (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.series_drafts x),
        'polls',          (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.polls x),
        'poll_votes',     (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.poll_votes x),
        'coin_ledger',    (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.coin_ledger x),
        'day_awards',     (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.day_awards x),
        'coin_race',      (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.coin_race x),
        'schedule_items', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'day', x.day, 'starts', x.starts, 'ends', x.ends, 'done', x.done)), '[]'::jsonb) from public.schedule_items x),
        'highlights',     (select coalesce(jsonb_agg(x.id), '[]'::jsonb) from public.highlights x),
        'hub_state',      (select h.state from public.hub_state h where h.id = 1)
    );
    update public.sim_state set started_at = now(), started_by = auth.uid(), shifted_min = 0, snapshot = snap where id = 1;
    return jsonb_build_object('series', jsonb_array_length(snap -> 'series'), 'polls', jsonb_array_length(snap -> 'polls'), 'games', jsonb_array_length(snap -> 'series_games'));
end $$;

create or replace function public.sim_end() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    st public.sim_state;
    snap jsonb;
    n_clips int;
begin
    if not (public.is_admin() or coalesce(auth.role(), '') = 'service_role') then raise exception 'Only crew and admins can run the simulator' using errcode = '42501'; end if;
    perform pg_advisory_xact_lock(hashtext('los6_sim'));
    select * into st from public.sim_state where id = 1;
    if st.started_at is null or st.snapshot is null then raise exception 'No simulation is running' using errcode = '22023'; end if;
    snap := st.snapshot;
    perform public.sim_triggers(false);   -- no triggers while copying back (turned on again below)

    delete from public.poll_votes where true;
    delete from public.coin_ledger where true;
    delete from public.day_awards where true;
    delete from public.polls where true;
    delete from public.series_games where true;
    delete from public.series_clock where true;
    delete from public.series_drafts where true;

    -- the series rows stay (casters and clips point at them): their results go back
    update public.series t set status = r.status, score_a = r.score_a, score_b = r.score_b, team_a = r.team_a, team_b = r.team_b,
        starts_at = r.starts_at, updated_at = r.updated_at
    from jsonb_populate_recordset(null::public.series, snap -> 'series') r where t.id = r.id;

    insert into public.series_drafts overriding system value select * from jsonb_populate_recordset(null::public.series_drafts, snap -> 'series_drafts');
    insert into public.series_clock overriding system value select * from jsonb_populate_recordset(null::public.series_clock, snap -> 'series_clock');
    insert into public.series_games overriding system value select * from jsonb_populate_recordset(null::public.series_games, snap -> 'series_games');
    insert into public.polls overriding system value select * from jsonb_populate_recordset(null::public.polls, snap -> 'polls');
    insert into public.poll_votes overriding system value select * from jsonb_populate_recordset(null::public.poll_votes, snap -> 'poll_votes');
    insert into public.coin_ledger overriding system value select * from jsonb_populate_recordset(null::public.coin_ledger, snap -> 'coin_ledger');
    insert into public.day_awards overriding system value select * from jsonb_populate_recordset(null::public.day_awards, snap -> 'day_awards');
    delete from public.coin_race where true;
    insert into public.coin_race overriding system value select * from jsonb_populate_recordset(null::public.coin_race, snap -> 'coin_race');

    update public.schedule_items t set day = (r ->> 'day')::date, starts = (r ->> 'starts')::time, ends = (r ->> 'ends')::time, done = (r ->> 'done')::boolean
    from jsonb_array_elements(snap -> 'schedule_items') r where t.id = (r ->> 'id')::uuid;

    -- clips saved during the simulation go (their files stay on the OBS PC)
    delete from public.highlights h where h.created_at >= st.started_at
        and not (to_jsonb(h.id) <@ coalesce(snap -> 'highlights', '[]'::jsonb));
    get diagnostics n_clips = row_count;

    update public.hub_state set state = snap -> 'hub_state', updated_at = now(), updated_by = auth.uid() where id = 1 and snap ? 'hub_state';
    perform public.sim_triggers(true);
    update public.sim_state set started_at = null, started_by = null, shifted_min = 0, snapshot = null where id = 1;
    return jsonb_build_object('restored', true, 'clips_removed', n_clips, 'minutes_simulated', st.shifted_min);
end $$;

create or replace function public.sim_jump(p_minutes int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    i interval := make_interval(mins => p_minutes);
    ms bigint := p_minutes::bigint * 60000;
begin
    if not public.is_admin() then raise exception 'Only crew and admins can run the simulator' using errcode = '42501'; end if;
    if p_minutes is null or p_minutes < 1 or p_minutes > 24 * 60 then raise exception 'Jump 1 minute to 24 hours' using errcode = '22023'; end if;
    if (select started_at from public.sim_state where id = 1) is null then
        raise exception 'Time only moves in a simulation (Start simulation first)' using errcode = '22023';
    end if;
    perform public.sim_triggers(false);   -- no "game restarted", clamps or prediction locks (on again below)
    update public.series_clock set started_at = started_at - i, ended_at = ended_at - i, updated_at = now() where true;
    update public.polls set created_at = created_at - i, closes_at = closes_at - i where true;
    update public.series_drafts set created_at = created_at - i where true;
    -- the broadcast's own timers (ms timestamps): the countdown, the lower third, the poll and the player card
    update public.hub_state h set state = h.state
        || case when (h.state #>> '{countdown,endsAt}') ~ '^[0-9]+$' then jsonb_build_object('countdown', (h.state -> 'countdown') || jsonb_build_object('endsAt', (h.state #>> '{countdown,endsAt}')::bigint - ms)) else '{}'::jsonb end
        || case when (h.state #>> '{lowerThird,until}') ~ '^[0-9]+$' then jsonb_build_object('lowerThird', (h.state -> 'lowerThird') || jsonb_build_object('until', (h.state #>> '{lowerThird,until}')::bigint - ms)) else '{}'::jsonb end,
        updated_at = now()
    where h.id = 1;
    update public.hub_state h set state = jsonb_set(h.state, '{show,pollUntil}', to_jsonb((h.state #>> '{show,pollUntil}')::bigint - ms))
    where h.id = 1 and (h.state #>> '{show,pollUntil}') ~ '^[0-9]+$';
    update public.hub_state h set state = jsonb_set(h.state, '{show,playerCard,until}', to_jsonb((h.state #>> '{show,playerCard,until}')::bigint - ms))
    where h.id = 1 and (h.state #>> '{show,playerCard,until}') ~ '^[0-9]+$';
    perform public.sim_triggers(true);
    update public.sim_state set shifted_min = shifted_min + p_minutes where id = 1;
    return jsonb_build_object('minutes', p_minutes);
end $$;

revoke all on function public.sim_start() from public, anon;
revoke all on function public.sim_end() from public, anon;
revoke all on function public.sim_jump(int) from public, anon;
grant execute on function public.sim_start() to authenticated;
grant execute on function public.sim_end() to authenticated;
grant execute on function public.sim_jump(int) to authenticated;

-- a stuck simulation can be ended from the server (the service role), e.g. by the test suite
grant execute on function public.sim_end() to service_role;
