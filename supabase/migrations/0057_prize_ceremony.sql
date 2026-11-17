-- The prize ceremony (dashboard → Prizes, overlay /overlay/prizes).
--
--   prize_awards: who got which item (one row per unit, "<slug>#<n>" from lib/prizes.ts), how
--     (draft: the top 3 teams pick in order; wheel: the weighted draw for the other 9 players;
--     caster / caster2 / coin: the fixed awards). A player gets one draft or wheel item at most.
--   prize_spins: every spin of the wheel, with the entries and their tickets, and who it landed
--     on. The server picks (random, weighted by tickets) and keeps the record, so a spin can't be
--     quietly redone; a real mistake is undone by deleting the award, and any re-spin is logged.
-- Run on stream by an admin (prizes are admin-only, like the Event fund).

create table if not exists prize_awards (
    unit        text primary key,
    user_id     uuid,                    -- the player's id from the published teams (no link: a deleted account can still be awarded)
    winner      text not null,
    category    text not null check (category in ('draft', 'wheel', 'caster', 'caster2', 'coin')),
    pick_no     int,
    awarded_at  timestamptz not null default now(),
    awarded_by  uuid references profiles on delete set null default auth.uid()
);
alter table prize_awards drop constraint if exists prize_awards_user_id_fkey;
create unique index if not exists prize_awards_one_per_player on prize_awards (user_id) where category in ('draft', 'wheel') and user_id is not null;
alter table prize_awards enable row level security;
drop policy if exists "prize awards: read" on prize_awards;
create policy "prize awards: read" on prize_awards for select using (true);
drop policy if exists "prize awards: staff" on prize_awards;
create policy "prize awards: staff" on prize_awards for all to authenticated using (public.is_full_admin()) with check (public.is_full_admin());
grant select on prize_awards to anon, authenticated;
grant insert, update, delete on prize_awards to authenticated;

create table if not exists prize_spins (
    id          bigint generated always as identity primary key,
    entries     jsonb not null,          -- [{user_id, name, tickets}]
    winner_user uuid,
    winner      text not null,
    created_at  timestamptz not null default now(),
    created_by  uuid references profiles on delete set null default auth.uid()
);
alter table prize_spins enable row level security;
drop policy if exists "prize spins: read" on prize_spins;
create policy "prize spins: read" on prize_spins for select using (true);
grant select on prize_spins to anon, authenticated;

do $$ begin
    alter publication supabase_realtime add table prize_awards;
exception when duplicate_object then null; end $$;
do $$ begin
    alter publication supabase_realtime add table prize_spins;
exception when duplicate_object then null; end $$;

-- One spin: picks an entry at random, weighted by tickets, records it and returns it.
create or replace function public.prize_spin(p_entries jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    total numeric := 0;
    r numeric;
    e jsonb;
    pick jsonb;
    sid bigint;
begin
    if not public.is_full_admin() then
        raise exception 'Only admins can spin the prize wheel' using errcode = '42501';
    end if;
    perform pg_advisory_xact_lock(hashtext('prize_spin'));   -- one spin at a time
    -- the last spin's winner must choose their item first (a double click can't drop them)
    if exists (select 1 from public.prize_spins sp where sp.id = (select max(id) from public.prize_spins)
               and sp.winner_user is not null
               and not exists (select 1 from public.prize_awards a where a.user_id = sp.winner_user and a.category in ('draft', 'wheel'))) then
        raise exception 'The last spin''s winner hasn''t chosen their item yet' using errcode = '22023';
    end if;
    if jsonb_typeof(p_entries) <> 'array' or jsonb_array_length(p_entries) = 0 then
        raise exception 'Nobody on the wheel' using errcode = '22023';
    end if;
    for e in select * from jsonb_array_elements(p_entries) loop
        if coalesce((e ->> 'tickets')::numeric, 0) <= 0 then
            raise exception 'Every entry needs at least one ticket' using errcode = '22023';
        end if;
        total := total + (e ->> 'tickets')::numeric;
    end loop;
    r := random() * total;
    for e in select * from jsonb_array_elements(p_entries) loop
        r := r - (e ->> 'tickets')::numeric;
        if r < 0 then pick := e; exit; end if;
    end loop;
    if pick is null then pick := p_entries -> (jsonb_array_length(p_entries) - 1); end if;
    insert into public.prize_spins (entries, winner_user, winner)
    values (p_entries, nullif(pick ->> 'user_id', '')::uuid, pick ->> 'name') returning id into sid;
    return pick || jsonb_build_object('spin', sid);
