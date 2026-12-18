// Camera sources in OBS (lib/cameras.ts viewUrl):
//   /overlay/cam?mock=wallA&label=…&v=<VDO.Ninja view link>
//       the camera's VDO.Ninja feed on top (with a transparent background), and under it a drawn, gently moving
//       picture of what that camera should see from where the floor plan puts it (lib/venue.ts). So a camera
//       that isn't sending yet still shows something sensible, and the whole show can be tried without any
//       hardware (test cameras have no v= at all). ?tag=0 hides the small "Sample view" tag.
//   /overlay/joincam?l=<cam page>&r=<cam page>&f=3
//       two cameras side by side at full size (the source is 3840 x 1080: two 1920 x 1080 pictures, nothing cut),
//       with a soft warm glow and a touch of blur over the join, f% of the width wide, so it isn't a sharp cut.
import { useEffect, useState } from "react";
import { useHubState } from "../../lib/state";
import { useCabinSwap } from "../../lib/cabinSwap";
import "./mockcam.css";

/** A camera page: the live feed over its sample picture. */
export function CamOverlay() {
  const q = new URLSearchParams(location.search);
  const v = q.get("v");
  const [live, setLive] = useState(false);
  // VDO.Ninja tells the page that holds it when video arrives or goes (its iframe API): the sample picture
  // stops moving under a live feed, so it costs OBS nothing while the camera works
  useEffect(() => {
    if (!v) return;
    const on = (e: MessageEvent) => {
      if (!/vdo\.ninja$/.test(new URL(e.origin).hostname)) return;
      const d = e.data as { action?: string; value?: unknown } | null;
      if (!d || typeof d !== "object") return;
      if (d.action === "new-view-connection" || d.action === "view-connection") setLive(d.value !== false);
      if (d.action === "end-view-connection" || d.action === "push-connection" && d.value === false) setLive(false);
    };
    addEventListener("message", on);
    return () => removeEventListener("message", on);
  }, [v]);
  return (
    <div className="mc-root">
      <MockScene kind={q.get("mock") ?? "generic"} label={q.get("label") ?? ""} tag={q.get("tag") !== "0" && !live} still={live} />
      {v && <iframe className="mc-feed" src={v.includes("transparent") ? v : `${v}&transparent`} allow="autoplay; camera; microphone" title="camera" />}
    </div>
  );
}

/** Two camera pages side by side at full size, a soft glow where they meet. */
export function JoinCamOverlay() {
  const q = new URLSearchParams(location.search);
  const l = q.get("l"), r = q.get("r");
  const f = Math.max(0, Math.min(15, Number(q.get("f") ?? 3)));
  // the glow's colour and strength (a hex colour, 0–1)
  const gc = /^#[0-9a-f]{6}$/i.test(q.get("gc") ?? "") ? q.get("gc")! : "#f0be6e";
  const gs = Math.max(0, Math.min(1, Number(q.get("gs") ?? 0.22)));
  const rgba = `rgba(${parseInt(gc.slice(1, 3), 16)}, ${parseInt(gc.slice(3, 5), 16)}, ${parseInt(gc.slice(5, 7), 16)}, ${gs})`;
  // teams in swapped cabins (lib/cabinSwap.ts): the halves trade places so Team A stays on the left, and the mirror
  // flips too (each wall cam sees the glass on its own side, so swapped halves only meet at the glass unmirrored).
  // Done in CSS: the two cameras keep playing, nothing reloads.
  const swapped = useCabinSwap();
  const mirror = (q.get("m") === "1") !== swapped;
  return (
    <div className={`mc-root mc-join${mirror ? " mc-mirror" : ""}${swapped ? " mc-swap" : ""}`} style={{ ["--f" as any]: `${f}vw`, ["--gc" as any]: rgba }}>
      <div className="mc-half mc-left">{l && <iframe src={l} title="left camera" allow="autoplay" />}</div>
      <div className="mc-half mc-right">{r && <iframe src={r} title="right camera" allow="autoplay" />}</div>
      {f > 0 && <div className="mc-seam" />}
    </div>
  );
}

