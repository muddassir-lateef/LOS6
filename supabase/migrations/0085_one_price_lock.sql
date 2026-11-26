-- One lock for the crowd's ratings and the fantasy prices.
--   * Fantasy prices move with Crowd scouting while the scouting report is open; locking the report freezes
--     them on the spot (and the crew's Undo, reopening it, lets them move again).
--   * fantasy_state.prices_lock_at is the deadline: once it passes, the next read or answer locks the scouting
--     report itself (so the two never disagree). It can't be reopened while the deadline is behind it: the crew
--     moves the deadline first (fantasy_set_price_lock).
--   * The final whistle pays the fantasy league's top 3 if nobody has yet (its Undo takes them back too), so
--     the order can't go wrong.

alter table public.fantasy_state add column if not exists paid_by_whistle boolean not null default false;

-- prices move while the scouting report is open and the deadline hasn't passed
create or replace function public.fantasy_prices_live() returns boolean
language sql stable security definer set search_path = '' as $$
    select coalesce((select s.open and (f.prices_lock_at is null or now() < f.prices_lock_at)
                     from public.fantasy_state f, public.scout_state s where f.id = 1 and s.id = 1), false);
$$;
grant execute on function public.fantasy_prices_live() to anon, authenticated;

-- past the deadline: lock the scouting report (its trigger freezes the prices). Safe to call from anywhere.
create or replace function public.fantasy_sync() returns void
language plpgsql security definer set search_path = '' as $$
begin
    update public.scout_state s set open = false, updated_at = now()
    from public.fantasy_state f
    where s.id = 1 and f.id = 1 and s.open and f.prices_lock_at is not null and now() >= f.prices_lock_at;
end $$;
revoke all on function public.fantasy_sync() from public;
grant execute on function public.fantasy_sync() to anon, authenticated;

-- the scouting report's switch: locking freezes the fantasy prices; reopening past the deadline is refused
create or replace function public.scout_state_lock() returns trigger
language plpgsql security definer set search_path = '' as $$
declare dl timestamptz := (select prices_lock_at from public.fantasy_state where id = 1);
begin
    if new.open and not old.open and dl is not null and now() >= dl then
        raise exception 'The price lock (%) has passed: move it later first, then reopen Crowd scouting.',
            to_char(dl at time zone 'Asia/Karachi', 'Dy DD Mon, HH12:MI am') using errcode = '22023';
    end if;
    if old.open and not new.open then
        update public.fantasy_state set prices = public.fantasy_price_list(), team_ratings = public.fantasy_team_ratings_now(),
            priced_at = now(), updated_at = now()
        where id = 1 and prices is not null;
    end if;
    return new;
end $$;
drop trigger if exists scout_state_lock on public.scout_state;
create trigger scout_state_lock before update of open on public.scout_state for each row execute function public.scout_state_lock();

-- the crew moves the deadline (returns the old one, for Undo). A time already gone locks scouting now.
create or replace function public.fantasy_set_price_lock(p_at timestamptz) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare was timestamptz;
begin
    if not public.is_admin() then raise exception 'Only the crew can move the price lock.' using errcode = '42501'; end if;
    select prices_lock_at into was from public.fantasy_state where id = 1 for update;
    update public.fantasy_state set prices_lock_at = p_at, updated_at = now(), updated_by = auth.uid() where id = 1;
    perform public.fantasy_sync();
    return jsonb_build_object('was', was, 'at', p_at, 'scout_open', (select open from public.scout_state where id = 1));
end $$;
revoke all on function public.fantasy_set_price_lock(timestamptz) from public, anon;
grant execute on function public.fantasy_set_price_lock(timestamptz) to authenticated;

-- an answer after the deadline finds the report locked
CREATE OR REPLACE FUNCTION public.scout_submit(p_team_order integer[], p_tiers jsonb, p_ratings jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
    me uuid := auth.uid();
    st public.scout_state;
    rated int;
    paid boolean;
    coins int := 0;
begin
    if me is null then raise exception 'Sign in to fill in the scouting report.'; end if;
    perform public.fantasy_sync();
    select * into st from public.scout_state where id = 1;
    if not coalesce(st.open, false) then raise exception 'The scouting report is locked.'; end if;

    insert into public.scout_responses (user_id, team_order, tiers, is_player, submitted_at, updated_at)
    values (me, '{}', '{}'::jsonb, exists (select 1 from public.scout_players() sp where sp.player_id = me), now(), now())
    on conflict (user_id) do update set team_order = '{}', tiers = '{}'::jsonb, is_player = excluded.is_player, updated_at = now();

    delete from public.scout_ratings where user_id = me;
    insert into public.scout_ratings (user_id, player_id, strategy, macro, micro, teamwork)
    select me, (r ->> 'player')::uuid,
        round(least(10, greatest(1, (r ->> 'strategy')::numeric)), 1), round(least(10, greatest(1, (r ->> 'macro')::numeric)), 1),
        round(least(10, greatest(1, (r ->> 'micro')::numeric)), 1), round(least(10, greatest(1, (r ->> 'teamwork')::numeric)), 1)
    from jsonb_array_elements(coalesce(p_ratings, '[]'::jsonb)) r
    where (r ->> 'player') <> me::text
      and exists (select 1 from public.scout_players() sp where sp.player_id::text = (r ->> 'player'))
    on conflict do nothing;

    select count(*) into rated from public.scout_ratings where user_id = me;
    select exists (select 1 from public.coin_ledger where user_id = me and reason = 'scout') into paid;
    if not paid and rated >= 3 and st.coins > 0 and not public.coins_frozen() then
        insert into public.coin_ledger (user_id, reason, delta) values (me, 'scout', st.coins);
        coins := st.coins;
    end if;
    update public.scout_state set answers_at = now() where id = 1;
    return jsonb_build_object('rated', rated, 'coins', coins, 'paid', paid or coins > 0, 'needs', case when paid or coins > 0 or rated >= 3 then null else 'players' end);
end $function$;

-- the final whistle pays the fantasy top 3 first (if there's a league and nobody paid it), so their prizes
-- count toward the coin champion; its Undo takes back what it paid
create or replace function public.coin_final_whistle() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    open_n int;
    champ record;
    fl jsonb := null;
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
    if exists (select 1 from public.fantasy_state where id = 1 and paid_at is null and prices is not null)
       and exists (select 1 from public.fantasy_entries) then
        fl := public.fantasy_payout() -> 'paid';
        update public.fantasy_state set paid_by_whistle = true where id = 1;
    end if;
    select user_id, name, coins into champ from public.coin_standings_staff(200) where prize_rank = 1;
    update public.coin_race set frozen_at = now(), frozen_by = auth.uid(),
        champion_user = champ.user_id, champion_name = champ.name, champion_coins = champ.coins where id = 1;
    return jsonb_build_object('champion', champ.name, 'coins', champ.coins, 'fantasy', fl);
end $$;

create or replace function public.coin_reopen_race() returns void
language plpgsql security definer set search_path = '' as $$
begin
    if not public.is_admin() then
        raise exception 'Only the crew can do that' using errcode = '42501';
    end if;
    update public.coin_race set frozen_at = null, frozen_by = null, champion_user = null, champion_name = null, champion_coins = null where id = 1;
    if (select paid_by_whistle from public.fantasy_state where id = 1) then
        perform public.fantasy_payout(true);
        update public.fantasy_state set paid_by_whistle = false where id = 1;
    end if;
end $$;
revoke all on function public.coin_final_whistle() from public, anon;
revoke all on function public.coin_reopen_race() from public, anon;
grant execute on function public.coin_final_whistle() to authenticated;
grant execute on function public.coin_reopen_race() to authenticated;

-- a payout by hand (or its Undo) is the crew's own: the whistle's Undo leaves it alone
create or replace function public.fantasy_payout_flag() returns trigger
language plpgsql set search_path = '' as $$
begin
    if new.paid_at is distinct from old.paid_at and not (new.paid_by_whistle and not old.paid_by_whistle) then
        new.paid_by_whistle := false;
    end if;
    return new;
end $$;
drop trigger if exists fantasy_payout_flag on public.fantasy_state;
create trigger fantasy_payout_flag before update on public.fantasy_state for each row execute function public.fantasy_payout_flag();
