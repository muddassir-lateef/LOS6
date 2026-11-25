-- Wider price spread: 3 to 15 credits, spread evenly by the crowd's order (rank), so one very low rating no
-- longer squeezes everyone else into a few prices; unrated players cost 9 (the middle). The budget grows to
-- 27 (3 picks at the middle price), and the live league is repriced.

create or replace function public.fantasy_price_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
    r jsonb := public.scout_results();
begin
    return coalesce((
        select jsonb_agg(jsonb_build_object(
            'id', sp.player_id, 'team', sp.team, 'name', sp.name,
            'rating', case when (x ->> 'shown')::boolean then round((x ->> 'overall')::numeric, 1) end,
            'price', case when rk.pos is null then 9 else round(3 + 12 * rk.pos)::int end
        ) order by sp.team, sp.name)
        from public.scout_players() sp
        left join lateral (select p from jsonb_array_elements(r -> 'players') p where (p ->> 'id')::uuid = sp.player_id) j(x) on true
        left join (
            -- each rated player's place in the crowd's order, 0 (lowest) to 1 (best); equal ratings share a place
            select (p ->> 'id')::uuid as id,
                   case when count(*) over () > 1 then percent_rank() over (order by (p ->> 'overall')::numeric) else 0.5 end as pos
            from jsonb_array_elements(r -> 'players') p
            where (p ->> 'shown')::boolean and p ->> 'overall' is not null
        ) rk on rk.id = sp.player_id
    ), '[]'::jsonb);
end $$;
revoke all on function public.fantasy_price_list() from public, anon;
grant execute on function public.fantasy_price_list() to authenticated;

alter table public.fantasy_state alter column budget set default 27;
update public.fantasy_state set budget = 27, prices = public.fantasy_price_list(), priced_at = now(), updated_at = now() where id = 1 and prices is not null;
update public.fantasy_state set budget = 27 where id = 1;
