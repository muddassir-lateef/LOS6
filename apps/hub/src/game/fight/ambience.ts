// The stage's life: kites over Lahore Fort, pigeons, torch embers, dust in the light, and a crowd behind the
// railing that cheers harder on big hits and goes wild on a KO. Purely visual (Math.random is fine here: none of
// this touches the fight). Crowd people come from /fight/sprites/crowd when they exist, else drawn silhouettes.
import type { StageDef } from "./stages";
import { GROUND, STAGE_W as W, type GameEvent } from "./types";

const H = 720;

interface Mote { x: number; y: number; vx: number; vy: number; life: number; age: number; r: number; ember: boolean; kind?: "leaf" | "firefly" | "sand" | "sparkle"; rot?: number; color?: string }
interface Person { x: number; row: 0 | 1; phase: number; speed: number; body: string; skin: string; hair: string; flag: string | null; tall: number; sprite: number; dhol: boolean }
interface Bird { x: number; y: number; vx: number; flap: number }
interface CrowdStrip { n: number; w: number; h: number; ax: number; ay: number }

export interface Ambience {
  stage: StageDef | null;
  motes: Mote[];
  people: Person[];
  birds: Bird[];
  nextBirds: number;
  hype: number;
  frame: number;
  crowd: { base: string; strips: CrowdStrip[]; imgs: HTMLImageElement[]; teams: string[] } | null | "loading";
  /** the team crests for the pennants */
  crests: Record<string, HTMLImageElement>;
}

const CLOTHES = ["#efe9dc", "#d9cfb8", "#7a2e3a", "#2f6b4f", "#3a4d8f", "#8a6a3a", "#5c5c66", "#b5573a", "#e2b33c", "#4f7a8a"];
const SKIN = ["#c68b5e", "#b97b52", "#a86d48", "#d29a6c", "#8e5a3a"];
const FLAGS = ["#01411c", "#e2b33c", "#b3261e", "#3a4d8f"];
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const CREST_TEAMS = ["islamabad", "karachi", "lahore", "multan", "peshawar", "quetta"];
/** team colours, for the pennants */
export const TEAM_COLOURS: Record<string, string> = { islamabad: "#c62828", karachi: "#ef6c00", lahore: "#1e4fd6", multan: "#2e9e3a", peshawar: "#f2c200", quetta: "#d63384", faisal: "#f59e0b", pawa: "#0ea5e9" };

export function newAmbience(base: string, stage: StageDef | null = null): Ambience {
  const people: Person[] = [];
  // a painted stage gets one row of sprite people behind its wall; the drawn stage two rows of figures
  const rows: (0 | 1)[] = stage ? (stage.crowd ? [1] : []) : [0, 1];
  for (const row of rows) {
    const step = stage ? 70 : row === 0 ? 46 : 54;
    for (let x = 20 + (row ? 24 : 0); x < W; x += step + Math.random() * 14) {
      people.push({
        x, row, phase: Math.random() * Math.PI * 2, speed: 0.08 + Math.random() * 0.06,
        body: pick(CLOTHES), skin: pick(SKIN), hair: Math.random() < 0.8 ? "#1c1410" : "#6b6b6b",
        flag: Math.random() < 0.14 ? pick(FLAGS) : null, tall: 0.9 + Math.random() * 0.2,
        sprite: Math.floor(Math.random() * 1000), dhol: false,
      });
    }
  }
  // one dhol player in the front row, near the middle
  const mid = people.filter((p) => p.row === 1).sort((a, b) => Math.abs(a.x - W * 0.62) - Math.abs(b.x - W * 0.62))[0];
  if (mid) { mid.dhol = true; mid.flag = null; }
  const crests: Record<string, HTMLImageElement> = {};
  for (const t of CREST_TEAMS) { const i = new Image(); i.src = `${base}/fight/crests/${t}.webp`; crests[t] = i; }
  // every person in the crowd is a different tournament face, in a random order each fight
  const order = people.map((_, i) => i).sort(() => Math.random() - 0.5);
  people.forEach((p, i) => (p.sprite = order[i]));
  const a: Ambience = { stage, motes: [], people, birds: [], nextBirds: 300, hype: 0.25, frame: 0, crowd: "loading", crests };
  fetch(`${base}/fight/sprites/crowd/manifest.json`, { cache: "no-cache" }).then((r) => (r.ok && r.headers.get("content-type")?.includes("json") ? r.json() : null)).then((m) => {
    if (!m?.props) { a.crowd = null; return; }
    const names = Object.keys(m.props);
    a.crowd = {
      base: `${base}/fight/sprites/crowd`,
      strips: names.map((n) => m.props[n]),
      teams: names.map((n) => m.teams?.[n] ?? ""),
      imgs: names.map((n) => { const i = new Image(); i.src = `${base}/fight/sprites/crowd/prop-${n}.webp?v=${m.v ?? 0}`; return i; }),
    };
  }).catch(() => { a.crowd = null; });
  return a;
}

