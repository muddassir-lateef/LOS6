"""Shared bits for the test runners: paths, the database, Supabase admin, temp users and cleanup.

Every runner makes its own temporary accounts (los6-fn-…@example.invalid), runs one suite in Node
(cwd apps/hub), then deletes the accounts and every row the tests made (named "FN …" or made by those
accounts). It never snapshots or rewrites whole tables, so changes made meanwhile are left alone."""
import json, os, secrets, subprocess, sys, time
import psycopg
from dotenv import load_dotenv
from supabase import create_client

ROOT = os.environ.get("LOS6_ROOT") or os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "..", ".."))
HUB = os.path.join(ROOT, "apps", "hub")
TESTS = os.path.join(HUB, "tests")
load_dotenv(os.path.join(ROOT, ".env"))
api = create_client(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SECRET_KEY"])
db = psycopg.connect(os.environ["DATABASE_URL"], autocommit=True)
OUT = os.environ.get("LOS6_TEST_OUT", os.path.join(TESTS, ".out"))
os.makedirs(OUT, exist_ok=True)
SNAPSHOT = os.path.join(OUT, "people_snapshot.json")


def fresh_db():
    """A new connection (after the network dropped mid-run)."""
    global db
    try: db.close()
    except Exception: pass
    db = psycopg.connect(os.environ["DATABASE_URL"], autocommit=True)
    return db


def retry(f, tries=6, wait=10):
    """Clean-up must not be lost to a network blip: try again with a fresh connection."""
    for i in range(tries):
        try: return f()
        except Exception as e:
            print(f"(clean-up failed: {e}; retrying in {wait} s)")
            time.sleep(wait)
            try: fresh_db()
            except Exception: pass
    raise RuntimeError("clean-up kept failing: run the tests again later (they put back what's left first)")


def restore_people():
    """Put back the published teams and the borrowed player from the snapshot on disk, if any."""
    if not os.path.exists(SNAPSHOT): return
    s = json.load(open(SNAPSHOT, encoding="utf-8"))
    def go():
        with db.transaction():
            db.execute("select set_config('los6.people_edit', 'on', true)")
            db.execute("update published_teams set data=%s where id=1", (json.dumps(s["teams"]),))
            db.execute("update profiles set nickname=%s, photo_url=%s where id=%s", (s["nickname"], s["photo_url"], s["user_id"]))
    retry(go)
    os.remove(SNAPSHOT)
    print("RESTORED the published teams and", s["name"])


SHOW_SNAPSHOT = os.path.join(OUT, "show_teams_snapshot.json")


def restore_show():
    """Put back the show match teams from the snapshot the showmatch suite saved first, if any."""
    if not os.path.exists(SHOW_SNAPSHOT): return
    data = json.load(open(SHOW_SNAPSHOT, encoding="utf-8"))
    retry(lambda: db.execute("update show_teams set data=%s where id=1", (json.dumps(data),)))
    os.remove(SHOW_SNAPSHOT)
    print("RESTORED the show match teams")


def sweep():
    """Before a run: anything an interrupted earlier run left (test accounts, FN rows, a borrowed player, the show teams)."""
    restore_people()
    restore_show()
    old = [str(r[0]) for r in db.execute("select id from profiles where display_name like 'FN %%'").fetchall()]
    if old:
        print(f"(removing {len(old)} test account(s) left by an interrupted run)")
        cleanup(old)


def make_users(spec):
    """spec: {key: (display name, role)} → {key: {email, password, id}}."""
    made = {}
    for k in spec:
        e, p = f"los6-fn-{k}-{secrets.token_hex(3)}@example.invalid", secrets.token_urlsafe(18)
        made[k] = {"email": e, "password": p, "id": api.auth.admin.create_user({"email": e, "password": p, "email_confirm": True}).user.id}
    time.sleep(1.5)  # the profile row is made by a trigger
    for k, (name, role) in spec.items():
        db.execute("update profiles set role=%s, display_name=%s where id=%s", (role, name, made[k]["id"]))
    return made


def register(uid, attend_as="spectator", days=("2026-12-17",), aoe_name=None, by=None):
    """Signs a test account up. by: the run's own (temporary) admin, who may add people while sign-ups are
    closed, as the crew can in the app (registrations_locked, migration 0056): the real lock is never touched."""
    with db.transaction():
        if by:
            db.execute("select set_config('request.jwt.claims', %s, true)", (json.dumps({"sub": str(by), "role": "authenticated"}),))
        db.execute("insert into registrations (user_id, attend_as, aoe_name, days) values (%s, %s, %s, %s::jsonb)",
                   (uid, attend_as, aoe_name, json.dumps([{"date": d, "from": "", "to": ""} for d in days])))


def run_node(suite, args=(), extra_env=None):
    path = os.path.join(TESTS, "suites", suite + ".mjs")
    env = {**os.environ, "LOS6_ROOT": ROOT, "LOS6_TEST_OUT": os.environ.get("LOS6_TEST_OUT", os.path.join(TESTS, ".out")), **(extra_env or {})}
    os.makedirs(env["LOS6_TEST_OUT"], exist_ok=True)
    return subprocess.run(["node", path, *args], cwd=HUB, env=env, timeout=1200).returncode


def cleanup(ids):
    """Everything the test accounts or FN-named test rows left, then the accounts (retried if the network drops)."""
    retry(lambda: _cleanup(ids))


def _cleanup(ids):
    ids = [str(i) for i in ids]
    q = lambda sql, *a: db.execute(sql, a).rowcount
    # a settled test prediction can only be deleted in a reset (polls_keep_settled, migration 0054);
    # the switch lasts just this transaction and only FN test polls are deleted under it
    with db.transaction():
        db.execute("set local los6.resetting = 'on'")
        db.execute("delete from polls where question like 'FN %%'")
    q("delete from invites where note like 'FN %%' or created_by = any(%s::uuid[]) or used_by = any(%s::uuid[])", ids, ids)
    q("delete from series where code like 'FN%%'")
    q("delete from schedule_items where title like 'FN %%'")
    q("delete from checklist_items where category like 'FN %%'")
    q("delete from automations where name like 'FN %%'")
    q("delete from team_drafts where name like 'FN %%'")
    q("delete from crowd_photos where caption like 'FN %%' or user_id = any(%s::uuid[])", ids)
    q("delete from highlights where file_path like 'FN %%' or label like 'FN %%' or created_by = any(%s::uuid[])", ids)
    q("delete from remote_commands where created_by = any(%s::uuid[])", ids)
    q("delete from day_awards where user_id = any(%s::uuid[]) or created_by = any(%s::uuid[])", ids, ids)
    q("delete from coin_ledger where user_id = any(%s::uuid[])", ids)
    q("delete from poll_votes where user_id = any(%s::uuid[])", ids)
    q("delete from activity_log where text like 'FN %%' or by = any(%s::uuid[]) or by_name like 'FN %%'", ids)
    q("delete from expenses where item like 'FN %%' or deal_id in (select id from deals where title like 'FN %%')")
    q("delete from deals where title like 'FN %%'")
    q("delete from stays where name like 'FN %%'")
    q("delete from registrations where user_id = any(%s::uuid[])", ids)
    for bucket in ("crowd", "faces"):
        for uid in ids:
            try:
                files = api.storage.from_(bucket).list(uid)
                if files: api.storage.from_(bucket).remove([f"{uid}/{f['name']}" for f in files])
            except Exception as e:
                print(f"storage cleanup ({bucket}):", e)
    for uid in ids:
        try: api.auth.admin.delete_user(uid)
        except Exception as e: print("delete user:", e)
    left = db.execute("select (select count(*) from profiles where id = any(%s::uuid[])), (select count(*) from polls where question like 'FN %%'), (select count(*) from series where code like 'FN%%')", (ids,)).fetchone()
    print(f"CLEANUP: left users {left[0]}, FN polls {left[1]}, FN series {left[2]}")
