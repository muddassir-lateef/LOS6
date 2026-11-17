-- 0059: a prediction can belong to one game of a series (polls.game, with polls.series_id).
--
-- "Who wins game 2?" opened by the line-up automation (or by hand, for a game) is stored with
-- its series and game number, so saving that game's result pays out exactly that prediction,
-- and a second "who wins game 2" for the same series isn't opened twice. Older predictions
-- (game null) are still matched by their two team names, as before.

alter table polls add column if not exists game int;
alter table polls drop constraint if exists polls_game_check;
alter table polls add constraint polls_game_check check (game is null or (game between 1 and 7 and series_id is not null));
create index if not exists polls_series_game on polls (series_id, game) where game is not null;
