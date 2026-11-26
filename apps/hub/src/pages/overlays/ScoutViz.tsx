// Crowd scouting on stream (lib/roastInput.ts, lib/roastBank.ts):
//   ScoutRadar     the four skills as a diamond (Strategy up, Economy right, Army down, Teamwork left), one
//                  shape per player or team in their colour, the field's average as a dashed gold outline;
//                  the shapes grow in from the middle
//   PlayerScout    the player card's crowd block: radar, the crowd's rating and rank
//   TeamScout      a head-to-head team's crowd block: radar against the field, rating and the crowd's place
// Open layout like every board: no boxes, text with a shadow.

import { motion } from "motion/react";
import type { RoastInput } from "../../lib/roastInput";
import "./scoutviz.css";
import { SKILLS, type Skill } from "../../lib/scout";

type Shape = { values: Record<Skill, number>; color: string; key: string };
const AXES: { k: Skill; dx: number; dy: number; label: string }[] = [
  { k: "strategy", dx: 0, dy: -1, label: "STR" }, { k: "macro", dx: 1, dy: 0, label: "ECO" },
  { k: "micro", dx: 0, dy: 1, label: "ARMY" }, { k: "teamwork", dx: -1, dy: 0, label: "TW" },
];
/** The radar starts at 3, not 1: ratings live between 5 and 10, and from 1 every shape looks the same. */
const LO = 3;
const ord = (n: number) => `${n}${["th", "st", "nd", "rd"][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? "th"}`;

export function ScoutRadar({ shapes, avg, size = 220, delay = 0.3, lo = LO }: { shapes: Shape[]; avg?: Record<Skill, number>; size?: number; delay?: number; lo?: number }) {
  const c = size / 2, R = size / 2 - 26;
  const pt = (k: Skill, v: number) => { const a = AXES.find((x) => x.k === k)!; const r = (0.08 + 0.92 * (Math.max(lo, Math.min(10, v)) - lo) / (10 - lo)) * R; return `${c + a.dx * r},${c + a.dy * r}`; };
  const poly = (vals: Record<Skill, number>) => AXES.map((a) => pt(a.k, vals[a.k])).join(" ");
  return (
    <svg className="ov-radar" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
      {[0.25, 0.5, 0.75, 1].map((f) => (
        <polygon key={f} points={AXES.map((a) => `${c + a.dx * R * f},${c + a.dy * R * f}`).join(" ")} className="ov-radar-ring" />
      ))}
      {AXES.map((a) => <line key={a.k} x1={c} y1={c} x2={c + a.dx * R} y2={c + a.dy * R} className="ov-radar-axis" />)}
      {avg && <polygon points={poly(avg)} className="ov-radar-avg" />}
      {shapes.map((s, i) => (
        <motion.polygon key={s.key} points={poly(s.values)} style={{ fill: s.color, stroke: s.color, transformOrigin: `${c}px ${c}px` }} className="ov-radar-shape"
          initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: delay + i * 0.25, duration: 0.7, ease: [0.22, 1, 0.36, 1] }} />
      ))}
      {AXES.map((a) => (
        <text key={a.k} x={c + a.dx * (R + 15)} y={c + a.dy * (R + 15) + 5} textAnchor="middle" className="ov-radar-label">{a.label}</text>
      ))}
    </svg>
  );
}

const fieldAvg = (x: RoastInput) => Object.fromEntries(SKILLS.map((s) => [s.key, x.players.reduce((a, p) => a + p.sk[s.key], 0) / Math.max(1, x.players.length)])) as Record<Skill, number>;

/** The player card's crowd block. Nothing when the crowd hasn't rated them. */
export function PlayerScout({ x, name, color }: { x: RoastInput | null; name: string; color: string }) {
  const p = x?.players.find((q) => q.name.trim().toLowerCase() === name.trim().toLowerCase());
  if (!x || !p) return null;
  const order = [...x.players].sort((a, b) => b.overall - a.overall);
  const rank = order.findIndex((q) => q.name === p.name) + 1;
  return (
    <motion.div className="ov-ps" initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.25, duration: 0.5 }}>
      <div className="ov-ps-top">
        <ScoutRadar shapes={[{ key: p.name, values: p.sk, color }]} avg={fieldAvg(x)} size={210} />
        <div className="ov-ps-num">
          <small>Crowd rating</small>
          <b>{p.overall.toFixed(1)}</b>
          <span>{ord(rank)} of {order.length}</span>
          <ul>{SKILLS.map((s) => <li key={s.key}><em>{s.label}</em><i>{p.sk[s.key].toFixed(1)}</i></li>)}</ul>
        </div>
      </div>
    </motion.div>
  );
}

