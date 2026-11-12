-- The broadcast crew: everything admins can do, except
--   account management (users and their roles),
--   the event fund (donations, budget, passes; prizes live there too),
--   food & accommodation (meals, stays, guests, contacts).
--
-- So from here on:
--   is_admin()       = staff: an admin or a crew member. Every existing policy keeps using it.
--   is_full_admin()  = admins only. Used for the areas above.
-- New tables: use is_full_admin() for anything crew shouldn't touch.

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
    select exists (select 1 from public.profiles where id = auth.uid() and role::text in ('admin', 'crew'));
$$;

create or replace function public.is_full_admin() returns boolean
language sql stable security definer set search_path = '' as $$
    select exists (select 1 from public.profiles where id = auth.uid() and role::text = 'admin');
$$;
revoke all on function public.is_full_admin() from public, anon;
grant execute on function public.is_full_admin() to authenticated;

-- account management: crew may read profiles (names on sign-ups and teams) but never change roles
drop policy if exists "profiles: admins update others" on profiles;
create policy "profiles: admins update others" on profiles
    for update to authenticated
    using (public.is_full_admin() and id <> auth.uid())
    with check (public.is_full_admin() and id <> auth.uid());

-- event fund
drop policy if exists "donations: admins only" on donations;
create policy "donations: admins only" on donations for all to authenticated using (public.is_full_admin()) with check (public.is_full_admin());
drop policy if exists "fund budget: admins" on fund_budget;
create policy "fund budget: admins" on fund_budget for all to authenticated using (public.is_full_admin()) with check (public.is_full_admin());
drop policy if exists "fund passes: admins" on fund_passes;
create policy "fund passes: admins" on fund_passes for all to authenticated using (public.is_full_admin()) with check (public.is_full_admin());

-- food & accommodation (players still read meals through the meals_public view)
do $$
declare t text;
begin
    foreach t in array array['contacts', 'meals', 'stays', 'stay_guests'] loop
        execute format('drop policy if exists "%s: admins" on %I', t, t);
        execute format('create policy "%s: admins" on %I for all to authenticated using (public.is_full_admin()) with check (public.is_full_admin())', t, t);
    end loop;
end $$;

-- Sign-ups: crew may correct someone's sign-up, but not their pledge (a trigger
-- mirrors pledges into the donations ledger, i.e. the event fund).
create or replace function public.registrations_guard_pledge() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    if auth.uid() is not null and new.user_id is distinct from auth.uid() and not public.is_full_admin()
       and (new.pledge_amount, new.pledge_currency, new.pledge_anonymous)
           is distinct from (old.pledge_amount, old.pledge_currency, old.pledge_anonymous) then
        raise exception 'Only admins can change someone''s pledge' using errcode = '42501';
    end if;
    return new;
end $$;
drop trigger if exists registrations_guard_pledge on registrations;
create trigger registrations_guard_pledge before update on registrations
    for each row execute function public.registrations_guard_pledge();
