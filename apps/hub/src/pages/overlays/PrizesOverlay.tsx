// /overlay/prizes: the prize ceremony on stream (scene "Prizes", its own painted background). Shows
// what the admin picks in Dashboard → Prizes (state.show.prizeStage):
//   awards: best caster, runner-up caster, coin champion, with their items;
//   draft:  the draft items; taken ones dim with who picked them; the latest pick is announced;
//   wheel:  the weighted wheel (slices sized by tickets) spinning to the server's pick, the items.

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { casterPlaces, useCasterAward, useCasterResults } from "../../lib/casterVote";
import { placements, poolUnits, unitPrize, useAwards, useLatestSpin, wheelEntries, type Award, type WheelEntry } from "../../lib/prizeCeremony";
import { prizeImage, type PrizePool } from "../../lib/prizes";
import { usePrizePools } from "../../lib/prizePools";
import { useSeries, useTeamsOrPlaceholders } from "../../lib/series";
import { useHubState } from "../../lib/state";
import { LahoreStage, sceneParam } from "./Lahore";
import { Stage } from "./Overlays";
import "./broadcast.css";

const Kicker = ({ children }: { children: React.ReactNode }) => <div className="bc-kicker"><span className="bc-rule" />{children}<span className="bc-rule r" /></div>;

export function PrizesOverlay() {
  const { state } = useHubState();
  const q = new URLSearchParams(location.search).get("stage");
  const stage = (q === "awards" || q === "draft" || q === "wheel" ? q : state.show.prizeStage) ?? "awards";
  const loaded = useAwards();
  usePrizePools(); // which item is in which pool (admins can change it live)
  const awards = loaded ?? [];
  const byUnit = new Map(awards.map((a) => [a.unit, a]));
  return (
    // its own calm background in both looks (the painted fort, dimmed), not the shared backdrop:
    // v2's busy light beams fought with the prize pictures
    <Stage solid>
      <LahoreStage scene={sceneParam("fort")} />
      <div className="pzo-shade" />
      <div className="pzo" key={stage}>
        <motion.div className="pzo-head" initial={{ opacity: 0, y: -24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
          <Kicker>League of Shaheens VI · Prize ceremony</Kicker>
          <h1 className="pzo-title">{stage === "awards" ? "The awards" : stage === "draft" ? "The prize draft" : "The prize wheel"}</h1>
        </motion.div>
        {stage === "awards" && <AwardsView byUnit={byUnit} />}
        {stage === "draft" && <DraftView byUnit={byUnit} awards={awards} loaded={loaded !== null} />}
        {stage === "wheel" && <WheelView byUnit={byUnit} awards={awards} loaded={loaded !== null} />}
      </div>
    </Stage>
  );
}

function ItemCard({ unit, award, i, big }: { unit: string; award?: Award; i: number; big?: boolean }) {
  const p = unitPrize(unit);
  if (!p) return null;
  return (
    <motion.div className={`pzo-card ${award ? "is-taken" : ""} ${big ? "big" : ""}`} initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 + i * 0.07 }}>
      <img src={prizeImage(p.slug)} alt="" />
      <b>{p.brand} {p.name}</b>
      <AnimatePresence>
        {award && <motion.span className="pzo-who" initial={{ opacity: 0, scale: 1.4 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: "spring", stiffness: 260, damping: 18 }}>{award.winner}</motion.span>}
      </AnimatePresence>
    </motion.div>
  );
}

/**
 * The latest award of a kind, announced at the bottom for a few seconds. What's there when the page
 * loads counts as old (no replay after a refresh, no dependence on the OBS PC's clock); only awards
 * made after that are announced. An undone award disappears at once.
 */
