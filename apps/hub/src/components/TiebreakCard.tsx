// "Tiebreaker needed" (Live → Match): once the group stage is over, teams level on every rule across the Grand Final
// cut (points, head-to-head of two, map difference, maps won) are settled by a one-game decider, played on stream.
// The crew records who won it here; it's kept on the Grand Final's row (series.tiebreak, lib/series.ts standings),
// and the Grand Final's places fill in from it. Nothing is decided by team order behind the scenes.
import { useState } from "react";
import { Swords, Undo2 } from "lucide-react";
import { ask } from "../lib/confirm";
import { offerUndo } from "../lib/undo";
import { standings, tiebreakNeeded, updateSeries, useSeries, useTeamsOrPlaceholders, type Series } from "../lib/series";

export function TiebreakCard() {
  const series = useSeries() ?? [];
  const teams = useTeamsOrPlaceholders();
  const [picked, setPicked] = useState<number[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const gf = series.find((s) => s.stage === "final");
  const need = tiebreakNeeded(series, teams.length);
  const name = (t: number) => teams[t]?.name ?? `Team ${t + 1}`;
  const save = async (next: Series["tiebreak"], text: string) => {
    if (!gf) return;
    const was = gf.tiebreak ?? null;
    setErr(null);
    try {
      await updateSeries(gf.id, { tiebreak: next });
      offerUndo(text, () => updateSeries(gf.id, { tiebreak: was }));
      setPicked([]);
    } catch (e) { setErr((e as Error).message); }
  };

  // a decider already recorded and still in use: say so, with a way to take it back
  const rec = gf?.tiebreak?.order ?? [];
  const table = standings(series, teams.length);
  const inUse = rec.length > 1 && !need && table.some((r) => rec.includes(r.team)) && !table.some((r) => r.tie && rec.includes(r.team));
  if (!need) {
    if (!inUse || !gf) return null;
    return (
      <section className="card">
        <div className="card-body row" style={{ flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          <Swords size={16} />
          <span className="small">Tiebreaker recorded: <b>{rec.map(name).join(" › ")}</b>. The Grand Final places follow it.</span>
          <button className="btn btn-sm btn-ghost" onClick={async () => (await ask("Clear the recorded tiebreaker? The Grand Final places go back to waiting for it.")) && save(null, "Tiebreaker cleared")}>
            <Undo2 size={14} /> Clear
          </button>
        </div>
      </section>
    );
  }

  // pick the decider's winners (or, when most of them go through, the ones who are out): whichever is fewer clicks
  const n = need.teams.length;
  const byWinners = need.places <= n - need.places;
  const count = byWinners ? need.places : n - need.places;
  const toggle = (t: number) => setPicked((p) => (p.includes(t) ? p.filter((x) => x !== t) : p.length < count ? [...p, t] : p));
  const commit = async () => {
    const rest = need.teams.filter((t) => !picked.includes(t));
    const order = byWinners ? [...picked, ...rest] : [...rest, ...picked];
    const through = order.slice(0, need.places).map(name).join(" and ");
    if (!(await ask(`${through} ${need.places === 1 ? "takes" : "take"} the Grand Final place${need.places === 1 ? "" : "s"}?`))) return;
    await save({ order }, `Tiebreaker: ${through} through`);
  };
  const row = table.find((r) => r.team === need.teams[0]);
  return (
    <section className="card" style={{ borderColor: "var(--warn, #d97706)" }}>
      <div className="card-head"><h2 className="card-title"><Swords size={16} /> Tiebreaker needed</h2></div>
      <div className="card-body stack">
        <p className="small">
          <b>{need.teams.map(name).join(", ")}</b> are level on everything ({row?.points} points, maps {row?.gw}–{row?.gl}
          {n === 2 ? ", and head-to-head doesn't separate them" : ""}), with <b>{need.places}</b> Grand Final place{need.places === 1 ? "" : "s"} between them.
          Play a <b>one-game decider</b> on stream, then record it here. The Grand Final stays “to be decided” until you do.
        </p>
        <p className="muted xs">{byWinners ? `Pick the ${count === 1 ? "winner" : `${count} winners`} of the decider:` : `Pick the ${count === 1 ? "team" : `${count} teams`} that went out:`}</p>
        <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
          {need.teams.map((t) => (
            <button key={t} className={`btn btn-sm toggle ${picked.includes(t) ? "btn-on" : ""}`} aria-pressed={picked.includes(t)} onClick={() => toggle(t)}>
              <span className="dot" /> {name(t)}
            </button>
          ))}
          <button className="btn btn-sm btn-primary" disabled={picked.length !== count || !gf} onClick={commit}>Record the decider</button>
        </div>
        {!gf && <span className="error-text xs">There's no Grand Final set in the schedule to keep it on.</span>}
        {err && <span className="error-text xs">{err}</span>}
      </div>
    </section>
  );
}
