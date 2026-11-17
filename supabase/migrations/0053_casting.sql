-- Casting: who casts each series, set up by the casters themselves at /casting.
--
-- Casters (role 'caster') are normal signed-in people plus: the phone remote, and this desk. Crew and
-- admins can do everything a caster can. A series can have several casters (position = order on
-- the caster names overlay). The names are public (the schedule, the overlay), through the view
-- series_casters_named; who can be picked comes from caster_people() (profiles stay private).

create or replace function public.is_caster() returns boolean
language sql stable security definer set search_path = '' as $$
    select exists (select 1 from public.profiles where id = auth.uid() and role::text in ('caster', 'crew', 'admin'));
$$;
revoke all on function public.is_caster() from public, anon;
grant execute on function public.is_caster() to authenticated;

-- ---------- the phone remote: casters may send commands and follow their own
drop policy if exists "remote: casters send" on remote_commands;
create policy "remote: casters send" on remote_commands for insert to authenticated
    with check (public.is_caster() and created_by = auth.uid());
drop policy if exists "remote: casters read own" on remote_commands;
create policy "remote: casters read own" on remote_commands for select to authenticated
    using (public.is_caster() and created_by = auth.uid());

-- ---------- who casts which series
create table if not exists series_casters (
    series_id   uuid not null references series on delete cascade,
    user_id     uuid not null references profiles on delete cascade,
    position    int not null default 0,
    created_by  uuid references profiles on delete set null default auth.uid(),
    created_at  timestamptz not null default now(),
    primary key (series_id, user_id)
);
alter table series_casters enable row level security;
drop policy if exists "series casters: read" on series_casters;
create policy "series casters: read" on series_casters for select using (true);
drop policy if exists "series casters: casters edit" on series_casters;
create policy "series casters: casters edit" on series_casters for all to authenticated
    using (public.is_caster()) with check (public.is_caster());
grant select on series_casters to anon, authenticated;
grant insert, update, delete on series_casters to authenticated;
do $$ begin
    alter publication supabase_realtime add table series_casters;
exception when duplicate_object then null; end $$;

-- names for everyone (schedule, overlays): only the assigned casters' name and picture
create or replace view public.series_casters_named as
    select c.series_id, c.user_id, c.position, public.known_as(p) as name, p.avatar_url
    from public.series_casters c join public.profiles p on p.id = c.user_id;
grant select on public.series_casters_named to anon, authenticated;

-- everyone who has signed in, to pick casters from (casters, crew and admins only)
create or replace function public.caster_people() returns table (id uuid, name text, avatar_url text)
language sql stable security definer set search_path = '' as $$
    select p.id, public.known_as(p), p.avatar_url from public.profiles p where public.is_caster() order by 2;
$$;
revoke all on function public.caster_people() from public, anon;
grant execute on function public.caster_people() to authenticated;
