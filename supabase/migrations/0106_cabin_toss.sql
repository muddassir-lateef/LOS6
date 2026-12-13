-- The cabin's Action screen plays the toss fight for its team: with its cabin key (cabin_keys, 0093) it gets the
-- toss fight token of its side in its set (Cabin A = side a, the set's Team A when the toss starts). Only for a toss
-- fight that isn't void; practice toss fights are never sent to the cabins.
create or replace function public.cabin_toss_get(p_cabin text, p_key text, p_series uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
    v_side text := case upper(p_cabin) when 'A' then 'a' when 'B' then 'b' end;
    f public.toss_fights;
    v_token text;
begin
    if v_side is null or not exists (select 1 from cabin_keys where cabin = upper(p_cabin) and key = p_key) then
        raise exception 'This screen''s link isn''t valid any more: ask the crew for the new one' using errcode = '42501';
    end if;
    select * into f from public.toss_fights where series_id = p_series and not practice and status <> 'void' order by created_at desc limit 1;
    if not found then return null; end if;
    select token into v_token from public.toss_fight_tokens where fight_id = f.id and side = v_side;
    return jsonb_build_object('id', f.id, 'token', v_token, 'room', f.room, 'side', v_side, 'status', f.status,
        'team_a', f.team_a, 'team_b', f.team_b, 'winner', f.winner, 'choice', f.choice, 'disputed', f.disputed);
end $$;
revoke all on function public.cabin_toss_get(text, text, uuid) from public;
grant execute on function public.cabin_toss_get(text, text, uuid) to anon, authenticated;
