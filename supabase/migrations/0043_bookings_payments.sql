-- Agreed amounts ↔ payments, kept in one place.
--   What we agreed to pay lives on the thing itself: meals.cost, a stay's nights × price
--   + fees, or a row in `deals` (anything else: venue, equipment hire, trailer, transport).
--   What we've paid is the Expenses sheet: an expense can point at the meal / stay / deal
--   it pays for. Paid and left are always worked out from those, never typed twice.
-- A meal or stay flips to "paid" when its payments cover the agreed amount, and back to
-- confirmed / booked if a payment is later edited down (only while it has payments
-- logged, so ones marked paid by hand before this stay as they are). An edited payment
-- names the same meal / stay as old and new row: ids are de-duplicated so it isn't counted twice.

create table if not exists deals (
    id          uuid primary key default gen_random_uuid(),
    title       text not null check (length(trim(title)) > 0),  -- e.g. Venue booking, Camera hire
    vendor      text,                                           -- who we agreed it with
    category    text not null default 'Other',                  -- lines up with fund_budget.label
    agreed      numeric(14, 2) not null default 0 check (agreed >= 0),
    notes       text,
    created_at  timestamptz not null default now(),
    created_by  uuid references profiles on delete set null,
    updated_at  timestamptz not null default now()
);
alter table deals enable row level security;
drop policy if exists "deals: admins" on deals;
create policy "deals: admins" on deals for all to authenticated
    using (public.is_full_admin()) with check (public.is_full_admin());
revoke all on deals from anon;
grant select, insert, update, delete on deals to authenticated;

alter table expenses add column if not exists meal_id uuid references meals on delete set null;
alter table expenses add column if not exists stay_id uuid references stays on delete set null;
alter table expenses add column if not exists deal_id uuid references deals on delete set null;
alter table expenses drop constraint if exists expenses_one_target;
alter table expenses add constraint expenses_one_target check (num_nonnulls(meal_id, stay_id, deal_id) <= 1);
create index if not exists expenses_meal_idx on expenses (meal_id) where meal_id is not null;
create index if not exists expenses_stay_idx on expenses (stay_id) where stay_id is not null;
create index if not exists expenses_deal_idx on expenses (deal_id) where deal_id is not null;

create or replace function public.expenses_sync_paid() returns trigger
language plpgsql set search_path = '' as $$
declare
    ids_m uuid[] := array_remove(array[case when tg_op <> 'INSERT' then old.meal_id end, case when tg_op <> 'DELETE' then new.meal_id end], null);
    ids_s uuid[] := array_remove(array[case when tg_op <> 'INSERT' then old.stay_id end, case when tg_op <> 'DELETE' then new.stay_id end], null);
begin
    update public.meals m set
        status = case when p.paid >= m.cost then 'paid' else 'confirmed' end, updated_at = now()
    from (select x.id, coalesce(sum(e.amount), 0) paid, count(e.id) n
          from (select distinct id from unnest(ids_m) u(id)) x left join public.expenses e on e.meal_id = x.id group by x.id) p
    where m.id = p.id and p.n > 0 and m.cost > 0
      and (case when p.paid >= m.cost then 'paid' else 'confirmed' end) is distinct from m.status
      and (p.paid >= m.cost or m.status = 'paid');

    update public.stays s set
        status = case when p.paid >= p.agreed then 'paid' else 'booked' end, updated_at = now()
    from (select x.id, coalesce(sum(e.amount), 0) paid, count(e.id) n,
                 max(round(coalesce((st.check_out - st.check_in), 0) * coalesce(st.price_per_night, 0) + st.extra_cost)) agreed
          from (select distinct id from unnest(ids_s) u(id)) x join public.stays st on st.id = x.id
          left join public.expenses e on e.stay_id = x.id group by x.id) p
    where s.id = p.id and p.n > 0 and p.agreed > 0 and s.status <> 'dropped'
      and (case when p.paid >= p.agreed then 'paid' else 'booked' end) is distinct from s.status
      and (p.paid >= p.agreed or s.status = 'paid');
    return null;
end $$;

drop trigger if exists expenses_sync_paid on expenses;
create trigger expenses_sync_paid after insert or update or delete on expenses
    for each row execute function public.expenses_sync_paid();
