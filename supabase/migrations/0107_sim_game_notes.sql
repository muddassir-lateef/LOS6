-- 0107: the simulator's instant skip (lib/simInstant.ts) writes made-up crew notes on the games it fills in, so a
-- simulation now keeps a copy of the game notes too, and End puts them back exactly (real notes written before Start
-- come back with their authors; the made-up ones go).

create or replace function public.sim_snap() returns jsonb
language sql security definer set search_path = '' as $$
    select public.snap_take() || jsonb_build_object(
        'fantasy_state', (select jsonb_build_object('open', open, 'prices', prices, 'team_ratings', team_ratings, 'priced_at', priced_at,
                                                    'paid_at', paid_at, 'paid_by_whistle', paid_by_whistle, 'prices_lock_at', prices_lock_at) from public.fantasy_state where id = 1),
        'scout_state', (select jsonb_build_object('open', open) from public.scout_state where id = 1),
        'game_notes', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.game_notes x));
$$;
revoke all on function public.sim_snap() from public, anon, authenticated;

create or replace function public.sim_end() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    st public.sim_state;
    n_clips int;
    n_people int;
    fs jsonb; ss jsonb;
begin
    if not (public.is_admin() or coalesce(auth.role(), '') = 'service_role') then raise exception 'Only crew and admins can run the simulator' using errcode = '42501'; end if;
    perform pg_advisory_xact_lock(hashtext('los6_sim'));
    select * into st from public.sim_state where id = 1;
    if st.started_at is null or st.snapshot is null then raise exception 'No simulation is running' using errcode = '22023'; end if;
    perform public.snap_restore(st.snapshot);
    -- the crew's game notes as they were (the instant skip writes made-up ones); the author stamp is paused so the
    -- old authors stay
    if st.snapshot ? 'game_notes' then
        alter table public.game_notes disable trigger game_notes_stamp;
        delete from public.game_notes where true;
        insert into public.game_notes select * from jsonb_populate_recordset(null::public.game_notes, st.snapshot -> 'game_notes');
        alter table public.game_notes enable trigger game_notes_stamp;
    end if;
    -- the test crowd goes, with everything it did
    n_people := public.sim_people_clear();
    -- the Crowd scouting and fantasy switches as they were (fantasy first so scouting's lock trigger sees the
    -- old deadline; again after, as a lock re-freezes the prices)
    fs := st.snapshot -> 'fantasy_state'; ss := st.snapshot -> 'scout_state';
    if fs is not null then
        update public.fantasy_state set open = (fs ->> 'open')::boolean, prices = fs -> 'prices', team_ratings = fs -> 'team_ratings',
            priced_at = (fs ->> 'priced_at')::timestamptz, prices_lock_at = (fs ->> 'prices_lock_at')::timestamptz where id = 1;
    end if;
    if ss is not null then
        begin
            update public.scout_state set open = (ss ->> 'open')::boolean where id = 1;
        exception when others then null;   -- its deadline passed during the simulation: it stays locked
        end;
    end if;
    if fs is not null then
        update public.fantasy_state set prices = fs -> 'prices', team_ratings = fs -> 'team_ratings', priced_at = (fs ->> 'priced_at')::timestamptz,
            paid_at = (fs ->> 'paid_at')::timestamptz, paid_by_whistle = coalesce((fs ->> 'paid_by_whistle')::boolean, false) where id = 1;
    end if;
    -- clips saved during the simulation go (their files stay on the OBS PC)
    delete from public.highlights h where h.created_at >= st.started_at
        and not (to_jsonb(h.id) <@ coalesce(st.snapshot -> 'highlights', '[]'::jsonb));
    get diagnostics n_clips = row_count;
    update public.automations set cancel_at = now() where run_status in ('running', 'asking');
    update public.sim_state set started_at = null, started_by = null, shifted_min = 0, snapshot = null where id = 1;
    return jsonb_build_object('restored', true, 'clips_removed', n_clips, 'minutes_simulated', st.shifted_min, 'test_spectators_removed', n_people);
end $$;


-- a simulation started before this migration has no copy of the notes: the instant skip adds one (the notes as they
-- are now, before it writes any) so End can still put them back
create or replace function public.sim_keep_notes() returns boolean
language plpgsql security definer set search_path = '' as $$
begin
    if not public.is_admin() then raise exception 'Only crew and admins can run the simulator' using errcode = '42501'; end if;
    update public.sim_state set snapshot = snapshot || jsonb_build_object('game_notes',
        (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.game_notes x))
    where id = 1 and started_at is not null and snapshot is not null and not snapshot ? 'game_notes';
    return (select started_at is not null and snapshot ? 'game_notes' from public.sim_state where id = 1);
end $$;
revoke all on function public.sim_keep_notes() from public, anon;
grant execute on function public.sim_keep_notes() to authenticated;
