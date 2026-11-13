-- Event fund → Expenses: what the fund has actually been spent on, typed in like a
-- spreadsheet (Event fund tab) or added by the admin Copilot after Allow.
-- Amounts are in PKR. `category` is free text; it lines up with fund_budget.label
-- (Food, Beds, Gaming zone, …) to compare budget vs spent. Admins only (not crew),
-- like the rest of the fund. The tournament reset leaves this alone.

create table if not exists expenses (
    id          uuid primary key default gen_random_uuid(),
    spent_on    date not null default current_date,
    item        text not null check (length(trim(item)) > 0),
    category    text not null default 'Other',
    amount      numeric(14, 2) not null check (amount > 0),
    paid_by     text,
    notes       text,
    created_at  timestamptz not null default now(),
    created_by  uuid references profiles on delete set null,
    updated_at  timestamptz not null default now()
);
create index if not exists expenses_spent_on_idx on expenses (spent_on desc, created_at desc);

alter table expenses enable row level security;
drop policy if exists "expenses: admins" on expenses;
create policy "expenses: admins" on expenses for all to authenticated
    using (public.is_full_admin()) with check (public.is_full_admin());
revoke all on expenses from anon;
grant select, insert, update, delete on expenses to authenticated;
