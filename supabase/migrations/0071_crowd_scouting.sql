-- The Crowd Scouting Report: anyone signed in rates the players (Strategy, Macro, Micro, Teamwork,
-- 1 to 10; "don't know them" skips), drags them into tiers (S to D) and puts the six teams in order.
-- One response per person; they can change it while the form is open. The crew opens and locks it
-- with one switch (scout_state.open). The first complete response earns Indy Coins (scout_state.coins).
-- Only totals are ever shown, never one person's answers, and a player's numbers only show once at
-- least scout_state.min_ratings people rated them (scout_results). Players' own answers are counted
-- apart from the crowd's too (players vs crowd), and nobody rates themselves.

-- ---------------------------------------------------------------- the switch
create table if not exists scout_state (
    id           int primary key default 1 check (id = 1),
    open         boolean not null default false,
    coins        int not null default 100 check (coins between 0 and 1000),
    min_ratings  int not null default 5 check (min_ratings between 1 and 50),
    answers_at   timestamptz,   -- the last time anyone sent answers (pings the overlays to read the totals again)
    updated_at   timestamptz not null default now(),
    updated_by   uuid references profiles on delete set null
);
insert into scout_state (id) values (1) on conflict do nothing;
alter table scout_state enable row level security;
drop policy if exists "scout state: read" on scout_state;
create policy "scout state: read" on scout_state for select using (true);
drop policy if exists "scout state: crew" on scout_state;
create policy "scout state: crew" on scout_state for update to authenticated using (public.is_admin()) with check (public.is_admin());
grant select on scout_state to anon, authenticated;
grant update (open, coins, min_ratings, updated_at, updated_by) on scout_state to authenticated;
do $$ begin
    alter publication supabase_realtime add table scout_state;
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------- the answers
create table if not exists scout_responses (
    user_id       uuid primary key references profiles on delete cascade,
    team_order    int[] not null default '{}',          -- team indexes, best first
    tiers         jsonb not null default '{}'::jsonb,   -- player user id -> S | A | B | C | D
    is_player     boolean not null default false,       -- in a published team when they answered
    submitted_at  timestamptz not null default now(),
    updated_at    timestamptz not null default now()
);
create table if not exists scout_ratings (
    user_id    uuid not null references profiles on delete cascade,
    player_id  uuid not null,
    strategy   smallint not null check (strategy between 1 and 10),
    macro      smallint not null check (macro between 1 and 10),
    micro      smallint not null check (micro between 1 and 10),
    teamwork   smallint not null check (teamwork between 1 and 10),
    primary key (user_id, player_id),
    check (user_id <> player_id)
);
alter table scout_responses enable row level security;
alter table scout_ratings enable row level security;
-- your own answers only (admins too: the totals come from scout_results)
drop policy if exists "scout: own" on scout_responses;
create policy "scout: own" on scout_responses for select to authenticated using (user_id = auth.uid());
drop policy if exists "scout ratings: own" on scout_ratings;
create policy "scout ratings: own" on scout_ratings for select to authenticated using (user_id = auth.uid());
revoke all on scout_responses, scout_ratings from anon, authenticated;
grant select on scout_responses, scout_ratings to authenticated;

-- Indy Coins for filling it in
alter table coin_ledger drop constraint if exists coin_ledger_reason_check;
alter table coin_ledger add constraint coin_ledger_reason_check check (reason in ('vote', 'stake', 'payout', 'bonus', 'comeback', 'scout')) not valid; -- not valid: re-runs don't trip on later reasons (0079 sets the full list)

-- the published teams' players (the main event: show teams aren't rated)
create or replace function public.scout_players() returns table (player_id uuid, team int, name text)
language sql stable security definer set search_path = '' as $$
    select (p ->> 'user_id')::uuid, (t.ord - 1)::int, p ->> 'name'
    from public.published_teams pt,
         jsonb_array_elements(coalesce(pt.data -> 'teams', '[]'::jsonb)) with ordinality t(team, ord),
         jsonb_array_elements(coalesce(t.team -> 'players', '[]'::jsonb)) p
    where pt.id = 1 and (p ->> 'user_id') ~ '^[0-9a-f-]{36}$';
$$;
revoke all on function public.scout_players() from public, anon, authenticated;

