-- Players, matches and everything we can pull out of a recorded game.
-- Identity is the World's Edge / Relic profile_id (same id aoe2companion,
-- aoe2insights and the in-game API use). Steam ids are optional extras.

create table if not exists players (
    profile_id      bigint primary key,
    name            text not null,
    steam_id        text,
    country         text,
    platform        text,
    clan            text,
    updated_at      timestamptz not null default now()
);

create table if not exists matches (
    match_id            bigint primary key,
    started_at          timestamptz,
    finished_at         timestamptz,
    leaderboard         text,
    map_name            text,
    game_mode           text,
    patch               int,
    server              text,
    -- Everything aoe2companion returned about the lobby, verbatim.
    api                 jsonb not null,

    -- Replay file + parse results
    replay_path         text,          -- path in the storage bucket
    parse_json_path     text,          -- full mgz serialization (gzipped) in storage
    parse_status        text not null default 'pending'
                        check (parse_status in ('pending', 'no_replay', 'parsed', 'failed')),
    parse_error         text,
    parser_version      text,
    parsed_at           timestamptz,

    -- Header data from the replay
    guid                uuid,
    replay_hash         text,
    duration_ms         bigint,        -- in-game time
    completed           boolean,
    game_version        text,
    save_version        numeric,
    build_version       int,
    dataset             text,
    diplomacy_type      text,
    map_id              int,
    map_size            text,
    map_dimension       int,
    starting_age        text,
    population          int,
    speed               text,
    rated               boolean,
    restored            boolean,
    summary             jsonb,         -- settings/map/file sections of the parse
    created_at          timestamptz not null default now()
);

create table if not exists match_players (
    match_id            bigint not null references matches on delete cascade,
    slot                smallint not null,  -- lobby slot from the API
    profile_id          bigint references players,
    player_number       smallint,      -- in-replay player number; links to match_actions.player_number
    name                text not null,
    replay_name         text,          -- name as stored in the replay header (may be truncated)
    team_id             smallint,
    color               text,
    color_id            smallint,
    civilization        text,
    civilization_id     int,
    winner              boolean,
    rating              int,
    rating_diff         int,
    eapm                int,
    handicap            int,
    start_x             real,
    start_y             real,
    feudal_ms           bigint,
    castle_ms           bigint,
    imperial_ms         bigint,
    timeseries          jsonb,         -- [{t_ms, total_resources, total_objects}, ...]
    primary key (match_id, slot)
);
create index if not exists match_players_profile_idx on match_players (profile_id);

create table if not exists match_actions (
    match_id        bigint not null references matches on delete cascade,
    seq             int not null,
    t_ms            bigint not null,
    player_number   smallint,
    type            text not null,
    x               real,
    y               real,
    payload         jsonb,
    primary key (match_id, seq)
);
create index if not exists match_actions_type_idx on match_actions (match_id, type);

create table if not exists match_chat (
    match_id        bigint not null references matches on delete cascade,
    seq             int not null,
    t_ms            bigint not null,
    player_number   smallint,
    origination     text,
    audience        text,
    message         text,
    primary key (match_id, seq)
);

-- These tables are written by the backend with the secret key only.
-- RLS on + no policies = no access through the publishable key.
alter table players        enable row level security;
alter table matches        enable row level security;
alter table match_players  enable row level security;
alter table match_actions  enable row level security;
alter table match_chat     enable row level security;
