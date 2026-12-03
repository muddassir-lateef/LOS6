// Show flow (Live → Show flow): the usual broadcast of a set as one guided path. Where we are is
// worked out from the real state (the series on air, its drafts, timer and game log, the polls, the
// scene on air), never from button presses, so a reload or a second crew member sees the same step.
// Each step offers one big "next" button and a few branches (2-4), plus the handful of scenes that
// make sense right now. Every button is an existing action (lib/actions.ts, gameActions.ts):
// same confirms, same Undo. "record" opens the game's line-up / result form instead.

import { clockState, recordedGames, type ClockRow } from "./seriesClock";
import type { SeriesGame } from "./seriesGames";
import { nextSeries, type Poll, type Series } from "./series";
import { eventDay as eventDayOf } from "./event";
import type { Step } from "./nextStep";

/** The automation triggers that can fire from this step on (shown in the flow, with their switches). */
export function flowTriggers(f: Pick<Flow, "phase" | "gameLive" | "primary">): string[] {
  if (f.phase === "before") return ["series.live"];
  if (f.phase === "drafts") return ["draft.done", "game.started", "match.started"];
  if (f.phase === "game") return f.gameLive || f.primary?.label.startsWith("Record") ? ["game.ended", "game.won", "match.decided", "poll.settled"] : ["game.started", "match.started"];
  if (f.phase === "wrap" || f.phase === "after") return ["series.done", "match.decided", "poll.settled"];
  return [];
}

/** doors: the start of the day (ready? go live); dayend: the day's last set is over (checkpoint, recap, end the stream) */
export type FlowPhase = "doors" | "before" | "drafts" | "game" | "wrap" | "after" | "dayend" | "done";
export type FlowOption = Step & { hint: string };
export type RailStop = { key: string; label: string; state: "done" | "now" | "next" | "skip" };
export type Flow = {
  phase: FlowPhase;
  /** where the set is: Before · Drafts · Game 1..N · Wrap-up */
  rail: RailStop[];
  title: string;
  why: string;
  primary: FlowOption | null;
  /** the branches: what else usually happens at this point */
  options: FlowOption[];
  /** the scenes that make sense now (short labels; only ones that exist in OBS) */
  scenes: string[];
  /** a game is running: the replay buttons matter most */
  gameLive: boolean;
};

export type FlowInput = {
  series: Series[]; clock: ClockRow[]; games: SeriesGame[]; polls: Poll[];
  /** team names of the series on air */
  names: { a: string; b: string };
  /** scene on air (short label), null without OBS */
  program: string | null;
  /** scenes in OBS (short labels); undefined = don't filter */
  scenes?: string[];
  clips: { series_id: string | null; game: number | null }[];
  /** why game 1 can't start yet (lib/seriesDrafts draftsBlock), null = drafts done */
  draftsBlock: string | null;
  mvp?: boolean;
  /** an automation opens the who-wins prediction when a game starts: don't offer opening one by hand */
  autoPredict?: boolean;
  /** the stream is live (undefined without OBS: the day's start and end steps aren't shown) */
  streaming?: boolean;
  /** today's event day (YYYY-MM-DD, lib/event eventDay) and the event's days, for Doors open / End of day */
  today?: string;
  days?: readonly string[];
  /** the saved checkpoints' names (End of day N saved?) */
  checkpoints?: string[];
};

/** "End of day 2" for today (or "End of the day" outside the event's days) */
export const dayCheckpointName = (today: string | undefined, days: readonly string[] | undefined) => {
  const n = today && days ? days.indexOf(today) + 1 : 0;
  return n ? `End of day ${n}` : "End of the day";
};

const GAME_SCENES = ["Game", "Team A · In game", "Team B · In game"];

