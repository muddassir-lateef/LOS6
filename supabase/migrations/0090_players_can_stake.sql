-- Players may stake Indy Coins on predictions about their own series (and the show match), like anyone
-- else: the "You play in this series" check from 0054 is gone. Everything else about a stake is unchanged
-- (open and not past its window, coin race not frozen, at least 10, no more than you have).
-- plays_in_series() stays (nothing else calls it now; harmless).

create or replace function public.poll_vote_check() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
    k text;
    sid uuid;
    st text;
    ans int;
    closes timestamptz;
    avail int;
begin
    select kind into k from public.polls where id = new.poll_id;
    if k = 'poll' then
        new.stake := 0;
        return new;
    end if;
    -- one stake at a time per person: two predictions staked at the same moment can't both spend the same coins
    perform pg_advisory_xact_lock(hashtext('coins:' || new.user_id::text));
    -- the prediction as it is now (not as the vote saw it when it started): a settle in progress finishes first
    select kind, series_id, status, answer, closes_at into k, sid, st, ans, closes from public.polls where id = new.poll_id for no key update;
    if st <> 'open' or ans is not null or (closes is not null and now() >= closes) then
        raise exception 'Voting on this prediction has closed' using errcode = '42501';
    end if;
    if public.coins_frozen() then
        raise exception 'The coin race is over (final whistle)' using errcode = '42501';
    end if;
    if new.stake < 10 then
        raise exception 'Stake at least 10 Indy Coins' using errcode = '22023';
    end if;
    -- what they have plus what they already staked on this one (an upsert checks this first as an INSERT)
    avail := public.coin_balance(new.user_id) + coalesce((select v.stake from public.poll_votes v where v.poll_id = new.poll_id and v.user_id = new.user_id), 0);
    if new.stake > avail then
        raise exception 'You only have % Indy Coins to stake', avail using errcode = '22023';
    end if;
    return new;
end $$;
