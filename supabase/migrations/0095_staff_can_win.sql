-- Crew and admins can win too (December 2026): they bet, vote and play like everyone else, and the coin champion
-- prize is open to them as well. Before, coin_standings and coin_standings_staff (migration 0054) left out every
-- crew and admin account. Still: signed up for LOS6 and not excluded by hand (coin_ineligible). The final whistle
-- reads coin_standings_staff, so it follows.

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