export function showFlow(x: FlowInput): Flow {
  const obs = x.program !== null;
  const has = (s: string) => !x.scenes || x.scenes.includes(s);
  const sceneList = (...l: string[]) => l.filter(has);
  const go = (scene: string, hint: string, label = scene): FlowOption | null =>
    obs && has(scene) && x.program !== scene ? { label, id: "scene.go", args: { scene }, obs: true, hint } : null;
  const opts = (...l: (FlowOption | null | false)[]) => l.filter((o): o is FlowOption => !!o).slice(0, 4);
  // a Standings view and the Standings scene in one go (flow.standings: ShowFlow runs both)
  const stand = (view: "h2h" | "bracket" | "table" | "scenarios" | "changed", label: string, hint: string): FlowOption | null =>
    obs && has("Standings") ? { label, id: "flow.standings", args: { view }, obs: true, hint } : null;
  const road = () => stand("bracket", "Road to the Grand Final", "Who's in, who needs what, on Standings");
  // head to head is on its own scene, Teams (after Setup → rebuild scenes adds it)
  const h2h = (): FlowOption | null => (obs && has("Teams") ? { label: "Head to head", id: "flow.standings", args: { view: "h2h", scene: "Teams" }, obs: true, hint: "The two teams side by side, on the Teams scene" } : null);
  const scenarios = () => stand("scenarios", "Tonight's scenarios", "Who goes through or out with which result, on Standings");
  const changed = () => stand("changed", "What just changed", "The result and how every team's chance moved, on Standings");
  const live = x.series.find((s) => s.status === "live") ?? null;
  const openPoll = (q: (p: Poll) => boolean) => x.polls.some((p) => p.kind === "predict" && p.answer === null && p.status !== "closed" && q(p));

  // ---------------- nothing on air: after a set (MVP), or before the next one
  if (!live) {
    const next = nextSeries(x.series);
    const done = [...x.series].filter((s) => s.status === "done").sort((a, b) => b.position - a.position)[0] ?? null;
    const rail = railFor(next ?? done, null, x, next ? "before" : "done");
    const putNext: FlowOption | null = next ? { label: `Put ${next.code} on air`, id: "series.scoreboard", args: { code: next.code }, hint: `Scoreboard, teams and colours for ${next.label}` } : null;
    const mvpOpen = x.mvp !== false && !!done && !x.polls.some((p) => p.purpose === "mvp" && p.series_id === done.id);
    if (done && mvpOpen) {
      return {
        phase: "after", rail: railFor(done, null, x, "after"), title: `${done.code} is over`, gameLive: false,
        why: "Let the crowd pick the set's MVP, show the table, then a break until the next set.",
        primary: { label: `Open the MVP vote for ${done.code}`, id: "mvp.open", args: { series: done.code }, hint: "On every phone and on stream" },
        options: opts(done.stage === "group" ? changed() : road(), breakOpt(obs, has), putNext && { ...putNext, label: `Skip the vote: ${putNext.label}` }, stand("table", "Standings", "The table after this result")),
        scenes: sceneList("Casters", "Team A · Room", "Team B · Room", "Standings", "Break", "Champions"),
      };
    }
    // ---------------- the day's last set is over: the end of the day (or of the event)
    const dayOf = (s: Series | null) => (s?.starts_at && x.today ? eventDayOf(s.starts_at) : null);
    const lastToday = !!done && !!x.today && dayOf(done) === x.today;
    if (lastToday && (!next || dayOf(next) !== x.today)) {
      const cp = dayCheckpointName(x.today, x.days);
      const saved = (x.checkpoints ?? []).some((n) => n.toLowerCase().startsWith(cp.toLowerCase()));
      const primary: FlowOption | null = !saved ? { label: `Save the checkpoint “${cp}”`, id: "flow.checkpoint", args: { name: cp }, hint: "The whole event as it is now: if tomorrow goes wrong, an admin can load it back" }
        : x.streaming ? { label: "End the stream", id: "stream.stop", obs: true, hint: "After the Ending scene; it asks first" }
        : null;
      return {
        phase: "dayend", rail, title: next ? "That's the day" : "That's LOS6", gameLive: false,
        why: next ? `${done!.code} was today's last set; ${next.code} is next, on another day. Crown the predictor of the day, share the recap, save the day, then the Ending scene and end the stream.`
          : "Every set is played. Champions, prizes, the predictor of the day, the recap, save it all, then Ending.",
        primary,
        options: opts(
          !next && go("Champions", "The champions reveal"), !next && go("Prizes", "The prize ceremony"),
          { label: "Crown the predictor of the day", id: "predictor.crown", hint: "Bonus coins and a lower third; asks first" },
          { label: "Copy the day's recap link", id: "flow.recap", hint: "For the WhatsApp groups" },
          go("Ending", "Thanks for watching"),
        ),
        scenes: sceneList("Casters", "Team A · Room", "Team B · Room", "Standings", ...(next ? [] : ["Champions", "Prizes"]), "Ending"),
      };
    }
    if (!next) return { phase: "done", rail, title: "No sets left", why: "Every set is played. Champions, prizes, then Ending.", primary: null, gameLive: false,
      options: opts(go("Champions", "The champions reveal"), go("Prizes", "The prize ceremony"), go("Ending", "Thanks for watching")), scenes: sceneList("Casters", "Champions", "Prizes", "Ending") };
    // ---------------- the start of the day: nothing played today and the stream isn't live yet
    const playedToday = !!x.today && x.series.some((s) => s.status === "done" && dayOf(s) === x.today);
    // (without OBS too: its Ready list is what says OBS isn't connected)
    if (x.today && x.streaming !== true && !playedToday) {
      return {
        phase: "doors", rail, title: "Doors open", gameLive: false,
        why: `Today starts with ${next.code} (${next.label}). Go through the Ready list below, then go live on Starting Soon with the countdown.`,
        primary: { label: "Go live", id: "stream.start", obs: true, hint: "Starts the stream; it asks first. Cut to Starting Soon first" },
        options: opts(go("Starting Soon", "With the countdown"), putNext && { ...putNext, label: `${putNext.label} (before going live)` }, breakOpt(obs, has)),
        scenes: sceneList("Starting Soon", "Casters", "Break"),
      };
    }
    return {
      phase: "before", rail, title: `Before ${next.code}`, gameLive: false,
      why: `${next.code} (${next.label}) is next. Put it on air when the teams are at their PCs: the scoreboard, drafts and game log follow it.`,
      primary: putNext,
      options: opts(go("Starting Soon", "With the countdown"), breakOpt(obs, has), h2h(), next.stage === "group" ? scenarios() : road()),
      scenes: sceneList("Starting Soon", "Casters", "Break", "Standings", "Teams", "Map Pool"),
    };
  }

  const st = clockState(x.clock, live, recordedGames(x.games, live.id));
  const recorded = recordedGames(x.games, live.id);
  const clipsOf = (g: number | "all") => x.clips.some((c) => c.series_id === live.id && (g === "all" || c.game === g));
  const replayLast = (g: number): FlowOption | null => obs && clipsOf(g) ? { label: `Replay game ${g}'s last clip`, id: "replay.last", args: { series: live.code, game: g }, obs: true, hint: "Once, then back" } : null;
  const loopGame = (g: number | "all", label: string): FlowOption | null => obs && clipsOf(g) ? { label, id: "replay.loop", args: { series: live.code, game: String(g) }, obs: true, hint: "Plays the clips until you cut away" } : null;
  const predictGame = (g: number): FlowOption | null => x.autoPredict ? null : openPoll((p) => p.series_id === live.id && p.game === g) || x.polls.some((p) => p.series_id === live.id && p.game === g) ? null
    : { label: `Prediction: who wins game ${g}?`, id: "poll.open", args: { kind: "predict", question: `Who wins game ${g}?`, options: `${x.names.a} | ${x.names.b}`, series: live.code, game: g }, hint: "Indy Coins on every phone; the result pays it out" };

  // ---------------- a game is running
  if (st.running) {
    const g = st.running.game;
    return {
      phase: "game", rail: railFor(live, g, x, "game"), title: `Game ${g} is live`, gameLive: true,
      why: "Replay the big moments (R), save good ones (H). When the game ends, record the winner: that ends its timer and moves the score.",
      primary: { label: `Game ${g} over: record the winner`, id: "record", args: { series: live.code, game: g }, hint: "Map, civs and players are already filled in" },
      options: opts(obs && !GAME_SCENES.includes(x.program ?? "") && go("Game", "Back to the game"), go("Team A · In game", `${x.names.a}'s cams`), go("Team B · In game", `${x.names.b}'s cams`)),
      scenes: sceneList("Game", "Team A · In game", "Team B · In game", "Wall View", "Full Camera", "Casters"),
    };
  }
  // ---------------- a game ended but isn't recorded
  if (st.needsRecord !== null) {
    const g = st.needsRecord;
    return {
      phase: "game", rail: railFor(live, g, x, "game"), title: `Game ${g} ended`, gameLive: false,
      why: `Record who won game ${g} so the score moves and game ${g + 1} can start.`,
      primary: { label: `Record game ${g}`, id: "record", args: { series: live.code, game: g }, hint: "Who won (the rest is filled in)" },
      options: opts(replayLast(g), go("Casters", "The casters talk it through")),
      scenes: sceneList("Casters", "Game", "Replay"),
    };
  }
  // ---------------- the set is decided (or its timer ended)
  if (st.decided || st.over) {
    return {
      phase: "wrap", rail: railFor(live, null, x, "wrap"), title: `${live.code} is decided`, gameLive: false,
      why: `${live.score_a}–${live.score_b}. End the series: it finishes, the standings move, then the MVP vote.`,
      primary: { label: `End ${live.code}`, id: "game.timer", args: { do: "finish", series: live.code }, hint: "Finishes the set and moves the standings" },
      options: opts(go("Casters", "The casters wrap up"), loopGame("all", "Loop the whole set's clips"), road() ?? go("Standings", "The table")),
      scenes: sceneList("Casters", "Standings", "Replay", "Champions"),
    };
  }
  // ---------------- drafts not done yet (game 1 waits for them)
  if (st.canStart && st.next === 1 && !st.games.length && x.draftsBlock) {
    const seriesPredicted = x.polls.some((p) => p.kind === "predict" && /series/i.test(p.question) && p.answer === null && p.status !== "closed");
    // a best of 5 has its own draft scene (the five-game list needs the room the cabins take in the other one)
    const draftScene = (live.best_of ?? 3) > 3 ? "Draft · Bo5" : "Draft";
    return {
      phase: "drafts", rail: railFor(live, null, x, "drafts"), title: "Drafts", gameLive: false,
      why: `${x.draftsBlock.replace(/ Start it at \/draft\.?/, "")} Show the Draft scene while the captains pick; the line-up can be filled in meanwhile.`,
      primary: go(draftScene, "Bans and picks live on stream", "Show the draft") ?? { label: "Fill in game 1's line-up", id: "record", args: { series: live.code, game: 1 }, hint: "Saved for later; it starts after the drafts" },
      options: opts(go("Versus", "The versus intro"),
        !seriesPredicted && { label: "Prediction: who wins the set?", id: "poll.open", args: { kind: "predict", question: "Who wins the series?", options: `${x.names.a} | ${x.names.b}` }, hint: "Indy Coins on every phone" },
        h2h() ?? go("Map Pool", "The maps and what teams pick"),
        { label: "Game 1 line-up", id: "record", args: { series: live.code, game: 1 }, hint: "Fill it in now, it starts after the drafts" }),
      scenes: sceneList(draftScene, "Versus", "Casters", "Map Pool"),
    };
  }
  // ---------------- the next game can start
  if (st.canStart) {
    const g = st.next;
    return {
      phase: "game", rail: railFor(live, g, x, "game"), title: g === 1 ? "Game 1 is next" : `Between games: game ${g} next`, gameLive: false,
      why: g === 1 ? "Drafts are done. When the game loads, save the line-up: that starts game 1 (timer, clips, predictions lock)."
        : `Game ${g - 1} is recorded (${live.score_a}–${live.score_b}). Replay it, let the casters talk, then start game ${g}.`,
      primary: { label: `Start game ${g}`, id: "record", args: { series: live.code, game: g }, hint: "Check the line-up and save: the game starts" },
      options: opts(g === 1 && go("Versus", "The versus intro"), g > 1 && (loopGame(g - 1, `Loop game ${g - 1}'s clips`) ?? replayLast(g - 1)), go("Line-up", "Who plays what, on stream"), predictGame(g), g > 1 && go("Casters", "The casters between games")),
      scenes: sceneList(...(g === 1 ? ["Versus", "Line-up", "Game", "Casters"] : ["Casters", "Line-up", "Game", "Standings"])),
    };
  }
  return { phase: "game", rail: railFor(live, null, x, "game"), title: live.code, why: "Nothing to do right now.", primary: null, options: [], scenes: sceneList("Casters", "Game"), gameLive: false };

  function railFor(s: Series | null, g: number | null, input: FlowInput, phase: FlowPhase): RailStop[] {
    const bo = s?.best_of ?? 3;
    const decidedAt = s ? lastGameNeeded(s, input) : bo;
    const order = ["before", "drafts", ...Array.from({ length: bo }, (_, i) => `g${i + 1}`), "wrap"];
    const now = phase === "game" ? `g${g ?? 1}` : phase === "after" || phase === "done" ? "end" : phase;
    const at = now === "end" ? order.length : order.indexOf(now);
    return order.map((key, i) => ({
      key,
      label: key === "before" ? "Before" : key === "drafts" ? "Drafts" : key === "wrap" ? "Wrap-up" : `Game ${key.slice(1)}`,
      state: key.startsWith("g") && Number(key.slice(1)) > decidedAt ? "skip" : i < at ? "done" : i === at ? "now" : "next",
    }));
  }
}

/** Games after this one won't be played (the set is decided): greyed out on the rail. */
function lastGameNeeded(s: Series, x: FlowInput) {
  const need = Math.floor(s.best_of / 2) + 1;
  if (s.score_a >= need || s.score_b >= need) return s.score_a + s.score_b;
  void x;
  return s.best_of;
}

function breakOpt(obs: boolean, has: (s: string) => boolean): FlowOption | null {
  return obs && has("Break") ? { label: "Break with a countdown", id: "flow.break", obs: true, hint: "Break scene and the break countdown" } : null;
}