function Announce({ awards, loaded, kinds }: { awards: Award[]; loaded: boolean; kinds: PrizePool[] }) {
  const last = [...awards].filter((a) => kinds.includes(a.category)).sort((a, b) => Date.parse(b.awarded_at) - Date.parse(a.awarded_at))[0];
  const key = last?.unit ?? null;
  const [shown, setShown] = useState<Award | null>(null);
  const seen = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (!loaded) return;
    if (seen.current === undefined) { seen.current = key; return; }
    if (key === seen.current) return;
    seen.current = key;
    if (last) setShown(last);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, key]);
  useEffect(() => {
    if (!shown) return;
    const t = setTimeout(() => setShown(null), 9000);
    return () => clearTimeout(t);
  }, [shown]);
  useEffect(() => { if (shown && !awards.some((a) => a.unit === shown.unit)) setShown(null); }, [awards, shown]);
  const p = shown ? unitPrize(shown.unit) : null;
  return (
    <AnimatePresence>
      {shown && p && (
        <motion.div className="pzo-announce" initial={{ opacity: 0, y: 60 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 40 }} transition={{ type: "spring", stiffness: 200, damping: 20 }}>
          <img src={prizeImage(p.slug)} alt="" />
          <span>{shown.pick_no ? <small>Pick {shown.pick_no}</small> : null}<b>{shown.winner}</b> takes the <b className="gold-text">{p.brand} {p.name}</b></span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function AwardsView({ byUnit }: { byUnit: Map<string, Award> }) {
  const status = useCasterAward();
  const results = useCasterResults(status);
  const pl = status === "revealed" ? casterPlaces(results) : null;
  const tie = pl?.tie.length ? `${pl.tie.map((t) => t.name).join(" & ")} (tie)` : null;
  const rows: { pool: PrizePool; title: string; fallback: string | null }[] = [
    { pool: "caster", title: "Best caster", fallback: pl?.first?.name ?? (pl?.tieFor === 1 ? tie : null) },
    { pool: "caster2", title: "Runner-up caster", fallback: pl?.second?.name ?? (pl?.tie.length ? tie : null) },
    { pool: "coin", title: "Coin champion", fallback: null },
  ];
  return (
    <div className="pzo-awards">
      {rows.map((r, i) => {
        const u = poolUnits(r.pool)[0];
        if (!u) return null;
        const got = byUnit.get(u.unit);
        return (
          <motion.div key={r.pool} className="pzo-award" initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4 + i * 0.25 }}>
            <small>{r.title}</small>
            <img src={prizeImage(u.prize.slug)} alt="" />
            <span className="pzo-award-item">{u.prize.brand} {u.prize.name}</span>
            <b className={got || r.fallback ? "gold-text" : "pzo-tbc"}>{got?.winner ?? r.fallback ?? "To be revealed"}</b>
          </motion.div>
        );
      })}
    </div>
  );
}

function DraftView({ byUnit, awards, loaded }: { byUnit: Map<string, Award>; awards: Award[]; loaded: boolean }) {
  const units = poolUnits("draft");
  return (
    <>
      <div className="pzo-grid">{units.map((u, i) => <ItemCard key={u.unit} unit={u.unit} award={byUnit.get(u.unit)} i={i} />)}</div>
      <Announce awards={awards} loaded={loaded} kinds={["draft"]} />
    </>
  );
}

const SLICE = ["#8e1b1b", "#b8892e", "#5e0f12", "#d4ac5a", "#6a1214", "#9c7a2e"];

function WheelView({ byUnit, awards, loaded }: { byUnit: Map<string, Award>; awards: Award[]; loaded: boolean }) {
  const series = useSeries() ?? [];
  const teams = useTeamsOrPlaceholders();
  const spin = useLatestSpin();
  const { list } = placements(series, teams);
  const pending = spin && spin.winner_user && !awards.some((a) => a.user_id === spin.winner_user && (a.category === "wheel" || a.category === "draft"));
  // while a spin's winner hasn't chosen yet, the wheel shows the names it was spun with
  const entries: WheelEntry[] = pending ? spin!.entries : wheelEntries(list, awards);
  const total = entries.reduce((a, e) => a + e.tickets, 0) || 1;
  let acc = 0;
  const slices = entries.map((e, i) => { const from = (acc / total) * 360; acc += e.tickets; return { e, from, to: (acc / total) * 360, color: SLICE[i % SLICE.length] }; });
  // spin to the pick: a fresh spin turns the wheel several times and stops with the winner's slice under the pointer
  const [rot, setRot] = useState(0);
  const [landed, setLanded] = useState<number | null>(null);
  // the spin there when the page loads is shown where it landed; only spins after that turn the wheel
  const seen = useRef<number | null | undefined>(undefined);
  useEffect(() => {
    if (spin === undefined) return;
    const first = seen.current === undefined;
    if (!spin || spin.id === seen.current) { if (first) seen.current = spin?.id ?? null; return; }
    seen.current = spin.id;
    const s = slices.find((x) => x.e.user_id === spin.winner_user);
    if (!s) return;
    const centre = (s.from + s.to) / 2;
    const target = 360 * 7 - centre;
    if (first) { setRot(target); setLanded(spin.id); return; }
    setLanded(null);
    setRot((r) => r - (r % 360) + target + 360);
    const t = setTimeout(() => setLanded(spin.id), 7200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spin === undefined ? -1 : spin?.id ?? 0]);
  const R = 300;
  const arc = (a0: number, a1: number) => {
    const p = (a: number) => [R + R * Math.sin((a * Math.PI) / 180), R - R * Math.cos((a * Math.PI) / 180)];
    const [x0, y0] = p(a0), [x1, y1] = p(a1);
    return `M ${R} ${R} L ${x0} ${y0} A ${R} ${R} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1} Z`;
  };
  return (
    <div className="pzo-wheel-row">
      <div className="pzo-wheel">
        <span className="pzo-pointer" />
        <motion.svg viewBox={`0 0 ${R * 2} ${R * 2}`} animate={{ rotate: rot }} transition={{ duration: 7, ease: [0.15, 0.6, 0.1, 1] }}>
          {slices.length === 1 ? <circle cx={R} cy={R} r={R} fill={slices[0].color} /> : slices.map((s) => <path key={s.e.user_id} d={arc(s.from, s.to)} fill={s.color} stroke="#1a110b" strokeWidth={3} />)}
          {slices.map((s) => {
            // each name runs along its slice from the rim inward, sized to the slice (tiny slivers stay unnamed)
            const mid = (s.from + s.to) / 2, deg = s.to - s.from;
            if (deg < 7) return null;
            const size = Math.max(15, Math.min(28, deg * 0.9));
            return (
              <text key={"t" + s.e.user_id} x={R + R * 0.9} y={R} transform={`rotate(${mid - 90} ${R} ${R})`} textAnchor="end" dominantBaseline="middle"
                className="pzo-slice-name" style={{ fontSize: size }}>{s.e.name.length > 14 ? s.e.name.slice(0, 13) + "…" : s.e.name}</text>
            );
          })}
          <circle cx={R} cy={R} r={46} fill="#1a110b" stroke="#d4ac5a" strokeWidth={6} />
        </motion.svg>
        <AnimatePresence>
          {landed !== null && pending && (
            <motion.div className="pzo-landed" initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ type: "spring", stiffness: 240, damping: 16 }}>
              <small>The wheel picks</small><b className="gold-text">{spin!.winner}</b>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <div className="pzo-side">
        {poolUnits("wheel").map((u, i) => <ItemCard key={u.unit} unit={u.unit} award={byUnit.get(u.unit)} i={i} />)}
        <p className="pzo-tickets">Tickets: 4th place 3 · 5th 2 · 6th 1 · +1 per game won</p>
      </div>
      <Announce awards={awards} loaded={loaded} kinds={["wheel"]} />
    </div>
  );
}
