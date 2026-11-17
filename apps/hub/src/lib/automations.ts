// Automations: "when this happens → do these steps" (table automations, migration 0038).
//
// A recipe = a trigger (a score goes up, a series finishes, a draft completes, the scene
// changes…), optional conditions (only the GF, only on the Break scene) and up to 10
// steps: the same named actions the buttons and Copilot use (lib/actions.ts), with waits.
//
// They run in the dashboard, never on a server: every open dashboard watches for the
// trigger, and the first to claim it in the database (automation_claim) runs it, so a
// recipe fires once however many tabs are open. A dashboard connected to OBS gets the
// first chance, because scene and replay steps only work there.
//
// Kept under control:
//   - changes an automation makes don't trigger other automations (no chain reactions)
//   - each one waits cooldown_secs (default 10 s) before it can run again
//   - 10 steps, 60 s per wait, 2 minutes of waiting per run, 10 automations in all
//   - sensitive steps (go live, pay out, finish a series) stop and ask Allow / Deny on
//     the dashboard running it; no answer in 2 minutes = skipped
//   - Stop all switches everything off and cancels whatever is running, on every dashboard

import { toolOn } from "./features";
import { useSeriesClock } from "./seriesClock";
import { asSource } from "./undo";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "./auth";
import { logAction, type Mode } from "./assistant";
import { broadcastActions, sceneLabel, showActions, type BroadcastAction, type ReplayControls } from "./actions";
import type { HubConfig } from "./cameras";
import type { Obs } from "./obs";
import { lahoreTime, pollOpen, sideName, usePolls, useSeries, useTeamsOrPlaceholders, winnerOf, type Series } from "./series";
import { useSeriesDraftPair, useSeriesGames, type SeriesGame } from "./seriesGames";
import type { useHubState } from "./state";

type Hub = ReturnType<typeof useHubState>;

export const AUTO = {
  max: 10, maxSteps: 10, maxWait: 60, maxTotalWait: 120, askSecs: 120,
  cooldown: { min: 5, max: 600, def: 10 }, everyMins: { min: 1, max: 120 },
} as const;

export const TRIGGERS = {
  "game.started": "a game starts (Start game)",
  "game.ended": "a game ends (End game)",
  "game.won": "a game is won",
  "game.lineup": "a game's line-up is recorded",
  "game.result": "a game's result is recorded",
  "match.started": "a match's first game is recorded",
  "match.decided": "a match's deciding result is recorded",
  "series.live": "a series goes on air",
  "series.done": "a series is finished",
  "draft.done": "a draft is finished",
  "scene.changed": "the scene changes",
  "poll.opened": "a poll or prediction opens",
  "poll.closed": "voting on a poll closes",
  "poll.settled": "a prediction is paid out",
  every: "every few minutes",
} as const;
export type TriggerKind = keyof typeof TRIGGERS;
const TRIGGER_HELP: Record<TriggerKind, string> = {
  "game.started": "someone presses Start game N on the series timer (or Copilot starts it); {game} = that game's number",
  "game.ended": "a game's timer ends (End game, or its winner is recorded); {game} = that game's number",
  "game.won": "a game's result is recorded in the game log; {winner}/{loser} = that game's teams",
  "game.lineup": "Record game N is saved with the map and civs but no winner yet (the line-up, before the game); {game}, {map}, {teamA}, {teamB}",
  "game.result": "a game's winner is saved in the game log (any series, even one not on the scoreboard); {game}, {winner}, {loser}, {map}, {score} = the series score after it",
  "match.started": "the first record of a match's game 1 (its line-up or its result), so the match is under way; {series}, {seriesCode}, {teamA}, {teamB}",
  "match.decided": "the result that wins the match is recorded (2 wins in a best of 3, 3 in a best of 5), before End series; {winner}, {loser}, {score}",
  "series.live": "a series is put on the scoreboard",
  "series.done": "a series is marked finished; {winner}/{loser} = the series winner/loser",
  "draft.done": "a draft of the series on air completes; option draft: maps | civs | any",
  "scene.changed": "OBS cuts to a scene; option scene (required), e.g. Break",
  "poll.opened": "a new poll or prediction opens; {question}, {poll}",
  "poll.closed": "voting stops (locked or its time ran out); {question}, {poll}",
  "poll.settled": "a prediction gets its answer; {question}, {answer}",
  every: `every N minutes (option minutes ${AUTO.everyMins.min}–${AUTO.everyMins.max}); option scene = only while that scene is on air`,
};

export type Trigger = {
  on: TriggerKind;
  draft?: "maps" | "civs" | "any";
  /** scene.changed: to this scene; every: only while it's on air */
  scene?: string;
  minutes?: number;
  /** only for this series (code, e.g. GF) */
  series?: string;
  stage?: Series["stage"];
};
export type Step = { do: string; args?: Record<string, string | number | boolean> } | { wait: number };
export type RunStatus = "idle" | "running" | "asking" | "done" | "failed" | "cancelled";
export type Automation = {
  id: string; name: string; enabled: boolean; trigger: Trigger; steps: Step[]; cooldown_secs: number;
  created_by: string | null; created_at: string; updated_at: string;
  last_event: string | null; last_run_at: string | null; runs: number;
  run_status: RunStatus; run_step: number | null; run_note: string | null; run_by: string | null;
  run_started_at: string | null; run_ended_at: string | null; cancel_at: string | null;
};

/** {name} placeholders steps can use. Filled when each step runs. */
export const VARS: Record<string, string> = {
  teamA: "Team A on the scoreboard", teamB: "Team B on the scoreboard", score: "the score, e.g. 2-1",
  game: "games played so far", nextGame: "the game about to be played",
  series: "the series on air, e.g. Match 3", seriesCode: "its code, e.g. M3",
  winner: "who won (the game or the series)", loser: "who lost",
  scene: "the scene on air", poll: "the id of the poll on stream", question: "the poll's question", answer: "the prediction's right answer",
  draft: "map draft or civ draft",
};

