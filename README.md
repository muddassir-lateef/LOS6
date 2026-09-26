# LOS6

Fetch, parse and store Age of Empires II: DE recorded games in Supabase.

## Setup

```sh
uv sync
cp .env.example .env    # fill in Supabase values
uv run los6 migrate     # creates tables + private "replays" storage bucket
```

## Usage

```sh
uv run los6 find decade                    # name/Steam id -> profile id
uv run los6 fetch 9352896                  # last 20 4v4 games (the default)
uv run los6 fetch 9352896 -n 50            # last 50 4v4 games
uv run los6 fetch 9352896 --since 2026-09-01         # every 4v4 since that date
uv run los6 fetch 9352896 --since 2026-09-01 -n 10   # at most 10 of them
uv run los6 fetch 9352896 --teams any      # any game type (--teams 2v2, 3v3, ... also work)
uv run los6 fetch 9352896 --force          # re-download and re-parse stored games
```

"4v4" is decided from the actual lobby teams (2 teams × 4 players, spectators
ignored), so custom lobbies count as well as ranked Team Random Map. By default
it looks back through the player's last 1000 games (`--max-scan`) so someone
with few 4v4s doesn't page through their whole history. Games that failed to
parse are retried automatically on the next run.

## Player identifier

Use the **profile id** (World's Edge / Relic id). It's unique, it works for
Steam and Xbox players, and it's what the match and replay APIs key on.
Names aren't unique and can change. Players can find their id in the URL of
their profile on aoe2companion.com or aoe2insights.com.

## Where data goes

| Table / bucket     | Contents |
|--------------------|----------|
| `players`          | profile id, name, Steam id, country, platform |
| `matches`          | lobby metadata (`api` jsonb), replay header, parse status |
| `match_players`    | civ, team, winner, rating (+diff), eAPM, age-up times, resource/object timeseries |
| `match_actions`    | every player command: time, player, type, x/y, payload |
| `match_chat`       | in-game chat |
| `replays` bucket   | `<match_id>/…aoe2record` (raw file) and `<match_id>/parsed.json.gz` (full mgz output, incl. gaia objects and inputs) |

## Parser note

Upstream `mgz` doesn't read current DE saves (68.x) yet, so `pyproject.toml`
pins the fork behind open PR happyleavesaoc/aoc-mgz#147. Once that's merged and
released, switch back to PyPI. After a game patch, parse failures show up as
`parse_status = 'failed'`. The raw replay is still saved, so you can re-parse
it once the parser is fixed.

## Broadcast hub (`web/`)

Dashboard that drives OBS over obs-websocket, plus the overlay pages OBS loads
as browser sources.

```sh
cd web
npm install
npm run dev        # http://localhost:5173 (also on your LAN IP)
```

Sign-in is Discord via Supabase Auth. Everyone who signs in is a
**spectator**. **Admins** get the broadcast dashboard. Make the first admin
from the CLI after they've signed in once, then manage the rest in the
dashboard's Users tab:

```sh
uv run los6 users                 # who has signed in
uv run los6 admin <discord name>  # promote   (--revoke to demote)
```

Overlay pages (`/overlay/*`) stay public so OBS and TVs can load them, but only
admins can change overlay state: the sync server checks the Supabase session's
role and refuses changes from anyone else.

1. OBS → Tools → WebSocket Server Settings → enable, note port/password.
2. Open the hub, connect, then Setup → **Build LOS6 scenes in OBS**.
3. Switch scenes / camera slots / overlays from the Live tab.

Every camera is a single browser source reused across scenes. A "slot" is a
nested scene (`LOS6 [slot] …`) holding all cameras with one visible, so
switching a camera is a visibility toggle and never a reconnect. Rebuilding only
touches things named `LOS6…`, and keeps your own sources placed inside slots
(e.g. game capture in `LOS6 [slot] Game`).

Overlay state (scoreboard, lower third, casters, countdown) syncs through a
small WebSocket server inside the dev server and is saved to
`web/server/data/state.json`.
