import { useEffect, useState } from "react";
import { ALL_ON, type Features } from "./features";
import { supabase } from "./auth";
import { readFailed } from "./net";
import { clampTiming, DEFAULT_TIMING, type Timing, type TimingKey } from "./limits";
import { DEFAULT_COINS_CYCLE, DEFAULT_CYCLE, DEFAULT_FANTASY_CYCLE, DEFAULT_SCOUT_CYCLE, DEFAULT_TEAMS_CYCLE, isStandingsView, sceneOfView, type StandingsCycle, type StandingsView } from "./standingsViews";
import type { TvPreset, TvScreenConfig, TvTakeover } from "./tvScreens";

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

/** until: when it hides by itself (ms timestamp; null = until hidden). */
export type LowerThird = { visible: boolean; title: string; subtitle: string; until: number | null };

export type Casters = { visible: boolean; names: string[] };

export type Countdown = { title: string; subtitle: string; endsAt: number | null };

/** Text on the REPLAY badge while a highlight plays. */
/** The clip on the Replay scene; pip = the live game is in the top-right corner (the overlay tags it LIVE). */
/** pip: the LIVE frame (once the live scene is in the corner); corner: the corner is in use, so the
 *  badge sits on the left from the start; out: the badge leaves (before the live scene grows back). */
/** by: who made the play (a tagged clip); sub: the match; meta: "Game 1 · Slow motion". cam: what the corner shows. */
/** reel: a showcase's title ("Showcase · Lahore Samurai") on the badge instead of REPLAY; of: "3 of 7". */
export type Replay = { label: string; sub: string; by?: string; meta?: string; pip?: boolean; corner?: boolean; cam?: "game" | "casters"; out?: boolean; reel?: string; of?: string };

/** The venue TV's panels, in rotation order (see pages/overlays/Tv.tsx). */
export const TV_PANELS = ["live", "draft", "today", "standings", "stats", "coins", "poll", "food", "next", "photos", "join"] as const;
export type TvPanel = (typeof TV_PANELS)[number];
export const TV_PANEL_LABEL: Record<TvPanel, string> = {
  live: "Score & up next", draft: "Draft (while one runs)", today: "Today’s matches", standings: "Standings", stats: "Civ & map stats", coins: "Indy Coin ranks",
  poll: "Poll on stream", food: "Next meal", next: "Countdown", photos: "Crowd photos", join: "Join QR code",
};
/**
 * Venue TV screens (/tv): message scrolls in the ticker; pin holds one panel on
 * screen instead of rotating; off takes panels out of the rotation.
 */
export type Tv = {
  message: string; pin: TvPanel | null; off: TvPanel[];
  /** each TV's own setup (lib/tvScreens.ts); empty = the two default TVs */
  screens: TvScreenConfig[];
  /** saved slide lists; null = the defaults (Match on, Break, Lunch, Day end) */
  presets: TvPreset[] | null;
  /** one slide on some or all TVs for a while */
  takeover: TvTakeover;
};

/**
 * Extra broadcast moments. Each *Key is a timestamp: changing it replays that
 * animation on the overlay. poll: which poll the poll overlay shows (null = hidden).
 */