// What each action can cause, so an automation's own changes don't set off others.
const CAUSES: Record<string, TriggerKind[]> = {
  "game.record": ["game.won", "game.lineup", "game.result", "match.started", "match.decided", "poll.settled", "poll.closed"], "series.scoreboard": ["series.live"], "game.timer": ["series.done", "game.started", "game.ended"],
  "scene.go": ["scene.changed"], "replay.instant": ["scene.changed"], "replay.reel": ["scene.changed"], "replay.stop": ["scene.changed"], "replay.loop": ["scene.changed"], "replay.last": ["scene.changed"], "clips.winner": ["scene.changed"],
  "clips.vote": ["poll.opened"], "mvp.open": ["poll.opened"],
  "poll.open": ["poll.opened"], "poll.lock": ["poll.closed"], "poll.settle": ["poll.settled", "poll.closed"],
};

const isWait = (s: Step): s is { wait: number } => "wait" in s;

// ---------------------------------------------------------------- checking a recipe

/**
 * Checks and tidies a recipe (from Copilot or a template). Throws with a message
 * fit to show (or to hand back to Copilot) when it can't be used.
 */
export function normalize(raw: { trigger?: unknown; steps?: unknown; cooldown?: unknown }, catalog: BroadcastAction[]): { trigger: Trigger; steps: Step[]; cooldown_secs: number } {
  const t = (raw.trigger ?? {}) as Record<string, unknown>;
  const on = String(t.on ?? "") as TriggerKind;
  if (!(on in TRIGGERS)) throw new Error(`Unknown trigger “${t.on}”. One of: ${Object.keys(TRIGGERS).join(", ")}.`);
  const trigger: Trigger = { on };
  if (t.series) trigger.series = String(t.series).trim().toUpperCase().slice(0, 8);
  if (t.stage && ["group", "final", "show"].includes(String(t.stage))) trigger.stage = t.stage as Series["stage"];
  if (on === "draft.done") trigger.draft = t.draft === "maps" || t.draft === "civs" ? t.draft : "any";
  if (on === "scene.changed" || on === "every") {
    const scene = sceneLabel(String(t.scene ?? "").trim()).slice(0, 40);
    if (on === "scene.changed" && !scene) throw new Error("A scene.changed trigger needs a scene, e.g. Break.");
    if (scene) trigger.scene = scene;
  }
  if (on === "every") trigger.minutes = clamp(Number(t.minutes), AUTO.everyMins.min, AUTO.everyMins.max, 5);

  if (!Array.isArray(raw.steps) || !raw.steps.length) throw new Error("Add at least one step.");
  if (raw.steps.length > AUTO.maxSteps) throw new Error(`At most ${AUTO.maxSteps} steps.`);
  let waited = 0;
  const steps: Step[] = raw.steps.map((s: any, i: number) => {
    if (s && typeof s === "object" && "wait" in s) {
      const w = clamp(Number(s.wait), 1, AUTO.maxWait, 3);
      waited += w;
      return { wait: w };
    }
    const id = String(s?.do ?? s?.action ?? "");
    const a = catalog.find((x) => x.id === id);
    if (!a) throw new Error(`Step ${i + 1}: unknown action “${id}”.`);
    const args: Record<string, string | number | boolean> = {};
    for (const p of a.params ?? []) {
      const v = s.args?.[p.name];
      if (v === undefined || v === null || v === "") {
        if (!p.optional) throw new Error(`Step ${i + 1} (${a.label}) needs “${p.name}”.`);
        continue;
      }
      args[p.name] = p.type === "number" && typeof v !== "string" ? Number(v) : p.type === "boolean" ? !!v : typeof v === "string" ? v.slice(0, 200) : v;
    }
    return { do: id, args };
  });
  if (waited > AUTO.maxTotalWait) throw new Error(`The waits add up to ${waited} s; the most is ${AUTO.maxTotalWait} s.`);
  return { trigger, steps, cooldown_secs: clamp(Number(raw.cooldown), AUTO.cooldown.min, AUTO.cooldown.max, AUTO.cooldown.def) };
}

function clamp(n: number, min: number, max: number, def: number) {
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : def;
}

// ---------------------------------------------------------------- plain words

export function describeTrigger(t: Trigger) {
  let s = t.on === "scene.changed" ? `the scene changes to ${t.scene}`
    : t.on === "every" ? `every ${t.minutes} min${t.scene ? ` while ${t.scene} is on air` : ""}`
    : t.on === "draft.done" && t.draft !== "any" ? `a ${t.draft === "maps" ? "map" : "civ"} draft is finished`
    : TRIGGERS[t.on];
  if (t.series) s += ` (only ${t.series})`;
  else if (t.stage) s += ` (only ${t.stage === "group" ? "group matches" : t.stage === "final" ? "the Grand Final" : "the show match"})`;
  return t.on === "every" ? s[0].toUpperCase() + s.slice(1) : `When ${s}`;
}

export function describeStep(s: Step, catalog: BroadcastAction[]) {
  if (isWait(s)) return `wait ${s.wait} s`;
  const a = catalog.find((x) => x.id === s.do);
  const args = Object.entries(s.args ?? {}).map(([k, v]) => (typeof v === "string" ? `“${v}”` : k === "seconds" ? `${v} s` : k === "minutes" ? `${v} min` : `${k} ${v}`));
  return `${a?.label ?? s.do}${args.length ? `: ${args.join(", ")}` : ""}${a?.risk === "sensitive" ? " (asks first)" : ""}`;
}

export const describe = (r: { trigger: Trigger; steps: Step[] }, catalog: BroadcastAction[]) =>
  `${describeTrigger(r.trigger)} → ${r.steps.map((s) => describeStep(s, catalog)).join(" → ")}`;