// ---------------------------------------------------------------- the sample pictures (1920 x 1080)

const W = 1920, H = 1080;
type Team = { c: string; other: string };

/** The picture for a camera position: wallA/B, backA/B, seatA1…B3, casters, crowd, roaming, room3, else a plain card. */
export function MockScene({ kind, label, tag, still }: { kind: string; label: string; tag: boolean; still?: boolean }) {
  const { state } = useHubState();
  const s = state.scoreboard;
  const team = (t: "A" | "B"): Team => ({ c: t === "A" ? s.colorA || "#2563eb" : s.colorB || "#dc2626", other: t === "A" ? s.colorB || "#dc2626" : s.colorA || "#2563eb" });
  const k = kind.toLowerCase();
  const t: "A" | "B" = /b\d?$/.test(k) ? "B" : "A";
  const scene = k.startsWith("wall") ? <WallScene team={team(t)} mirror={t === "B"} />
    : k.startsWith("back") ? <BackScene team={team(t)} />
    : k.startsWith("seat") ? <SeatScene team={team(t)} seed={Number(k.slice(-1)) || 1} />
    : k === "casters" ? <CastersScene />
    : k === "crowd" ? <CrowdScene />
    : k === "roaming" ? <InterviewScene />
    : k === "room3" ? <Room3Scene />
    : <GenericScene />;
  return (
    <div className={`mc-scene${still ? " is-still" : ""}`}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" className="mc-svg" aria-hidden>
        <defs>
          <radialGradient id="mc-vig" cx="50%" cy="50%" r="75%"><stop offset="60%" stopColor="#000" stopOpacity="0" /><stop offset="100%" stopColor="#000" stopOpacity=".55" /></radialGradient>
          <linearGradient id="mc-screen" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#9bd36b" /><stop offset=".55" stopColor="#4f8a3a" /><stop offset="1" stopColor="#2f5a25" /></linearGradient>
          <filter id="mc-soft"><feGaussianBlur stdDeviation="18" /></filter>
          <filter id="mc-softer"><feGaussianBlur stdDeviation="40" /></filter>
        </defs>
        {scene}
        <rect width={W} height={H} fill="url(#mc-vig)" />
      </svg>
      <div className="mc-grain" />
      {tag && label && <div className="mc-tag"><i /> Sample view · {label}</div>}
    </div>
  );
}

/** Someone sitting side-on (facing right), lit by the screen in front of them. */
function SidePlayer({ x, y, s, c, delay }: { x: number; y: number; s: number; c: string; delay: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      {/* chair */}
      <path d="M-70 40 L-60 -150 Q-58 -170 -40 -168 L-30 -165 L-36 40 Z" fill="#1a1716" />
      <rect x="-80" y="40" width="110" height="22" rx="8" fill="#141110" />
      <rect x="-30" y="60" width="10" height="70" fill="#0f0d0c" />
      <g className="mc-bob" style={{ animationDelay: `${delay}s` }}>
        {/* back and shoulders, in the team's shirt */}
        <path d="M-50 40 Q-58 -60 -30 -120 Q-5 -150 30 -128 Q52 -100 50 -40 L56 40 Z" fill={c} opacity=".85" />
        <path d="M-50 40 Q-58 -60 -30 -120 Q-5 -150 30 -128 Q52 -100 50 -40 L56 40 Z" fill="#000" opacity=".35" />
        {/* arm to the desk */}
        <path d="M20 -90 Q70 -60 110 -40 L112 -26 Q66 -40 14 -62 Z" fill={c} opacity=".75" />
        {/* head with headset */}
        <ellipse cx="18" cy="-178" rx="38" ry="44" fill="#2a1f1a" />
        <ellipse cx="34" cy="-176" rx="20" ry="36" fill="#f1d6b8" opacity=".22" />
        <path d="M-18 -196 Q12 -238 52 -200" fill="none" stroke="#0b0b0b" strokeWidth="9" />
        <ellipse cx="2" cy="-174" rx="11" ry="16" fill="#0b0b0b" />
        <path d="M54 -188 Q66 -176 56 -166" fill="#2a1f1a" />
      </g>
    </g>
  );
}

