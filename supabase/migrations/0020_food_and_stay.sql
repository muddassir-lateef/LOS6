-- Food & stay: meals (who caters, menu, cost, who pays), accommodation options
-- (the Airbnb), who sleeps where, and a contacts book (venue, caterers, hosts).
-- Admins only, like the rest of the organiser tools.

-- ---------- contacts ----------
create table if not exists contacts (
    id            uuid primary key default gen_random_uuid(),
    area          text not null default 'other' check (area in ('venue', 'food', 'stay', 'transport', 'other')),
    organisation  text,           -- e.g. GG Gaming Zone, Bundu Khan
    name          text,           -- the person we deal with
    role          text,           -- e.g. manager, owner, host
    phone         text,
    handled_by    text,           -- who on our side talks to them
    notes         text,
    created_at    timestamptz not null default now(),
    updated_at    timestamptz not null default now(),
    check (coalesce(organisation, name) is not null)
);

-- ---------- meals ----------
create table if not exists meals (
    id              uuid primary key default gen_random_uuid(),
    day             date,           -- null = not given a day yet
    at              time,
    title           text not null,  -- Breakfast, Dinner, Live barbeque...
    place           text,
    vendor          text,           -- restaurant / caterer
    contact_name    text,
    contact_phone   text,
    handled_by      text,           -- who on our side arranged it
    menu            text,
    headcount       int check (headcount is null or headcount >= 0),   -- null = people signed up for that day
    price_per_head  numeric(12, 2) check (price_per_head is null or price_per_head >= 0),
    extra_cost      numeric(12, 2) not null default 0 check (extra_cost >= 0),  -- delivery, setup, tip
    paid_by         text not null default 'fund' check (paid_by in ('fund', 'sponsor', 'self')),
    sponsor         text,
    status          text not null default 'idea' check (status in ('idea', 'quoted', 'confirmed', 'paid')),
    notes           text,
    created_at      timestamptz not null default now(),
    updated_at      timestamptz not null default now()
);

-- ---------- accommodation ----------
create table if not exists stays (
    id               uuid primary key default gen_random_uuid(),
    name             text not null,  -- listing title
    status           text not null default 'shortlist' check (status in ('shortlist', 'booked', 'paid', 'dropped')),
    link             text,
    address          text,
    host_name        text,
    host_phone       text,
    handled_by       text,
    check_in         date,
    check_out        date,
    beds             int check (beds is null or beds >= 0),       -- people it sleeps
    bedrooms         int check (bedrooms is null or bedrooms >= 0),
    price_per_night  numeric(12, 2) check (price_per_night is null or price_per_night >= 0),
    extra_cost       numeric(12, 2) not null default 0 check (extra_cost >= 0),  -- cleaning, service fee
    deposit          numeric(12, 2) not null default 0 check (deposit >= 0),     -- refundable, not a cost
    paid_by          text not null default 'fund' check (paid_by in ('fund', 'sponsor', 'self')),
    sponsor          text,
    notes            text,
    created_at       timestamptz not null default now(),
    updated_at       timestamptz not null default now()
);

-- who sleeps where (one place per person)
create table if not exists stay_guests (
    user_id     uuid primary key references profiles on delete cascade,
    stay_id     uuid not null references stays on delete cascade,
    room        text,
    created_at  timestamptz not null default now()
);

do $$
declare t text;
begin
    foreach t in array array['contacts', 'meals', 'stays', 'stay_guests'] loop
        execute format('alter table %I enable row level security', t);
        execute format('drop policy if exists "%s: admins" on %I', t, t);
        execute format('create policy "%s: admins" on %I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t, t);
        execute format('revoke all on %I from anon', t);
        execute format('grant select, insert, update, delete on %I to authenticated', t);
    end loop;
end $$;

-- starter rows, only the first time
insert into contacts (area, organisation, role, notes)
select 'venue', 'GG Gaming Zone', 'Venue', 'Booking, seat charges, late-night hours (play runs until 3 am)'
where not exists (select 1 from contacts);

insert into meals (day, at, title, paid_by, sponsor, notes)
select d::date, t::time, ti, pb, sp, n from (values
  ('2026-12-17', '18:00', 'Dinner', 'fund', null, 'After players set up their PCs'),
  ('2026-12-18', '11:00', 'Breakfast', 'fund', null, null),
  ('2026-12-18', '19:00', 'Live barbeque', 'fund', null, 'Replaces dinner; show match straight after'),
  ('2026-12-19', '11:00', 'Breakfast', 'fund', null, null),
  ('2026-12-19', '18:30', 'Dinner', 'fund', null, null),
  ('2026-12-20', '11:00', 'Breakfast', 'fund', null, null),
  ('2026-12-20', '18:30', 'Dinner', 'fund', null, 'Before the grand final'),
  (null, null, 'Tea, water and snacks through the night', 'fund', null, 'All four days, until 3 am'),
  (null, null, 'One meal sponsored by Alamdar', 'sponsor', 'Alamdar', 'Pick which meal it is, then set its day and time')
) as v(d, t, ti, pb, sp, n)
where not exists (select 1 from meals);
