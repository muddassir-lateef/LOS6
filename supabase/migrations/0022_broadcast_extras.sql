-- Broadcast extras: the tournament's series (results, standings, bracket),
-- live polls and predictions, and the donor names shown on the break screen.
-- Overlays can't log in, so everything they show is readable by anon.

-- ---------- series: one row per best-of set ----------
-- team_a / team_b index the published teams (0 = Team A). Until a playoff
-- slot is known it shows seed_a / seed_b ("1st", "Winner SF1").
create table if not exists series (
    id          uuid primary key default gen_random_uuid(),
    code        text not null unique,          -- M1, SF1, GF, SHOW
    label       text not null,                 -- "Match 1", "Semi-final 1"
    stage       text not null default 'group' check (stage in ('group', 'semi', 'final', 'show')),
    team_a      int,
    team_b      int,
    seed_a      text,
    seed_b      text,
    best_of     int not null default 3 check (best_of in (1, 3, 5, 7)),
    score_a     int not null default 0 check (score_a >= 0),
    score_b     int not null default 0 check (score_b >= 0),
    status      text not null default 'upcoming' check (status in ('upcoming', 'live', 'done')),
    starts_at   timestamptz,
    position    int not null default 0,
    updated_at  timestamptz not null default now()
);
create index if not exists series_position_idx on series (position);
alter table series enable row level security;
drop policy if exists "series: everyone reads" on series;
create policy "series: everyone reads" on series for select to anon, authenticated using (true);
drop policy if exists "series: admins write" on series;
create policy "series: admins write" on series for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select on series to anon, authenticated;
grant insert, update, delete on series to authenticated;

-- starter series from the current schedule (only if empty). Times are Lahore (+05).
insert into series (code, label, stage, team_a, team_b, seed_a, seed_b, best_of, starts_at, position)
select * from (values
  ('M1',  'Match 1',       'group', 1, 2, null, null, 3, timestamptz '2026-12-17 21:30+05', 1),
  ('M2',  'Match 2',       'group', 3, 4, null, null, 3, timestamptz '2026-12-18 00:30+05', 2),
  ('M3',  'Match 3',       'group', 0, 2, null, null, 3, timestamptz '2026-12-18 13:00+05', 3),
  ('M4',  'Match 4',       'group', 1, 3, null, null, 3, timestamptz '2026-12-18 16:00+05', 4),
  ('SHOW','Show match',    'show',  null, null, 'Show team 1', 'Show team 2', 1, timestamptz '2026-12-18 22:00+05', 5),
  ('M5',  'Match 5',       'group', 2, 4, null, null, 3, timestamptz '2026-12-18 23:30+05', 6),
  ('M6',  'Match 6',       'group', 0, 4, null, null, 3, timestamptz '2026-12-19 13:00+05', 7),
  ('M7',  'Match 7',       'group', 0, 1, null, null, 3, timestamptz '2026-12-19 16:00+05', 8),
  ('M8',  'Match 8',       'group', 2, 3, null, null, 3, timestamptz '2026-12-19 19:30+05', 9),
  ('M9',  'Match 9',       'group', 1, 4, null, null, 3, timestamptz '2026-12-19 22:30+05', 10),
  ('M10', 'Match 10',      'group', 0, 3, null, null, 3, timestamptz '2026-12-20 13:00+05', 11),
  ('SF1', 'Semi-final 1',  'semi',  null, null, '1st', '4th', 3, timestamptz '2026-12-20 16:00+05', 12),
  ('SF2', 'Semi-final 2',  'semi',  null, null, '2nd', '3rd', 3, timestamptz '2026-12-20 19:30+05', 13),
  ('GF',  'Grand final',   'final', null, null, 'Winner SF1', 'Winner SF2', 5, timestamptz '2026-12-20 22:30+05', 14)
) as v(code, label, stage, team_a, team_b, seed_a, seed_b, best_of, starts_at, position)
where not exists (select 1 from series);

-- ---------- polls and predictions ----------
-- counts mirrors the votes ({"0": 12, "1": 7}) so overlays get live totals
-- over Realtime without seeing who voted.
create table if not exists polls (
    id          uuid primary key default gen_random_uuid(),
    kind        text not null default 'poll' check (kind in ('poll', 'predict')),
    question    text not null,
    options     jsonb not null,                -- ["Team A", "Team B"]
    status      text not null default 'open' check (status in ('draft', 'open', 'locked', 'closed')),
    answer      int,                           -- winning option, once known
    counts      jsonb not null default '{}'::jsonb,
    created_at  timestamptz not null default now(),
    updated_at  timestamptz not null default now()
);
create index if not exists polls_created_idx on polls (created_at desc);
alter table polls enable row level security;
drop policy if exists "polls: everyone reads" on polls;
create policy "polls: everyone reads" on polls for select to anon, authenticated using (status <> 'draft' or public.is_admin());
drop policy if exists "polls: admins write" on polls;
create policy "polls: admins write" on polls for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select on polls to anon, authenticated;
grant insert, update, delete on polls to authenticated;

create table if not exists poll_votes (
    poll_id     uuid not null references polls on delete cascade,
    user_id     uuid not null references profiles on delete cascade default auth.uid(),
    choice      int not null check (choice >= 0),
    created_at  timestamptz not null default now(),
    primary key (poll_id, user_id)
);
alter table poll_votes enable row level security;
drop policy if exists "poll votes: own" on poll_votes;
create policy "poll votes: own" on poll_votes for select to authenticated using (user_id = auth.uid() or public.is_admin());
drop policy if exists "poll votes: vote while open" on poll_votes;
create policy "poll votes: vote while open" on poll_votes for insert to authenticated
    with check (user_id = auth.uid() and exists (select 1 from polls p where p.id = poll_id and p.status = 'open' and choice < jsonb_array_length(p.options)));
drop policy if exists "poll votes: change while open" on poll_votes;
create policy "poll votes: change while open" on poll_votes for update to authenticated
    using (user_id = auth.uid())
    with check (user_id = auth.uid() and exists (select 1 from polls p where p.id = poll_id and p.status = 'open' and choice < jsonb_array_length(p.options)));
revoke all on poll_votes from anon;
grant select, insert, update on poll_votes to authenticated;

create or replace function public.poll_recount() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
    pid uuid := coalesce(new.poll_id, old.poll_id);
begin
    update public.polls p set counts = coalesce((
        select jsonb_object_agg(v.choice::text, v.n) from (
            select choice, count(*) as n from public.poll_votes where poll_id = pid group by choice) v), '{}'::jsonb)
    where p.id = pid;
    return null;
end $$;
drop trigger if exists poll_votes_recount on poll_votes;
create trigger poll_votes_recount after insert or update or delete on poll_votes
    for each row execute function public.poll_recount();

-- ---------- donors on the break screen ----------
-- Names only (never amounts), received money only, never anyone who asked to
-- stay private, and admins can take anyone off.
alter table donations add column if not exists on_stream boolean not null default true;
create or replace function public.stream_donors() returns setof text
language sql stable security definer set search_path = '' as $$
    select donor_name from public.donations
    where status = 'received' and not is_anonymous and on_stream
    group by donor_name order by min(received_on), donor_name;
$$;
revoke all on function public.stream_donors() from public;
grant execute on function public.stream_donors() to anon, authenticated;

do $$ begin
    alter publication supabase_realtime add table series;
exception when duplicate_object then null; end $$;
do $$ begin
    alter publication supabase_realtime add table polls;
exception when duplicate_object then null; end $$;
