-- The simulator's test crowd: test spectators who do what real ones do, through the same functions and
-- rules (each action runs as that person, so every check a real phone meets applies to them too):
--   sim_add_spectators(n)          n new test spectators ("Test fan 12"), signed up for the event
--   sim_crowd_scout(n)             n test spectators fill in Crowd scouting (3-8 players each, near the crowd's view)
--   sim_crowd_fantasy(n)           n test spectators enter the fantasy league (a random legal team each, named)
--   sim_crowd_vote(n, poll, choice, stake)  n test spectators vote on the open polls and stake on the open predictions
--   sim_crowd_caster(n)            n test spectators vote for the best caster
--   sim_crowd()                    what the test crowd has done so far
-- Each one makes the test spectators it's short of first (and opens the fantasy league if it's closed), so
-- "6 fantasy teams" always gives 6. They only work while a simulation runs, and End takes everything back:
-- the test spectators are deleted (their answers, teams, votes, stakes and coins go with them), and the
-- Crowd scouting and fantasy switches go back to how they were. Real people's answers and teams are never
-- touched.

create table if not exists public.sim_people (
    user_id uuid primary key references public.profiles (id) on delete cascade,
    n int not null,
    created_at timestamptz not null default now()
);
alter table public.sim_people enable row level security;
drop policy if exists "sim people: crew" on public.sim_people;
create policy "sim people: crew" on public.sim_people for select to authenticated using (public.is_admin());
grant select on public.sim_people to authenticated;

-- the switches a simulation can change, kept beside the snapshot (not in checkpoints: those leave Crowd
-- scouting and the fantasy league alone, like a tournament reset)
create or replace function public.sim_snap() returns jsonb
language sql security definer set search_path = '' as $$
    select public.snap_take() || jsonb_build_object(
        'fantasy_state', (select jsonb_build_object('open', open, 'prices', prices, 'team_ratings', team_ratings, 'priced_at', priced_at,
                                                    'paid_at', paid_at, 'paid_by_whistle', paid_by_whistle, 'prices_lock_at', prices_lock_at) from public.fantasy_state where id = 1),
        'scout_state', (select jsonb_build_object('open', open) from public.scout_state where id = 1));
$$;
revoke all on function public.sim_snap() from public, anon, authenticated;

-- the test spectators go (everything they did goes with them: cascade)
create or replace function public.sim_people_clear() returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
    delete from auth.users u where u.id in (select user_id from public.sim_people);
    get diagnostics n = row_count;
    delete from public.sim_people where true;
    return n;
end $$;
revoke all on function public.sim_people_clear() from public, anon, authenticated;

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
    perform public.sim_people_clear();   -- anything left from a simulation that didn't end cleanly
    snap := public.sim_snap();
    update public.sim_state set started_at = now(), started_by = auth.uid(), shifted_min = 0, snapshot = snap where id = 1;
    return jsonb_build_object('series', jsonb_array_length(snap -> 'series'), 'polls', jsonb_array_length(snap -> 'polls'), 'games', jsonb_array_length(snap -> 'series_games'));
end $$;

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

-- a rehearsal load starts a simulation with the same snapshot as Start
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
        insert into public.checkpoints (name, note, created_by, during_sim, auto, summary, snapshot)
        select left('Before loading ' || cp.name, 60), 'Saved by itself when a checkpoint was loaded for real: load it to undo that.', auth.uid(), false, true, public.snap_summary(s), s
        from (select public.snap_take() as s) x
        returning id into backup;
    elsif not running then
        perform public.sim_people_clear();
        update public.sim_state set started_at = now(), started_by = auth.uid(), shifted_min = 0, snapshot = public.sim_snap() where id = 1;
        started := true;
    end if;
    perform public.snap_restore(cp.snapshot);
    update public.automations set cancel_at = now() where run_status in ('running', 'asking');
    return jsonb_build_object('mode', p_mode, 'name', cp.name, 'started_sim', started, 'backup', backup);
end $$;

-- ---------------------------------------------------------------- the test crowd

-- crew, and a simulation running
create or replace function public.sim_crowd_check() returns void
language plpgsql security definer set search_path = '' as $$
begin
    if not public.is_admin() then raise exception 'Only crew and admins can run the simulator' using errcode = '42501'; end if;
    if (select started_at from public.sim_state where id = 1) is null then
        raise exception 'Start a simulation first: the test crowd only exists inside one (End removes it)' using errcode = '22023';
    end if;
end $$;
revoke all on function public.sim_crowd_check() from public, anon, authenticated;

