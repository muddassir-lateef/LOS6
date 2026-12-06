-- 0098: the broadcast crew's notes on a game: the unique strategy that changed it, or anything exceptional, in up to 4
-- short lines with a few tags. The crew and admins write them in the Game log (or through Copilot). The competitive
-- intelligence (server/intel.ts) feeds them to the AI scouting briefs.
-- Who reads: the crew and admins always; everyone else (the cabin screens run without signing in) once that game has a
-- result in the game log (never while it's being played). Who writes, edits and removes: the crew and admins
-- (is_admin()).

create table if not exists public.game_notes (
    id          uuid primary key default gen_random_uuid(),
    series_id   uuid not null references public.series on delete cascade,
    game        int not null check (game between 1 and 7),
    body        text not null check (char_length(btrim(body)) between 3 and 320 and array_length(regexp_split_to_array(btrim(body), E'\n'), 1) <= 4),
    tags        text[] not null default '{}' check (cardinality(tags) <= 4),
    author      uuid references public.profiles on delete set null default auth.uid(),
    author_name text,
    created_at  timestamptz not null default now(),
    updated_at  timestamptz not null default now()
);
create index if not exists game_notes_series_idx on public.game_notes (series_id, game);

-- the author's name, from their profile (not trusted from the browser)
create or replace function public.game_notes_stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    if tg_op = 'INSERT' then
        new.author := coalesce(auth.uid(), new.author);
    else
        new.author := old.author;
        new.created_at := old.created_at;
        new.series_id := old.series_id;
    end if;
    new.author_name := (select coalesce(nullif(p.nickname, ''), nullif(p.display_name, ''), p.username) from public.profiles p where p.id = new.author);
    new.updated_at := now();
    return new;
end $$;
drop trigger if exists game_notes_stamp on public.game_notes;
create trigger game_notes_stamp before insert or update on public.game_notes for each row execute function public.game_notes_stamp();

alter table public.game_notes enable row level security;
drop policy if exists "game notes: casters and crew read" on public.game_notes;
drop policy if exists "game notes: crew read" on public.game_notes;
create policy "game notes: crew read" on public.game_notes for select to authenticated
    using (public.is_admin());
drop policy if exists "game notes: anyone reads finished sets" on public.game_notes;
drop policy if exists "game notes: anyone reads finished games" on public.game_notes;
create policy "game notes: anyone reads finished games" on public.game_notes for select to anon, authenticated
    using (exists (select 1 from public.series_games g where g.series_id = game_notes.series_id and g.game = game_notes.game and g.winner is not null)
        or exists (select 1 from public.series s where s.id = game_notes.series_id and s.status = 'done'));
drop policy if exists "game notes: casters write" on public.game_notes;
drop policy if exists "game notes: crew write" on public.game_notes;
create policy "game notes: crew write" on public.game_notes for insert to authenticated
    with check (public.is_admin() and author = auth.uid());
drop policy if exists "game notes: own or crew edit" on public.game_notes;
drop policy if exists "game notes: crew edit" on public.game_notes;
create policy "game notes: crew edit" on public.game_notes for update to authenticated
    using (public.is_admin()) with check (public.is_admin());
drop policy if exists "game notes: own or crew delete" on public.game_notes;
drop policy if exists "game notes: crew delete" on public.game_notes;
create policy "game notes: crew delete" on public.game_notes for delete to authenticated
    using (public.is_admin());

grant select on public.game_notes to anon, authenticated;
grant insert (series_id, game, body, tags) on public.game_notes to authenticated;
grant update (game, body, tags) on public.game_notes to authenticated;
grant delete on public.game_notes to authenticated;

-- live updates for the Game log
do $$ begin
    alter publication supabase_realtime add table public.game_notes;
exception when duplicate_object then null; when undefined_object then null; end $$;