/** A screen seen from the side: a thin bright slab, flickering with the game. */
function SideScreen({ x, y, s, delay }: { x: number; y: number; s: number; delay: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <g opacity=".14"><ellipse cx="-60" cy="-80" rx="90" ry="80" fill="#bfe6a3" filter="url(#mc-soft)" className="mc-flick" style={{ animationDelay: `${delay}s` }} /></g>
      <rect x="-6" y="-150" width="12" height="120" rx="3" fill="#dff4cf" className="mc-flick" style={{ animationDelay: `${delay}s` }} />
      <rect x="-3" y="-30" width="6" height="40" fill="#222" />
    </g>
  );
}

/**
 * A wall cam: in the cabin's door-end corner, tight against the glass and looking along it. A camera in the
 * glass's own plane sees the glass as a line through the vanishing point, so it's aimed to put that line on
 * the picture's right edge (Cabin B: mirrored, the left edge): the cabin fills the picture, its desk row
 * running along the glass into the distance. Two of them joined at the glass read as one camera looking
 * down the middle, Team A on the left, Team B on the right.
 */
function WallScene({ team, mirror }: { team: Team; mirror: boolean }) {
  const vp = { x: W, y: 470 };
  const far = { l: 1560, t: 330, b: 610 }; // the far wall, ending at the glass
  const at = (x: number, y: number, d: number) => ({ x: x + (vp.x - x) * d, y: y + (vp.y - y) * d, s: 1 - d });
  const seats = [0.66, 0.44, 0.2]; // far to near
  const desk = (d: number) => at(1260, 905, d), deskG = (d: number) => at(W, 905, d), deskF = (d: number) => at(1260, 960, d);
  return (
    <g transform={mirror ? `translate(${W} 0) scale(-1 1)` : undefined}>
      <rect width={W} height={H} fill="#16120f" />
      {/* ceiling and its light strips, running toward the far wall */}
      <polygon points={`0,0 ${W},0 ${W},${far.t} ${far.l},${far.t}`} fill="#1d1916" />
      {[0.1, 0.35, 0.6].map((d) => { const p = at(500, 70, d), q = at(1300, 40, d); return <polygon key={d} points={`${p.x},${p.y} ${q.x},${q.y} ${q.x},${q.y + 16 * q.s} ${p.x},${p.y + 16 * p.s}`} fill="#fff6dd" opacity=".5" />; })}
      {/* the far wall with the team's neon line */}
      <rect x={far.l} y={far.t} width={W - far.l} height={far.b - far.t} fill="#221c18" />
      <rect x={far.l + 16} y={far.t + 60} width={W - far.l - 16} height="5" fill={team.c} className="mc-neon" />
      {/* the side wall (away from the glass), its neon running into the distance */}
      <polygon points={`0,0 ${far.l},${far.t} ${far.l},${far.b} 0,${H}`} fill="#1b1613" />
      <polygon points={`0,210 ${far.l},${far.t + 60} ${far.l},${far.t + 65} 0,222`} fill={team.c} className="mc-neon" />
      <g opacity=".22"><polygon points={`0,196 ${far.l},${far.t + 56} ${far.l},${far.t + 70} 0,240`} fill={team.c} filter="url(#mc-soft)" /></g>
      {/* floor */}
      <polygon points={`0,${H} ${far.l},${far.b} ${W},${far.b} ${W},${H}`} fill="#231d19" />
      {/* the desk along the glass: its top, then its front */}
      <polygon points={`${desk(0).x},${desk(0).y} ${deskG(0).x},${deskG(0).y} ${deskG(0.8).x},${deskG(0.8).y} ${desk(0.8).x},${desk(0.8).y}`} fill="#2f2823" />
      <polygon points={`${desk(0).x},${desk(0).y} ${desk(0.8).x},${desk(0.8).y} ${deskF(0.8).x},${deskF(0.8).y} ${deskF(0).x},${H}`} fill="#120f0d" />
      {/* the glass: a bright line on the edge, a few reflections just inside it */}
      <rect x={W - 6} y="0" width="6" height={H} fill="#9fb4bf" opacity=".55" />
      {[0, 1].map((i) => <polygon key={i} points={`${W - 120 - i * 90},0 ${W - 90 - i * 90},0 ${W - 40},${H * 0.6} ${W - 52},${H * 0.6}`} fill="#fff" opacity=".035" />)}
      {/* the three players, far to near, facing the glass with their screens in front of them */}
      {seats.map((d, i) => {
        const p = at(1300, 960, d);
        const m = at(1700, 905, d);
        return (
          <g key={d}>
            <SideScreen x={m.x} y={m.y} s={p.s} delay={i * 0.7} />
            <SidePlayer x={p.x} y={p.y} s={p.s * 1.25} c={team.c} delay={i * 1.3} />
          </g>
        );
      })}
    </g>
  );
}

