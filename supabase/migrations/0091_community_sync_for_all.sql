-- The aoepak.com players page: anyone can update the ratings (Sync everything), not just admins. The button
-- calls the server (apps/hub/server/communitySync.ts), which asks aoe2companion and saves through the
-- service-role-only functions below; nobody can write ratings from a browser. At most one sync every few
-- minutes (community_sync_claim), so pressing it again and again doesn't hammer aoe2companion.
-- Also: a sync now merges ratings board by board and keeps each board's peak ("max", the highest rating
-- ever) from going down, for the "1v1 peak" column.

alter table public.community_state add column if not exists sync_started_at timestamptz;

-- old ratings + new ones, board by board; a board's max never goes down (and is at least its rating)
create or replace function public.community_merge_ratings(p_old jsonb, p_new jsonb) returns jsonb
language sql immutable set search_path = public as $$
    select coalesce(p_old, '{}'::jsonb) || coalesce((
        select jsonb_object_agg(k, v || jsonb_build_object('max', greatest(
            coalesce((v->>'max')::numeric, (v->>'r')::numeric),
            (v->>'r')::numeric,
            coalesce((p_old->k->>'max')::numeric, 0))))
          from jsonb_each(coalesce(p_new, '{}'::jsonb)) e(k, v)
         where jsonb_typeof(v) = 'object' and v ? 'r'
    ), '{}'::jsonb)
$$;

create or replace function public.community_games(p_ratings jsonb) returns int
language sql immutable set search_path = public as $$
    select nullif(sum(coalesce((v->>'games')::int, 0)), 0)::int from jsonb_each(coalesce(p_ratings, '{}'::jsonb)) e(k, v)
$$;

-- the upsert both syncs share (admin's browser sync, and the server's)
create or replace function public.community_upsert_synced(p_rows jsonb, p_by uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_new int; v_all int;
begin
    select count(*) into v_new from jsonb_array_elements(p_rows) r
     where not exists (select 1 from community_players c where c.profile_id = (r->>'profile_id')::bigint);
    insert into community_players as c (profile_id, name, country, ratings, games, last_match, source, added_by)
    select (r->>'profile_id')::bigint, coalesce(nullif(r->>'name', ''), '?'), r->>'country',
           community_merge_ratings('{}', r->'ratings'), (r->>'games')::int, (r->>'last_match')::timestamptz, 'sync', p_by
      from jsonb_array_elements(p_rows) r
    on conflict (profile_id) do update set
        name = excluded.name, country = coalesce(excluded.country, c.country),
        ratings = community_merge_ratings(c.ratings, excluded.ratings),
        games = coalesce(community_games(community_merge_ratings(c.ratings, excluded.ratings)), excluded.games, c.games),
        last_match = greatest(c.last_match, excluded.last_match), updated_at = now();
    v_all := jsonb_array_length(p_rows);
    return jsonb_build_object('found', v_all, 'new', v_new);
end $$;
revoke all on function public.community_upsert_synced(jsonb, uuid) from public, anon, authenticated;

-- the admin's browser sync (lib/communityAdmin.ts): same as before, now merging and keeping peaks
create or replace function public.community_sync(p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
    if not public.is_admin() then raise exception 'Only admins can sync the community list'; end if;
    v := community_upsert_synced(p_rows, auth.uid());
    update community_state set synced_at = now(), synced_by = auth.uid(), found = (v->>'found')::int, sync_started_at = null where id = 1;
    return v;
end $$;

-- server: may a sync start now? Not if one ran in the last p_gap_s seconds, or one is running (started in the
-- last 2 minutes). Returns {ok} or {ok: false, running, synced_at}.
create or replace function public.community_sync_claim(p_gap_s int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s community_state;
begin
    update community_state set sync_started_at = now()
     where id = 1
       and (sync_started_at is null or sync_started_at < now() - interval '2 minutes')
       and (synced_at is null or synced_at < now() - make_interval(secs => greatest(p_gap_s, 60)))
    returning * into s;
    if found then return jsonb_build_object('ok', true); end if;
    select * into s from community_state where id = 1;
    return jsonb_build_object('ok', false, 'synced_at', s.synced_at,
        'running', s.sync_started_at is not null and s.sync_started_at >= now() - interval '2 minutes');
end $$;

-- server: save what the sync found, mark it done
create or replace function public.community_sync_server(p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
    v := community_upsert_synced(p_rows, null);
    update community_state set synced_at = now(), synced_by = null, found = (v->>'found')::int, sync_started_at = null where id = 1;
    return v;
end $$;

-- server: a sync that failed lets the next one start straight away
create or replace function public.community_sync_release() returns void
language sql security definer set search_path = public as $$
    update community_state set sync_started_at = null where id = 1
$$;

-- server: which accounts belong together (same as community_link, for the server)
create or replace function public.community_link_server(p_rows jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
    update community_players c set person_id = nullif((r->>'person_id')::bigint, c.profile_id),
           avatar = coalesce(nullif(r->>'avatar', ''), c.avatar), linked_at = now()
      from jsonb_array_elements(p_rows) r where c.profile_id = (r->>'profile_id')::bigint;
    get diagnostics n = row_count;
    return n;
end $$;

revoke all on function public.community_sync_claim(int), public.community_sync_server(jsonb), public.community_sync_release(),
    public.community_link_server(jsonb) from public, anon, authenticated;
grant execute on function public.community_sync_claim(int), public.community_sync_server(jsonb), public.community_sync_release(),
    public.community_link_server(jsonb), public.community_upsert_synced(jsonb, uuid) to service_role;