/** Fills {name} placeholders; missing lists names that had no value. */
function fill(v: unknown, vars: Record<string, string>, missing: string[]) {
  if (typeof v !== "string") return v;
  return v.replace(/\{(\w+)\}/g, (_, k: string) => {
    const x = vars[k];
    if (x === undefined || x === "") { missing.push(k); return ""; }
    return x;
  });
}

// ---------------------------------------------------------------- ready-made recipes

export type Template = { key: string; name: string; why: string; trigger: Trigger; steps: Step[]; cooldown?: number };
export const TEMPLATES: Template[] = [
  {
    key: "draft-to-game", name: "Civ draft done → game setup",
    why: "When the civ draft finishes: cut to Game, put the series on the scoreboard and open a who-wins prediction for 3 minutes.",
    trigger: { on: "draft.done", draft: "civs" },
    steps: [
      { do: "series.scoreboard", args: { code: "{seriesCode}" } },
      { wait: 2 },
      { do: "scene.go", args: { scene: "Game" } },
      { do: "poll.open", args: { kind: "predict", question: "Who wins game {nextGame}?", options: "{teamA} | {teamB}", voteSeconds: 180 } },
    ],
  },
  {
    key: "game-start", name: "Game started → lock votes, cut to Game",
    why: "When you press Start game: voting on the poll on stream locks, the lower third goes away and it cuts to the Game scene.",
    trigger: { on: "game.started" },
    steps: [
      { do: "poll.lock", args: { poll: "{poll}" } },
      { do: "lowerthird.hide" },
      { do: "scene.go", args: { scene: "Game" } },
    ],
    cooldown: 10,
  },
  {
    key: "game-end", name: "Game ended → replay its last clip",
    why: "When you press End game: after 3 seconds, the last clip saved in that game plays on the Replay scene, then it cuts back.",
    trigger: { on: "game.ended" },
    steps: [
      { wait: 3 },
      { do: "replay.last", args: { game: "{game}" } },
    ],
    cooldown: 10,
  },
  {
    key: "lineup-recorded", name: "Line-up recorded → Line-up scene and prediction",
    why: "When you save a game's line-up (map and civs, no winner yet): the Line-up scene goes on air and a who-wins-this-game prediction opens for 3 minutes.",
    trigger: { on: "game.lineup" },
    steps: [
      { do: "scene.go", args: { scene: "Line-up" } },
      { do: "poll.open", args: { kind: "predict", question: "Who wins game {game}?", options: "{teamA} | {teamB}", voteSeconds: 180 } },
    ],
    cooldown: 10,
  },
  {
    key: "lineup-start", name: "Line-up recorded → start the game",
    why: "When you save a game's line-up: Start game N on the series timer (asks first). Starting a game locks its predictions, so use this one or the prediction one above, not both.",
    trigger: { on: "game.lineup" },
    steps: [{ do: "game.timer", args: { do: "start", series: "{seriesCode}", game: "{game}" } }],
    cooldown: 10,
  },
  {
    key: "match-started", name: "Match started → on the scoreboard",
    why: "When the first game of a match is recorded: that match goes on the scoreboard (teams, colours, best-of).",
    trigger: { on: "match.started" },
    steps: [{ do: "series.scoreboard", args: { code: "{seriesCode}" } }],
  },
  {
    key: "result-recorded", name: "Result recorded → replay, then the highlights",
    why: "When a game's winner is saved: after 3 seconds its last clip replays, then that game's clips loop until you cut away.",
    trigger: { on: "game.result" },
    steps: [{ wait: 3 }, { do: "replay.last", args: { game: "{game}" } }, { wait: 20 }, { do: "replay.loop", args: { game: "{game}" } }],
    cooldown: 20,
  },
  {
    key: "match-decided", name: "Match decided → End series and MVP vote",
    why: "When the result that wins the match is saved (2-0, 2-1, or 3 wins in the final): End series (asks first), then the MVP vote opens.",
    trigger: { on: "match.decided" },
    steps: [{ wait: 3 }, { do: "game.timer", args: { do: "finish", series: "{seriesCode}" } }, { wait: 10 }, { do: "mvp.open", args: { series: "{seriesCode}" } }],
  },
  {
    key: "series-mvp", name: "Series finished → MVP vote",
    why: "When a series is finished: spectators get an MVP vote with its six players (on stream; voting earns Indy Coins).",
    trigger: { on: "series.done" },
    steps: [{ wait: 10 }, { do: "mvp.open", args: { series: "{seriesCode}" } }],
  },
  {
    key: "game-won", name: "Game won → celebrate",
    why: "When a game is won: the winner's lower third, then an instant replay. (The prediction is paid out when the game is saved.)",
    trigger: { on: "game.won" },
    steps: [
      { do: "lowerthird.show", args: { title: "{winner} take game {game}!", subtitle: "{teamA} {score} {teamB}", seconds: 8 } },
      { wait: 2 },
      { do: "replay.instant", args: { seconds: 20 } },
    ],
    cooldown: 30,
  },
  {
    key: "series-wrap", name: "Series finished → standings",
    why: "When a series is finished: cut to Standings with the table, then show the Indy Coin results after 20 seconds.",
    trigger: { on: "series.done" },
    steps: [
      { wait: 5 },
      { do: "standings.view", args: { view: "table" } },
      { do: "scene.go", args: { scene: "Standings" } },
      { wait: 20 },
      { do: "standings.view", args: { view: "coins" } },
    ],
  },
  {
    key: "break-on", name: "Break → countdown and coin ranks",
    why: "When you cut to Break: a 10-minute countdown and the venue TVs hold the Indy Coin ranks.",
    trigger: { on: "scene.changed", scene: "Break" },
    steps: [{ do: "countdown.start", args: { minutes: 10 } }, { do: "tv.pin", args: { panel: "coins" } }],
  },
  {
    key: "break-off", name: "Back to Game → TVs rotate again",
    why: "When you cut back to Game: the venue TVs go back to rotating.",
    trigger: { on: "scene.changed", scene: "Game" },
    steps: [{ do: "tv.pin", args: { panel: "none" } }],
  },
  {
    key: "champions", name: "Grand Final finished → champions",
    why: "When the Grand Final is finished: the champions reveal on the Champions scene and a message on the venue TVs.",
    trigger: { on: "series.done", series: "GF" },
    steps: [
      { wait: 3 },
      { do: "champion.reveal" },
      { do: "scene.go", args: { scene: "Champions" } },
      { do: "tv.announce", args: { message: "{winner} are the League of Shaheens VI champions!" } },
    ],
  },
  {
    key: "break-coins", name: "Every 5 min on Break → coin ranks",
    why: "Every 5 minutes while Break is on air: the Standings screen switches to the Indy Coin results.",
    trigger: { on: "every", minutes: 5, scene: "Break" },
    steps: [{ do: "standings.view", args: { view: "coins" } }],
  },
];

