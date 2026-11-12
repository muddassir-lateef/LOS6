-- The AI assistant: "Ask Shaheen" for spectators, "Copilot" for the crew and admins.
-- The model runs behind /api/assistant (Vercel function; the Fireworks key lives
-- only there). This file holds what it needs from the database:
--   assistant_tick()  per-person daily limit, checked before every model call
--   assistant_log     what was asked, answered and done (crew actions incl. Allow/Deny)

create table if not exists assistant_usage (
    user_id  uuid not null references profiles on delete cascade,
    day      date not null,
    mode     text not null check (mode in ('spectator', 'crew')),
    calls    int not null default 0,
    primary key (user_id, day, mode)
);
alter table assistant_usage enable row level security;
drop policy if exists "assistant usage: own" on assistant_usage;
create policy "assistant usage: own" on assistant_usage for select to authenticated using (user_id = auth.uid() or public.is_admin());
revoke all on assistant_usage from anon, authenticated;
grant select on assistant_usage to authenticated;

-- Counts one model call for the signed-in person (Lahore day) and refuses past the limit.
-- Copilot is staff only (is_admin(): admins and crew).
create or replace function public.assistant_tick(p_mode text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    lim int := case p_mode when 'crew' then 400 when 'spectator' then 40 end;
    d date := (now() at time zone 'Asia/Karachi')::date;
    n int;
begin
    if auth.uid() is null then
        raise exception 'Sign in to use the assistant' using errcode = '42501';
    end if;
    if lim is null then
        raise exception 'Unknown assistant' using errcode = '22023';
    end if;
    if p_mode = 'crew' and not public.is_admin() then
        raise exception 'Copilot is for the broadcast crew and admins' using errcode = '42501';
    end if;
    insert into public.assistant_usage (user_id, day, mode, calls) values (auth.uid(), d, p_mode, 1)
    on conflict (user_id, day, mode) do update set calls = public.assistant_usage.calls + 1
    returning calls into n;
    if n > lim then
        raise exception 'You''ve reached today''s limit of % messages. It resets at midnight.', lim using errcode = '54000';
    end if;
    return jsonb_build_object('used', n, 'limit', lim);
end $$;
revoke all on function public.assistant_tick(text) from public, anon;
grant execute on function public.assistant_tick(text) to authenticated;

create table if not exists assistant_log (
    id          bigint generated always as identity primary key,
    created_at  timestamptz not null default now(),
    user_id     uuid not null default auth.uid() references profiles on delete cascade,
    mode        text not null check (mode in ('spectator', 'crew')),
    kind        text not null check (kind in ('chat', 'action')),
    prompt      text,              -- chat: the person's message
    reply       text,              -- chat: the answer; action: the result or error
    action      text,              -- action: e.g. scene.go
    args        jsonb,
    risk        text,              -- safe | sensitive
    outcome     text,              -- action: done | failed | denied
    tokens_in   int,
    tokens_out  int,
    tokens_cached int
);
create index if not exists assistant_log_created_idx on assistant_log (created_at desc);
alter table assistant_log enable row level security;
drop policy if exists "assistant log: write own" on assistant_log;
create policy "assistant log: write own" on assistant_log for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "assistant log: read own, staff read all" on assistant_log;
create policy "assistant log: read own, staff read all" on assistant_log for select to authenticated using (user_id = auth.uid() or public.is_admin());
revoke all on assistant_log from anon, authenticated;
grant select, insert on assistant_log to authenticated;
