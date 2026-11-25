-- The Crowd Scouting Report's coins (0071) survive test runs. People fill the form in before the event
-- while the crew is still testing: a tournament reset, loading a checkpoint or ending the simulator
-- must not take those 100 coins back (the answers themselves were never touched by any of them).
-- Every other coin still goes back to the start, as before.

CREATE OR REPLACE FUNCTION public.reset_tournament(p_confirm text, p_clips boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
    n_series int; n_polls int; n_drafts int; n_clips int := 0;
begin
    if not public.is_full_admin() then
        raise exception 'Only admins can reset the tournament' using errcode = '42501';
    end if;
    if p_confirm is distinct from 'RESET' then
        raise exception 'Type RESET to confirm' using errcode = '22023';
    end if;
    perform set_config('los6.resetting', 'on', true);       -- lets settled predictions and frozen coins go (0054)

    delete from public.series_clock where true;             -- before the series update, so its trigger has nothing to end
    update public.series set
        status = 'upcoming', score_a = 0, score_b = 0,
        team_a = case when seed_a is not null then null else team_a end,
        team_b = case when seed_b is not null then null else team_b end,
        updated_at = now()
    where true;
    get diagnostics n_series = row_count;

    delete from public.polls where true;                    -- votes and their coins go with them (cascade)
    get diagnostics n_polls = row_count;
    delete from public.coin_ledger where reason <> 'scout'; -- anything left (bonuses): everyone back to 1,000, but the
                                                            -- scouting report's coins stay (0072: people fill it in before the event)
    delete from public.day_awards where true;               -- predictor of the day crowns (0046)
    update public.coin_race set frozen_at = null, frozen_by = null, champion_user = null, champion_name = null, champion_coins = null where id = 1;   -- the coin race starts again (0054)
    delete from public.coin_ineligible where true;          -- exclusions from a test run don't carry over
    delete from public.caster_votes where true;             -- best caster vote (0055)
    delete from public.prize_awards where true;             -- prize ceremony (0057)
    delete from public.prize_spins where true;
    update public.caster_award set status = 'closed', updated_at = now() where id = 1;
    delete from public.series_games where true;             -- the game log (maps, civs, who played what)
    delete from public.series_drafts where true;
    get diagnostics n_drafts = row_count;
    delete from public.series_clock where true;             -- (deleting drafts never adds rows; this is belt and braces)
    delete from public.assistant_usage where true;
    if p_clips then
        delete from public.highlights where true;
        get diagnostics n_clips = row_count;
    end if;

    -- broadcast screen state back to its defaults; the crew's settings stay
    update public.hub_state h set
        state = jsonb_strip_nulls(jsonb_build_object(
            'timing', h.state -> 'timing',
            'casters', h.state -> 'casters',
            'tv', jsonb_build_object('message', '', 'pin', null, 'off', coalesce(h.state -> 'tv' -> 'off', '[]'::jsonb)),
            'show', jsonb_build_object('standingsView', 'table', 'poll', null, 'pollUntil', null, 'champion', null, 'clock', h.state -> 'show' -> 'clock', 'look', h.state -> 'show' -> 'look')
        )) || jsonb_build_object('tv', jsonb_build_object('message', '', 'pin', null, 'off', coalesce(h.state -> 'tv' -> 'off', '[]'::jsonb))),
        updated_at = now(),
        updated_by = auth.uid()
    where h.id = 1;

    return jsonb_build_object('series', n_series, 'polls', n_polls, 'drafts', n_drafts, 'clips', n_clips);
end $function$;

CREATE OR REPLACE FUNCTION public.snap_restore(snap jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
    perform public.sim_triggers(false);   -- no triggers while copying back (turned on again below)

    delete from public.poll_votes where true;
    delete from public.coin_ledger where reason <> 'scout';   -- scouting report coins stay (0072)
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
    insert into public.coin_ledger   overriding system value select * from pg_temp.snap_ledger where reason <> 'scout';
    insert into public.day_awards    overriding system value select * from pg_temp.snap_awards;
    delete from public.coin_race where true;
    insert into public.coin_race     overriding system value select * from pg_temp.snap_race;

    update public.schedule_items t set day = (r ->> 'day')::date, starts = (r ->> 'starts')::time, ends = (r ->> 'ends')::time, done = (r ->> 'done')::boolean
    from jsonb_array_elements(snap -> 'schedule_items') r where t.id = (r ->> 'id')::uuid;

    update public.hub_state set state = snap -> 'hub_state', updated_at = now(), updated_by = auth.uid() where id = 1 and snap ? 'hub_state';
    perform public.sim_triggers(true);
end $function$;
revoke all on function public.snap_restore(jsonb) from public, anon, authenticated;
