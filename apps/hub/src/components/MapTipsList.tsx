// A map's tips (lib/mapTips.ts): bold leads, who plays where as its own line, and the organisers' note under them.
// The public map page (MapDetailView) and the team books (TeamBook) both use it.
import type { MapDetail } from "../lib/mapDetails";
import { TIPS_NOTE } from "../lib/mapTips";

export function MapTipsList({ m, className }: { m: MapDetail; className?: string }) {
  if (!m.tips.length && !m.positions) return null;
  return (
    <div className={`mt ${className ?? ""}`}>
      <ul>
        {m.tips.map((x) => <li key={x.b}><b>{x.b}</b> {x.t}</li>)}
        {m.positions && <li className="mt-pos"><b>Positions.</b> {m.positions}</li>}
      </ul>
      <p className="mt-note">{TIPS_NOTE}</p>
    </div>
  );
}
