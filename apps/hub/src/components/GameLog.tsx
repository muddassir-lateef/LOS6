// Live → Game log: after each game, the crew records the map, the winner and the civs
// each team played (optionally who played each civ and where: flank or pocket).
// Saving also sets the scoreboard score from the log when that series is on air.
// The Draft scene marks the maps and civs used here as played (lib/seriesGames.ts).

import { Crown, Eraser, ScrollText, Save } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { ADMIN_MAP, CIVS } from "../lib/cmPresets";
import type { LiveDraft } from "../lib/draft";
import { MAP_POOL } from "../lib/maps";
import { sideName, sideTeam, useSeries, useTeamsOrPlaceholders, type Series } from "../lib/series";
import { clearGame, saveGame, tally, useSeriesDraftPair, useSeriesGames, type GameCiv, type Position, type SeriesGame, type Side } from "../lib/seriesGames";
import type { useHubState } from "../lib/state";

type Hub = ReturnType<typeof useHubState>;
const PER_TEAM = 3;

/** The draft's picks for one side (host = Team A). */
const draftPicks = (d: LiveDraft | null, side: Side) =>
  (d?.entries ?? []).filter((e) => (e.side === "host" ? "a" : "b") === side && (e.action === "pick" || e.action === "steal")).map((e) => e.name);

