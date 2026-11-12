-- Three assistants, three levels:
--   spectator  "Ask Shaheen": answers only                       (everyone signed in, 40/day)
--   crew       "Copilot": runs the broadcast                       (crew and admins, 400/day)
--   admin      "Copilot · Admin": reads everything, edits only     (full admins only, 400/day)
--              after an Allow click, never deletes
alter table assistant_usage drop constraint if exists assistant_usage_mode_check;
alter table assistant_usage add constraint assistant_usage_mode_check check (mode in ('spectator', 'crew', 'admin'));
alter table assistant_log drop constraint if exists assistant_log_mode_check;
alter table assistant_log add constraint assistant_log_mode_check check (mode in ('spectator', 'crew', 'admin'));

create or replace function public.assistant_tick(p_mode text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    lim int := case p_mode when 'admin' then 400 when 'crew' then 400 when 'spectator' then 40 end;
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
    if p_mode = 'admin' and not public.is_full_admin() then
        raise exception 'Copilot · Admin is for admins only' using errcode = '42501';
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
