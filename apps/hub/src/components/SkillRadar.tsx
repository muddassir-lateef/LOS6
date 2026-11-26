// The four Crowd scouting skills as a small spider chart (a diamond: Strategy up, Economy right, Army down,
// Teamwork left), for the site's pages: the scouting results' player rows, the fantasy player cards. One
// shape per player or team in its colour, optionally the field's average as a dashed outline behind. The
// stream's own (animated, bigger) version is overlays/ScoutViz.tsx ScoutRadar.

import { SKILLS, type Skill } from "../lib/scout";
import "./skillradar.css";

const AXES: { k: Skill; dx: number; dy: number; short: string }[] = [
  { k: "strategy", dx: 0, dy: -1, short: "STR" }, { k: "macro", dx: 1, dy: 0, short: "ECO" },
  { k: "micro", dx: 0, dy: 1, short: "ARMY" }, { k: "teamwork", dx: -1, dy: 0, short: "TW" },
];
/** Ratings live between about 5 and 10: from 1 every shape looks the same, so the middle is 4.5. */
const LO = 4.5;

export type SkillValues = Partial<Record<Skill, number | string | null>>;

export function SkillRadar({ shapes, avg, size = 64, labels = size >= 160 ? "full" : "initial", className, title }: {
  shapes: { values: SkillValues; color: string; key?: string }[]; avg?: SkillValues; size?: number;
  /** at each point: the skill's name (big charts), its first letter (small ones: S E A T), or nothing */
  labels?: "full" | "initial" | "none"; className?: string; title?: string;
}) {
  const pad = labels === "full" ? 26 : labels === "initial" ? 9 : 3;
  const c = size / 2, R = size / 2 - pad;
  const at = (k: Skill, v: SkillValues) => {
    const n = Number(v[k] ?? 0);
    const a = AXES.find((x) => x.k === k)!;
    const r = (0.08 + 0.92 * (Math.max(LO, Math.min(10, n || LO)) - LO) / (10 - LO)) * R;
    return `${(c + a.dx * r).toFixed(1)},${(c + a.dy * r).toFixed(1)}`;
  };
  const poly = (v: SkillValues) => AXES.map((a) => at(a.k, v)).join(" ");
  const label = title ?? (shapes[0] ? SKILLS.map((s) => `${s.label} ${Number(shapes[0].values[s.key] ?? 0).toFixed(1)}`).join(", ") : undefined);
  return (
    <svg className={`skr ${className ?? ""}`} width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label}>
      {label && <title>{label}</title>}
      {[0.5, 1].map((f) => <polygon key={f} className="skr-ring" points={AXES.map((a) => `${c + a.dx * R * f},${c + a.dy * R * f}`).join(" ")} />)}
      {AXES.map((a) => <line key={a.k} className="skr-axis" x1={c} y1={c} x2={c + a.dx * R} y2={c + a.dy * R} />)}
      {avg && <polygon className="skr-avg" points={poly(avg)} />}
      {shapes.map((s, i) => <polygon key={s.key ?? i} className="skr-shape" points={poly(s.values)} style={{ fill: s.color, stroke: s.color }} />)}
      {labels !== "none" && AXES.map((a) => {
        const full = labels === "full";
        const off = full ? 10 : 5;
        const text = full ? SKILLS.find((s) => s.key === a.k)!.label : SKILLS.find((s) => s.key === a.k)!.label[0];
        return <text key={a.k} className={`skr-label${full ? "" : " is-initial"}`} x={c + a.dx * (R + off)} y={c + a.dy * (R + off) + (a.dy > 0 ? (full ? 12 : 7) : a.dy < 0 ? (full ? -2 : 0) : (full ? 4 : 3))}
          textAnchor={a.dx > 0 ? "start" : a.dx < 0 ? "end" : "middle"}>{text}</text>;
      })}
    </svg>
  );
}
