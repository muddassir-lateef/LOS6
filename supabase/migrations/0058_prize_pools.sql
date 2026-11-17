-- Prize pools, set by admins (Dashboard → Prizes → Prize pools): which item goes to the top-9 draft,
-- the prize wheel, the best caster, the runner-up caster or the coin champion (or isn't handed out).
-- One row per unit ("<slug>#<n>", so the two DeathAdder V3 Pros can go to different pools); a unit
-- without a row uses its default from apps/hub/src/lib/prizes.ts. Public to read (the posters and
-- the stream show it). Kept by a tournament reset.

create table if not exists prize_pools (
    unit        text primary key,
    pool        text not null check (pool in ('draft', 'wheel', 'caster', 'caster2', 'coin', 'none')),
    updated_at  timestamptz not null default now(),
    updated_by  uuid references profiles on delete set null default auth.uid()
);
alter table prize_pools enable row level security;
drop policy if exists "prize pools: read" on prize_pools;
create policy "prize pools: read" on prize_pools for select using (true);
drop policy if exists "prize pools: admins" on prize_pools;
create policy "prize pools: admins" on prize_pools for all to authenticated using (public.is_full_admin()) with check (public.is_full_admin());
grant select on prize_pools to anon, authenticated;
grant insert, update, delete on prize_pools to authenticated;
do $$ begin
    alter publication supabase_realtime add table prize_pools;
exception when duplicate_object then null; end $$;