export type Show = {
  introKey: number;
  /** bracket: the road to the Grand Final (chances, what each team needs); coins: the Indy Coin leaderboard and the last prediction result;
   *  stats: civ & map stats from the game log; h2h: head to head of the set on air (or next). */
  standingsView: StandingsView;
  /** Team profile view: which team (null = side A of the set on air, or of the next set). */
  standingsTeam: number | null;
  /** The Standings scene plays these views in turn while on (lib/standingsViews.ts). */
  standingsCycle: StandingsCycle;
  /** The Teams scene: head to head, a team profile or player leaders, and its own rotation. */
  teamsView: "h2h" | "team" | "players";
  teamsCycle: StandingsCycle;
  /** The Fantasy scene's view, and its rotation (lib/standingsViews.ts). */
  fantasyView: StandingsView;
  fantasyCycle: StandingsCycle;
  /** The Coins (Indy Coins) and Scouting (Crowd Scouting Report) scenes' views and rotations. */
  coinsView: StandingsView;
  coinsCycle: StandingsCycle;
  scoutView: StandingsView;
  scoutCycle: StandingsCycle;
  /** Who sits at a player webcam, set by hand for one series (lib/seats.ts); otherwise from the line-up. */
  seats?: { series: string | null; names: Partial<Record<string, string>> };
  /** A message from the crew to one cabin's screen (/cabin?team=A): "Ready up", "Pause approved"… (pages/Cabin.tsx). */
  cabinMsg?: Partial<Record<"A" | "B", Cue>>;
  /** The set the cabin screens follow (its code; null = the set on air, else the next one) (lib/cabin.ts). */
  cabinSet?: string | null;
  /** the toss fight the Toss Fight scene shows (its id), whichever set is on air; null = the newest toss fight */
  tossShow?: string | null;
  /** The set (its id) whose teams sit in swapped cabins: Team A in Cabin B (lib/cabinSwap.ts). */
  cabinSwap?: string | null;
  /** Each cabin's Action screen: Auto (follows the set), or held on Welcome or Off. */
  cabinAction?: Partial<Record<"A" | "B", import("./cabin").ActionMode>>;
  /** Seconds a map pick can take before the picking team's Action screen flashes (default 120). */
  cabinPickFlash?: number;
  /** The big camera in the game scenes: rotates between these cameras every `secs` (lib/centerCam.ts). */
  centerCam?: { on: boolean; secs: number; cams: string[] };
  trophyKey: number;
  champion: number | null;
  poll: string | null;
  /** When the poll leaves the stream by itself (ms timestamp; null = until hidden). */
  pollUntil: number | null;
  /** The small Pakistan-time clock on every scene: which corner, or off. */
  clock: ClockCorner;
  /** The overlays' look: v1 the painted Lahore backgrounds, v2 the AI video loops (pages/overlays/Look.tsx). */
  look: "v1" | "v2";
  /** The casters muted themselves (phone remote / dashboard): scene audio presets keep them muted until unmuted. */
  castersMuted: boolean;
  /** The simulator's "Predictions off": automations don't open polls or predictions while a simulation runs, so
   *  "Play 5 sets" goes straight through (components/SimulatorBar.tsx; ending the simulation turns it back on). */
  simNoPolls?: boolean;
  /** Highlights and replays play with their own sound (off by default: the casters talk over them). */
  replaySound: boolean;
  /** What the Prizes scene shows (prize ceremony, lib/prizeCeremony.ts): the awards, the draft board or the wheel. */
  prizeStage: "awards" | "draft" | "wheel";
  /** The player card on stream (lower-third layer): who, until when (ms), and at = when it was sent (replays the entrance). */
  playerCard: { name: string; until: number | null; at: number } | null;
  /** The scene on air in OBS, kept by the dashboard that runs OBS (for /casters, which has no OBS). */
  onAir: string;
};

export type ClockCorner = "off" | "tl" | "tr" | "bl" | "br";
export const CLOCK_CORNERS: { id: ClockCorner; label: string }[] = [
  { id: "off", label: "Off" }, { id: "tl", label: "Top left" }, { id: "tr", label: "Top right" }, { id: "bl", label: "Bottom left" }, { id: "br", label: "Bottom right" },
];

export type HubState = {
  scoreboard: Scoreboard;
  lowerThird: LowerThird;
  casters: Casters;
  countdown: Countdown;
  replay: Replay;
  tv: Tv;
  show: Show;
  /** The crew's timing settings (lib/limits.ts keeps them in range). */
  timing: Timing;
  /** A one-line cue from the producer to the casters' tablet page (/casters). at = when it was sent. */
  cue: Cue;
  /** Which optional features this event uses (lib/features.ts). */
  features: Features;
};

export type Cue = { text: string; at: number | null };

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
  lowerThird: { visible: false, title: "Welcome to League of Shaheens VI", subtitle: "Lahore · Age of Empires II · 3v3 LAN", until: null },
  casters: { visible: true, names: ["Caster One", "Caster Two"] },
  countdown: { title: "Age of Empires II · 3v3 LAN", subtitle: "Grab a drink, the first match is about to begin", endsAt: null },
  replay: { label: "", sub: "" },
  tv: { message: "", pin: null, off: [], screens: [], presets: null, takeover: null },
  show: { introKey: 0, standingsView: "table", standingsTeam: null, standingsCycle: DEFAULT_CYCLE, teamsView: "h2h", teamsCycle: DEFAULT_TEAMS_CYCLE, fantasyView: "fl_board", fantasyCycle: DEFAULT_FANTASY_CYCLE, coinsView: "coins", coinsCycle: DEFAULT_COINS_CYCLE, scoutView: "crowd", scoutCycle: DEFAULT_SCOUT_CYCLE, trophyKey: 0, champion: null, poll: null, pollUntil: null, clock: "bl", look: "v1", castersMuted: false, prizeStage: "awards", replaySound: false, playerCard: null, onAir: "" },
  timing: DEFAULT_TIMING,
  cue: { text: "", at: null },
  features: ALL_ON,
};

type Patch = { [K in keyof HubState]?: Partial<HubState[K]> };