-- act as someone (to = null: back to the crew member)
create or replace function public.sim_act_as(p_who uuid, p_back text) returns void
language plpgsql security definer set search_path = '' as $$
begin
    if p_who is null then
        perform set_config('request.jwt.claims', coalesce(p_back, ''), true);
        perform set_config('request.jwt.claim.sub', coalesce(nullif(p_back, '')::jsonb ->> 'sub', ''), true);
    else
        perform set_config('request.jwt.claims', jsonb_build_object('sub', p_who, 'role', 'authenticated')::text, true);
        perform set_config('request.jwt.claim.sub', p_who::text, true);
    end if;
end $$;
revoke all on function public.sim_act_as(uuid, text) from public, anon, authenticated;

create or replace function public.sim_add_spectators(p_n int default 1) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    k int; uid uuid; nm text; made jsonb := '[]'::jsonb;
    names text[] := array['Ali','Sana','Hamza','Ayesha','Bilal','Zara','Usman','Hira','Fahad','Mahnoor','Saad','Iqra','Taha','Noor','Danish','Amna','Rehan','Kinza','Shayan','Maryam'];
begin
    perform public.sim_crowd_check();
    if p_n is null or p_n < 1 or p_n > 50 then raise exception 'Add 1 to 50 test spectators at a time' using errcode = '22023'; end if;
    if (select count(*) from public.sim_people) + p_n > 200 then raise exception 'That''s over 200 test spectators: end the simulation to start again' using errcode = '22023'; end if;
    for i in 1 .. p_n loop
        k := coalesce((select max(n) from public.sim_people), 0) + 1;
        uid := gen_random_uuid();
        nm := 'Test fan ' || names[1 + (k - 1) % array_length(names, 1)] || ' ' || k;
        insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
        values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', 'sim-' || replace(uid::text, '-', '') || '@sim.invalid', '',
                now(), '{"provider":"email","providers":["email"]}'::jsonb, jsonb_build_object('full_name', nm, 'name', nm), now(), now());
        if not exists (select 1 from public.profiles where id = uid) then
            insert into public.profiles (id, display_name, role) values (uid, nm, 'spectator');
        end if;
        update public.profiles set display_name = nm, nickname = nm, role = 'spectator' where id = uid;
        insert into public.sim_people (user_id, n) values (uid, k);
        insert into public.registrations (user_id, attend_as, days) values (uid, 'spectator', '[{"date":"2026-12-17","from":"","to":""}]'::jsonb);
        made := made || to_jsonb(nm);
    end loop;
    return jsonb_build_object('added', p_n, 'names', made, 'total', (select count(*) from public.sim_people));
end $$;

-- test spectators who haven't done something yet (made if there aren't enough)
create or replace function public.sim_people_without(p_n int, p_what text) returns uuid[]
language plpgsql security definer set search_path = '' as $$
declare got uuid[];
begin
    select coalesce(array_agg(user_id order by n), '{}') into got from (
        select sp.user_id, sp.n from public.sim_people sp
        where case p_what
            when 'scout' then not exists (select 1 from public.scout_responses r where r.user_id = sp.user_id)
            when 'fantasy' then not exists (select 1 from public.fantasy_entries e where e.user_id = sp.user_id)
            when 'caster' then not exists (select 1 from public.caster_votes v where v.voter = sp.user_id)
            else true end
        order by sp.n limit p_n) x;
    if cardinality(got) < p_n then
        perform public.sim_add_spectators(p_n - cardinality(got));
        return public.sim_people_without(p_n, p_what);
    end if;
    return got;
end $$;
revoke all on function public.sim_people_without(int, text) from public, anon, authenticated;

create or replace function public.sim_crowd_scout(p_n int default 5) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    back text := current_setting('request.jwt.claims', true);
    who uuid[]; u uuid; base numeric; rs jsonb; done int := 0; crowd jsonb;
    pl record;
begin
    perform public.sim_crowd_check();
    if p_n is null or p_n < 1 or p_n > 50 then raise exception 'Pick 1 to 50 test spectators' using errcode = '22023'; end if;
    if not coalesce((select open from public.scout_state where id = 1), false) then
        raise exception 'Crowd scouting is locked: open it on the Crowd scouting card first' using errcode = '22023';
    end if;
    who := public.sim_people_without(p_n, 'scout');
    crowd := coalesce(public.scout_results() -> 'players', '[]'::jsonb);
    foreach u in array who loop
        rs := '[]'::jsonb;
        for pl in select sp.player_id from public.scout_players() sp order by random() limit 3 + floor(random() * 6)::int loop
            -- near what the crowd already thinks of them (else somewhere 5-8.5), each skill a little different
            base := coalesce((select (c ->> 'overall')::numeric from jsonb_array_elements(crowd) c where c ->> 'id' = pl.player_id::text and c ->> 'overall' is not null), 5 + random() * 3.5);
            rs := rs || jsonb_build_object('player', pl.player_id,
                'strategy', round(least(10, greatest(1, base + (random() - 0.5) * 3))), 'macro', round(least(10, greatest(1, base + (random() - 0.5) * 3))),
                'micro', round(least(10, greatest(1, base + (random() - 0.5) * 3))), 'teamwork', round(least(10, greatest(1, base + (random() - 0.5) * 3))));
        end loop;
        perform public.sim_act_as(u, null);
        perform public.scout_submit('{}', '{}'::jsonb, rs);
        perform public.sim_act_as(null, back);
        done := done + 1;
    end loop;
    return jsonb_build_object('rated', done);
