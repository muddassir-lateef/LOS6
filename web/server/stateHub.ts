// Local real-time state for overlays and TVs.
//
// Anyone can connect and receive state (OBS browser sources and TVs have no
// login). Only admins can change it: a client sends its Supabase access token,
// the server checks the user's role, and patches from anyone else are refused.
// The dashboard sends patches, every connected page (OBS browser sources,
// TVs, other dashboards) receives the merged state. State is persisted to
// server/data/state.json so a dev-server restart doesn't wipe the scoreboard.
// This will move to Supabase Realtime later; the message shape stays the same.

import fs from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";
import { WebSocketServer, WebSocket } from "ws";

const WS_PATH = "/los6-state";
const DATA_FILE = path.resolve(import.meta.dirname, "data", "state.json");

type State = Record<string, unknown>;

function load(): State {
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
  } catch {
    return {};
  }
}

let saveTimer: NodeJS.Timeout | undefined;
function save(state: State) {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    fs.writeFileSync(DATA_FILE, JSON.stringify(state, null, 2));
  }, 250);
}

// Shallow-merge per top-level key: {scoreboard: {scoreA: 2}} only touches scoreA.
function merge(state: State, patch: State): State {
  const next = { ...state };
  for (const [k, v] of Object.entries(patch)) {
    const cur = next[k];
    next[k] =
      v && typeof v === "object" && !Array.isArray(v) && cur && typeof cur === "object" && !Array.isArray(cur)
        ? { ...cur, ...v }
        : v;
  }
  return next;
}

type SupabaseEnv = { url: string; key: string };

// token -> role for a minute, so reconnects (and every overlay tab) don't re-hit Supabase.
const roleCache = new Map<string, { role: string | null; at: number }>();

/** Resolve an access token to the user's role, via Supabase Auth + the profiles table (RLS applies). */
async function roleFor(token: string, sb: SupabaseEnv): Promise<string | null> {
  const hit = roleCache.get(token);
  if (hit && Date.now() - hit.at < 60_000) return hit.role;
  const role = await lookupRole(token, sb);
  roleCache.set(token, { role, at: Date.now() });
  return role;
}

async function lookupRole(token: string, sb: SupabaseEnv): Promise<string | null> {
  const headers = { apikey: sb.key, Authorization: `Bearer ${token}` };
  const u = await fetch(`${sb.url}/auth/v1/user`, { headers });
  if (!u.ok) return null;
  const { id } = (await u.json()) as { id: string };
  const r = await fetch(`${sb.url}/rest/v1/profiles?id=eq.${id}&select=role`, { headers });
  if (!r.ok) return null;
  const rows = (await r.json()) as { role: string }[];
  return rows[0]?.role ?? null;
}

export function stateHub(sb: SupabaseEnv): Plugin {
  return {
    name: "los6-state-hub",
    configureServer(server) {
      let state = load();
      const wss = new WebSocketServer({ noServer: true });

      server.httpServer?.on("upgrade", (req, socket, head) => {
        if (req.url?.startsWith(WS_PATH)) {
          wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
        }
      });

      const broadcast = () => {
        const msg = JSON.stringify({ type: "state", state });
        for (const c of wss.clients) if (c.readyState === WebSocket.OPEN) c.send(msg);
      };

      wss.on("connection", (ws) => {
        let isAdmin = false;
        let authPending: Promise<void> | null = null;
        ws.send(JSON.stringify({ type: "state", state }));
        ws.on("message", async (raw) => {
          let msg: { type?: string; patch?: State; token?: string };
          try {
            msg = JSON.parse(String(raw));
          } catch {
            return;
          }
          if (msg.type === "auth" && msg.token) {
            const token = msg.token;
            authPending = (async () => {
              const role = await roleFor(token, sb).catch(() => null);
              isAdmin = role === "admin";
              if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "auth", role }));
            })();
            return;
          }
          if (msg.type === "patch" && msg.patch) {
            // A click right after connecting waits for the role check instead of being refused.
            if (authPending) await authPending;
            if (!isAdmin) {
              ws.send(JSON.stringify({ type: "error", message: "Only admins can change overlays" }));
              return;
            }
            state = merge(state, msg.patch);
            save(state);
            broadcast();
          }
        });
      });
    },
  };
}
