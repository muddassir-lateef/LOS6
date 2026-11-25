-- Fantasy prices move with Crowd scouting until a price lock (fantasy_state.prices_lock_at), then freeze.
-- While they move, a team that was within the budget when it was saved can end up over it: the board says
-- so for every team (cost, over), the page asks its owner to fix it, and the leaderboard marks it. A team
-- that is over the budget scores nothing until it's fixed (it can be fixed until the first match).
-- No prices_lock_at: the old behaviour (prices frozen when the crew opens the league).

alter table public.fantasy_state add column if not exists prices_lock_at timestamptz;
-- two days from when this went in: Friday 27 November, 11:59 pm Lahore time
update public.fantasy_state set prices_lock_at = '2026-11-27 23:59:00+05' where id = 1 and prices_lock_at is null;

-- are prices still moving?
create or replace function public.fantasy_prices_live() returns boolean
language sql stable security definer set search_path = '' as $$
    select coalesce((select prices_lock_at is not null and now() < prices_lock_at from public.fantasy_state where id = 1), false);
$$;
grant execute on function public.fantasy_prices_live() to anon, authenticated;

-- the crowd's team ratings right now (for upsets)
create or replace function public.fantasy_team_ratings_now() returns jsonb
language sql stable security definer set search_path = '' as $$
    select coalesce((select jsonb_object_agg(t ->> 'team', t -> 'rating') from jsonb_array_elements(public.scout_results() -> 'teams') t), '{}'::jsonb);
$$;
revoke all on function public.fantasy_team_ratings_now() from public, anon;

-- once the price lock has passed, freeze the prices as they are (once; any call after the lock does it)
create or replace function public.fantasy_sync() returns void
language plpgsql security definer set search_path = '' as $$
begin
    update public.fantasy_state set prices = public.fantasy_price_list(), team_ratings = public.fantasy_team_ratings_now(), priced_at = now(), updated_at = now()
    where id = 1 and prices is not null and prices_lock_at is not null and now() >= prices_lock_at and (priced_at is null or priced_at < prices_lock_at);
end $$;
revoke all on function public.fantasy_sync() from public, anon;

-- the prices in force: live while they move, else the frozen ones
create or replace function public.fantasy_prices_now() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare st public.fantasy_state;
begin
    select * into st from public.fantasy_state where id = 1;
    if st.prices is null then return null; end if;
    if public.fantasy_prices_live() then return public.fantasy_price_list(); end if;
    return st.prices;
end $$;
revoke all on function public.fantasy_prices_now() from public, anon;

create or replace function public.fantasy_submit(p_picks uuid[], p_captain uuid, p_name text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
    st public.fantasy_state;
    pr jsonb;
    cost int; teams int; known int;
    paid boolean; coins int := 0;
    nm text := nullif(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), '');
begin
    if me is null then raise exception 'Sign in to pick your fantasy team.'; end if;
    perform public.fantasy_sync();
    select * into st from public.fantasy_state where id = 1;
    if not st.open or st.prices is null then raise exception 'The fantasy league isn''t open.'; end if;
    if public.fantasy_locked() then raise exception 'Teams are locked: the tournament has started.'; end if;
    if p_picks is null or cardinality(p_picks) <> st.picks or (select count(distinct x) from unnest(p_picks) x) <> st.picks then
        raise exception 'Pick % different players.', st.picks;
    end if;
    if p_captain is null or not (p_captain = any (p_picks)) then raise exception 'Your captain must be one of your picks.'; end if;
    pr := public.fantasy_prices_now();
    select count(*), count(distinct (p ->> 'team')), coalesce(sum((p ->> 'price')::int), 0) into known, teams, cost
    from jsonb_array_elements(pr) p where (p ->> 'id')::uuid = any (p_picks);
    if known <> st.picks then raise exception 'Pick from the players on the list.'; end if;
    if teams <> st.picks then raise exception 'One player per team.'; end if;
    if cost > st.budget then raise exception 'That team costs % credits: the budget is %.', cost, st.budget; end if;
    nm := coalesce(nm, (select team_name from public.fantasy_entries where user_id = me));
    if nm is null or char_length(nm) < 2 then raise exception 'Give your team a name.'; end if;
    if char_length(nm) > 30 then raise exception 'Keep the team name to 30 characters.'; end if;

    insert into public.fantasy_entries (user_id, picks, captain, team_name) values (me, p_picks, p_captain, nm)
    on conflict (user_id) do update set picks = excluded.picks, captain = excluded.captain, team_name = excluded.team_name, updated_at = now();

    select exists (select 1 from public.coin_ledger where user_id = me and reason = 'fantasy') into paid;
    if not paid and st.entry_coins > 0 and not public.coins_frozen() then
        insert into public.coin_ledger (user_id, reason, delta) values (me, 'fantasy', st.entry_coins);
        coins := st.entry_coins;
    end if;
    return jsonb_build_object('cost', cost, 'coins', coins, 'paid', paid or coins > 0);
