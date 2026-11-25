-- Fantasy: every team is public from the start (anyone can see who picked whom, before the lock too), and
-- every team has a name (2 to 30 characters, asked for when you save; kept when you change your picks).

alter table public.fantasy_entries add column if not exists team_name text check (team_name is null or char_length(team_name) between 2 and 30);

drop function if exists public.fantasy_submit(uuid[], uuid);
create or replace function public.fantasy_submit(p_picks uuid[], p_captain uuid, p_name text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
    st public.fantasy_state;
    cost int; teams int; known int;
    paid boolean; coins int := 0;
    nm text := nullif(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), '');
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
                select e.user_id, coalesce(pr.nickname, pr.display_name, 'Someone') as name, e.team_name, e.created_at as at,
                    (select coalesce(sum(coalesce((tp -> (p ->> 'team') ->> 'points')::int, 0) * (p ->> 'price')::int * case when (p ->> 'id')::uuid = e.captain then 2 else 1 end), 0)
                     from jsonb_array_elements(coalesce(st.prices, '[]'::jsonb)) p where (p ->> 'id')::uuid = any (e.picks))::int as points,
                    to_jsonb(e.picks) as picks,
                    e.captain
                from public.fantasy_entries e left join public.profiles pr on pr.id = e.user_id
            ) b), '[]'::jsonb)
    );
end $$;
grant execute on function public.fantasy_board() to anon, authenticated;
