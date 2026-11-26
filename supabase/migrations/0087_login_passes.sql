-- QR sign-in: an admin shows a spectator a QR code on their screen; the spectator scans it with their phone
-- and is signed in to their existing account, without going through Discord again.
--   login_passes             one row per QR: whose account, who made it, until when, used / cancelled
--   login_pass_state.enabled the master switch: off = no QR signs anyone in (passes already shown stop working)
--   login_pass_create(user, minutes)   admin: a new one-use QR for a spectator (their older unused ones are
--                                      cancelled); returns the secret once (only its hash is kept)
--   login_pass_revoke(id) / login_pass_revoke_all() / login_pass_set_enabled(on)   admin
--   login_pass_redeem(token, info)     the server only (/api/login-pass, with the secret key): checks the
--                                      QR and marks it used, and gives the server the account's email, for
--                                      a one-time sign-in link it turns into a session on the phone
--   admin_sign_out(user)               admin: ends every session of someone (each device has to sign in again
--                                      within the hour, when its current access runs out) and cancels their QRs
-- Only for spectators (and players, who are spectators here): crew, casting managers and admins always sign
-- in with Discord, so a QR can never hand out the dashboard.

create table if not exists public.login_passes (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references public.profiles (id) on delete cascade,
    token_hash text not null unique,
    created_by uuid references public.profiles (id) on delete set null,
    created_at timestamptz not null default now(),
    expires_at timestamptz not null,
    used_at timestamptz,
    used_info text,
    revoked_at timestamptz,
    revoked_by uuid references public.profiles (id) on delete set null
);
create index if not exists login_passes_user on public.login_passes (user_id, created_at desc);
alter table public.login_passes enable row level security;
drop policy if exists "login passes: admins read" on public.login_passes;
create policy "login passes: admins read" on public.login_passes for select to authenticated using (public.is_full_admin());
revoke all on public.login_passes from anon, authenticated;   -- the hash of the secret stays unreadable, even to admins
grant select (id, user_id, created_by, created_at, expires_at, used_at, used_info, revoked_at, revoked_by) on public.login_passes to authenticated;

create table if not exists public.login_pass_state (
    id int primary key default 1 check (id = 1),
    enabled boolean not null default true,
    updated_at timestamptz not null default now(),
    updated_by uuid references public.profiles (id) on delete set null
);
insert into public.login_pass_state (id) values (1) on conflict do nothing;
alter table public.login_pass_state enable row level security;
drop policy if exists "login pass state: admins read" on public.login_pass_state;
create policy "login pass state: admins read" on public.login_pass_state for select to authenticated using (public.is_full_admin());
grant select on public.login_pass_state to authenticated;

do $$ begin
    alter publication supabase_realtime add table public.login_passes;
exception when others then null; end $$;
do $$ begin
    alter publication supabase_realtime add table public.login_pass_state;
exception when others then null; end $$;

create or replace function public.login_pass_create(p_user uuid, p_minutes int default 10) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    tok text := encode(extensions.gen_random_bytes(24), 'hex');
    who public.profiles;
    pid uuid;
    until timestamptz;
begin
    if not public.is_full_admin() then raise exception 'Only admins can make sign-in QR codes' using errcode = '42501'; end if;
    if not (select enabled from public.login_pass_state where id = 1) then raise exception 'QR sign-in is switched off: switch it on first' using errcode = '22023'; end if;
    if p_minutes is null or p_minutes < 1 or p_minutes > 60 then raise exception 'A QR lasts 1 to 60 minutes' using errcode = '22023'; end if;
    select * into who from public.profiles where id = p_user;
    if who.id is null then raise exception 'No such person' using errcode = '22023'; end if;
    if who.role::text <> 'spectator' then
        raise exception 'QR sign-in is only for spectators and players: crew, casting managers and admins sign in with Discord' using errcode = '22023';
    end if;
    -- one QR at a time per person
    update public.login_passes set revoked_at = now(), revoked_by = auth.uid() where user_id = p_user and used_at is null and revoked_at is null;
    until := now() + make_interval(mins => p_minutes);
    insert into public.login_passes (user_id, token_hash, created_by, expires_at)
    values (p_user, encode(extensions.digest(tok, 'sha256'), 'hex'), auth.uid(), until)
    returning id into pid;
    perform public.log_activity_safe('QR sign-in made for ' || coalesce(who.nickname, who.display_name, who.username, 'someone'));
    return jsonb_build_object('id', pid, 'token', tok, 'expires_at', until);
end $$;

