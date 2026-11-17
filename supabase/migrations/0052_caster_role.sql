-- The casting manager role (stored as 'caster'): a normal signed-in person who also runs the casting
-- desk (/casting, who casts which series) and gets the phone remote (/remote). The casters themselves
-- are whoever is put on a series in the casting desk (any role). On its own file because a new enum value can't be used in
-- the same transaction that adds it (0053 relies on it being committed).
alter type app_role add value if not exists 'caster' before 'crew';
