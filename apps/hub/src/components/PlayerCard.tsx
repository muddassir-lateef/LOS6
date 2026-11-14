// A player's card, opened by tapping their name in the app or on /casters: team, record, civs
// (with wins), flank or pocket, and series MVP titles. lib/players.ts builds it.

import { Crown, X } from "lucide-react";
import { useEffect } from "react";
import { createPortal } from "react-dom";
import { civEmblem } from "../lib/cmPresets";
import { cardLine, type PlayerCardData } from "../lib/players";
import "./player-card.css";

export function PlayerCardDialog({ card, onClose }: { card: PlayerCardData | null; onClose: () => void }) {
  useEffect(() => {
    if (!card) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [card, onClose]);
  if (!card) return null;
  const c = card;
  const rate = c.games ? Math.round((c.wins / c.games) * 100) : null;
  // rendered on the page itself, so no animated section can trap it under the bottom bar
  return createPortal(
    <div className="pc-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="pc" role="dialog" aria-label={`${c.name}'s card`} style={{ ["--c" as any]: c.color ?? "var(--accent)" }}>
        <button className="pc-close" aria-label="Close" onClick={onClose}><X size={18} /></button>
        <div className="pc-head">
          {c.photo ? <img className="pc-cut" src={c.photo} alt="" /> : c.avatar ? <img className="pc-ava" src={c.avatar} alt="" /> : <span className="pc-ava pc-ini">{c.name.slice(0, 1).toUpperCase()}</span>}
          <div>
            <h2>{c.name}</h2>
            {c.team && <span className="pc-team">{c.team}</span>}
          </div>
        </div>
        <p className="pc-line">{cardLine(c)}</p>
        <div className="pc-stats">
          <div><b>{c.games ? `${c.wins}–${c.games - c.wins}` : "—"}</b><small>Record</small></div>
          <div><b>{rate === null ? "—" : `${rate}%`}</b><small>Win rate</small></div>
          <div><b>{c.pocket || c.flank ? (c.pocket >= c.flank ? "Pocket" : "Flank") : "—"}</b><small>{c.pocket || c.flank ? `${c.pocket} pocket · ${c.flank} flank` : "Position"}</small></div>
        </div>
        {c.mvp.length > 0 && <p className="pc-mvp"><Crown size={15} /> Series MVP of <b>{c.mvp.join(", ")}</b></p>}
        {c.civs.length > 0 ? (
          <ul className="pc-civs">
            {c.civs.map((x) => (
              <li key={x.civ}>
                <img src={civEmblem(x.civ)} alt="" />
                <span>{x.civ}</span>
                <b className="mono">{x.wins}–{x.games - x.wins}</b>
              </li>
            ))}
          </ul>
        ) : <p className="pc-none">No games recorded yet.</p>}
      </div>
    </div>,
    document.body,
  );
}
