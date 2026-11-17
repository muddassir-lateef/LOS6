-- Sign-ups: two locks (players, spectators) and deleting a user.
--
-- Locks: admins close player sign-ups and spectator sign-ups separately (players are usually
-- final first). While a lock is on, nobody can sign up as that, or switch their sign-up to it;
-- editing an existing sign-up of the same kind still works. The form tells them to ask an admin
-- (signup_admins() lists the names).
--
-- Deleting a user (admins only): their Discord login and everything of theirs goes (sign-up,
-- votes, coins...), through the cascades. Not yourself, not another admin.

create table if not exists signup_locks (
    id          int primary key default 1 check (id = 1),
    players     boolean not null default false,
    spectators  boolean not null default false,
    updated_at  timestamptz not null default now(),
    updated_by  uuid references profiles on delete set null
);
insert into signup_locks (id) values (1) on conflict do nothing;
alter table signup_locks enable row level security;
drop policy if exists "signup locks: read" on signup_locks;
create policy "signup locks: read" on signup_locks for select using (true);
drop policy if exists "signup locks: admins" on signup_locks;
create policy "signup locks: admins" on signup_locks for update to authenticated using (public.is_full_admin()) with check (public.is_full_admin());
grant select on signup_locks to anon, authenticated;
grant update (players, spectators, updated_at, updated_by) on signup_locks to authenticated;

create or replace function public.registrations_locked() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
    l public.signup_locks;
begin
    if public.is_admin() then return new; end if;
    select * into l from public.signup_locks where id = 1;
    if tg_op = 'UPDATE' and old.attend_as = new.attend_as then return new; end if;
    if new.attend_as = 'player' and l.players then
        raise exception 'SIGNUPS_CLOSED:player' using errcode = '42501';
    end if;
    if new.attend_as = 'spectator' and l.spectators then
        raise exception 'SIGNUPS_CLOSED:spectator' using errcode = '42501';
    end if;
    return new;
end $$;
drop trigger if exists registrations_locked on registrations;
create trigger registrations_locked before insert or update on registrations
    for each row execute function public.registrations_locked();

-- the admins to ask, for the "sign-ups are closed" message
create or replace function public.signup_admins() returns table (name text)
language sql stable security definer set search_path = '' as $$
    select public.known_as(p) from public.profiles p where p.role::text = 'admin' order by 1;
$$;
revoke all on function public.signup_admins() from public, anon;
grant execute on function public.signup_admins() to authenticated;

create or replace function public.admin_delete_user(target uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
    p public.profiles;
begin
    if not public.is_full_admin() then
        raise exception 'Only admins can delete users' using errcode = '42501';
    end if;
    if target = auth.uid() then
        raise exception 'You can''t delete yourself' using errcode = '22023';
    end if;
    select * into p from public.profiles where id = target;
    if p is null then
        raise exception 'No such user' using errcode = '22023';
    end if;
    if p.role::text = 'admin' then
        raise exception 'Make them a non-admin first' using errcode = '22023';
    end if;
    perform set_config('los6.resetting', 'on', true); -- their coin rows go too, even after the final whistle
    delete from auth.users where id = target;
    return public.known_as(p);
end $$;
revoke all on function public.admin_delete_user(uuid) from public, anon;
grant execute on function public.admin_delete_user(uuid) to authenticated;

-- (the tournament reset is updated in 0057, which also clears the prize ceremony)