export function tickAmbience(a: Ambience, events: GameEvent[]) {
  a.frame++;
  for (const e of events) {
    if (e.kind === "hit") a.hype = Math.min(1, a.hype + (e.big ? 0.35 : 0.12));
    if (e.kind === "ko") a.hype = 1;
    if (e.kind === "fight") a.hype = Math.max(a.hype, 0.6);
  }
  a.hype = Math.max(0.2, a.hype * 0.994);
  const st = a.stage;
  // each stage's air: leaves and fireflies in the forest, blowing sand in the desert, sparkles over the sea
  if (st?.particles === "leaves") {
    if (Math.random() < 0.12) a.motes.push({ x: Math.random() * W * 1.2 - 100, y: -10, vx: 0.4 + Math.random() * 0.6, vy: 0.6 + Math.random() * 0.6, life: 900, age: 0, r: 4 + Math.random() * 3, ember: false, kind: "leaf", rot: Math.random() * 6, color: Math.random() < 0.5 ? "#7a8a3a" : "#a8742e" });
    if (Math.random() < 0.05) a.motes.push({ x: Math.random() * W, y: 300 + Math.random() * 300, vx: (Math.random() - 0.5) * 0.4, vy: (Math.random() - 0.5) * 0.3, life: 300 + Math.random() * 200, age: 0, r: 2.5, ember: false, kind: "firefly" });
  } else if (st?.particles === "sand") {
    if (Math.random() < 0.5) a.motes.push({ x: -40, y: 380 + Math.random() * 300, vx: 6 + Math.random() * 6, vy: (Math.random() - 0.5) * 0.5, life: 260, age: 0, r: 1 + Math.random() * 1.5, ember: false, kind: "sand" });
  } else if (st?.particles === "spray") {
    if (Math.random() < 0.25) a.motes.push({ x: Math.random() * W, y: 430 + Math.random() * 90, vx: 0, vy: 0, life: 40 + Math.random() * 40, age: 0, r: 1.5 + Math.random() * 2, ember: false, kind: "sparkle" });
  }
  // embers from the two torches (the drawn stage only)
  if (!st) for (const tx of [70, W - 70]) if (Math.random() < 0.35) {
    a.motes.push({ x: tx + (Math.random() - 0.5) * 24, y: GROUND - 300, vx: (Math.random() - 0.5) * 0.6, vy: -0.8 - Math.random() * 1.2, life: 50 + Math.random() * 70, age: 0, r: 1.2 + Math.random() * 1.8, ember: true });
  }
  // dust drifting in the evening light
  if (a.motes.filter((m) => !m.ember).length < 40 && Math.random() < 0.3) {
    a.motes.push({ x: Math.random() * W, y: 150 + Math.random() * (GROUND - 180), vx: 0.15 + Math.random() * 0.25, vy: (Math.random() - 0.5) * 0.15, life: 400 + Math.random() * 400, age: 0, r: 1 + Math.random() * 2, ember: false });
  }
  for (const m of a.motes) {
    m.age++;
    m.x += m.vx + (m.ember ? Math.sin((m.age + m.x) * 0.1) * 0.4 : m.kind === "leaf" ? Math.sin(m.age * 0.05 + m.r) * 1.2 : 0);
    m.y += m.vy;
    if (m.rot !== undefined) m.rot += 0.05;
  }
  a.motes = a.motes.filter((m) => m.age < m.life && m.y < GROUND + 40 && m.x < W + 60);
  // now and then a flock of birds crosses the sky
  if (st && !st.birds) a.nextBirds = 99999;
  if (--a.nextBirds <= 0) {
    a.nextBirds = 600 + Math.random() * 900;
    const dir = Math.random() < 0.5 ? 1 : -1, y = 90 + Math.random() * 120;
    for (let i = 0; i < 5 + Math.floor(Math.random() * 4); i++) a.birds.push({ x: dir > 0 ? -40 - i * 30 : W + 40 + i * 30, y: y + (i % 3) * 14 - i * 3, vx: dir * (2.2 + Math.random() * 0.6), flap: Math.random() * 6 });
  }
  for (const b of a.birds) { b.x += b.vx; b.flap += 0.35; b.y += Math.sin(b.flap * 0.3) * 0.2; }
  a.birds = a.birds.filter((b) => b.x > -120 && b.x < W + 120);
}

