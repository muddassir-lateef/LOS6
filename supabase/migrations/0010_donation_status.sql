-- Pledged (promised, not in hand yet) vs received. Existing rows were money in hand.
alter table donations add column if not exists status text not null default 'received';
alter table donations drop constraint if exists donations_status_check;
alter table donations add constraint donations_status_check check (status in ('pledged', 'received'));
