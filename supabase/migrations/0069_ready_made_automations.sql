-- Ready-made automations (Live → Automations → Ready-made): what the app does by itself on the day
-- (opening the who-wins prediction, showing its result, the victory takeover on the TVs, the TVs
-- following the show…) as automations everyone can see, switch on or off and test. They're defined in
-- the app (lib/automations.ts READY), each with a key; the dashboard adds any that are missing and
-- keeps them as defined. Your own automations (ready_key null) are the ones you draw or copy.
--
--   ready_key   null = your own; else which ready-made one this is (one row each)
--   the cap of 20 counts only your own; a ready-made one can't be deleted (switch it off instead)

alter table automations add column if not exists ready_key text;
create unique index if not exists automations_ready_key on automations (ready_key) where ready_key is not null;

create or replace function public.automations_cap() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    if new.ready_key is null and (select count(*) from public.automations where ready_key is null) >= 20 then
        raise exception 'There are already 20 of your own automations. Delete one you don''t need first.' using errcode = '54000';
    end if;
    return new;
end $$;

create or replace function public.automations_keep_ready() returns trigger
language plpgsql set search_path = '' as $$
begin
    if old.ready_key is not null and coalesce(current_setting('los6.ready_cleanup', true), '') <> 'on' then
        raise exception 'This is a ready-made automation: switch it off instead of deleting it.' using errcode = '42501';
    end if;
    return old;
end $$;
drop trigger if exists automations_keep_ready on automations;
create trigger automations_keep_ready before delete on automations for each row execute function public.automations_keep_ready();

-- the two that were already running as the app's own behaviour
update automations set ready_key = 'game-predict' where ready_key is null and name = 'Game starts → who-wins prediction (60 s)'
    and not exists (select 1 from automations where ready_key = 'game-predict');
update automations set ready_key = 'payout-result' where ready_key is null and name = 'Payout → show the result on stream (30 s)'
    and not exists (select 1 from automations where ready_key = 'payout-result');