/** Kites and pigeons: behind the fort, in the sky. */
export function drawSky(ctx: CanvasRenderingContext2D, a: Ambience) {
  const t = a.frame;
  const st = a.stage;
  // Basant kites, swaying on long strings that fall behind the fort
  const kites: [number, number, string, string][] = [[230, 120, "#e2b33c", "#b3261e"], [980, 90, "#2f6b4f", "#efe9dc"], [1110, 190, "#b3261e", "#3a4d8f"]];
  if (!st || st.kites) kites.forEach(([kx, ky, c1, c2], i) => {
    const x = kx + Math.sin(t * 0.012 + i * 2) * 26, y = ky + Math.sin(t * 0.017 + i) * 14;
    const tilt = Math.sin(t * 0.02 + i * 1.7) * 0.25;
    ctx.strokeStyle = "rgba(255,255,255,0.25)"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x, y + 18); ctx.quadraticCurveTo(x - 60, y + 200, x - 140 + i * 40, 420); ctx.stroke();
    ctx.save(); ctx.translate(x, y); ctx.rotate(tilt);
    ctx.fillStyle = c1; ctx.strokeStyle = "rgba(30,15,10,0.7)"; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, -20); ctx.lineTo(16, 0); ctx.lineTo(0, 22); ctx.lineTo(-16, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = c2; ctx.beginPath(); ctx.moveTo(0, -20); ctx.lineTo(16, 0); ctx.lineTo(0, 0); ctx.closePath(); ctx.fill();
    // the tail
    ctx.strokeStyle = c2; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, 22);
    for (let k = 1; k <= 4; k++) ctx.lineTo(Math.sin(t * 0.15 + k + i) * 5, 22 + k * 7);
    ctx.stroke();
    ctx.restore();
  });
  // birds: pigeons, gulls or crows
  ctx.fillStyle = st?.birds === "gulls" ? "rgba(250,250,250,0.95)" : st?.birds === "crows" ? "rgba(10,10,12,0.9)" : "rgba(30,20,35,0.85)";
  for (const b of a.birds) {
    const w = Math.sin(b.flap) * 7;
    ctx.beginPath(); ctx.moveTo(b.x - 9, b.y - w); ctx.quadraticCurveTo(b.x - 3, b.y - 2, b.x, b.y); ctx.quadraticCurveTo(b.x + 3, b.y - 2, b.x + 9, b.y - w);
    ctx.quadraticCurveTo(b.x + 3, b.y + 1, b.x, b.y + 2); ctx.quadraticCurveTo(b.x - 3, b.y + 1, b.x - 9, b.y - w); ctx.fill();
  }
}

