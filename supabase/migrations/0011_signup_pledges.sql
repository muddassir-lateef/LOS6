-- Optional prize-pool pledge in the sign-up form, mirrored into the admin-only
-- donations ledger as a "pledged" entry. Users never write to donations
-- directly: a security-definer trigger copies their pledge across.
--
-- Rules: while the entry is still "pledged", the sign-up owns it (changes and
-- removals follow the form). Once an admin marks it "received", it is final
-- and later sign-up edits no longer touch it.

alter table registrations add column if not exists pledge_amount numeric(14, 2) check (pledge_amount is null or pledge_amount > 0);
alter table registrations add column if not exists pledge_currency char(3);
alter table registrations add column if not exists pledge_anonymous boolean not null default false;

alter table donations add column if not exists user_id uuid references profiles on delete set null;
alter table donations add column if not exists source text not null default 'manual';
alter table donations add column if not exists is_anonymous boolean not null default false;
alter table donations drop constraint if exists donations_source_check;
alter table donations add constraint donations_source_check check (source in ('manual', 'signup'));
create unique index if not exists donations_one_signup_pledge on donations (user_id) where source = 'signup';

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

    select coalesce(p.display_name, p.username, 'Unknown') into who from public.profiles p where p.id = uid;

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

drop trigger if exists on_registration_pledge on registrations;
create trigger on_registration_pledge
    after insert or update of pledge_amount, pledge_currency, pledge_anonymous or delete on registrations
    for each row execute function public.sync_signup_pledge();
