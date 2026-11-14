-- 1. Phone replay remote: the phone (/remote) writes a command; the one dashboard connected
--    to OBS claims it (update ... where claimed_at is null) and runs it, then writes the result.
-- 2. Predictor of the day: the best predictor of a day (Pakistan time), crowned by the crew
--    with a bonus of Indie Coins (undoable), and everyone's streak of right calls.

-- ---------------------------------------------------------------- remote commands
create table if not exists remote_commands (
    id          uuid primary key default gen_random_uuid(),
    cmd         text not null check (cmd in ('clip', 'replay', 'last', 'stop')),
    args        jsonb not null default '{}'::jsonb,
    created_by  uuid references profiles on delete set null default auth.uid(),
    created_at  timestamptz not null default now(),
    claimed_by  uuid references profiles on delete set null,
    claimed_at  timestamptz,
    done_at     timestamptz,
    ok          boolean,
    result      text check (char_length(result) <= 300)
);
create index if not exists remote_commands_created_idx on remote_commands (created_at desc);
alter table remote_commands enable row level security;
drop policy if exists "remote: staff" on remote_commands;
create policy "remote: staff" on remote_commands for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on remote_commands from anon;
grant select, insert, update on remote_commands to authenticated;

-- old commands go away by themselves (a day is plenty)
create or replace function public.remote_commands_tidy() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    delete from public.remote_commands where created_at < now() - interval '1 day';
    return new;
end $$;
drop trigger if exists remote_commands_tidy on remote_commands;
create trigger remote_commands_tidy after insert on remote_commands
    for each statement execute function public.remote_commands_tidy();

do $$ begin
    alter publication supabase_realtime add table remote_commands;
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------- predictor of the day
-- One crowned predictor per day. Read through day_predictors() (names only, like the leaderboard).
create table if not exists day_awards (
    day         date primary key,
    user_id     uuid not null references profiles on delete cascade,
    right_calls int not null,
    won         int not null,
    bonus       int not null check (bonus between 0 and 1000),
    ledger_id   bigint references coin_ledger on delete set null,
    created_by  uuid references profiles on delete set null default auth.uid(),
    created_at  timestamptz not null default now()
);
alter table day_awards enable row level security;
drop policy if exists "day awards: staff read" on day_awards;
create policy "day awards: staff read" on day_awards for select to authenticated using (public.is_admin());
revoke all on day_awards from anon, authenticated;
grant select on day_awards to authenticated;

-- Right calls in a row, newest settled prediction first (stops at the first wrong one).
create or replace function public.prediction_streak(u uuid) returns int
language sql stable security definer set search_path = '' as $$
    with mine as (
        select (v.choice = p.answer) as right_call, row_number() over (order by p.created_at desc) as i
        from public.poll_votes v join public.polls p on p.id = v.poll_id
        where v.user_id = u and p.kind = 'predict' and p.answer is not null
    )
    select coalesce((select min(i) - 1 from mine where not right_call), (select count(*) from mine))::int;
$$;
revoke all on function public.prediction_streak(uuid) from public, anon, authenticated;

