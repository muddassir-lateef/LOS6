# LOS6: League of Shaheens 6

Software for the League of Shaheens 6 Age of Empires II **3v3** LAN (Lahore, 17–20 December 2026,
Age of Empires Pakistan): broadcast dashboard, OBS overlays, venue TVs, spectator app, and the database.

- **How it fits together:** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) (Vercel + Supabase, nothing else)
- **Database migrations:** [docs/MIGRATIONS.md](docs/MIGRATIONS.md)
- **Help for people using it** (spectators, players, crew, organisers): the in-app wiki at `/help` (content in `apps/hub/src/help`)
- **Tests:** [apps/hub/tests/README.md](apps/hub/tests/README.md)

## Layout

| Path | What | Stack |
|---|---|---|
| `apps/hub` | Broadcast dashboard, OBS overlays, spectator app | React + Vite ([README](apps/hub/README.md)) |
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
