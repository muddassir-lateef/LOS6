-- Crowd scouting's AI banter (server/banter.ts): one row with the latest jabs the model wrote, and the
-- fingerprint of the numbers they were written for (the ratings, the captains, the real results).
-- Anyone reads it (the public page). Only the server writes it, with the secret key, through
-- scout_banter_claim (one generation at a time; a stuck one is taken over after 3 minutes) and
-- scout_banter_store (only the claim that's running can store, and only if nothing newer was stored).

create table if not exists scout_banter (
    id            int primary key default 1 check (id = 1),
    data          jsonb,
    hash          text,
    status        text not null default 'idle' check (status in ('idle', 'running', 'done', 'failed')),
    claim         uuid,
    started_at    timestamptz,
    generated_at  timestamptz,
    error         text
);
insert into scout_banter (id) values (1) on conflict do nothing;
alter table scout_banter enable row level security;
drop policy if exists "banter: read" on scout_banter;
create policy "banter: read" on scout_banter for select using (true);
grant select on scout_banter to anon, authenticated;
do $$ begin
    alter publication supabase_realtime add table scout_banter;
exception when duplicate_object then null; end $$;

-- the fingerprint of what the jabs are about: the totals (not who answered or the form's switch),
-- the captains and every series result
create or replace function public.scout_banter_hash() returns text
language sql stable security definer set search_path = '' as $$
    select md5(
        coalesce((select (r -> 'players')::text || (r -> 'teams')::text from (select public.scout_results() as r) x), '') ||
        coalesce((select string_agg(team || ':' || user_id, ',' order by team) from public.team_captains), '') ||
        coalesce((select string_agg(id::text || status || score_a || '-' || score_b, ',' order by id) from public.series), '')
    );
$$;
revoke all on function public.scout_banter_hash() from public;
grant execute on function public.scout_banter_hash() to anon, authenticated, service_role;

-- the server asks to write: fresh (nothing to do), busy (another generation is on), or go (with a claim)
create or replace function public.scout_banter_claim() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    b public.scout_banter;
    h text := public.scout_banter_hash();
    c uuid := gen_random_uuid();
begin
    select * into b from public.scout_banter where id = 1 for update;
    if b.hash = h and b.status = 'done' then return jsonb_build_object('status', 'fresh', 'hash', h); end if;
    if b.status = 'running' and b.started_at > now() - interval '3 minutes' then return jsonb_build_object('status', 'busy', 'hash', h); end if;
    update public.scout_banter set status = 'running', claim = c, started_at = now(), error = null where id = 1;
    return jsonb_build_object('status', 'go', 'hash', h, 'claim', c);
end $$;
revoke all on function public.scout_banter_claim() from public, anon, authenticated;
grant execute on function public.scout_banter_claim() to service_role;

create or replace function public.scout_banter_store(p_claim uuid, p_hash text, p_data jsonb, p_error text default null) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
    if p_error is not null then
        update public.scout_banter set status = 'failed', error = left(p_error, 500), claim = null where id = 1 and claim = p_claim;
        return found;
    end if;
    update public.scout_banter set data = p_data, hash = p_hash, status = 'done', claim = null, generated_at = now(), error = null
    where id = 1 and claim = p_claim;
    return found;
end $$;
revoke all on function public.scout_banter_store(uuid, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.scout_banter_store(uuid, text, jsonb, text) to service_role;
