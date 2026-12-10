-- The draft's sides come from a coin toss at Start draft (not the crowd-scouting seeds): the winner is the
-- host (Team A). Kept on the draft so the draft room can say who won it. Null: no toss (older drafts).
alter table public.series_drafts add column if not exists coin_toss text;
