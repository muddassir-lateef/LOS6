-- The cabin Action screens (/cabin?team=A&screen=action, pages/Cabin.tsx): after each game the team that lost
-- picks the next game's map on its Action screen, from the set's drafted maps not played yet. The screens run on
-- the cabin PCs without signing in, so the pick goes through cabin_map_pick(), which checks a per-cabin key (in
-- the screen's link, made by staff in Live → Graphics → Cabin screens) and the rules, and only ever sets that
-- game's map (never a line-up or a result).
--   cabin_keys            one secret per cabin (A, B); only staff can read it (cabin_keys_get)
--   cabin_keys_get()      staff: both keys (made on first use)
--   cabin_keys_reset()    staff: new keys (old links stop working)
--   cabin_map_pick(...)   the cabin that lost game n-1 picks game n's map

create table if not exists public.cabin_keys (
    cabin       text primary key check (cabin in ('A', 'B')),
    key         text not null,
    created_at  timestamptz not null default now()
);
alter table public.cabin_keys enable row level security;
revoke all on public.cabin_keys from anon, authenticated;

create or replace function public.cabin_keys_get() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
    if not public.is_admin() then raise exception 'Only staff can see the cabin links'; end if;
    insert into cabin_keys (cabin, key)
    select c, md5(random()::text || clock_timestamp()::text || c) || md5(random()::text)
      from unnest(array['A', 'B']) c
    on conflict (cabin) do nothing;
    return (select jsonb_object_agg(cabin, key) from cabin_keys);
end $$;

create or replace function public.cabin_keys_reset() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
    if not public.is_admin() then raise exception 'Only staff can change the cabin links'; end if;
    delete from cabin_keys;
    return public.cabin_keys_get();
end $$;

create or replace function public.cabin_map_pick(p_cabin text, p_key text, p_series uuid, p_game int, p_map text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
    v_side text := case upper(p_cabin) when 'A' then 'a' when 'B' then 'b' end;
    s series;
    v_prev text;
    v_need int;
    v_a int; v_b int;
    v_maps text[];
    v_name text;
begin
    if v_side is null or not exists (select 1 from cabin_keys where cabin = upper(p_cabin) and key = p_key) then
        raise exception 'This screen''s link isn''t valid any more: ask the crew for the new one';
    end if;
    select * into s from series where id = p_series;
    if s.id is null or s.status <> 'live' then raise exception 'That set isn''t on air'; end if;
    if p_game < 2 or p_game > s.best_of then raise exception 'Game % doesn''t take a picked map', p_game; end if;
    select winner into v_prev from series_games where series_id = p_series and game = p_game - 1;
    if v_prev is null then raise exception 'Game % has no result yet', p_game - 1; end if;
    if v_prev = v_side then raise exception 'The team that lost game % picks the map', p_game - 1; end if;
    v_need := s.best_of / 2 + 1;
    select count(*) filter (where winner = 'a'), count(*) filter (where winner = 'b') into v_a, v_b from series_games where series_id = p_series;
    if v_a >= v_need or v_b >= v_need then raise exception 'The set is decided'; end if;
    if exists (select 1 from series_games where series_id = p_series and game >= p_game and (winner is not null or coalesce(map, '') <> '')) then
        raise exception 'Game %''s map is already set', p_game;
    end if;
    -- the set's drafted maps (its official map draft's picks), not played or set for another game
    select array_agg(e->>'name') into v_maps
      from series_drafts d, jsonb_array_elements(coalesce(d.result->'entries', '[]'::jsonb)) e
     where d.series_id = p_series and d.kind = 'maps' and not d.practice and d.voided_at is null
       and e->>'action' in ('pick', 'steal')
       and not exists (select 1 from series_games g where g.series_id = p_series and lower(g.map) = lower(e->>'name'));
    select m into v_name from unnest(coalesce(v_maps, '{}')) m where lower(m) = lower(trim(p_map)) limit 1;
    if v_name is null then raise exception '% isn''t one of this set''s maps left', p_map; end if;
    insert into series_games (series_id, game, map, updated_by) values (p_series, p_game, v_name, null)
    on conflict (series_id, game) do update set map = excluded.map, updated_at = now()
     where series_games.winner is null and coalesce(series_games.map, '') = '';
    return jsonb_build_object('ok', true, 'game', p_game, 'map', v_name);
end $$;

revoke all on function public.cabin_keys_get(), public.cabin_keys_reset() from public, anon;
grant execute on function public.cabin_keys_get(), public.cabin_keys_reset() to authenticated;
revoke all on function public.cabin_map_pick(text, text, uuid, int, text) from public;
grant execute on function public.cabin_map_pick(text, text, uuid, int, text) to anon, authenticated;
