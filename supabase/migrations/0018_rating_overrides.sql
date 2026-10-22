-- Admins can override any rating number in the team builder. Kept apart from the
-- computed columns so re-running the analysis never wipes an admin's edit.
-- { tg, solo, skill, open_flank, open_pocket, closed_flank, closed_pocket, nomad }
alter table player_ratings add column if not exists overrides jsonb not null default '{}'::jsonb;
update player_ratings set overrides = overrides || jsonb_build_object('skill', skill_override)
where skill_override is not null and not (overrides ? 'skill');
