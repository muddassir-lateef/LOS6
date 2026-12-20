-- Credit everyone (20 Dec 2026): staff give every profile the same number of bonus Indy Coins in one go
-- (Live → Graphics → Indy Coins for everyone). One 'bonus' ledger row per profile; returns the row ids so the
-- dashboard's Undo can take exactly that batch back. The coin freeze (0054 coin_ledger_frozen) still applies.

create or replace function public.coins_bonus_all(p_amount int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    ids bigint[];
begin
    if not public.is_admin() then raise exception 'Only staff can credit coins'; end if;
    if p_amount is null or p_amount < 1 or p_amount > 10000 then raise exception 'Pick an amount from 1 to 10000'; end if;
    with ins as (
        insert into public.coin_ledger (user_id, poll_id, reason, delta)
        select p.id, null, 'bonus', p_amount from public.profiles p
        returning id
    )
    select array_agg(id) into ids from ins;
    return jsonb_build_object('people', coalesce(array_length(ids, 1), 0), 'amount', p_amount, 'ids', to_jsonb(coalesce(ids, '{}')));
end $$;

create or replace function public.coins_bonus_all_undo(p_ids bigint[]) returns int
language plpgsql security definer set search_path = '' as $$
declare
    n int;
begin
    if not public.is_admin() then raise exception 'Only staff can take coins back'; end if;
    delete from public.coin_ledger where id = any(p_ids) and reason = 'bonus' and poll_id is null;
    get diagnostics n = row_count;
    return n;
end $$;

revoke execute on function public.coins_bonus_all(int) from public, anon;
revoke execute on function public.coins_bonus_all_undo(bigint[]) from public, anon;
grant execute on function public.coins_bonus_all(int) to authenticated;
grant execute on function public.coins_bonus_all_undo(bigint[]) to authenticated;
