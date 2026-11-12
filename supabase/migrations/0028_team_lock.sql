-- Official team lock. An admin locks the published teams once they're final; while
-- locked, the published snapshot can't be changed or unpublished (enforced here, not
-- only in the UI) until an admin unlocks. Unlocking and changing in one update is
-- allowed, so the unlock is always the explicit first step.

alter table published_teams
    add column if not exists locked_at timestamptz,
    add column if not exists locked_by uuid references profiles on delete set null;

create or replace function public.published_teams_guard() returns trigger
language plpgsql as $$
begin
    if old.locked_at is not null and new.locked_at is not null
       and (new.data is distinct from old.data or new.published_at is distinct from old.published_at) then
        raise exception 'The teams are locked. Unlock them first.';
    end if;
    return new;
end $$;

drop trigger if exists published_teams_guard on published_teams;
create trigger published_teams_guard before update on published_teams
    for each row execute function public.published_teams_guard();
