-- Food guide for players: where and when everyone eats. The meals table stays
-- admin-only (costs, contacts); players read the public columns through a view.

alter table meals add column if not exists ends time;
alter table meals add column if not exists map_url text;           -- Google Maps link to the place
alter table meals add column if not exists lat double precision;   -- pin, for the distance from the venue
alter table meals add column if not exists lng double precision;
alter table meals add column if not exists public_note text;       -- shown to players (internal notes stay private)
alter table meals add column if not exists hidden boolean not null default false;  -- keep off the players' food guide

-- Runs with the view owner's rights, so it can read the admin-only table; it only
-- exposes these columns, and only meals that aren't hidden.
create or replace view meals_public as
select id, day, at, ends, title, place, vendor, menu, map_url, lat, lng, public_note,
       case when paid_by = 'sponsor' then sponsor end as sponsor,
       paid_by = 'self' as pay_own
from meals
where not hidden;

revoke all on meals_public from anon, authenticated;
grant select on meals_public to anon, authenticated;
