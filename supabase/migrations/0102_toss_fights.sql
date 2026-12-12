-- The toss fight: before a set's draft, one player from each team plays a Wehle Warriors match (/fight); the
-- winner chooses to be the host (Team A: first ban, first civ) or the guest (picks the first map). Replaces the
-- coin toss (the coin toss stays as a fallback on the draft page). Every set has one, the Grand Final included.
--
-- The fighters aren't logged in: each side's link carries a secret token, and the functions below take it. Only a
-- fighter's own token can report the result, and only the winner's token can choose. Everyone may read the rows
-- (the draft page and the stream show them) but the tokens are never readable: they're only in the crew's links.
create table if not exists public.toss_fights (
    id          uuid primary key default gen_random_uuid(),
    series_id   uuid not null references public.series on delete cascade,
    practice    boolean not null default false,
    team_a      text not null,                    -- the set's two teams (names, as on the draft page)
    team_b      text not null,
    room        text not null unique,             -- the fight room (also the watch link)
    status      text not null default 'waiting' check (status in ('waiting', 'decided', 'chosen', 'void')),
    winner      text check (winner in ('a', 'b')),
    choice      text check (choice in ('host', 'guest')),
    disputed    boolean not null default false,   -- the two fighters reported different winners
    created_by  uuid references public.profiles on delete set null,
    created_at  timestamptz not null default now(),
    decided_at  timestamptz,
    chosen_at   timestamptz
);
create index if not exists toss_fights_series_idx on public.toss_fights (series_id, created_at desc);

create table if not exists public.toss_fight_tokens (
    fight_id    uuid not null references public.toss_fights on delete cascade,
    side        text not null check (side in ('a', 'b')),
    token       text not null unique,
    reported    text check (reported in ('a', 'b')),
    primary key (fight_id, side)
);

alter table public.toss_fights enable row level security;
alter table public.toss_fight_tokens enable row level security;
drop policy if exists "toss fights: everyone reads" on public.toss_fights;
create policy "toss fights: everyone reads" on public.toss_fights for select to anon, authenticated using (true);
drop policy if exists "toss fights: admins write" on public.toss_fights;
create policy "toss fights: admins write" on public.toss_fights for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "toss fight tokens: admins" on public.toss_fight_tokens;
create policy "toss fight tokens: admins" on public.toss_fight_tokens for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select on public.toss_fights to anon, authenticated;
grant insert, update, delete on public.toss_fights to authenticated;
grant select, insert, update, delete on public.toss_fight_tokens to authenticated;

do $$ begin
    alter publication supabase_realtime add table public.toss_fights;
exception when duplicate_object then null; end $$;

-- The crew start one: a row plus a secret token per side. Returns the room and both tokens (for the links).
create or replace function public.toss_fight_start(p_series uuid, p_team_a text, p_team_b text, p_practice boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare f public.toss_fights; ta text; tb text;
begin
    if not public.is_admin() then raise exception 'Only the crew can start a toss fight' using errcode = '42501'; end if;
    -- an older unfinished one for the same set stops counting
    update public.toss_fights set status = 'void' where series_id = p_series and practice = p_practice and status in ('waiting', 'decided');
    insert into public.toss_fights (series_id, practice, team_a, team_b, room, created_by)
        values (p_series, p_practice, p_team_a, p_team_b, 'toss-' || substr(md5(gen_random_uuid()::text), 1, 10), auth.uid())
        returning * into f;
    ta := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
    tb := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
    insert into public.toss_fight_tokens (fight_id, side, token) values (f.id, 'a', ta), (f.id, 'b', tb);
    return jsonb_build_object('id', f.id, 'room', f.room, 'token_a', ta, 'token_b', tb);
end $$;

-- The fight page: what a token is for (no login needed).
create or replace function public.toss_fight_get(p_token text)
returns jsonb language sql security definer set search_path = public stable as $$
    select jsonb_build_object('id', f.id, 'series_id', f.series_id, 'room', f.room, 'side', t.side, 'team_a', f.team_a, 'team_b', f.team_b,
        'status', f.status, 'winner', f.winner, 'choice', f.choice, 'practice', f.practice)
    from public.toss_fight_tokens t join public.toss_fights f on f.id = t.fight_id
    where t.token = p_token;
$$;

-- A fighter reports who won ('a' or 'b'). The first report decides; a different second report marks it disputed
-- (the crew then settle it on the draft page).
create or replace function public.toss_fight_report(p_token text, p_winner text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare t public.toss_fight_tokens; f public.toss_fights;
begin
    if p_winner not in ('a', 'b') then raise exception 'bad winner'; end if;
    select * into t from public.toss_fight_tokens where token = p_token;
    if not found then raise exception 'Unknown toss fight link' using errcode = '42501'; end if;
    update public.toss_fight_tokens set reported = p_winner where fight_id = t.fight_id and side = t.side;
    select * into f from public.toss_fights where id = t.fight_id for update;
    if f.status = 'waiting' then
        update public.toss_fights set status = 'decided', winner = p_winner, decided_at = now() where id = f.id;
    elsif f.status in ('decided', 'chosen') and f.winner <> p_winner then
        update public.toss_fights set disputed = true where id = f.id;
    end if;
    return public.toss_fight_get(p_token);
end $$;

-- The winner chooses host or guest.
create or replace function public.toss_fight_choose(p_token text, p_choice text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare t public.toss_fight_tokens; f public.toss_fights;
begin
    if p_choice not in ('host', 'guest') then raise exception 'bad choice'; end if;
    select * into t from public.toss_fight_tokens where token = p_token;
    if not found then raise exception 'Unknown toss fight link' using errcode = '42501'; end if;
    select * into f from public.toss_fights where id = t.fight_id for update;
    if f.status <> 'decided' or f.winner <> t.side then raise exception 'Only the winner chooses' using errcode = '42501'; end if;
    update public.toss_fights set status = 'chosen', choice = p_choice, chosen_at = now() where id = f.id;
    return public.toss_fight_get(p_token);
end $$;

-- The crew settle it by hand (a no-show, a dispute, a technical problem): winner and choice.
create or replace function public.toss_fight_settle(p_id uuid, p_winner text, p_choice text)
returns void language plpgsql security definer set search_path = public as $$
begin
    if not public.is_admin() then raise exception 'Only the crew can settle a toss fight' using errcode = '42501'; end if;
    update public.toss_fights set status = 'chosen', winner = p_winner, choice = p_choice, disputed = false,
        decided_at = coalesce(decided_at, now()), chosen_at = now() where id = p_id;
end $$;

revoke all on function public.toss_fight_start(uuid, text, text, boolean) from public, anon;
grant execute on function public.toss_fight_start(uuid, text, text, boolean) to authenticated;
revoke all on function public.toss_fight_settle(uuid, text, text) from public, anon;
grant execute on function public.toss_fight_settle(uuid, text, text) to authenticated;
grant execute on function public.toss_fight_get(text) to anon, authenticated;
grant execute on function public.toss_fight_report(text, text) to anon, authenticated;
grant execute on function public.toss_fight_choose(text, text) to anon, authenticated;
