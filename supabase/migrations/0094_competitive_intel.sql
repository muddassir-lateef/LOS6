-- Competitive intelligence (pages/Cabin.tsx, server/intel.ts): what the cabin screens and the team books' QR codes
-- show about the opponent beyond the event's own games.
--   ladder_intel   one row: every LOS6 player's recent games outside the event (ranked team games and lobbies,
--                  from aoe2companion): ratings, civs, maps, LOS6-map practice. Built by the server.
--   intel_briefs   the AI's scouting brief for one team in one set (the opponent read, bans, maps to push or
--                  avoid), rebuilt by the server whenever its facts change, so after every game and every set.
-- Anyone reads both (the cabin screens run without signing in); only the server (service role) writes.

create table if not exists public.ladder_intel (
    id             int primary key default 1 check (id = 1),
    data           jsonb not null default '{}'::jsonb,
    built_at       timestamptz,
    running_since  timestamptz
);
insert into public.ladder_intel (id) values (1) on conflict (id) do nothing;
alter table public.ladder_intel enable row level security;
drop policy if exists "ladder intel: anyone reads" on public.ladder_intel;
create policy "ladder intel: anyone reads" on public.ladder_intel for select to anon, authenticated using (true);
revoke all on public.ladder_intel from anon, authenticated;
grant select on public.ladder_intel to anon, authenticated;

create table if not exists public.intel_briefs (
    series_id    uuid not null references public.series (id) on delete cascade,
    team         int not null,             -- the team the brief is for (0-5, 100/101 the show teams)
    opp          int not null,             -- its opponent in that set
    facts_hash   text,                     -- the facts it was written from; a change means a rewrite
    brief        jsonb,                    -- {headline, keys[], bans[], maps{push[], avoid[]}, players[], pocket, draft}
    model        text,
    built_at     timestamptz,
    building_at  timestamptz,              -- a rewrite in progress (claimed by one server call)
    primary key (series_id, team)
);
alter table public.intel_briefs enable row level security;
drop policy if exists "intel briefs: anyone reads" on public.intel_briefs;
create policy "intel briefs: anyone reads" on public.intel_briefs for select to anon, authenticated using (true);
revoke all on public.intel_briefs from anon, authenticated;
grant select on public.intel_briefs to anon, authenticated;

do $$ begin
    alter publication supabase_realtime add table public.intel_briefs;
exception when duplicate_object then null; end $$;
do $$ begin
    alter publication supabase_realtime add table public.ladder_intel;
exception when duplicate_object then null; end $$;
