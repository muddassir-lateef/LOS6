-- The Crowd Scouting Report, simpler (0071 → 0073): no tiers and no team order any more. People pick
-- the players they know, then place them on one line per skill (Strategy, Macro, Micro, Teamwork),
-- weaker to stronger: where a player sits is the rating, the gap between two players is how much
-- better one is. So a rating is any point from 1 to 10 (one decimal), not just whole numbers.
-- The crowd's team order comes from its players: each team's average overall rating.
-- Coins: once, for at least 3 players placed on every line. Answers sent before this stay as they are.

alter table scout_ratings alter column strategy type numeric(3,1) using strategy::numeric(3,1);
alter table scout_ratings alter column macro    type numeric(3,1) using macro::numeric(3,1);
alter table scout_ratings alter column micro    type numeric(3,1) using micro::numeric(3,1);
alter table scout_ratings alter column teamwork type numeric(3,1) using teamwork::numeric(3,1);

create or replace function public.scout_submit(p_team_order int[], p_tiers jsonb, p_ratings jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
    st public.scout_state;
    rated int;
    paid boolean;
    coins int := 0;
begin
    if me is null then raise exception 'Sign in to fill in the scouting report.'; end if;
    select * into st from public.scout_state where id = 1;
    if not coalesce(st.open, false) then raise exception 'The scouting report is locked.'; end if;

    insert into public.scout_responses (user_id, team_order, tiers, is_player, submitted_at, updated_at)
    values (me, '{}', '{}'::jsonb, exists (select 1 from public.scout_players() sp where sp.player_id = me), now(), now())
    on conflict (user_id) do update set team_order = '{}', tiers = '{}'::jsonb, is_player = excluded.is_player, updated_at = now();

    delete from public.scout_ratings where user_id = me;
    insert into public.scout_ratings (user_id, player_id, strategy, macro, micro, teamwork)
    select me, (r ->> 'player')::uuid,
        round(least(10, greatest(1, (r ->> 'strategy')::numeric)), 1), round(least(10, greatest(1, (r ->> 'macro')::numeric)), 1),
        round(least(10, greatest(1, (r ->> 'micro')::numeric)), 1), round(least(10, greatest(1, (r ->> 'teamwork')::numeric)), 1)
    from jsonb_array_elements(coalesce(p_ratings, '[]'::jsonb)) r
    where (r ->> 'player') <> me::text
      and exists (select 1 from public.scout_players() sp where sp.player_id::text = (r ->> 'player'))
    on conflict do nothing;

    select count(*) into rated from public.scout_ratings where user_id = me;
    select exists (select 1 from public.coin_ledger where user_id = me and reason = 'scout') into paid;
    if not paid and rated >= 3 and st.coins > 0 and not public.coins_frozen() then
        insert into public.coin_ledger (user_id, reason, delta) values (me, 'scout', st.coins);
        coins := st.coins;
    end if;
    update public.scout_state set answers_at = now() where id = 1;
    return jsonb_build_object('rated', rated, 'coins', coins, 'paid', paid or coins > 0, 'needs', case when paid or coins > 0 or rated >= 3 then null else 'players' end);
end $$;
revoke all on function public.scout_submit(int[], jsonb, jsonb) from public, anon;
grant execute on function public.scout_submit(int[], jsonb, jsonb) to authenticated;

-- the totals: per player as before (without tiers); per team, the average overall of its players
-- who have enough ratings to show (rating), and how many of them that is
create or replace function public.scout_results() returns jsonb
language sql stable security definer set search_path = '' as $$
    with st as (select * from public.scout_state where id = 1),
    sp as (select * from public.scout_players()),
    r as (
        select sr.*, coalesce(resp.is_player, false) as by_player, (sr.strategy + sr.macro + sr.micro + sr.teamwork) / 4.0 as overall
        from public.scout_ratings sr left join public.scout_responses resp on resp.user_id = sr.user_id
    ),
    pl as (
        select sp.player_id, sp.team, sp.name,
            count(r.*)::int as n,
            count(r.*) filter (where not r.by_player)::int as n_crowd,
            count(r.*) filter (where r.by_player)::int as n_players,
            round(avg(r.strategy), 1) as strategy, round(avg(r.macro), 1) as macro, round(avg(r.micro), 1) as micro, round(avg(r.teamwork), 1) as teamwork,
            round(avg(r.overall), 2) as overall,
            round(coalesce(stddev_pop(r.overall), 0), 2) as split,
            round(avg(r.overall) filter (where not r.by_player), 2) as crowd_overall,
            round(avg(r.overall) filter (where r.by_player), 2) as players_overall
        from sp left join r on r.player_id = sp.player_id
        group by sp.player_id, sp.team, sp.name
    ),
    tm as (
        select team, count(*)::int as n, round(avg(overall), 2) as rating
        from pl where n >= (select min_ratings from st)
        group by team
    )
    select jsonb_build_object(
        'open', (select open from st),
        'coins', (select coins from st),
        'min', (select min_ratings from st),
        'respondents', (select count(distinct user_id) from public.scout_ratings)::int,
        'by_players', (select count(*) from public.scout_responses resp where resp.is_player and exists (select 1 from public.scout_ratings x where x.user_id = resp.user_id))::int,
        'players', coalesce((select jsonb_agg(jsonb_build_object(
            'id', pl.player_id, 'team', pl.team, 'name', pl.name, 'n', pl.n, 'n_crowd', pl.n_crowd, 'n_players', pl.n_players,
            'shown', pl.n >= (select min_ratings from st),
            'strategy', case when pl.n >= (select min_ratings from st) then pl.strategy end,
            'macro', case when pl.n >= (select min_ratings from st) then pl.macro end,
            'micro', case when pl.n >= (select min_ratings from st) then pl.micro end,
            'teamwork', case when pl.n >= (select min_ratings from st) then pl.teamwork end,
            'overall', case when pl.n >= (select min_ratings from st) then pl.overall end,
            'split', case when pl.n >= (select min_ratings from st) then pl.split end,
            'crowd', case when pl.n_crowd >= (select min_ratings from st) then pl.crowd_overall end,
            'by_players', case when pl.n_players >= (select min_ratings from st) then pl.players_overall end
        ) order by pl.team, pl.name) from pl), '[]'::jsonb),
        'teams', coalesce((select jsonb_agg(jsonb_build_object('team', tm.team, 'n', tm.n, 'rating', tm.rating) order by tm.rating desc) from tm), '[]'::jsonb)
    );
$$;
revoke all on function public.scout_results() from public;
grant execute on function public.scout_results() to anon, authenticated;

-- show the crowd's numbers from the very first answer (was 5)
alter table scout_state alter column min_ratings set default 1;
update scout_state set min_ratings = 1 where id = 1;