/** A head-to-head team's crowd block: its shape against the field, its crowd rating and place. */
export function TeamScout({ x, team, color, side }: { x: RoastInput | null; team: number; color: string; side: "a" | "b" }) {
  const t = x?.teams[team];
  if (!x || !t || !t.players.length) return null;
  return (
    <motion.div className={`bc-h2h-scout ${side}`} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.6 }}>
      <ScoutRadar shapes={[{ key: t.name, values: t.sk, color }]} avg={t.fieldSk} size={200} delay={0.8} />
      <div className="bc-h2h-scout-num">
        <small>Crowd rating</small>
        <b>{t.overall.toFixed(1)}</b>
        {t.crowdPlace && <span>the crowd's {ord(t.crowdPlace)} of {t.teams}</span>}
      </div>
    </motion.div>
  );
}

/** The versus intro: "Crowd rating 7.3 · the crowd's 2nd", under a team's name. */
export function CrowdTag({ x, team, className }: { x: RoastInput | null; team: string; className?: string }) {
  const t = x?.teams.find((q) => q.name.toLowerCase() === team.toLowerCase());
  if (!t || !t.players.length) return null;
  return (
    <motion.div className={`ov-crowdtag ${className ?? ""}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.3 }}>
      Crowd rating <b>{t.overall.toFixed(1)}</b>{t.crowdPlace ? <> · the crowd's {ord(t.crowdPlace)}</> : null}
    </motion.div>
  );
}

/** The versus intro: a player's crowd rating and their four skills as short bars (STR, ECO, ARMY, TW). */
export function CrowdSkills({ x, name, delay = 2 }: { x: RoastInput | null; name: string; delay?: number }) {
  const p = x?.players.find((q) => q.name.trim().toLowerCase() === name.trim().toLowerCase());
  if (!p) return null;
  return (
    <span className="ov-crowdsk" title="The crowd's rating">
      <b>{p.overall.toFixed(1)}</b>
      <span className="ov-crowdsk-rows">
        {AXES.map((a, i) => (
          <span key={a.k} className="ov-crowdsk-row">
            <em>{a.label}</em>
            <i><motion.i initial={{ width: 0 }} animate={{ width: `${Math.max(0, Math.min(1, (p.sk[a.k] - LO) / (10 - LO))) * 100}%` }} transition={{ delay: delay + i * 0.08, duration: 0.7 }} /></i>
            <small>{p.sk[a.k].toFixed(1)}</small>
          </span>
        ))}
      </span>
    </span>
  );
}

/** The versus intro: a team's four skills as a spider chart (the field's average dashed behind it). */
export function VsTeamRadar({ x, team, color, side }: { x: RoastInput | null; team: string; color: string; side: "a" | "b" }) {
  const t = x?.teams.find((q) => q.name.toLowerCase() === team.toLowerCase());
  if (!t || !t.players.length) return null;
  return (
    <motion.div className={`ov-vsradar ${side}`} initial={{ opacity: 0, scale: 0.85 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 1.4, duration: 0.6 }}>
      <ScoutRadar shapes={[{ key: t.name, values: t.sk, color }]} avg={t.fieldSk} size={230} delay={1.6} lo={5} />
      <small>The crowd's view · dashed: the average team</small>
    </motion.div>
  );
}

/** The versus intro: a player's crowd rating, with a thin bar under it. */
export function CrowdNum({ x, name }: { x: RoastInput | null; name: string }) {
  const p = x?.players.find((q) => q.name.trim().toLowerCase() === name.trim().toLowerCase());
  if (!p) return null;
  return (
    <span className="ov-crowdnum" title="The crowd's rating">
      <b>{p.overall.toFixed(1)}</b>
      <i><motion.i initial={{ width: 0 }} animate={{ width: `${p.overall * 10}%` }} transition={{ delay: 2, duration: 0.8 }} /></i>
    </span>
  );
}
