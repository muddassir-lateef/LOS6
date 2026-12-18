-- A one-game decider between group teams level on every rule (points, head-to-head of two, map difference, maps
-- won), kept on the Grand Final's row: { "order": [team numbers, the decider's winner first] }. lib/series.ts
-- standings uses it only while exactly those teams are still level, so a corrected result or a tournament reset
-- leaves it doing nothing. Written by staff like the rest of the row (series policies).
alter table series add column if not exists tiebreak jsonb
    check (tiebreak is null or (jsonb_typeof(tiebreak) = 'object' and jsonb_typeof(tiebreak -> 'order') = 'array'));
