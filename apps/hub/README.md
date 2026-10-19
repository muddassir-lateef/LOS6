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

Overlay pages (`/overlay/*`, `/tv`) stay public so OBS and TVs can load them;
only admins can change what they show.

**One broadcast, many admins.** The live state (scoreboard, lower third, casters,
countdown, replay, TV ticker) is a single row in Supabase (`hub_state`), pushed to
every overlay, TV, spectator phone and dashboard over Realtime; admins change it
through `hub_patch` (atomic per-key merge, admins only). The broadcast setup
(cameras, comms, VDO.Ninja password, overlay address) is shared the same way
(`hub_config`, admins only). Only each admin's OBS connection stays on their device.
So the deployed site works for everything, and overlays load from it on any OBS PC.

**Connecting to OBS**
- *Same computer:* Setup → Connect to OBS → This computer: `localhost`, port and
  password from OBS → Tools → WebSocket Server Settings.
- *From anywhere (recommended at the event):* on the streaming PC run
  `/downloads/LOS6-Connector.cmd` (double-click). It switches on OBS's WebSocket
  server with a strong password if needed, starts OBS, opens a Cloudflare quick
  tunnel (secure `wss://`, no account or router setup) and shows a 6-digit code.
  An admin enters the code under Setup → Connect to OBS → Pair an OBS PC. From
  then on every admin sees the PC as online and can connect, at the same time; if
  the tunnel restarts with a new address, dashboards reconnect on their own.
  Source: `scripts/connector/connector.ps1`; rebuild the download with
  `npm run build:connector` (embeds the public Supabase URL/key from `.env.local`).

Then Setup → **Build LOS6 scenes in OBS**, and run the show from the Live tab.

Every camera is a single browser source reused across scenes. A "slot" is a
nested scene (`LOS6 [slot] …`) holding all cameras with one visible, so
switching a camera is a visibility toggle and never a reconnect. Rebuilding only
touches things named `LOS6…`, and keeps your own sources placed inside slots
(e.g. game capture in `LOS6 [slot] Game`).

Layout calibration: adjust positions/sizes/crops in OBS, then Setup → Layout →
**Save current layout**. It's stored in Supabase (`obs_layouts`, admins only) and
re-applied after every rebuild; **Restore saved layout** snaps OBS back to it
without a rebuild, and **Reset to default** forgets it and rebuilds.
