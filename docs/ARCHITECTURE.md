# How LOS6 fits together

League of Shaheens VI: a 4-day Age of Empires II **3v3** LAN in Lahore (6 teams, full round robin of
Bo3 sets, then a Bo5 Grand Final for the top two). This repo is everything around it: the broadcast
dashboard, the OBS overlays, the venue TVs, the spectator app, and the database.

## Hosting: two services, nothing else
- **Vercel** hosts `apps/hub` (a Vite + React site) and one serverless function, `api/assistant.ts`
  (the AI: Ask Shaheen and Copilot, via Fireworks; the key is server-side only).
- **Supabase** is the backend: Postgres with row-level security, Auth (Discord), Realtime (live
  updates to every screen) and Storage (crowd photos, player cut-outs).
- OBS runs on the streaming PC; the dashboard talks to it over obs-websocket (directly, or through the
  LOS6 Connector's tunnel). There is no other server.

## The pieces (all in `apps/hub`)
| Who | Where | What |
|---|---|---|
| Crew and admins | `/` (signed in) | The dashboard (`pages/Control.tsx`): Live (On air, Match, Graphics), Automations, Crew guide, Setup, Sign-ups, Teams, Schedule, Food & stay, Venue, Event fund, Checklist, Event info, Users |
| Spectators and players | `/` (signed in) | The app (`pages/Spectator.tsx`): Home, Predict, Polls, Ranks, Food, Me; the vote popup; Ask Shaheen |
| OBS | `/overlay/*` | Browser sources: scoreboard, lower third, versus, line-up, draft, break, standings, poll, champions, replay, clock… (public, read-only) |
| Venue TVs | `/tv` | Rotating panels (public) |
| Casters | `/casters` | The match, rosters and cues on a tablet (public) |
| Captains | `/draft` | The map and civ drafts (aoe2cm.net, proxied as `/cm-api`) |
| Crew phones | `/remote` | Phone replay remote |
| Everyone | `/help`, `/guide`, `/public`, `/recap`, `/handbook` | The help wiki, event info, schedule & results, recaps, printable handbook |

## Data flow
- **One live state for the broadcast**: `hub_state` (one row) holds the scoreboard, lower third,
  poll on stream, replay badge, TV settings, features… Dashboards change it through `hub_patch`
  (a per-key merge); overlays, TVs and phones get it over Realtime. `hub_config` (staff only) holds the
  OBS setup (cameras, comms, overlay address).
- **The score comes only from the game log** (`series_games`); triggers count it into `series`. A
  result needs the map and every player's civ, player and flank/pocket.
- **Indie Coins** are a ledger (`coin_ledger`) written only by triggers on votes and polls (start 1,000,
  +10 per poll, stakes, payouts with a 1.5× floor, bonuses). Rules: `src/lib/coinRules.ts` + migration 0032.
- **Every crew action offers Undo** (`src/lib/undo.tsx`), and changes are logged (`activity_log`).
- **Copilot** runs tools in the browser (they drive OBS and the overlays); the server only talks to the
  model. Every action is a named tool with a risk: safe ones run, sensitive ones need Allow.
- **The help wiki** (`src/help`) is Markdown in TypeScript, shown at `/help`, behind every "?" on the
  dashboard and in the Crew guide tab, and given to the AI (`server/assistant.ts` picks the pages that
  match each question), so the app, the guide and the AI say the same thing.

## Folders
| Path | What |
|---|---|
| `apps/hub/src/pages` | Pages and dashboard tabs |
| `apps/hub/src/components` | Shared pieces (status pill, next step, run of show, popups, help…) |
| `apps/hub/src/lib` | Logic: OBS (`obs.ts`, `setup.ts`, `replayPlayers.ts`), actions (`actions.ts`, `gameActions.ts`), data hooks, coins, people, net (offline), resume, shortcuts, export, results card |
| `apps/hub/src/help` | The help wiki's pages |
| `apps/hub/server`, `apps/hub/api` | The AI function (shared by Vercel and the dev server) |
| `apps/hub/tests` | Browser and database test suites (`npm run test:ui`, see its README) |
| `supabase/migrations` | The schema, numbered (list: `docs/MIGRATIONS.md`) |
| `services/replays` | Python CLI: migrations, users/admins, the replay fetcher used to rank players |

## Working on it
- `npm run dev` (http://localhost:5173), `npm run typecheck`, `npm run build`.
- **Migrations**: add the next number in `supabase/migrations` (idempotent SQL: `create or replace`,
  `if not exists`, and `where` on every delete/update, because Supabase blocks bare ones), run
  `npm run migrate`, and add a line to `docs/MIGRATIONS.md`.
- **New features**: give staff Undo, give Copilot a read tool and Allow/Deny edits (watch `MAX_TOOLS`),
  add a help page or section, and a test.
- **Tests**: `npm run test:ui -- quick` before deploying; `all` and `obs` before the event.
- **Secrets** live only in the root `.env` (backend) and `apps/hub/.env.local` (public Supabase config);
  the Fireworks key is server-side only (a Vercel environment variable).
