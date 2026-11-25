-- Fantasy league ("Apni Team"): pick 3 players from different teams within a budget, one of them captain
-- (points ×2). Prices come from Crowd scouting (0071): 4 credits for the lowest-rated player up to 12 for the
-- highest, 6 for anyone the crowd hasn't rated; they're frozen when the crew opens the fantasy league, so
-- nobody can make a star cheap through the form afterwards. Picks lock at the first match's scheduled start.
-- Points, the same for every player, from the real results (score from the game log):
--   +3 for every map their team wins, +2 for a series win, +1 more for a 2-0, +3 for beating a team the crowd
--   rated higher (the team ratings frozen with the prices). Everyone in a team scores the same.
-- Indy Coins: 50 for entering (once; survives a tournament reset like the scouting coins, because people
-- enter before the event), and 300 / 200 / 100 for the top 3 when the crew pays out (with undo).
-- Anyone signed in can enter, tournament players included (they may pick themselves). Show matches don't count.

alter table coin_ledger drop constraint if exists coin_ledger_reason_check;
alter table coin_ledger add constraint coin_ledger_reason_check
    check (reason in ('vote', 'stake', 'payout', 'bonus', 'comeback', 'scout', 'fantasy', 'fantasy_prize'));

create table if not exists fantasy_state (
    id            int primary key default 1 check (id = 1),
    open          boolean not null default false,          -- taking entries (until the first match goes live)
    budget        int not null default 24 check (budget between 6 and 60),
    picks         int not null default 3 check (picks between 1 and 6),
    entry_coins   int not null default 50 check (entry_coins between 0 and 1000),
    prizes        int[] not null default '{300,200,100}',
    prices        jsonb,                                    -- frozen: [{ id, team, name, price, rating }]
    team_ratings  jsonb,                                    -- frozen: { "<team>": rating } (for upsets)
    priced_at     timestamptz,
    paid_at       timestamptz,                              -- the top 3 were paid
    updated_at    timestamptz not null default now(),
    updated_by    uuid references profiles on delete set null
);
insert into fantasy_state (id) values (1) on conflict do nothing;
alter table fantasy_state enable row level security;
drop policy if exists "fantasy state: read" on fantasy_state;
create policy "fantasy state: read" on fantasy_state for select using (true);
grant select on fantasy_state to anon, authenticated;

create table if not exists fantasy_entries (
    user_id     uuid primary key references profiles on delete cascade,
    picks       uuid[] not null,
    captain     uuid not null,
    created_at  timestamptz not null default now(),
    updated_at  timestamptz not null default now()
);
alter table fantasy_entries enable row level security;
drop policy if exists "fantasy: own" on fantasy_entries;
create policy "fantasy: own" on fantasy_entries for select to authenticated using (user_id = auth.uid());
revoke all on fantasy_entries from anon, authenticated;
grant select on fantasy_entries to authenticated;

do $$ begin
    alter publication supabase_realtime add table fantasy_state;
exception when duplicate_object then null; end $$;
do $$ begin
    alter publication supabase_realtime add table fantasy_entries;
exception when duplicate_object then null; end $$;

-- locked: from the first tournament match's scheduled start (not when a match is set live: the crew sets
-- matches live while testing before the event, and that mustn't lock anyone out)
create or replace function public.fantasy_locked() returns boolean
language sql stable security definer set search_path = '' as $$
    select coalesce(now() >= (select min(starts_at) from public.series where stage <> 'show' and starts_at is not null), false);
$$;
create or replace function public.fantasy_lock_at() returns timestamptz
language sql stable security definer set search_path = '' as $$
    select min(starts_at) from public.series where stage <> 'show' and starts_at is not null;
$$;
grant execute on function public.fantasy_lock_at() to anon, authenticated;
grant execute on function public.fantasy_locked() to anon, authenticated;

-- the prices from Crowd scouting right now (4 to 12 by overall rating; 6 when unrated)
create or replace function public.fantasy_price_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
    r jsonb := public.scout_results();
    lo numeric; hi numeric;
