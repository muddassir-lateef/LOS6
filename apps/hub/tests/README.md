# LOS6 hub tests

Browser and database tests that drive the real app the way people use it: headless Chrome on the
dev site, against the real Supabase project. Run them before the event and after changes.

```sh
npm run dev                         # in one terminal (the site on http://localhost:5173)
npm run test:ui -- quick            # coins, ui8, popup (~5 min)
npm run test:ui -- all              # every suite that doesn't need OBS (~20 min)
npm run test:ui -- obs              # ui6, e2e, loop with a throwaway OBS (~10 min)
npm run test:ui -- coins people     # any suites by name
npm run test:ui -- --site=https://www.aoepak.com all   # the same, against the live site
```

By default the suites drive the dev server. `--site=` (or `LOS6_SITE`) points them at another copy,
such as the live site after a deploy: they open its `/los6/...` pages (`lib/site.mjs`). The database is
the same real project either way. Leave the OBS suites on the dev server: they point the throwaway
OBS at the overlays of whichever site you give.

Screenshots, downloads and logs go to `tests/.out/` (git-ignored).

## Needs
- Node 22+ and Google Chrome (`C:\Program Files\Google\Chrome\Application\chrome.exe`).
- The repo's `.env` (Supabase URL, secret key, `DATABASE_URL`).
- Python with `psycopg`, `supabase` and `python-dotenv`: the `services/replays` virtualenv has them
  (`cd services/replays && uv sync`). Or set `LOS6_PYTHON` to another Python.
- For `obs`: OBS installed at `C:\Program Files\obs-studio` (or set `OBS_DIR`).

## Safe on the live project
- Every suite runs with **temporary accounts** (`los6-fn-…@example.invalid`, named "FN …"), deleted
  afterwards with everything they made. Test rows are named "FN …" and removed too.
- Shared settings a suite touches (a feature switch, the clock corner, the replay badge) are put back.
- `people` borrows one published player: the published teams and that player are written to
  `tests/.out/people_snapshot.json` first and put back exactly, even after an interrupted run.
- Every run first sweeps up whatever an interrupted earlier run left (test accounts, FN rows, the
  borrowed player). Clean-up retries if the network drops.
- The OBS suites never touch your OBS: `lib/obs_portable.py` copies OBS into `tests/.out/obsport`
  (its own settings, websocket port 4466; yours is 4455), runs it, then closes and deletes it.

## Suites
| Suite | What it checks | Accounts |
|---|---|---|
| `feat`, `feat2` | Copilot and Ctrl+K tools, tool counts | admin |
| `timer` | The series timer: start/end/record order, clock clamp, End series | admin |
| `ui4` | Record form prefill, undo, the command box | admin |
| `ui5` | Series timer buttons | admin |
| `ui7` | First-time tour, feature switches, phone layout | admin |
| `ui8` | Run of show, resume after a reload, offline, shortcuts, export, results card, Activity | admin |
| `people` | Known as names and cut-out photos, on the app and the Versus/Line-up scenes | admin + one borrowed player |
| `coins` | Indy Coin: 84 checks (votes, stakes, settling, corrections, rounding, leaderboard, crowning, cheating) | organiser + 5 spectators |
| `popup` | The vote popup on a phone and a PC, Not now, the public page bar | organiser + 5 spectators |
| `persona` | Seven personas on their own devices; prints what each screen's check found | 5 personas |
| `invite` | Getting people in: invite links (made in Users, opened, used, expired, never lowering a role), a role change reaching an open app, the Home role cards, the shorter sign-up form, the help wiki's "I'm a…" front door and search | 5 personas |
| `showmatch` | The spectators' 4v4 show match: Dashboard → Show match (pick, rename, captain, Undo), the player's Home card, who may change the teams, four civs a team in the game log, show players may stake on it, the 4v4 civ draft. Saves and puts back the real show teams | 5 personas |
| `showcase` | Good-play tags on clips: the database rule, tag / clear / Undo, a team's and a player's showcase list, the Copilot tool (clips.goodplay). Throwaway FN clips, removed after | admin |
| `sim` | The simulator on the real database: start, play a whole set with realistic time (drafts 15, games 40, changeovers 10), jump time, line the schedule up around now, end, and every table is back exactly as it was (fingerprints). Skipped if someone else's simulation is on | admin |
| `views` | The Standings views: clinch numbers proved by playing them out, what's at stake in words (every certain line checked), the results grid, records, today, the rotation clock, Copilot's standings.view; then every view opened at 1920×1080 on the real data (still background, nothing off the stage, no page errors). Changes nothing | admin |
| `help` | The help wiki at `/help` on a phone and a PC, the dashboard's "?" side panel, the Crew guide tab, links from `/draft` and the app | admin |
| `checkpoint` | Save the event under a name and load it back (migration 0066); every table fingerprinted before and after, so it never changes the event | admin |
| `tvs` | The venue TVs, each set up on its own: slides, takeovers, mirroring, the `tv.control` tool, then the TV page in a browser. Changes nothing | admin |
| `scout` | The Crowd Scouting Report (migrations 0071, 0073): rating through each account, coins once, nobody rates themselves or reads others' answers, the totals add up | organiser + 5 spectators |
| `fantasy` | The fantasy league "My Team" (migration 0079): only crew opens it, the picking rules, scoring on made-up results, paying out and undoing it | organiser + 5 spectators |
| `qrlogin` | QR sign-in (migration 0087) against the dev server's `/api/login-pass`: who can make a QR, one use, expired or cancelled ones refused, sign out everywhere | organiser + 5 spectators |
| `community` | The Pakistani community list on aoepak.com (migration 0089): public to read, admin-only to change, sync, hiding, adding by hand and undo | organiser + 5 spectators |
| `ui6` | With OBS: status pill, Graphics groups, player cards, recap | admin |
| `e2e` | With OBS: stream health, mic warning, phone remote, line-up | admin |
| `loop` | With OBS: no black frames between looped clips (with a control run) | admin |

## Files
- `run.mjs`: the entry point (`npm run test:ui`).
- `lib/runners.py`: makes the accounts a suite needs, runs it, cleans up. `lib/common.py`: shared bits.
- `lib/obs_portable.py start|stop`: the throwaway OBS.
- `lib/site.mjs`: which site the suites open (`at("/x")` is that site's `/los6/x`).
- `suites/*.mjs`: one file per suite. They read `LOS6_ROOT`, `LOS6_TEST_OUT` and `LOS6_PYTHON` from
  the runner, and the accounts from their arguments (`admin`) or `PEOPLE` / `PERSONAS` (JSON).
