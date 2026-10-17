-- Donations ledger, entered by hand by admins. Totals are shown in PKR at the
-- live rate; rate_to_pkr keeps the rate on the day it was entered, for the record.

create table if not exists donations (
    id           uuid primary key default gen_random_uuid(),
    donor_name   text not null,
    amount       numeric(14, 2) not null check (amount > 0),
    currency     char(3) not null,                 -- ISO 4217, e.g. PKR, USD, GBP
    rate_to_pkr  numeric(18, 6),                   -- 1 unit of currency in PKR when entered
    received_on  date not null default current_date,
    method       text,                             -- cash, bank transfer, JazzCash, ...
    notes        text,
    created_at   timestamptz not null default now(),
    created_by   uuid references profiles on delete set null,
    updated_at   timestamptz not null default now()
);
create index if not exists donations_received_idx on donations (received_on desc);

alter table donations enable row level security;

drop policy if exists "donations: admins only" on donations;
create policy "donations: admins only" on donations
    for all to authenticated
    using (public.is_admin())
    with check (public.is_admin());

revoke all on donations from anon;
grant select, insert, update, delete on donations to authenticated;
