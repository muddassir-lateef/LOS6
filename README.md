# LOS6: League of Shaheens 6

Software for the League of Shaheens 6 Age of Empires II **3v3** LAN (Lahore, 17–20 December 2026,
Age of Empires Pakistan): broadcast dashboard, OBS overlays, venue TVs, spectator app, and the database.
The dashboard includes **Copilot, a tool-calling LLM agent**: the crew asks in plain words, and it calls
121 typed tools, the same actions as the buttons. Sensitive ones wait for a person to press Allow, and every
outcome is logged.

**At the event.** The system ran all four days, 17–20 December 2026: 15 group sets, 3 playoff sets and the
Grand Final, 40 games recorded through the game log, and a 4v4 show match. 66 people signed in, and 43 of
them cast 512 votes on 57 predictions and polls, staking 721,077 Indy Coins. The crew made 998 logged,
undoable changes from the dashboard and used Copilot throughout. 371 of those changes came from automations,
which made 430 calls to the agent's tools. On the night of the Grand Final the database hit its free-plan
limits and stopped answering. The project was moved to a paid plan mid-event, and service came back without
losing data.

- **How it fits together:** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) (Vercel + Supabase, nothing else)
- **The agent:** [docs/AGENT.md](docs/AGENT.md) (tools, risk levels, Allow/Deny, logging, retrieval)
- **Database migrations:** [docs/MIGRATIONS.md](docs/MIGRATIONS.md)
- **Conventions for agents working on the repo:** [CLAUDE.md](CLAUDE.md)
- **Help for people using it** (spectators, players, crew, organisers): the in-app wiki at `/help` (content in `apps/hub/src/help`)
- **Tests:** [apps/hub/tests/README.md](apps/hub/tests/README.md)

| Copilot asking before a sensitive action | The dashboard (Live → Match) |
|---|---|
| ![Copilot asking for Allow](docs/screenshots/copilot-allow.png) | ![The broadcast dashboard](docs/screenshots/dashboard.png) |

![The standings overlay as OBS shows it](docs/screenshots/overlay-standings.png)

## Why it is built this way

- **No application server.** A volunteer-run event needs nothing to keep alive. Vercel serves the site
  and five stateless functions that exist only to hold keys. Supabase is the backend. OBS is driven from
  the browser on the venue network.
- **Business rules live in Postgres, not the UI.** Triggers recount scores from the game log, only database
  code writes the coin ledger, and row-level security on every table is the only access control facing the
  public.
- **The agent's loop runs in the browser, its authority stays in the database.** The tools need the local
  OBS, so the browser runs them. The server keeps the key, the sign-in, the daily limits and the prompt.
  Each tool acts with the signed-in person's own permissions.
- **No vector store.** The assistant retrieves from 34 curated help-wiki pages by keyword and synonym
  scoring, the same search people use at `/help`. It is predictable and needs nothing extra to run.

## Layout

| Path | What | Stack |
|---|---|---|
| `apps/hub` | Broadcast dashboard, OBS overlays, spectator app | React + Vite ([README](apps/hub/README.md)) |
| `apps/hub/src/lib/actions.ts`, `adminActions.ts` | Copilot's tools: typed, each with a risk level (26 files declare tools in all, see [docs/AGENT.md](docs/AGENT.md)) | TypeScript |
| `apps/hub/src/pages/Copilot.tsx` | The agent loop, Allow/Deny, action logging | React |
| `apps/hub/api/assistant.ts` | The model call (logic in `apps/hub/server/assistant.ts`) | Vercel function |
| `services/replays` | Admin CLI: `migrate` (database), `users`, `admin`; plus the replay fetcher used before the event to rank players for the team builder | Python + uv ([README](services/replays/README.md)) |
| `supabase/migrations` | Shared database schema (Postgres + RLS) | SQL |
| `packages/*` | Shared code between apps (none yet) | npm workspaces |

New web apps go in `apps/<name>` (package name `@los6/<name>`), backend jobs and
tools in `services/<name>`.

## Getting started

```sh
cp .env.example .env                # backend secrets (Supabase URL, secret key, DB URL)
cp apps/hub/.env.example apps/hub/.env.local
npm install                         # all JS apps (workspaces)
npm run migrate                     # apply supabase/migrations
npm run dev                         # start the hub
```

| Root script | Does |
|---|---|
| `npm run dev` / `build` | hub dev server / production build |
| `npm run typecheck` | type-check every JS workspace |
| `npm run los6 -- <args>` | replay CLI, e.g. `npm run los6 -- fetch 9352896` |
| `npm run migrate` | apply database migrations |
| `npm run test:ui -- quick` | browser + database tests against the dev site (`all`, `obs`, or suite names; see [the tests README](apps/hub/tests/README.md)) |

## License

The code is [MIT](LICENSE). Images, video and audio are not covered (see the scope note in LICENSE).