// ---------------------------------------------------------------- data

/** Triggers that watch the game log. */
const LOG_TRIGGERS: TriggerKind[] = ["game.lineup", "game.result", "match.started", "match.decided"];

/** The whole game log, live, only while a recipe needs it (null otherwise). */
function useGameLogWhen(on: boolean) {
  const rows = useSeriesGames(on ? undefined : "00000000-0000-0000-0000-000000000000");
  return on ? rows : null;
}

/** Live list of automations (staff only). */
export function useAutomations() {
  const [rows, setRows] = useState<Automation[] | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => supabase.from("automations").select("*").order("created_at").then(({ data }) => { if (alive && data) setRows(data as Automation[]); });
    load();
    const ch = supabase.channel("automations-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "*", schema: "public", table: "automations" }, load)
      .subscribe((s) => s === "SUBSCRIBED" && load());
    return () => { alive = false; supabase.removeChannel(ch); };
  }, []);
  return rows;
}

const setRow = (id: string, patch: Partial<Automation>) => supabase.from("automations").update(patch).eq("id", id).then(({ error }) => { if (error) console.warn("[automations]", error.message); });

export async function saveAutomation(a: { id?: string; name: string; enabled: boolean; trigger: Trigger; steps: Step[]; cooldown_secs: number }) {
  const row = { name: a.name.trim().slice(0, 60) || "Automation", enabled: a.enabled, trigger: a.trigger, steps: a.steps, cooldown_secs: a.cooldown_secs, updated_at: new Date().toISOString() };
  const q = a.id ? supabase.from("automations").update(row).eq("id", a.id) : supabase.from("automations").insert(row);
  const { data, error } = await q.select("id").single();
  if (error) throw new Error(error.message);
  return data.id as string;
}

export async function switchAutomation(id: string, enabled: boolean) {
  const { error } = await supabase.from("automations").update({ enabled, updated_at: new Date().toISOString(), ...(enabled ? {} : { cancel_at: new Date().toISOString() }) }).eq("id", id);
  if (error) throw new Error(error.message);
}

