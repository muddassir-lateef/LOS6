-- The game log is the only source of a series' score.
--   series_games_check   a game with a winner must be complete: the map, and each team's
--                        three civs, each with who played it and where (one pocket, two
--                        flanks per team). A game without a winner (being set up before it
--                        starts) can be partial.
--   series_games_score   after any change to a series' games, its score_a / score_b are
--                        recounted from the games' winners. The dashboard's scoreboard
--                        follows the series on air.
-- Also: the format has no semi-finals, so the "semi" stage goes.

create or replace function public.series_games_check() returns trigger
language plpgsql set search_path = '' as $$
declare
    bo int;
    side text;
    n int;
begin
    select best_of into bo from public.series where id = new.series_id;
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
        if n <> 3 then
            raise exception 'Game %: team % needs exactly 3 civs (has %)', new.game, upper(side), n using errcode = '22023';
        end if;
        if exists (select 1 from jsonb_array_elements(new.civs) c where c->>'side' = side
                   and (coalesce(trim(c->>'player'), '') = '' or coalesce(c->>'position', '') not in ('flank', 'pocket'))) then
            raise exception 'Game %: every civ of team % needs who played it and flank or pocket', new.game, upper(side) using errcode = '22023';
        end if;
        if (select count(*) from jsonb_array_elements(new.civs) c where c->>'side' = side and c->>'position' = 'pocket') <> 1 then
            raise exception 'Game %: team % needs one pocket and two flanks', new.game, upper(side) using errcode = '22023';
        end if;
        if (select count(distinct lower(trim(c->>'player'))) from jsonb_array_elements(new.civs) c where c->>'side' = side) <> 3 then
            raise exception 'Game %: team % has the same player twice', new.game, upper(side) using errcode = '22023';
        end if;
    end loop;
    return new;
end $$;
drop trigger if exists series_games_check on series_games;
create trigger series_games_check before insert or update on series_games for each row execute function public.series_games_check();

create or replace function public.series_games_score() returns trigger
language plpgsql security definer set search_path = '' as $$
declare sid uuid := coalesce(new.series_id, old.series_id);
begin
    update public.series s set
        score_a = (select count(*) from public.series_games g where g.series_id = sid and g.winner = 'a'),
        score_b = (select count(*) from public.series_games g where g.series_id = sid and g.winner = 'b'),
        updated_at = now()
    where s.id = sid;
    return null;
end $$;
drop trigger if exists series_games_score on series_games;
create trigger series_games_score after insert or update or delete on series_games for each row execute function public.series_games_score();

alter table series drop constraint if exists series_stage_check;
alter table series add constraint series_stage_check check (stage in ('group', 'final', 'show'));
