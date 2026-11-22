// When each series and game actually ran (table series_clock, migration 0044), so clips
// can be grouped by game and looped. Game 0 is the series itself (from the official draft
// to End series); games 1..7 run from Start game to End game. Only times: the score
// still comes from the game log alone.
//
// Every change here offers an undo (lib/undo.tsx): the series' clock rows are snapshotted
// first and put back exactly as they were. Triggers in the database keep things in step
// (a game starting starts the series, a recorded winner ends its game, finishing a series
// ends its clock), and the snapshot covers those too.

import { useEffect, useState } from "react";
import { supabase } from "./auth";
import { readFailed } from "./net";
import { updateSeries, type Series } from "./series";
import { offerUndo } from "./undo";
import { draftsBlockGame1 } from "./seriesDrafts";

export type ClockRow = { series_id: string; game: number; started_at: string; ended_at: string | null; stream_tc: string | null; updated_at: string };

/** Live clock rows, for one series (or every series when no id is given). */
export function useSeriesClock(seriesId?: string | null) {
  const [rows, setRows] = useState<ClockRow[] | null>(null);
  useEffect(() => {
    let alive = true;
    setRows(null); // another series (or all): nothing until it loads, never the last one's rows
    const load = () => {
      let q = supabase.from("series_clock").select("*").order("game");
      if (seriesId) q = q.eq("series_id", seriesId);
      q.then(({ data, error }) => { if (readFailed(error, load)) return; if (alive && data) setRows(data as ClockRow[]); });
    };
    load();
    const ch = supabase.channel("series_clock-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "*", schema: "public", table: "series_clock" }, load)
      .subscribe((s) => s === "SUBSCRIBED" && load());
    return () => { alive = false; supabase.removeChannel(ch); };
  }, [seriesId]);
  return rows;
}

/** How long after a game ends a clip still counts as that game (the last moment, the instant replay). */
export const AFTER_GAME_MS = 90_000;

/**
 * Where a series is: its own clock, the game running, the last one ended, and what to start next.
 * `recorded` = the game numbers with a winner in the game log: game N+1 can only start once
 * games 1..N are recorded (needsRecord says which one is missing).
 */
export function clockState(rows: ClockRow[] | null | undefined, s: Series | null, recorded: number[] = []) {
  const mine = s ? (rows ?? []).filter((r) => r.series_id === s.id) : [];
  const series = mine.find((r) => r.game === 0) ?? null;
  const games = mine.filter((r) => r.game > 0).sort((a, b) => a.game - b.game);
  const running = games.find((g) => !g.ended_at) ?? null;
  const ended = games.filter((g) => g.ended_at);
  const last = ended.sort((a, b) => b.ended_at!.localeCompare(a.ended_at!))[0] ?? null;
  const top = games.reduce((n, g) => Math.max(n, g.game), 0);
  const done = recorded.reduce((n, g) => Math.max(n, g), 0);
  const next = s ? Math.min(s.best_of, Math.max(top, done) + 1) : 1;
  const needsRecord = !s || running ? null : firstUnrecorded(next, recorded);
  const over = !!series?.ended_at;
  const canStart = !!s && !running && !over && Math.max(top, done) < s.best_of && !decided(s) && needsRecord === null;
  return { series, games, running, last, next, canStart, needsRecord, over, decided: !!s && decided(s) };
}

/** The first game before `n` with no winner in the game log (null = all recorded). */
const firstUnrecorded = (n: number, recorded: number[]) => {
  for (let g = 1; g < n; g++) if (!recorded.includes(g)) return g;
  return null;
};

/** Game numbers of a series with a winner recorded. */
export const recordedGames = (games: { series_id: string; game: number; winner: string | null }[] | null | undefined, seriesId?: string | null) =>
  (games ?? []).filter((g) => g.series_id === seriesId && g.winner).map((g) => g.game);

export const decided = (s: Series) => { const w = Math.ceil(s.best_of / 2); return s.score_a >= w || s.score_b >= w; };

/** Which game a clip saved right now belongs to: the running game, or one that ended a moment ago. */
export function clipGame(rows: ClockRow[] | null | undefined, s: Series | null, now = Date.now()): number | null {
  const st = clockState(rows, s);
  if (st.running) return st.running.game;
  if (st.last && now - Date.parse(st.last.ended_at!) < AFTER_GAME_MS) return st.last.game;
  return null;
}

// ------------------------------------------------------------------ changes (each undoable)

async function snapshot(seriesId: string) {
  const { data, error } = await supabase.from("series_clock").select("*").eq("series_id", seriesId);
  if (error) throw new Error(error.message);
  return data as ClockRow[];
}

/** Puts a series' clock rows back exactly as they were in `snap`. */
export async function restoreClock(seriesId: string, snap: ClockRow[]) {
  const now = await snapshot(seriesId);
  const gone = now.filter((r) => !snap.some((x) => x.game === r.game)).map((r) => r.game);
  if (gone.length) {
    const { error } = await supabase.from("series_clock").delete().eq("series_id", seriesId).in("game", gone);
    if (error) throw new Error(error.message);
  }
  if (snap.length) {
    const { error } = await supabase.from("series_clock").upsert(snap.map(({ series_id, game, started_at, ended_at, stream_tc }) => ({ series_id, game, started_at, ended_at, stream_tc, updated_at: new Date().toISOString() })));
    if (error) throw new Error(error.message);
  }
}

/** Runs a clock change and offers to undo it. */
async function change(s: Series, text: string, fn: () => PromiseLike<{ error: { message: string } | null }>) {
  const snap = await snapshot(s.id);
  const { error } = await fn();
  if (error) throw new Error(error.message);
  offerUndo(`${s.code}: ${text}`, () => restoreClock(s.id, snap));
  return text;
}

const stamp = () => new Date().toISOString();

/** Starts (or restarts) the series' own clock: from now. */
export const startSeriesClock = (s: Series, tc?: string | null) =>
  change(s, "series started", () => supabase.from("series_clock").upsert({ series_id: s.id, game: 0, started_at: stamp(), ended_at: null, stream_tc: tc ?? null, updated_at: stamp() }));

/**
 * Why game n can't start yet (null = it can): game 1 needs both drafts done (unless it has already
 * started: a restart is fine), later games need the games before them in the game log.
 */
export async function cantStart(s: Series, n: number) {
  if (!Number.isInteger(n) || n < 1 || n > s.best_of) return `${s.label} is a Bo${s.best_of}: the game must be 1 to ${s.best_of}.`;
  if (n === 1) {
    const { data, error } = await supabase.from("series_clock").select("game").eq("series_id", s.id).eq("game", 1);
    if (error) throw new Error(error.message);
    return data?.length ? null : draftsBlockGame1(s.id);
  }
  const { data, error } = await supabase.from("series_games").select("game").eq("series_id", s.id).not("winner", "is", null);
  if (error) throw new Error(error.message);
  const missing = firstUnrecorded(n, (data ?? []).map((g: { game: number }) => g.game));
  return missing === null ? null : `Record game ${missing} first (who won, map, civs and players): game ${n} can start after that.`;
}

/**
 * Game n's timer starts now (any other running game ends: one game at a time). No undo of its own:
 * saving a line-up calls this inside its own undoable save. Starting a game locks the series' open
 * predictions (database trigger, migration 0054).
 */
export async function startGameRows(s: Series, n: number, tc?: string | null) {
  const r = await supabase.from("series_clock").update({ ended_at: stamp(), updated_at: stamp() }).eq("series_id", s.id).gt("game", 0).neq("game", n).is("ended_at", null);
  if (r.error) throw new Error(r.error.message);
  const u = await supabase.from("series_clock").upsert({ series_id: s.id, game: n, started_at: stamp(), ended_at: null, stream_tc: tc ?? null, updated_at: stamp() });
  if (u.error) throw new Error(u.error.message);
}

/**
 * Starts game n on the timer alone (and the series, if it hadn't). Normally a game starts when its
 * line-up is saved (Game log); this is for Restart and for Copilot fixing a timer. Re-stamps a restart.
 */
export async function startGame(s: Series, n: number, tc?: string | null) {
  const why = await cantStart(s, n);
  if (why) throw new Error(why);
  return change(s, `game ${n} started`, async () => {
    try { await startGameRows(s, n, tc); return { error: null }; } catch (e) { return { error: { message: (e as Error).message } }; }
  });
}

/** Ends game n now. */
export const endGame = (s: Series, n: number) =>
  change(s, `game ${n} ended`, () => supabase.from("series_clock").update({ ended_at: stamp(), updated_at: stamp() }).eq("series_id", s.id).eq("game", n));

/** Ended by mistake: game n carries on (its end is cleared). */
export const resumeGame = (s: Series, n: number) =>
  change(s, `game ${n} resumed`, () => supabase.from("series_clock").update({ ended_at: null, updated_at: stamp() }).eq("series_id", s.id).eq("game", n));

/** Started by mistake: game n's times are removed (its clips stay, tagged with it). */
export const cancelGame = (s: Series, n: number) =>
  change(s, `game ${n} start cancelled`, () => supabase.from("series_clock").delete().eq("series_id", s.id).eq("game", n));

/**
 * End series: the one way a set is over. Ends a running game and the series timer, and finishes
 * the series (standings move, the "series finished" automations run), whatever the score: a 2-0
 * in a Bo3, or a forfeit at 1-0 (the buttons ask first when nobody has won). The score stays as
 * the game log has it. Undo puts the timer and the series back.
 */
export async function endSeries(s: Series) {
  const snap = await snapshot(s.id);
  const finish = s.status !== "done";
  const at = stamp();
  const r1 = await supabase.from("series_clock").update({ ended_at: at, updated_at: at }).eq("series_id", s.id).gt("game", 0).is("ended_at", null);
  if (r1.error) throw new Error(r1.error.message);
  const r2 = snap.some((x) => x.game === 0)
    ? await supabase.from("series_clock").update({ ended_at: at, updated_at: at }).eq("series_id", s.id).eq("game", 0)
    : await supabase.from("series_clock").insert({ series_id: s.id, game: 0, started_at: at, ended_at: at, updated_at: at });
  if (r2.error) throw new Error(r2.error.message);
  if (finish) await updateSeries(s.id, { status: "done" });
  const text = `series ended ${s.score_a}-${s.score_b}${decided(s) ? "" : " (nobody had won)"}`;
  offerUndo(`${s.code}: ${text}`, async () => {
    if (finish) await updateSeries(s.id, { status: s.status });
    await restoreClock(s.id, snap);
  });
  return text;
}

/** m:ss or h:mm:ss since `from` (to `to`, or now). */
export function elapsed(from: string, to?: string | null, now = Date.now()) {
  const secs = Math.max(0, Math.floor(((to ? Date.parse(to) : now) - Date.parse(from)) / 1000));
  const h = Math.floor(secs / 3600), m = Math.floor((secs % 3600) / 60), x = secs % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(x).padStart(2, "0")}` : `${m}:${String(x).padStart(2, "0")}`;
}
