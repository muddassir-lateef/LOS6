-- Timed voting: a poll or prediction can close by itself (closes_at), so the crew
-- can open "who wins this game?" with a 2-minute window and not have to remember
-- to lock it. Enforced here: no vote or stake change after closes_at.
-- (How long a poll stays ON STREAM is broadcast state, in hub_state.show.pollUntil.)

alter table polls add column if not exists closes_at timestamptz;

drop policy if exists "poll votes: vote while open" on poll_votes;
create policy "poll votes: vote while open" on poll_votes for insert to authenticated
    with check (user_id = auth.uid() and exists (
        select 1 from polls p where p.id = poll_id and p.status = 'open'
          and (p.closes_at is null or now() < p.closes_at)
          and choice < jsonb_array_length(p.options)));
drop policy if exists "poll votes: change while open" on poll_votes;
create policy "poll votes: change while open" on poll_votes for update to authenticated
    using (user_id = auth.uid())
    with check (user_id = auth.uid() and exists (
        select 1 from polls p where p.id = poll_id and p.status = 'open'
          and (p.closes_at is null or now() < p.closes_at)
          and choice < jsonb_array_length(p.options)));
