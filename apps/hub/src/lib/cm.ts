// Our own front end for aoe2cm.net's Captains Mode backend.
// - Creating a draft is a POST to aoe2cm's API. Its CORS doesn't allow JSON posts from
//   other sites, so it goes through /cm-api, a rewrite to aoe2cm.net/api in vercel.json
//   (and a Vite proxy in dev). No server of our own.
// - The draft itself runs over aoe2cm's socket.io, straight from the browser. Websocket
//   only: browsers don't apply CORS to websockets, and aoe2cm's polling has no CORS.

import { useCallback, useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import { retryImport } from "./lazyRetry";
// the socket library loads only on the draft page (not for every page that lists drafts)
const loadIo = () => retryImport(() => import("socket.io-client")).then((m) => m.io);
import { cmPreset, type CmKind } from "./cmPresets";

const CM = "https://aoe2cm.net";

export type Role = "HOST" | "GUEST" | "SPEC";
export type CmTurn = { id: string; player: "HOST" | "GUEST" | "NONE"; executingPlayer: string; action: string; exclusivity: string; hidden: boolean; parallel: boolean };
export type CmEvent = { player: "HOST" | "GUEST" | "NONE"; executingPlayer?: string; actionType?: string; action?: string; chosenOptionId?: string; isRandomlyChosen?: boolean };
export type CmState = {
  nameHost: string; nameGuest: string;
  hostConnected: boolean; guestConnected: boolean; hostReady: boolean; guestReady: boolean;
  events: CmEvent[];
  preset: { name: string; presetId?: string; turns: CmTurn[]; pools?: { draftOptions?: unknown[]; encodedCivilisations?: string }[] };
};

/** Starts a draft on aoe2cm.net with fixed team names; returns its id. */
export async function createDraft(kind: CmKind, host: string, guest: string, title?: string, bestOf = 3, size = 3): Promise<string> {
  const preset = { ...cmPreset(kind, bestOf, size), ...(title ? { name: title } : {}) };
  const r = await fetch("/cm-api/draft/new", {
    // No cookies: the rewrite would pass ours on to aoe2cm, whose server answers
    // 400 "Request Header Or Cookie Too Large" when a browser has many (e.g. localhost).
    credentials: "omit",
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ preset, private: true, participants: { host, guest } }),
  });
  if (!r.ok) throw new Error(`aoe2cm.net answered ${r.status}`);
  const j = await r.json();
  if (j.status !== "ok") throw new Error(j.message ?? `aoe2cm.net rejected the draft (${(j.validationErrors ?? []).join(", ")})`);
  return j.draftId as string;
}

const VLD: Record<string, string> = {
  VLD_000: "It isn't your turn.", VLD_001: "That can't be picked right now.", VLD_002: "Both captains need to be ready first.",
  VLD_010: "Already banned or taken.", VLD_100: "Already banned or taken.", VLD_101: "Already banned or taken.",
};

/** The next turn to play (our presets have no parallel turns), or null when done. */
export const nextTurn = (s: CmState | null) => (s ? s.preset.turns[s.events.length] ?? null : null);
/** Map drafts list their options; civ drafts use aoe2cm's encoded civ set. */
export const isMapDraft = (s: CmState | null) => !!s?.preset.pools?.some((p) => p.draftOptions?.length);
export const isDone = (s: CmState | null) => !!s && s.events.length >= s.preset.turns.length;

/**
 * Joins a draft as a captain ("HOST"/"GUEST") or spectator. Keeps the draft state
 * live from aoe2cm's socket events and reconnects (and re-claims the seat) on drops.
 *
 * Before the first turn each captain presses "I'm ready" (ready()); the draft starts when
 * both have. aoe2cm also pauses whenever a captain's connection drops and only resumes once
 * both are ready again, so a captain who already pressed it (remembered on this device), or
 * who rejoins a draft under way, is made ready again by itself. A turn nobody takes is
 * picked at random by aoe2cm after 30 seconds.
 * aoe2cm doesn't tell spectators when a captain leaves, so a spectator whose clock has
 * stopped re-joins to get the fresh state (which then shows who's missing).
 */
const readyKey = (id: string, role: Role) => `cm-ready:${id}:${role}`;
/** Did this captain already press "I'm ready" for this draft on this device? */
const pressedReady = (id: string, role: Role) => { try { return localStorage.getItem(readyKey(id, role)) === "1"; } catch { return false; } };

