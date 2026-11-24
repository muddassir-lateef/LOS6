-- Checkpoints (dashboard → Live → Simulator → Checkpoints): save the whole event as it is now under a
-- name ("End of day 1"), and load it back later.
--
--   checkpoint_save(name, note):  copies the same things the simulator copies (series results, the game
--                                 log, drafts, the series timers, polls with their votes and coins,
--                                 predictor crowns, the coin race, the run sheet's times, the broadcast
--                                 state). Crew and admins.
--   checkpoint_load(id, mode):    'sim': as a rehearsal: starts a simulation first (if none is running),
--                                 so End simulation puts today's event back. Crew and admins.
--                                 'real': replaces the event (admins only; refused while a simulation
--                                 runs). A checkpoint of the event as it was is saved first, so loading
--                                 it again undoes the load.
--   checkpoint_delete(id).
--
-- The copy and the copy-back are shared with the simulator (snap_take / snap_restore below), so
-- sim_start and sim_end now use them too. Clips are never deleted by a load (their files stay).

create table if not exists checkpoints (
    id          uuid primary key default gen_random_uuid(),
    name        text not null check (char_length(name) between 1 and 60),
    note        text check (note is null or char_length(note) <= 300),
    created_at  timestamptz not null default now(),
    created_by  uuid references profiles on delete set null,
    -- saved while a simulation was running (its results are simulated)
    during_sim  boolean not null default false,
    -- saved by a load, so that load can be undone
    auto        boolean not null default false,
    summary     jsonb not null default '{}'::jsonb,
    snapshot    jsonb not null
);
create index if not exists checkpoints_created on checkpoints (created_at desc);
alter table checkpoints enable row level security;
drop policy if exists "checkpoints: staff read" on checkpoints;
create policy "checkpoints: staff read" on checkpoints for select to authenticated using (public.is_admin());
revoke all on checkpoints from anon;
grant select on checkpoints to authenticated;
do $$ begin
    alter publication supabase_realtime add table checkpoints;
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------- the copy and the copy-back

