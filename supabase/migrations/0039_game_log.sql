-- The game log, and finished drafts kept for good.
--   series_games          one row per game of a series, filled in by the crew as games end:
--                         the map, who won, and the civs each team played (optionally who
--                         played each civ and where: flank or pocket). The Draft scene marks
--                         maps and civs used in earlier games as played.
--   series_drafts.result  the picks and bans of a finished draft, saved by the dashboard,
--                         so the Draft scene still shows them if aoe2cm.net drops the draft.
-- reset_tournament (0036) is redefined here to clear the game log too.

alter table series_drafts add column if not exists result jsonb;

create table if not exists series_games (
    series_id   uuid not null references series on delete cascade,
    game        int not null check (game between 1 and 7),
    map         text check (char_length(map) <= 60),
    winner      text check (winner in ('a', 'b')),
    -- [{ "side": "a" | "b", "civ": "Franks", "player": "Ali", "position": "flank" | "pocket" }]
    civs        jsonb not null default '[]' check (jsonb_typeof(civs) = 'array' and jsonb_array_length(civs) <= 8),
    updated_at  timestamptz not null default now(),
    updated_by  uuid default auth.uid() references profiles on delete set null,
    primary key (series_id, game)
);
alter table series_games enable row level security;
drop policy if exists "series games: everyone reads" on series_games;
create policy "series games: everyone reads" on series_games for select to anon, authenticated using (true);
drop policy if exists "series games: staff write" on series_games;
create policy "series games: staff write" on series_games for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on series_games from anon, authenticated;
grant select on series_games to anon, authenticated;
grant insert, update, delete on series_games to authenticated;

do $$ begin
    alter publication supabase_realtime add table series_games;
exception when duplicate_object then null; end $$;
do $$ begin
    alter publication supabase_realtime add table series_drafts;
exception when duplicate_object then null; end $$;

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
            'show', jsonb_build_object('standingsView', 'table', 'poll', null, 'pollUntil', null, 'champion', null)
        )) || jsonb_build_object('tv', jsonb_build_object('message', '', 'pin', null, 'off', coalesce(h.state -> 'tv' -> 'off', '[]'::jsonb))),
        updated_at = now(),
        updated_by = auth.uid()
    where h.id = 1;

    return jsonb_build_object('series', n_series, 'polls', n_polls, 'drafts', n_drafts, 'clips', n_clips);
end $$;
revoke all on function public.reset_tournament(text, boolean) from public, anon;
grant execute on function public.reset_tournament(text, boolean) to authenticated;
