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
//
// A run survives a reload (migration 0060): its progress (the step it's on, the end of its wait,
// the event with its {placeholders}) is in its row, and the tab running it keeps a heartbeat. A
// reloaded tab takes its own run back at once and carries on from the step it was on; a run whose
// tab was closed is taken over by another open dashboard once its heartbeat has been quiet for
// 15 s (one with OBS first). The step that was under way when the tab went is done again (a
// sensitive one asks again). With no dashboard open, nothing runs.

import { toolOn } from "./features";
import { gameActions } from "./gameActions";
import { useSeriesClock } from "./seriesClock";
import { asSource } from "./undo";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "./auth";
import { logAction, type Mode } from "./assistant";
import { broadcastActions, sceneLabel, showActions, type BroadcastAction, type ReplayControls } from "./actions";
import type { HubConfig } from "./cameras";
import type { Obs } from "./obs";
import { serverNow } from "./serverTime";
import { lahoreTime, pollOpen, sideName, usePolls, useSeries, useTeamsOrPlaceholders, winnerOf, type Series } from "./series";
import { useSeriesDraftPair, useSeriesGames, type SeriesGame } from "./seriesGames";
import type { useHubState } from "./state";

type Hub = ReturnType<typeof useHubState>;

export const AUTO = {
  max: 20, maxSteps: 24, maxTriggers: 5, maxWait: 60, maxTotalWait: 120, askSecs: 120,
  cooldown: { min: 5, max: 600, def: 10 }, everyMins: { min: 1, max: 120 },
} as const;

export const TRIGGERS = {
  "game.started": "a game starts (its line-up is saved)",
  "game.ended": "a game is over (End game, or its result is saved)",
  "game.won": "a game's result is saved",
  "match.started": "a match's first game starts",
  "match.decided": "a match is won (its deciding result is saved)",
  "series.live": "a series goes on the scoreboard",
  "series.done": "a series is finished (End series)",
  "draft.done": "a draft is finished",
  "scene.changed": "the scene changes",
  "poll.opened": "a poll or prediction opens",
  "poll.closed": "voting on a poll closes",
  "poll.settled": "a prediction is paid out",
  every: "every few minutes",
} as const;
export type TriggerKind = keyof typeof TRIGGERS;
export const TRIGGER_HELP: Record<TriggerKind, string> = {
  "game.started": "game N's timer starts: its line-up (map, civs, players) is saved with \"Save line-up and start\" (Start game N opens that form), or Restart; any series; {game}, {teamA}, {teamB}, {map}, {seriesCode}",
  "game.ended": "a game is over: End game, or its result is saved while it was still running (fires once per game either way); {game}",
  "game.won": "a game's winner is saved in the game log (any series); {game}, {winner}, {loser}, {map}, {score} = the series score after it",
  "match.started": "a match's game 1 starts (or, if nobody started it, game 1's result is saved); {series}, {seriesCode}, {teamA}, {teamB}",
  "match.decided": "the result that wins the match is saved (2 wins in a Bo3, 3 in a Bo5), before End series; {winner}, {loser}, {score}",
  "series.live": "a series is put on the scoreboard (on air)",
  "series.done": "End series is pressed (the series is finished, the standings move); {winner}/{loser} = the series winner/loser",
  "draft.done": "a draft of the series on air completes; option draft: maps | civs | any",
  "scene.changed": "OBS cuts to a scene; option scene (required), e.g. Break",
  "poll.opened": "a new poll or prediction opens; {question}, {poll}",
  "poll.closed": "voting stops (locked, its time ran out, or a game started); {question}, {poll}",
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
  /** more triggers: any one of them starts it (the first trigger is this one) */
  also?: Trigger[];
};
/** A check: {placeholder} op value. */
export type Cond = { v: string; op: CondOp; value?: string };
export type CondOp = "is" | "not" | "has" | "gt" | "lt" | "set" | "empty";
export const COND_OPS: Record<CondOp, string> = { is: "is", not: "is not", has: "contains", gt: "is more than", lt: "is less than", set: "has a value", empty: "is empty" };
export type ActionStep = { do: string; args?: Record<string, string | number | boolean> };
/** Checks and jumps only go forward, so a run always ends and can carry on from its step number. */
export type CheckStep = { if: Cond[]; any?: boolean; skip: number };
export type SkipStep = { skip: number };
export type Step = ActionStep | { wait: number } | CheckStep | SkipStep;
export type RunStatus = "idle" | "running" | "asking" | "done" | "failed" | "cancelled";
export type Automation = {
  id: string; name: string; enabled: boolean; trigger: Trigger; steps: Step[]; cooldown_secs: number;
  created_by: string | null; created_at: string; updated_at: string;
  last_event: string | null; last_run_at: string | null; runs: number;
  run_status: RunStatus; run_step: number | null; run_note: string | null; run_by: string | null;
  run_started_at: string | null; run_ended_at: string | null; cancel_at: string | null;
  /** migration 0060: the tab running it, its heartbeat, the event that started it, the end of its wait */
  run_tab?: string | null; run_heartbeat?: string | null; run_event?: Event | null; run_wait_until?: string | null;
  /** migration 0061: the whiteboard drawing (components/AutomationBoard.tsx); the engine ignores it */
  board?: unknown;
  /** migration 0069: which ready-made one this is (null: your own) */
  ready_key?: string | null;
};

// This browser tab's id. sessionStorage survives a reload, so after one PREV_TAB is the id the
// tab had before, and its run is taken back at once. A fresh id each load means a duplicated tab
// (which copies sessionStorage) can't take the same run twice.
const TAB_KEY = "los6.automationTab";
const PREV_TAB = (() => { try { return sessionStorage.getItem(TAB_KEY); } catch { return null; } })();
const TAB = Math.random().toString(36).slice(2) + Date.now().toString(36);
try { sessionStorage.setItem(TAB_KEY, TAB); } catch { /* private mode: a reload then waits 15 s */ }
/** Heartbeat every 4 s; a run quiet for 15 s can be taken over (the database decides). */
const BEAT_MS = 4000, QUIET_MS = 16000;
const isoAt = (ms: number) => new Date(ms).toISOString();

