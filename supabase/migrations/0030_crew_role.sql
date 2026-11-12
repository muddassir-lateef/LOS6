-- A third role between spectator and admin: the broadcast crew (hired volunteers who
-- run scenes, replays and overlays). On its own file because a new enum value can't
-- be used in the same transaction that adds it (0031 relies on it being committed).
alter type app_role add value if not exists 'crew' before 'admin';