exception when others then
    perform public.sim_act_as(null, back);
    raise;
end $$;

create or replace function public.sim_crowd_fantasy(p_n int default 6) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    back text := current_setting('request.jwt.claims', true);
    who uuid[]; u uuid; st public.fantasy_state; pr jsonb; picks uuid[]; cost int; tries int; done int := 0; opened boolean := false;
    nouns text[] := array['Shaheens','Tigers','Lions','Falcons','Sultans','Warriors','Khans','Knights','Mughals','Pathans'];
    places text[] := array['Lahori','Karachi','Pindi','Multani','Quetta','Peshawari','Sialkot','Faisalabadi','Hyderabadi','Gujranwala'];
begin
    perform public.sim_crowd_check();
    if p_n is null or p_n < 1 or p_n > 50 then raise exception 'Pick 1 to 50 teams' using errcode = '22023'; end if;
    if public.fantasy_locked() then raise exception 'Fantasy teams are locked: the first match has started' using errcode = '22023'; end if;
    select * into st from public.fantasy_state where id = 1;
    if not st.open or st.prices is null then perform public.fantasy_open(true); opened := true; select * into st from public.fantasy_state where id = 1; end if;
    pr := public.fantasy_prices_now();
    if pr is null or jsonb_array_length(pr) = 0 then raise exception 'There are no players to pick yet (publish the teams first)' using errcode = '22023'; end if;
    who := public.sim_people_without(p_n, 'fantasy');
    foreach u in array who loop
        -- a random legal team: one player from each of 3 different teams, within the budget
        tries := 0;
        loop
            tries := tries + 1;
            select array_agg(id), sum(price) into picks, cost from (
                select distinct on (team) (p ->> 'id')::uuid as id, (p ->> 'team')::int as team, (p ->> 'price')::int as price
                from jsonb_array_elements(pr) p order by team, random()) per_team
            where team in (select t from (select distinct (p ->> 'team')::int t from jsonb_array_elements(pr) p) x order by random() limit st.picks);
            exit when cost <= st.budget or tries >= 60;
        end loop;
        if cost > st.budget then   -- the cheapest player of the cheapest teams
            select array_agg(id), sum(price) into picks, cost from (
                select id, price from (select distinct on (team) (p ->> 'id')::uuid id, (p ->> 'team')::int team, (p ->> 'price')::int price
                                       from jsonb_array_elements(pr) p order by team, (p ->> 'price')::int) c order by price limit st.picks) y;
        end if;
        perform public.sim_act_as(u, null);
        perform public.fantasy_submit(picks, picks[1 + floor(random() * cardinality(picks))::int],
            places[1 + floor(random() * 10)::int] || ' ' || nouns[1 + floor(random() * 10)::int] || ' ' || (select n from public.sim_people where user_id = u));
        perform public.sim_act_as(null, back);
        done := done + 1;
    end loop;
    return jsonb_build_object('teams', done, 'opened_league', opened, 'entries', (select count(*) from public.fantasy_entries));
exception when others then
    perform public.sim_act_as(null, back);
    raise;
end $$;

create or replace function public.sim_crowd_vote(p_n int default 10, p_poll uuid default null, p_choice int default null, p_stake text default 'random') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    back text := current_setting('request.jwt.claims', true);
    who uuid[]; u uuid; pl record; ch int; stake int; bal int; votes int := 0; staked int := 0; skipped int := 0; n_polls int;