create or replace function public.login_pass_revoke(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
    if not public.is_full_admin() then raise exception 'Only admins can cancel sign-in QR codes' using errcode = '42501'; end if;
    update public.login_passes set revoked_at = now(), revoked_by = auth.uid() where id = p_id and used_at is null and revoked_at is null;
end $$;

create or replace function public.login_pass_revoke_all() returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
    if not public.is_full_admin() then raise exception 'Only admins can cancel sign-in QR codes' using errcode = '42501'; end if;
    update public.login_passes set revoked_at = now(), revoked_by = auth.uid() where used_at is null and revoked_at is null and expires_at > now();
    get diagnostics n = row_count;
    return n;
end $$;

create or replace function public.login_pass_set_enabled(p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
    if not public.is_full_admin() then raise exception 'Only admins can switch QR sign-in' using errcode = '42501'; end if;
    update public.login_pass_state set enabled = p_on, updated_at = now(), updated_by = auth.uid() where id = 1;
end $$;

-- the server, with the secret key: is this QR good? (marks it used) → the account's email
create or replace function public.login_pass_redeem(p_token text, p_info text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    lp public.login_passes;
    em text;
begin
    if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Not allowed' using errcode = '42501'; end if;
    select * into lp from public.login_passes where token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex') for update;
    if lp.id is null then return jsonb_build_object('ok', false, 'why', 'unknown'); end if;
    if not (select enabled from public.login_pass_state where id = 1) then return jsonb_build_object('ok', false, 'why', 'off'); end if;
    if lp.revoked_at is not null then return jsonb_build_object('ok', false, 'why', 'cancelled'); end if;
    if lp.used_at is not null then return jsonb_build_object('ok', false, 'why', 'used'); end if;
    if lp.expires_at <= now() then return jsonb_build_object('ok', false, 'why', 'expired'); end if;
    if (select role::text from public.profiles where id = lp.user_id) is distinct from 'spectator' then return jsonb_build_object('ok', false, 'why', 'role'); end if;
    select email into em from auth.users where id = lp.user_id;
    if em is null or em = '' then return jsonb_build_object('ok', false, 'why', 'no-email'); end if;
    update public.login_passes set used_at = now(), used_info = left(p_info, 200) where id = lp.id;
    return jsonb_build_object('ok', true, 'email', em, 'user_id', lp.user_id, 'pass', lp.id);
end $$;

-- every session of someone ends; their unused QRs are cancelled
create or replace function public.admin_sign_out(p_user uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare n int; who text;
begin
    if not public.is_full_admin() then raise exception 'Only admins can sign people out' using errcode = '42501'; end if;
    update public.login_passes set revoked_at = now(), revoked_by = auth.uid() where user_id = p_user and used_at is null and revoked_at is null;
    delete from auth.refresh_tokens where user_id = p_user::text;
    delete from auth.sessions where user_id = p_user;
    get diagnostics n = row_count;
    select coalesce(nickname, display_name, username, 'someone') into who from public.profiles where id = p_user;
    perform public.log_activity_safe('Signed out ' || coalesce(who, 'someone') || ' everywhere');
    return jsonb_build_object('sessions', n);
end $$;

-- how many devices someone is signed in on (admins)
create or replace function public.admin_sessions(p_user uuid) returns int
language sql stable security definer set search_path = '' as $$
    select case when public.is_full_admin() then (select count(*)::int from auth.sessions where user_id = p_user and (not_after is null or not_after > now())) end;
$$;

-- the activity log, if this database has one (never fails the action)
create or replace function public.log_activity_safe(p_text text) returns void
language plpgsql security definer set search_path = '' as $$
begin
    begin
        insert into public.activity_log (by, by_name, text, source)
        values (auth.uid(), (select left(coalesce(nickname, display_name, username), 60) from public.profiles where id = auth.uid()), left(p_text, 300), 'button');
    exception when others then null;
    end;
end $$;
revoke all on function public.log_activity_safe(text) from public, anon, authenticated;

do $$
declare f text;
begin
    foreach f in array array['login_pass_create(uuid, int)', 'login_pass_revoke(uuid)', 'login_pass_revoke_all()', 'login_pass_set_enabled(boolean)', 'admin_sign_out(uuid)', 'admin_sessions(uuid)'] loop
        execute format('revoke all on function public.%s from public, anon', f);
        execute format('grant execute on function public.%s to authenticated', f);
    end loop;
end $$;
revoke all on function public.login_pass_redeem(text, text) from public, anon, authenticated;
grant execute on function public.login_pass_redeem(text, text) to service_role;
