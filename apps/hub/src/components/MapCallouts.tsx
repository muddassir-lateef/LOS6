// The annotated map graphic (lib/mapDetails.ts): the map's picture in the middle, labels down both sides, a line from
// each label to its spot on the map. One SVG, so it's sharp on the public site and in the printed team books.
// Callout points are in % of the picture (x from the left, y from the top); a point left of the middle gets its
// label on the left, else on the right; labels are spread evenly down their side, in the order of their points.

import type { MapDetail } from "../lib/mapDetails";

const W = 1000;
const SIDE = 230; // each label column
const PAD = 14;

export function MapCallouts({ m, className, dark }: { m: MapDetail; className?: string; dark?: boolean }) {
  const imgW = W - SIDE * 2 - PAD * 2;
  const imgH = imgW / m.aspect;
  const H = Math.max(imgH, 80 * Math.max(...(["l", "r"] as const).map((s) => m.callouts.filter((c) => sideOf(c) === s).length))) + PAD * 2;
  const top = (H - imgH) / 2, left = SIDE + PAD;
  const pts = m.callouts.map((c, i) => ({ ...c, i, px: left + (c.x / 100) * imgW, py: top + (c.y / 100) * imgH, side: sideOf(c) }));
  const place = (s: "l" | "r") => {
    const col = pts.filter((p) => p.side === s).sort((a, b) => a.py - b.py);
    const gap = H / (col.length + 1);
    return col.map((p, k) => ({ ...p, ly: gap * (k + 1) }));
  };
  const placed = [...place("l"), ...place("r")];
  const ink = dark ? "#f6ecd8" : "#2b1d12", sub = dark ? "rgba(246,236,216,.7)" : "#6b5643", line = dark ? "#e3c17a" : "#8e1b1b";
  return (
    <svg className={className} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${m.name}: ${m.callouts.map((c) => `${c.label} ${c.detail ?? ""}`).join("; ")}`}>
      <image href={m.image} x={left} y={top} width={imgW} height={imgH} preserveAspectRatio="xMidYMid meet" />
      {placed.map((p) => {
        const lx = p.side === "l" ? SIDE - 6 : W - SIDE + 6;
        const elbow = p.side === "l" ? SIDE + 4 : W - SIDE - 4;
        return (
          <g key={p.i}>
            <polyline points={`${lx},${p.ly} ${elbow},${p.ly} ${p.px},${p.py}`} fill="none" stroke={line} strokeWidth={2} opacity={0.85} />
            <circle cx={p.px} cy={p.py} r={7} fill={line} stroke={dark ? "#1a0e07" : "#fff8ec"} strokeWidth={2.5} />
            <text x={p.side === "l" ? SIDE - 12 : W - SIDE + 12} y={p.ly - 4} textAnchor={p.side === "l" ? "end" : "start"} fontSize={21} fontWeight={800} fill={ink} fontFamily="var(--font-display, serif)">{p.label}</text>
            {p.detail && wrap(p.detail, 24).map((t, k) => (
              <text key={k} x={p.side === "l" ? SIDE - 12 : W - SIDE + 12} y={p.ly + 18 + k * 19} textAnchor={p.side === "l" ? "end" : "start"} fontSize={16} fill={sub} fontFamily="var(--font-body, sans-serif)">{t}</text>
            ))}
          </g>
        );
      })}
    </svg>
  );
}

const sideOf = (c: { x: number; side?: "l" | "r" }) => c.side ?? (c.x < 50 ? "l" : "r");
/** Splits a detail into lines of about `n` characters (SVG text doesn't wrap). */
function wrap(s: string, n: number) {
  const out: string[] = [];
  let cur = "";
  for (const w of s.split(" ")) { if ((cur + " " + w).trim().length > n && cur) { out.push(cur); cur = w; } else cur = (cur + " " + w).trim(); }
  if (cur) out.push(cur);
  return out.slice(0, 3);
}