end $$;
revoke all on function public.fantasy_submit(uuid[], uuid, text) from public, anon;
grant execute on function public.fantasy_submit(uuid[], uuid, text) to authenticated;

-- volatile now: the first read after the price lock freezes the prices
create or replace function public.fantasy_board() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
    st public.fantasy_state;
    locked boolean := public.fantasy_locked();
    live boolean;
    pr jsonb; ratings jsonb;
    tp jsonb;
    n int;
begin
    perform public.fantasy_sync();
    select * into st from public.fantasy_state where id = 1;
    live := public.fantasy_prices_live() and st.prices is not null;
    pr := coalesce(case when live then public.fantasy_price_list() else st.prices end, '[]'::jsonb);
    ratings := coalesce(case when live then public.fantasy_team_ratings_now() else st.team_ratings end, '{}'::jsonb);
    select count(*) into n from public.fantasy_entries;
    tp := public.fantasy_team_points(
        (select coalesce(jsonb_agg(jsonb_build_object('team_a', team_a, 'team_b', team_b, 'score_a', score_a, 'score_b', score_b, 'status', status)), '[]'::jsonb)
         from public.series where stage <> 'show' and team_a is not null and team_b is not null and team_a < 100 and team_b < 100),
        ratings);
    return jsonb_build_object(
        'open', st.open, 'locked', locked, 'budget', st.budget, 'picks', st.picks, 'entry_coins', st.entry_coins, 'prizes', to_jsonb(st.prizes),
        'priced_at', st.priced_at, 'paid_at', st.paid_at, 'lock_at', public.fantasy_lock_at(), 'entries', n, 'team_points', tp,
        'prices_live', live, 'prices_lock_at', st.prices_lock_at,
        'prices', coalesce((
            select jsonb_agg(p || jsonb_build_object(
                'owned', (select count(*) from public.fantasy_entries e where (p ->> 'id')::uuid = any (e.picks)),
                'captained', (select count(*) from public.fantasy_entries e where e.captain = (p ->> 'id')::uuid)))
            from jsonb_array_elements(pr) p), '[]'::jsonb),
        'board', coalesce((
            select jsonb_agg(row_to_json(b)::jsonb order by b.over, b.points desc, b.at)
            from (
                select x.*, x.cost > st.budget as over, case when x.cost > st.budget then 0 else x.raw end as points
                from (
                    select e.user_id, coalesce(prf.nickname, prf.display_name, 'Someone') as name, e.team_name, e.created_at as at,
                        (select coalesce(sum((p ->> 'price')::int), 0) from jsonb_array_elements(pr) p where (p ->> 'id')::uuid = any (e.picks))::int as cost,
                        (select coalesce(sum(coalesce((tp -> (p ->> 'team') ->> 'points')::int, 0) * (p ->> 'price')::int * case when (p ->> 'id')::uuid = e.captain then 2 else 1 end), 0)
                         from jsonb_array_elements(pr) p where (p ->> 'id')::uuid = any (e.picks))::int as raw,
                        to_jsonb(e.picks) as picks,
                        e.captain
                    from public.fantasy_entries e left join public.profiles prf on prf.id = e.user_id
                ) x
            ) b), '[]'::jsonb)
    );
end $$;
grant execute on function public.fantasy_board() to anon, authenticated;
