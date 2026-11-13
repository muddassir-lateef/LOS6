-- When each series and game actually ran, so clips can be grouped by game.
--   series_clock      one row per series (game = 0: from the official draft to the end of the
--                     series) and one per game (game 1..7: Start game → End game). Only times;
--                     the score still comes from the game log alone.
--   highlights        gain series_id + game: the clip's series, and the game that was running
--                     (null = draft / between games).
-- Kept in step by triggers, so the dashboard, Copilot and the draft page all agree:
--   * starting the official (not practice) draft of a series starts its clock;
--   * starting a game starts the series clock too, if it hadn't been;
--   * recording a winner in the game log ends that game if it's still running;
--   * finishing a series ends its clock (and a running game); reopening it clears the end.
-- reset_tournament (0041) is redefined to clear the clock as well.

create table if not exists series_clock (
    series_id   uuid not null references series on delete cascade,
    game        int not null check (game between 0 and 7),
    started_at  timestamptz not null default now(),
    ended_at    timestamptz check (ended_at is null or ended_at >= started_at),
    stream_tc   text check (char_length(stream_tc) <= 20),   -- where in the stream/VOD it started, if live
    updated_at  timestamptz not null default now(),
    updated_by  uuid default auth.uid() references profiles on delete set null,
    primary key (series_id, game)
);
alter table series_clock enable row level security;
drop policy if exists "series clock: everyone reads" on series_clock;
create policy "series clock: everyone reads" on series_clock for select to anon, authenticated using (true);
drop policy if exists "series clock: staff write" on series_clock;
create policy "series clock: staff write" on series_clock for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on series_clock from anon, authenticated;
grant select on series_clock to anon, authenticated;
grant insert, update, delete on series_clock to authenticated;
do $$ begin
    alter publication supabase_realtime add table series_clock;
exception when duplicate_object then null; end $$;

alter table highlights add column if not exists series_id uuid references series on delete set null;
alter table highlights add column if not exists game int check (game is null or game between 1 and 7);
create index if not exists highlights_series_idx on highlights (series_id, game);

-- a game starting starts its series too
create or replace function public.series_clock_game_starts() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    if new.game > 0 then
        insert into public.series_clock (series_id, game, started_at)
        values (new.series_id, 0, least(new.started_at, now()))
        on conflict (series_id, game) do update set ended_at = null, updated_at = now()
            where public.series_clock.ended_at is not null;
    end if;
    return new;
end $$;
drop trigger if exists series_clock_game_starts on series_clock;
create trigger series_clock_game_starts after insert on series_clock
    for each row execute function public.series_clock_game_starts();

-- the official draft starting starts the series
create or replace function public.series_clock_on_draft() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    if not new.practice and new.voided_at is null then
        insert into public.series_clock (series_id, game) values (new.series_id, 0)
        on conflict (series_id, game) do nothing;
    end if;
    return new;
end $$;
drop trigger if exists series_clock_on_draft on series_drafts;
create trigger series_clock_on_draft after insert on series_drafts
    for each row execute function public.series_clock_on_draft();

-- a winner recorded ends that game, if it's running
create or replace function public.series_clock_on_result() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    if new.winner is not null then
        update public.series_clock set ended_at = now(), updated_at = now()
        where series_id = new.series_id and game = new.game and ended_at is null;
    end if;
    return new;
end $$;
drop trigger if exists series_clock_on_result on series_games;
create trigger series_clock_on_result after insert or update of winner on series_games
    for each row execute function public.series_clock_on_result();

-- finishing a series ends its clock; reopening it clears the end
create or replace function public.series_clock_on_status() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    if new.status = 'done' and old.status is distinct from 'done' then
        update public.series_clock set ended_at = now(), updated_at = now()
        where series_id = new.id and ended_at is null;
    elsif old.status = 'done' and new.status <> 'done' then
        update public.series_clock set ended_at = null, updated_at = now()
        where series_id = new.id and game = 0;
    end if;
    return new;
end $$;
drop trigger if exists series_clock_on_status on series;
create trigger series_clock_on_status after update of status on series
    for each row execute function public.series_clock_on_status();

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

    delete from public.series_clock;             -- before the series update, so its trigger has nothing to end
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
    delete from public.series_clock;             -- (deleting drafts never adds rows; this is belt and braces)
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