-- Each person's right calls on predictions settled that day, ordered: right calls, then coins won.
-- day = the event day of the prediction (Pakistan time; a day runs until 4 am, the nights go late). Public (the recap page and overlays can't log in).
create or replace function public.day_predictors(p_day date, n int default 10)
returns table (rank int, name text, avatar_url text, right_calls int, calls int, won int, streak int, crowned boolean, bonus int, is_me boolean)
language sql stable security definer set search_path = '' as $$
    with ps as (
        select id, answer from public.polls
        where kind = 'predict' and answer is not null
          and ((created_at at time zone 'Asia/Karachi') - interval '4 hours')::date = p_day
    ), per as (
        select v.user_id,
               count(*) filter (where v.choice = ps.answer)::int as right_calls,
               count(*)::int as calls,
               coalesce((select sum(l.delta) from public.coin_ledger l
                         where l.user_id = v.user_id and l.poll_id in (select id from ps) and l.reason in ('stake', 'payout')), 0)::int as won
        from public.poll_votes v join ps on ps.id = v.poll_id
        group by v.user_id
    ), aw as (select * from public.day_awards where day = p_day)
    select (rank() over (order by per.right_calls desc, per.won desc))::int,
           public.coin_name(p), p.avatar_url, per.right_calls, per.calls, per.won,
           public.prediction_streak(per.user_id),
           aw.user_id is not null, coalesce(aw.bonus, 0), p.id = auth.uid()
    from per join public.profiles p on p.id = per.user_id
    left join aw on aw.user_id = per.user_id
    where per.right_calls > 0
    order by per.right_calls desc, per.won desc, 2
    limit least(greatest(n, 1), 50);
$$;

-- The viewer's own streak and best day (for the spectator app).
create or replace function public.my_streak() returns jsonb
language sql stable security definer set search_path = '' as $$
    select jsonb_build_object(
        'streak', public.prediction_streak(auth.uid()),
        'crowned', (select coalesce(jsonb_agg(day order by day), '[]'::jsonb) from public.day_awards where user_id = auth.uid())
    );
$$;
revoke all on function public.my_streak() from public, anon;
grant execute on function public.my_streak() to authenticated;
revoke all on function public.day_predictors(date, int) from public;
grant execute on function public.day_predictors(date, int) to anon, authenticated;

-- Crown the day's top predictor (staff): records the award and pays the bonus as a 'bonus'
-- ledger row. Re-crowning a day replaces the earlier award (its bonus is taken back).
create or replace function public.crown_predictor(p_day date, p_bonus int default 250) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    top record;
    lid bigint;
begin
    if not public.is_admin() then
        raise exception 'Only the crew can crown the predictor of the day' using errcode = '42501';
    end if;
    if p_bonus < 0 or p_bonus > 1000 then
        raise exception 'The bonus must be 0 to 1,000 Indie Coins' using errcode = '22023';
    end if;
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
    if p_bonus > 0 then
        insert into public.coin_ledger (user_id, poll_id, reason, delta) values (top.user_id, null, 'bonus', p_bonus) returning id into lid;
    end if;
    insert into public.day_awards (day, user_id, right_calls, won, bonus, ledger_id)
    values (p_day, top.user_id, top.right_calls, top.won, p_bonus, lid);
    return jsonb_build_object('day', p_day, 'name', top.name, 'right_calls', top.right_calls, 'won', top.won, 'bonus', p_bonus,
                              'streak', public.prediction_streak(top.user_id));
end $$;

-- Takes a day's crown back, bonus and all (undo). Returns whether there was one.
create or replace function public.uncrown_predictor(p_day date) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
    a public.day_awards;
begin
    if not public.is_admin() then
        raise exception 'Only the crew can do that' using errcode = '42501';
    end if;
    select * into a from public.day_awards where day = p_day;
    if a is null then return false; end if;
    delete from public.day_awards where day = p_day;
    if a.ledger_id is not null then delete from public.coin_ledger where id = a.ledger_id; end if;
    return true;
end $$;
revoke all on function public.crown_predictor(date, int) from public, anon;
revoke all on function public.uncrown_predictor(date) from public, anon;
grant execute on function public.crown_predictor(date, int) to authenticated;
grant execute on function public.uncrown_predictor(date) to authenticated;

-- tournament reset also clears the crowns (their bonus rows go with the ledger)
create or replace function public.day_awards_reset() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    delete from public.day_awards where bonus > 0 and (ledger_id is null or not exists (select 1 from public.coin_ledger l where l.id = ledger_id));
    return null;
end $$;
drop trigger if exists day_awards_reset on coin_ledger;
create trigger day_awards_reset after delete on coin_ledger
    for each statement execute function public.day_awards_reset();