export function useCmRoom(id: string, want: Role) {
  const [state, setState] = useState<CmState | null>(null);
  const [me, setMe] = useState<Role>("SPEC");
  const [clock, setClock] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [seatTaken, setSeatTaken] = useState(false);
  const [conn, setConn] = useState<"connecting" | "live" | "lost" | "final">("connecting");
  const sock = useRef<Socket | null>(null);
  const live = useRef<{ state: CmState | null; beat: number; refreshed: number }>({ state: null, beat: Date.now(), refreshed: 0 });
  live.current.state = state;

  useEffect(() => {
    setState(null); setMe("SPEC"); setClock(null); setError(null); setSeatTaken(false); setConn("connecting");
    if (!id) return;
    let gone = false;
    let s: Socket | null = null;
    let watch: ReturnType<typeof setInterval> | undefined;
    const start = (s2: Socket) => {
      s = s2;
      sock.current = s2;
      const patch = (p: Partial<CmState>) => setState((x) => (x ? { ...x, ...p } : x));
      s2.on("connect", () => setConn("live"));
      s2.on("disconnect", () => setConn((c) => (c === "final" ? c : "lost")));
      s2.on("connect_error", () => setConn("lost"));
      s2.on("draft_state", (st: CmState & { yourPlayerType: Role }) => {
        setState(st);
        setMe(st.yourPlayerType);
        if (want !== "SPEC" && st.yourPlayerType === "SPEC") {
          s2.emit("set_role", { name: want === "HOST" ? st.nameHost : st.nameGuest, role: want }, (cfg: CmState & { yourPlayerType: Role }) => {
            setState(cfg);
            setMe(cfg.yourPlayerType);
            setSeatTaken(cfg.yourPlayerType !== want);
            // the seat is open on another device: try again in a few seconds (it's ours as soon as that one leaves)
            if (cfg.yourPlayerType !== want && !isDone(cfg)) setTimeout(() => { if (!gone && sock.current === s2) s2.disconnect().connect(); }, 4000);
            // Ready again by itself after a drop (the first time is the captain's own click).
            if (cfg.yourPlayerType === want && !isDone(cfg) && (cfg.events.length > 0 || pressedReady(id, want))) {
              s2.emit("ready", {}, (r: CmState) => r && setState((x) => (x ? { ...x, hostReady: r.hostReady, guestReady: r.guestReady } : r)));
            }
          });
        }
      });
      // A finished (or archived) draft: aoe2cm sends the record and closes the socket.
      s2.on("replay", (st: CmState) => { setState(st); setConn("final"); s2.io.reconnection(false); });
      s2.on("player_set_role", (m: { playerType: Role }) => patch(m.playerType === "HOST" ? { hostConnected: true } : m.playerType === "GUEST" ? { guestConnected: true } : {}));
      const beat = () => { live.current.beat = Date.now(); };
      s2.on("player_ready", (m: { playerType: Role }) => { beat(); patch(m.playerType === "HOST" ? { hostReady: true } : m.playerType === "GUEST" ? { guestReady: true } : {}); });
      s2.on("playerEvent", (e: CmEvent) => { beat(); setState((x) => (x ? { ...x, events: [...x.events, e] } : x)); });
      s2.on("adminEvent", (m: { events: CmEvent[] }) => patch({ events: m.events }));
      s2.on("countdown", (c: { value: number; display: boolean }) => { if (c.display) beat(); setClock(c.display ? c.value : null); });
      s2.on("message", (m: string) => setError(m));
      // Spectators: a running draft whose clock stopped ticking means a captain left; re-join for the real state.
      watch = setInterval(() => {
        const { state: st, beat: b, refreshed } = live.current;
        if (want !== "SPEC" || !st || isDone(st) || !(st.hostReady && st.guestReady)) return;
        if (Date.now() - b > 5000 && Date.now() - refreshed > 10000) {
          live.current.refreshed = Date.now();
          s2.disconnect().connect();
        }
      }, 2000);
    };
    // (the socket library is a separate download: see loadIo)
    loadIo().then((io) => { if (!gone) start(io(CM, { transports: ["websocket"], query: { draftId: id }, reconnectionDelayMax: 4000 })); }, () => { if (!gone) setConn("lost"); });
    return () => { gone = true; clearInterval(watch); if (s) { s.removeAllListeners(); s.disconnect(); } sock.current = null; };
  }, [id, want]);

  const ready = useCallback(() => {
    try { localStorage.setItem(readyKey(id, want), "1"); } catch { /* private mode: it just asks again after a drop */ }
    sock.current?.emit("ready", {}, (cfg: CmState) => cfg && setState((x) => (x ? { ...x, hostReady: cfg.hostReady, guestReady: cfg.guestReady } : cfg)));
  }, [id, want]);

  const act = useCallback((optionId: string) => new Promise<boolean>((resolve) => {
    const t = nextTurn(state);
    if (!t || !sock.current) return resolve(false);
    sock.current.emit("act", {
      player: t.player, executingPlayer: me, actionType: t.action.toLowerCase(),
      chosenOptionId: optionId, isRandomlyChosen: false, offset: 0,
    }, (r: { status: string; validationErrors: string[] }) => {
      if (r?.status === "ok") { setError(null); resolve(true); }
      else { setError(r?.validationErrors?.map((v) => VLD[v] ?? v).join(" ") || "That didn't go through."); resolve(false); }
    });
  }), [state, me]);

  return { state, me, clock, error, seatTaken, conn, ready, act, clearError: () => setError(null) };
}
