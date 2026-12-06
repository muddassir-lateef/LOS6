-- Indy Coin, fair enough to carry a prize (the coin champion: most Indy Coins at the final whistle).
--
-- 1. Plain pot split. Right callers share the whole pot by stake, plus the house's top-up for that
--    prediction (polls.house_bonus: 100 by default, 2,000 on Grand Final predictions), shared the
--    same way but never more than a caller's own stake (so a tiny lone bet can't scoop it). No more
--    "at least 1.5x back": that minted coins whenever most people backed the same side, which made
--    all-in on the favourite the winning strategy.
-- 2. Players can't stake on predictions about their own series (predictions are tied to the series
--    that's live when they're opened).
-- 3. Every prediction has a voting window (3 min if none was given), and the ones about a series
--    lock when its next game starts (Start game), so nobody bets on a game already under way.
-- 4. A settled prediction can't be deleted: reopen it first (takes the payouts back), then delete
--    it to refund every stake. A reset still clears everything.
-- 5. Predictor of the day: a fixed 250 bonus (no more choosing the amount).
-- 6. Comeback coins: once a day (Pakistan time, the day starts at 4 am like the rest), anyone whose
--    coins plus open stakes are under 100 is topped back up to 100. Claimed by the app.
-- 7. The final whistle: the crew freezes the coin race once every prediction is settled (or
--    deleted). After that no coin moves. The coin champion is the top eligible person: signed up
--    for LOS6, not crew or admin, not excluded by the crew. Ties: more right calls, then whoever
--    got to that balance first.

-- ---------------------------------------------------------------- house top-up
alter table polls add column if not exists house_bonus int;
alter table polls drop constraint if exists polls_house_bonus_check;
alter table polls add constraint polls_house_bonus_check check (house_bonus is null or house_bonus between 0 and 20000);

alter table coin_ledger drop constraint if exists coin_ledger_reason_check;
alter table coin_ledger add constraint coin_ledger_reason_check check (reason in ('vote', 'stake', 'payout', 'bonus', 'comeback')) not valid; -- not valid: re-runs don't trip on later reasons (0079 sets the full list)

-- predictions: tied to the live series, always on a timer, the house top-up set
create or replace function public.polls_predict_defaults() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    if new.kind <> 'predict' then return new; end if;
    -- a prediction that has been settled never takes votes again (the result is known)
    if tg_op = 'UPDATE' and old.answer is not null and new.status = 'open' then
        new.status := 'locked';
    end if;
    -- the series on air, else the next one up (a prediction opened in the break before it)
    if tg_op = 'INSERT' and new.series_id is null then
        select id into new.series_id from public.series where status = 'live' order by position limit 1;
        if new.series_id is null then
            select id into new.series_id from public.series where status = 'upcoming' order by position limit 1;
        end if;
    end if;
    if new.status = 'open' and new.vote_secs is null and new.closes_at is null then
        new.vote_secs := 180;
    end if;
    if new.house_bonus is null then
        new.house_bonus := case when exists (select 1 from public.series s where s.id = new.series_id and s.stage = 'final') then 2000 else 100 end;
    end if;
    return new;
end $$;
-- named to run before polls_window (0050), which turns vote_secs into closes_at
drop trigger if exists polls_a_predict_defaults on polls;
create trigger polls_a_predict_defaults before insert or update on public.polls
    for each row execute function public.polls_predict_defaults();

