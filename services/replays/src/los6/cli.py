"""los6 command line.

  los6 migrate                     create tables + storage bucket
  los6 find <name or steam id>     look up a player's profile id
  los6 users                       list people who signed in to the hub
  los6 admin <discord name|id>     give someone the admin (broadcaster) role
  los6 admin --revoke <...>        make them a spectator again
  los6 fetch <profile_id>          download, parse and store the last 20 3v3 games
      -n 50                        how many games (default 20)
      --since 2026-09-01           all games since this date (no count limit unless -n given)
      --teams 2v2 | any            team layout filter (default 3v3)
"""

import argparse
import sys
import traceback
import warnings
from datetime import datetime, timezone

from dotenv import load_dotenv

from . import api


def cmd_find(args):
    for p in api.search_profiles(args.query):
        print(f"{p['profileId']:>10}  {p['name']:<30} {p.get('country') or '':<3} games={p.get('games')}  steam={p.get('steamId') or '-'}")


def cmd_migrate(args):
    from .store import Store
    Store().migrate()
    print("migrations applied")


def cmd_users(args):
    from .store import Store
    rows = Store().db.execute(
        "select role, username, display_name, discord_id, last_sign_in_at from profiles order by role, username"
    ).fetchall()
    if not rows:
        print("nobody has signed in yet")
    for role, user, name, did, seen in rows:
        print(f"{role:<10} {user or '-':<24} {name or '-':<24} discord={did or '-'}  last={seen:%Y-%m-%d %H:%M}" if seen else
              f"{role:<10} {user or '-':<24} {name or '-':<24} discord={did or '-'}")


def cmd_admin(args):
    from .store import Store
    role = "spectator" if args.revoke else "admin"
    rows = Store().db.execute(
        """update profiles set role = %s
           where discord_id = %s or lower(username) = lower(%s) or lower(display_name) = lower(%s)
           returning username, display_name""",
        (role, args.who, args.who, args.who),
    ).fetchall()
    if not rows:
        sys.exit(f"no signed-in user matches {args.who!r}; they need to log in to the hub once first (see `los6 users`)")
    if len(rows) > 1:
        print(f"warning: matched {len(rows)} users")
    for user, name in rows:
        print(f"{user} ({name}) is now {role}")


def cmd_fetch(args):
    from .parse import parse_replay
    from .store import Store

    profile = api.get_profile(args.profile_id)
    if profile is None:
        sys.exit(f"no profile with id {args.profile_id}; try `los6 find <name>`")
    print(f"{profile['name']} ({args.profile_id})")

    store = Store()
    store.upsert_players([profile])

    shape = None if args.teams == "any" else args.teams
    limit = args.limit if args.limit is not None else (None if args.since else 20)
    matches = api.find_matches(args.profile_id, shape=shape, limit=limit, since=args.since, max_scan=args.max_scan)
    desc = f"{len(matches)} {shape or 'any'} games" + (f" since {args.since:%Y-%m-%d}" if args.since else "")
    if limit is not None and len(matches) < limit and not args.since:
        desc += f" (only found {len(matches)} within their last {args.max_scan} games; raise --max-scan to look further)"
    print(desc)

    for m in matches:
        mid = m["matchId"]
        label = f"  {mid}  {m.get('started', '')[:16]}  {m.get('mapName') or '?':<16} {m.get('leaderboardName') or m.get('name')}"
        if not args.force and store.match_status(mid) in ("parsed", "no_replay"):
            print(f"{label}  skip (already stored)")
            continue

        replay = api.download_replay(m, args.profile_id)
        parsed, error = None, None
        if replay is not None:
            try:
                parsed = parse_replay(replay)
            except Exception as e:
                error = "".join(traceback.format_exception_only(e)).strip()
        status = store.save_match(m, replay, parsed, error)
        extra = f" ({len(parsed.actions)} actions)" if parsed else (f": {error}" if error else "")
        print(f"{label}  {status}{extra}")


def _date(s: str) -> datetime:
    return datetime.strptime(s, "%Y-%m-%d").replace(tzinfo=timezone.utc)


def main():
    warnings.filterwarnings("ignore", category=SyntaxWarning)
    load_dotenv()
    ap = argparse.ArgumentParser(prog="los6")
    sub = ap.add_subparsers(required=True)

    p = sub.add_parser("migrate")
    p.set_defaults(fn=cmd_migrate)

    p = sub.add_parser("find")
    p.add_argument("query")
    p.set_defaults(fn=cmd_find)

    p = sub.add_parser("users")
    p.set_defaults(fn=cmd_users)

    p = sub.add_parser("admin")
    p.add_argument("who", help="Discord username, display name or Discord user id")
    p.add_argument("--revoke", action="store_true")
    p.set_defaults(fn=cmd_admin)

    p = sub.add_parser("fetch")
    p.add_argument("profile_id", type=int)
    p.add_argument("-n", "--limit", type=int, default=None, help="max games (default 20, or unlimited with --since)")
    p.add_argument("--since", type=_date, help="only games started on/after this date (YYYY-MM-DD, UTC)")
    p.add_argument("--teams", default="3v3", help="team layout, e.g. 3v3, 4v4, 1v1, or 'any' (default 3v3)")
    p.add_argument("--max-scan", type=int, default=1000, help="how far back in history to look (default 1000 games)")
    p.add_argument("--force", action="store_true", help="re-download and re-parse stored matches")
    p.set_defaults(fn=cmd_fetch)

    args = ap.parse_args()
    args.fn(args)
