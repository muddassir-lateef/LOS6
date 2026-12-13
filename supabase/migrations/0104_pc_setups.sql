-- PC setup: which player has their own setup (their account logged in, hotkeys and settings) on which cabin PC, so
-- anyone can play in either cabin. The crew track it on the dashboard's "PC setup" tab and chase whoever still needs
-- a PC in Cabin A or Cabin B. One row per player and PC; no row = not set up there.

create table if not exists public.pc_setups (
    user_id uuid not null references auth.users(id) on delete cascade,
    pc text not null,                                  -- the PC's label on the venue plan: A1…A5, B1…B5
    status text not null default 'done' check (status in ('done', 'problem')),
    note text,
    updated_at timestamptz not null default now(),
    updated_by uuid references auth.users(id) on delete set null,
    primary key (user_id, pc)
);
alter table public.pc_setups enable row level security;

drop policy if exists "pc_setups: crew read" on public.pc_setups;
create policy "pc_setups: crew read" on public.pc_setups for select to authenticated using (public.is_admin());
drop policy if exists "pc_setups: crew write" on public.pc_setups;
create policy "pc_setups: crew write" on public.pc_setups for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- live on every crew device
do $$ begin
    alter publication supabase_realtime add table public.pc_setups;
exception when duplicate_object then null; end $$;
