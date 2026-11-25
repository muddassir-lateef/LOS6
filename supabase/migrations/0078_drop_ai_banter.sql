-- Crowd scouting's AI banter is gone (0075-0077): the roasts and memes are now a hand-written bank filled
-- in from the live numbers in the browser (src/lib/roastBank.ts). Remove what the AI version needed.
-- The triggers go first, so a form save never meets a missing table.

drop trigger if exists scout_banter_want on public.scout_responses;
drop trigger if exists scout_banter_want on public.team_captains;
drop trigger if exists scout_banter_want on public.series;
drop function if exists public.scout_banter_want();
drop function if exists public.scout_banter_claim(boolean);
drop function if exists public.scout_banter_claim();
drop function if exists public.scout_banter_store(uuid, text, jsonb, text);
drop function if exists public.scout_banter_store_report(jsonb);
drop function if exists public.scout_banter_cost(numeric);
drop function if exists public.scout_banter_hash();
drop table if exists public.scout_banter;

alter table public.scout_state drop column if exists banter_auto;
alter table public.scout_state drop column if exists banter_on_edits;
