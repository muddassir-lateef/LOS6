-- Saved OBS layout calibration: positions, sizes and crops of everything in the
-- LOS6 scenes, captured from OBS after adjusting it by hand. One row per layout
-- (only "default" for now). Deleting the row = back to the built-in layout.

create table if not exists obs_layouts (
    id          text primary key,
    data        jsonb not null,           -- { canvas, scenes: { sceneName: { items: [...] } } }
    updated_at  timestamptz not null default now(),
    updated_by  uuid references profiles on delete set null
);

alter table obs_layouts enable row level security;

drop policy if exists "obs_layouts: admins only" on obs_layouts;
create policy "obs_layouts: admins only" on obs_layouts
    for all to authenticated
    using (public.is_admin())
    with check (public.is_admin());

revoke all on obs_layouts from anon;
grant select, insert, update, delete on obs_layouts to authenticated;
