-- 0062: invite links (Dashboard → Users → Invite someone).
--
-- An admin makes a link for a role (casting manager, broadcast crew or admin) and sends it on
-- WhatsApp. Whoever opens it signs in with Discord and gets that role straight away: no Discord name
-- to send back, no searching the Users list, no reload. One person per link, 48 hours by default.
-- A link never lowers a role (an admin who opens a crew link stays admin).
--
-- invites          admins only (is_full_admin): make, list, cancel
-- invite_info()    anyone with the code: which role it's for and whether it still works (login page)
-- redeem_invite()  the signed-in person with the code: applies the role, marks the link used
-- profiles joins the realtime publication, so a role change reaches the person's open app at once
-- (RLS still applies: everyone only hears about their own row; admins and crew about everyone's).

create table if not exists invites (
    code        text primary key check (char_length(code) between 16 and 64),
    role        app_role not null check (role::text in ('caster', 'crew', 'admin')),
    note        text check (char_length(note) <= 80),
    created_by  uuid references profiles on delete set null default auth.uid(),
    created_at  timestamptz not null default now(),
    expires_at  timestamptz not null default now() + interval '48 hours',
    used_by     uuid references profiles on delete set null,
    used_at     timestamptz
);
alter table invites enable row level security;
drop policy if exists "invites: admins" on invites;
create policy "invites: admins" on invites for all to authenticated using (public.is_full_admin()) with check (public.is_full_admin());
revoke all on invites from anon;
grant select, insert, update, delete on invites to authenticated;

-- What the login page shows before sign-in: the role, and ok / used / expired / unknown.
create or replace function public.invite_info(p_code text) returns table (role text, status text)
language sql stable security definer set search_path = '' as $$
    select coalesce(i.role::text, ''),
           case when i.code is null then 'unknown'
                when i.used_by is not null then 'used'
                when i.expires_at < now() then 'expired'
                else 'ok' end
    from (select 1) one left join public.invites i on i.code = p_code;
$$;
revoke all on function public.invite_info(text) from public;
grant execute on function public.invite_info(text) to anon, authenticated;

-- Applies an invite to the signed-in person. Returns their role afterwards. Opening your own used
-- link again is fine (returns the role); someone else's used link, an expired or unknown one isn't.
create or replace function public.redeem_invite(p_code text) returns text
language plpgsql security definer set search_path = '' as $$
declare
    me   uuid := auth.uid();
    inv  public.invites;
    rank text[] := array['spectator', 'caster', 'crew', 'admin'];
    now_role text;
begin
    if me is null then raise exception 'Sign in first.' using errcode = '28000'; end if;
    select * into inv from public.invites where code = p_code for update;
    if not found then
        raise exception 'This invite link isn''t valid. Ask the organiser for a new one.' using errcode = 'P0002';
    end if;
    select role::text into now_role from public.profiles where id = me;
    if inv.used_by is not null then
        if inv.used_by = me then return now_role; end if;
        raise exception 'This invite link has already been used. Ask the organiser for a new one.' using errcode = 'P0001';
    end if;
    if inv.expires_at < now() then
        raise exception 'This invite link has expired. Ask the organiser for a new one.' using errcode = 'P0001';
    end if;
    if array_position(rank, inv.role::text) > array_position(rank, coalesce(now_role, 'spectator')) then
        update public.profiles set role = inv.role where id = me;
        now_role := inv.role::text;
    end if;
    update public.invites set used_by = me, used_at = now() where code = p_code;
    insert into public.activity_log (by, by_name, text, source)
    values (me, left((select public.known_as(p) from public.profiles p where p.id = me), 60),
            'Joined with an invite link as ' || case inv.role::text when 'caster' then 'casting manager' when 'crew' then 'broadcast crew' else 'admin' end,
            'button');
    return now_role;
end $$;
revoke all on function public.redeem_invite(text) from public;
grant execute on function public.redeem_invite(text) to authenticated;

do $$ begin
    alter publication supabase_realtime add table profiles;
exception when duplicate_object then null; end $$;
do $$ begin
    alter publication supabase_realtime add table invites;
exception when duplicate_object then null; end $$;
