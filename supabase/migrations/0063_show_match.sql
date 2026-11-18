-- 0063: the show match. Spectators play it: the organiser (or crew) picks two teams of four from the
-- signed-up spectators in Dashboard → Show match. It's a best of 3 with a captains' draft and the usual
-- Indy Coin predictions, on stream like any match.
--
-- show_teams       one row (id 1): {"teams": [team 1, team 2]}, each {name, color, captain, players:
--                  [{user_id, name, avatar, photo}]}, the same shape as a published team. Public to read
--                  (overlays, the app); crew and admins write. Kept by a tournament reset.
-- team numbers     the show match's sides are teams 100 and 101 (show team 1 and 2), next to the
--                  tournament's 0-5 (published_teams), so nothing that counts the tournament's teams
--                  (standings, team lists) ever sees them.
-- game log         a show match game is 4v4: four civs a team, two flanks and two pockets. (A show-stage
--                  series between tournament teams, 0-5, stays 3v3: an exhibition of the usual kind.)
-- plays_in_series  show players can't stake Indy Coins on the show match (as for tournament players).

create table if not exists show_teams (
    id          int primary key default 1 check (id = 1),
    data        jsonb not null default '{"teams": []}' check (jsonb_typeof(data -> 'teams') = 'array' and jsonb_array_length(data -> 'teams') <= 2),
    updated_at  timestamptz not null default now(),
    updated_by  uuid references profiles on delete set null default auth.uid()
);
insert into show_teams (id, data) values (1, '{"teams": [
    {"name": "Show team 1", "color": "#0ea5e9", "captain": null, "players": []},
    {"name": "Show team 2", "color": "#f59e0b", "captain": null, "players": []}]}')
on conflict (id) do nothing;
alter table show_teams enable row level security;
drop policy if exists "show teams: read" on show_teams;
create policy "show teams: read" on show_teams for select using (true);
drop policy if exists "show teams: staff write" on show_teams;
create policy "show teams: staff write" on show_teams for update to authenticated using (public.is_admin()) with check (public.is_admin());
grant select on show_teams to anon, authenticated;
grant update on show_teams to authenticated;
do $$ begin
    alter publication supabase_realtime add table show_teams;
exception when duplicate_object then null; end $$;

-- the series' players: a tournament match reads the published teams, the show match the show teams
create or replace function public.plays_in_series(u uuid, sid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
    select exists (
        select 1 from public.series s
        join public.published_teams pt on pt.id = 1
        cross join lateral jsonb_array_elements(
            coalesce(pt.data -> 'teams' -> s.team_a -> 'players', '[]'::jsonb) ||
            coalesce(pt.data -> 'teams' -> s.team_b -> 'players', '[]'::jsonb)) p
        where s.id = sid and not (s.stage = 'show' and coalesce(s.team_a, 100) >= 100) and p ->> 'user_id' = u::text)
    or exists (
        select 1 from public.series s
        join public.show_teams st on st.id = 1
        cross join lateral jsonb_array_elements(st.data -> 'teams') t
        cross join lateral jsonb_array_elements(coalesce(t -> 'players', '[]'::jsonb)) p
        where s.id = sid and s.stage = 'show' and coalesce(s.team_a, 100) >= 100 and p ->> 'user_id' = u::text);
$$;
revoke all on function public.plays_in_series(uuid, uuid) from public, anon;
grant execute on function public.plays_in_series(uuid, uuid) to authenticated;

-- the game log: three civs a team (one pocket, two flanks); the show match four (two and two)
create or replace function public.series_games_check() returns trigger
language plpgsql set search_path = '' as $$
declare
    bo int;
    stg text;
    ta int;
    size int;
    side text;
    n int;
begin
    select best_of, stage, team_a into bo, stg, ta from public.series where id = new.series_id;
    size := case when stg = 'show' and coalesce(ta, 100) >= 100 then 4 else 3 end;
    if new.game > bo then
        raise exception 'Game % doesn''t exist in a best of %', new.game, bo using errcode = '22023';
    end if;
    if (select count(*) from jsonb_array_elements(new.civs) c) <> (select count(distinct c->>'civ') from jsonb_array_elements(new.civs) c) then
        raise exception 'A civ can only be played once per game (no mirrors)' using errcode = '22023';
    end if;
    if new.winner is null then
        return new;
    end if;
    if coalesce(trim(new.map), '') = '' then
        raise exception 'Game %: say which map it was played on before recording the winner', new.game using errcode = '22023';
    end if;
    foreach side in array array['a', 'b'] loop
        select count(*) into n from jsonb_array_elements(new.civs) c where c->>'side' = side;
        if n <> size then
            raise exception 'Game %: team % needs exactly % civs (has %)', new.game, upper(side), size, n using errcode = '22023';
        end if;
        if exists (select 1 from jsonb_array_elements(new.civs) c where c->>'side' = side
                   and (coalesce(trim(c->>'player'), '') = '' or coalesce(c->>'position', '') not in ('flank', 'pocket'))) then
            raise exception 'Game %: every civ of team % needs who played it and flank or pocket', new.game, upper(side) using errcode = '22023';
        end if;
        if (select count(*) from jsonb_array_elements(new.civs) c where c->>'side' = side and c->>'position' = 'pocket') <> size - 2 then
            raise exception 'Game %: team % needs % pocket(s) and two flanks', new.game, upper(side), size - 2 using errcode = '22023';
        end if;
        if (select count(distinct lower(trim(c->>'player'))) from jsonb_array_elements(new.civs) c where c->>'side' = side) <> size then
            raise exception 'Game %: team % has the same player twice', new.game, upper(side) using errcode = '22023';
        end if;
    end loop;
    return new;
end $$;
