-- Fantasy points scale with price: a player scores their team's points × their price (the captain ×2 on top).
-- Before, every player on a team scored the same, so the smart pick was always a strong team's cheapest
-- player; now every credit earns the same, and the budget decides.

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
                    (select coalesce(sum(coalesce((tp -> (p ->> 'team') ->> 'points')::int, 0) * (p ->> 'price')::int * case when (p ->> 'id')::uuid = e.captain then 2 else 1 end), 0)
                     from jsonb_array_elements(coalesce(st.prices, '[]'::jsonb)) p where (p ->> 'id')::uuid = any (e.picks))::int as points,
                    case when locked or e.user_id = me then to_jsonb(e.picks) end as picks,
                    case when locked or e.user_id = me then e.captain end as captain
                from public.fantasy_entries e left join public.profiles pr on pr.id = e.user_id
            ) b), '[]'::jsonb)
    );
end $$;
grant execute on function public.fantasy_board() to anon, authenticated;
