-- The AI draft coach (pages/Draft.tsx, server/intel.ts {do: "draft"}): advice for a captain's next ban or pick in
-- the map draft, then in the civ draft (with the maps that draft gave). One row per set, team and draft; the
-- server rewrites it when the draft moves on (state_hash). Anyone reads (the draft links work without signing in);
-- only the server writes.
create table if not exists public.draft_advice (
    series_id    uuid not null references public.series (id) on delete cascade,
    team         int not null,
    kind         text not null check (kind in ('maps', 'civs')),
    state_hash   text,
    advice       jsonb,       -- {move: {action, option, why} | null, alternatives[], expect, plan}
    built_at     timestamptz,
    building_at  timestamptz,
    primary key (series_id, team, kind)
);
alter table public.draft_advice enable row level security;
drop policy if exists "draft advice: anyone reads" on public.draft_advice;
create policy "draft advice: anyone reads" on public.draft_advice for select to anon, authenticated using (true);
revoke all on public.draft_advice from anon, authenticated;
grant select on public.draft_advice to anon, authenticated;
do $$ begin
    alter publication supabase_realtime add table public.draft_advice;
exception when duplicate_object then null; end $$;
