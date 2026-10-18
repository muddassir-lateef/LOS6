-- Editable Rules & Info pages and the organisers' checklist.

-- (player cards were tried and dropped)
drop table if exists player_cards;

-- ---------- rules & info pages ----------
create table if not exists site_pages (
    slug        text primary key check (slug in ('rules', 'info')),
    title       text not null,
    body        text not null default '',
    updated_at  timestamptz not null default now(),
    updated_by  uuid references profiles on delete set null
);
alter table site_pages enable row level security;
drop policy if exists "site pages: signed-in read" on site_pages;
create policy "site pages: signed-in read" on site_pages for select to authenticated using (true);
drop policy if exists "site pages: admins write" on site_pages;
create policy "site pages: admins write" on site_pages for update to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on site_pages from anon;
revoke insert, delete on site_pages from authenticated;
grant select, update on site_pages to authenticated;

insert into site_pages (slug, title, body) values
('rules', 'Rules', $md$
> **Draft.** Organisers: edit this page from the dashboard (Rules & info) before sharing it.

## Format
- 4v4 teams, round robin. Every team plays every other team once.
- Each match is a **best of 3** (final day: best of 5).
- Players play all four days. Be at your station 15 minutes before your match.

## Game settings
- Random Map, Dark Age start, standard resources, 200 population.
- Normal speed, map reveal Normal, team positions on, lock teams on.
- Maps come from the tournament map pool; captains ban and pick maps before each match.
- Civilisations: free pick, announced before each game.

## Disconnects and restarts
- A player who drops in the first 10 minutes (before any significant fight): the game is restarted with the same civilisations and positions.
- Later disconnects: the game is restored from the last save if possible; otherwise the admins decide the result.
- Each team may pause up to 5 minutes per game, for technical problems only. Announce the pause in all-chat.

## Conduct
- Respect opponents, casters and staff. No abuse in chat or in person.
- Only tournament PCs and your own peripherals at your station. No outside help or watching the stream from the stations.
- Admins have the final word on anything these rules don't cover.
$md$),
('info', 'Event info', $md$
> **Draft.** Check the times, food and contact details, then edit this page from the dashboard.

## When
- **Thursday 17 December**: check-in from 12 pm, first match at 1 pm.
- **Friday 18 to Sunday 20 December**: from 11 am until late every day.

## Where
**GG Gaming Zone, Lahore.** [Open in Google Maps](https://www.google.com/maps?q=31.4439501,74.2775584)

## What to bring
- Your own mouse, keyboard and headset (players). PCs and monitors are provided.
- Your ID if you're staying in the arranged accommodation.

## Getting there
- Need a ride or can offer one? Set it in your sign-up and we'll try to match you with someone nearby.
- Share fuel costs with your driver. We don't run transport ourselves.

## Food and stay
- Details on meals and the accommodation will be shared closer to the event.

## Questions
- Ask in the Age of Empires Pakistan Discord or WhatsApp group.
$md$)
on conflict (slug) do nothing;

-- ---------- organisers' checklist ----------
create table if not exists checklist_items (
    id          uuid primary key default gen_random_uuid(),
    category    text not null,
    title       text not null,
    owner       text,
    notes       text,
    due         date,
    done        boolean not null default false,
    done_at     timestamptz,
    done_by     uuid references profiles on delete set null,
    position    int not null default 0,
    created_at  timestamptz not null default now(),
    created_by  uuid references profiles on delete set null
);
alter table checklist_items enable row level security;
drop policy if exists "checklist: admins" on checklist_items;
create policy "checklist: admins" on checklist_items for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on checklist_items from anon;
grant select, insert, update, delete on checklist_items to authenticated;

-- starter items, only when the list has never been used
insert into checklist_items (category, title, position)
select c, t, p from (values
  ('Venue', 'Confirm GG Gaming Zone booking and dates', 1),
  ('Venue', 'Agree seat charges and payment schedule', 2),
  ('Venue', 'Station plan: which PC each player uses', 3),
  ('Venue', 'Stage / caster desk and spectator seating', 4),
  ('Equipment', 'Game installed and updated on all 8+ stations', 1),
  ('Equipment', 'Streaming PC with OBS, CaptureAge and the hub', 2),
  ('Equipment', 'Cameras (2 good, 4K, GoPro, 2 webcams), mounts, batteries', 3),
  ('Equipment', 'DJI mics and team comms (Discord) tested', 4),
  ('Equipment', 'Spare cables, power strips, chargers', 5),
  ('Equipment', 'Venue TVs: /tv screen running', 6),
  ('Broadcast', 'Stinger transition added in OBS', 1),
  ('Broadcast', 'All scenes built and test-switched', 2),
  ('Broadcast', 'Casters confirmed for every day', 3),
  ('Broadcast', 'Stream title, thumbnail and schedule posted', 4),
  ('Players', 'Final team list confirmed', 1),
  ('Players', 'Rules shared and acknowledged', 2),
  ('Players', 'Schedule sent to all players', 3),
  ('Logistics', 'Ride sharing matched for everyone who asked', 1),
  ('Logistics', 'Accommodation booked for those who need it', 2),
  ('Logistics', 'Food / water plan for all four days', 3),
  ('Money', 'Event fund: venue and seat charges covered', 1),
  ('Money', 'Collect pledged contributions', 2)
) as v(c, t, p)
where not exists (select 1 from checklist_items);