-- ---------------------------------------------------------------- send (or change) your answers
-- p_ratings: [{ player, strategy, macro, micro, teamwork }]; p_tiers: { player: "S".."D" };
-- p_team_order: every team once, best first. Coins once: the first time the team order is complete
-- and at least 3 players are rated or 6 placed in tiers.
create or replace function public.scout_submit(p_team_order int[], p_tiers jsonb, p_ratings jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
    st public.scout_state;
    n_teams int;
    rated int;
    tiered int;
    paid boolean;
    coins int := 0;
begin
    if me is null then raise exception 'Sign in to fill in the scouting report.'; end if;
    select * into st from public.scout_state where id = 1;
    if not coalesce(st.open, false) then raise exception 'The scouting report is locked.'; end if;
    select count(distinct team) into n_teams from public.scout_players();
    p_team_order := coalesce(p_team_order, '{}');
    if cardinality(p_team_order) > 0 and (
        cardinality(p_team_order) <> n_teams
        or (select count(distinct x) from unnest(p_team_order) x where x between 0 and n_teams - 1) <> n_teams) then
        raise exception 'Put every team in the order once.';
    end if;
    -- tiers: only known players, only S to D, never yourself
    p_tiers := coalesce((select jsonb_object_agg(k, v) from jsonb_each_text(coalesce(p_tiers, '{}'::jsonb)) e(k, v)
        where v in ('S', 'A', 'B', 'C', 'D') and k <> me::text and exists (select 1 from public.scout_players() sp where sp.player_id::text = k)), '{}'::jsonb);

    insert into public.scout_responses (user_id, team_order, tiers, is_player, submitted_at, updated_at)
    values (me, p_team_order, p_tiers, exists (select 1 from public.scout_players() sp where sp.player_id = me), now(), now())
    on conflict (user_id) do update set team_order = excluded.team_order, tiers = excluded.tiers, is_player = excluded.is_player, updated_at = now();

    delete from public.scout_ratings where user_id = me;
    insert into public.scout_ratings (user_id, player_id, strategy, macro, micro, teamwork)
    select me, (r ->> 'player')::uuid, (r ->> 'strategy')::smallint, (r ->> 'macro')::smallint, (r ->> 'micro')::smallint, (r ->> 'teamwork')::smallint
    from jsonb_array_elements(coalesce(p_ratings, '[]'::jsonb)) r
    where (r ->> 'player') <> me::text
      and exists (select 1 from public.scout_players() sp where sp.player_id::text = (r ->> 'player'))
    on conflict do nothing;

    select count(*) into rated from public.scout_ratings where user_id = me;
    select count(*) into tiered from jsonb_object_keys(p_tiers);
    select exists (select 1 from public.coin_ledger where user_id = me and reason = 'scout') into paid;
    if not paid and cardinality(p_team_order) = n_teams and (rated >= 3 or tiered >= 6) and st.coins > 0 and not public.coins_frozen() then
        insert into public.coin_ledger (user_id, reason, delta) values (me, 'scout', st.coins);
        coins := st.coins;
    end if;
    update public.scout_state set answers_at = now() where id = 1;
    return jsonb_build_object('rated', rated, 'tiered', tiered, 'teams', cardinality(p_team_order), 'coins', coins,
        'paid', paid or coins > 0, 'needs', case when paid or coins > 0 then null
            when cardinality(p_team_order) <> n_teams then 'teams' when rated < 3 and tiered < 6 then 'players' else null end);
end $$;
revoke all on function public.scout_submit(int[], jsonb, jsonb) from public, anon;
grant execute on function public.scout_submit(int[], jsonb, jsonb) to authenticated;

-- ---------------------------------------------------------------- the totals (public: overlays, TVs)
-- players: every published player with how many rated them; the averages only once min_ratings did
-- (crowd and players apart once each has min_ratings). split: the spread of the raters' overall
-- marks (high = the crowd disagrees). tier: the average tier, S = 5 … D = 1. teams: average place.
create or replace function public.scout_results() returns jsonb
language sql stable security definer set search_path = '' as $$
    with st as (select * from public.scout_state where id = 1),
    sp as (select * from public.scout_players()),
    r as (
        select sr.*, coalesce(resp.is_player, false) as by_player, (sr.strategy + sr.macro + sr.micro + sr.teamwork) / 4.0 as overall
        from public.scout_ratings sr left join public.scout_responses resp on resp.user_id = sr.user_id
    ),
    tiers as (
        select (e.key)::uuid as player_id, case e.value when 'S' then 5 when 'A' then 4 when 'B' then 3 when 'C' then 2 else 1 end as score
        from public.scout_responses resp, jsonb_each_text(resp.tiers) e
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
    tl as (select player_id, count(*)::int as tier_n, round(avg(score), 2) as tier from tiers group by player_id),
    tm as (
        select (o.team)::int as team, count(*)::int as n, round(avg(o.place), 2) as avg_place, count(*) filter (where o.place = 1)::int as firsts
        from public.scout_responses resp, unnest(resp.team_order) with ordinality o(team, place)
        group by o.team
    )
    select jsonb_build_object(
        'open', (select open from st),
        'coins', (select coins from st),
        'min', (select min_ratings from st),
        'respondents', (select count(*) from public.scout_responses)::int,
        'by_players', (select count(*) from public.scout_responses where is_player)::int,
        'players', coalesce((select jsonb_agg(jsonb_build_object(
            'id', pl.player_id, 'team', pl.team, 'name', pl.name, 'n', pl.n, 'n_crowd', pl.n_crowd, 'n_players', pl.n_players,
            'tier_n', coalesce(tl.tier_n, 0),
            'tier', case when coalesce(tl.tier_n, 0) >= (select min_ratings from st) then tl.tier end,
            'shown', pl.n >= (select min_ratings from st),
            'strategy', case when pl.n >= (select min_ratings from st) then pl.strategy end,
            'macro', case when pl.n >= (select min_ratings from st) then pl.macro end,
            'micro', case when pl.n >= (select min_ratings from st) then pl.micro end,
            'teamwork', case when pl.n >= (select min_ratings from st) then pl.teamwork end,
            'overall', case when pl.n >= (select min_ratings from st) then pl.overall end,
            'split', case when pl.n >= (select min_ratings from st) then pl.split end,
            'crowd', case when pl.n_crowd >= (select min_ratings from st) then pl.crowd_overall end,
            'by_players', case when pl.n_players >= (select min_ratings from st) then pl.players_overall end
        ) order by pl.team, pl.name) from pl left join tl on tl.player_id = pl.player_id), '[]'::jsonb),
        'teams', coalesce((select jsonb_agg(jsonb_build_object('team', tm.team, 'n', tm.n, 'avg_place', tm.avg_place, 'firsts', tm.firsts) order by tm.avg_place) from tm), '[]'::jsonb)
    );
$$;
revoke all on function public.scout_results() from public;
grant execute on function public.scout_results() to anon, authenticated;
