-- Public event page (/public): the parts of the run sheet everyone should see.
-- schedule_items stays admin-only (crew tasks, owners, notes); this view shows
-- matches, meals, ceremonies, arrivals and when the stream starts, nothing else.
create or replace view schedule_public as
select id, day, starts, ends, kind, title, place
from schedule_items
where kind in ('arrival', 'match', 'showmatch', 'meal', 'ceremony')
   or (kind = 'broadcast' and (title ilike 'stream goes live%' or title ilike 'evening show%' or title ilike 'final standings%'));

revoke all on schedule_public from anon, authenticated;
grant select on schedule_public to anon, authenticated;
