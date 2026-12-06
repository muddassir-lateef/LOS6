-- 0099: one captain link for a set's whole draft. Starting a set's draft makes its map draft and its civ draft
-- together; the map draft row points at the civ draft (next_draft, an aoe2cm draft id), so the draft page moves
-- captains and watchers on to the civ draft as soon as the map draft is finished. Older rows keep it null (the
-- page then falls back to the set's official civ draft).
alter table public.series_drafts add column if not exists next_draft text;