/** The crowd behind the railing, then the railing itself. Drawn after the fort, before the fighters. */
export function drawCrowd(ctx: CanvasRenderingContext2D, a: Ambience) {
  const cheer = a.hype;
  const crowd = a.crowd && a.crowd !== "loading" ? a.crowd : null;
  for (const row of [0, 1] as const) {
    for (const p of a.people) {
      if (p.row !== row) continue;
      const painted = !!a.stage;
      const sc = (painted ? 1 : row === 0 ? 0.66 : 0.82) * p.tall;
      // Lahore: standing on the floor behind the railing (0.80 of the painting, which is drawn 12 px taller than the canvas)
      const base = painted ? (a.stage!.fenceY ? a.stage!.fenceY * H + 26 : (a.stage!.floorY ?? 0.8) * (H + 12) - 6) : GROUND - 48 - (row === 0 ? 26 : 0);
      const ph = a.frame * p.speed * (0.4 + cheer * 0.6) + p.phase;
      const bounce = Math.max(0, Math.sin(ph)) * (1 + cheer * (painted ? 3 : 6)) * sc;
      const armsUp = cheer > 0.45 ? Math.sin(ph * 0.5) > -0.3 : Math.sin(ph * 0.3 + p.phase) > 0.85;
      ctx.save();
      ctx.translate(p.x, base - bounce);
      ctx.scale(sc, sc);
      // in the shade of the fort, so the fighters stand out: the back row darker still
      ctx.filter = painted ? "brightness(0.8) saturate(0.85)" : row === 0 ? "brightness(0.45) saturate(0.6)" : "brightness(0.68) saturate(0.75)";
      if (crowd && crowd.strips.length) {
        const k = p.sprite % crowd.strips.length, st = crowd.strips[k], im = crowd.imgs[k];
        if (im.complete && im.naturalWidth) {
          // the sprite's own frames: faster when the crowd is hyped
          // a few pictures a second, a little quicker when the crowd is hyped
          const i = Math.floor(a.frame * (0.035 + cheer * 0.04) + p.phase * 3) % st.n;
          const hgt = a.stage?.fenceY ? 92 : 120, kk = hgt / st.h;
          ctx.drawImage(im, i * st.w, 0, st.w, st.h, -st.w * kk / 2, -hgt, st.w * kk, hgt);
          ctx.restore();
          continue;
        }
      }
      person(ctx, p, armsUp, ph);
      ctx.restore();
    }
  }
  ctx.filter = "none";
  if (!a.stage) railing(ctx);
  else if (a.stage.fenceY) fence(ctx, a, a.stage.fenceY * H);
}

/** The other stages: a wooden barrier in front of the crowd, hung with the teams' pennants (their real crests). */
function fence(ctx: CanvasRenderingContext2D, a: Ambience, y: number) {
  const bottom = y + 36;
  ctx.fillStyle = "#6b4a2e"; ctx.strokeStyle = "rgba(30,18,10,0.85)"; ctx.lineWidth = 2;
  // posts and two rails
  for (let x = 0; x <= W; x += 80) { ctx.fillRect(x - 5, y - 6, 10, bottom - y + 10); ctx.strokeRect(x - 5, y - 6, 10, bottom - y + 10); }
  for (const ry of [y + 4, y + 20]) { ctx.fillStyle = "#86603d"; ctx.fillRect(-10, ry, W + 20, 10); ctx.strokeRect(-10, ry, W + 20, 10); }
  // the pennants: one per team, round the fence
  const teams = Object.keys(a.crests);
  const sway = Math.sin(a.frame * 0.05) * 2;
  teams.forEach((t, i) => {
    const cx = (W / teams.length) * (i + 0.5);
    const w = 46, h = 56, top = y + 2;
    ctx.fillStyle = TEAM_COLOURS[t] ?? "#888"; ctx.strokeStyle = "rgba(20,12,6,0.9)"; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(cx - w / 2, top); ctx.lineTo(cx + w / 2, top); ctx.lineTo(cx + w / 2 + sway, top + h - 18); ctx.lineTo(cx + sway, top + h); ctx.lineTo(cx - w / 2 + sway, top + h - 18); ctx.closePath();
    ctx.fill(); ctx.stroke();
    const im = a.crests[t];
    if (im.complete && im.naturalWidth) { const s = 34; ctx.drawImage(im, cx - s / 2 + sway * 0.5, top + 5, s, s); }
  });
}