/** {name} placeholders steps can use. Filled when each step runs. */
export const VARS: Record<string, string> = {
  teamA: "Team A on the scoreboard", teamB: "Team B on the scoreboard", score: "the score, e.g. 2-1",
  game: "the game the trigger is about (otherwise games played so far)", nextGame: "the game after it", map: "that game's map",
  series: "the series on air, e.g. Match 3", seriesCode: "its code, e.g. M3",
  winner: "who won (the game or the series)", loser: "who lost",
  scene: "the scene on air", poll: "the id of the poll on stream", question: "the poll's question", answer: "the prediction's right answer",
  draft: "map draft or civ draft",
};
/** What checks can look at: the placeholders, plus the stage and which trigger started it. */
export const COND_VARS: Record<string, string> = { ...VARS, stage: "the stage: group, final or show", via: "which trigger started it (0 = the first)" };

export const triggersOf = (t: Trigger): Trigger[] => [t, ...(t.also ?? [])];
export const isAction = (s: Step): s is ActionStep => "do" in s;
export const isCheck = (s: Step): s is CheckStep => "if" in s;
export const isSkip = (s: Step): s is SkipStep => "skip" in s && !("if" in s);

/** Whether a check passes, with the run's placeholders. */
export function checkPasses(c: CheckStep, vars: Record<string, string>) {
  const one = (x: Cond) => {
    const v = String(vars[x.v] ?? "").trim().toLowerCase();
    const w = String(x.value ?? "").trim().toLowerCase();
    switch (x.op) {
      case "is": return v === w;
      case "not": return v !== w;
      case "has": return !!w && v.includes(w);
      case "gt": return v !== "" && Number(v) > Number(w);
      case "lt": return v !== "" && Number(v) < Number(w);
      case "set": return v !== "";
      case "empty": return v === "";
    }
  };
  if (!c.if.length) return true;
  return c.any ? c.if.some(one) : c.if.every(one);
}

// What each action can cause, so an automation's own changes don't set off others.
const CAUSES: Record<string, TriggerKind[]> = {
  "game.record": ["game.won", "game.started", "game.ended", "match.started", "match.decided", "poll.settled", "poll.closed"], "series.scoreboard": ["series.live"],
  "game.timer": ["series.done", "game.started", "game.ended", "match.started", "poll.closed"],
  "scene.go": ["scene.changed"], "replay.instant": ["scene.changed"], "replay.reel": ["scene.changed"], "replay.stop": ["scene.changed"], "replay.loop": ["scene.changed"], "replay.last": ["scene.changed"], "clips.winner": ["scene.changed"],
  "clips.vote": ["poll.opened"], "mvp.open": ["poll.opened"],
  "poll.open": ["poll.opened"], "poll.lock": ["poll.closed"], "poll.settle": ["poll.settled", "poll.closed"],
};

export const isWait = (s: Step): s is { wait: number } => "wait" in s;

// ---------------------------------------------------------------- checking a recipe

/**
 * Checks and tidies a recipe (from Copilot or a template). Throws with a message
 * fit to show (or to hand back to Copilot) when it can't be used.
 */
