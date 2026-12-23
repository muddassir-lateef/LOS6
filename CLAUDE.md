# CLAUDE.md

Conventions for working in this repo. Read `docs/ARCHITECTURE.md` before changing anything structural,
`docs/AGENT.md` before touching Copilot or its tools, and `docs/MIGRATIONS.md` before touching the schema.

## What this is

Software for the League of Shaheens 6 Age of Empires II 3v3 LAN (Lahore, 17–20 December 2026): broadcast
dashboard with a tool-calling assistant (Copilot), OBS overlays, venue TVs, spectator app, and the database
behind all of them. It ran a live event. Assume a change can reach people who are using it.

## Hosting: no application server

- **Vercel** serves `apps/hub` (Vite + React) plus five stateless functions in `apps/hub/api/`
  (`assistant`, `intel`, `login-pass`, `community-sync`, `turn`). Each exists only because it holds a key the
  browser must never see; the logic lives in `apps/hub/server/` and the dev server runs the same code.
- **Supabase** is the backend: Postgres with row-level security, Discord auth, Realtime, Storage.
- **OBS** runs on the streaming PC and is driven over obs-websocket from the browser.

**There is no long-running application server, by design.** If a task seems to need one, say so and stop
rather than adding it.

## Layout

| Path | What |
|---|---|
| `apps/hub` | Dashboard, overlays, spectator app, Copilot (React + Vite, workspace `@los6/hub`) |
| `apps/hub/api`, `apps/hub/server` | The Vercel functions and their shared logic |
| `apps/hub/src/help` | The help wiki: shown at `/help` and the corpus the assistant retrieves from |
| `apps/hub/tests` | Browser and database suites (`npm run test:ui`) |
| `supabase/migrations` | Schema, RLS, triggers (SQL) |
| `services/replays` | Python CLI: `migrate`, users and admins, the replay fetcher |
| `docs/` | Architecture, agent, migrations index, rules |

New web apps go in `apps/<name>` (package `@los6/<name>`); backend jobs and tools in `services/<name>`.
Node >= 22.

```sh
npm run dev          # the hub on http://localhost:5173
npm run typecheck    # all workspaces
npm run build        # production build
npm run migrate      # apply supabase/migrations
npm run test:ui -- quick
```

## The rules that matter

**1. Business rules live in Postgres, not in the interface.**
Hiding a button is not a rule. Examples already in the schema:
- A series' score is recounted from its game log by a trigger (`series_games_score`, migration 0040), and a
  game with a winner is rejected unless it is complete (`series_games_check`).
- The Indy Coin ledger (`coin_ledger`) has no insert grant for clients. Only database code writes it:
  triggers on votes and polls, and `security definer` functions such as `coins_bonus_all`.
- A locked team snapshot cannot be changed or unpublished (`published_teams_guard`, migration 0028).
- An invite link never lowers a role (migration 0062).

**If you are about to enforce a rule in a React component, you are in the wrong file.**

**2. Migrations are numbered, documented and re-runnable.**
`npm run migrate` executes every file in `supabase/migrations` in order on every run
(`services/replays/src/los6/store.py`). Anything that is not idempotent breaks the next run. Use
`create or replace`, `if not exists`, `drop ... if exists`, and a `where` on every update and delete.
Every file starts with a comment header saying what it does. Add the next number and a row in
`docs/MIGRATIONS.md` in the same change.

**3. Row-level security is the only access control facing the public.**
The Supabase URL and publishable key ship in the browser bundle by design. Every table has RLS enabled.
Roles are `spectator`, `caster`, `crew` and `admin`; `is_admin()` is true for crew and admins,
`is_full_admin()` only for admins. A new table gets RLS and explicit policies in the migration that creates
it. Where the public may see part of a staff-only table, expose a view with only those columns
(`meals_public`, `schedule_public`) rather than loosening the table's policy.

**4. Agent tools are typed and tiered by risk.**
Every Copilot tool is a `BroadcastAction` (`src/lib/actions.ts`) with typed parameters and
`risk: "safe" | "sensitive"`. Safe tools run at once; sensitive ones wait for a person to press Allow. Tools
call Supabase as the signed-in person, so RLS still decides what they can do. **Adding a tool means
declaring its risk.** Anything that moves coins, records results, or changes teams, money or roles is
sensitive. Deleting records is not a tool: deleting a poll, a recorded game or a user stays a button.
The one exception today is `checkpoint.run`, which can delete a saved checkpoint, and lets an admin load one
over the live event; both go through Allow, and a real load saves the current state first so it can be
undone. Keep the admin tool list under `MAX_TOOLS` (`src/lib/assistant.ts`; the `feat` suites check it).
Details: `docs/AGENT.md`.

**5. One source of truth for the people and the model.**
The help wiki (`src/help`, Markdown in TypeScript) is shown at `/help`, opens from the dashboard's "?"
buttons, and is what the assistant retrieves from. The `/help` search box and the assistant use the same
scorer (`searchHelp` in `src/help/index.ts`). When behaviour changes, change the wiki page in the same
commit.

**6. No vector store, on purpose.**
Retrieval is keyword scoring plus a synonym table (including Roman Urdu) over a small curated corpus. It is
predictable, testable, needs nothing extra to host, and gives the help search and the model the same
answer. If the corpus outgrows it, raise it; do not quietly add embeddings.

**7. Every crew action offers Undo.**
Anything that changes shared state calls `offerUndo` (`src/lib/undo.tsx`), which also writes the shared
`activity_log`. Changes made by Copilot or an automation are tagged with their source. The few things that
cannot be undone (deleting a poll, deleting a user, the tournament reset) say so in a confirm dialog.
A new crew action without an undo path is incomplete.

## Secrets

The root `.env` holds backend secrets and `apps/hub/.env.local` the public Supabase config; both are
git-ignored. `.env.example` and `apps/hub/.env.example` show the shape with placeholders only. **Never commit
a key, never print one in a log line, and never move a server-side key into client code** (only `VITE_*`
variables reach the bundle).

## Tests

`apps/hub/tests` drives headless Chrome against the dev site and the real Supabase project, with temporary
accounts that are deleted afterwards, snapshot-and-restore for anything shared, and a throwaway portable OBS
on its own port. Run `npm run test:ui -- quick` before calling a change done, and the suite for the area you
touched. Output goes to `apps/hub/tests/.out/` (git-ignored). CI runs only the type check and the build:
the suites need the real project and an OBS.

## Working style

- Read the relevant doc first.
- Prefer a migration plus a trigger over application logic.
- When a change spans the database, the app and the wiki, do all three or none.
- If a task conflicts with anything above, stop and say so rather than working around it.
