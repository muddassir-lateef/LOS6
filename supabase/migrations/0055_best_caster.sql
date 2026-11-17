-- Best caster: everyone signed in votes once for the best caster of LOS6 (and can change their vote
-- while it's open). The candidates are everyone who cast at least one series (casting desk, 0053);
-- a caster can't vote for themselves. The crew opens it, closes it and reveals the result; until
-- then the counts are for the crew only. Sign-ups are controlled by hand, so one account = one person.

create table if not exists caster_award (
    id          int primary key default 1 check (id = 1),
    status      text not null default 'closed' check (status in ('closed', 'open', 'revealed')),
    updated_at  timestamptz not null default now()
);
insert into caster_award (id) values (1) on conflict do nothing;
alter table caster_award enable row level security;
drop policy if exists "caster award: read" on caster_award;
create policy "caster award: read" on caster_award for select using (true);
grant select on caster_award to anon, authenticated;

create table if not exists caster_votes (
    voter       uuid primary key references profiles on delete cascade,
    caster      uuid not null references profiles on delete cascade,
    created_at  timestamptz not null default now()
);
alter table caster_votes enable row level security;
drop policy if exists "caster votes: own" on caster_votes;
create policy "caster votes: own" on caster_votes for select to authenticated using (voter = auth.uid() or public.is_admin());
grant select on caster_votes to authenticated;

do $$ begin
    alter publication supabase_realtime add table caster_award;
exception when duplicate_object then null; end $$;
do $$ begin
    alter publication supabase_realtime add table caster_votes;
exception when duplicate_object then null; end $$;

-- who can be voted for: everyone on the casting desk, with how many series they cast
create or replace function public.caster_candidates()
returns table (user_id uuid, name text, avatar_url text, series int)
language sql stable security definer set search_path = '' as $$
    select p.id, public.known_as(p), p.avatar_url, count(*)::int
    from public.series_casters c join public.profiles p on p.id = c.user_id
    group by p.id order by 2;
$$;
grant execute on function public.caster_candidates() to anon, authenticated;

create or replace function public.vote_best_caster(p_caster uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
    if auth.uid() is null then
        raise exception 'Sign in to vote' using errcode = '42501';
    end if;
    if (select status from public.caster_award where id = 1) <> 'open' then
        raise exception 'The best caster vote isn''t open' using errcode = '22023';
    end if;
    if not exists (select 1 from public.registrations where user_id = auth.uid()) then
        raise exception 'Sign up for LOS6 to vote' using errcode = '42501';
    end if;
    if p_caster = auth.uid() then
        raise exception 'You can''t vote for yourself' using errcode = '22023';
    end if;
    if not exists (select 1 from public.series_casters where user_id = p_caster) then
        raise exception 'They didn''t cast a series' using errcode = '22023';
    end if;
    insert into public.caster_votes (voter, caster) values (auth.uid(), p_caster)
    on conflict (voter) do update set caster = excluded.caster, created_at = now();
end $$;
revoke all on function public.vote_best_caster(uuid) from public, anon;
grant execute on function public.vote_best_caster(uuid) to authenticated;

-- The count: for everyone once revealed, for the crew any time.
create or replace function public.best_caster_results()
returns table (user_id uuid, name text, avatar_url text, votes int)
language sql stable security definer set search_path = '' as $$
    select p.id, public.known_as(p), p.avatar_url, count(v.voter)::int
    from (select distinct user_id from public.series_casters) c
    join public.profiles p on p.id = c.user_id
    left join public.caster_votes v on v.caster = c.user_id
    where (select status from public.caster_award where id = 1) = 'revealed' or public.is_admin()
    group by p.id order by 4 desc, 2;
$$;
grant execute on function public.best_caster_results() to anon, authenticated;

create or replace function public.set_caster_award(p_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
    if not public.is_admin() then
        raise exception 'Only the crew can do that' using errcode = '42501';
    end if;
    update public.caster_award set status = p_status, updated_at = now() where id = 1;
end $$;
revoke all on function public.set_caster_award(text) from public, anon;
grant execute on function public.set_caster_award(text) to authenticated;