/** People only (the panel's Delete button). Copilot has no delete. */
export async function deleteAutomation(id: string) {
  const { error } = await supabase.from("automations").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

// ---------------------------------------------------------------- the engine

type Event = { kind: TriggerKind; key: string; vars: Record<string, string>; seriesCode?: string; stage?: Series["stage"]; draft?: "maps" | "civs"; scene?: string };
export type Asking = { automation: string; step: string; action: BroadcastAction; args: Record<string, unknown>; resolve: (ok: boolean) => void; until: number };

/**
 * Watches for triggers and runs automations from this dashboard. Mounted once, in
 * Control, so it works on every tab. Returns what the panel, the strip and Copilot need.
 */
export function useAutomationEngine(ctx: { obs: Obs; hub: Hub; config: HubConfig; hl: ReplayControls; mode: Mode; enabled: boolean }) {
  const { obs, hub, config, hl, mode } = ctx;
  const rows = useAutomations();
  const series = useSeries();
  const teams = useTeamsOrPlaceholders();
  const polls = usePolls();
  const connected = obs.status === "connected";
  const [asking, setAsking] = useState<Asking | null>(null);
  const [localRuns, setLocalRuns] = useState<string[]>([]);

  // Every action steps can use (OBS ones too, so recipes can be checked while OBS is off).
  const catalog = useMemo(() => [
    ...broadcastActions({ obs, hub, config, replay: hl }),
    ...showActions({ hub, series: series ?? [], teams, polls: polls ?? [] }),
  ].filter((a) => toolOn(hub.state, a.id)), [obs, hub, config, hl, series, teams, polls]);

  // The runner outlives renders: it reads the latest of everything from here.
  const live = useRef({ rows: rows ?? [], catalog, hub, series: series ?? [], teams, polls: polls ?? [], obs, connected });
  live.current = { rows: rows ?? [], catalog, hub, series: series ?? [], teams, polls: polls ?? [], obs, connected };
  const cancelled = useRef(new Set<string>());
  const localRunsRef = useRef<string[]>([]);
  localRunsRef.current = localRuns;

  // The drafts of the series on air, only watched when a recipe needs them.
  const wantsDraft = !!rows?.some((r) => r.enabled && r.trigger.on === "draft.done");
  const onAir = series?.find((x) => x.status === "live") ?? null;
  const drafts = useSeriesDraftPair(wantsDraft ? onAir?.id ?? null : null);
  const wantsClock = !!rows?.some((r) => r.enabled && (r.trigger.on === "game.started" || r.trigger.on === "game.ended"));
  const clock = useSeriesClock(wantsClock ? onAir?.id ?? null : null);
  const wantsLog = !!rows?.some((r) => r.enabled && LOG_TRIGGERS.includes(r.trigger.on));
  const gameLog = useGameLogWhen(wantsLog);

  /** What {placeholders} mean right now. */
  const liveVars = useCallback((): Record<string, string> => {
    const { hub: h, series: all, polls: ps, obs: o } = live.current;
    const sb = h.state.scoreboard;
    const s = all.find((x) => x.status === "live");
    const p = ps.find((x) => x.id === h.state.show.poll);
    return {
      teamA: sb.teamA, teamB: sb.teamB, score: `${sb.scoreA}-${sb.scoreB}`,
      game: String(sb.scoreA + sb.scoreB), nextGame: String(sb.scoreA + sb.scoreB + 1),
      series: s?.label ?? "", seriesCode: s?.code ?? "", scene: sceneLabel(o.info.program),
      poll: p?.id ?? "", question: p?.question ?? "",
    };
  }, []);

  // ---- running one automation
  const run = useCallback(async (a: Automation, ev: Event, started: string) => {
    cancelled.current.delete(a.id); // a Stop from an earlier run doesn't carry over
    setLocalRuns((r) => [...r, a.id]);
    const stop = () => {
      if (cancelled.current.has(a.id)) return true;
      const row = live.current.rows.find((x) => x.id === a.id);
      return !!row?.cancel_at && Date.parse(row.cancel_at) > Date.parse(started);
    };
    const sleep = async (ms: number) => { const end = Date.now() + ms; while (Date.now() < end) { if (stop()) return; await new Promise((r) => setTimeout(r, Math.min(250, end - Date.now()))); } };
    const notes: string[] = [];
    let failed = false;
    try {
      for (let i = 0; i < a.steps.length; i++) {
        if (stop()) break;
        const step = a.steps[i];
        const label = describeStep(step, live.current.catalog);
        setRow(a.id, { run_status: "running", run_step: i, run_note: label });
        if (isWait(step)) { await sleep(Math.min(step.wait, AUTO.maxWait) * 1000); continue; }

        const action = live.current.catalog.find((x) => x.id === step.do);
        if (!action) { notes.push(`${step.do}: not available`); failed = true; continue; }
        const missing: string[] = [];
        const vars = { ...liveVars(), ...ev.vars };
        const args = Object.fromEntries(Object.entries(step.args ?? {}).map(([k, v]) => [k, fill(v, vars, missing)]));
        if (missing.length) { notes.push(`${action.label}: skipped (no ${[...new Set(missing)].map((m) => `{${m}}`).join(", ")} right now)`); continue; }
        const logArgs = { ...args, automation: a.name };

        if (action.risk === "sensitive") {
          setRow(a.id, { run_status: "asking", run_note: `Waiting for an OK: ${label}` });
          const ok = await new Promise<boolean>((resolve) => {
            const t = setTimeout(() => resolve(false), AUTO.askSecs * 1000);
            const watch = setInterval(() => { if (stop()) { clearInterval(watch); clearTimeout(t); resolve(false); } }, 500);
            setAsking({ automation: a.name, step: label, action, args, until: Date.now() + AUTO.askSecs * 1000, resolve: (v) => { clearInterval(watch); clearTimeout(t); resolve(v); } });
          });
          setAsking(null);
          if (stop()) break;
          if (!ok) { notes.push(`${action.label}: not allowed`); logAction({ mode, action: action.id, args: logArgs, risk: action.risk, outcome: "denied" }); continue; }
          setRow(a.id, { run_status: "running", run_note: label });
        }
        try {
          await asSource("automation", () => action.run(args));
          logAction({ mode, action: action.id, args: logArgs, risk: action.risk, outcome: "done" });
        } catch (e) {
          const err = (e as Error).message ?? String(e);
          failed = true;
          notes.push(`${action.label}: ${err}`);
          logAction({ mode, action: action.id, args: logArgs, risk: action.risk, outcome: "failed", reply: err });
        }
        await sleep(500); // let the state settle before the next step reads it
      }
    } finally {
      const was = stop();
      cancelled.current.delete(a.id);
      setLocalRuns((r) => r.filter((x) => x !== a.id));
      setRow(a.id, {
        run_status: was ? "cancelled" : failed ? "failed" : "done", run_step: null,
        run_note: was ? "Cancelled" : notes.join(" · ") || null, run_ended_at: new Date().toISOString(),
      });
    }
  }, [liveVars, mode]);

  /** Claims and runs. */
  const fire = useCallback(async (a: Automation, ev: Event) => {
    const { data, error } = await supabase.rpc("automation_claim", { p_id: a.id, p_event: ev.key });
    if (error) { console.warn("[automations]", error.message); return false; }
    if (!data) return false;
    run(a, ev, data as string);
    return true;
  }, [run]);

  // ---- triggers
  const mounted = useRef(Date.now());
  const emit = useCallback(async (ev: Event) => {
    if (!ctx.enabled || Date.now() - mounted.current < 4000) return; // first loads aren't events
    // Dashboards without OBS wait a moment: one with OBS gets the first chance (scene and
    // replay steps only work there), and news of an automation running elsewhere arrives
    // before deciding whether this change was its doing.
    if (!live.current.connected) await new Promise((r) => setTimeout(r, 1500));
    const all = live.current.rows;
    // an automation's own changes don't set off others (while it runs and 5 s after)
    const busy = all.some((r) => {
      const recent = r.run_status === "running" || r.run_status === "asking" || (r.run_ended_at && Date.now() - Date.parse(r.run_ended_at) < 5000);
      return recent && r.steps.some((s) => !isWait(s) && CAUSES[s.do]?.includes(ev.kind));
    }) || localRunsRef.current.some((id) => all.find((r) => r.id === id)?.steps.some((s) => !isWait(s) && CAUSES[s.do]?.includes(ev.kind)));
    if (busy) return;
    const live_ = live.current.series.find((x) => x.status === "live");
    for (const a of all) {
      const t = a.trigger;
      if (!a.enabled || t.on !== ev.kind) continue;
      const code = ev.seriesCode ?? live_?.code;
      const stage = ev.stage ?? live_?.stage;
      if (t.series && t.series !== code) continue;
      if (t.stage && t.stage !== stage) continue;
      if (t.on === "scene.changed" && t.scene?.toLowerCase() !== ev.scene?.toLowerCase()) continue;
      if (t.on === "draft.done" && t.draft !== "any" && t.draft !== ev.draft) continue;
      fire(a, ev);
    }
  }, [ctx.enabled, fire]);
  // a game won: the scoreboard went up by one on one side, same match
  const sb = hub.state.scoreboard;
  const prevScore = useRef<{ title: string; a: number; b: number; ta: string; tb: string } | null>(null);
  useEffect(() => {
    const p = prevScore.current;
    prevScore.current = { title: sb.title, a: sb.scoreA, b: sb.scoreB, ta: sb.teamA, tb: sb.teamB };
    if (!p || p.title !== sb.title || p.ta !== sb.teamA || p.tb !== sb.teamB) return;
    const aWon = sb.scoreA === p.a + 1 && sb.scoreB === p.b, bWon = sb.scoreB === p.b + 1 && sb.scoreA === p.a;
    if (!aWon && !bWon) return;
    emit({ kind: "game.won", key: `game:${sb.title}:${sb.scoreA}-${sb.scoreB}`, vars: { winner: aWon ? sb.teamA : sb.teamB, loser: aWon ? sb.teamB : sb.teamA } });
  }, [sb.title, sb.scoreA, sb.scoreB, sb.teamA, sb.teamB, emit]);

  // a game starts / ends on the series timer (seen once first, so old games don't fire)
  const prevClock = useRef<Map<string, { started: string; ended: string | null }> | null>(null);
  useEffect(() => {
    if (!clock || !onAir) { prevClock.current = null; return; }
    const games = clock.filter((r) => r.series_id === onAir.id && r.game > 0);
    const p = prevClock.current;
    prevClock.current = new Map(games.map((r) => [`${r.series_id}:${r.game}`, { started: r.started_at, ended: r.ended_at }]));
    if (!p) return;
    const base = { seriesCode: onAir.code, stage: onAir.stage };
    for (const r of games) {
      const was = p.get(`${r.series_id}:${r.game}`);
      const vars = { game: String(r.game), nextGame: String(r.game + 1), series: onAir.label, seriesCode: onAir.code };
      if (!r.ended_at && (!was || was.started !== r.started_at || was.ended)) emit({ kind: "game.started", key: `gstart:${r.series_id}:${r.game}:${r.started_at}`, vars, ...base });
      if (r.ended_at && was && !was.ended) emit({ kind: "game.ended", key: `gend:${r.series_id}:${r.game}:${r.ended_at}`, vars, ...base });
    }
  }, [clock, onAir, emit]);

  // the game log: a line-up saved, a result saved, a match's first record, the deciding result
  // (seen once first, so games already in the log don't fire)
  const prevLog = useRef<Map<string, SeriesGame> | null>(null);
  useEffect(() => {
    if (!gameLog) { prevLog.current = null; return; }
    if (!series) return;
    const p = prevLog.current;
    prevLog.current = new Map(gameLog.map((g) => [`${g.series_id}:${g.game}`, g]));
    if (!p) return;
    const wins = (list: Iterable<SeriesGame>, sid: string) => {
      const t = { a: 0, b: 0 };
      for (const g of list) if (g.series_id === sid && g.winner) t[g.winner]++;
      return t;
    };
    for (const g of gameLog) {
      const was = p.get(`${g.series_id}:${g.game}`);
      const s = series.find((x) => x.id === g.series_id);
      if (!s) continue;
      const base = { seriesCode: s.code, stage: s.stage };
      const teamA = sideName(s, "a", series, teams), teamB = sideName(s, "b", series, teams);
      const after = wins(gameLog, s.id), before = wins(p.values(), s.id);
      const vars = {
        series: s.label, seriesCode: s.code, teamA, teamB, game: String(g.game), nextGame: String(g.game + 1), map: g.map ?? "",
        score: `${after.a}-${after.b}`,
      };
      const firstOfMatch = !was && ![...p.values()].some((x) => x.series_id === s.id);
      if (firstOfMatch) emit({ kind: "match.started", key: `mstart:${s.id}:${g.updated_at}`, vars, ...base });
      if (!was && !g.winner) emit({ kind: "game.lineup", key: `lineup:${s.id}:${g.game}:${g.updated_at}`, vars, ...base });
      if (g.winner && (!was || was.winner !== g.winner)) {
        const winner = g.winner === "a" ? teamA : teamB, loser = g.winner === "a" ? teamB : teamA;
        emit({ kind: "game.result", key: `result:${s.id}:${g.game}:${g.winner}:${g.updated_at}`, vars: { ...vars, winner, loser }, ...base });
        const need = Math.ceil((s.best_of || 3) / 2);
        const side = after.a >= need ? "a" : after.b >= need ? "b" : null;
        if (side && before.a < need && before.b < need) {
          emit({ kind: "match.decided", key: `mdecided:${s.id}:${after.a}-${after.b}`, vars: { ...vars, winner: side === "a" ? teamA : teamB, loser: side === "a" ? teamB : teamA }, ...base });
        }
      }
    }
  }, [gameLog, series, teams, emit]);

  // a series goes live / finishes
  const prevSeries = useRef<Map<string, Series["status"]> | null>(null);
  useEffect(() => {
    if (!series) return;
    const p = prevSeries.current;
    prevSeries.current = new Map(series.map((s) => [s.id, s.status]));
    if (!p) return;
    for (const s of series) {
      const was = p.get(s.id);
      if (was === undefined || was === s.status) continue;
      const base = { seriesCode: s.code, stage: s.stage };
      const names = { series: s.label, seriesCode: s.code, teamA: sideName(s, "a", series, teams), teamB: sideName(s, "b", series, teams) };
      if (s.status === "live") emit({ kind: "series.live", key: `live:${s.id}`, vars: names, ...base });
      if (s.status === "done") {
        const w = winnerOf(s);
        const winner = w === null ? "" : teams[w]?.name ?? "";
        const loser = w === null ? "" : w === s.team_a ? names.teamB : names.teamA;
        emit({ kind: "series.done", key: `done:${s.id}:${s.score_a}-${s.score_b}`, vars: { ...names, score: `${s.score_a}-${s.score_b}`, winner, loser }, ...base });
      }
    }
  }, [series, teams, emit]);

  // polls: opened, voting closed (locked or time up), paid out
  const prevPolls = useRef<Map<string, { open: boolean; answer: number | null }> | null>(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!polls) return;
    const p = prevPolls.current;
    prevPolls.current = new Map(polls.map((x) => [x.id, { open: pollOpen(x), answer: x.answer }]));
    if (!p) return;
    for (const x of polls) {
      const was = p.get(x.id), open = pollOpen(x);
      const vars = { poll: x.id, question: x.question };
      if (!was) { if (open) emit({ kind: "poll.opened", key: `pollopen:${x.id}`, vars }); continue; }
      if (was.open && !open) emit({ kind: "poll.closed", key: `pollclose:${x.id}`, vars });
      if (was.answer === null && x.answer !== null) emit({ kind: "poll.settled", key: `pollsettle:${x.id}`, vars: { ...vars, answer: x.options[x.answer] ?? "" } });
    }
  }, [polls, now, emit]);

  // the scene on air (only a dashboard connected to OBS sees it)
  const program = sceneLabel(obs.info.program);
  const prevScene = useRef<string | null>(null);
  useEffect(() => {
    const p = prevScene.current;
    prevScene.current = program || null;
    if (!connected || !program || !p || p === program) return;
    emit({ kind: "scene.changed", key: `scene:${program}`, vars: { scene: program }, scene: program });
  }, [program, connected, emit]);

  // a draft of the series on air completes (seen running first, so an old finished one doesn't fire)
  const prevDraft = useRef<Record<string, boolean>>({});
  useEffect(() => {
    if (!onAir) return;
    for (const [kind, d, row] of [["maps", drafts.maps, drafts.rows.maps], ["civs", drafts.civs, drafts.rows.civs]] as const) {
      if (!d || !row) continue;
      const was = prevDraft.current[row.id];
      prevDraft.current[row.id] = d.done;
      if (was !== false || !d.done) continue;
      emit({
        kind: "draft.done", key: `draft:${row.draft_id}`, draft: kind,
        vars: { draft: kind === "maps" ? "map draft" : "civ draft", seriesCode: onAir.code, series: onAir.label },
        seriesCode: onAir.code, stage: onAir.stage,
      });
    }
  }, [drafts.maps, drafts.civs, drafts.rows.maps, drafts.rows.civs, onAir, emit]);

  // every N minutes (and the clock for polls that close by themselves)
  const buckets = useRef(new Map<string, number>());
  useEffect(() => {
    const t = setInterval(() => {
      const n = Date.now();
      setNow(n);
      for (const a of live.current.rows) {
        if (!a.enabled || a.trigger.on !== "every") continue;
        const b = Math.floor(n / ((a.trigger.minutes ?? 5) * 60000));
        const seen = buckets.current.get(a.id);
        buckets.current.set(a.id, b);
        if (seen === undefined || seen === b) continue;
        if (a.trigger.scene && sceneLabel(live.current.obs.info.program).toLowerCase() !== a.trigger.scene.toLowerCase()) continue;
        if (a.trigger.scene && !live.current.connected) continue;
        emit({ kind: "every", key: `every:${a.id}:${b}`, vars: {} });
      }
    }, 1000);
    return () => clearInterval(t);
  }, [emit]);

  // ---- controls
  const stopAll = useCallback(async () => {
    for (const id of localRunsRef.current) cancelled.current.add(id);
    asking?.resolve(false);
    const { data, error } = await supabase.rpc("automations_stop_all");
    if (error) throw new Error(error.message);
    return data as number;
  }, [asking]);

  const cancel = useCallback(async (id: string) => {
    if (localRunsRef.current.includes(id)) cancelled.current.add(id);
    await setRow(id, { cancel_at: new Date().toISOString() });
  }, []);

  /** Runs one now with what's on the scoreboard as the example (works while it's switched off). */
  const test = useCallback(async (id: string) => {
    const a = live.current.rows.find((x) => x.id === id);
    if (!a) throw new Error("No such automation.");
    const v = liveVars();
    const ev: Event = { kind: a.trigger.on, key: `test:${Date.now()}`, vars: { winner: v.teamA, loser: v.teamB, answer: v.teamA, draft: "civ draft" } };
    if (!(await fire(a, ev))) throw new Error("It’s already running. Wait for it to finish or cancel it.");
  }, [fire, liveVars]);

  return { rows, catalog, asking, localRuns, stopAll, cancel, test, connected };
}

