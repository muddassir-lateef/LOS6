-- Who sits where in a cabin. Players use the middle three of the cabin's five PCs: the captain (the team's best)
-- in the middle seat (its webcam carries the team's voice), the second best on the wall-cam side, the third on the
-- far side. The second best lives next to the captain (team_captains), so a tournament reset or a republish from the
-- team builder never touches it, and anyone can read it (the seat names in the overlays).

alter table team_captains add column if not exists second_id uuid references profiles on delete set null;

-- the second best players as of 17 December 2026, matched to the published players by name
update team_captains c set second_id = (p ->> 'user_id')::uuid
from published_teams pt,
     jsonb_array_elements(pt.data -> 'teams') with ordinality t(team, ord),
     jsonb_array_elements(t.team -> 'players') p
where pt.id = 1 and c.team = (t.ord - 1) and c.second_id is null
  and p ->> 'name' in ('MSultanr', 'Tiger', 'Daburai_T', 'Dark', 'Captain Alex', 'Zaryab');
