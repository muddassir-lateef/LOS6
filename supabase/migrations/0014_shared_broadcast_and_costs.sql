-- One shared broadcast for every admin, remote OBS PCs (LOS6 Connector), and
-- the event fund's cost sharing.

create extension if not exists pgcrypto with schema extensions;

-- ---------- live broadcast state (scoreboard, lower third, countdown…) ----------
-- A single row everyone reads: overlays and TVs (public, OBS can't log in), the
-- spectator app and every admin's dashboard. Only admins change it, via hub_patch.
create table if not exists hub_state (
    id          int primary key default 1 check (id = 1),
    state       jsonb not null default '{}'::jsonb,
    updated_at  timestamptz not null default now(),
    updated_by  uuid references profiles on delete set null
);
insert into hub_state (id) values (1) on conflict do nothing;
alter table hub_state enable row level security;
drop policy if exists "hub state: everyone reads" on hub_state;
create policy "hub state: everyone reads" on hub_state for select to anon, authenticated using (true);
revoke insert, update, delete on hub_state from anon, authenticated;
grant select on hub_state to anon, authenticated;

-- Shallow merge per top-level key, atomically: {scoreboard: {scoreA: 2}} only touches scoreA,
-- so two admins changing different things never overwrite each other.
create or replace function public.hub_patch(patch jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    result jsonb;
begin
    if not public.is_admin() then
        raise exception 'Only admins can change the broadcast' using errcode = '42501';
    end if;
    update public.hub_state h set
        state = h.state || coalesce((
            select jsonb_object_agg(e.key,
                case when jsonb_typeof(e.value) = 'object' and jsonb_typeof(h.state -> e.key) = 'object'
                     then (h.state -> e.key) || e.value else e.value end)
            from jsonb_each(patch) e), '{}'::jsonb),
        updated_at = now(),
        updated_by = auth.uid()
    where h.id = 1
    returning h.state into result;
    return result;
end $$;
revoke all on function public.hub_patch(jsonb) from public, anon;
grant execute on function public.hub_patch(jsonb) to authenticated;

-- ---------- shared broadcast setup (cameras, comms, VDO.Ninja password…) ----------
-- Admins only: it holds the camera password. Each admin's own OBS connection
-- details stay in their browser.
create table if not exists hub_config (
    id          int primary key default 1 check (id = 1),
    config      jsonb,
    updated_at  timestamptz not null default now(),
    updated_by  uuid references profiles on delete set null
);
insert into hub_config (id) values (1) on conflict do nothing;
alter table hub_config enable row level security;
drop policy if exists "hub config: admins" on hub_config;
create policy "hub config: admins" on hub_config for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on hub_config from anon;
grant select, update on hub_config to authenticated;

-- live updates for both
do $$ begin
    alter publication supabase_realtime add table hub_state;
exception when duplicate_object then null; end $$;
do $$ begin
    alter publication supabase_realtime add table hub_config;
exception when duplicate_object then null; end $$;

-- ---------- remote OBS PCs (LOS6 Connector) ----------
-- The connector on the OBS PC opens a Cloudflare tunnel to OBS and announces it
-- here with a device secret (only its hash is stored). An admin pairs it once by
-- typing the code it shows; after that admins see it online and can connect.
create table if not exists obs_hosts (
    id           uuid primary key default gen_random_uuid(),
    secret_hash  text not null unique,
    name         text not null,
    pair_code    text,
    approved     boolean not null default false,
    url          text,
    password     text,
    last_seen    timestamptz not null default now(),
    created_at   timestamptz not null default now()
);
alter table obs_hosts enable row level security;
drop policy if exists "obs hosts: admins" on obs_hosts;
create policy "obs hosts: admins" on obs_hosts for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on obs_hosts from anon;
grant select, update, delete on obs_hosts to authenticated;

-- Called by the connector (no login) on start and every ~20 s.
create or replace function public.obs_announce(p_secret text, p_name text, p_url text, p_password text, p_code text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    h text;
    row public.obs_hosts;
begin
    if p_secret is null or length(p_secret) < 32 then
        raise exception 'bad device secret';
    end if;
    if p_url is not null and p_url !~ '^https://[a-z0-9-]+\.trycloudflare\.com/?$' then
        raise exception 'unexpected tunnel address';
    end if;
    h := encode(extensions.digest(p_secret, 'sha256'), 'hex');
    -- forget pairing attempts nobody claimed
    delete from public.obs_hosts where not approved and last_seen < now() - interval '1 day';
    insert into public.obs_hosts (secret_hash, name, pair_code, url, password, last_seen)
    values (h, left(coalesce(nullif(btrim(p_name), ''), 'OBS PC'), 40), left(p_code, 12), p_url, left(p_password, 200), now())
    on conflict (secret_hash) do update set
        name = excluded.name,
        url = excluded.url,
        password = excluded.password,
        last_seen = now(),
        pair_code = case when public.obs_hosts.approved then null else excluded.pair_code end
    returning * into row;
    return jsonb_build_object('approved', row.approved, 'name', row.name);
end $$;
revoke all on function public.obs_announce(text, text, text, text, text) from public;
grant execute on function public.obs_announce(text, text, text, text, text) to anon, authenticated;

-- Called by the connector when it's closed.
create or replace function public.obs_offline(p_secret text) returns void
language sql security definer set search_path = '' as $$
    update public.obs_hosts set url = null, last_seen = now() - interval '1 hour'
    where secret_hash = encode(extensions.digest(p_secret, 'sha256'), 'hex');
$$;
revoke all on function public.obs_offline(text) from public;
grant execute on function public.obs_offline(text) to anon, authenticated;

-- Admin types the code the connector shows.
create or replace function public.obs_claim(p_code text) returns text
language plpgsql security definer set search_path = '' as $$
declare
    n text;
begin
    if not public.is_admin() then
        raise exception 'Only admins can pair an OBS PC' using errcode = '42501';
    end if;
    update public.obs_hosts set approved = true, pair_code = null
    where pair_code = btrim(p_code) and not approved and last_seen > now() - interval '10 minutes'
    returning name into n;
    if n is null then
        raise exception 'No OBS PC is showing that code right now. Check the connector window.';
    end if;
    return n;
end $$;
revoke all on function public.obs_claim(text) from public, anon;
grant execute on function public.obs_claim(text) to authenticated;

-- ---------- event fund: cost sharing ----------
-- Budget lines, each split fairly by a rule:
--   everyone  equally between everyone signed up
--   players   equally between players
--   days      by days attending (food)
--   nights    by nights of accommodation (beds)
create table if not exists fund_budget (
    id          uuid primary key default gen_random_uuid(),
    label       text not null,
    amount      numeric(14, 2) not null default 0 check (amount >= 0),
    split       text not null default 'everyone' check (split in ('everyone', 'players', 'days', 'nights')),
    position    int not null default 0,
    created_at  timestamptz not null default now()
);
alter table fund_budget enable row level security;
drop policy if exists "fund budget: admins" on fund_budget;
create policy "fund budget: admins" on fund_budget for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on fund_budget from anon;
grant select, insert, update, delete on fund_budget to authenticated;

insert into fund_budget (label, amount, split, position)
select l, 0, s, p from (values
  ('Food', 'days', 1),
  ('Beds', 'nights', 2),
  ('Gaming zone', 'players', 3),
  ('Equipment, trailer, videos', 'everyone', 4)
) as v(l, s, p)
where not exists (select 1 from fund_budget);

-- People whose share is paid from the extras pool.
create table if not exists fund_passes (
    user_id     uuid primary key references profiles on delete cascade,
    note        text,
    created_at  timestamptz not null default now(),
    created_by  uuid references profiles on delete set null
);
alter table fund_passes enable row level security;
drop policy if exists "fund passes: admins" on fund_passes;
create policy "fund passes: admins" on fund_passes for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on fund_passes from anon;
grant select, insert, update, delete on fund_passes to authenticated;
