-- Team builder: a fourth tier, S, above A.
alter table player_ratings drop constraint if exists player_ratings_tier_check;
alter table player_ratings add constraint player_ratings_tier_check check (tier is null or tier in ('S', 'A', 'B', 'C'));
