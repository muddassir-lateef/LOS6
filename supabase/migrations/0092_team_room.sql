-- The Team room (/team-room, pages/TeamRoom.tsx): each team's private space in the app before and between
-- matches. The intel on every opponent comes from public data (drafts, the game log); what's here is the team's
-- own: tags and notes on each opponent, and its game plan for each set (who plays which civ where).
-- Only that team's players can read or write their rows. Not the crew, not Copilot, not other teams: on purpose
-- (a team's plan is its own), so unlike other tables there is no admin policy and no Copilot action.
--   my_team()        the published team (0-5) the signed-in player is in, or null
--   team_notes       (team, kind, key) -> body: kind 'opponent' (key = their team index), 'plan' (key = series id),
--                    'general' (key = 'team')

create or replace function public.my_team() returns int
language sql stable security definer set search_path = public as $$
    select (t.ord - 1)::int
      from published_teams p, jsonb_array_elements(coalesce(p.data->'teams', '[]'::jsonb)) with ordinality t(team, ord)
     where p.id = 1 and auth.uid() is not null
       and exists (select 1 from jsonb_array_elements(coalesce(t.team->'players', '[]'::jsonb)) pl where pl->>'user_id' = auth.uid()::text)
     limit 1
$$;
revoke all on function public.my_team() from public, anon;
grant execute on function public.my_team() to authenticated;

create table if not exists public.team_notes (
    team        int not null,
    kind        text not null check (kind in ('opponent', 'plan', 'general')),
    key         text not null,
    body        jsonb not null default '{}',
    updated_at  timestamptz not null default now(),
    updated_by  uuid references public.profiles (id) on delete set null,
    primary key (team, kind, key)
);
alter table public.team_notes enable row level security;
drop policy if exists "team notes: own team reads" on public.team_notes;
create policy "team notes: own team reads" on public.team_notes for select to authenticated using (team = public.my_team());
drop policy if exists "team notes: own team writes" on public.team_notes;
create policy "team notes: own team writes" on public.team_notes for insert to authenticated with check (team = public.my_team() and updated_by = auth.uid());
drop policy if exists "team notes: own team updates" on public.team_notes;
create policy "team notes: own team updates" on public.team_notes for update to authenticated using (team = public.my_team()) with check (team = public.my_team() and updated_by = auth.uid());
drop policy if exists "team notes: own team deletes" on public.team_notes;
create policy "team notes: own team deletes" on public.team_notes for delete to authenticated using (team = public.my_team());
revoke all on public.team_notes from anon, authenticated;
grant select, insert, update, delete on public.team_notes to authenticated;

do $$ begin
    alter publication supabase_realtime add table public.team_notes;
exception when duplicate_object then null; end $$;
