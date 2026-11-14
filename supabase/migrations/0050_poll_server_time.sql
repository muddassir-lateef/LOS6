-- Poll windows on the server's clock.
--
-- The dashboard used to work out "voting closes at" from the crew PC's clock. A PC a few minutes
-- slow would open a 2-minute poll that was already closed (nobody could vote); a fast one gave extra
-- time. Now the dashboard sends vote_secs ("closes 120 s after it opens") and the database sets
-- closes_at from its own clock, when the poll opens and when it's reopened.
-- server_now() lets phones and overlays count down on the same clock.

alter table public.polls add column if not exists vote_secs int;
alter table public.polls drop constraint if exists polls_vote_secs_check;
alter table public.polls add constraint polls_vote_secs_check check (vote_secs is null or vote_secs between 1 and 3600);

create or replace function public.polls_window() returns trigger
language plpgsql set search_path = '' as $$
begin
    -- a window was asked for, and the poll is opening now (new, or reopened): start it now
    if new.vote_secs is not null and new.status = 'open'
       and (tg_op = 'INSERT' or old.status is distinct from 'open' or new.vote_secs is distinct from old.vote_secs) then
        new.closes_at := now() + make_interval(secs => new.vote_secs);
    end if;
    return new;
end $$;
drop trigger if exists polls_window on public.polls;
create trigger polls_window before insert or update on public.polls
    for each row execute function public.polls_window();

create or replace function public.server_now() returns timestamptz
language sql stable set search_path = '' as $$ select now(); $$;
grant execute on function public.server_now() to anon, authenticated;