/** A back cam: on the cabin's back wall at head height, behind the players, the glass and the other team beyond. */
function BackScene({ team }: { team: Team }) {
  const xs = [520, 960, 1400];
  return (
    <g>
      <rect width={W} height={H} fill="#17130f" />
      {/* the glass across the far side, the other cabin behind it */}
      <rect x="120" y="170" width="1680" height="470" fill="#0d1317" />
      <rect x="120" y="230" width="1680" height="8" fill={team.other} opacity=".55" />
      {[420, 860, 1300, 1600].map((x, i) => <g key={x} opacity=".32"><ellipse cx={x} cy={470} rx="34" ry="40" fill="#000" /><rect x={x - 55} y={505} width="110" height="140" rx="34" fill={team.other} /><rect x={x - 70} y={420 - (i % 2) * 6} width="140" height="80" fill="#bfe6a3" opacity=".25" /></g>)}
      <rect x="120" y="170" width="1680" height="470" fill="#a9cfe0" opacity=".07" />
      <rect x="120" y="170" width="1680" height="470" fill="none" stroke="#5d6c74" strokeWidth="4" />
      {/* side walls and floor */}
      <polygon points={`0,0 120,170 120,640 0,${H}`} fill="#1c1713" />
      <polygon points={`${W},0 1800,170 1800,640 ${W},${H}`} fill="#1c1713" />
      <polygon points={`0,${H} 120,640 1800,640 ${W},${H}`} fill="#241e19" />
      <polygon points="0,120 120,250 120,258 0,132" fill={team.c} className="mc-neon" />
      <polygon points={`${W},120 1800,250 1800,258 ${W},132`} fill={team.c} className="mc-neon" />
      {/* the desk */}
      <rect x="160" y="640" width="1600" height="40" fill="#2e2722" />
      <rect x="160" y="680" width="1600" height="30" fill="#110e0c" />
      {xs.map((x, i) => (
        <g key={x}>
          {/* the screen: a game map with moving units */}
          <rect x={x - 190} y="420" width="380" height="220" rx="8" fill="#0b0b0b" />
          <rect x={x - 178} y="432" width="356" height="196" fill="url(#mc-screen)" className="mc-flick" style={{ animationDelay: `${i * 0.5}s` }} />
          <polygon points={`${x - 60},${610} ${x + 40},${560} ${x + 150},${610} ${x + 40},${622}`} fill="#1d3b18" opacity=".7" />
          {[0, 1, 2, 3].map((j) => <circle key={j} cx={x - 120 + j * 70} cy={500 + (j % 2) * 40} r="6" fill={j % 2 ? team.c : team.other} className="mc-unit" style={{ animationDelay: `${j * 0.9 + i}s` }} />)}
          <ellipse cx={x} cy="560" rx="260" ry="160" fill="#bfe6a3" opacity=".1" filter="url(#mc-soft)" />
          {/* the player from behind: chair back, shoulders, head with headset */}
          <g className="mc-bob" style={{ animationDelay: `${i * 1.1}s` }}>
            <rect x={x - 120} y="760" width="240" height="320" rx="60" fill="#121010" />
            <path d={`M${x - 150} ${H} Q${x - 150} 790 ${x - 70} 760 Q${x} 730 ${x + 70} 760 Q${x + 150} 790 ${x + 150} ${H} Z`} fill={team.c} opacity=".8" />
            <path d={`M${x - 150} ${H} Q${x - 150} 790 ${x - 70} 760 Q${x} 730 ${x + 70} 760 Q${x + 150} 790 ${x + 150} ${H} Z`} fill="#000" opacity=".4" />
            <ellipse cx={x} cy="690" rx="62" ry="72" fill="#120d0a" />
            <path d={`M${x - 64} 680 Q${x} 600 ${x + 64} 680`} fill="none" stroke="#050505" strokeWidth="12" />
            <rect x={x - 76} y="670" width="20" height="44" rx="8" fill="#050505" /><rect x={x + 56} y="670" width="20" height="44" rx="8" fill="#050505" />
          </g>
        </g>
      ))}
    </g>
  );
}

