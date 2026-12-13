-- Toss fights: say when the two fighters' results disagree (the fight page then tells them the crew will settle it,
-- instead of offering host/guest), and refuse a choice on a disputed fight with a message that says why.
create or replace function public.toss_fight_get(p_token text)
returns jsonb language sql security definer set search_path = public stable as $$
    select jsonb_build_object('id', f.id, 'series_id', f.series_id, 'room', f.room, 'side', t.side, 'team_a', f.team_a, 'team_b', f.team_b,
        'status', f.status, 'winner', f.winner, 'choice', f.choice, 'practice', f.practice, 'disputed', f.disputed)
    from public.toss_fight_tokens t join public.toss_fights f on f.id = t.fight_id
    where t.token = p_token;
$$;

create or replace function public.toss_fight_choose(p_token text, p_choice text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare t public.toss_fight_tokens; f public.toss_fights;
begin
    if p_choice not in ('host', 'guest') then raise exception 'bad choice'; end if;
    select * into t from public.toss_fight_tokens where token = p_token;
    if not found then raise exception 'Unknown toss fight link' using errcode = '42501'; end if;
    select * into f from public.toss_fights where id = t.fight_id for update;
    if f.disputed then raise exception 'The two results disagree: the crew will settle it' using errcode = '42501'; end if;
    if f.status <> 'decided' or f.winner <> t.side then raise exception 'Only the winner chooses' using errcode = '42501'; end if;
    update public.toss_fights set status = 'chosen', choice = p_choice, chosen_at = now() where id = f.id;
    return public.toss_fight_get(p_token);
end $$;
grant execute on function public.toss_fight_get(text) to anon, authenticated;
grant execute on function public.toss_fight_choose(text, text) to anon, authenticated;
