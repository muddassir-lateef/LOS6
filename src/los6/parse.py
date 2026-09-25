"""Turn an .aoe2record into database rows using mgz."""

import io
import json
from dataclasses import dataclass
from datetime import timedelta
from importlib.metadata import version

import mgz.model
from mgz.model import parse_match, serialize

PARSER_VERSION = f"mgz {version('mgz')}"


class _Lenient(dict):
    def __missing__(self, key):
        return f"Unknown ({key})"


def _lenient_consts(get=mgz.model.get_consts):
    # mgz raises KeyError on lobby setting ids newer than its lookup tables
    # (e.g. map reveal 3), which would throw away an otherwise fine replay.
    return {k: _Lenient(v) if isinstance(v, dict) else v for k, v in get().items()}


mgz.model.get_consts = _lenient_consts


@dataclass
class ParsedReplay:
    header: dict           # columns for the matches table
    players: list[dict]    # per replay player, keyed by profile_id later
    actions: list[dict]
    chat: list[dict]
    full_json: bytes       # complete mgz serialization, for storage


def ms(td: timedelta | None) -> int | None:
    return None if td is None else int(td.total_seconds() * 1000)


def _enum(v):
    return getattr(v, "name", v)


def _pos(p):
    return (p.x, p.y) if p is not None else (None, None)


def parse_replay(data: bytes) -> ParsedReplay:
    m = parse_match(io.BytesIO(data))

    uptimes: dict[int, dict[str, int]] = {}
    for u in m.uptimes:
        num = getattr(u.player, "number", u.player)
        uptimes.setdefault(num, {})[_enum(u.age)] = ms(u.timestamp)

    players = []
    for p in m.players:
        x, y = _pos(p.position)
        up = uptimes.get(p.number, {})
        players.append({
            "profile_id": p.profile_id,
            "player_number": p.number,
            "replay_name": p.name,
            "team_id": p.team_id[0] if isinstance(p.team_id, list) and p.team_id else p.team_id,
            "color": p.color,
            "color_id": p.color_id,
            "civilization": p.civilization,
            "civilization_id": p.civilization_id,
            "winner": p.winner,
            "rating": p.rate_snapshot,
            "eapm": p.eapm,
            "handicap": getattr(p, "handicap", None),
            "start_x": x,
            "start_y": y,
            "feudal_ms": up.get("FEUDAL_AGE"),
            "castle_ms": up.get("CASTLE_AGE"),
            "imperial_ms": up.get("IMPERIAL_AGE"),
            "timeseries": [
                {"t_ms": ms(t.timestamp), "total_resources": t.total_resources, "total_objects": t.total_objects}
                for t in (p.timeseries or [])
            ],
        })

    actions = []
    for i, a in enumerate(m.actions):
        x, y = _pos(a.position)
        actions.append({
            "seq": i,
            "t_ms": ms(a.timestamp),
            "player_number": a.player.number if a.player else None,
            "type": _enum(a.type),
            "x": x,
            "y": y,
            "payload": serialize(a.payload),
        })

    chat = [
        {
            "seq": i,
            "t_ms": ms(c.timestamp),
            "player_number": c.player.number if c.player else None,
            "origination": _enum(c.origination),
            "audience": _enum(c.audience),
            "message": c.message,
        }
        for i, c in enumerate(m.chat)
    ]

    full = serialize(m)
    header = {
        "guid": full.get("guid"),
        "replay_hash": full.get("hash"),
        "duration_ms": ms(m.duration),
        "completed": m.completed,
        "game_version": full.get("game_version"),
        "save_version": m.save_version,
        "build_version": m.build_version,
        "dataset": m.dataset,
        "diplomacy_type": m.diplomacy_type,
        "map_id": m.map.id,
        "map_size": m.map.size,
        "map_dimension": m.map.dimension,
        "starting_age": full.get("starting_age"),
        "population": m.population,
        "speed": full.get("speed"),
        "rated": m.rated,
        "restored": m.restored,
        # Settings + map + file sections; drops the bulky lists that have their own tables.
        "summary": {k: v for k, v in full.items() if k not in ("players", "gaia", "actions", "inputs", "chat")},
    }
    return ParsedReplay(
        header=header,
        players=players,
        actions=actions,
        chat=chat,
        full_json=json.dumps(full, default=str).encode(),
    )
