// Procedural aged paper: fine grain, blotchy ageing, worn darker edges, foxing
// spots, faint cracks and two fold creases, plus a few calligraphic flourishes.
// Generated once (seeded, so it looks the same on every visit) as SVG data URLs
// for light and dark and exposed as CSS variables (--paper-light / --paper-dark);
// the theme picks one as --paper. No texture image to download.

const W = 1600;
const H = 1000;

function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One crack: a jittery random walk that sometimes branches. */
function crack(r: () => number, x: number, y: number, angle: number, steps: number, out: string[], depth = 0) {
  let d = `M${x.toFixed(1)} ${y.toFixed(1)}`;
  for (let i = 0; i < steps; i++) {
    angle += (r() - 0.5) * 0.9;
    const len = 5 + r() * 11;
    x += Math.cos(angle) * len;
    y += Math.sin(angle) * len;
    d += `L${x.toFixed(1)} ${y.toFixed(1)}`;
    if (depth < 2 && r() < 0.07) crack(r, x, y, angle + (r() < 0.5 ? 1 : -1) * (0.6 + r() * 0.6), Math.floor(steps * 0.4), out, depth + 1);
  }
  out.push(d);
}

function paperSvg(dark: boolean, seed = 6) {
  const r = rng(seed);
  const cracks: string[] = [];
  // most damage near the edges and corners, like a handled document
  for (let i = 0; i < 14; i++) {
    const edge = Math.floor(r() * 4);
    const t = r();
    const [x, y, a] =
      edge === 0 ? [t * W, 0, Math.PI / 2] : edge === 1 ? [W, t * H, Math.PI] : edge === 2 ? [t * W, H, -Math.PI / 2] : [0, t * H, 0];
    crack(r, x, y, a + (r() - 0.5) * 1.2, 10 + Math.floor(r() * 26), cracks);
  }
  for (let i = 0; i < 4; i++) crack(r, 200 + r() * (W - 400), 150 + r() * (H - 300), r() * Math.PI * 2, 8 + Math.floor(r() * 10), cracks);
  const spots = dark
    ? ""
    : Array.from({ length: 16 }, () => `<circle cx="${(r() * W).toFixed(0)}" cy="${(r() * H).toFixed(0)}" r="${(2 + r() * 9).toFixed(1)}" fill="#8a5a2b" opacity="${(0.03 + r() * 0.07).toFixed(2)}"/>`).join("");

  const c = dark
    ? { base: "#140e0a", stain: "0 0 0 0 0.02  0 0 0 0 0.01  0 0 0 0 0  0 0 0 -1.1 0.62", grain: 0.045, edge: "#000", edgeA: 0.55, line: "#000", lineA: 0.55, hi: "#e9c78f", hiA: 0.05, fold: 0 }
    : { base: "#f8f3e9", stain: "0 0 0 0 0.55  0 0 0 0 0.38  0 0 0 0 0.18  0 0 0 -0.75 0.4", grain: 0.07, edge: "#8a5a2b", edgeA: 0.16, line: "#5a3a1c", lineA: 0.17, hi: "#fffdf7", hiA: 0.6, fold: 0.045 };

  const path = cracks.join(" ");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">
<defs>
<filter id="g" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="${seed}" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 ${dark ? 1 : 0.25}  0 0 0 0 ${dark ? 0.85 : 0.16}  0 0 0 0 ${dark ? 0.6 : 0.06}  0 0 0 ${c.grain * 9} -${c.grain * 4}"/></filter>
<filter id="s" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".0045" numOctaves="4" seed="${seed + 3}"/><feColorMatrix values="${c.stain}"/></filter>
<radialGradient id="v" cx="50%" cy="48%" r="75%"><stop offset=".55" stop-color="${c.edge}" stop-opacity="0"/><stop offset="1" stop-color="${c.edge}" stop-opacity="${c.edgeA}"/></radialGradient>
<linearGradient id="fh" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c.line}" stop-opacity="0"/><stop offset=".5" stop-color="${c.line}" stop-opacity="${c.fold}"/><stop offset=".501" stop-color="${c.hi}" stop-opacity="${c.fold * 3}"/><stop offset="1" stop-color="${c.hi}" stop-opacity="0"/></linearGradient>
</defs>
<rect width="100%" height="100%" fill="${c.base}"/>
<rect width="100%" height="100%" filter="url(#s)"/>
${spots}
<rect y="${H / 2 - 6}" width="${W}" height="12" fill="url(#fh)"/>
<path d="${path}" fill="none" stroke="${c.hi}" stroke-opacity="${c.hiA}" stroke-width="1.1" transform="translate(.8 .8)" stroke-linejoin="round"/>
<path d="${path}" fill="none" stroke="${c.line}" stroke-opacity="${c.lineA}" stroke-width=".7" stroke-linejoin="round"/>
<rect width="100%" height="100%" filter="url(#g)"/>
<rect width="100%" height="100%" fill="url(#v)"/>
</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg.replace(/\n/g, ""))}")`;
}

let installed = false;
/** Expose the generated papers as CSS variables (idempotent). */
export function installPaper() {
  if (installed || typeof document === "undefined") return;
  installed = true;
  const root = document.documentElement.style;
  root.setProperty("--paper-light", paperSvg(false));
  root.setProperty("--paper-dark", paperSvg(true));
}

const FLOURISHES: { n: number; style: React.CSSProperties }[] = [
  { n: 1, style: { top: "7%", left: "-3%", width: 340, transform: "rotate(-8deg)" } },
  { n: 4, style: { top: "38%", right: "-4%", width: 300, transform: "rotate(84deg)" } },
  { n: 6, style: { bottom: "9%", left: "6%", width: 280, transform: "rotate(4deg)" } },
  { n: 7, style: { bottom: "24%", right: "12%", width: 220, transform: "rotate(-14deg)" } },
  { n: 3, style: { top: "62%", left: "40%", width: 200, transform: "rotate(170deg)" } },
];

/** Fixed background layer: the paper plus a few faint flourishes, tinted by the theme. */
export function PaperBackdrop() {
  installPaper();
  return (
    <div className="paper" aria-hidden="true">
      {FLOURISHES.map(({ n, style }) => (
        <span key={n} className="paper-flourish" style={{ ...style, ["--m" as any]: `url(/brand/flourish-ink-${n}.svg)` }} />
      ))}
    </div>
  );
}