create or replace function public.snap_take() returns jsonb
language sql security definer set search_path = '' as $$
    select jsonb_build_object(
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
$$;
revoke all on function public.snap_take() from public, anon, authenticated;

-- Puts a copy back. Clips are left alone (the simulator removes its own after calling this).
create or replace function public.snap_restore(snap jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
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

    update public.hub_state set state = snap -> 'hub_state', updated_at = now(), updated_by = auth.uid() where id = 1 and snap ? 'hub_state';
    perform public.sim_triggers(true);
end $$;
revoke all on function public.snap_restore(jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------- the simulator, on the shared copy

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
    snap := public.snap_take();
    update public.sim_state set started_at = now(), started_by = auth.uid(), shifted_min = 0, snapshot = snap where id = 1;
    return jsonb_build_object('series', jsonb_array_length(snap -> 'series'), 'polls', jsonb_array_length(snap -> 'polls'), 'games', jsonb_array_length(snap -> 'series_games'));
end $$;

create or replace function public.sim_end() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    st public.sim_state;
    n_clips int;
begin
    if not (public.is_admin() or coalesce(auth.role(), '') = 'service_role') then raise exception 'Only crew and admins can run the simulator' using errcode = '42501'; end if;
    perform pg_advisory_xact_lock(hashtext('los6_sim'));
    select * into st from public.sim_state where id = 1;
    if st.started_at is null or st.snapshot is null then raise exception 'No simulation is running' using errcode = '22023'; end if;
    perform public.snap_restore(st.snapshot);
    -- clips saved during the simulation go (their files stay on the OBS PC)
    delete from public.highlights h where h.created_at >= st.started_at
        and not (to_jsonb(h.id) <@ coalesce(st.snapshot -> 'highlights', '[]'::jsonb));
    get diagnostics n_clips = row_count;
    update public.sim_state set started_at = null, started_by = null, shifted_min = 0, snapshot = null where id = 1;
    return jsonb_build_object('restored', true, 'clips_removed', n_clips, 'minutes_simulated', st.shifted_min);
end $$;

-- ---------------------------------------------------------------- checkpoints

create or replace function public.snap_summary(snap jsonb) returns jsonb
language sql immutable set search_path = '' as $$
    select jsonb_build_object(
        'sets_done', (select count(*) from jsonb_array_elements(snap -> 'series') s where s ->> 'status' = 'done'),
        'sets',      jsonb_array_length(snap -> 'series'),
        'live',      (select s ->> 'code' from jsonb_array_elements(snap -> 'series') s where s ->> 'status' = 'live' limit 1),
        'last_done', (select s ->> 'code' from jsonb_array_elements(snap -> 'series') s where s ->> 'status' = 'done' order by (s ->> 'position')::int desc limit 1),
        'games',     (select count(*) from jsonb_array_elements(snap -> 'series_games') g where g ->> 'winner' is not null),
        'polls',     jsonb_array_length(snap -> 'polls'),
        'votes',     jsonb_array_length(snap -> 'poll_votes')
    );
$$;

create or replace function public.checkpoint_save(p_name text, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    snap jsonb;
    cid uuid;
    nm text := btrim(coalesce(p_name, ''));
begin
    if not public.is_admin() then raise exception 'Only crew and admins can save checkpoints' using errcode = '42501'; end if;
    if nm = '' or char_length(nm) > 60 then raise exception 'Give the checkpoint a name (up to 60 characters)' using errcode = '22023'; end if;
    perform pg_advisory_xact_lock(hashtext('los6_sim'));
    snap := public.snap_take();
    insert into public.checkpoints (name, note, created_by, during_sim, summary, snapshot)
    values (nm, nullif(btrim(coalesce(p_note, '')), ''), auth.uid(),
            (select started_at is not null from public.sim_state where id = 1), public.snap_summary(snap), snap)
    returning id into cid;
    return jsonb_build_object('id', cid, 'name', nm);
end $$;

create or replace function public.checkpoint_load(p_id uuid, p_mode text default 'sim') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    cp public.checkpoints;
    running boolean;
    started boolean := false;
    backup uuid;
begin
    if not public.is_admin() then raise exception 'Only crew and admins can load checkpoints' using errcode = '42501'; end if;
    if p_mode not in ('sim', 'real') then raise exception 'Load as sim (a rehearsal) or real' using errcode = '22023'; end if;
    perform pg_advisory_xact_lock(hashtext('los6_sim'));
    select * into cp from public.checkpoints where id = p_id;
    if cp.id is null then raise exception 'No such checkpoint' using errcode = '22023'; end if;
    running := (select started_at is not null from public.sim_state where id = 1);
    if p_mode = 'real' then
        if not public.is_full_admin() then raise exception 'Only admins can load a checkpoint for real (crew can load it as a rehearsal)' using errcode = '42501'; end if;
        if running then raise exception 'A simulation is running: end it first, or load the checkpoint into the simulation' using errcode = '22023'; end if;
        -- the event as it is now, so this load can be undone
        insert into public.checkpoints (name, note, created_by, during_sim, auto, summary, snapshot)
        select left('Before loading ' || cp.name, 60), 'Saved by itself when a checkpoint was loaded for real: load it to undo that.', auth.uid(), false, true, public.snap_summary(s), s
        from (select public.snap_take() as s) x
        returning id into backup;
    elsif not running then
        -- a rehearsal: start a simulation so End puts today's event back
        update public.sim_state set started_at = now(), started_by = auth.uid(), shifted_min = 0, snapshot = public.snap_take() where id = 1;
        started := true;
    end if;
    perform public.snap_restore(cp.snapshot);
    return jsonb_build_object('mode', p_mode, 'name', cp.name, 'started_sim', started, 'backup', backup);
end $$;

create or replace function public.checkpoint_delete(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
    if not public.is_admin() then raise exception 'Only crew and admins can delete checkpoints' using errcode = '42501'; end if;
    delete from public.checkpoints where id = p_id;
end $$;

revoke all on function public.checkpoint_save(text, text) from public, anon;
revoke all on function public.checkpoint_load(uuid, text) from public, anon;
revoke all on function public.checkpoint_delete(uuid) from public, anon;
grant execute on function public.checkpoint_save(text, text) to authenticated, service_role;
grant execute on function public.checkpoint_load(uuid, text) to authenticated;
grant execute on function public.checkpoint_delete(uuid) to authenticated, service_role;
