// The series on air's timer: Start series → Start game N / End game N → End series.
// A game starts when its line-up is saved: Start game N opens game N's record form (map, civs,
// players, flank/pocket), and "Save line-up and start game N" starts its timer. One way in, so
// the "game starts" automations always have the line-up. Game N+1 only starts once game N is
// recorded in the game log (Record game N first). Game 1 waits for both drafts (map and civ):
// until they're finished the timer shows where they are instead of Start game 1.
// Shown on Live → Match (Series card) and Live → On air (Highlights), so whoever is at
// the desk can mark games. Clips are tagged with the game that's running. Every button
// can be undone (the bar at the bottom, or Ctrl+Z); Resume / Cancel fix a game later.

import { ask } from "../lib/confirm";
import { Check, Flag, Loader2, Play, RotateCcw, ScrollText, Square, Undo2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { cancelGame, clockState, elapsed, endGame, endSeries, recordedGames, resumeGame, startGame, startSeriesClock, useSeriesClock } from "../lib/seriesClock";
import { useSeriesDraftPair, useSeriesGames } from "../lib/seriesGames";
import { draftsBlock, draftSteps } from "../lib/seriesDrafts";
import type { Series } from "../lib/series";

export function SeriesClock({ live, tc, onEnded, compact }: {
  live: Series | null;
  /** Where we are in the stream right now (OBS), stored with a start. */
  tc?: () => Promise<string | null>;
  /** Opens a game's record form: after End game, "Record game N first", and Start game N (the line-up).
   *  Without it, the form opens on Live → Match. */
  onEnded?: (seriesId: string, game: number) => void;
  compact?: boolean;
}) {
  const rows = useSeriesClock(live?.id ?? null);
  const games = useSeriesGames(live?.id ?? null);
  const steps = draftSteps(useSeriesDraftPair(live?.id ?? null));
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  if (!live) return <p className="muted xs sc-none">Put a series on the scoreboard (Live → Match) to time its games.</p>;
  const st = clockState(rows, live, recordedGames(games, live.id));
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); setErr(null);
    try { await fn(); } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };
  const where = async () => (tc ? await tc().catch(() => null) : null);
  const record = (seriesId: string, game: number) => onEnded
    ? onEnded(seriesId, game)
    : dispatchEvent(new CustomEvent("los6:go", { detail: { part: "match", record: { series: seriesId, game } } }));

  return (
    <div className={`sc${compact ? " sc-compact" : ""}`} aria-label={`${live.code} timer`}>
      <div className="sc-status">
        {st.series
          ? <span className="pill"><Flag size={12} /> {live.code} {st.series.ended_at ? "finished" : "running"} <b className="mono">{elapsed(st.series.started_at, st.series.ended_at, now)}</b></span>
          : <span className="pill pill-warn">{live.code} not started</span>}
        {st.running
          ? <span className="pill pill-live"><span className="dot dot-pulse" /> Game {st.running.game} <b className="mono">{elapsed(st.running.started_at, null, now)}</b></span>
          : st.last && <span className="muted xs">Game {st.last.game} took {elapsed(st.last.started_at, st.last.ended_at)}</span>}
      </div>
      <div className="sc-buttons">
        {!st.series && (
          <button className="btn btn-sm" disabled={busy} onClick={() => run(async () => startSeriesClock(live, await where()))}
            title="Starts by itself when the official draft is started. Use this if there's no draft.">
            <Play size={14} /> Start series
          </button>
        )}
        {st.running ? <>
          <button className="btn btn-sm btn-primary" disabled={busy} title="The game is over: stops its timer and opens its record form" onClick={() => run(async () => { const n = st.running!.game; await endGame(live, n); onEnded?.(live.id, n); })}>
            <Square size={13} fill="currentColor" /> End game {st.running.game}
          </button>
          {onEnded && <button className="btn btn-sm btn-ghost" disabled={busy} title="Record who won straight away (that ends the game's timer too)" onClick={() => onEnded(live.id, st.running!.game)}><ScrollText size={13} /> Record game {st.running.game}</button>}
          <button className="btn btn-sm btn-ghost" disabled={busy} title="The game was restarted: time it from now (its clips stay)"
            onClick={async () => (await ask(`Restart game ${st.running!.game}'s timer from now?`)) && run(async () => startGame(live, st.running!.game, await where()))}><RotateCcw size={13} /> Restart</button>
          <button className="btn btn-sm btn-ghost" disabled={busy} title="Started by mistake: remove this game's start"
            onClick={() => run(() => cancelGame(live, st.running!.game))}><X size={13} /> Cancel</button>
        </> : <>
          {st.needsRecord !== null && !st.over && !st.decided && (
            onEnded
              ? <button className="btn btn-sm btn-primary" onClick={() => onEnded(live.id, st.needsRecord!)}
                  title={`Game ${st.next} can start once game ${st.needsRecord} is in the game log`}><ScrollText size={14} /> Record game {st.needsRecord} first</button>
              : <span className="muted xs sc-wait"><ScrollText size={12} /> Record game {st.needsRecord} (Game log), then Start game {st.next} appears</span>
          )}
          {st.canStart && st.next === 1 && !st.games.length && draftsBlock(steps) ? (
            <span className="sc-drafts" title={draftsBlock(steps)!}>
              <span className="muted">Game 1 starts after the drafts:</span>
              {steps.map((d) => (
                <span key={d.kind} className={`pill${d.state === "done" ? " ok" : ""}`}>
                  {d.state === "done" ? <Check size={12} /> : d.state === "running" || d.state === "loading" ? <Loader2 size={12} className="spin" /> : null}
                  {d.kind === "maps" ? "Map draft" : "Civ draft"}: {d.state === "done" ? "done" : d.state === "running" ? `turn ${(d.at ?? 0) + 1} of ${d.of}` : d.state === "loading" ? "checking" : "not started"}
                </span>
              ))}
              {steps.some((d) => d.state === "missing") && <a className="btn btn-sm" href="/draft" target="_blank" rel="noreferrer">Open /draft</a>}
              <button className="btn btn-sm btn-ghost" disabled={busy} title="Fill in game 1's line-up now; it can start once the drafts are done" onClick={() => record(live.id, 1)}><ScrollText size={13} /> Line-up</button>
            </span>
          ) : st.canStart && (
            <button className="btn btn-sm btn-primary" disabled={busy} title={`Opens game ${st.next}'s line-up (map, civs, players): saving it starts the game`}
              onClick={() => record(live.id, st.next)}>
              <Play size={14} /> Start game {st.next}
            </button>
          )}
          {st.last && (
            <button className="btn btn-sm btn-ghost" disabled={busy} title={`Ended by mistake: game ${st.last.game} carries on`}
              onClick={() => run(() => resumeGame(live, st.last!.game))}><Undo2 size={13} /> Resume game {st.last.game}</button>
          )}
        </>}
        {(st.series || st.decided) && live.status !== "done" && !st.over && (
          <button className={`btn btn-sm ${st.decided && !st.running ? "btn-primary" : "btn-ghost"}`} disabled={busy}
            title={st.decided ? "Ends the timer and finishes the series: the standings move" : "Ends the set now (a forfeit, or it's over early): any running game ends and the series is finished at the score it has"}
            onClick={async () => (st.decided || (await ask(`End ${live.code} now at ${live.score_a}–${live.score_b}? Nobody has won yet.\n\nUse this for a forfeit or a set that ends early: any running game ends and the series is finished at this score, so the standings count it. Undo can take it back.`, { ok: "End series", danger: true })))
              && run(() => endSeries(live))}><Flag size={13} /> End series</button>
        )}
      </div>
      {err && <p className="error-text small" role="alert">{err}</p>}
    </div>
  );
}
