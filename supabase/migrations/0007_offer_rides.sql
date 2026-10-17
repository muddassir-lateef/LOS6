-- People who can drive others: free seats, where they set off from, and a
-- description (route, who they can/can't take, luggage, timing).
alter table registrations add column if not exists offers_transport boolean not null default false;
alter table registrations add column if not exists offer_seats smallint check (offer_seats between 1 and 8);
alter table registrations add column if not exists offer_from text;
alter table registrations add column if not exists offer_lat double precision;
alter table registrations add column if not exists offer_lng double precision;
alter table registrations add column if not exists offer_notes text;
