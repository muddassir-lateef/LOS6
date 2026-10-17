-- Stream highlights: clips saved from OBS's Replay Buffer (i.e. exactly what was
-- on stream), logged with the match context so they can be replayed on air,
-- discussed in post-match interviews, and strung into an end-of-day reel.

create table if not exists highlights (
    id              uuid primary key default gen_random_uuid(),
    created_at      timestamptz not null default now(),
    created_by      uuid references profiles on delete set null,
    file_path       text not null,          -- on the OBS PC (the media source plays it from there)
    label           text,
    match_label     text,                   -- "Team A vs Team B" at the time of the clip
    game_number     int,                    -- game within the series (from the scoreboard)
    scene           text,                   -- program scene when clipped
    stream_timecode text,                   -- position in the stream/VOD, if live
    record_timecode text,                   -- position in the local recording, if recording
    starred         boolean not null default false,
    notes           text
);
create index if not exists highlights_created_idx on highlights (created_at desc);

alter table highlights enable row level security;

drop policy if exists "highlights: admins only" on highlights;
create policy "highlights: admins only" on highlights
    for all to authenticated
    using (public.is_admin())
    with check (public.is_admin());

revoke all on highlights from anon;
grant select, insert, update, delete on highlights to authenticated;
