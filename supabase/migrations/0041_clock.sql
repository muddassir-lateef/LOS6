-- The Pakistan-time clock overlay (hub_state.show.clock: which corner, or off) is a crew
-- setting, so the tournament reset keeps it. reset_tournament is redefined for that.

create or replace function public.reset_tournament(p_confirm text, p_clips boolean default true) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    n_series int; n_polls int; n_drafts int; n_clips int := 0;
begin
    if not public.is_full_admin() then
        raise exception 'Only admins can reset the tournament' using errcode = '42501';
    end if;
    if p_confirm is distinct from 'RESET' then
        raise exception 'Type RESET to confirm' using errcode = '22023';
    end if;

    update public.series set
        status = 'upcoming', score_a = 0, score_b = 0,
        team_a = case when seed_a is not null then null else team_a end,
        team_b = case when seed_b is not null then null else team_b end,
        updated_at = now();
    get diagnostics n_series = row_count;

    delete from public.polls;                    -- votes and their coins go with them (cascade)
    get diagnostics n_polls = row_count;
    delete from public.coin_ledger;              -- anything left (bonuses): everyone back to 1,000
    delete from public.series_games;             -- the game log (maps, civs, who played what)
    delete from public.series_drafts;
    get diagnostics n_drafts = row_count;
    delete from public.assistant_usage;
    if p_clips then
        delete from public.highlights;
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
end $$;
revoke all on function public.reset_tournament(text, boolean) from public, anon;
grant execute on function public.reset_tournament(text, boolean) to authenticated;