export type AutomationEngine = ReturnType<typeof useAutomationEngine>;

// ---------------------------------------------------------------- Copilot's tools

const RECIPE_HELP = (catalog: BroadcastAction[]) =>
  `Recipe as JSON: {"trigger": {"on": <trigger>, ...options}, "steps": [ {"do": <action id>, "args": {...}} or {"wait": seconds} ], "cooldown": seconds}. `
  + `Triggers: ${(Object.keys(TRIGGERS) as TriggerKind[]).map((k) => `${k} (${TRIGGER_HELP[k]})`).join("; ")}. `
  + `Any trigger can add "series": "GF" (only that series) or "stage": "group" | "final" | "show". `
  + `Step actions (same arguments as the tools): ${catalog.map((a) => `${a.id}${a.params?.length ? `(${a.params.map((p) => p.name + (p.optional ? "?" : "")).join(", ")})` : ""}${a.risk === "sensitive" ? " [asks first]" : ""}`).join(", ")}. `
  + `Text arguments can use {placeholders}, filled when the step runs: ${Object.entries(VARS).map(([k, v]) => `{${k}} ${v}`).join("; ")}. A step whose placeholder has no value is skipped. `
  + `Limits: ${AUTO.maxSteps} steps, waits 1–${AUTO.maxWait} s and ${AUTO.maxTotalWait} s in total, cooldown ${AUTO.cooldown.min}–${AUTO.cooldown.max} s (default ${AUTO.cooldown.def}).`;

