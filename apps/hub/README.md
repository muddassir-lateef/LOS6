# Broadcast hub

The LOS6 web app: broadcaster dashboard (drives OBS over obs-websocket), the
overlay pages OBS loads as browser sources, and the phone-first spectator app.

```sh
npm install        # from the repo root (npm workspaces)
npm run dev        # http://localhost:5173 (also on your LAN IP)
```

Public Supabase config goes in `apps/hub/.env.local` (see `.env.example`).

Sign-in is Discord via Supabase Auth. Everyone who signs in is a
**spectator**. **Admins** get the broadcast dashboard. Make the first admin
from the CLI after they've signed in once, then manage the rest in the
dashboard's Users tab:

```sh
npm run los6 -- users                 # who has signed in
npm run los6 -- admin <discord name>  # promote   (--revoke to demote)
```

Overlay pages (`/overlay/*`) stay public so OBS and TVs can load them, but only
admins can change overlay state: the sync server checks the Supabase session's
role and refuses changes from anyone else.

1. OBS → Tools → WebSocket Server Settings → enable, note port/password.
2. Open the hub, connect, then Setup → **Build LOS6 scenes in OBS**.
3. Switch scenes / camera slots / overlays from the Live tab.

Every camera is a single browser source reused across scenes. A "slot" is a
nested scene (`LOS6 [slot] …`) holding all cameras with one visible, so
switching a camera is a visibility toggle and never a reconnect. Rebuilding only
touches things named `LOS6…`, and keeps your own sources placed inside slots
(e.g. game capture in `LOS6 [slot] Game`).

Layout calibration: adjust positions/sizes/crops in OBS, then Setup → Layout →
**Save current layout**. It's stored in Supabase (`obs_layouts`, admins only) and
re-applied after every rebuild; **Restore saved layout** snaps OBS back to it
without a rebuild, and **Reset to default** forgets it and rebuilds.

Overlay state (scoreboard, lower third, casters, countdown) syncs through a
small WebSocket server inside the dev server and is saved to
`apps/hub/server/data/state.json`.
