-- Tournament reset failed with "DELETE requires a WHERE clause": Supabase blocks DELETE/UPDATE
-- without a WHERE through the API (pg-safeupdate), and reset_tournament wiped tables with bare
-- "delete from x;". Same function, each wipe now says "where true". Also clears the predictor of
-- the day crowns (0046), which belong to the run being reset.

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
    delete from public.coin_ledger where true;              -- anything left (bonuses): everyone back to 1,000
    delete from public.day_awards where true;               -- predictor of the day crowns (0046)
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
            'show', jsonb_build_object('standingsView', 'table', 'poll', null, 'pollUntil', null, 'champion', null, 'clock', h.state -> 'show' -> 'clock')
        )) || jsonb_build_object('tv', jsonb_build_object('message', '', 'pin', null, 'off', coalesce(h.state -> 'tv' -> 'off', '[]'::jsonb))),
        updated_at = now(),
        updated_by = auth.uid()
    where h.id = 1;

    return jsonb_build_object('series', n_series, 'polls', n_polls, 'drafts', n_drafts, 'clips', n_clips);
end $function$;
