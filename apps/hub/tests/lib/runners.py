"""python runners.py <kind> <suite>: make the accounts a suite needs, run it, clean up.

kinds:
  admin     one temp organiser (most suites; it gets email + password as arguments)
  people    admin, plus: snapshot the published teams and one real player, put them back exactly after
  users     an organiser + five spectators (PEOPLE env var): coins, popup
  personas  five personas with their own roles and sign-ups (PERSONAS env var): persona, invite, showmatch
"""
import json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
import common  # noqa: E402
from common import api, cleanup, make_users, register, restore_people, run_node, SNAPSHOT, sweep, TESTS  # noqa: E402

kind, suite = sys.argv[1], sys.argv[2]
ids, rc = [], 1
sweep()
try:
    if kind in ("admin", "people"):
        made = make_users({"admin": ("FN Admin", "admin")})
        ids = [made["admin"]["id"]]
        extra = {}
        if kind == "people":
            # the snapshot goes to disk first, so it can be put back even if this run is cut off
            teams = common.db.execute("select data from published_teams where id=1").fetchone()[0]
            target = teams["teams"][0]["players"][0]
            prof = common.db.execute("select nickname, photo_url from profiles where id=%s", (target["user_id"],)).fetchone()
            json.dump({"teams": teams, "user_id": target["user_id"], "name": target["name"], "nickname": prof[0], "photo_url": prof[1]}, open(SNAPSHOT, "w", encoding="utf-8"))
            uploads = os.path.join(TESTS, ".out", "people_uploads.txt")
            os.makedirs(os.path.dirname(uploads), exist_ok=True)
            open(uploads, "w").close()
            extra = {"PEOPLE_TARGET": json.dumps(target), "PEOPLE_UPLOADS": uploads}
        try:
            rc = run_node(suite, (made["admin"]["email"], made["admin"]["password"]), extra)
        finally:
            if kind == "people":
                restore_people()
                paths = [l.strip() for l in open(uploads) if l.strip()]
                if paths: api.storage.from_("faces").remove(paths)
                print("teams identical to before:", common.db.execute("select data = %s::jsonb from published_teams where id=1", (json.dumps(teams),)).fetchone()[0])
    elif kind == "users":
        made = make_users({"org": ("FN Org", "admin"), "a": ("FN Asad", "spectator"), "b": ("FN Bushra", "spectator"),
                           "c": ("FN Kamran", "spectator"), "d": ("FN Dua", "spectator"), "e": ("FN Ehsan", "spectator")})
        ids = [v["id"] for v in made.values()]
        for k in "abcde": register(made[k]["id"], by=made["org"]["id"])
        rc = run_node(suite, (), {"PEOPLE": json.dumps(made)})
    elif kind == "personas":
        made = make_users({"sana": ("FN Sana", "spectator"), "bilal": ("FN Bilal", "spectator"), "hamza": ("FN Hamza", "spectator"),
                           "usman": ("FN Usman", "crew"), "org": ("FN Org", "admin")})
        ids = [v["id"] for v in made.values()]
        register(made["bilal"]["id"], "spectator", ("2026-12-17", "2026-12-18"), by=made["org"]["id"])
        register(made["hamza"]["id"], "player", ("2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"), "FN Hamza", by=made["org"]["id"])
        if suite == "showmatch":
            # the show teams are one real row: saved to disk first, put back afterwards (and by sweep())
            json.dump(common.db.execute("select data from show_teams where id=1").fetchone()[0], open(common.SHOW_SNAPSHOT, "w", encoding="utf-8"))
        try:
            rc = run_node(suite, (), {"PERSONAS": json.dumps(made)})
        finally:
            if suite == "showmatch": common.restore_show()
    else:
        print("unknown kind", kind)
finally:
    cleanup(ids)
sys.exit(rc)
