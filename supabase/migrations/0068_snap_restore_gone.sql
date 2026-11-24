-- Putting a copy back (End simulation, loading a checkpoint) when something it points at was deleted
-- since the copy was taken: a set, a poll or a person (e.g. test rows cleaned up while a simulation
-- ran). The copy back now does what the database itself does when those are deleted: rows that belong
-- to them are left out (on delete cascade), and references that may be empty are emptied (on delete
-- set null). Before, one such row stopped the whole copy back ("violates foreign key constraint").
-- Each table is read from the copy into a scratch table, tidied there, then copied in.

create or replace function public.snap_restore(snap jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
    perform public.sim_triggers(false);   -- no triggers while copying back (turned on again below)

    delete from public.poll_votes where true;
    delete from public.coin_ledger where true;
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
    insert into public.coin_ledger   overriding system value select * from pg_temp.snap_ledger;
    insert into public.day_awards    overriding system value select * from pg_temp.snap_awards;
    delete from public.coin_race where true;
    insert into public.coin_race     overriding system value select * from pg_temp.snap_race;

    update public.schedule_items t set day = (r ->> 'day')::date, starts = (r ->> 'starts')::time, ends = (r ->> 'ends')::time, done = (r ->> 'done')::boolean
    from jsonb_array_elements(snap -> 'schedule_items') r where t.id = (r ->> 'id')::uuid;

    update public.hub_state set state = snap -> 'hub_state', updated_at = now(), updated_by = auth.uid() where id = 1 and snap ? 'hub_state';
    perform public.sim_triggers(true);
end $$;
revoke all on function public.snap_restore(jsonb) from public, anon, authenticated;
