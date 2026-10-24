"""Supabase persistence: Postgres (via the pooler) for rows, Storage for files."""

import gzip
import json
import os
from pathlib import Path

import psycopg
from psycopg.types.json import Jsonb
from supabase import create_client

from .parse import PARSER_VERSION, ParsedReplay

def _find_migrations() -> Path:
    # The shared schema lives at the monorepo root: <root>/supabase/migrations.
    for d in Path(__file__).resolve().parents:
        if (d / "supabase" / "migrations").is_dir():
            return d / "supabase" / "migrations"
    raise FileNotFoundError("supabase/migrations not found above " + __file__)


MIGRATIONS = _find_migrations()


class Store:
    def __init__(self):
        self.db = psycopg.connect(os.environ["DATABASE_URL"], autocommit=True)
        self.bucket_name = os.environ.get("REPLAY_BUCKET", "replays")
        self.sb = create_client(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SECRET_KEY"])
        self.bucket = self.sb.storage.from_(self.bucket_name)

    def migrate(self):
        for f in sorted(MIGRATIONS.glob("*.sql")):
            self.db.execute(f.read_text(encoding="utf-8"))
        if not any(b.name == self.bucket_name for b in self.sb.storage.list_buckets()):
            self.sb.storage.create_bucket(self.bucket_name, options={"public": False})

    def match_status(self, match_id: int) -> str | None:
        row = self.db.execute("select parse_status from matches where match_id = %s", (match_id,)).fetchone()
        return row[0] if row else None

    def upsert_players(self, players: list[dict]):
        # executemany pipelines the statements: one round trip instead of one per row.
        self.db.cursor().executemany(
            """insert into players (profile_id, name, steam_id, country, platform, clan)
               values (%s, %s, %s, %s, %s, %s)
               on conflict (profile_id) do update set
                 name = excluded.name,
                 steam_id = coalesce(excluded.steam_id, players.steam_id),
                 country = coalesce(excluded.country, players.country),
                 platform = coalesce(excluded.platform, players.platform),
                 clan = coalesce(excluded.clan, players.clan),
                 updated_at = now()""",
            [(p["profileId"], p["name"], p.get("steamId"), p.get("country"), p.get("platform"), p.get("clan") or None)
             for p in players],
        )

    def upload(self, path: str, data: bytes, content_type: str):
        self.bucket.upload(path, data, {"content-type": content_type, "upsert": "true"})

    def save_match(self, match: dict, replay: bytes | None, parsed: ParsedReplay | None, error: str | None):
        mid = match["matchId"]
        replay_path = json_path = None
        if replay is not None:
            replay_path = f"{mid}/AgeIIDE_Replay_{mid}.aoe2record"
            self.upload(replay_path, replay, "application/octet-stream")
        if parsed is not None:
            json_path = f"{mid}/parsed.json.gz"
            self.upload(json_path, gzip.compress(parsed.full_json), "application/gzip")

        status = "no_replay" if replay is None else ("parsed" if parsed else "failed")
        h = parsed.header if parsed else {}

        with self.db.transaction():
            self.upsert_players(list(_api_players(match)))

            self.db.execute(
                """insert into matches (
                     match_id, started_at, finished_at, leaderboard, map_name, game_mode, patch, server, api,
                     replay_path, parse_json_path, parse_status, parse_error, parser_version, parsed_at,
                     guid, replay_hash, duration_ms, completed, game_version, save_version, build_version,
                     dataset, diplomacy_type, map_id, map_size, map_dimension, starting_age, population,
                     speed, rated, restored, summary)
                   values (%s,%s,%s,%s,%s,%s,%s,%s,%s, %s,%s,%s,%s,%s, case when %s then now() end,
                           %s,%s,%s,%s,%s,%s,%s, %s,%s,%s,%s,%s,%s,%s, %s,%s,%s,%s)
                   on conflict (match_id) do update set
                     finished_at = excluded.finished_at, api = excluded.api,
                     replay_path = excluded.replay_path, parse_json_path = excluded.parse_json_path,
                     parse_status = excluded.parse_status, parse_error = excluded.parse_error,
                     parser_version = excluded.parser_version, parsed_at = excluded.parsed_at,
                     guid = excluded.guid, replay_hash = excluded.replay_hash,
                     duration_ms = excluded.duration_ms, completed = excluded.completed,
                     game_version = excluded.game_version, save_version = excluded.save_version,
                     build_version = excluded.build_version, dataset = excluded.dataset,
                     diplomacy_type = excluded.diplomacy_type, map_id = excluded.map_id,
                     map_size = excluded.map_size, map_dimension = excluded.map_dimension,
                     starting_age = excluded.starting_age, population = excluded.population,
                     speed = excluded.speed, rated = excluded.rated, restored = excluded.restored,
                     summary = excluded.summary""",
                (
                    mid, match.get("started"), match.get("finished"), match.get("leaderboardId"),
                    match.get("mapName"), match.get("gameModeName"), match.get("patch"), match.get("server"),
                    Jsonb(match),
                    replay_path, json_path, status, error, PARSER_VERSION if replay else None, parsed is not None,
                    h.get("guid"), h.get("replay_hash"), h.get("duration_ms"), h.get("completed"),
                    h.get("game_version"), h.get("save_version"), h.get("build_version"),
                    h.get("dataset"), h.get("diplomacy_type"), h.get("map_id"), h.get("map_size"),
                    h.get("map_dimension"), h.get("starting_age"), h.get("population"),
                    h.get("speed"), h.get("rated"), h.get("restored"),
                    Jsonb(_jsonable(h["summary"])) if parsed else None,
                ),
            )

            # Re-running a match replaces its child rows wholesale.
            for t in ("match_players", "match_actions", "match_chat"):
                self.db.execute(f"delete from {t} where match_id = %s", (mid,))

            by_profile = {p["profile_id"]: p for p in (parsed.players if parsed else [])}
            rows = []
            for p in _api_players(match):
                r = by_profile.get(p["profileId"], {})
                rows.append((
                    mid, p["slot"], p["profileId"], r.get("player_number"), p["name"], r.get("replay_name"),
                    p.get("team"), r.get("color"), r.get("color_id", p.get("color")),
                    p.get("civName") or r.get("civilization"), r.get("civilization_id"),
                    p["won"] if p.get("won") is not None else r.get("winner"),
                    p.get("rating") or r.get("rating"), p.get("ratingDiff"), r.get("eapm"), r.get("handicap"),
                    r.get("start_x"), r.get("start_y"), r.get("feudal_ms"), r.get("castle_ms"),
                    r.get("imperial_ms"), Jsonb(r["timeseries"]) if r.get("timeseries") else None,
                ))
            self.db.cursor().executemany(
                """insert into match_players (
                     match_id, slot, profile_id, player_number, name, replay_name, team_id, color, color_id,
                     civilization, civilization_id, winner, rating, rating_diff, eapm, handicap,
                     start_x, start_y, feudal_ms, castle_ms, imperial_ms, timeseries)
                   values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
                rows,
            )

            if parsed:
                with self.db.cursor().copy(
                    "copy match_actions (match_id, seq, t_ms, player_number, type, x, y, payload) from stdin"
                ) as cp:
                    for a in parsed.actions:
                        cp.write_row((mid, a["seq"], a["t_ms"], a["player_number"], a["type"], a["x"], a["y"],
                                      _json_text(a["payload"])))
                with self.db.cursor().copy(
                    "copy match_chat (match_id, seq, t_ms, player_number, origination, audience, message) from stdin"
                ) as cp:
                    for c in parsed.chat:
                        cp.write_row((mid, c["seq"], c["t_ms"], c["player_number"], c["origination"], c["audience"],
                                      (c["message"] or "").replace("\x00", "")))
        return status


def _api_players(match: dict):
    for t in match["teams"]:
        for p in t["players"]:
            if p.get("profileId"):
                yield p


def _json_text(v) -> str:
    # Postgres jsonb rejects \u0000, which shows up in some replay strings.
    return json.dumps(v, default=str).replace("\\u0000", "")


def _jsonable(v):
    return json.loads(_json_text(v))
