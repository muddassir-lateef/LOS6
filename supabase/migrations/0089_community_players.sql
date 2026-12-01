-- The Pakistani community list on the aoepak.com front page: every player with the Pakistani flag on
-- aoe2companion (an admin syncs them from their browser), plus players of Pakistani origin an admin adds by
-- link, plus every LOS6 player who registered with an AoE2 account. Whether someone is in a game right now
-- is asked of aoe2companion by each visitor's browser; nothing here runs on a server.
--   community_players            one row per AoE2 account. person_id groups one person's linked accounts
--                                (aoe2companion's "linked profiles") under their main account
--   community_state              when the last sync ran and how many it found
--   community_sync(rows)         admin: upsert what the sync found (keeps hidden / manual rows as they are)
--   community_link(rows)         admin: store which accounts belong together, and the avatar
--   community_add(row)           admin: add (or un-hide) an account by hand
--   community_set_hidden(id, b)  admin: hide someone from the list (a later sync doesn't bring them back)
--   community_remove(id)         admin: delete a row (for hand-added ones; synced ones come back, so hide them)
--   community_list()             anyone: the list the front page shows (visible rows + LOS6 players)

create table if not exists public.community_players (
    profile_id  bigint primary key,
    name        text not null,
    country     text,
    avatar      text,                        -- Steam avatar hash
    person_id   bigint,                      -- main account of the same person (null: this one is the main)
    ratings     jsonb not null default '{}', -- {"rm_1v1": {"r": 1500, "max": 1600, "games": 300}, ...}
    games       int,
    last_match  timestamptz,
    source      text not null default 'sync' check (source in ('sync', 'manual')),
    hidden      boolean not null default false,
    linked_at   timestamptz,                 -- when the linked accounts were last fetched
    added_by    uuid references public.profiles (id) on delete set null,
    added_at    timestamptz not null default now(),
    updated_at  timestamptz not null default now()
);
alter table public.community_players enable row level security;
drop policy if exists "community: anyone reads shown" on public.community_players;
create policy "community: anyone reads shown" on public.community_players for select to anon using (not hidden);
drop policy if exists "community: signed in read" on public.community_players;
create policy "community: signed in read" on public.community_players for select to authenticated using (not hidden or public.is_admin());
revoke all on public.community_players from anon, authenticated;
grant select on public.community_players to anon, authenticated;

create table if not exists public.community_state (
    id        int primary key default 1 check (id = 1),
    synced_at timestamptz,
    synced_by uuid references public.profiles (id) on delete set null,
    found     int
);
insert into public.community_state (id) values (1) on conflict do nothing;
alter table public.community_state enable row level security;
drop policy if exists "community state: anyone reads" on public.community_state;
create policy "community state: anyone reads" on public.community_state for select to anon, authenticated using (true);
revoke all on public.community_state from anon, authenticated;
grant select on public.community_state to anon, authenticated;

-- rows: [{profile_id, name, country, ratings, games, last_match}]
create or replace function public.community_sync(p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_new int; v_all int;
begin
    if not public.is_admin() then raise exception 'Only admins can sync the community list'; end if;
    select count(*) into v_new from jsonb_array_elements(p_rows) r
     where not exists (select 1 from community_players c where c.profile_id = (r->>'profile_id')::bigint);
    insert into community_players as c (profile_id, name, country, ratings, games, last_match, source, added_by)
    select (r->>'profile_id')::bigint, coalesce(nullif(r->>'name', ''), '?'), r->>'country', coalesce(r->'ratings', '{}'),
           (r->>'games')::int, (r->>'last_match')::timestamptz, 'sync', auth.uid()
      from jsonb_array_elements(p_rows) r
    on conflict (profile_id) do update set
        name = excluded.name, country = excluded.country, ratings = excluded.ratings, games = excluded.games,
        last_match = greatest(c.last_match, excluded.last_match), updated_at = now();
    v_all := jsonb_array_length(p_rows);
    update community_state set synced_at = now(), synced_by = auth.uid(), found = v_all where id = 1;
    return jsonb_build_object('found', v_all, 'new', v_new);
end $$;

-- rows: [{profile_id, person_id, avatar}]
create or replace function public.community_link(p_rows jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
    if not public.is_admin() then raise exception 'Only admins can change the community list'; end if;
    update community_players c set person_id = nullif((r->>'person_id')::bigint, c.profile_id),
           avatar = coalesce(nullif(r->>'avatar', ''), c.avatar), linked_at = now()
      from jsonb_array_elements(p_rows) r where c.profile_id = (r->>'profile_id')::bigint;
    get diagnostics n = row_count;
    return n;
end $$;

-- row: {profile_id, name, country, avatar, ratings, games, last_match, person_id}. Returns the row as it was
-- before (null if new), for undo.
create or replace function public.community_add(p_row jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_old jsonb; v_id bigint := (p_row->>'profile_id')::bigint;
begin
    if not public.is_admin() then raise exception 'Only admins can change the community list'; end if;
    if v_id is null then raise exception 'No AoE2 profile ID'; end if;
    select to_jsonb(c) into v_old from community_players c where profile_id = v_id;
    insert into community_players as c (profile_id, name, country, avatar, ratings, games, last_match, person_id, source, added_by, linked_at)
    values (v_id, coalesce(nullif(p_row->>'name', ''), '?'), p_row->>'country', p_row->>'avatar', coalesce(p_row->'ratings', '{}'),
            (p_row->>'games')::int, (p_row->>'last_match')::timestamptz, nullif((p_row->>'person_id')::bigint, v_id),
            coalesce(p_row->>'source', 'manual'), auth.uid(), case when p_row ? 'person_id' then now() end)
    on conflict (profile_id) do update set
        name = excluded.name, country = coalesce(excluded.country, c.country), avatar = coalesce(excluded.avatar, c.avatar),
        ratings = case when excluded.ratings = '{}' then c.ratings else excluded.ratings end,
        games = coalesce(excluded.games, c.games), last_match = coalesce(excluded.last_match, c.last_match),
        person_id = case when p_row ? 'person_id' then excluded.person_id else c.person_id end,
        source = coalesce(p_row->>'source', 'manual'),
        hidden = coalesce((p_row->>'hidden')::boolean, false), updated_at = now();
    return v_old;
end $$;

create or replace function public.community_set_hidden(p_id bigint, p_hidden boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
    if not public.is_admin() then raise exception 'Only admins can change the community list'; end if;
    update community_players set hidden = p_hidden, updated_at = now() where profile_id = p_id;
    if not found and p_hidden then
        -- a LOS6 player who isn't in the table yet: keep a hidden row so the list leaves them out
        insert into community_players (profile_id, name, source, hidden, added_by)
        select p_id, coalesce(a->>'name', r.aoe_name, '?'), 'manual', true, auth.uid()
          from registrations r left join lateral jsonb_array_elements(r.aoe_accounts) a on (a->>'profileId')::bigint = p_id
         where r.aoe_profile_id = p_id or a is not null
         limit 1;
    end if;
end $$;

-- returns the deleted row, for undo (community_add(row) puts it back)
create or replace function public.community_remove(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_old jsonb;
begin
    if not public.is_admin() then raise exception 'Only admins can change the community list'; end if;
    delete from community_players c where profile_id = p_id returning to_jsonb(c) into v_old;
    update community_players set person_id = null where person_id = p_id;
    return v_old;
end $$;

-- What the front page shows: visible rows, plus the AoE2 accounts LOS6 players registered with (marked
-- los6), without anything else from their registration.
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
        -- a LOS6 player's registered accounts are one person (their registration's main account)
        select c.profile_id, c.name, c.country, c.avatar,
               coalesce(c.person_id, (select l.main from los6 l where l.pid = c.profile_id)) as person_id,
               c.ratings, c.games, c.last_match, c.source,
               exists (select 1 from los6 l where l.pid = c.profile_id) as los6
          from community_players c where not c.hidden
        union all
        select l.pid, l.name, l.country, l.avatar, l.main, '{}'::jsonb, null, null, 'los6', true
          from los6 l where not exists (select 1 from community_players c where c.profile_id = l.pid)
    ) t
$$;

revoke all on function public.community_sync(jsonb), public.community_link(jsonb), public.community_add(jsonb),
    public.community_set_hidden(bigint, boolean), public.community_remove(bigint) from public, anon;
grant execute on function public.community_sync(jsonb), public.community_link(jsonb), public.community_add(jsonb),
    public.community_set_hidden(bigint, boolean), public.community_remove(bigint) to authenticated;
revoke all on function public.community_list() from public;
grant execute on function public.community_list() to anon, authenticated;

do $$ begin
    alter publication supabase_realtime add table public.community_players;
exception when duplicate_object then null; end $$;