/** A seat webcam on the monitor: the player face-on, lit by the game. */
function SeatScene({ team, seed }: { team: Team; seed: number }) {
  const hue = ["#9fe07a", "#7ac6e0", "#e0c27a"][seed % 3];
  return (
    <g>
      <rect width={W} height={H} fill="#120f0d" />
      {/* the glass behind, the other team blurred through it */}
      <rect width={W} height="640" fill="#0d1216" />
      {[300, 760, 1240, 1660].map((x, i) => <circle key={x} cx={x} cy={300 + (i % 2) * 60} r={70 + (i % 3) * 20} fill={i % 2 ? team.other : "#f0d48f"} opacity=".18" filter="url(#mc-softer)" />)}
      <rect y="150" width={W} height="10" fill={team.other} opacity=".35" filter="url(#mc-soft)" />
      {/* chair back */}
      <path d="M560 1080 L600 380 Q610 330 660 326 L1260 326 Q1310 330 1320 380 L1360 1080 Z" fill="#191514" />
      <g className="mc-sway">
        {/* shoulders, shirt */}
        <path d="M360 1080 Q380 780 640 720 Q760 690 960 690 Q1160 690 1280 720 Q1540 780 1560 1080 Z" fill={team.c} />
        <path d="M360 1080 Q380 780 640 720 Q760 690 960 690 Q1160 690 1280 720 Q1540 780 1560 1080 Z" fill="#000" opacity=".3" />
        <path d="M860 700 Q960 790 1060 700" fill="none" stroke="#000" strokeWidth="18" opacity=".25" />
        {/* neck and head */}
        <rect x="900" y="590" width="120" height="130" rx="40" fill="#5a3f2f" />
        <ellipse cx="960" cy="470" rx="150" ry="182" fill="#6b4a37" />
        <ellipse cx="960" cy="380" rx="156" ry="110" fill="#1a1210" />
        {/* the game's light on the face */}
        <g opacity=".16"><ellipse cx="960" cy="500" rx="150" ry="170" fill={hue} className="mc-flick" /></g>
        <ellipse cx="905" cy="500" rx="18" ry="9" fill="#1b1310" /><ellipse cx="1015" cy="500" rx="18" ry="9" fill="#1b1310" />
        <ellipse cx="905" cy="498" rx="5" ry="4" fill={hue} opacity=".8" /><ellipse cx="1015" cy="498" rx="5" ry="4" fill={hue} opacity=".8" />
        <path d="M925 590 Q960 605 995 590" fill="none" stroke="#3a2419" strokeWidth="6" strokeLinecap="round" />
        {/* headset and its mic */}
        <path d="M790 470 Q790 250 960 250 Q1130 250 1130 470" fill="none" stroke="#0a0a0a" strokeWidth="26" />
        <rect x="764" y="430" width="56" height="120" rx="24" fill="#0a0a0a" /><rect x="1100" y="430" width="56" height="120" rx="24" fill="#0a0a0a" />
        <path d="M800 540 Q820 640 900 622" fill="none" stroke="#0a0a0a" strokeWidth="10" strokeLinecap="round" />
        <circle cx="904" cy="620" r="12" fill="#222" />
      </g>
      {/* the monitor's glow from below the camera */}
      <g opacity=".05"><rect y="880" width={W} height="200" fill={hue} className="mc-flick" /></g>
    </g>
  );
}

