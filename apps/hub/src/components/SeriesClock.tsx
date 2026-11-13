// The series on air's timer: Start series → Start game N / End game N → Finish series.
// Shown on Live → Match (Series card) and Live → On air (Highlights), so whoever is at
// the desk can mark games. Clips are tagged with the game that's running. Every button
// can be undone (the bar at the bottom, or Ctrl+Z); Resume / Cancel fix a game later.

import { Flag, Play, RotateCcw, Square, Undo2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { cancelGame, clockState, elapsed, endGame, resumeGame, startGame, startSeriesClock, useSeriesClock } from "../lib/seriesClock";
import type { Series } from "../lib/series";

export function SeriesClock({ live, tc, onEnded, compact }: {
  live: Series | null;
  /** Where we are in the stream right now (OBS), stored with a start. */
  tc?: () => Promise<string | null>;
  /** Called after a game is ended (e.g. open "Record game N"). */
  onEnded?: (seriesId: string, game: number) => void;
  compact?: boolean;
}) {
  const rows = useSeriesClock(live?.id ?? null);
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  if (!live) return <p className="muted xs sc-none">Put a series on the scoreboard (Live → Match) to time its games.</p>;
  const st = clockState(rows, live);
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); setErr(null);
    try { await fn(); } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };
  const where = async () => (tc ? await tc().catch(() => null) : null);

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
          <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => run(async () => { const n = st.running!.game; await endGame(live, n); onEnded?.(live.id, n); })}>
            <Square size={13} fill="currentColor" /> End game {st.running.game}
          </button>
          <button className="btn btn-sm btn-ghost" disabled={busy} title="The game was restarted: time it from now (its clips stay)"
            onClick={() => confirm(`Restart game ${st.running!.game}'s timer from now?`) && run(async () => startGame(live, st.running!.game, await where()))}><RotateCcw size={13} /> Restart</button>
          <button className="btn btn-sm btn-ghost" disabled={busy} title="Started by mistake: remove this game's start"
            onClick={() => run(() => cancelGame(live, st.running!.game))}><X size={13} /> Cancel</button>
        </> : <>
          {st.canStart && (
            <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => run(async () => startGame(live, st.next, await where()))}>
              <Play size={14} /> Start game {st.next}
            </button>
          )}
          {st.last && (
            <button className="btn btn-sm btn-ghost" disabled={busy} title={`Ended by mistake: game ${st.last.game} carries on`}
              onClick={() => run(() => resumeGame(live, st.last!.game))}><Undo2 size={13} /> Resume game {st.last.game}</button>
          )}
        </>}
      </div>
      {err && <p className="error-text small" role="alert">{err}</p>}
    </div>
  );
}
