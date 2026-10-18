import { useEffect, useRef, useState } from "react";

export type Scoreboard = {
  visible: boolean;
  title: string;
  teamA: string;
  teamB: string;
  scoreA: number;
  scoreB: number;
  colorA: string;
  colorB: string;
  bestOf: number;
};

export type LowerThird = { visible: boolean; title: string; subtitle: string };

export type Casters = { visible: boolean; names: string[] };

export type Countdown = { title: string; subtitle: string; endsAt: number | null };

/** Text on the REPLAY badge while a highlight plays. */
export type Replay = { label: string; sub: string };

/** Venue TV screens (/tv): an announcement shown in the ticker. */
export type Tv = { message: string };

export type HubState = {
  scoreboard: Scoreboard;
  lowerThird: LowerThird;
  casters: Casters;
  countdown: Countdown;
  replay: Replay;
  tv: Tv;
};

export const DEFAULT_STATE: HubState = {
  scoreboard: {
    visible: true,
    title: "Group Stage",
    teamA: "Team A",
    teamB: "Team B",
    scoreA: 0,
    scoreB: 0,
    colorA: "#3b82f6",
    colorB: "#ef4444",
    bestOf: 3,
  },
  lowerThird: { visible: false, title: "Welcome to League of Shaheens 6", subtitle: "Lahore · Age of Empires Pakistan" },
  casters: { visible: true, names: ["Caster One", "Caster Two"] },
  countdown: { title: "Age of Empires II · 4v4 LAN", subtitle: "Grab a drink, the first match is about to begin", endsAt: null },
  replay: { label: "", sub: "" },
  tv: { message: "" },
};

type Patch = { [K in keyof HubState]?: Partial<HubState[K]> };

function withDefaults(s: Partial<HubState>): HubState {
  return {
    scoreboard: { ...DEFAULT_STATE.scoreboard, ...s.scoreboard },
    lowerThird: { ...DEFAULT_STATE.lowerThird, ...s.lowerThird },
    casters: { ...DEFAULT_STATE.casters, ...s.casters },
    countdown: { ...DEFAULT_STATE.countdown, ...s.countdown },
    replay: { ...DEFAULT_STATE.replay, ...s.replay },
    tv: { ...DEFAULT_STATE.tv, ...s.tv },
  };
}

/**
 * Live hub state, shared by the dashboard, overlays and TVs. Reconnects on its own.
 * Pass the admin's access token to be allowed to change it; without one it's read-only.
 */
export function useHubState(token?: string) {
  const [state, setState] = useState<HubState>(DEFAULT_STATE);
  const [connected, setConnected] = useState(false);
  const [canEdit, setCanEdit] = useState(false);
  const [checking, setChecking] = useState(false);
  const tokenRef = useRef(token);
  tokenRef.current = token;
  const ws = useRef<WebSocket | null>(null);

  useEffect(() => {
    let closed = false;
    let retry: ReturnType<typeof setTimeout>;
    const open = () => {
      const proto = location.protocol === "https:" ? "wss" : "ws";
      const sock = new WebSocket(`${proto}://${location.host}/los6-state`);
      ws.current = sock;
      sock.onopen = () => {
        setConnected(true);
        if (tokenRef.current) {
          setChecking(true);
          sock.send(JSON.stringify({ type: "auth", token: tokenRef.current }));
        }
      };
      sock.onmessage = (e) => {
        const msg = JSON.parse(e.data);
        if (msg.type === "state") setState(withDefaults(msg.state));
        if (msg.type === "auth") {
          setCanEdit(msg.role === "admin");
          setChecking(false);
        }
        if (msg.type === "error") console.warn("[hub]", msg.message);
      };
      sock.onclose = () => {
        setConnected(false);
        setCanEdit(false);
        if (!closed) retry = setTimeout(open, 1000);
      };
    };
    open();
    return () => {
      closed = true;
      clearTimeout(retry);
      ws.current?.close();
    };
  }, []);

  // Re-authenticate when the token changes (sign-in, refresh) on an open socket.
  useEffect(() => {
    const sock = ws.current;
    if (token && sock?.readyState === WebSocket.OPEN) sock.send(JSON.stringify({ type: "auth", token }));
  }, [token]);

  const patch = (p: Patch) => {
    ws.current?.send(JSON.stringify({ type: "patch", patch: p }));
  };

  return { state, patch, connected, canEdit, checking };
}