/** show, read back safely: an unknown Standings view becomes the table, the rotation gets every field. */
function showDefaults(s: Partial<Show> | undefined): Show {
  const show = { ...DEFAULT_STATE.show, ...s };
  return {
    ...show,
    // a teams view left over from when they were on the Standings scene: the table there
    standingsView: isStandingsView(show.standingsView) && sceneOfView(show.standingsView) === "standings" ? show.standingsView : "table",
    standingsCycle: { ...DEFAULT_CYCLE, ...(show.standingsCycle ?? {}), views: (show.standingsCycle?.views ?? DEFAULT_CYCLE.views).filter((v) => isStandingsView(v) && sceneOfView(v) === "standings") },
    teamsView: (["h2h", "team", "players"] as const).includes(show.teamsView) ? show.teamsView : "h2h",
    teamsCycle: { ...DEFAULT_TEAMS_CYCLE, ...(show.teamsCycle ?? {}), views: (show.teamsCycle?.views ?? DEFAULT_TEAMS_CYCLE.views).filter((v) => isStandingsView(v) && sceneOfView(v) === "teams") },
    fantasyView: isStandingsView(show.fantasyView) && sceneOfView(show.fantasyView) === "fantasy" ? show.fantasyView : "fl_board",
    fantasyCycle: { ...DEFAULT_FANTASY_CYCLE, ...(show.fantasyCycle ?? {}), views: (show.fantasyCycle?.views ?? DEFAULT_FANTASY_CYCLE.views).filter((v) => isStandingsView(v) && sceneOfView(v) === "fantasy") },
    coinsView: isStandingsView(show.coinsView) && sceneOfView(show.coinsView) === "coins" ? show.coinsView : "coins",
    coinsCycle: { ...DEFAULT_COINS_CYCLE, ...(show.coinsCycle ?? {}), views: (show.coinsCycle?.views ?? DEFAULT_COINS_CYCLE.views).filter((v) => isStandingsView(v) && sceneOfView(v) === "coins") },
    scoutView: isStandingsView(show.scoutView) && sceneOfView(show.scoutView) === "scout" ? show.scoutView : "crowd",
    scoutCycle: { ...DEFAULT_SCOUT_CYCLE, ...(show.scoutCycle ?? {}), views: (show.scoutCycle?.views ?? DEFAULT_SCOUT_CYCLE.views).filter((v) => isStandingsView(v) && sceneOfView(v) === "scout") },
  };
}

function withDefaults(s: Partial<HubState>): HubState {
  return {
    scoreboard: { ...DEFAULT_STATE.scoreboard, ...s.scoreboard },
    lowerThird: { ...DEFAULT_STATE.lowerThird, ...s.lowerThird },
    casters: { ...DEFAULT_STATE.casters, ...s.casters },
    countdown: { ...DEFAULT_STATE.countdown, ...s.countdown },
    replay: { ...DEFAULT_STATE.replay, ...s.replay },
    tv: { ...DEFAULT_STATE.tv, ...s.tv },
    show: showDefaults(s.show),
    cue: { ...DEFAULT_STATE.cue, ...s.cue },
    features: { ...ALL_ON, ...s.features },
    // whatever is stored, read it back in range
    timing: Object.fromEntries((Object.keys(DEFAULT_TIMING) as TimingKey[]).map((k) => [k, clampTiming(k, { ...DEFAULT_TIMING, ...s.timing }[k])])) as Timing,
  };
}

/** Same shallow merge the database does in hub_patch: per top-level key. */
function merge(state: HubState, patch: Patch): HubState {
  const next: any = { ...state };
  for (const [k, v] of Object.entries(patch)) next[k] = { ...(next[k] ?? {}), ...v };
  return next;
}

/**
 * Live hub state, shared by every admin's dashboard, the overlays, TVs and the
 * spectator app: one row in Supabase (hub_state), pushed to everyone over Realtime.
 * There is exactly one broadcast, wherever the pages are opened from.
 * Pass the admin's access token to be allowed to change it; without one it's read-only.
 */
export function useHubState(token?: string) {
  const [state, setState] = useState<HubState>(DEFAULT_STATE);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = () =>
      supabase.from("hub_state").select("state").eq("id", 1).maybeSingle().then(({ data, error }) => {
        if (readFailed(error, load)) return; // a blip: tries again in a moment (an overlay never stays on the defaults)
        if (alive && data) setState(withDefaults(data.state ?? {}));
      });
    load();
    const channel = supabase
      .channel("hub_state-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "hub_state", filter: "id=eq.1" }, (msg) => {
        setState(withDefaults((msg.new as { state: Partial<HubState> }).state ?? {}));
      })
      .subscribe((status) => {
        if (!alive) return;
        setConnected(status === "SUBSCRIBED");
        if (status === "SUBSCRIBED") load(); // catch anything missed while reconnecting
      });
    return () => {
      alive = false;
      supabase.removeChannel(channel);
    };
  }, []);

  const patch = (p: Patch) => {
    setState((s) => merge(s, p)); // feels instant; the database echo confirms it
    supabase.rpc("hub_patch", { patch: p }).then(({ data, error }) => {
      if (error) console.warn("[hub]", error.message);
      else if (data) setState(withDefaults(data as Partial<HubState>));
    });
  };

  return { state, patch, connected, canEdit: !!token && connected, checking: false };
}
