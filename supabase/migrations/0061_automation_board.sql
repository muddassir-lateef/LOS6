-- 0061: automations drawn on a whiteboard (Live → Automations → New / Edit).
--
-- board: the drawing (where each card sits, and the links between them). The engine never reads
-- it: what runs is still trigger + steps, which the board is compiled into on Save. A board whose
-- trigger/steps were changed elsewhere (Copilot, a template) is redrawn from them.
-- Steps can now also be checks ({"if": [...], "skip": n}: when the check fails, skip the next n
-- steps) and jumps ({"skip": n}), always forward, so a branch on the board is a plain list and a
-- run can still carry on from its step number after a reload. Branches need more room:
-- 24 steps (was 10), and 20 automations (was 10).

alter table automations add column if not exists board jsonb;

alter table automations drop constraint if exists automations_steps_check;
alter table automations add constraint automations_steps_check
    check (jsonb_typeof(steps) = 'array' and jsonb_array_length(steps) between 1 and 24);

create or replace function public.automations_cap() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    if (select count(*) from public.automations) >= 20 then
        raise exception 'There are already 20 automations. Delete one you don''t need first.' using errcode = '54000';
    end if;
    return new;
end $$;
