-- 0064: clips can be tagged as a good play by a team or a player (Dashboard → Replays, or Copilot).
-- Later on, a "Showcase" scene can play every tagged clip of one team, or of one player, so the reel
-- builds up over the event until the Grand Final.
--
-- play_team    the team that made the play: the team number used by series.team_a / team_b
--              (0-5 the tournament's published teams, 100/101 the show match's teams). Null = not tagged.
-- play_player  the player who made it (a profile id: published_teams players[].user_id). Optional:
--              a team play has only play_team. Tagging a player always sets their team too.
-- Clips stay admin/crew only (0004). A tournament reset that clears clips clears the tags with them.

alter table highlights add column if not exists play_team int check (play_team is null or play_team between 0 and 199);
alter table highlights add column if not exists play_player uuid references profiles on delete set null;
alter table highlights drop constraint if exists highlights_play_player_needs_team;
alter table highlights add constraint highlights_play_player_needs_team check (play_player is null or play_team is not null);
create index if not exists highlights_play_team_idx on highlights (play_team) where play_team is not null;
create index if not exists highlights_play_player_idx on highlights (play_player) where play_player is not null;
