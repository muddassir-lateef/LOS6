-- Admins can correct anyone's sign-up and give people a nickname.
--
-- The nickname lives on the profile (not the sign-up) so it shows everywhere
-- the person's name does. It is separate from display_name, which is
-- overwritten from Discord on every login.

alter table profiles add column if not exists nickname text;
alter table profiles drop constraint if exists profiles_nickname_check;
alter table profiles add constraint profiles_nickname_check check (nickname is null or char_length(nickname) between 1 and 40);

-- Set through a function rather than a column grant: the profiles update policy
-- blocks admins from their own row (role safety), but a nickname is harmless.
create or replace function public.admin_set_nickname(target uuid, nick text) returns void
language plpgsql security definer set search_path = '' as $$
begin
    if not public.is_admin() then
        raise exception 'Only admins can set nicknames' using errcode = '42501';
    end if;
    update public.profiles set nickname = nullif(btrim(nick), '') where id = target;
end $$;

revoke all on function public.admin_set_nickname(uuid, text) from public, anon;
grant execute on function public.admin_set_nickname(uuid, text) to authenticated;

drop policy if exists "registrations: admins update all" on registrations;
create policy "registrations: admins update all" on registrations
    for update to authenticated
    using (public.is_admin())
    with check (public.is_admin());

-- Pledges mirrored into the donations ledger use the nickname when there is one.
create or replace function public.sync_signup_pledge() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
    uid   uuid := coalesce(new.user_id, old.user_id);
    who   text;
begin
    -- no pledge any more (removed, or the whole sign-up deleted): drop the unpaid entry
    if tg_op = 'DELETE' or new.pledge_amount is null then
        delete from public.donations where user_id = uid and source = 'signup' and status = 'pledged';
        return coalesce(new, old);
    end if;

    select coalesce(p.nickname, p.display_name, p.username, 'Unknown') into who from public.profiles p where p.id = uid;

    insert into public.donations (user_id, source, donor_name, amount, currency, status, is_anonymous, notes, created_by)
    values (uid, 'signup', who, new.pledge_amount, coalesce(new.pledge_currency, 'PKR'), 'pledged', new.pledge_anonymous, 'Pledged in the sign-up form', uid)
    on conflict (user_id) where source = 'signup' do update set
        donor_name   = excluded.donor_name,
        amount       = excluded.amount,
        currency     = excluded.currency,
        is_anonymous = excluded.is_anonymous,
        updated_at   = now()
    where public.donations.status = 'pledged';   -- received entries are final
    return new;
end $$;