function person(ctx: CanvasRenderingContext2D, p: Person, armsUp: boolean, ph: number) {
  ctx.strokeStyle = "rgba(25,15,10,0.9)"; ctx.lineWidth = 2.5; ctx.lineCap = "round";
  // arms (behind the body when down)
  const arm = (side: number, up: boolean) => {
    ctx.strokeStyle = p.body; ctx.lineWidth = 9;
    ctx.beginPath(); ctx.moveTo(side * 13, -64);
    if (up) ctx.lineTo(side * (20 + Math.sin(ph * 2 + side) * 4), -104 - Math.sin(ph * 2) * 3);
    else ctx.lineTo(side * 18, -34);
    ctx.stroke();
    ctx.fillStyle = p.skin; ctx.beginPath(); ctx.arc(up ? side * (20 + Math.sin(ph * 2 + side) * 4) : side * 18, up ? -106 - Math.sin(ph * 2) * 3 : -32, 4.5, 0, Math.PI * 2); ctx.fill();
  };
  if (!armsUp && !p.dhol) { arm(-1, false); arm(1, false); }
  // body: a kameez
  ctx.fillStyle = p.body; ctx.strokeStyle = "rgba(25,15,10,0.9)"; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(-15, -70); ctx.lineTo(15, -70); ctx.lineTo(19, 0); ctx.lineTo(-19, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
  // head
  ctx.fillStyle = p.skin; ctx.beginPath(); ctx.arc(0, -84, 12, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = p.hair; ctx.beginPath(); ctx.arc(0, -87, 12, Math.PI * 1.05, Math.PI * 1.95); ctx.closePath(); ctx.fill();
  if (armsUp && !p.dhol) {
    arm(-1, true); arm(1, true);
    // an open mouth, cheering
    ctx.fillStyle = "#5a1d1d"; ctx.beginPath(); ctx.ellipse(0, -79, 3.5, 4, 0, 0, Math.PI * 2); ctx.fill();
  }
  if (p.flag) {
    const fx = armsUp ? 22 : 18, fy = armsUp ? -106 : -34;
    ctx.strokeStyle = "#5a4030"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx, fy - 40); ctx.stroke();
    const wave = Math.sin(ph * 3) * 4;
    ctx.fillStyle = p.flag; ctx.beginPath(); ctx.moveTo(fx, fy - 40); ctx.quadraticCurveTo(fx + 14, fy - 40 + wave, fx + 28, fy - 38); ctx.lineTo(fx + 28, fy - 22); ctx.quadraticCurveTo(fx + 14, fy - 24 + wave, fx, fy - 24); ctx.closePath(); ctx.fill();
    if (p.flag === "#01411c") { ctx.fillStyle = "#fff"; ctx.fillRect(fx, fy - 40, 6, 16); }
  }
  if (p.dhol) {
    // the dhol across his belly, sticks beating
    ctx.fillStyle = "#8a4b22"; ctx.strokeStyle = "rgba(25,15,10,0.9)"; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(0, -36, 24, 13, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = "#e2b33c"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-20, -44); ctx.lineTo(20, -28); ctx.moveTo(-20, -28); ctx.lineTo(20, -44); ctx.stroke();
    const beat = Math.sin(ph * 4);
    ctx.strokeStyle = "#3a2416"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-14, -60); ctx.lineTo(-26, -46 - beat * 8); ctx.moveTo(14, -60); ctx.lineTo(26, -46 + beat * 8); ctx.stroke();
  }
}