end $$;
revoke all on function public.prize_spin(jsonb) from public, anon;
grant execute on function public.prize_spin(jsonb) to authenticated;

-- ---------------------------------------------------------------- the tournament reset, updated
-- Also: the coin race (0054), the best caster vote (0055) and the prize ceremony (this file).
CREATE OR REPLACE FUNCTION public.reset_tournament(p_confirm text, p_clips boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
    n_series int; n_polls int; n_drafts int; n_clips int := 0;
begin
    if not public.is_full_admin() then
        raise exception 'Only admins can reset the tournament' using errcode = '42501';
    end if;
    if p_confirm is distinct from 'RESET' then
        raise exception 'Type RESET to confirm' using errcode = '22023';
    end if;
    perform set_config('los6.resetting', 'on', true);       -- lets settled predictions and frozen coins go (0054)

    delete from public.series_clock where true;             -- before the series update, so its trigger has nothing to end
    update public.series set
        status = 'upcoming', score_a = 0, score_b = 0,
        team_a = case when seed_a is not null then null else team_a end,
        team_b = case when seed_b is not null then null else team_b end,
        updated_at = now()
    where true;
    get diagnostics n_series = row_count;

    delete from public.polls where true;                    -- votes and their coins go with them (cascade)
    get diagnostics n_polls = row_count;
    delete from public.coin_ledger where true;              -- anything left (bonuses): everyone back to 1,000
    delete from public.day_awards where true;               -- predictor of the day crowns (0046)
    update public.coin_race set frozen_at = null, frozen_by = null, champion_user = null, champion_name = null, champion_coins = null where id = 1;   -- the coin race starts again (0054)
    delete from public.coin_ineligible where true;          -- exclusions from a test run don't carry over
    delete from public.caster_votes where true;             -- best caster vote (0055)
    delete from public.prize_awards where true;             -- prize ceremony (0057)
    delete from public.prize_spins where true;
    update public.caster_award set status = 'closed', updated_at = now() where id = 1;
    delete from public.series_games where true;             -- the game log (maps, civs, who played what)
    delete from public.series_drafts where true;
    get diagnostics n_drafts = row_count;
    delete from public.series_clock where true;             -- (deleting drafts never adds rows; this is belt and braces)
    delete from public.assistant_usage where true;
    if p_clips then
        delete from public.highlights where true;
        get diagnostics n_clips = row_count;
    end if;

    -- broadcast screen state back to its defaults; the crew's settings stay
    update public.hub_state h set
        state = jsonb_strip_nulls(jsonb_build_object(
            'timing', h.state -> 'timing',
            'casters', h.state -> 'casters',
            'tv', jsonb_build_object('message', '', 'pin', null, 'off', coalesce(h.state -> 'tv' -> 'off', '[]'::jsonb)),
            'show', jsonb_build_object('standingsView', 'table', 'poll', null, 'pollUntil', null, 'champion', null, 'clock', h.state -> 'show' -> 'clock', 'look', h.state -> 'show' -> 'look')
        )) || jsonb_build_object('tv', jsonb_build_object('message', '', 'pin', null, 'off', coalesce(h.state -> 'tv' -> 'off', '[]'::jsonb))),
        updated_at = now(),
        updated_by = auth.uid()
    where h.id = 1;

    return jsonb_build_object('series', n_series, 'polls', n_polls, 'drafts', n_drafts, 'clips', n_clips);
end $function$;
