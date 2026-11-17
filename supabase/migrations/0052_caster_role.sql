-- A caster role: a normal signed-in person who also gets the phone remote (/remote) and the casting
-- desk (/casting, who casts which series). On its own file because a new enum value can't be used in
-- the same transaction that adds it (0053 relies on it being committed).
alter type app_role add value if not exists 'caster' before 'crew';