/** The casters' camera: chest-up, the neon line across the top third. */
function CastersScene() {
  return (
    <g>
      <rect width={W} height={H} fill="#140f15" />
      <rect y="300" width={W} height="10" fill="#c084fc" className="mc-neon" />
      <rect y="290" width={W} height="30" fill="#c084fc" opacity=".25" filter="url(#mc-soft)" />
      <text x="960" y="230" textAnchor="middle" fontFamily="Cinzel, serif" fontSize="96" fontWeight="800" fill="#f0d48f" opacity=".12">LOS6</text>
      {[640, 1280].map((x, i) => (
        <g key={x} className={i ? "mc-talk" : "mc-sway"}>
          <path d={`M${x - 300} 1080 Q${x - 280} 760 ${x - 110} 720 Q${x} 700 ${x + 110} 720 Q${x + 280} 760 ${x + 300} 1080 Z`} fill={i ? "#2b2440" : "#3a2622"} />
          <rect x={x - 55} y="610" width="110" height="120" rx="40" fill="#5a3f2f" />
          <ellipse cx={x} cy="500" rx="130" ry="160" fill="#6b4a37" />
          <ellipse cx={x} cy="420" rx="134" ry="96" fill="#1a1210" />
          <ellipse cx={x - 45} cy="520" rx="14" ry="7" fill="#1b1310" /><ellipse cx={x + 45} cy="520" rx="14" ry="7" fill="#1b1310" />
          <path d={`M${x - 30} 600 Q${x} 612 ${x + 30} 600`} fill="none" stroke="#3a2419" strokeWidth="6" strokeLinecap="round" />
          {/* desk mic on its arm */}
          <path d={`M${x + (i ? -260 : 260)} 1080 L${x + (i ? -170 : 170)} 760 L${x + (i ? -70 : 70)} 650`} fill="none" stroke="#1a1a1a" strokeWidth="14" />
          <rect x={x + (i ? -100 : 40)} y="610" width="60" height="110" rx="26" fill="#111" />
        </g>
      ))}
      <rect y="960" width={W} height="120" fill="#0c090b" />
      <rect y="958" width={W} height="4" fill="#f0d48f" opacity=".4" />
    </g>
  );
}

/** The crowd Insta360: high in the corner by TV 3, over the sofas, lit by the screens. */
function CrowdScene() {
  const rows = [{ y: 520, s: 0.7 }, { y: 700, s: 0.85 }, { y: 900, s: 1 }];
  return (
    <g>
      <rect width={W} height={H} fill="#1a1510" />
      <polygon points={`0,0 ${W},0 ${W},300 0,420`} fill="#211b15" />
      {/* the TV wall's glow from the left */}
      <g opacity=".1"><ellipse cx="0" cy="300" rx="600" ry="380" fill="#7ac6e0" filter="url(#mc-softer)" className="mc-flick" /></g>
      {rows.map((r, ri) => (
        <g key={r.y}>
          <rect x={260 - ri * 60} y={r.y} width={1400 + ri * 120} height={120 * r.s} rx={30} fill="#3b2b22" />
          <rect x={260 - ri * 60} y={r.y - 50 * r.s} width={1400 + ri * 120} height={60 * r.s} rx={24} fill="#4a372b" />
          {Array.from({ length: 6 + ri }, (_, i) => {
            const x = 360 - ri * 60 + i * ((1300 + ri * 120) / (6 + ri));
            return (
              <g key={i} className={(i + ri) % 4 === 1 ? "mc-cheer" : "mc-bob"} style={{ animationDelay: `${(i * 0.37 + ri) % 3}s` }}>
                <rect x={x - 42 * r.s} y={r.y - 70 * r.s} width={84 * r.s} height={100 * r.s} rx={30 * r.s} fill={["#6b7280", "#7c2d12", "#1e3a8a", "#065f46", "#4b5563"][(i + ri) % 5]} />
                <circle cx={x} cy={r.y - 105 * r.s} r={34 * r.s} fill="#2a1d16" />
              </g>
            );
          })}
        </g>
      ))}
    </g>
  );
}