export function normalize(raw: { trigger?: unknown; steps?: unknown; cooldown?: unknown }, catalog: BroadcastAction[]): { trigger: Trigger; steps: Step[]; cooldown_secs: number } {
  const normTrigger = (t: Record<string, unknown>): Trigger => {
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
    return trigger;
  };
  const t = (raw.trigger ?? {}) as Record<string, unknown>;
  const trigger = normTrigger(t);
  if (Array.isArray(t.also) && t.also.length) {
    if (t.also.length + 1 > AUTO.maxTriggers) throw new Error(`At most ${AUTO.maxTriggers} triggers.`);
    trigger.also = t.also.map((x) => normTrigger((x ?? {}) as Record<string, unknown>));
  }

  if (!Array.isArray(raw.steps) || !raw.steps.length) throw new Error("Add at least one step.");
  if (raw.steps.length > AUTO.maxSteps) throw new Error(`At most ${AUTO.maxSteps} steps.`);
  let waited = 0;
  const n = raw.steps.length;
  const steps: Step[] = raw.steps.map((s: any, i: number) => {
    if (s && typeof s === "object" && ("if" in s || "skip" in s)) {
      const skip = Math.round(Number(s.skip));
      if (!Number.isFinite(skip) || skip < 0 || i + skip > n - 1) throw new Error(`Step ${i + 1}: it skips past the end.`);
      if (!("if" in s)) return { skip };
      if (!Array.isArray(s.if)) throw new Error(`Step ${i + 1}: a check needs a list of conditions.`);
      const conds: Cond[] = s.if.slice(0, 6).map((c: any) => {
        const v = String(c?.v ?? "").replace(/[{}]/g, "");
        if (!(v in COND_VARS)) throw new Error(`Step ${i + 1}: a check can't look at “${c?.v}”. One of: ${Object.keys(COND_VARS).join(", ")}.`);
        const op = String(c?.op ?? "is") as CondOp;
        if (!(op in COND_OPS)) throw new Error(`Step ${i + 1}: unknown comparison “${c?.op}”.`);
        return op === "set" || op === "empty" ? { v, op } : { v, op, value: String(c?.value ?? "").slice(0, 60) };
      });
      return { if: conds, ...(s.any ? { any: true } : {}), skip };
    }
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
  if (!steps.some(isAction)) throw new Error("Add at least one action.");
  return { trigger, steps, cooldown_secs: clamp(Number(raw.cooldown), AUTO.cooldown.min, AUTO.cooldown.max, AUTO.cooldown.def) };
}

function clamp(n: number, min: number, max: number, def: number) {
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : def;
}

// ---------------------------------------------------------------- plain words

export function describeTrigger(t: Trigger): string {
  if (t.also?.length) return [{ ...t, also: undefined }, ...t.also].map((x, i) => (i ? describeTrigger(x).replace(/^When /, "").replace(/^Every/, "every") : describeTrigger(x))).join(", or ");
  let s = t.on === "scene.changed" ? `the scene changes to ${t.scene}`
    : t.on === "every" ? `every ${t.minutes} min${t.scene ? ` while ${t.scene} is on air` : ""}`
    : t.on === "draft.done" && t.draft !== "any" ? `a ${t.draft === "maps" ? "map" : "civ"} draft is finished`
    : TRIGGERS[t.on];
  if (t.series) s += ` (only ${t.series})`;
  else if (t.stage) s += ` (only ${t.stage === "group" ? "group matches" : t.stage === "playoff" ? "the playoffs" : t.stage === "final" ? "the Grand Final" : "the show match"})`;
  return t.on === "every" ? s[0].toUpperCase() + s.slice(1) : `When ${s}`;
}

export function describeStep(s: Step, catalog: BroadcastAction[]) {
  if (isWait(s)) return `wait ${s.wait} s`;
  if (isCheck(s)) return `check: ${describeConds(s)}${s.skip ? ` (if not, skip the next ${s.skip} step${s.skip === 1 ? "" : "s"})` : ""}`;
  if (isSkip(s)) return s.skip ? `skip the next ${s.skip} step${s.skip === 1 ? "" : "s"}` : "carry on";
  const a = catalog.find((x) => x.id === s.do);
  const args = Object.entries(s.args ?? {}).map(([k, v]) => (typeof v === "string" ? `“${v}”` : k === "seconds" ? `${v} s` : k === "minutes" ? `${v} min` : `${k} ${v}`));
  return `${a?.label ?? s.do}${args.length ? `: ${args.join(", ")}` : ""}${a?.risk === "sensitive" ? " (asks first)" : ""}`;
}

export function describeConds(c: { if: Cond[]; any?: boolean }) {
  if (!c.if.length) return "always";
  return c.if.map((x) => x.v === "via" ? `it was trigger ${Number(x.value) + 1}` : `{${x.v}} ${COND_OPS[x.op]}${x.op === "set" || x.op === "empty" ? "" : ` “${x.value ?? ""}”`}`).join(c.any ? " or " : " and ");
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

// ---------------------------------------------------------------- ready-made automations
// What the app does by itself on the day, as automations everyone can see, switch on or off and test
// (Live → Automations → Ready-made; migration 0069). Defined here, each with a key: every dashboard
// adds any that are missing and keeps them as defined (ensureReadyMade). on: switched on when first
// added. To change one, copy it into your own (Copy to edit) and switch the ready-made one off.

export type Template = { key: string; name: string; why: string; trigger: Trigger; steps: Step[]; cooldown?: number; on?: boolean; group: "core" | "tvs" | "stream" };
export const READY: Template[] = [
  // ---- the core of a set
  {
    key: "game-predict", group: "core", on: true, name: "Game starts → who-wins prediction (60 s)",
    why: "Saving a game's line-up (that starts it) opens “Who wins game N?” on every phone and on stream: 60 s to vote, 60 s on screen. Tied to that game, so its result pays out exactly this one; never a second one for the same game.",
    trigger: { on: "game.started" },
    steps: [{ do: "poll.open", args: { game: "{game}", kind: "predict", series: "{seriesCode}", options: "{teamA} | {teamB}", question: "Who wins game {game}?", showSeconds: 60, voteSeconds: 60 } }],
    cooldown: 10,
  },
  {
    key: "payout-result", group: "core", on: true, name: "Payout → show the result on stream (30 s)",
    why: "Saving a game's winner pays out its prediction; then the result (the right answer, the pot, the biggest winners) comes back on stream for 30 s.",
    trigger: { on: "poll.settled" },
    steps: [{ do: "poll.show", args: { poll: "{poll}", seconds: 30 } }],
    cooldown: 5,
  },
  // ---- the venue TVs follow the show
  {
    key: "victory-tvs", group: "tvs", on: true, name: "Set won → victory takeover on the TVs",
    why: "The moment the winning result of a set is saved: every venue TV plays the 30-second victory showcase of the winner (its banner, VICTORY, the players), then carries on. A TV with Celebrate wins off skips it.",
    trigger: { on: "match.decided" },
    steps: [{ do: "tv.control", args: { do: "takeover", slide: "victory:{seriesCode}", seconds: 30, screen: "all" } }],
    cooldown: 20,
  },
  {
    key: "tv-changed", group: "tvs", on: true, name: "Set finished → What just changed on every TV",
    why: "When you press End series: every venue TV shows What just changed (the result and every team's chance moving) for 90 seconds, then carries on.",
    trigger: { on: "series.done" },
    steps: [{ wait: 5 }, { do: "tv.control", args: { do: "takeover", slide: "standings:changed", seconds: 90, screen: "all" } }],
  },
  {
    key: "tv-break-list", group: "tvs", on: true, name: "Break → TVs on the Break list",
    why: "When the stream cuts to Break: every venue TV switches to the saved Break list (What changed, the table, coins, the grid, photos).",
    trigger: { on: "scene.changed", scene: "Break" },
    steps: [{ do: "tv.control", args: { do: "preset", preset: "Break", screen: "all" } }],
  },
  {
    key: "tv-match-list", group: "tvs", on: true, name: "Back to Game → TVs on the Match on list",
    why: "When the stream cuts back to Game: every venue TV switches to the saved Match on list (score, draft, poll, today, the Road).",
    trigger: { on: "scene.changed", scene: "Game" },
    steps: [{ do: "tv.control", args: { do: "preset", preset: "Match on", screen: "all" } }],
  },
  {
    key: "tv-game-score", group: "tvs", name: "Game starts → TV 2 holds the score",
    why: "When a game starts: the second venue TV (the players' area) holds the score and up next until the game ends.",
    trigger: { on: "game.started" },
    steps: [{ do: "tv.control", args: { do: "hold", slide: "live", screen: "2" } }],
  },
  {
    key: "tv-game-rotate", group: "tvs", name: "Game over → TV 2 rotates again",
    why: "When a game ends: the second venue TV goes back to rotating its list.",
    trigger: { on: "game.ended" },
    steps: [{ do: "tv.control", args: { do: "mode", mode: "rotate", screen: "2" } }],
  },
  // ---- the stream
  {
    key: "break-rotate", group: "stream", on: true, name: "Break → Standings views rotate",
    why: "When the stream cuts to Break: the Standings scene plays the table, the Road, the results grid and the records in turn, 20 s each, so a cut to Standings during the break needs no clicks.",
    trigger: { on: "scene.changed", scene: "Break" },
    steps: [{ do: "standings.view", args: { rotate: "on", views: "table,bracket,grid,records", secs: 20 } }],
  },
  {
    key: "draft-to-game", group: "stream", name: "Civ draft done → scoreboard and game 1 prediction",
    why: "When the civ draft finishes: the series goes on the scoreboard and a who-wins-game-1 prediction opens for 3 minutes, before the game. Tied to game 1: its result pays out exactly this one.",
    trigger: { on: "draft.done", draft: "civs" },
    steps: [
      { do: "series.scoreboard", args: { code: "{seriesCode}" } },
      { wait: 2 },
      { do: "poll.open", args: { kind: "predict", question: "Who wins game {nextGame}?", options: "{teamA} | {teamB}", voteSeconds: 180, series: "{seriesCode}", game: "{nextGame}" } },
    ],
  },
  {
    key: "game-start", group: "stream", name: "Game started → Line-up, then Game",
    why: "When a game's line-up is saved (that starts it): the lower third goes, the Line-up scene shows the matchup for 20 seconds, then it cuts to Game.",
    trigger: { on: "game.started" },
    steps: [{ do: "lowerthird.hide" }, { do: "scene.go", args: { scene: "Line-up" } }, { wait: 20 }, { do: "scene.go", args: { scene: "Game" } }],
    cooldown: 10,
  },
  {
    key: "game-end", group: "stream", name: "Game over → replay, then its highlights",
    why: "When a game is over (End game, or its result saved): after 3 seconds its last clip replays, then that game's clips loop until you cut away.",
    trigger: { on: "game.ended" },
    steps: [{ wait: 3 }, { do: "replay.last", args: { game: "{game}" } }, { wait: 20 }, { do: "replay.loop", args: { game: "{game}" } }],
    cooldown: 20,
  },
  {
    key: "game-won", group: "stream", name: "Game won → winner's lower third",
    why: "When a game's result is saved: a lower third with the winner and the series score. (Its prediction is paid out in the same save.)",
    trigger: { on: "game.won" },
    steps: [{ do: "lowerthird.show", args: { title: "{winner} take game {game}!", subtitle: "{teamA} {score} {teamB}", seconds: 8 } }],
    cooldown: 10,
  },
  {
    key: "match-started", group: "stream", name: "Match started → on the scoreboard",
    why: "When a match's game 1 starts: that match goes on the scoreboard (teams, colours, best-of), if it isn't already.",
    trigger: { on: "match.started" },
    steps: [{ do: "series.scoreboard", args: { code: "{seriesCode}" } }],
  },
  {
    key: "match-decided", group: "stream", name: "Match won → End series and MVP vote",
    why: "When the result that wins the match is saved (2-0, 2-1, or 3 wins in the final): End series (asks first), then the MVP vote opens. Use it instead of “Series finished → MVP vote”.",
    trigger: { on: "match.decided" },
    steps: [{ wait: 3 }, { do: "game.timer", args: { do: "finish", series: "{seriesCode}" } }, { wait: 10 }, { do: "mvp.open", args: { series: "{seriesCode}" } }],
  },
  {
    key: "series-mvp", group: "stream", name: "Series finished → MVP vote",
    why: "When you press End series: spectators get an MVP vote with its six players (on stream; voting earns Indy Coins).",
    trigger: { on: "series.done" },
    steps: [{ wait: 10 }, { do: "mvp.open", args: { series: "{seriesCode}" } }],
  },
  {
    key: "series-wrap", group: "stream", name: "Series finished → What just changed on Standings",
    why: "When a series is finished: the Standings scene shows What just changed and the stream cuts to it.",
    trigger: { on: "series.done" },
    steps: [{ wait: 5 }, { do: "standings.view", args: { view: "changed" } }, { do: "scene.go", args: { scene: "Standings" } }],
  },
  {
    key: "champions", group: "stream", name: "Grand Final finished → champions",
    why: "When the Grand Final is finished: the champions reveal on the Champions scene and a message on the venue TVs.",
    trigger: { on: "series.done", series: "GF" },
    steps: [{ wait: 3 }, { do: "champion.reveal" }, { do: "scene.go", args: { scene: "Champions" } }, { do: "tv.announce", args: { message: "{winner} are the League of Shaheens VI champions!" } }],
  },
];
/** (older name) */
export const TEMPLATES = READY;
export const READY_GROUPS: { id: Template["group"]; label: string; hint: string }[] = [
  { id: "core", label: "The core of a set", hint: "Predictions and their results" },
  { id: "tvs", label: "The venue TVs", hint: "What the TVs do by themselves" },
  { id: "stream", label: "The stream", hint: "Scenes, standings and lower thirds that can run by themselves" },
];
export const readyOf = (a: { ready_key?: string | null }) => (a.ready_key ? READY.find((r) => r.key === a.ready_key) ?? null : null);
export const isCustom = (a: { ready_key?: string | null }) => !a.ready_key;

/**
 * Adds the ready-made automations that are missing (switched on or off as defined) and keeps the
 * others as defined (name, trigger, steps, cooldown; never the switch). Once per page load.
 */
let readyChecked = false;
export async function ensureReadyMade(rows: Automation[]) {
  if (readyChecked) return;
  readyChecked = true;
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  for (const t of READY) {
    const row = rows.find((r) => r.ready_key === t.key);
    const def = { name: t.name, trigger: t.trigger, steps: t.steps, cooldown_secs: t.cooldown ?? AUTO.cooldown.def };
    if (!row) {
      await supabase.from("automations").insert({ ...def, enabled: !!t.on, ready_key: t.key }); // a twin dashboard adding it too: the unique key keeps one
    } else if (row.name !== def.name || !same(row.trigger, def.trigger) || !same(row.steps, def.steps) || row.cooldown_secs !== def.cooldown_secs) {
      await supabase.from("automations").update({ ...def, updated_at: new Date().toISOString() }).eq("id", row.id);
    }
  }
}

// ---------------------------------------------------------------- data

const NONE = "00000000-0000-0000-0000-000000000000";
/** Triggers that watch the series timer, and the game log (the timer ones read it too, for {map}). */
const CLOCK_TRIGGERS: TriggerKind[] = ["game.started", "game.ended", "match.started"];
const LOG_TRIGGERS: TriggerKind[] = [...CLOCK_TRIGGERS, "game.won", "match.decided"];

/** Every series' timer rows, live, only while a recipe needs them (null otherwise, or while loading). */
function useClockWhen(on: boolean) {
  const rows = useSeriesClock(on ? undefined : NONE);
  return on ? rows : null;
}
/** The whole game log, live, only while a recipe needs it (null otherwise, or while loading). */
function useGameLogWhen(on: boolean) {
  const rows = useSeriesGames(on ? undefined : NONE);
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
/** A run's progress, written only while this tab still runs it (another tab may have taken it over). */
const setRun = (id: string, patch: Partial<Automation>) => supabase.from("automations").update(patch).eq("id", id).eq("run_tab", TAB).then(({ error }) => { if (error) console.warn("[automations]", error.message); });

export async function saveAutomation(a: { id?: string; name: string; enabled: boolean; trigger: Trigger; steps: Step[]; cooldown_secs: number; board?: unknown }) {
  const row = {
    name: a.name.trim().slice(0, 60) || "Automation", enabled: a.enabled, trigger: a.trigger, steps: a.steps, cooldown_secs: a.cooldown_secs, updated_at: new Date().toISOString(),
    ...(a.board !== undefined ? { board: a.board } : {}),
  };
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

type Event = {
  kind: TriggerKind; key: string; vars: Record<string, string>; seriesCode?: string; stage?: Series["stage"]; draft?: "maps" | "civs"; scene?: string;
  /** only this automation (its own "every" timer), through its trigger number `via` */
  only?: string; via?: number;
};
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
  // the ready-made automations: added if missing, kept as defined (once per page load, staff only)
  useEffect(() => { if (rows && ctx.enabled) void ensureReadyMade(rows).catch(() => {}); }, [!!rows, ctx.enabled]);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [localRuns, setLocalRuns] = useState<string[]>([]);

  // The drafts of the series on air, only watched when a recipe needs them.
  const wants = (on: (k: TriggerKind) => boolean) => !!rows?.some((r) => r.enabled && triggersOf(r.trigger).some((t) => on(t.on)));
  const wantsDraft = wants((k) => k === "draft.done");
  const onAir = series?.find((x) => x.status === "live") ?? null;
  const drafts = useSeriesDraftPair(wantsDraft ? onAir?.id ?? null : null);
  const wantsGameSteps = !!rows?.some((r) => r.enabled && r.steps.some((st) => isAction(st) && st.do.startsWith("game.")));
  const wantsClock = wantsGameSteps || wants((k) => CLOCK_TRIGGERS.includes(k));
  const clock = useClockWhen(wantsClock);
  const wantsLog = wantsGameSteps || wants((k) => LOG_TRIGGERS.includes(k));
  const gameLog = useGameLogWhen(wantsLog);
  // Every action steps can use (OBS ones too, so recipes can be checked while OBS is off).
  const catalog = useMemo(() => [
    ...broadcastActions({ obs, hub, config, replay: hl }),
    ...showActions({ hub, series: series ?? [], teams, polls: polls ?? [] }),
    // the game log and the series timer (game.record, game.timer: e.g. End series when a match is won)
    ...gameActions({ hub, series: series ?? [], teams, games: gameLog ?? [], polls: polls ?? [], clock: clock ?? [] }),
  ].filter((a) => toolOn(hub.state, a.id)), [obs, hub, config, hl, series, teams, polls, gameLog, clock]);

  // The runner outlives renders: it reads the latest of everything from here.
  const live = useRef({ rows: rows ?? [], catalog, hub, series: series ?? [], teams, polls: polls ?? [], obs, connected });
  live.current = { rows: rows ?? [], catalog, hub, series: series ?? [], teams, polls: polls ?? [], obs, connected };
  const cancelled = useRef(new Set<string>());
  /** Runs another tab took over from this one (the heartbeat found out): this tab just lets go. */
  const lost = useRef(new Set<string>());
  const localRunsRef = useRef<string[]>([]);
  localRunsRef.current = localRuns;

  const logRef = useRef(gameLog);
  logRef.current = gameLog;
  const clockRef = useRef(clock);
  clockRef.current = clock;
  /** Series whose match.started has fired from this dashboard (the timer and the log can both see it). */
  const matchStarted = useRef(new Set<string>());

  /** What {placeholders} mean right now. */
  const liveVars = useCallback((): Record<string, string> => {
    const { hub: h, series: all, polls: ps, obs: o } = live.current;
    const sb = h.state.scoreboard;
    const s = all.find((x) => x.status === "live");
    const p = ps.find((x) => x.id === h.state.show.poll);
    return {
      teamA: sb.teamA, teamB: sb.teamB, score: `${sb.scoreA}-${sb.scoreB}`,
      game: String(sb.scoreA + sb.scoreB), nextGame: String(sb.scoreA + sb.scoreB + 1),
      series: s?.label ?? "", seriesCode: s?.code ?? "", stage: s?.stage ?? "", scene: sceneLabel(o.info.program),
      poll: p?.id ?? "", question: p?.question ?? "",
    };
  }, []);

  // ---- running one automation
  const run = useCallback(async (a: Automation, ev: Event, started: string, from?: { step: number; waitUntil: string | null }) => {
    cancelled.current.delete(a.id); // a Stop from an earlier run doesn't carry over
    setLocalRuns((r) => [...r, a.id]);
    localRunsRef.current = [...localRunsRef.current, a.id];
    const stop = () => {
      if (cancelled.current.has(a.id)) return true;
      const row = live.current.rows.find((x) => x.id === a.id);
      return !!row?.cancel_at && Date.parse(row.cancel_at) > Date.parse(started);
    };
    const sleep = async (ms: number) => { const end = Date.now() + ms; while (Date.now() < end) { if (stop()) return; await new Promise((r) => setTimeout(r, Math.min(250, end - Date.now()))); } };
    const notes: string[] = from ? ["carried on after a reload"] : [];
    let failed = false;
    try {
      for (let i = from?.step ?? 0; i < a.steps.length; i++) {
        if (stop()) break;
        const step = a.steps[i];
        // a check: when it fails, skip the steps of its "yes" branch; a jump: skip the "no" branch
        if (isCheck(step)) { if (!checkPasses(step, { ...liveVars(), ...ev.vars })) i += step.skip; continue; }
        if (isSkip(step)) { i += step.skip; continue; }
        const label = describeStep(step, live.current.catalog);
        if (isWait(step)) {
          // carrying on in the middle of a wait: only what's left of it
          const until = from && i === from.step && from.waitUntil ? Date.parse(from.waitUntil) : serverNow() + Math.min(step.wait, AUTO.maxWait) * 1000;
          await setRun(a.id, { run_status: "running", run_step: i, run_note: label, run_wait_until: isoAt(until) });
          await sleep(Math.max(0, until - serverNow()));
          continue;
        }
        await setRun(a.id, { run_status: "running", run_step: i, run_note: label, run_wait_until: null });

        const action = live.current.catalog.find((x) => x.id === step.do);
        if (!action) { notes.push(`${step.do}: not available`); failed = true; continue; }
        // the simulator's "Predictions off": no polls or predictions while it plays sets through
        if (step.do === "poll.open" && live.current.hub.state.show.simNoPolls) { notes.push(`${action.label}: skipped (predictions are off in the simulator)`); continue; }
        const missing: string[] = [];
        const vars = { ...liveVars(), ...ev.vars };
        const args = Object.fromEntries(Object.entries(step.args ?? {}).map(([k, v]) => [k, fill(v, vars, missing)]));
        if (missing.length) { notes.push(`${action.label}: skipped (no ${[...new Set(missing)].map((m) => `{${m}}`).join(", ")} right now)`); continue; }
        const logArgs = { ...args, automation: a.name };

        if (action.risk === "sensitive") {
          setRun(a.id, { run_status: "asking", run_note: `Waiting for an OK: ${label}` });
          const ok = await new Promise<boolean>((resolve) => {
            const t = setTimeout(() => resolve(false), AUTO.askSecs * 1000);
            const watch = setInterval(() => { if (stop()) { clearInterval(watch); clearTimeout(t); resolve(false); } }, 500);
            setAsking({ automation: a.name, step: label, action, args, until: Date.now() + AUTO.askSecs * 1000, resolve: (v) => { clearInterval(watch); clearTimeout(t); resolve(v); } });
          });
          setAsking(null);
          if (stop()) break;
          if (!ok) { notes.push(`${action.label}: not allowed`); logAction({ mode, action: action.id, args: logArgs, risk: action.risk, outcome: "denied" }); continue; }
          setRun(a.id, { run_status: "running", run_note: label });
        }
        try {
          await asSource("automation", () => action.run(args));
          logAction({ mode, action: action.id, args: logArgs, risk: action.risk, outcome: "done" });
          await setRun(a.id, { run_step: i + 1 }); // done: a reload carries on after it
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
      localRunsRef.current = localRunsRef.current.filter((x) => x !== a.id);
      if (!lost.current.delete(a.id)) {
        await setRun(a.id, {
          run_status: was ? "cancelled" : failed ? "failed" : "done", run_step: null, run_wait_until: null,
          run_note: was ? "Cancelled" : notes.join(" · ") || null, run_ended_at: new Date().toISOString(),
        });
      }
    }
  }, [liveVars, mode]);

  /** Claims and runs. */
  const fire = useCallback(async (a: Automation, ev: Event) => {
    const { data, error } = await supabase.rpc("automation_claim", { p_id: a.id, p_event: ev.key, p_tab: TAB, p_data: ev });
    if (error) { console.warn("[automations]", error.message); return false; }
    if (!data) return false;
    run(a, ev, data as string);
    return true;
  }, [run]);

  // ---- triggers
  const mounted = useRef(Date.now());
  const emit = useCallback(async (ev: Event) => {
    if (!ctx.enabled || Date.now() - mounted.current < 4000) return; // first loads aren't events
    // the test suites' throwaway series (codes FN…) never set off the real automations
    if (/^FN/i.test(ev.seriesCode ?? "")) return;
    // Dashboards without OBS wait a moment: one with OBS gets the first chance (scene and
    // replay steps only work there), and news of an automation running elsewhere arrives
    // before deciding whether this change was its doing.
    if (!live.current.connected) await new Promise((r) => setTimeout(r, 1500));
    const all = live.current.rows;
    // an automation's own changes don't set off others (while it runs and 5 s after)
    const busy = all.some((r) => {
      const recent = r.run_status === "running" || r.run_status === "asking" || (r.run_ended_at && Date.now() - Date.parse(r.run_ended_at) < 5000);
      return recent && r.steps.some((s) => isAction(s) && CAUSES[s.do]?.includes(ev.kind));
    }) || localRunsRef.current.some((id) => all.find((r) => r.id === id)?.steps.some((s) => isAction(s) && CAUSES[s.do]?.includes(ev.kind)));
    if (busy) return;
    const live_ = live.current.series.find((x) => x.status === "live");
    const code = ev.seriesCode ?? live_?.code;
    const stage = ev.stage ?? live_?.stage;
    const matches = (t: Trigger) => {
      if (t.on !== ev.kind) return false;
      if (t.series && t.series !== code) return false;
      if (t.stage && t.stage !== stage) return false;
      if (t.on === "scene.changed" && t.scene?.toLowerCase() !== ev.scene?.toLowerCase()) return false;
      if (t.on === "draft.done" && t.draft !== "any" && t.draft !== ev.draft) return false;
      return true;
    };
    for (const a of all) {
      if (!a.enabled || (ev.only && ev.only !== a.id)) continue;
      // the first of its triggers that matches; {via} tells the steps which one it was
      const via = ev.via ?? triggersOf(a.trigger).findIndex(matches);
      if (via < 0) continue;
      fire(a, { ...ev, vars: { ...ev.vars, via: String(via) } });
    }
  }, [ctx.enabled, fire]);
  // The series timer: a game starts (its line-up saved, or Restart), a game is over, a match's
  // game 1 starts. Every series, seen once first, so games that already ran don't fire.
  const prevClock = useRef<Map<string, { started: string; ended: string | null }> | null>(null);
  useEffect(() => {
    if (!clock || !series) { if (!clock) prevClock.current = null; return; }
    const games = clock.filter((r) => r.game > 0);
    const p = prevClock.current;
    prevClock.current = new Map(games.map((r) => [`${r.series_id}:${r.game}`, { started: r.started_at, ended: r.ended_at }]));
    if (!p) return;
    for (const r of games) {
      const s = series.find((x) => x.id === r.series_id);
      if (!s) continue;
      const was = p.get(`${r.series_id}:${r.game}`);
      const base = { seriesCode: s.code, stage: s.stage };
      const g = logRef.current?.find((x) => x.series_id === s.id && x.game === r.game);
      const vars = {
        game: String(r.game), nextGame: String(r.game + 1), series: s.label, seriesCode: s.code,
        teamA: sideName(s, "a", series, teams), teamB: sideName(s, "b", series, teams), map: g?.map ?? "",
      };
      // a restart re-stamps the start later; an earlier start is the simulator moving time (sim_jump)
      if (!r.ended_at && (!was || Date.parse(r.started_at) > Date.parse(was.started) || was.ended)) {
        emit({ kind: "game.started", key: `gstart:${r.series_id}:${r.game}:${r.started_at}`, vars, ...base });
        if (r.game === 1 && !was && !matchStarted.current.has(s.id)) {
          matchStarted.current.add(s.id);
          emit({ kind: "match.started", key: `mstart:${s.id}`, vars, ...base });
        }
      }
      if (r.ended_at && was && !was.ended) emit({ kind: "game.ended", key: `gend:${r.series_id}:${r.game}:${r.ended_at}`, vars, ...base });
    }
  }, [clock, series, teams, emit]);

  // The game log: a result saved (game.won), the deciding result (match.decided), and a match
  // whose game 1 result is saved without its timer ever starting (match.started).
  // Seen once first, so games already in the log don't fire.
  const prevLog = useRef<Map<string, SeriesGame> | null>(null);
  useEffect(() => {
    if (!gameLog || !series) { if (!gameLog) prevLog.current = null; return; }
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
      if (!g.winner || was?.winner === g.winner) continue;
      const s = series.find((x) => x.id === g.series_id);
      if (!s) continue;
      const base = { seriesCode: s.code, stage: s.stage };
      const teamA = sideName(s, "a", series, teams), teamB = sideName(s, "b", series, teams);
      const after = wins(gameLog, s.id), before = wins(p.values(), s.id);
      const vars = {
        series: s.label, seriesCode: s.code, teamA, teamB, game: String(g.game), nextGame: String(g.game + 1), map: g.map ?? "",
        score: `${after.a}-${after.b}`,
      };
      const timed = clockRef.current?.some((r) => r.series_id === s.id && r.game === 1);
      if (g.game === 1 && clockRef.current && !timed && !matchStarted.current.has(s.id)) {
        matchStarted.current.add(s.id);
        emit({ kind: "match.started", key: `mstart:${s.id}`, vars, ...base });
      }
      const winner = g.winner === "a" ? teamA : teamB, loser = g.winner === "a" ? teamB : teamA;
      emit({ kind: "game.won", key: `won:${s.id}:${g.game}:${g.winner}:${g.updated_at}`, vars: { ...vars, winner, loser }, ...base });
      const need = Math.ceil((s.best_of || 3) / 2);
      const side = after.a >= need ? "a" : after.b >= need ? "b" : null;
      if (side && before.a < need && before.b < need) {
        emit({ kind: "match.decided", key: `mdecided:${s.id}:${after.a}-${after.b}`, vars: { ...vars, winner: side === "a" ? teamA : teamB, loser: side === "a" ? teamB : teamA }, ...base });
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
        if (!a.enabled) continue;
        triggersOf(a.trigger).forEach((t, via) => {
          if (t.on !== "every") return;
          const b = Math.floor(n / ((t.minutes ?? 5) * 60000));
          const k = `${a.id}:${via}`;
          const seen = buckets.current.get(k);
          buckets.current.set(k, b);
          if (seen === undefined || seen === b) return;
          if (t.scene && sceneLabel(live.current.obs.info.program).toLowerCase() !== t.scene.toLowerCase()) return;
          if (t.scene && !live.current.connected) return;
          emit({ kind: "every", key: `every:${a.id}:${via}:${b}`, vars: {}, only: a.id, via });
        });
      }
    }, 1000);
    return () => clearInterval(t);
  }, [emit]);

  // ---- surviving a reload
  // the heartbeat of this tab's runs; a run another tab has taken over is let go
  useEffect(() => {
    const t = setInterval(() => {
      for (const id of localRunsRef.current) {
        supabase.from("automations").update({ run_heartbeat: isoAt(serverNow()) }).eq("id", id).eq("run_tab", TAB).select("id").then(({ data, error }) => {
          if (error || data?.length || !localRunsRef.current.includes(id)) return;
          lost.current.add(id);
          cancelled.current.add(id);
        });
      }
    }, BEAT_MS);
    return () => clearInterval(t);
  }, []);

  // Carrying on a run: this tab's own from before a reload, at once; one whose tab went quiet,
  // after QUIET_MS (a dashboard without OBS waits 10 s more, so one with OBS gets it first).
  const tried = useRef(new Map<string, number>());
  useEffect(() => {
    if (!ctx.enabled) return;
    const look = async () => {
      for (const r of live.current.rows) {
        if ((r.run_status !== "running" && r.run_status !== "asking") || !r.run_started_at || localRunsRef.current.includes(r.id)) continue;
        const mine = !!PREV_TAB && r.run_tab === PREV_TAB;
        const quiet = serverNow() - Date.parse(r.run_heartbeat ?? r.run_started_at) > QUIET_MS + (live.current.connected ? 0 : 10000);
        if (!mine && !quiet) continue;
        // just reloaded: give OBS a few seconds to reconnect first (scene and replay steps need it)
        if (mine && !quiet && !live.current.connected && Date.now() - mounted.current < 8000) continue;
        const k = `${r.id}:${r.run_started_at}`;
        if (Date.now() - (tried.current.get(k) ?? 0) < 5000) continue;
        tried.current.set(k, Date.now());
        const { data, error } = await supabase.rpc("automation_takeover", { p_id: r.id, p_started: r.run_started_at, p_tab: TAB, p_from: PREV_TAB });
        const row = data as Automation | null;
        if (error) { console.warn("[automations]", error.message); continue; }
        if (!row?.id) continue;
        if (!row.run_event?.kind) {
          await setRun(row.id, { run_status: "failed", run_step: null, run_note: "Couldn't carry on after a reload (started by an older version)", run_ended_at: new Date().toISOString() });
          continue;
        }
        run(row, row.run_event, row.run_started_at!, { step: row.run_step ?? 0, waitUntil: row.run_wait_until ?? null });
      }
    };
    look();
    const t = setInterval(look, 3000);
    return () => clearInterval(t);
  }, [ctx.enabled, run, rows === null]); // eslint-disable-line react-hooks/exhaustive-deps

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
    const ev: Event = { kind: a.trigger.on, key: `test:${Date.now()}`, vars: { winner: v.teamA, loser: v.teamB, answer: v.teamA, draft: "civ draft", via: "0" } };
    if (!(await fire(a, ev))) throw new Error("It’s already running. Wait for it to finish or cancel it.");
  }, [fire, liveVars]);

  const scenes = useMemo(() => obs.info.scenes.map(sceneLabel), [obs.info.scenes]);
  return { rows, catalog, asking, localRuns, stopAll, cancel, test, connected, scenes };
}

export type AutomationEngine = ReturnType<typeof useAutomationEngine>;

// ---------------------------------------------------------------- Copilot's tools

const RECIPE_HELP = (catalog: BroadcastAction[]) =>
  `Recipe as JSON: {"trigger": {"on": <trigger>, ...options}, "steps": [ {"do": <action id>, "args": {...}} or {"wait": seconds} ], "cooldown": seconds}. `
  + `Triggers: ${(Object.keys(TRIGGERS) as TriggerKind[]).map((k) => `${k} (${TRIGGER_HELP[k]})`).join("; ")}. `
  + `Any trigger can add "series": "GF" (only that series) or "stage": "group" | "playoff" | "final" | "show". `
  + `More triggers: "also": [ {"on": ...}, ... ] in the trigger (any one starts it, at most ${AUTO.maxTriggers} in all); the placeholder {via} is which one (0 = the first). `
  + `Branches: a step {"if": [ {"v": <placeholder name>, "op": ${Object.keys(COND_OPS).map((o) => `"${o}"`).join(" | ")}, "value": "..."} ], "any": true|false, "skip": n} skips the next n steps when the check fails (all conditions must hold, or any one with "any": true); {"skip": n} skips the next n steps (end a "yes" branch with it to jump over the "no" branch). Skips only go forward. Checks can also look at {stage} and {via}. `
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
      run: async () => rows.length ? rows.map((r) => `- ${r.name} [${r.enabled ? "on" : "off"}${r.ready_key ? ", ready-made" : ", your own"}] (id ${r.id}): ${describe(r, catalog)}. Last run: ${r.last_run_at ? `${lahoreTime(r.last_run_at)}, ${r.run_status}${r.run_note ? ` (${r.run_note})` : ""}` : "never"}.`).join("\n") : "No automations yet.",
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
        if (rows.filter(isCustom).length >= AUTO.max) throw new Error(`There are already ${AUTO.max} of your own automations. A person can delete one in Live → Automations.`);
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
        if (cur.ready_key) throw new Error(`“${cur.name}” is ready-made: it stays as the app defines it. Create your own with automation.create (copy its recipe), and switch the ready-made one off.`);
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

