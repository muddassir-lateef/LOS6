// "What do I press next?": from the series on air, its timer, the game log, the scene on air
// and the clips, the obvious next move (one big button) plus up to two handy extras. Each one
// is an existing action (lib/actions.ts, gameActions.ts), so it asks first where that action
// does and can be undone the same way. "record" opens the record form instead.

import { clockState, recordedGames, type ClockRow } from "./seriesClock";
import type { SeriesGame } from "./seriesGames";
import { nextSeries, type Poll, type Series } from "./series";

export type Step = { label: string; id: string; args?: Record<string, unknown>; obs?: boolean };
export type Next = { primary: Step | null; extra: Step[]; why: string };

export type NextInput = {
  series: Series[]; clock: ClockRow[]; games: SeriesGame[]; polls: Poll[];
  /** scene on air (short label, e.g. "Game"), null when OBS isn't connected */
  program: string | null;
  clips: { series_id: string | null; game: number | null }[];
  /** MVP votes switched on (Settings → Features); default on */
  mvp?: boolean;
  /** scenes in OBS (short labels); a scene step is only offered if it exists */
  scenes?: string[];
  /** the run of show (lib/runOfShow.ts): minutes behind (+) or ahead (−), null = nothing to measure */
  late?: number | null;
  /** why the series on air's game 1 can't start yet (its drafts aren't done; lib/seriesDrafts draftsBlock), null = it can */
  draftsBlock?: string | null;
};

const GAME_SCENES = ["Game", "Game + PiP", "Player Cams", "Team A", "Team B"];

export function nextStep(x: NextInput): Next {
  const n = core(x);
  if (x.late != null && x.late >= 5) n.why += ` Running ${x.late} min behind the schedule.`;
  return n;
}

function core(x: NextInput): Next {
  const obs = x.program !== null;
  const live = x.series.find((s) => s.status === "live") ?? null;
  const extra: Step[] = [];
  const scene = (label: string, name: string) => { if (obs && x.program !== name && (!x.scenes || x.scenes.includes(name))) extra.push({ label, id: "scene.go", args: { scene: name }, obs: true }); };
  const replayLast = (s: Series, g: number) => {
    if (obs && x.clips.some((c) => c.series_id === s.id && c.game === g)) extra.push({ label: `Replay game ${g}'s last clip`, id: "replay.last", args: { series: s.code, game: g }, obs: true });
  };

  if (!live) {
    const done = [...x.series].filter((s) => s.status === "done").sort((a, b) => b.position - a.position)[0] ?? null;
    const mvpOpened = x.mvp === false || (!!done && x.polls.some((p) => p.purpose === "mvp" && p.series_id === done.id));
    const next = nextSeries(x.series);
    if (done && !mvpOpened) {
      if (next) extra.push({ label: `Put ${next.code} on the scoreboard`, id: "series.scoreboard", args: { code: next.code } });
      scene("Standings scene", "Standings");
      return { primary: { label: `Open the MVP vote for ${done.code}`, id: "mvp.open", args: { series: done.code } }, extra, why: `${done.code} is finished: let the crowd pick its MVP.` };
    }
    scene("Standings scene", "Standings");
    if (next) return { primary: { label: `Put ${next.code} on the scoreboard`, id: "series.scoreboard", args: { code: next.code } }, extra, why: `Nothing is on air. ${next.code} (${next.label}) is next.` };
    return { primary: null, extra, why: "No series left to play." };
  }

  const st = clockState(x.clock, live, recordedGames(x.games, live.id));
  if (st.running) {
    const g = st.running.game;
    replayLast(live, g);
    return { primary: { label: `End game ${g}`, id: "game.timer", args: { do: "end", series: live.code } }, extra,
      why: `Game ${g} is running. When it's over, end it (recording the winner ends it too).` };
  }
  if (st.needsRecord !== null) {
    const g = st.needsRecord;
    replayLast(live, g);
    scene("Casters", "Casters");
    return { primary: { label: `Record game ${g}`, id: "record", args: { series: live.code, game: g } }, extra,
      why: `Game ${g} isn't in the game log yet: record who won (map, civs, players) so the score moves and game ${g + 1} can start.` };
  }
  if (st.decided && !st.over) {
    const g = Math.max(0, ...recordedGames(x.games, live.id));
    if (g) replayLast(live, g);
    scene("Casters", "Casters");
    return { primary: { label: "End series", id: "game.timer", args: { do: "finish", series: live.code } }, extra,
      why: `${live.code} is decided (${live.score_a}–${live.score_b}): End series finishes it and moves the standings.` };
  }
  if (st.over) {
    return { primary: { label: "End series", id: "game.timer", args: { do: "finish", series: live.code } }, extra,
      why: `${live.code}'s timer has ended but it isn't finished (${live.score_a}–${live.score_b}). End it if the set is really over.` };
  }
  if (st.canStart && st.next === 1 && !st.games.length && x.draftsBlock) {
    return { primary: { label: "Game 1 line-up (starts after the drafts)", id: "record", args: { series: live.code, game: 1 } }, extra,
      why: `${x.draftsBlock} Meanwhile the line-up can be filled in; Start game 1 comes once both drafts are finished.` };
  }
  if (st.canStart) {
    const g = st.next;
    if (g > 1) replayLast(live, g - 1);
    if (g === 1) scene("Versus intro", "Versus");
    scene("Line-up", "Line-up");
    if (obs && !GAME_SCENES.includes(x.program ?? "")) extra.push({ label: "Cut to Game", id: "scene.go", args: { scene: "Game" }, obs: true });
    return { primary: { label: `Start game ${g}`, id: "record", args: { series: live.code, game: g } }, extra: extra.slice(-2),
      why: `${g === 1 ? `${live.code} is on air.` : `Game ${g - 1} is recorded.`} When game ${g} begins, fill in its line-up (map, civs, players) and save: that starts it (clips then belong to it, predictions lock).` };
  }
  return { primary: null, extra, why: `${live.code}: nothing to do right now.` };
}

/** Plain words for Copilot. */
export const nextText = (n: Next) =>
  `${n.why}${n.primary ? `\nNext: ${n.primary.label}${n.primary.id === "record" ? " (game.record)" : ` (${n.primary.id}${n.primary.args ? " " + JSON.stringify(n.primary.args) : ""})`}` : ""}${n.extra.length ? `\nAlso handy: ${n.extra.map((e) => e.label).join("; ")}` : ""}`;
