-- Games in the last 7 days on aoepak.com/players. The admin's sync (lib/communityAdmin.ts) reads each
-- account's recent games from aoe2companion and stores them here as [[matchId, startedEpochSeconds], ...];
-- the page counts the ones from the last 7 days (so the count keeps dropping old games between syncs) and adds
-- games it sees itself while open.
--   community_week(rows)   admin: [{profile_id, week, last_match}] -> store the recent games, move last_match on

alter table public.community_players add column if not exists week jsonb;
alter table public.community_players add column if not exists week_at timestamptz;

create or replace function public.community_week(p_rows jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
    if not public.is_admin() then raise exception 'Only admins can change the community list'; end if;
    update community_players c set week = coalesce(r->'week', '[]'), week_at = now(),
           last_match = greatest(c.last_match, (r->>'last_match')::timestamptz)
      from jsonb_array_elements(p_rows) r where c.profile_id = (r->>'profile_id')::bigint;
    get diagnostics n = row_count;
    return n;
end $$;
revoke all on function public.community_week(jsonb) from public, anon;
grant execute on function public.community_week(jsonb) to authenticated;

-- community_list, now with the recent games
create or replace function public.community_list() returns jsonb
language sql stable security definer set search_path = public as $$
    with los6 as (
        select distinct on (pid) pid, name, country, avatar, nullif(main, pid) main from (
            select (a->>'profileId')::bigint pid, a->>'name' name, a->>'country' country, a->>'avatar' avatar,
                   coalesce(r.aoe_profile_id, (r.aoe_accounts->0->>'profileId')::bigint) main
              from registrations r, jsonb_array_elements(r.aoe_accounts) a
             where r.attend_as = 'player'
            union all
            select r.aoe_profile_id, r.aoe_name, null, null, r.aoe_profile_id from registrations r
             where r.attend_as = 'player' and r.aoe_profile_id is not null
        ) x where pid is not null order by pid, country nulls last
    )
    select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) from (
        select c.profile_id, c.name, c.country, c.avatar,
               coalesce(c.person_id, (select l.main from los6 l where l.pid = c.profile_id)) as person_id,
               c.ratings, c.games, c.last_match, c.source,
               exists (select 1 from los6 l where l.pid = c.profile_id) as los6,
               c.week, c.week_at
          from community_players c where not c.hidden
        union all
        select l.pid, l.name, l.country, l.avatar, l.main, '{}'::jsonb, null, null, 'los6', true, null, null
          from los6 l where not exists (select 1 from community_players c where c.profile_id = l.pid)
    ) t
$$;
revoke all on function public.community_list() from public;
grant execute on function public.community_list() to anon, authenticated;