export function GameLog({ hub }: { hub: Hub }) {
  const series = useSeries();
  const teams = useTeamsOrPlaceholders();
  const live = series?.find((s) => s.status === "live") ?? null;
  const [pick, setPick] = useState<string | null>(null);
  const sel = series?.find((s) => s.id === pick) ?? live ?? series?.find((s) => s.status === "upcoming") ?? null;
  const games = useSeriesGames(sel?.id ?? null);
  const pair = useSeriesDraftPair(sel?.id ?? null);
  const [open, setOpen] = useState<number | null>(null);
  useEffect(() => setOpen(null), [sel?.id]);

  if (!series || !sel) return null;
  const mine = (games ?? []).filter((g) => g.series_id === sel.id);
  const t = tally(mine);
  const names = { a: sideName(sel, "a", series, teams), b: sideName(sel, "b", series, teams) };
  const roster = (side: Side) => {
    const i = sideTeam(sel, side, series, teams.length);
    return i === null ? [] : teams[i]?.players.map((p) => p.name) ?? [];
  };
  const next = Math.min(sel.best_of, mine.filter((g) => g.winner).reduce((n, g) => Math.max(n, g.game), 0) + 1);

  return (
    <section className="card" aria-labelledby="gl-title">
      <div className="card-head">
        <h2 className="card-title" id="gl-title"><ScrollText size={16} /> Game log</h2>
        <label className="sr-only" htmlFor="gl-series">Series</label>
        <select id="gl-series" className="select gl-series" value={sel.id} onChange={(e) => setPick(e.target.value)}>
          {series.map((s) => <option key={s.id} value={s.id}>{s.label}: {sideName(s, "a", series, teams)} vs {sideName(s, "b", series, teams)}{s.status === "live" ? " (on air)" : s.status === "done" ? " (finished)" : ""}</option>)}
        </select>
        <span className="pill mono">{t.a}–{t.b}</span>
      </div>
      <div className="card-body stack">
        <p className="muted xs">
          After each game: the map, who won, and each team’s civs. Who played which civ and where (flank or pocket) is optional.
          The Draft scene marks these maps and civs as played. Saving also sets the scoreboard score when this series is on air.
        </p>
        <ol className="gl-list">
          {Array.from({ length: sel.best_of }, (_, i) => {
            const n = i + 1;
            const g = mine.find((x) => x.game === n) ?? null;
            const isOpen = open === n;
            return (
              <li key={n} className={`gl-game${isOpen ? " is-open" : ""}${g?.winner ? " is-done" : ""}`}>
                <button className="gl-row" onClick={() => setOpen(isOpen ? null : n)} aria-expanded={isOpen}>
                  <b className="mono">G{n}</b>
                  <span>{g?.map ?? (n === 1 ? `${ADMIN_MAP} (admin pick)` : "Map not set")}</span>
                  <span className="gl-res">{g?.winner ? <><Crown size={14} /> {names[g.winner]}</> : n === next ? "Up next" : ""}</span>
                  <span className="gl-civs muted xs">{g?.civs.length ? `${g.civs.filter((c) => c.side === "a").map((c) => c.civ).join(", ")} vs ${g.civs.filter((c) => c.side === "b").map((c) => c.civ).join(", ")}` : ""}</span>
                  <span className="btn btn-sm">{isOpen ? "Close" : g ? "Edit" : "Record"}</span>
                </button>
                {isOpen && (
                  <GameEditor key={`${sel.id}-${n}`} s={sel} n={n} g={g} names={names} roster={roster}
                    maps={[...draftPicks(pair.maps, "a"), ...draftPicks(pair.maps, "b")]} civPicks={{ a: draftPicks(pair.civs, "a"), b: draftPicks(pair.civs, "b") }}
                    onAir={live?.id === sel.id} others={mine.filter((x) => x.game !== n)} hub={hub} onDone={() => setOpen(null)} />
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}

function GameEditor({ s, n, g, names, roster, maps, civPicks, onAir, others, hub, onDone }: {
  s: Series; n: number; g: SeriesGame | null; names: Record<Side, string>; roster: (side: Side) => string[];
  maps: string[]; civPicks: Record<Side, string[]>; onAir: boolean; others: SeriesGame[]; hub: Hub; onDone: () => void;
}) {
  const blank = (side: Side): GameCiv[] => Array.from({ length: PER_TEAM }, (_, i) => ({ side, civ: civPicks[side][i] ?? "", player: null, position: null }));
  const fromSaved = (side: Side): GameCiv[] => {
    const have = g?.civs.filter((c) => c.side === side) ?? [];
    return have.length ? [...have, ...blank(side)].slice(0, Math.max(PER_TEAM, have.length)).map((c, i) => (i < have.length ? c : { ...c, civ: "" })) : blank(side);
  };
  const [map, setMap] = useState(g?.map ?? (n === 1 ? ADMIN_MAP : ""));
  const [winner, setWinner] = useState<Side | null>(g?.winner ?? null);
  const [civs, setCivs] = useState<Record<Side, GameCiv[]>>({ a: fromSaved("a"), b: fromSaved("b") });
  const [score, setScore] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const used = useMemo(() => new Set([...civs.a, ...civs.b].map((c) => c.civ).filter(Boolean)), [civs]);

  const set = (side: Side, i: number, patch: Partial<GameCiv>) => setCivs((c) => ({ ...c, [side]: c[side].map((x, j) => (j === i ? { ...x, ...patch } : x)) }));

  const save = async () => {
    setBusy(true); setErr(null);
    try {
      const row = { series_id: s.id, game: n, map: map || null, winner, civs: [...civs.a, ...civs.b] };
      await saveGame(row);
      if (onAir && score) {
        const t = tally([...others, { ...row, updated_at: "" }]);
        hub.patch({ scoreboard: { scoreA: t.a, scoreB: t.b } });
      }
      onDone();
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };
  const clear = async () => {
    if (!confirm(`Clear what’s recorded for game ${n}?`)) return;
    setBusy(true);
    try { await clearGame(s.id, n); onDone(); } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };

  const drafted = [...new Set(maps)];
  return (
    <div className="gl-edit">
      <div className="gl-top">
        <label className="field">Map
          <select className="select" value={map} onChange={(e) => setMap(e.target.value)}>
            <option value="">Not set yet</option>
            <option value={ADMIN_MAP}>{ADMIN_MAP} (admin pick)</option>
            {drafted.length > 0 && <optgroup label="Drafted for this series">{drafted.map((m) => <option key={m} value={m}>{m}</option>)}</optgroup>}
            <optgroup label="All maps">{MAP_POOL.filter((m) => m.name !== ADMIN_MAP && !drafted.includes(m.name)).map((m) => <option key={m.slug} value={m.name}>{m.name}</option>)}</optgroup>
          </select>
        </label>
        <div className="field">Who won
          <div className="seg gl-winner" role="group" aria-label="Who won">
            {(["a", "b"] as const).map((x) => <button key={x} type="button" aria-pressed={winner === x} onClick={() => setWinner(x)}><Crown size={13} /> {names[x]}</button>)}
            <button type="button" aria-pressed={winner === null} onClick={() => setWinner(null)}>Not finished</button>
          </div>
        </div>
      </div>

      <div className="gl-teams">
        {(["a", "b"] as const).map((side) => (
          <fieldset key={side} className="gl-team">
            <legend>{names[side]} {winner === side && <Crown size={13} />}</legend>
            {civs[side].map((c, i) => (
              <div key={i} className="gl-civ">
                <label className="sr-only" htmlFor={`gl-${side}-${i}-civ`}>Civ {i + 1}</label>
                <select id={`gl-${side}-${i}-civ`} className="select" value={c.civ} onChange={(e) => set(side, i, { civ: e.target.value })}>
                  <option value="">Civ…</option>
                  {civPicks[side].length > 0 && <optgroup label="Their picks">{civPicks[side].map((x) => <option key={x} value={x}>{x}</option>)}</optgroup>}
                  <optgroup label="All civs">{CIVS.filter((x) => !civPicks[side].includes(x)).map((x) => <option key={x} value={x} disabled={used.has(x) && x !== c.civ}>{x}</option>)}</optgroup>
                </select>
                <label className="sr-only" htmlFor={`gl-${side}-${i}-p`}>Played by (optional)</label>
                <select id={`gl-${side}-${i}-p`} className="select" value={c.player ?? ""} onChange={(e) => set(side, i, { player: e.target.value || null })}>
                  <option value="">Player (optional)</option>
                  {roster(side).map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
                <label className="sr-only" htmlFor={`gl-${side}-${i}-pos`}>Position (optional)</label>
                <select id={`gl-${side}-${i}-pos`} className="select" value={c.position ?? ""} onChange={(e) => set(side, i, { position: (e.target.value || null) as Position | null })}>
                  <option value="">Position</option>
                  <option value="flank">Flank</option>
                  <option value="pocket">Pocket</option>
                </select>
              </div>
            ))}
          </fieldset>
        ))}
      </div>

      {err && <p className="error-text small" role="alert">{err}</p>}
      <div className="row gl-actions">
        {onAir && <label className="row small"><input type="checkbox" checked={score} onChange={(e) => setScore(e.target.checked)} /> Set the scoreboard from the log</label>}
        <span className="grow" />
        {g && <button className="btn btn-sm btn-ghost" onClick={clear} disabled={busy}><Eraser size={14} /> Clear</button>}
        <button className="btn btn-primary" onClick={save} disabled={busy}><Save size={15} /> {busy ? "Saving…" : `Save game ${n}`}</button>
      </div>
    </div>
  );
}
