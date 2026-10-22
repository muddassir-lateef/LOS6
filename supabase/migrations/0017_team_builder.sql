-- Team builder: per-player ratings (computed locally by services/replays/analysis,
-- plus admin overrides), saved drafts, and the published teams everyone can see.

-- ---------- ratings (admins only) ----------
create table if not exists player_ratings (
    user_id         uuid primary key references profiles on delete cascade,
    -- computed (written by the local analysis script; never edited in the app)
    tg              int,
    solo            int,
    skill           int,
    open_flank      int,  open_flank_n    int,
    open_pocket     int,  open_pocket_n   int,
    closed_flank    int,  closed_flank_n  int,
    closed_pocket   int,  closed_pocket_n int,
    open_all        int,  open_n          int,
    closed_all      int,  closed_n        int,
    nomad           int,  nomad_n         int,
    computed_at     timestamptz,
    computed_note   text,
    -- admin judgement
    skill_override  int check (skill_override is null or skill_override between 500 and 3500),
    leadership      smallint not null default 0 check (leadership between 0 and 2), -- 0 none, 1 helpful, 2 shotcaller
    admin_note      text,
    updated_at      timestamptz not null default now()
);
alter table player_ratings enable row level security;
drop policy if exists "player ratings: admins" on player_ratings;
create policy "player ratings: admins" on player_ratings for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on player_ratings from anon;
grant select, insert, update, delete on player_ratings to authenticated;

-- ---------- drafts (admins only) ----------
-- data: { teams: [{ name, color }], members: { user_id: team index }, locks: [user_id],
--         together: [[a, b]], apart: [[a, b]], shared: [[a, b]], settings: {...} }
create table if not exists team_drafts (
    id          uuid primary key default gen_random_uuid(),
    name        text not null,
    data        jsonb not null,
    created_at  timestamptz not null default now(),
    updated_at  timestamptz not null default now(),
    created_by  uuid references profiles on delete set null
);
alter table team_drafts enable row level security;
drop policy if exists "team drafts: admins" on team_drafts;
create policy "team drafts: admins" on team_drafts for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on team_drafts from anon;
grant select, insert, update, delete on team_drafts to authenticated;

-- ---------- published teams (everyone reads) ----------
-- A snapshot with display names only (no ratings): { teams: [{ name, color, players: [{ user_id, name, avatar }] }] }
create table if not exists published_teams (
    id            int primary key default 1 check (id = 1),
    data          jsonb,
    published_at  timestamptz,
    published_by  uuid references profiles on delete set null
);
insert into published_teams (id) values (1) on conflict do nothing;
alter table published_teams enable row level security;
drop policy if exists "published teams: everyone reads" on published_teams;
create policy "published teams: everyone reads" on published_teams for select to anon, authenticated using (true);
drop policy if exists "published teams: admins write" on published_teams;
create policy "published teams: admins write" on published_teams for update to authenticated using (public.is_admin()) with check (public.is_admin());
revoke insert, delete on published_teams from anon, authenticated;
grant select on published_teams to anon, authenticated;
grant update on published_teams to authenticated;

do $$ begin
    alter publication supabase_realtime add table published_teams;
exception when duplicate_object then null; end $$;
