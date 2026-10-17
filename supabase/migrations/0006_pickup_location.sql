-- Transport pickup point picked on a map in the sign-up form.
-- coming_from keeps the human-readable place name for it.
alter table registrations add column if not exists pickup_lat double precision;
alter table registrations add column if not exists pickup_lng double precision;
