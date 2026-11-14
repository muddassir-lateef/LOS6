-- The series timer mixes two clocks: a game's start is stamped by the dashboard (its PC's clock),
-- its end often by the database (a recorded winner ends the game: now()). A dashboard clock a
-- second fast made "end before start", which broke the check and so refused to record the result.
-- One rule before every write fixes it whatever wrote it: a start from a fast clock comes back to
-- now, and an end before its start becomes the start.

create or replace function public.series_clock_clamp() returns trigger
language plpgsql set search_path = '' as $$
begin
    if new.started_at > now() + interval '5 seconds' then
        new.started_at := now();
    end if;
    if new.ended_at is not null and new.ended_at < new.started_at then
        new.ended_at := new.started_at;
    end if;
    return new;
end $$;

drop trigger if exists series_clock_clamp on series_clock;
create trigger series_clock_clamp before insert or update on series_clock
    for each row execute function public.series_clock_clamp();
