-- The venue floor plan (rooms, PCs, TVs, cameras, cables…) as one JSON document,
-- edited by admins in the dashboard. Null until someone saves; the hub then
-- starts from its built-in sketch of GG Gaming Zone.

create table if not exists venue_layout (
    id          int primary key default 1 check (id = 1),
    layout      jsonb,
    updated_at  timestamptz not null default now(),
    updated_by  uuid references profiles on delete set null
);
insert into venue_layout (id) values (1) on conflict do nothing;
alter table venue_layout enable row level security;
drop policy if exists "venue layout: admins" on venue_layout;
create policy "venue layout: admins" on venue_layout for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on venue_layout from anon;
grant select, update on venue_layout to authenticated;

do $$ begin
    alter publication supabase_realtime add table venue_layout;
exception when duplicate_object then null; end $$;
