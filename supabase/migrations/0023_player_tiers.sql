-- Team builder v2: admins sort players into tiers (A strongest, then B, C) by hand,
-- with an order inside each tier (1 = best). Replaces the computed ratings for team making.
alter table player_ratings add column if not exists tier text check (tier is null or tier in ('A', 'B', 'C'));
alter table player_ratings add column if not exists tier_order int;