// A low sandstone balustrade between the crowd and the fight.
function railing(ctx: CanvasRenderingContext2D) {
  const top = GROUND - 58;
  const g = ctx.createLinearGradient(0, top, 0, GROUND);
  g.addColorStop(0, "#c99a68"); g.addColorStop(1, "#8a6040");
  ctx.fillStyle = g;
  ctx.fillRect(-20, top, W + 40, GROUND - top);
  ctx.fillStyle = "#e0b583"; ctx.fillRect(-20, top - 8, W + 40, 10);
  ctx.strokeStyle = "rgba(60,35,20,0.55)"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-20, top + 2); ctx.lineTo(W + 20, top + 2); ctx.stroke();
  // little arches along the wall
  for (let x = 20; x < W; x += 64) {
    ctx.fillStyle = "rgba(70,40,25,0.45)";
    ctx.beginPath(); ctx.moveTo(x, GROUND - 6); ctx.lineTo(x, top + 26); ctx.arc(x + 16, top + 26, 16, Math.PI, 0); ctx.lineTo(x + 32, GROUND - 6); ctx.closePath(); ctx.fill();
  }
}

/** Embers and dust: some behind the fighters, a few in front for depth. */
export function drawMotes(ctx: CanvasRenderingContext2D, a: Ambience, front: boolean) {
  for (const m of a.motes) {
    if (m.kind === "leaf" ? front !== (m.r > 5.5) : (m.r > 2.3) !== front) continue;
    const life = 1 - m.age / m.life;
    if (m.kind === "leaf") {
      ctx.save(); ctx.translate(m.x, m.y); ctx.rotate(m.rot ?? 0); ctx.scale(1, Math.abs(Math.sin((m.rot ?? 0) * 1.3)) + 0.25);
      ctx.fillStyle = m.color ?? "#7a8a3a"; ctx.beginPath(); ctx.ellipse(0, 0, m.r * 1.6, m.r, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    } else if (m.kind === "firefly") {
      const on = 0.5 + 0.5 * Math.sin(m.age * 0.12 + m.x);
      const g = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, 10);
      g.addColorStop(0, `rgba(255,240,140,${0.9 * on * Math.min(1, life * 4)})`); g.addColorStop(1, "rgba(255,240,140,0)");
      ctx.fillStyle = g; ctx.fillRect(m.x - 10, m.y - 10, 20, 20);
    } else if (m.kind === "sand") {
      ctx.strokeStyle = `rgba(240,215,160,${0.35 * life})`; ctx.lineWidth = m.r;
      ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(m.x - m.vx * 4, m.y); ctx.stroke();
    } else if (m.kind === "sparkle") {
      const tw = Math.sin((m.age / m.life) * Math.PI);
      ctx.fillStyle = `rgba(255,255,255,${0.85 * tw})`;
      ctx.beginPath(); ctx.arc(m.x, m.y, Math.max(0.1, m.r * tw), 0, Math.PI * 2); ctx.fill();
    } else if (m.ember) {
      ctx.fillStyle = `rgba(255,${150 + Math.floor(life * 80)},60,${0.9 * life})`;
      ctx.beginPath(); ctx.arc(m.x, m.y, m.r * (0.6 + life * 0.6), 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = `rgba(255,230,190,${0.22 * Math.min(1, life * 3, m.age / 60)})`;
      ctx.beginPath(); ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2); ctx.fill();
    }
  }
}
