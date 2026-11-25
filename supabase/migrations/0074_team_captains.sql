-- Each main team's captain (the team's index in the published teams, like series.team_a / team_b).
-- Kept apart from published_teams so a republish from the team builder, or the team lock, never touches it.
-- Anyone can read it (the scouting page, overlays); admins and crew set it (dashboard, Copilot).

create table if not exists team_captains (
    team        smallint primary key check (team between 0 and 15),
    user_id     uuid not null references profiles on delete cascade,
    updated_at  timestamptz not null default now(),
    updated_by  uuid references profiles on delete set null
);
alter table team_captains enable row level security;
drop policy if exists "captains: read" on team_captains;
create policy "captains: read" on team_captains for select using (true);
drop policy if exists "captains: crew" on team_captains;
create policy "captains: crew" on team_captains for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select on team_captains to anon, authenticated;
grant insert, update, delete on team_captains to authenticated;
do $$ begin
    alter publication supabase_realtime add table team_captains;
exception when duplicate_object then null; end $$;

-- the captains as of 25 November 2026, matched to the published players by name
insert into team_captains (team, user_id)
select (t.ord - 1)::smallint, (p ->> 'user_id')::uuid
from published_teams pt,
     jsonb_array_elements(pt.data -> 'teams') with ordinality t(team, ord),
     jsonb_array_elements(t.team -> 'players') p
where pt.id = 1 and p ->> 'name' in ('Aqeel', 'Oxygen', 'Heavy Yagami', 'Decade', 'Combo', 'The Ruler')
on conflict (team) do nothing;
