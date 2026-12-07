-- Best caster in two rounds (0055 had one vote, top two won). Round 1: everyone votes for the best caster. Once the
-- crew has revealed it, they start round 2: a separate vote for the runner-up, with the best caster taken out. Each
-- round is opened, closed and revealed on its own (caster_award.status, as before); round 1's result stays public
-- once revealed. One vote per person per round, changeable while that round is open; never for yourself.

alter table public.caster_award add column if not exists round smallint not null default 1 check (round in (1, 2));
-- round 1's winner, out of round 2 (the crew picks it from the revealed count, a tie included)
alter table public.caster_award add column if not exists best uuid references public.profiles on delete set null;

alter table public.caster_votes add column if not exists round smallint not null default 1 check (round in (1, 2));
alter table public.caster_votes drop constraint if exists caster_votes_pkey;
alter table public.caster_votes add primary key (voter, round);

-- vote in the round that's open
create or replace function public.vote_best_caster(p_caster uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.caster_award;
begin
    if auth.uid() is null then
        raise exception 'Sign in to vote' using errcode = '42501';
    end if;
    select * into a from public.caster_award where id = 1;
    if a.status <> 'open' then
        raise exception 'The % vote isn''t open', case when a.round = 2 then 'runner-up caster' else 'best caster' end using errcode = '22023';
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
    if a.round = 2 and p_caster = a.best then
        raise exception 'They''re already the best caster: this vote is for the runner-up' using errcode = '22023';
    end if;
    insert into public.caster_votes (voter, caster, round) values (auth.uid(), p_caster, a.round)
    on conflict (voter, round) do update set caster = excluded.caster, created_at = now();
end $$;
revoke all on function public.vote_best_caster(uuid) from public, anon;
grant execute on function public.vote_best_caster(uuid) to authenticated;

-- a round's count (default: the current one). Public once that round is revealed (round 1 stays public through
-- round 2); the crew sees it any time. Round 2 leaves out the best caster.
drop function if exists public.best_caster_results();
create or replace function public.best_caster_results(p_round int default null)
returns table (user_id uuid, name text, avatar_url text, votes int)
language sql stable security definer set search_path = '' as $$
    with a as (select coalesce(p_round, round)::smallint as r, round as cur, status, best from public.caster_award where id = 1)
    select p.id, public.known_as(p), p.avatar_url, count(v.voter)::int
    from a
    cross join (select distinct user_id from public.series_casters) c
    join public.profiles p on p.id = c.user_id
    left join public.caster_votes v on v.caster = c.user_id and v.round = a.r
    where (public.is_admin() or (a.r = 1 and (a.cur = 2 or a.status = 'revealed')) or (a.r = 2 and a.cur = 2 and a.status = 'revealed'))
      and not (a.r = 2 and c.user_id is not distinct from a.best)
    group by p.id order by 4 desc, 2;
$$;
grant execute on function public.best_caster_results(int) to anon, authenticated;

-- the crew moves between rounds: 2 starts the runner-up vote (open) with p_best out; 1 goes back to round 1's
-- revealed result (the Undo of starting round 2). Round 2's votes are kept, so an Undo and redo loses nothing.
create or replace function public.set_caster_round(p_round int, p_best uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
    if not public.is_admin() then
        raise exception 'Only the crew can do that' using errcode = '42501';
    end if;
    if p_round = 2 then
        if p_best is null or not exists (select 1 from public.series_casters where user_id = p_best) then
            raise exception 'Pick the best caster first' using errcode = '22023';
        end if;
        update public.caster_award set round = 2, best = p_best, status = 'open', updated_at = now() where id = 1;
    elsif p_round = 1 then
        update public.caster_award set round = 1, best = null, status = 'revealed', updated_at = now() where id = 1;
    else
        raise exception 'Round 1 or 2' using errcode = '22023';
    end if;
end $$;
revoke all on function public.set_caster_round(int, uuid) from public, anon;
grant execute on function public.set_caster_round(int, uuid) to authenticated;

-- the tournament reset (reset_tournament closes the vote while los6.resetting is on): back to round 1
create or replace function public.caster_award_reset_round() returns trigger
language plpgsql set search_path = '' as $$
begin
    if current_setting('los6.resetting', true) = 'on' then
        new.round := 1; new.best := null;
    end if;
    return new;
end $$;
drop trigger if exists caster_award_reset_round on public.caster_award;
create trigger caster_award_reset_round before update on public.caster_award
    for each row execute function public.caster_award_reset_round();

-- the simulator's test crowd: votes in the round that's open (never for round 2's excluded best caster)
create or replace function public.sim_people_without(p_n integer, p_what text)
 returns uuid[] language plpgsql security definer set search_path to '' as $function$
declare got uuid[];
begin
    select coalesce(array_agg(user_id order by n), '{}') into got from (
        select sp.user_id, sp.n from public.sim_people sp
        where case p_what
            when 'scout' then not exists (select 1 from public.scout_responses r where r.user_id = sp.user_id)
            when 'fantasy' then not exists (select 1 from public.fantasy_entries e where e.user_id = sp.user_id)
            when 'caster' then not exists (select 1 from public.caster_votes v where v.voter = sp.user_id and v.round = (select round from public.caster_award where id = 1))
            else true end
        order by sp.n limit p_n) x;
    if cardinality(got) < p_n then
        perform public.sim_add_spectators(p_n - cardinality(got));
        return public.sim_people_without(p_n, p_what);
    end if;
    return got;
end $function$;

create or replace function public.sim_crowd_caster(p_n integer default 10)
 returns jsonb language plpgsql security definer set search_path to '' as $function$
declare
    back text := current_setting('request.jwt.claims', true);
    who uuid[]; u uuid; c uuid; done int := 0;
    a public.caster_award;
begin
    perform public.sim_crowd_check();
    if p_n is null or p_n < 1 or p_n > 200 then raise exception 'Pick 1 to 200 test spectators' using errcode = '22023'; end if;
    select * into a from public.caster_award where id = 1;
    if a.status <> 'open' then raise exception 'The caster vote isn''t open: open it on the casting desk first' using errcode = '22023'; end if;
    if not exists (select 1 from public.series_casters where a.round = 1 or user_id is distinct from a.best) then raise exception 'Nobody to vote for yet' using errcode = '22023'; end if;
    who := public.sim_people_without(p_n, 'caster');
    foreach u in array who loop
        select user_id into c from (select distinct user_id from public.series_casters where a.round = 1 or user_id is distinct from a.best) x order by random() limit 1;
        perform public.sim_act_as(u, null);
        perform public.vote_best_caster(c);
        perform public.sim_act_as(null, back);
        done := done + 1;
    end loop;
    return jsonb_build_object('votes', done);
exception when others then
    perform public.sim_act_as(null, back);
    raise;
end $function$;
