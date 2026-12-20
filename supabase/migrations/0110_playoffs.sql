-- Playoffs (20 Dec 2026): the top 5 of the group go on. Tiebreaker 4th v 5th, semi-finals 1st v the tiebreaker's
-- winner and 2nd v 3rd (all best of 3), then the Grand Final (best of 5) between the semi winners.
-- Playoff sets don't count in the group table (lib/series standings reads only stage 'group').
alter table series drop constraint if exists series_stage_check;
alter table series add constraint series_stage_check check (stage in ('group', 'playoff', 'final', 'show'));
