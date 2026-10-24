-- The event's run sheet: who arrives when, matches, meals, ceremonies, broadcast
-- tasks. Admins only for now (not shown to players or linked to anything else).

create table if not exists schedule_items (
    id          uuid primary key default gen_random_uuid(),
    day         date not null,
    starts      time not null,
    ends        time,               -- optional; earlier than starts = past midnight
    title       text not null,
    kind        text not null default 'other'
                check (kind in ('arrival', 'match', 'showmatch', 'meal', 'break', 'ceremony', 'broadcast', 'logistics', 'other')),
    place       text,
    owner       text,
    notes       text,
    done        boolean not null default false,
    created_at  timestamptz not null default now(),
    updated_at  timestamptz not null default now()
);
create index if not exists schedule_items_day_idx on schedule_items (day, starts);
alter table schedule_items enable row level security;
drop policy if exists "schedule: admins" on schedule_items;
create policy "schedule: admins" on schedule_items for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on schedule_items from anon;
grant select, insert, update, delete on schedule_items to authenticated;

-- starter plan (only if the schedule has never been used)
insert into schedule_items (day, starts, ends, title, kind, place, notes)
select d::date, s::time, e::time, t, k, pl, n from (values
  ('2026-12-16', '18:00', '23:00', 'Out-of-town players arrive, check in to accommodation', 'arrival', 'Accommodation', null),
  ('2026-12-16', '20:00', '23:00', 'Venue setup: PCs, cabins, cameras, streaming PC', 'logistics', 'GG Gaming Zone', null),
  ('2026-12-17', '11:00', '12:30', 'Final tech check: OBS scenes, cameras, comms, stinger', 'broadcast', 'GG Gaming Zone', null),
  ('2026-12-17', '12:00', '13:00', 'Check-in at the venue', 'arrival', 'GG Gaming Zone', 'Players set up mouse/keyboard, log in to Steam'),
  ('2026-12-17', '13:00', '13:30', 'Opening ceremony', 'ceremony', 'Stage', null),
  ('2026-12-17', '13:30', '16:00', 'Match 1 · A vs B', 'match', 'Cabins', 'Best of 3'),
  ('2026-12-17', '16:00', '18:30', 'Match 2 · C vs D', 'match', 'Cabins', 'Best of 3'),
  ('2026-12-17', '18:30', '19:30', 'Dinner', 'meal', null, null),
  ('2026-12-17', '19:30', '22:00', 'Match 3 · B vs E', 'match', 'Cabins', 'Best of 3'),
  ('2026-12-18', '11:30', '12:00', 'Doors open, warm-up', 'arrival', 'GG Gaming Zone', null),
  ('2026-12-18', '12:00', '14:30', 'Match 4 · A vs C', 'match', 'Cabins', 'Best of 3'),
  ('2026-12-18', '14:30', '17:00', 'Match 5 · B vs D', 'match', 'Cabins', 'Best of 3'),
  ('2026-12-18', '17:00', '19:30', 'Show match', 'showmatch', 'Cabins', 'Best of 3'),
  ('2026-12-18', '19:30', '20:30', 'Dinner', 'meal', null, null),
  ('2026-12-18', '20:30', '23:00', 'Match 6 · C vs E', 'match', 'Cabins', 'Best of 3'),
  ('2026-12-18', '23:00', '01:30', 'Match 7 · A vs D', 'match', 'Cabins', 'Best of 3'),
  ('2026-12-19', '11:30', '12:00', 'Doors open, warm-up', 'arrival', 'GG Gaming Zone', null),
  ('2026-12-19', '12:00', '14:30', 'Match 8 · A vs E', 'match', 'Cabins', 'Best of 3'),
  ('2026-12-19', '14:30', '17:00', 'Match 9 · B vs C', 'match', 'Cabins', 'Best of 3'),
  ('2026-12-19', '17:00', '19:30', 'Match 10 · D vs E', 'match', 'Cabins', 'Best of 3 · last round-robin match'),
  ('2026-12-19', '19:30', '20:30', 'Dinner', 'meal', null, null),
  ('2026-12-19', '20:30', '23:30', 'Buffer / community games / interviews', 'break', null, 'Catch-up time if anything overran'),
  ('2026-12-20', '10:30', '11:00', 'Doors open', 'arrival', 'GG Gaming Zone', null),
  ('2026-12-20', '11:00', '13:30', 'Semi-final 1 · 1st vs 4th', 'match', 'Cabins', 'Best of 3'),
  ('2026-12-20', '13:30', '16:00', 'Semi-final 2 · 2nd vs 3rd', 'match', 'Cabins', 'Best of 3'),
  ('2026-12-20', '16:00', '16:30', 'Break', 'break', null, null),
  ('2026-12-20', '16:30', '20:15', 'Grand final', 'match', 'Cabins', 'Best of 5'),
  ('2026-12-20', '20:15', '21:00', 'Closing ceremony', 'ceremony', 'Stage', null),
  ('2026-12-21', '10:00', '12:00', 'Check-out, departures', 'arrival', 'Accommodation', null)
) as v(d, s, e, t, k, pl, n)
where not exists (select 1 from schedule_items);
