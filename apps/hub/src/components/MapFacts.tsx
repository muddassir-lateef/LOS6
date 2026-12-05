// A map's resources (lib/mapDetails.ts) as two lists: what every player gets round their own base, and what's
// nobody's (neutral, across the map). Plain words for someone new: the main pile, the second, then the rest, each
// with how far it is (next to your TC, close, further out, far away), no tile numbers. Used by the public map page
// (MapDetailView) and the team books (TeamBook).

import { REACH_WORD, type MapDetail, type Pile, type Res } from "../lib/mapDetails";

/** "7 tiles close, inside the walls": gold and stone piles are counted in tiles (a bare number gets the word). */
const say = (p: Pile, mine: boolean) => `${p.n}${mine && /^\d+$/.test(p.n) ? " tiles" : ""} ${REACH_WORD[p.at]}${p.note ? `, ${p.note}` : ""}`;

function Line({ r }: { r: Res }) {
  const piles = r.piles ?? [];
  const main = piles.find((p) => p.role === "main"), second = piles.find((p) => p.role === "2nd");
  const rest = piles.filter((p) => !p.role);
  const ranked = !!(main || second);
  const mine = r.label === "Gold" || r.label === "Stone";
  return (
    <div>
      <dt>{r.label}</dt>
      <dd>
        {main && <span className="mf-row"><em>Main</em> {say(main, mine)}</span>}
        {second && <span className="mf-row"><em>Second</em> {say(second, mine)}</span>}
        {rest.length > 0 && <span className="mf-row">{ranked && <em>Also</em>} {rest.map((p) => say(p, mine)).join("; ")}</span>}
        {r.text && <span className="mf-row">{r.text}</span>}
      </dd>
    </div>
  );
}

/** skip: rows to leave out (the books drop the lone trees). */
export function MapFacts({ m, headClass, skip = [] }: { m: MapDetail; headClass?: string; skip?: string[] }) {
  return (
    <>
      <dl className="mf">
        <dt className={headClass}>Yours <small>every player gets this</small></dt>
        {m.yours.filter((r) => !skip.includes(r.label)).map((r) => <Line key={r.label} r={r} />)}
      </dl>
      <dl className="mf">
        <dt className={headClass}>Nobody's <small>neutral, across the map</small></dt>
        {m.neutral.filter((r) => !skip.includes(r.label)).map((r) => <Line key={r.label} r={r} />)}
      </dl>
    </>
  );
}
