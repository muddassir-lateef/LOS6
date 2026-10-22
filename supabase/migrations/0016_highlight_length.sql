-- Clips are cut from a long replay buffer: remember how many seconds the person
-- asked for, so playback starts that far before the end of the saved file.
alter table highlights add column if not exists seconds int check (seconds is null or seconds between 1 and 600);