export function automationActions(engine: AutomationEngine): BroadcastAction[] {
  const rows = engine.rows ?? [];
  const catalog = engine.catalog;
  const find = (x: unknown) => {
    const q = String(x ?? "").trim().toLowerCase();
    const a = rows.find((r) => r.id === q) ?? rows.find((r) => r.name.toLowerCase() === q) ?? rows.find((r) => r.name.toLowerCase().includes(q));
    if (!a) throw new Error(`No automation “${x}”. Use automation.list to see them.`);
    return a;
  };
  const parse = (recipe: unknown) => {
    let raw: unknown;
    try { raw = typeof recipe === "string" ? JSON.parse(recipe) : recipe; } catch { throw new Error("The recipe isn’t valid JSON."); }
    return normalize((raw ?? {}) as Record<string, unknown>, catalog);
  };
  const previewOf = (a: Record<string, unknown>) => {
    try { const r = parse(a.recipe); return `${a.name ? `“${a.name}”: ` : ""}${describe(r, catalog)}. Can run again after ${r.cooldown_secs} s.${a.enabled === false ? " Saved switched off." : " Switched on."}`; }
    catch (e) { return `This recipe has a problem: ${(e as Error).message}`; }
  };
  return [
    {
      id: "automation.list", label: "List the automations", risk: "safe",
      description: "Every automation with what it does, whether it's on, and its last run.",
      run: async () => rows.length ? rows.map((r) => `- ${r.name} [${r.enabled ? "on" : "off"}] (id ${r.id}): ${describe(r, catalog)}. Last run: ${r.last_run_at ? `${lahoreTime(r.last_run_at)}, ${r.run_status}${r.run_note ? ` (${r.run_note})` : ""}` : "never"}.`).join("\n") : "No automations yet.",
    },
    {
      id: "automation.create", label: "Create an automation", risk: "sensitive",
      description: `"When this happens → do these steps", run by the dashboard while it's open. ${RECIPE_HELP(catalog)}`,
      params: [
        { name: "name", type: "string", description: "Short name, e.g. “Game won → celebrate”" },
        { name: "recipe", type: "string", description: "The recipe as a JSON string (see above)" },
        { name: "enabled", type: "boolean", description: "Switch it on now (default true)", optional: true },
      ],
      preview: previewOf,
      run: async (a) => {
        if (rows.length >= AUTO.max) throw new Error(`There are already ${AUTO.max} automations. A person can delete one in Live → Automations.`);
        const r = parse(a?.recipe);
        const id = await saveAutomation({ name: String(a?.name ?? "Automation"), enabled: a?.enabled !== false, ...r });
        return `Created “${a?.name}” (id ${id}), ${a?.enabled !== false ? "switched on" : "switched off"}: ${describe(r, catalog)}.`;
      },
    },
    {
      id: "automation.update", label: "Change an automation", risk: "sensitive",
      description: `Replace an automation's recipe and/or name. ${"Same recipe format as automation.create."}`,
      params: [
        { name: "automation", type: "string", description: "Its id or name" },
        { name: "recipe", type: "string", description: "The new recipe as a JSON string", optional: true },
        { name: "name", type: "string", description: "New name", optional: true },
      ],
      preview: (a) => (a.recipe ? previewOf(a) : `Rename to “${a.name}”`),
      run: async (a) => {
        const cur = find(a?.automation);
        const r = a?.recipe ? parse(a.recipe) : { trigger: cur.trigger, steps: cur.steps, cooldown_secs: cur.cooldown_secs };
        await saveAutomation({ id: cur.id, name: String(a?.name || cur.name), enabled: cur.enabled, ...r });
        return `Updated “${a?.name || cur.name}”: ${describe(r, catalog)}.`;
      },
    },
    {
      id: "automation.on", label: "Switch an automation on", risk: "sensitive", description: "Switch an automation on.",
      params: [{ name: "automation", type: "string", description: "Its id or name" }],
      preview: (a) => { try { const r = find(a.automation); return `${r.name}: ${describe(r, catalog)}`; } catch (e) { return (e as Error).message; } },
      run: async (a) => { const r = find(a?.automation); await switchAutomation(r.id, true); return `“${r.name}” is on.`; },
    },
    {
      id: "automation.off", label: "Switch an automation off", risk: "safe", description: "Switch one automation off (and cancel it if it's running).",
      params: [{ name: "automation", type: "string", description: "Its id or name" }],
      run: async (a) => { const r = find(a?.automation); await switchAutomation(r.id, false); return `“${r.name}” is off.`; },
    },
    {
      id: "automation.stop", label: "Stop all automations", risk: "safe", description: "Emergency stop: switch every automation off and cancel anything running. Use it whenever someone says stop.",
      run: async () => { const n = await engine.stopAll(); return `Stopped: ${n} automation${n === 1 ? "" : "s"} switched off, anything running was cancelled.`; },
    },
    {
      id: "automation.test", label: "Test an automation", risk: "safe",
      description: "Run an automation once now, using the scoreboard's Team A as the winner. Its steps really happen (sensitive ones still ask).",
      params: [{ name: "automation", type: "string", description: "Its id or name" }],
      run: async (a) => { const r = find(a?.automation); await engine.test(r.id); return `Running “${r.name}” once as a test.`; },
    },
  ];
}