begin
    select min((p ->> 'overall')::numeric), max((p ->> 'overall')::numeric) into lo, hi
    from jsonb_array_elements(r -> 'players') p where (p ->> 'shown')::boolean and p ->> 'overall' is not null;
    return coalesce((
        select jsonb_agg(jsonb_build_object(
            'id', sp.player_id, 'team', sp.team, 'name', sp.name,
            'rating', case when (x ->> 'shown')::boolean then round((x ->> 'overall')::numeric, 1) end,
            'price', case
                when x is null or not (x ->> 'shown')::boolean or x ->> 'overall' is null then 6
                when hi is null or hi = lo then 8
                else round(4 + 8 * ((x ->> 'overall')::numeric - lo) / (hi - lo))::int end
        ) order by sp.team, sp.name)
        from public.scout_players() sp
        left join lateral (select p from jsonb_array_elements(r -> 'players') p where (p ->> 'id')::uuid = sp.player_id) j(x) on true
    ), '[]'::jsonb);
end $$;
revoke all on function public.fantasy_price_list() from public, anon;
grant execute on function public.fantasy_price_list() to authenticated;

-- crew: open (freezing the prices and team ratings, unless people have already entered) or close
create or replace function public.fantasy_open(p_open boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    st public.fantasy_state;
    entered int;
begin
    if not public.is_admin() then raise exception 'Only the crew can open or close the fantasy league.' using errcode = '42501'; end if;
    select * into st from public.fantasy_state where id = 1 for update;
    select count(*) into entered from public.fantasy_entries;
    if p_open and (st.prices is null or entered = 0) then
        update public.fantasy_state set
            prices = public.fantasy_price_list(),
            team_ratings = coalesce((select jsonb_object_agg(t ->> 'team', t -> 'rating') from jsonb_array_elements(public.scout_results() -> 'teams') t), '{}'::jsonb),
            priced_at = now()
        where id = 1;
    end if;
    update public.fantasy_state set open = p_open, updated_at = now(), updated_by = auth.uid() where id = 1;
    return jsonb_build_object('open', p_open, 'repriced', p_open and (st.prices is null or entered = 0), 'entries', entered);
end $$;
revoke all on function public.fantasy_open(boolean) from public, anon;
grant execute on function public.fantasy_open(boolean) to authenticated;

-- enter or change your team (until the first match goes live)
create or replace function public.fantasy_submit(p_picks uuid[], p_captain uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
    st public.fantasy_state;
    cost int; teams int; known int;
    paid boolean; coins int := 0;
begin
    if me is null then raise exception 'Sign in to pick your fantasy team.'; end if;
    select * into st from public.fantasy_state where id = 1;
    if not st.open or st.prices is null then raise exception 'The fantasy league isn''t open.'; end if;
    if public.fantasy_locked() then raise exception 'Teams are locked: the tournament has started.'; end if;
    if p_picks is null or cardinality(p_picks) <> st.picks or (select count(distinct x) from unnest(p_picks) x) <> st.picks then
        raise exception 'Pick % different players.', st.picks;
    end if;
    if p_captain is null or not (p_captain = any (p_picks)) then raise exception 'Your captain must be one of your picks.'; end if;
    select count(*), count(distinct (p ->> 'team')), coalesce(sum((p ->> 'price')::int), 0) into known, teams, cost
    from jsonb_array_elements(st.prices) p where (p ->> 'id')::uuid = any (p_picks);
    if known <> st.picks then raise exception 'Pick from the players on the list.'; end if;
    if teams <> st.picks then raise exception 'One player per team.'; end if;
    if cost > st.budget then raise exception 'That team costs % credits: the budget is %.', cost, st.budget; end if;

    insert into public.fantasy_entries (user_id, picks, captain) values (me, p_picks, p_captain)
    on conflict (user_id) do update set picks = excluded.picks, captain = excluded.captain, updated_at = now();

    select exists (select 1 from public.coin_ledger where user_id = me and reason = 'fantasy') into paid;
    if not paid and st.entry_coins > 0 and not public.coins_frozen() then
        insert into public.coin_ledger (user_id, reason, delta) values (me, 'fantasy', st.entry_coins);
        coins := st.entry_coins;
    end if;
    return jsonb_build_object('cost', cost, 'coins', coins, 'paid', paid or coins > 0);
end $$;
revoke all on function public.fantasy_submit(uuid[], uuid) from public, anon;
grant execute on function public.fantasy_submit(uuid[], uuid) to authenticated;

-- the scoring, pure (testable on made-up results): each team's points from series rows
-- p_series: [{ team_a, team_b, score_a, score_b, status }]; p_ratings: { "<team>": rating }
create or replace function public.fantasy_team_points(p_series jsonb, p_ratings jsonb) returns jsonb
language sql immutable set search_path = '' as $$
    with s as (
        select (x ->> 'team_a')::int a, (x ->> 'team_b')::int b, coalesce((x ->> 'score_a')::int, 0) sa, coalesce((x ->> 'score_b')::int, 0) sb, x ->> 'status' st
        from jsonb_array_elements(coalesce(p_series, '[]'::jsonb)) x
        where x ->> 'team_a' is not null and x ->> 'team_b' is not null
    ), sides as (
        select a team, b opp, sa mine, sb theirs, st from s
        union all
        select b, a, sb, sa, st from s
    ), pts as (
        select team,
            3 * mine
            + case when st = 'done' and mine > theirs then 2 else 0 end
            + case when st = 'done' and mine > theirs and theirs = 0 then 1 else 0 end
            + case when st = 'done' and mine > theirs
                    and (p_ratings ->> team::text) is not null and (p_ratings ->> opp::text) is not null
                    and (p_ratings ->> team::text)::numeric < (p_ratings ->> opp::text)::numeric then 3 else 0 end
            as p,
            mine, case when st = 'done' and mine > theirs then 1 else 0 end won,
            case when st = 'done' and mine > theirs and (p_ratings ->> team::text)::numeric < (p_ratings ->> opp::text)::numeric then 1 else 0 end upset
        from sides
    )
    select coalesce(jsonb_object_agg(team::text, jsonb_build_object('points', total, 'maps', maps, 'series', won, 'upsets', upsets)), '{}'::jsonb)
    from (select team, sum(p)::int total, sum(mine)::int maps, sum(won)::int won, sum(upset)::int upsets from pts group by team) t;
$$;
grant execute on function public.fantasy_team_points(jsonb, jsonb) to anon, authenticated;

-- everything the page needs: the frozen prices with how many picked each (and how many captained), every
-- entry's points (picks shown once teams lock, or your own), the team points and the state
create or replace function public.fantasy_board() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
    st public.fantasy_state;
    me uuid := auth.uid();
    locked boolean := public.fantasy_locked();
    tp jsonb;
    n int;
begin
    select * into st from public.fantasy_state where id = 1;
    select count(*) into n from public.fantasy_entries;
    tp := public.fantasy_team_points(
        (select coalesce(jsonb_agg(jsonb_build_object('team_a', team_a, 'team_b', team_b, 'score_a', score_a, 'score_b', score_b, 'status', status)), '[]'::jsonb)
         from public.series where stage <> 'show' and team_a is not null and team_b is not null and team_a < 100 and team_b < 100),
        coalesce(st.team_ratings, '{}'::jsonb));
    return jsonb_build_object(
        'open', st.open, 'locked', locked, 'budget', st.budget, 'picks', st.picks, 'entry_coins', st.entry_coins, 'prizes', to_jsonb(st.prizes),
        'priced_at', st.priced_at, 'paid_at', st.paid_at, 'lock_at', public.fantasy_lock_at(), 'entries', n, 'team_points', tp,
        'prices', coalesce((
            select jsonb_agg(p || jsonb_build_object(
                'owned', (select count(*) from public.fantasy_entries e where (p ->> 'id')::uuid = any (e.picks)),
                'captained', (select count(*) from public.fantasy_entries e where e.captain = (p ->> 'id')::uuid)))
            from jsonb_array_elements(coalesce(st.prices, '[]'::jsonb)) p), '[]'::jsonb),
        'board', coalesce((
            select jsonb_agg(row_to_json(b)::jsonb order by b.points desc, b.at)
            from (
                select e.user_id, coalesce(pr.nickname, pr.display_name, 'Someone') as name, e.created_at as at,
                    (select coalesce(sum(coalesce((tp -> (p ->> 'team') ->> 'points')::int, 0) * case when (p ->> 'id')::uuid = e.captain then 2 else 1 end), 0)
                     from jsonb_array_elements(coalesce(st.prices, '[]'::jsonb)) p where (p ->> 'id')::uuid = any (e.picks))::int as points,
                    case when locked or e.user_id = me then to_jsonb(e.picks) end as picks,
                    case when locked or e.user_id = me then e.captain end as captain
                from public.fantasy_entries e left join public.profiles pr on pr.id = e.user_id
            ) b), '[]'::jsonb)
    );
end $$;
grant execute on function public.fantasy_board() to anon, authenticated;

-- crew: pay the top 3 (once; ties go to who entered first), or take it back (undo)
create or replace function public.fantasy_payout(p_undo boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    st public.fantasy_state;
    b jsonb;
    i int := 0;
    paid jsonb := '[]'::jsonb;
    e jsonb;
begin
    if not public.is_admin() then raise exception 'Only the crew can pay the fantasy prizes.' using errcode = '42501'; end if;
    select * into st from public.fantasy_state where id = 1 for update;
    if p_undo then
        delete from public.coin_ledger where reason = 'fantasy_prize';
        update public.fantasy_state set paid_at = null, updated_at = now(), updated_by = auth.uid() where id = 1;
        return jsonb_build_object('undone', true);
    end if;
    if st.paid_at is not null then raise exception 'The fantasy prizes are already paid.'; end if;
    b := public.fantasy_board() -> 'board';
    for e in select * from jsonb_array_elements(b) loop
        i := i + 1;
        exit when i > cardinality(st.prizes);
        if (e ->> 'points')::int > 0 and st.prizes[i] > 0 then
            insert into public.coin_ledger (user_id, reason, delta) values ((e ->> 'user_id')::uuid, 'fantasy_prize', st.prizes[i]);
            paid := paid || jsonb_build_object('name', e ->> 'name', 'coins', st.prizes[i], 'points', (e ->> 'points')::int);
        end if;
    end loop;
    update public.fantasy_state set paid_at = now(), updated_at = now(), updated_by = auth.uid() where id = 1;
    return jsonb_build_object('paid', paid);
end $$;
revoke all on function public.fantasy_payout(boolean) from public, anon;
grant execute on function public.fantasy_payout(boolean) to authenticated;

-- a tournament reset or a checkpoint load keeps the fantasy entry coins (people enter before the event),
-- like the scouting ones; the prizes go with everything else

CREATE OR REPLACE FUNCTION public.reset_tournament(p_confirm text, p_clips boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
    n_series int; n_polls int; n_drafts int; n_clips int := 0;
begin
    if not public.is_full_admin() then
        raise exception 'Only admins can reset the tournament' using errcode = '42501';
    end if;
    if p_confirm is distinct from 'RESET' then
        raise exception 'Type RESET to confirm' using errcode = '22023';
    end if;
    perform set_config('los6.resetting', 'on', true);       -- lets settled predictions and frozen coins go (0054)

    delete from public.series_clock where true;             -- before the series update, so its trigger has nothing to end
    update public.series set
        status = 'upcoming', score_a = 0, score_b = 0,
        team_a = case when seed_a is not null then null else team_a end,
        team_b = case when seed_b is not null then null else team_b end,
        updated_at = now()
    where true;
    get diagnostics n_series = row_count;

    delete from public.polls where true;                    -- votes and their coins go with them (cascade)
    get diagnostics n_polls = row_count;
    delete from public.coin_ledger where reason not in ('scout', 'fantasy'); -- anything left (bonuses): everyone back to 1,000, but the

    -- the fantasy prizes' mark follows the prize coins (0079)
    update public.fantasy_state set paid_at = case when exists (select 1 from public.coin_ledger where reason = 'fantasy_prize') then coalesce(paid_at, now()) end where id = 1;
                                                            -- scouting report's coins stay (0072: people fill it in before the event)
    delete from public.day_awards where true;               -- predictor of the day crowns (0046)
    update public.coin_race set frozen_at = null, frozen_by = null, champion_user = null, champion_name = null, champion_coins = null where id = 1;   -- the coin race starts again (0054)
    delete from public.coin_ineligible where true;          -- exclusions from a test run don't carry over
    delete from public.caster_votes where true;             -- best caster vote (0055)
    delete from public.prize_awards where true;             -- prize ceremony (0057)
    delete from public.prize_spins where true;
    update public.caster_award set status = 'closed', updated_at = now() where id = 1;
    delete from public.series_games where true;             -- the game log (maps, civs, who played what)
    delete from public.series_drafts where true;
    get diagnostics n_drafts = row_count;
    delete from public.series_clock where true;             -- (deleting drafts never adds rows; this is belt and braces)
    delete from public.assistant_usage where true;
    if p_clips then
        delete from public.highlights where true;
        get diagnostics n_clips = row_count;
    end if;

    -- broadcast screen state back to its defaults; the crew's settings stay
    update public.hub_state h set
        state = jsonb_strip_nulls(jsonb_build_object(
            'timing', h.state -> 'timing',
            'casters', h.state -> 'casters',
            'tv', jsonb_build_object('message', '', 'pin', null, 'off', coalesce(h.state -> 'tv' -> 'off', '[]'::jsonb)),
            'show', jsonb_build_object('standingsView', 'table', 'poll', null, 'pollUntil', null, 'champion', null, 'clock', h.state -> 'show' -> 'clock', 'look', h.state -> 'show' -> 'look')
        )) || jsonb_build_object('tv', jsonb_build_object('message', '', 'pin', null, 'off', coalesce(h.state -> 'tv' -> 'off', '[]'::jsonb))),
        updated_at = now(),
        updated_by = auth.uid()
    where h.id = 1;

    return jsonb_build_object('series', n_series, 'polls', n_polls, 'drafts', n_drafts, 'clips', n_clips);
end $function$;

CREATE OR REPLACE FUNCTION public.snap_restore(snap jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
    perform public.sim_triggers(false);   -- no triggers while copying back (turned on again below)

    delete from public.poll_votes where true;
    delete from public.coin_ledger where reason not in ('scout', 'fantasy');   -- scouting report coins stay (0072)
    delete from public.day_awards where true;
    delete from public.polls where true;
    delete from public.series_games where true;
    delete from public.series_clock where true;
    delete from public.series_drafts where true;

    -- the series rows stay (casters and clips point at them): their results go back
    update public.series t set status = r.status, score_a = r.score_a, score_b = r.score_b, team_a = r.team_a, team_b = r.team_b,
        starts_at = r.starts_at, updated_at = r.updated_at
    from jsonb_populate_recordset(null::public.series, snap -> 'series') r where t.id = r.id;

    -- scratch copies
    drop table if exists pg_temp.snap_drafts, pg_temp.snap_clock, pg_temp.snap_games, pg_temp.snap_polls, pg_temp.snap_votes, pg_temp.snap_ledger, pg_temp.snap_awards, pg_temp.snap_race;
    create temp table snap_drafts on commit drop as select * from jsonb_populate_recordset(null::public.series_drafts, coalesce(snap -> 'series_drafts', '[]'));
    create temp table snap_clock  on commit drop as select * from jsonb_populate_recordset(null::public.series_clock,  coalesce(snap -> 'series_clock', '[]'));
    create temp table snap_games  on commit drop as select * from jsonb_populate_recordset(null::public.series_games,  coalesce(snap -> 'series_games', '[]'));
    create temp table snap_polls  on commit drop as select * from jsonb_populate_recordset(null::public.polls,         coalesce(snap -> 'polls', '[]'));
    create temp table snap_votes  on commit drop as select * from jsonb_populate_recordset(null::public.poll_votes,    coalesce(snap -> 'poll_votes', '[]'));
    create temp table snap_ledger on commit drop as select * from jsonb_populate_recordset(null::public.coin_ledger,   coalesce(snap -> 'coin_ledger', '[]'));
    create temp table snap_awards on commit drop as select * from jsonb_populate_recordset(null::public.day_awards,    coalesce(snap -> 'day_awards', '[]'));
    create temp table snap_race   on commit drop as select * from jsonb_populate_recordset(null::public.coin_race,     coalesce(snap -> 'coin_race', '[]'));

    -- a set that's gone: its drafts, timers and games go (cascade); its polls stay, without the set (set null)
    delete from pg_temp.snap_drafts r where not exists (select 1 from public.series s where s.id = r.series_id);
    delete from pg_temp.snap_clock  r where not exists (select 1 from public.series s where s.id = r.series_id);
    delete from pg_temp.snap_games  r where not exists (select 1 from public.series s where s.id = r.series_id);
    update pg_temp.snap_polls r set series_id = null where r.series_id is not null and not exists (select 1 from public.series s where s.id = r.series_id);
    -- a person who's gone: their votes, coins and crowns go (cascade); "who did it" is emptied (set null)
    delete from pg_temp.snap_votes  r where not exists (select 1 from public.profiles p where p.id = r.user_id);
    delete from pg_temp.snap_ledger r where not exists (select 1 from public.profiles p where p.id = r.user_id);
    delete from pg_temp.snap_awards r where not exists (select 1 from public.profiles p where p.id = r.user_id);
    update pg_temp.snap_drafts r set created_by = null where r.created_by is not null and not exists (select 1 from public.profiles p where p.id = r.created_by);
    update pg_temp.snap_clock  r set updated_by = null where r.updated_by is not null and not exists (select 1 from public.profiles p where p.id = r.updated_by);
    update pg_temp.snap_games  r set updated_by = null where r.updated_by is not null and not exists (select 1 from public.profiles p where p.id = r.updated_by);
    update pg_temp.snap_awards r set created_by = null where r.created_by is not null and not exists (select 1 from public.profiles p where p.id = r.created_by);
    update pg_temp.snap_race   r set champion_user = null where r.champion_user is not null and not exists (select 1 from public.profiles p where p.id = r.champion_user);
    update pg_temp.snap_race   r set frozen_by = null where r.frozen_by is not null and not exists (select 1 from public.profiles p where p.id = r.frozen_by);
    -- a poll left out: its votes and coins go with it (cascade)
    delete from pg_temp.snap_votes  r where not exists (select 1 from pg_temp.snap_polls p where p.id = r.poll_id);
    delete from pg_temp.snap_ledger r where r.poll_id is not null and not exists (select 1 from pg_temp.snap_polls p where p.id = r.poll_id);
    -- a coin entry left out: the crown that pointed at it keeps its place, without it (set null)
    update pg_temp.snap_awards r set ledger_id = null where r.ledger_id is not null and not exists (select 1 from pg_temp.snap_ledger l where l.id = r.ledger_id);

    insert into public.series_drafts overriding system value select * from pg_temp.snap_drafts;
    insert into public.series_clock  overriding system value select * from pg_temp.snap_clock;
    insert into public.series_games  overriding system value select * from pg_temp.snap_games;
    insert into public.polls         overriding system value select * from pg_temp.snap_polls;
    insert into public.poll_votes    overriding system value select * from pg_temp.snap_votes;
    insert into public.coin_ledger   overriding system value select * from pg_temp.snap_ledger where reason not in ('scout', 'fantasy');

    -- the fantasy prizes' mark follows the prize coins (0079)
    update public.fantasy_state set paid_at = case when exists (select 1 from public.coin_ledger where reason = 'fantasy_prize') then coalesce(paid_at, now()) end where id = 1;
    insert into public.day_awards    overriding system value select * from pg_temp.snap_awards;
    delete from public.coin_race where true;
    insert into public.coin_race     overriding system value select * from pg_temp.snap_race;

    update public.schedule_items t set day = (r ->> 'day')::date, starts = (r ->> 'starts')::time, ends = (r ->> 'ends')::time, done = (r ->> 'done')::boolean
    from jsonb_array_elements(snap -> 'schedule_items') r where t.id = (r ->> 'id')::uuid;

    update public.hub_state set state = snap -> 'hub_state', updated_at = now(), updated_by = auth.uid() where id = 1 and snap ? 'hub_state';
    perform public.sim_triggers(true);
end $function$;
