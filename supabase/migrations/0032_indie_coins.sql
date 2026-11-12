-- Indie Coin: the just-for-fun currency of LOS6. Can't be bought or cashed out.
--
--   Everyone starts with 1,000.
--   Voting in a poll earns 10 (once per poll).
--   Predictions take a stake (at least 10). When the crew marks the right answer,
--   the right callers split the whole pot by stake, and always get at least 1.5x back.
--   Changing or clearing the answer (Reopen) redoes the payouts, so mistakes are safe.
--
-- Every coin movement is a row in coin_ledger, written only by the triggers below
-- (clients can't insert). Balance = 1,000 + sum(delta).

alter table poll_votes add column if not exists stake int not null default 0;
alter table poll_votes drop constraint if exists poll_votes_stake_check;
alter table poll_votes add constraint poll_votes_stake_check check (stake >= 0);
alter table polls add column if not exists pots jsonb not null default '{}'::jsonb;   -- coins staked per option: {"0": 450}

create table if not exists coin_ledger (
    id          bigint generated always as identity primary key,
    user_id     uuid not null references profiles on delete cascade,
    poll_id     uuid references polls on delete cascade,
    reason      text not null check (reason in ('vote', 'stake', 'payout', 'bonus')),
    delta       int not null,
    created_at  timestamptz not null default now()
);
create unique index if not exists coin_ledger_once on coin_ledger (user_id, poll_id, reason) where poll_id is not null;
create index if not exists coin_ledger_user_idx on coin_ledger (user_id);
alter table coin_ledger enable row level security;
drop policy if exists "coins: own" on coin_ledger;
create policy "coins: own" on coin_ledger for select to authenticated using (user_id = auth.uid() or public.is_admin());
revoke all on coin_ledger from anon, authenticated;
grant select on coin_ledger to authenticated;

create or replace function public.coin_balance(u uuid) returns int
language sql stable security definer set search_path = '' as $$
    select 1000 + coalesce((select sum(delta) from public.coin_ledger where user_id = u), 0)::int;
$$;
revoke all on function public.coin_balance(uuid) from public, anon, authenticated;

-- ---------- votes: check the stake before it's saved ----------
create or replace function public.poll_vote_check() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
    k text;
    avail int;
begin
    select kind into k from public.polls where id = new.poll_id;
    if k = 'poll' then
        new.stake := 0;
        return new;
    end if;
    if new.stake < 10 then
        raise exception 'Stake at least 10 Indie Coins' using errcode = '22023';
    end if;
    avail := public.coin_balance(new.user_id) + case when tg_op = 'UPDATE' then old.stake else 0 end;
    if new.stake > avail then
        raise exception 'You only have % Indie Coins to stake', avail using errcode = '22023';
    end if;
    return new;
end $$;
drop trigger if exists poll_votes_check on poll_votes;
create trigger poll_votes_check before insert or update on poll_votes
    for each row execute function public.poll_vote_check();

-- ---------- votes: move the coins ----------
create or replace function public.poll_vote_coins() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
    k text;
begin
    select kind into k from public.polls where id = coalesce(new.poll_id, old.poll_id);
    if tg_op = 'DELETE' then
        delete from public.coin_ledger where poll_id = old.poll_id and user_id = old.user_id and reason in ('stake', 'vote');
        return null;
    end if;
    if k = 'poll' then
        insert into public.coin_ledger (user_id, poll_id, reason, delta) values (new.user_id, new.poll_id, 'vote', 10)
        on conflict (user_id, poll_id, reason) where poll_id is not null do nothing;
    else
        insert into public.coin_ledger (user_id, poll_id, reason, delta) values (new.user_id, new.poll_id, 'stake', -new.stake)
        on conflict (user_id, poll_id, reason) where poll_id is not null do update set delta = excluded.delta, created_at = now();
    end if;
    return null;
end $$;
drop trigger if exists poll_votes_coins on poll_votes;
create trigger poll_votes_coins after insert or update or delete on poll_votes
    for each row execute function public.poll_vote_coins();

-- counts and pots, for overlays (who voted and who staked what stays private)
create or replace function public.poll_recount() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
    pid uuid := coalesce(new.poll_id, old.poll_id);
begin
    update public.polls p set
        counts = coalesce((select jsonb_object_agg(v.choice::text, v.n) from (
            select choice, count(*) as n from public.poll_votes where poll_id = pid group by choice) v), '{}'::jsonb),
        pots = coalesce((select jsonb_object_agg(v.choice::text, v.s) from (
            select choice, sum(stake) as s from public.poll_votes where poll_id = pid group by choice) v), '{}'::jsonb)
    where p.id = pid;
    return null;
end $$;
-- refill pots for polls that existed before this migration
update polls p set pots = coalesce((select jsonb_object_agg(v.choice::text, v.s) from (
    select choice, sum(stake) as s from poll_votes where poll_id = p.id group by choice) v), '{}'::jsonb);

-- ---------- settling a prediction ----------
create or replace function public.poll_settle() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
    pot numeric;
    win numeric;
begin
    if new.kind <> 'predict' or old.answer is not distinct from new.answer then
        return null;
    end if;
    delete from public.coin_ledger where poll_id = new.id and reason = 'payout';
    if new.answer is null then
        return null;
    end if;
    select coalesce(sum(stake), 0), coalesce(sum(stake) filter (where choice = new.answer), 0) into pot, win
    from public.poll_votes where poll_id = new.id;
    if win > 0 then
        insert into public.coin_ledger (user_id, poll_id, reason, delta)
        select user_id, new.id, 'payout', round(stake * greatest(pot / win, 1.5))::int
        from public.poll_votes where poll_id = new.id and choice = new.answer and stake > 0;
    end if;
    return null;
end $$;
drop trigger if exists polls_settle on polls;
create trigger polls_settle after update of answer on polls
    for each row execute function public.poll_settle();

-- ---------- reading it ----------
create or replace function public.coin_name(p public.profiles) returns text
language sql immutable set search_path = '' as $$
    select coalesce(nullif(btrim(p.nickname), ''), nullif(btrim(p.display_name), ''), regexp_replace(coalesce(p.username, 'Someone'), '#0$', ''));
$$;

-- Top holders. Public (overlays and the venue TV can't log in). Only people who've
-- played (voted or staked) are listed. No ids, just names; is_me marks the viewer.
create or replace function public.coin_leaderboard(n int default 10)
returns table (rank int, name text, avatar_url text, coins int, right_calls int, is_me boolean)
language sql stable security definer set search_path = '' as $$
    select (rank() over (order by b.bal desc))::int, public.coin_name(p), p.avatar_url, b.bal, b.wins, p.id = auth.uid()
    from (
        select user_id, (1000 + sum(delta))::int as bal, count(*) filter (where reason = 'payout')::int as wins
        from public.coin_ledger group by user_id
    ) b
    join public.profiles p on p.id = b.user_id
    order by b.bal desc, 2
    limit least(greatest(n, 1), 100);
$$;
revoke all on function public.coin_leaderboard(int) from public;
grant execute on function public.coin_leaderboard(int) to anon, authenticated;

-- The viewer's wallet: balance, coins riding on open predictions, rank and how many play.
create or replace function public.my_coins() returns jsonb
language sql stable security definer set search_path = '' as $$
    with b as (
        select user_id, 1000 + sum(delta) as bal from public.coin_ledger group by user_id
    ), me as (
        select public.coin_balance(auth.uid()) as bal
    )
    select jsonb_build_object(
        'coins', me.bal,
        'staked', coalesce((select sum(v.stake) from public.poll_votes v join public.polls p on p.id = v.poll_id
                            where v.user_id = auth.uid() and p.answer is null), 0),
        'rank', case when exists (select 1 from public.coin_ledger where user_id = auth.uid())
                     then (select count(*) from b where b.bal > me.bal) + 1 end,
        'players', (select count(*) from b)
    ) from me;
$$;
revoke all on function public.my_coins() from public, anon;
grant execute on function public.my_coins() to authenticated;

-- The biggest winners of a settled prediction, for the result on stream. Public.
create or replace function public.poll_winners(p_poll uuid, n int default 5)
returns table (name text, avatar_url text, stake int, payout int)
language sql stable security definer set search_path = '' as $$
    select public.coin_name(p), p.avatar_url, v.stake, l.delta
    from public.coin_ledger l
    join public.poll_votes v on v.poll_id = l.poll_id and v.user_id = l.user_id
    join public.profiles p on p.id = l.user_id
    where l.poll_id = p_poll and l.reason = 'payout'
    order by l.delta desc, 1
    limit least(greatest(n, 1), 20);
$$;
revoke all on function public.poll_winners(uuid, int) from public;
grant execute on function public.poll_winners(uuid, int) to anon, authenticated;