begin
    perform public.sim_crowd_check();
    if p_n is null or p_n < 1 or p_n > 200 then raise exception 'Pick 1 to 200 test spectators' using errcode = '22023'; end if;
    if p_stake not in ('random', 'small', 'big', 'all-in') then raise exception 'Stake: random, small, big or all-in' using errcode = '22023'; end if;
    select count(*) into n_polls from public.polls p where p.status = 'open' and p.answer is null and (p.closes_at is null or now() < p.closes_at) and (p_poll is null or p.id = p_poll);
    if n_polls = 0 then raise exception 'No poll or prediction is open to vote on: open one first' using errcode = '22023'; end if;
    who := public.sim_people_without(p_n, 'any');
    foreach u in array who loop
        for pl in select p.id, p.kind, jsonb_array_length(p.options) as k from public.polls p
                  where p.status = 'open' and p.answer is null and (p.closes_at is null or now() < p.closes_at) and (p_poll is null or p.id = p_poll) loop
            ch := coalesce(p_choice, floor(random() * pl.k)::int);
            if ch < 0 or ch >= pl.k then raise exception 'That poll has % options (0 to %)', pl.k, pl.k - 1 using errcode = '22023'; end if;
            stake := 0;
            if pl.kind = 'predict' then
                bal := public.coin_balance(u) + coalesce((select v.stake from public.poll_votes v where v.poll_id = pl.id and v.user_id = u), 0);
                stake := case p_stake when 'small' then 10 + 10 * floor(random() * 5)::int
                                      when 'big' then (bal * (0.4 + random() * 0.4))::int / 10 * 10
                                      when 'all-in' then bal / 10 * 10
                                      else (10 + random() * least(bal, 400))::int / 10 * 10 end;
                stake := least(stake, bal / 10 * 10);
                if stake < 10 then skipped := skipped + 1; continue; end if;
            end if;
            perform public.sim_act_as(u, null);
            begin
                insert into public.poll_votes (poll_id, user_id, choice, stake) values (pl.id, u, ch, stake)
                on conflict (poll_id, user_id) do update set choice = excluded.choice, stake = excluded.stake;
                votes := votes + 1; staked := staked + stake;
            exception when others then skipped := skipped + 1;   -- the same rules as a phone: closed, plays in it, not enough coins…
            end;
            perform public.sim_act_as(null, back);
        end loop;
    end loop;
    return jsonb_build_object('votes', votes, 'staked', staked, 'skipped', skipped, 'polls', n_polls);
exception when others then
    perform public.sim_act_as(null, back);
    raise;
end $$;

create or replace function public.sim_crowd_caster(p_n int default 10) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    back text := current_setting('request.jwt.claims', true);
    who uuid[]; u uuid; c uuid; done int := 0;
begin
    perform public.sim_crowd_check();
    if p_n is null or p_n < 1 or p_n > 200 then raise exception 'Pick 1 to 200 test spectators' using errcode = '22023'; end if;
    if (select status from public.caster_award where id = 1) <> 'open' then raise exception 'The best caster vote isn''t open: open it on the casting desk first' using errcode = '22023'; end if;
    if not exists (select 1 from public.series_casters) then raise exception 'Nobody has cast a series yet' using errcode = '22023'; end if;
    who := public.sim_people_without(p_n, 'caster');
    foreach u in array who loop
        select user_id into c from (select distinct user_id from public.series_casters) x order by random() limit 1;
        perform public.sim_act_as(u, null);
        perform public.vote_best_caster(c);
        perform public.sim_act_as(null, back);
        done := done + 1;
    end loop;
    return jsonb_build_object('votes', done);
exception when others then
    perform public.sim_act_as(null, back);
    raise;
end $$;

-- what the test crowd has done so far
create or replace function public.sim_crowd() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
    if not public.is_admin() then raise exception 'Only crew and admins can run the simulator' using errcode = '42501'; end if;
    return jsonb_build_object(
        'people', (select count(*) from public.sim_people),
        'scouted', (select count(*) from public.scout_responses r join public.sim_people s on s.user_id = r.user_id),
        'fantasy', (select count(*) from public.fantasy_entries e join public.sim_people s on s.user_id = e.user_id),
        'votes', (select count(*) from public.poll_votes v join public.sim_people s on s.user_id = v.user_id),
        'staked', (select coalesce(sum(v.stake), 0) from public.poll_votes v join public.sim_people s on s.user_id = v.user_id join public.polls p on p.id = v.poll_id where p.answer is null),
        'caster_votes', (select count(*) from public.caster_votes v join public.sim_people s on s.user_id = v.voter),
        'coins', (select coalesce(sum(public.coin_balance(s.user_id)), 0) from public.sim_people s));
end $$;

do $$
declare f text;
begin
    foreach f in array array['sim_add_spectators(int)', 'sim_crowd_scout(int)', 'sim_crowd_fantasy(int)', 'sim_crowd_vote(int, uuid, int, text)', 'sim_crowd_caster(int)', 'sim_crowd()'] loop
        execute format('revoke all on function public.%s from public, anon', f);
        execute format('grant execute on function public.%s to authenticated', f);
    end loop;
end $$;
