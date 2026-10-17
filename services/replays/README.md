# Replay service

Fetch, parse and store Age of Empires II: DE recorded games in Supabase.
Python, managed with [uv](https://docs.astral.sh/uv/). Reads the backend secrets
from the repo-root `.env`.

```sh
cd services/replays
uv sync
uv run los6 migrate     # applies supabase/migrations + creates the "replays" bucket
```

From the repo root the same commands are `npm run los6 -- <args>` and `npm run migrate`.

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

## Hub users

```sh
uv run los6 users                 # who has signed in
uv run los6 admin <discord name>  # promote   (--revoke to demote)
```
