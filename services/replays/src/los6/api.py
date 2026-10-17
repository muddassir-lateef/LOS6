"""Player lookup, match history and replay download.

Match metadata comes from aoe2companion (sorted, rich lobby info). Replays come
from Microsoft's official endpoint: every player in a ranked/lobby game uploads
the same recording, so any participant's profile id can be used to fetch it.
"""

import io
from datetime import datetime
import zipfile

import httpx

COMPANION = "https://data.aoe2companion.com/api"
REPLAY_URL = "https://aoe.ms/replay/"

_client = httpx.Client(timeout=60, follow_redirects=True, headers={"User-Agent": "los6-tournament-tools"})


def get_profile(profile_id: int) -> dict | None:
    r = _client.get(f"{COMPANION}/profiles/{profile_id}")
    if r.status_code == 404:
        return None
    r.raise_for_status()
    return r.json()


def search_profiles(query: str) -> list[dict]:
    """Search by name or Steam id. Names aren't unique; use this to find a profile id."""
    r = _client.get(f"{COMPANION}/profiles", params={"search": query, "page": 1})
    r.raise_for_status()
    return r.json()["profiles"]


def team_shape(match: dict) -> str:
    """'4v4', '2v2', '1v1', ... from the lobby teams (spectators excluded)."""
    sizes = [
        sum(1 for p in t["players"] if p.get("status", "player") == "player")
        for t in match["teams"]
    ]
    return "v".join(str(n) for n in sorted(s for s in sizes if s))


def find_matches(
    profile_id: int,
    shape: str | None = "4v4",
    limit: int | None = 20,
    since: datetime | None = None,
    max_scan: int = 1000,
) -> list[dict]:
    """Finished matches for a player, newest first.

    shape    only keep games with this team layout, e.g. "4v4"; None keeps everything.
             Checked on the actual teams, so custom lobbies count, not just the ranked ladder.
    limit    stop after this many matches; None means no limit (use with `since`).
    since    stop once games start before this time.
    max_scan give up after looking at this many games of history, so a player
             with few 4v4s doesn't page through their entire career.
    """
    found: list[dict] = []
    page, scanned = 1, 0
    while scanned < max_scan and (limit is None or len(found) < limit):
        r = _client.get(f"{COMPANION}/matches", params={"profile_ids": profile_id, "page": page, "per_page": 100})
        r.raise_for_status()
        batch = r.json()["matches"]
        if not batch:
            break
        for m in batch:
            scanned += 1
            if since and m.get("started") and _ts(m["started"]) < since:
                return found
            if not m.get("finished"):
                continue
            if shape and team_shape(m) != shape:
                continue
            found.append(m)
            if limit is not None and len(found) >= limit:
                return found
        page += 1
    return found


def _ts(s: str) -> datetime:
    return datetime.fromisoformat(s.replace("Z", "+00:00"))


def match_profile_ids(match: dict) -> list[int]:
    return [p["profileId"] for t in match["teams"] for p in t["players"] if p.get("profileId")]


def download_replay(match: dict, prefer_profile_id: int) -> bytes | None:
    """Return the raw .aoe2record bytes, or None if no participant's upload is available."""
    others = [pid for pid in match_profile_ids(match) if pid != prefer_profile_id]
    for pid in [prefer_profile_id, *others]:
        r = _client.get(REPLAY_URL, params={"gameId": match["matchId"], "profileId": pid})
        if r.status_code != 200 or not r.content.startswith(b"PK"):
            continue
        with zipfile.ZipFile(io.BytesIO(r.content)) as z:
            name = next((n for n in z.namelist() if n.endswith(".aoe2record")), None)
            if name:
                return z.read(name)
    return None