-- ---------------------------------------------------------------- the final whistle
create table if not exists coin_race (
    id          int primary key default 1 check (id = 1),
    frozen_at   timestamptz,
    frozen_by   uuid references profiles on delete set null
);
-- the coin champion, locked in when the whistle blows (later changes to sign-ups or roles can't move it)
alter table coin_race add column if not exists champion_user uuid references profiles on delete set null;
alter table coin_race add column if not exists champion_name text;
alter table coin_race add column if not exists champion_coins int;
insert into coin_race (id) values (1) on conflict do nothing;
alter table coin_race enable row level security;
drop policy if exists "coin race: read" on coin_race;
create policy "coin race: read" on coin_race for select using (true);
grant select on coin_race to anon, authenticated;
do $$ begin
    alter publication supabase_realtime add table coin_race;
exception when duplicate_object then null; end $$;

create or replace function public.coins_frozen() returns boolean
language sql stable security definer set search_path = '' as $$
    select coalesce((select frozen_at is not null from public.coin_race where id = 1), false);
$$;
grant execute on function public.coins_frozen() to anon, authenticated;

-- no coin moves after the final whistle (a tournament reset still may)
create or replace function public.coin_ledger_frozen() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
    f timestamptz;
begin
    -- FOR SHARE: waits for a final whistle in progress, so nothing slips in after it
    select frozen_at into f from public.coin_race where id = 1 for share;
    if f is not null and coalesce(current_setting('los6.resetting', true), '') <> 'on' then
        raise exception 'The coin race is over (final whistle): no more Indy Coin changes' using errcode = '42501';
    end if;
    return coalesce(new, old);
end $$;
drop trigger if exists coin_ledger_frozen on coin_ledger;
create trigger coin_ledger_frozen before insert or update or delete on coin_ledger
    for each row execute function public.coin_ledger_frozen();

-- ---------------------------------------------------------------- who plays in a series
create or replace function public.plays_in_series(u uuid, sid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
    select exists (
        select 1 from public.series s
        join public.published_teams pt on pt.id = 1
        cross join lateral jsonb_array_elements(
            coalesce(pt.data -> 'teams' -> s.team_a -> 'players', '[]'::jsonb) ||
            coalesce(pt.data -> 'teams' -> s.team_b -> 'players', '[]'::jsonb)) p
        where s.id = sid and p ->> 'user_id' = u::text);
$$;
revoke all on function public.plays_in_series(uuid, uuid) from public, anon;
grant execute on function public.plays_in_series(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------- votes and stakes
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
    if sid is not null and public.plays_in_series(new.user_id, sid) then
        raise exception 'You play in this series, so you can''t stake on it' using errcode = '42501';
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

-- a plain poll still counts after the final whistle, it just pays no coins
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
        if not public.coins_frozen() then
            insert into public.coin_ledger (user_id, poll_id, reason, delta) values (new.user_id, new.poll_id, 'vote', 10)
            on conflict (user_id, poll_id, reason) where poll_id is not null do nothing;
        end if;
    else
        insert into public.coin_ledger (user_id, poll_id, reason, delta) values (new.user_id, new.poll_id, 'stake', -new.stake)
        on conflict (user_id, poll_id, reason) where poll_id is not null do update set delta = excluded.delta, created_at = now();
    end if;
    return null;
end $$;

-- ---------------------------------------------------------------- settling: plain pot split + house top-up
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
        -- the pot by stake, plus a share of the house top-up (at most the stake again: no farming it with tiny bets)
        select user_id, new.id, 'payout', round(stake * pot / win + least(stake, stake * coalesce(new.house_bonus, 0) / win))::int
        from public.poll_votes where poll_id = new.id and choice = new.answer and stake > 0;
    end if;
    return null;
end $$;

-- ---------------------------------------------------------------- a settled prediction stays
create or replace function public.polls_keep_settled() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    if old.kind = 'predict' and old.answer is not null and coalesce(current_setting('los6.resetting', true), '') <> 'on' then
        raise exception 'This prediction is settled. Reopen it first (that takes the payouts back), then delete it to refund every stake.' using errcode = '42501';
    end if;
    return old;
end $$;
drop trigger if exists polls_keep_settled on polls;
create trigger polls_keep_settled before delete on polls
    for each row execute function public.polls_keep_settled();

-- ---------------------------------------------------------------- lock at Start game
create or replace function public.predictions_lock_on_start() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    if new.game > 0 then
        update public.polls set status = 'locked'
        where kind = 'predict' and status = 'open' and series_id = new.series_id;
    end if;
    return null;
end $$;
drop trigger if exists series_clock_lock_predictions on series_clock;
create trigger series_clock_lock_predictions after insert or update of started_at on series_clock
    for each row execute function public.predictions_lock_on_start();

-- ---------------------------------------------------------------- predictor of the day: fixed 250
create or replace function public.crown_predictor(p_day date, p_bonus int default 250) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    top record;
    lid bigint;
begin
    if not public.is_admin() then
        raise exception 'Only the crew can crown the predictor of the day' using errcode = '42501';
    end if;
    p_bonus := 250; -- fixed and published: the crew doesn't choose the amount
    perform public.uncrown_predictor(p_day);
    with ps as (
        select id, answer from public.polls
        where kind = 'predict' and answer is not null and ((created_at at time zone 'Asia/Karachi') - interval '4 hours')::date = p_day
    ), per as (
        select v.user_id,
               count(*) filter (where v.choice = ps.answer)::int as right_calls,
               coalesce((select sum(l.delta) from public.coin_ledger l
                         where l.user_id = v.user_id and l.poll_id in (select id from ps) and l.reason in ('stake', 'payout')), 0)::int as won
        from public.poll_votes v join ps on ps.id = v.poll_id
        group by v.user_id
    )
    select per.*, public.coin_name(p) as name into top
    from per join public.profiles p on p.id = per.user_id
    where per.right_calls > 0
    order by per.right_calls desc, per.won desc, public.coin_name(p)
    limit 1;
    if top is null then
        raise exception 'Nobody called a prediction right on %', p_day using errcode = '22023';
    end if;
    insert into public.coin_ledger (user_id, poll_id, reason, delta) values (top.user_id, null, 'bonus', p_bonus) returning id into lid;
    insert into public.day_awards (day, user_id, right_calls, won, bonus, ledger_id)
    values (p_day, top.user_id, top.right_calls, top.won, p_bonus, lid);
    return jsonb_build_object('day', p_day, 'name', top.name, 'right_calls', top.right_calls, 'won', top.won, 'bonus', p_bonus,
                              'streak', public.prediction_streak(top.user_id));
end $$;

-- ---------------------------------------------------------------- comeback coins
create or replace function public.claim_comeback() returns int
language plpgsql security definer set search_path = '' as $$
declare
    u uuid := auth.uid();
    d date := ((now() at time zone 'Asia/Karachi') - interval '4 hours')::date;
    have int;
    give int;
begin
    if u is null or public.coins_frozen() then return 0; end if;
    perform pg_advisory_xact_lock(hashtext('comeback:' || u::text));
    if not exists (select 1 from public.coin_ledger where user_id = u) then return 0; end if; -- hasn't played yet: still on 1,000
    if exists (select 1 from public.coin_ledger where user_id = u and reason = 'comeback'
               and ((created_at at time zone 'Asia/Karachi') - interval '4 hours')::date = d) then return 0; end if;
    have := public.coin_balance(u) + coalesce((select sum(v.stake) from public.poll_votes v join public.polls p on p.id = v.poll_id
                                               where v.user_id = u and p.answer is null), 0)::int;
    if have >= 100 then return 0; end if;
    give := 100 - have;
    insert into public.coin_ledger (user_id, poll_id, reason, delta) values (u, null, 'comeback', give);
    return give;
end $$;
revoke all on function public.claim_comeback() from public, anon;
grant execute on function public.claim_comeback() to authenticated;

-- ---------------------------------------------------------------- who can win the coin prize
create table if not exists coin_ineligible (
    user_id     uuid primary key references profiles on delete cascade,
    reason      text,
    created_by  uuid references profiles on delete set null default auth.uid(),
    created_at  timestamptz not null default now()
);
alter table coin_ineligible enable row level security;
drop policy if exists "coin ineligible: staff" on coin_ineligible;
create policy "coin ineligible: staff" on coin_ineligible for all to authenticated
    using (public.is_admin() and not public.coins_frozen()) with check (public.is_admin() and not public.coins_frozen());
grant select, insert, delete on coin_ineligible to authenticated;

-- The race, best first: balance, then right calls, then who reached that balance first. Public (the
-- stream shows it). eligible: can win the prize; prize_rank: place among the eligible.
create or replace function public.coin_standings(n int default 10)
returns table (rank int, prize_rank int, name text, avatar_url text, coins int, right_calls int, eligible boolean, is_me boolean)
language sql stable security definer set search_path = '' as $$
    with l as (
        select user_id, (1000 + sum(delta))::int as bal, count(*) filter (where reason = 'payout')::int as wins, max(created_at) as reached
        from public.coin_ledger group by user_id
    ), b as (
        -- everyone signed up counts, betting or not: someone who never staked is still on 1,000 (and had
        -- it from the start, so they "got there first" in a tie)
        select * from l
        union all
        select r.user_id, 1000, 0, '-infinity'::timestamptz from public.registrations r
        where not exists (select 1 from l where l.user_id = r.user_id)
    ), e as (
        select b.*, p.id, p.avatar_url, public.coin_name(p) as name, p.role::text as role,
               (exists (select 1 from public.registrations r where r.user_id = b.user_id)
                and p.role::text not in ('crew', 'admin')
                and not exists (select 1 from public.coin_ineligible x where x.user_id = b.user_id)) as ok
        from b join public.profiles p on p.id = b.user_id
    ), r as (
        select e.*, row_number() over (order by bal desc, wins desc, reached asc, user_id) as rk,
               case when ok then row_number() over (partition by ok order by bal desc, wins desc, reached asc, user_id) end as prk
        from e
    )
    select rk::int, prk::int, name, avatar_url, bal, wins, ok, id = auth.uid()
    from r order by rk limit least(greatest(n, 1), 100);
$$;
revoke all on function public.coin_standings(int) from public;
grant execute on function public.coin_standings(int) to anon, authenticated;

-- The staff view: user ids too, to exclude someone.
create or replace function public.coin_standings_staff(n int default 30)
returns table (user_id uuid, rank int, prize_rank int, name text, coins int, right_calls int, eligible boolean, why text)
language sql stable security definer set search_path = '' as $$
    with l as (
        select user_id, (1000 + sum(delta))::int as bal, count(*) filter (where reason = 'payout')::int as wins, max(created_at) as reached
        from public.coin_ledger group by user_id
    ), b as (
        select * from l
        union all
        select r.user_id, 1000, 0, '-infinity'::timestamptz from public.registrations r
        where not exists (select 1 from l where l.user_id = r.user_id)
    ), e as (
        select b.*, public.coin_name(p) as name,
               case when not exists (select 1 from public.registrations r where r.user_id = b.user_id) then 'not signed up'
                    when p.role::text in ('crew', 'admin') then 'crew or admin'
                    when exists (select 1 from public.coin_ineligible x where x.user_id = b.user_id) then 'excluded by the crew'
               end as why
        from b join public.profiles p on p.id = b.user_id
    ), r as (
        select e.*, row_number() over (order by bal desc, wins desc, reached asc, user_id) as rk,
               case when why is null then row_number() over (partition by (why is null) order by bal desc, wins desc, reached asc, user_id) end as prk
        from e
    )
    select user_id, rk::int, prk::int, name, bal, wins, why is null, why
    from r where public.is_admin() order by rk limit least(greatest(n, 1), 200);
$$;
revoke all on function public.coin_standings_staff(int) from public, anon;
grant execute on function public.coin_standings_staff(int) to authenticated;

-- The final whistle (staff). Refuses while a prediction with stakes isn't settled yet.
create or replace function public.coin_final_whistle() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    open_n int;
    champ record;
begin
    if not public.is_admin() then
        raise exception 'Only the crew can blow the final whistle' using errcode = '42501';
    end if;
    perform 1 from public.coin_race where id = 1 for update;   -- coin writes wait from here on
    if public.coins_frozen() then
        raise exception 'The final whistle has already been blown' using errcode = '22023';
    end if;
    select count(*) into open_n from public.polls p
    where p.kind = 'predict' and p.answer is null and exists (select 1 from public.poll_votes v where v.poll_id = p.id and v.stake > 0);
    if open_n > 0 then
        raise exception '% prediction(s) with stakes aren''t settled yet: settle them, or delete them to refund', open_n using errcode = '22023';
    end if;
    select user_id, name, coins into champ from public.coin_standings_staff(200) where prize_rank = 1;
    update public.coin_race set frozen_at = now(), frozen_by = auth.uid(),
        champion_user = champ.user_id, champion_name = champ.name, champion_coins = champ.coins where id = 1;
    return jsonb_build_object('champion', champ.name, 'coins', champ.coins);
end $$;

create or replace function public.coin_reopen_race() returns void
language plpgsql security definer set search_path = '' as $$
begin
    if not public.is_admin() then
        raise exception 'Only the crew can do that' using errcode = '42501';
    end if;
    update public.coin_race set frozen_at = null, frozen_by = null, champion_user = null, champion_name = null, champion_coins = null where id = 1;
end $$;
revoke all on function public.coin_final_whistle() from public, anon;
revoke all on function public.coin_reopen_race() from public, anon;
grant execute on function public.coin_final_whistle() to authenticated;
grant execute on function public.coin_reopen_race() to authenticated;
