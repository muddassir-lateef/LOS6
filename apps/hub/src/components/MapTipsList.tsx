// A map's tips (lib/mapTips.ts): bold leads, who plays where as its own line, and the organisers' note under them.
// The public map page (MapDetailView) and the team books (TeamBook) both use it. `open` (the sample book): only the
// tips with these leads are readable; the rest are blurred and locked.
import type { MapDetail } from "../lib/mapDetails";
import { TIPS_NOTE } from "../lib/mapTips";

/** hide (the public site): locked tips aren't sent at all, just grey bars, so they can't be read from the page. */
export function MapTipsList({ m, className, open, hide }: { m: MapDetail; className?: string; open?: string[]; hide?: boolean }) {
  if (!m.tips.length && !m.positions) return null;
  const lock = (b: string) => (open && !open.includes(b) ? " is-locked" : "");
  return (
    <div className={`mt ${className ?? ""}${open ? " mt-sample" : ""}`}>
      <ul>
        {m.tips.map((x) => (hide && lock(x.b) ? <li key={x.b} className="mt-bar"><i /><i /></li> : <li key={x.b} className={lock(x.b)}><b>{x.b}</b> {x.t}</li>))}
        {m.positions && (hide && open ? <li className="mt-bar"><i /><i /></li> : <li className={`mt-pos${lock("Positions.")}`}><b>Positions.</b> {m.positions}</li>)}
      </ul>
      {open && <p className="bk-lockbadge">🔒 {hide ? "The rest is in the printed team book" : "Unlocked in the printed copy"}</p>}
      <p className="mt-note">{TIPS_NOTE}</p>
    </div>
  );
}