/** The roaming camera at the interview spot: TV 3 and its green hex lights behind, host and guest. */
function InterviewScene() {
  return (
    <g>
      <rect width={W} height={H} fill="#12100d" />
      <rect x="560" y="170" width="800" height="450" rx="10" fill="#0a0a0a" />
      <rect x="580" y="190" width="760" height="410" fill="url(#mc-screen)" className="mc-flick" />
      {[0, 1, 2, 3, 4].map((i) => <polygon key={i} points="0,-40 35,-20 35,20 0,40 -35,20 -35,-20" transform={`translate(${620 + i * 170} 110)`} fill="none" stroke="#4ade80" strokeWidth="6" className="mc-neon" style={{ animationDelay: `${i * 0.3}s` }} />)}
      <rect y="760" width={W} height="320" fill="#1b1612" />
      {[700, 1220].map((x, i) => (
        <g key={x} className={i ? "mc-talk" : "mc-sway"}>
          <path d={`M${x - 220} 1080 Q${x - 210} 720 ${x - 80} 690 Q${x} 676 ${x + 80} 690 Q${x + 210} 720 ${x + 220} 1080 Z`} fill={i ? "#7c2d12" : "#1f2937"} />
          <rect x={x - 40} y="600" width="80" height="100" rx="30" fill="#5a3f2f" />
          <ellipse cx={x} cy="510" rx="100" ry="125" fill="#6b4a37" />
          <ellipse cx={x} cy="450" rx="104" ry="74" fill="#1a1210" />
          <ellipse cx={x - 35} cy="525" rx="11" ry="6" fill="#1b1310" /><ellipse cx={x + 35} cy="525" rx="11" ry="6" fill="#1b1310" />
          <path d={`M${x - 24} 580 Q${x} 590 ${x + 24} 580`} fill="none" stroke="#3a2419" strokeWidth="5" strokeLinecap="round" />
        </g>
      ))}
      <g className="mc-sway"><rect x="860" y="640" width="30" height="120" rx="12" fill="#111" transform="rotate(20 875 700)" /><circle cx="880" cy="630" r="22" fill="#222" /></g>
    </g>
  );
}

/** Room 3: the warm-up PCs and the team warming up. */
function Room3Scene() {
  return (
    <g>
      <rect width={W} height={H} fill="#16120e" />
      <polygon points={`0,${H} 300,560 1620,560 ${W},${H}`} fill="#221b15" />
      <rect x="300" y="200" width="1320" height="360" fill="#1d1813" />
      {[480, 800, 1120, 1440].map((x, i) => (
        <g key={x}>
          <rect x={x - 120} y="420" width="240" height="140" rx="6" fill="#0b0b0b" />
          <rect x={x - 112} y="428" width="224" height="124" fill="url(#mc-screen)" className="mc-flick" style={{ animationDelay: `${i * 0.6}s` }} />
          {i % 2 === 0 && (
            <g className="mc-bob" style={{ animationDelay: `${i}s` }}>
              <rect x={x - 90} y="600" width="180" height="300" rx="60" fill="#3b3f4a" />
              <ellipse cx={x} cy="580" rx="55" ry="62" fill="#120d0a" />
            </g>
          )}
        </g>
      ))}
      <rect x="300" y="560" width="1320" height="30" fill="#2e2722" />
    </g>
  );
}

function GenericScene() {
  return (
    <g>
      <rect width={W} height={H} fill="#1b1715" />
      <circle cx="960" cy="540" r="160" fill="none" stroke="#f0d48f" strokeWidth="6" opacity=".25" className="mc-neon" />
      <circle cx="960" cy="540" r="60" fill="#f0d48f" opacity=".15" />
    </g>
  );
}
