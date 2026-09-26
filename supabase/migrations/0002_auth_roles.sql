-- App users (Discord login via Supabase Auth) and their role.
-- Two roles only: everyone who signs in is a spectator; admins run the broadcast.
-- Re-runnable: `los6 migrate` applies every migration each time.

do $$ begin
    create type app_role as enum ('spectator', 'admin');
exception when duplicate_object then null;
end $$;

create table if not exists profiles (
    id              uuid primary key references auth.users on delete cascade,
    discord_id      text unique,
    username        text,           -- Discord handle
    display_name    text,           -- Discord global display name
    avatar_url      text,
    role            app_role not null default 'spectator',
    created_at      timestamptz not null default now(),
    last_sign_in_at timestamptz
);

-- Keep the profile in sync with the Discord data Supabase stores on every login.
create or replace function public.sync_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
    meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
    insert into public.profiles (id, discord_id, username, display_name, avatar_url, last_sign_in_at)
    values (
        new.id,
        meta->>'provider_id',
        coalesce(meta->>'name', meta->>'user_name'),
        coalesce(meta->'custom_claims'->>'global_name', meta->>'full_name', meta->>'name'),
        meta->>'avatar_url',
        new.last_sign_in_at
    )
    on conflict (id) do update set
        discord_id      = coalesce(excluded.discord_id, profiles.discord_id),
        username        = coalesce(excluded.username, profiles.username),
        display_name    = coalesce(excluded.display_name, profiles.display_name),
        avatar_url      = coalesce(excluded.avatar_url, profiles.avatar_url),
        last_sign_in_at = excluded.last_sign_in_at;
    return new;
end $$;

create or replace trigger on_auth_user_saved
    after insert or update of raw_user_meta_data, last_sign_in_at on auth.users
    for each row execute function public.sync_profile();

-- Used by RLS policies (and later tables): true when the caller is an admin.
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
    select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

alter table profiles enable row level security;

drop policy if exists "profiles: read own, admins read all" on profiles;
create policy "profiles: read own, admins read all" on profiles
    for select to authenticated
    using (id = auth.uid() or public.is_admin());

-- Only admins change profiles (i.e. roles), and never their own row,
-- so the last admin can't lock everyone out by accident.
drop policy if exists "profiles: admins update others" on profiles;
create policy "profiles: admins update others" on profiles
    for update to authenticated
    using (public.is_admin() and id <> auth.uid())
    with check (public.is_admin() and id <> auth.uid());

-- Supabase grants everything on new tables by default; narrow it to what the policies allow.
revoke insert, update, delete on profiles from anon, authenticated;
grant select on profiles to authenticated;
grant update (role) on profiles to authenticated;
