// Drawing the fight on a 1280x720 canvas: the Lahore Fort stage, the fighters, projectiles, effects, the HUD and the
// voice-line captions. Until a fighter's sprite sheets exist (/fight/sprites/<id>/manifest.json), they're drawn as
// posed cartoon figures in code.
import { FIGHTERS, LINES } from "./fighters";
import { drawCrowd, drawMotes, drawSky, newAmbience, tickAmbience, type Ambience } from "./ambience";
import { animOf, isRaging, moveOf } from "./sim";
import type { StageDef } from "./stages";
import { GROUND, MAX_HP, MAX_METER, METER_CAP, ROUNDS_TO_WIN, STAGE_W, type FighterState, type GameEvent, type GameState, type Projectile } from "./types";

export const W = STAGE_W;
export const H = 720;

// ---------- images ----------
const imgs: Record<string, HTMLImageElement> = {};
function img(src: string) {
  if (!imgs[src]) { const i = new Image(); i.src = src; imgs[src] = i; }
  const i = imgs[src];
  return i.complete && i.naturalWidth ? i : null;
}

/** A fighter's sprites (videos/fighter/tools/pack.py): one strip per animation, every cell the same size, the point
 *  between the feet at (ax, ay). keys = the move frame each picture starts on; by = picked from the movement. */
interface Strip { n: number; w: number; h: number; ax: number; ay: number; keys?: number[]; loop?: boolean; fps?: number; by?: "air" | "fall" }
interface SpriteSet { base: string; guard: number; v: string; anims: Record<string, Strip>; props: Record<string, Strip> }
const sprites: Record<string, SpriteSet | null | "loading"> = {};
/** An image, loaded into the same cache the game draws from. Resolves true when it's ready, false if it failed. */
export function preloadImg(src: string): Promise<boolean> {
  if (!imgs[src]) { const i = new Image(); i.src = src; imgs[src] = i; }
  const i = imgs[src];
  if (i.complete && i.naturalWidth) return Promise.resolve(true);
  return new Promise((res) => {
    i.addEventListener("load", () => res(true), { once: true });
    i.addEventListener("error", () => res(false), { once: true });
  });
}

/** For menus (the fighter select's move preview): one animation strip of a fighter, once their sprites are in. */
export function stripOf(id: string, anim: string): { url: string; n: number; w: number; h: number; fps: number } | null {
  const set = sprites[id];
  if (!set || set === "loading") return null;
  const st = set.anims[anim] ?? set.anims.idle;
  if (!st) return null;
  const name = set.anims[anim] ? anim : "idle";
  return { url: `${set.base}/${name}.webp${set.v}`, n: st.n, w: st.w, h: st.h, fps: st.fps ?? Math.max(5, Math.min(12, st.n * 1.6)) };
}

const spriteLoads: Record<string, Promise<string[]> | undefined> = {};
/** Read a fighter's sprite manifest. Resolves to the image files it needs (for the loading screen to wait on). */
export function loadSprites(id: string, base: string): Promise<string[]> {
  const pending = spriteLoads[id];
  if (pending) return pending;
  sprites[id] = "loading";
  return (spriteLoads[id] = fetch(`${base}/fight/sprites/${id}/manifest.json`, { cache: "no-cache" }).then((r) => (r.ok && r.headers.get("content-type")?.includes("json") ? r.json() : null)).then((m) => {
    if (!m) { sprites[id] = null; delete spriteLoads[id]; throw new Error(`no sprites for ${id}`); }
    // the images carry the pack's version, so a browser never mixes old pictures with new sizes
    const set: SpriteSet = { base: `${base}/fight/sprites/${id}`, guard: m.guard, v: `?v=${m.v ?? 0}`, anims: m.anims, props: m.props ?? {} };
    sprites[id] = set;
    return [...Object.keys(set.anims).map((a) => `${set.base}/${a}.webp${set.v}`), ...Object.keys(set.props).map((p) => `${set.base}/prop-${p}.webp${set.v}`)];
  }));
}
/** The fighter's picture for menus, if their sprites exist. */
/** A fighter's still picture; with the sprite set's version once its manifest is in (so a replaced picture isn't cached). */
export const spriteUrl = (id: string, base: string, anim: "card" | "portrait" | "vs" | "face") => {
  const set = sprites[id];
  return `${base}/fight/sprites/${id}/${anim}.webp${set && set !== "loading" ? set.v : ""}`;
};

// ---------- effects that live a few frames ----------
interface Fx { kind: "spark" | "block" | "dust" | "text"; x: number; y: number; age: number; life: number; big?: boolean; text?: string }
interface Caption { who: 0 | 1; id: string; age: number; life: number }

export interface View {
  fx: Fx[];
  captions: Caption[];
  shake: number;
  flash: { who: 0 | 1; age: number } | null;
  banner: { text: string; sub?: string; age: number; life: number } | null;
  base: string;
  names: [string, string];
  amb: Ambience;
  /** the camera: where it looks (world x, y) and how close (1 = the whole stage) */
  cam: { x: number; y: number; z: number };
  /** a special's or super's focus: who, how long ago, and the super's cut-in */
  focus: { who: 0 | 1; big: boolean; move: string; age: number } | null;
  /** the combo counter: which side's combo, how many hits, how long since the last */
  combo: { side: 0 | 1; n: number; age: number } | null;
  /** show the voice lines as subtitles at the bottom */
  subtitles: boolean;
  stage: StageDef | null;
}

export const newView = (base: string, names: [string, string], subtitles = true, stage: StageDef | null = null): View => {
  if (stage) img(`${base}/fight/stages/${stage.id}.webp`); // start loading the painting
  return { fx: [], captions: [], shake: 0, flash: null, banner: null, base, names, amb: newAmbience(base, stage), subtitles, stage,
    cam: { x: W / 2, y: H / 2, z: 1 }, focus: null, combo: null };
};

/** Feed one frame's events into the view's effects (called once per simulated frame). */
export function absorb(v: View, s: GameState, events: GameEvent[], clipLength: (id: string) => number) {
  for (const e of events) {
    if (e.kind === "hit") v.fx.push({ kind: "spark", x: e.x!, y: e.y!, age: 0, life: e.big ? 18 : 12, big: e.big });
    if (e.kind === "block") v.fx.push({ kind: "block", x: e.x!, y: e.y!, age: 0, life: 12 });
    if (e.kind === "shake") v.shake = Math.max(v.shake, e.big ? 18 : 8);
    if (e.kind === "flash") v.flash = { who: e.who ?? 0, age: 0 };
    if (e.kind === "focus") v.focus = { who: e.who ?? 0, big: !!e.big, move: e.move ?? "", age: 0 };
    if (e.kind === "hit" && e.who !== undefined) {
      const n = s.p[e.who].combo;
      if (n >= 2) v.combo = { side: (1 - e.who) as 0 | 1, n, age: 0 };
    }
    if (e.kind === "line" && e.line) {
      v.captions = v.captions.filter((c) => c.who !== e.who);
      v.captions.push({ who: e.who ?? 0, id: e.line, age: 0, life: Math.round(Math.max(1.6, clipLength(e.line) + 0.6) * 60) });
    }
    if (e.kind === "round") v.banner = { text: s.round === 1 ? "Round 1" : `Round ${s.round}`, sub: undefined, age: 0, life: 95 };
    if (e.kind === "fight") v.banner = { text: "Laro!", sub: "Fight!", age: 0, life: 50 };
    if (e.kind === "ko") v.banner = { text: e.who === undefined ? "Time!" : "K.O.", age: 0, life: 100 };
  }
  tickAmbience(v.amb, events);
  if (v.focus && ++v.focus.age > (v.focus.big ? 48 : 14)) v.focus = null;
  if (v.combo && ++v.combo.age > 70) v.combo = null;
  camera(v, s);
  for (const f of v.fx) f.age++;
  v.fx = v.fx.filter((f) => f.age < f.life);
  for (const c of v.captions) c.age++;
  v.captions = v.captions.filter((c) => c.age < c.life);
  if (v.shake > 0) v.shake--;
  if (v.flash && ++v.flash.age > 40) v.flash = null;
  if (v.banner && ++v.banner.age > v.banner.life) v.banner = null;
  if (s.phase === "matchEnd" && s.phaseT === 2) {
    const w = s.matchWinner!;
    v.banner = { text: `${FIGHTERS[s.p[w].def].name} wins`, sub: v.names[w], age: 0, life: 99999 };
  }
}

// ---------- the frame ----------
// The camera, like the old arcade fighters: it follows the pair and leans in when they're close; on a super it
// rushes in on the fighter, and on the KO it settles on the one going down.
function camera(v: View, s: GameState) {
  const [a, b] = s.p;
  let x = (a.x + b.x) / 2, y = 0, z = 1 + 0.16 * Math.max(0, Math.min(1, (620 - Math.abs(a.x - b.x)) / 420)), rate = 0.08;
  const f = v.focus;
  if (f) {
    const p = s.p[f.who];
    x = p.x + p.facing * 40; z = f.big ? 1.55 : 1.12; y = GROUND - 150; rate = f.big ? 0.22 : 0.18;
  } else if (s.slow > 0) {
    const loser = a.hp <= 0 ? a : b;
    x = loser.x; z = 1.3; y = GROUND - 110; rate = 0.06;
  }
  v.cam.z += (z - v.cam.z) * rate;
  const zz = v.cam.z;
  // keep the ground where it is on screen unless focusing higher, and never show past the stage's edges
  const yy = y ? y : GROUND - (GROUND - H / 2) / zz;
  const half = W / (2 * zz), halfH = H / (2 * zz);
  v.cam.x += (Math.max(half, Math.min(W - half, x)) - v.cam.x) * rate * 1.4;
  v.cam.y += (Math.max(halfH, Math.min(H - halfH, yy)) - v.cam.y) * rate * 1.4;
}

const MOVE_NAMES: Record<string, string> = {
  "malik:super": "Mera Naam Badal Dena!", "indy:super": "You Poor Person!",
};

export function draw(ctx: CanvasRenderingContext2D, s: GameState, v: View) {
  ctx.save();
  if (v.shake) ctx.translate((Math.random() - 0.5) * v.shake, (Math.random() - 0.5) * v.shake * 0.6);
  // the world through the camera
  ctx.translate(W / 2, H / 2);
  ctx.scale(v.cam.z, v.cam.z);
  ctx.translate(-v.cam.x, -v.cam.y);
  stage(ctx, s, v);
  // the super's darkening
  if (v.flash && v.flash.age < 30) {
    ctx.fillStyle = `rgba(10,6,20,${0.55 * (1 - v.flash.age / 30)})`;
    ctx.fillRect(-20, -20, W + 40, H + 40);
  }
  // the fighter who's attacking is drawn in front
  const order = s.p[0].state === "move" ? [1, 0] : [0, 1];
  for (const k of order) shadow(ctx, s.p[k]);
  for (const k of order) { aura(ctx, s.p[k], s.frame); fighter(ctx, s.p[k], v, k as 0 | 1, s); }
  for (const p of s.proj) if (!spriteProp(ctx, p, s)) projectile(ctx, p, s.frame);
  for (const f of v.fx) effect(ctx, f);
  drawMotes(ctx, v.amb, true);
  ctx.restore();
  if (v.focus?.big) cutIn(ctx, s, v);
  hud(ctx, s, v);
  combo(ctx, v);
  if (v.subtitles && v.captions.length) subtitle(ctx, v.captions[v.captions.length - 1]);
  banner(ctx, v);
}

function stage(ctx: CanvasRenderingContext2D, s: GameState, v: View) {
  const bg = v.stage && img(`${v.base}/fight/stages/${v.stage.id}.webp`);
  if (v.stage && bg) {
    ctx.drawImage(bg, -10, -6, W + 20, H + 12);
    drawSky(ctx, v.amb);
    if (v.stage.crowd && v.stage.fenceY) drawCrowd(ctx, v.amb);
    else if (v.stage.crowd) {
      // the crowd stands behind the painted railing: draw them, then the railing sections and the floor again on top
      // (a cut-out of the painting: the gaps between the railing stay open, so people there show in full)
      drawCrowd(ctx, v.amb);
      const fg = img(`${v.base}/fight/stages/${v.stage.id}-fg.webp`);
      if (fg) ctx.drawImage(fg, -10, -6, W + 20, H + 12);
    }
    drawMotes(ctx, v.amb, false);
    return;
  }
  // (the drawn Lahore stage, used until a painting loads)
  // dusk sky
  const g = ctx.createLinearGradient(0, 0, 0, GROUND);
  g.addColorStop(0, "#1b1033");
  g.addColorStop(0.45, "#5b2a4a");
  g.addColorStop(0.8, "#d9774a");
  g.addColorStop(1, "#f0b36b");
  ctx.fillStyle = g;
  ctx.fillRect(-20, -20, W + 40, GROUND + 20);
  // a big low sun
  ctx.fillStyle = "rgba(255,214,140,0.35)";
  ctx.beginPath(); ctx.arc(W / 2, 330, 150, 0, Math.PI * 2); ctx.fill();
  drawSky(ctx, v.amb);
  const fort = img(`${v.base}/brand/lahore/fort.webp`);
  if (fort) {
    const w = 1500, h = (fort.naturalHeight / fort.naturalWidth) * w;
    ctx.globalAlpha = 0.95;
    ctx.drawImage(fort, W / 2 - w / 2, GROUND - h + 18, w, h);
    ctx.globalAlpha = 1;
    // evening tint over the fort
    ctx.fillStyle = "rgba(60,20,50,0.28)";
    ctx.fillRect(0, GROUND - h, W, h + 20);
  }
  // torches either side, flickering
  for (const [x, n] of [[70, 1], [W - 70, 2]] as const) {
    const t = img(`${v.base}/brand/lahore/torch-${n}.webp`);
    if (t) { const h = 230, w = (t.naturalWidth / t.naturalHeight) * h; ctx.drawImage(t, x - w / 2, GROUND - h - 70, w, h); }
    const fl = 0.25 + 0.08 * Math.sin(s.frame * 0.3 + n);
    const rg = ctx.createRadialGradient(x, GROUND - 270, 5, x, GROUND - 270, 160);
    rg.addColorStop(0, `rgba(255,170,60,${fl})`); rg.addColorStop(1, "rgba(255,170,60,0)");
    ctx.fillStyle = rg; ctx.fillRect(x - 170, GROUND - 440, 340, 340);
  }
  drawCrowd(ctx, v.amb);
  drawMotes(ctx, v.amb, false);
  // the ground: sandstone paving
  const gg = ctx.createLinearGradient(0, GROUND, 0, H);
  gg.addColorStop(0, "#b8875a"); gg.addColorStop(1, "#6e4a30");
  ctx.fillStyle = gg;
  ctx.fillRect(-20, GROUND, W + 40, H - GROUND + 20);
  ctx.strokeStyle = "rgba(60,35,20,0.35)"; ctx.lineWidth = 2;
  for (let i = 0; i < 4; i++) { const y = GROUND + 12 + i * i * 9; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  for (let x = -40; x < W + 40; x += 110) { ctx.beginPath(); ctx.moveTo(W / 2 + (x - W / 2) * 0.55, GROUND); ctx.lineTo(W / 2 + (x - W / 2) * 1.5, H); ctx.stroke(); }
  ctx.fillStyle = "#3a2416"; ctx.fillRect(-20, GROUND - 3, W + 40, 4);
}

function shadow(ctx: CanvasRenderingContext2D, f: FighterState) {
  const lift = Math.min(1, (GROUND - f.y) / 300);
  ctx.fillStyle = `rgba(30,15,10,${0.35 * (1 - lift * 0.6)})`;
  ctx.beginPath(); ctx.ellipse(f.x, GROUND + 6, 60 * (1 - lift * 0.4), 12, 0, 0, Math.PI * 2); ctx.fill();
}

// ---------- the placeholder fighter: a posed cartoon figure ----------
// Angles in degrees: 0 = hanging straight down, positive = swung forward (towards where he's facing).
interface Pose { lean: number; crouch: number; armF: [number, number]; armB: [number, number]; legF: [number, number]; legB: [number, number]; lift?: number; lying?: number; mouth?: number }
const P = (o: Partial<Pose>): Pose => ({ lean: 0, crouch: 0, armF: [20, 80], armB: [-10, 70], legF: [10, -10], legB: [-12, -8], ...o });
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const mix = (a: Pose, b: Pose, t: number): Pose => ({
  lean: lerp(a.lean, b.lean, t), crouch: lerp(a.crouch, b.crouch, t),
  armF: [lerp(a.armF[0], b.armF[0], t), lerp(a.armF[1], b.armF[1], t)], armB: [lerp(a.armB[0], b.armB[0], t), lerp(a.armB[1], b.armB[1], t)],
  legF: [lerp(a.legF[0], b.legF[0], t), lerp(a.legF[1], b.legF[1], t)], legB: [lerp(a.legB[0], b.legB[0], t), lerp(a.legB[1], b.legB[1], t)],
  lift: lerp(a.lift ?? 0, b.lift ?? 0, t), lying: lerp(a.lying ?? 0, b.lying ?? 0, t), mouth: lerp(a.mouth ?? 0, b.mouth ?? 0, t),
});
/** A move's pose: wind-up, the hit, back to guard, by how far through it is. */
function strike(t: number, act: [number, number] | undefined, len: number, wind: Pose, out: Pose, guard: Pose): Pose {
  const [a, b] = act ?? [Math.round(len * 0.3), Math.round(len * 0.5)];
  if (t < a) { const p = t / a; return p < 0.6 ? mix(guard, wind, p / 0.6) : mix(wind, out, (p - 0.6) / 0.4); }
  if (t <= b) return out;
  return mix(out, guard, Math.min(1, (t - b) / Math.max(1, len - b)));
}

const GUARD = P({ lean: 6, crouch: 0.08, armF: [60, 100], armB: [40, 110], legF: [18, -14], legB: [-16, -6] });

function poseOf(f: FighterState, s: GameState): Pose {
  const a0 = animOf(f);
  const { t, len } = a0;
  const anim = a0.anim === "grabSlam" ? "special2" : a0.anim; // the placeholder draws the slam in special2
  const m = f.state === "move" ? moveOf(f) : null;
  const breathe = Math.sin(s.frame * 0.09 + (f.def === "indy" ? 1 : 0));
  const act = m?.active;
  switch (anim) {
    case "idle": return P({ ...GUARD, crouch: 0.08 + breathe * 0.02, armF: [60 + breathe * 3, 100], armB: [40 - breathe * 3, 110] });
    case "walk": { const c = Math.sin(t * 0.25); return P({ ...GUARD, legF: [10 + c * 24, -10 - Math.max(0, c) * 25], legB: [-10 - c * 24, -10 - Math.max(0, -c) * 25] }); }
    case "jump": return P({ lean: 10, crouch: 0, armF: [80, 90], armB: [60, 100], legF: [70, -110], legB: [40, -100] });
    case "crouch": return P({ ...GUARD, crouch: 0.55, lean: 14 });
    case "light": return strike(t, act, len, GUARD, P({ ...GUARD, lean: 14, armF: [90, 0], armB: [30, 120] }), GUARD);
    case "heavy": return strike(t, act, len, P({ ...GUARD, lean: -8, legF: [40, -80] }), P({ lean: -18, crouch: 0.05, armF: [40, 60], armB: [-30, 60], legF: [100, 0], legB: [-14, -4] }), GUARD);
    case "crouchLight": return strike(t, act, len, P({ ...GUARD, crouch: 0.55 }), P({ ...GUARD, crouch: 0.55, lean: 18, armF: [75, 0] }), P({ ...GUARD, crouch: 0.55 }));
    case "crouchHeavy": return strike(t, act, len, P({ ...GUARD, crouch: 0.6 }), P({ lean: -10, crouch: 0.75, armF: [-20, 40], armB: [-40, 30], legF: [86, 0], legB: [-40, -90] }), P({ ...GUARD, crouch: 0.6 }));
    case "airLight": return P({ lean: 12, armF: [95, 0], armB: [50, 100], legF: [70, -100], legB: [30, -90] });
    case "airHeavy": return P({ lean: -10, armF: [40, 60], armB: [10, 80], legF: [110, 0], legB: [20, -100] });
    case "block": return P({ ...GUARD, lean: -6, armF: [120, 130], armB: [110, 140] });
    case "crouchBlock": return P({ ...GUARD, lean: -4, crouch: 0.55, armF: [120, 130], armB: [110, 140] });
    case "hurt": return P({ lean: -26, crouch: 0.15, armF: [-30, 40], armB: [-50, 40], legF: [20, -10], legB: [-20, -6], mouth: 1 });
    case "grabbed": return P({ lean: -20, armF: [110 + Math.sin(t) * 30, 40], armB: [140, 30], legF: [30, -40], legB: [-30, -40], mouth: 1 });
    case "knockdown": {
      const air = f.y < GROUND - 2;
      return P({ lean: -20, armF: [150, 20], armB: [170, 30], legF: [40, -20], legB: [10, -30], lying: air ? Math.min(1, t / 12) * 0.8 : 1, mouth: 1 });
    }
    case "getup": return mix(P({ lying: 1, lean: -20 }), GUARD, t / len);
    case "victory": return f.def === "malik"
      ? P({ lean: -10, armF: [170 + Math.sin(t * 0.3) * 10, 20], armB: [160 - Math.sin(t * 0.3) * 10, 20], legF: [14, -6], legB: [-14, -6], mouth: (t >> 3) % 2 })
      : P({ lean: 4, armF: [90, 10], armB: [-10, 80], legF: [10, -6], legB: [-10, -6], mouth: 0.3 });
    case "defeat": return P({ lean: 30, crouch: 0.3, armF: [-5, 10], armB: [-10, 10], legF: [8, -30], legB: [-8, -30] });
    case "intro": return f.def === "malik"
      ? P({ ...GUARD, armF: [150, 160], mouth: t < 40 ? (t >> 2) % 2 : 0 })
      : P({ ...GUARD, armF: [80 + Math.sin(t * 0.4) * 30, 120] });
    case "taunt": return f.def === "malik"
      ? P({ lean: -8, armF: [150, 20 + Math.sin(t * 0.5) * 20], armB: [30, 150], mouth: (t >> 3) % 2 })
      : P({ lean: 0, armF: [100, 140], armB: [-20, 60], mouth: (t >> 3) % 2 });
    case "special1": return f.def === "malik"
      // lifts the goat over his head, throws it
      ? (t < 18 ? mix(GUARD, P({ lean: -16, armF: [175, 10], armB: [170, 10] }), Math.min(1, t / 12)) : mix(P({ lean: 20, armF: [95, 0], armB: [80, 10] }), GUARD, (t - 18) / 28))
      // flicks coins from the purse
      : (t < 12 ? mix(GUARD, P({ lean: -4, armF: [-20, 90] }), t / 12) : mix(P({ lean: 14, armF: [80, 0] }), GUARD, (t - 12) / 24));
    case "special2": return f.def === "malik"
      // Tarzan: one hand up on the vine, kicking
      ? (t < 22 ? P({ lean: -14, armF: [175, 0], armB: [40, 60], legF: [40, -60], legB: [10, -40] }) : P({ lean: -24, armF: [175, 0], armB: [20, 40], legF: [105, 0], legB: [30, -50] }))
      : f.moveId === "slam"
        ? (t < 26 ? P({ lean: -20, armF: [170, 10], armB: [160, 20] }) : mix(P({ lean: 40, crouch: 0.4, armF: [70, 0], armB: [60, 0] }), GUARD, (t - 26) / 14))
        // the handshake: an arm straight out, a big smile
        : P({ lean: 8, armF: [80, 0], armB: [-10, 70], mouth: 0.3 });
    case "special3": return f.def === "malik"
      // shooing mosquitoes
      ? P({ lean: 6, armF: [100 + Math.sin(t * 0.8) * 40, 40], armB: [120 + Math.cos(t * 0.8) * 40, 40], mouth: (t >> 2) % 2 })
      // chest out, arms wide, then the payback punch
      : t < 52 ? P({ lean: -14, crouch: 0.12, armF: [120, 10], armB: [-60, 10] }) : strike(t - 52, [3, 8], 18, GUARD, P({ ...GUARD, lean: 24, armF: [95, 0] }), GUARD);
    case "super": return f.def === "malik"
      ? (t < 12 ? P({ lean: -10, crouch: 0.2, armF: [30, 140], armB: [20, 140], mouth: 1 }) : P({ lean: 34, crouch: 0.1, armF: [80, 20], armB: [70, 30], legF: [50, -30], legB: [-50, -40], mouth: 1 }))
      : (t < 30 ? P({ lean: -8, armF: [150, 160], armB: [20, 80], mouth: 1 }) : P({ lean: 0, armF: [-40, 10], armB: [-40, 10], mouth: 0.4 }));
    case "superHit": { const a = (t >> 2) % 2; return P({ lean: 24, armF: a ? [95, 0] : [40, 110], armB: a ? [40, 110] : [95, 0], legF: [30, -20], legB: [-30, -10], mouth: 1 }); }
  }
  return GUARD;
}

function fighter(ctx: CanvasRenderingContext2D, f: FighterState, v: View, k: 0 | 1, s: GameState) {
  const d = FIGHTERS[f.def];
  const set = sprites[f.def];
  if (set && set !== "loading" && spriteFighter(ctx, f, set, v.flash?.who === k && v.flash.age < 40, k === 1 && s.p[0].def === s.p[1].def, isRaging(f))) return;
  const c = d.colors;
  const pose = poseOf(f, s);
  const scale = d.h / 190;
  ctx.save();
  ctx.translate(f.x, f.y);
  ctx.scale(f.facing * scale, scale);
  if (pose.lying) {
    ctx.translate(0, -18 * pose.lying);
    ctx.rotate((-Math.PI / 2) * pose.lying);
    ctx.translate(0, 30 * pose.lying);
  }
  // the super's glow
  if (v.flash?.who === k && v.flash.age < 40) {
    ctx.shadowColor = "#ffcf5a"; ctx.shadowBlur = 30;
  }
  const thigh = 48, shin = 46, upper = 36, fore = 34, torso = 66;
  const hipY = -(thigh + shin) * (1 - pose.crouch * 0.5);
  const rad = (a: number) => (a * Math.PI) / 180;
  const limb = (x: number, y: number, a1: number, a2: number, l1: number, l2: number, color: string, wid: number, end?: string) => {
    // a1 from straight down, swung forward; a2 bends the lower part
    const x1 = x + Math.sin(rad(a1)) * l1, y1 = y + Math.cos(rad(a1)) * l1;
    const x2 = x1 + Math.sin(rad(a1 + a2)) * l2, y2 = y1 + Math.cos(rad(a1 + a2)) * l2;
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.strokeStyle = "#1a1210"; ctx.lineWidth = wid + 7;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.strokeStyle = color; ctx.lineWidth = wid;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    if (end) { ctx.fillStyle = end; ctx.strokeStyle = "#1a1210"; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.arc(x2, y2, wid * 0.62, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
    return [x2, y2] as const;
  };
  const lean = rad(pose.lean);
  const shX = Math.sin(lean) * torso, shY = hipY - Math.cos(lean) * torso;
  // back limbs
  limb(-4, hipY, pose.legB[0], pose.legB[1], thigh, shin, shade(c.legs), 20, "#2a1d14");
  limb(shX - 6, shY + 6, pose.armB[0], pose.armB[1], upper, fore, shade(c.body), 16, c.skin);
  // torso: Malik's long kameez, Indy's jacket
  ctx.save();
  ctx.translate(0, hipY);
  ctx.rotate(lean);
  ctx.fillStyle = c.body; ctx.strokeStyle = "#1a1210"; ctx.lineWidth = 4;
  ctx.beginPath();
  if (f.def === "malik") { ctx.moveTo(-24, -torso); ctx.lineTo(24, -torso); ctx.lineTo(32, 34); ctx.lineTo(-32, 34); }
  else { ctx.moveTo(-23, -torso); ctx.lineTo(23, -torso); ctx.lineTo(25, 8); ctx.lineTo(-25, 8); }
  ctx.closePath(); ctx.fill(); ctx.stroke();
  // trim: Malik's waistcoat, Indy's gold zip and coin pouch
  ctx.fillStyle = c.trim;
  if (f.def === "malik") {
    ctx.beginPath(); ctx.moveTo(-22, -torso + 4); ctx.lineTo(-4, -torso + 4); ctx.lineTo(-6, -6); ctx.lineTo(-24, -6); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(22, -torso + 4); ctx.lineTo(8, -torso + 4); ctx.lineTo(10, -6); ctx.lineTo(24, -6); ctx.closePath(); ctx.fill(); ctx.stroke();
  } else {
    ctx.fillRect(-2, -torso + 2, 4, torso + 4);
    ctx.fillStyle = "#8a5a2b"; ctx.beginPath(); ctx.ellipse(16, 2, 10, 12, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#e2b33c"; ctx.beginPath(); ctx.arc(16, -6, 4, 0, Math.PI * 2); ctx.fill();
  }
  // head
  const hy = -torso - 34;
  ctx.fillStyle = c.skin; ctx.beginPath(); ctx.arc(4, hy, 28, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = c.hair;
  ctx.beginPath(); ctx.arc(2, hy - 6, 28, Math.PI * 1.05, Math.PI * 1.95); ctx.closePath(); ctx.fill();
  if (f.def === "malik") { // a beard
    ctx.beginPath(); ctx.moveTo(-14, hy + 8); ctx.quadraticCurveTo(8, hy + 42, 30, hy + 6); ctx.lineTo(26, hy + 14); ctx.quadraticCurveTo(8, hy + 26, -10, hy + 14); ctx.closePath(); ctx.fill();
  }
  // eye and mouth
  ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.ellipse(16, hy - 4, 6, 7, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#1a1210"; ctx.beginPath(); ctx.arc(18, hy - 3, 3, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#1a1210"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(8, hy - 15); ctx.lineTo(23, hy - 13); ctx.stroke();
  const mo = pose.mouth ?? 0;
  ctx.fillStyle = "#5a1d1d";
  ctx.beginPath(); ctx.ellipse(18, hy + 13, 7, 2 + mo * 7, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  // front limbs
  limb(4, hipY, pose.legF[0], pose.legF[1], thigh, shin, c.legs, 20, "#2a1d14");
  const hand = limb(shX + 6, shY + 6, pose.armF[0], pose.armF[1], upper, fore, c.body, 16, c.skin);
  // props in hand
  const m = f.state === "move" ? moveOf(f) : null;
  if (m?.id === "goat" && f.t < 18) goat(ctx, (hand[0] + shX) / 2, shY - 40, 1, false);
  if (m?.id === "tarzan") {
    ctx.strokeStyle = "#3d5a1e"; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(hand[0], hand[1]); ctx.lineTo(hand[0] - 60, -700); ctx.stroke();
  }
  if (m?.id === "absorb" && f.t < 52) {
    ctx.strokeStyle = `rgba(255,207,90,${0.4 + 0.3 * Math.sin(f.t * 0.5)})`; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.ellipse(0, hipY - 40, 70, 110, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
}

function pickFrame(st: Strip, f: FighterState, t: number, len: number): number {
  if (st.by === "air") return f.t < 4 && f.vy < -10 ? 0 : f.vy < -6 ? 1 : f.vy < 6 ? 2 : 3;
  if (st.by === "fall") return f.y < GROUND - 2 ? (f.vy < 0 ? 0 : 1) : Math.min(st.n - 1, 3);
  if (st.keys) { let i = 0; for (let k = 0; k < st.keys.length; k++) if (t >= st.keys[k]) i = k; return Math.min(i, st.n - 1); }
  if (st.loop) return Math.floor(t / (60 / (st.fps ?? 8))) % st.n;
  return Math.min(st.n - 1, Math.floor((t / Math.max(1, len)) * st.n));
}

/** An animation a fighter's sprites don't have yet is drawn with the nearest one they do. */
const FALLBACK: Record<string, string> = { run: "walk", backstep: "walk", roll: "crouch", throw: "heavy", dare: "taunt", special4: "special2", grabSlam: "special2", superHit: "super" };

function spriteFighter(ctx: CanvasRenderingContext2D, f: FighterState, set: SpriteSet, glow: boolean, mirror = false, rage = false): boolean {
  const { anim, t, len } = animOf(f);
  const name = set.anims[anim] ? anim : set.anims[FALLBACK[anim]] ? FALLBACK[anim] : "idle";
  const st = set.anims[name];
  const im = st && img(`${set.base}/${name}.webp${set.v}`);
  if (!st || !im) return false;
  const i = pickFrame(st, f, t, len);
  // the idle stance is drawn a little taller than the hurtbox, like the placeholder figure
  const k = (FIGHTERS[f.def].h * 1.22) / set.guard;
  ctx.save();
  ctx.translate(f.x, f.y);
  ctx.scale(f.facing * k, k);
  if (glow) { ctx.shadowColor = "#ffcf5a"; ctx.shadowBlur = 40; }
  else if (rage) { ctx.shadowColor = "#ff3b1f"; ctx.shadowBlur = 28; }
  // the same fighter on both sides: player 2 gets a different shade, so you can tell them apart
  if (mirror) ctx.filter = "sepia(0.45) hue-rotate(-25deg) saturate(1.6) brightness(0.92)";
  ctx.drawImage(im, i * st.w, 0, st.w, st.h, -st.ax, -st.ay, st.w, st.h);
  ctx.restore();
  return true;
}

/** How big each projectile's picture is drawn, against its hitbox. */
const PROP_SIZE: Record<string, number> = { goat: 2.1, spirit: 1.5, chord: 1.4, shout: 1.3, cannonball: 1.4, boulder: 1.3, peg: 1.6 };

/** A projectile from the thrower's own sprites, if they have one for it. */
function spriteProp(ctx: CanvasRenderingContext2D, p: Projectile, s: GameState): boolean {
  const set = sprites[s.p[p.owner].def];
  if (!set || set === "loading") return false;
  const st = set.props[p.def.kind === "mosquito" ? "mosquito" : p.def.kind];
  const im = st && img(`${set.base}/prop-${p.def.kind === "mosquito" ? "mosquito" : p.def.kind}.webp${set.v}`);
  if (!st || !im) return false;
  const k = (p.def.kind === "stampede" ? 95 : p.def.kind === "coin" ? 40 : Math.max(p.def.w, p.def.h) * (PROP_SIZE[p.def.kind] ?? 1.5)) / Math.max(st.w, st.h);
  // the stampede is a herd of six
  const herd = p.def.kind === "stampede" ? 6 : 1;
  for (let g = 0; g < herd; g++) {
    const i = Math.floor((p.age + g * 3) / (p.def.kind === "stampede" ? 4 : 6)) % st.n;
    ctx.save();
    ctx.translate(p.x - p.facing * g * 52, p.y + (herd > 1 ? ((g * 37) % 60) - 14 : 0));
    ctx.scale(p.facing * k, k);
    ctx.drawImage(im, i * st.w, 0, st.w, st.h, -st.ax, -st.ay, st.w, st.h);
    ctx.restore();
  }
  return true;
}

const shade = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) * 0.78, g = ((n >> 8) & 255) * 0.78, b = (n & 255) * 0.78;
  return `rgb(${r | 0},${g | 0},${b | 0})`;
};

// ---------- projectiles ----------
function goat(ctx: CanvasRenderingContext2D, x: number, y: number, dir: number, running: boolean, t = 0, spin = 0, size = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir * size, size);
  ctx.rotate(spin);
  ctx.strokeStyle = "#1a1210"; ctx.lineWidth = 3.5;
  // legs
  ctx.fillStyle = "#e8e4da";
  const leg = (lx: number, ph: number) => { const a = running ? Math.sin(t * 0.5 + ph) * 0.6 : 0.25; ctx.save(); ctx.translate(lx, 10); ctx.rotate(a); ctx.fillRect(-3, 0, 6, 20); ctx.strokeRect(-3, 0, 6, 20); ctx.restore(); };
  leg(-18, 0); leg(-8, 2); leg(10, 1); leg(18, 3);
  ctx.beginPath(); ctx.ellipse(0, 0, 30, 18, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  // fluffy back
  ctx.beginPath(); for (let i = -2; i <= 2; i++) ctx.arc(i * 10, -14, 7, Math.PI, 0); ctx.fill();
  // head, horns, ear
  ctx.beginPath(); ctx.ellipse(30, -12, 12, 10, -0.4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = "#7a5a3a"; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(26, -20); ctx.quadraticCurveTo(20, -34, 12, -30); ctx.stroke();
  ctx.fillStyle = "#1a1210"; ctx.beginPath(); ctx.arc(34, -14, 2.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#cfc8b8"; ctx.beginPath(); ctx.moveTo(36, -3); ctx.lineTo(40, 8); ctx.lineTo(32, 2); ctx.fill(); // beard
  ctx.restore();
}

function projectile(ctx: CanvasRenderingContext2D, p: Projectile, frame: number) {
  const k = p.def.kind;
  if (k === "goat") goat(ctx, p.x, p.y, p.facing, false, 0, p.age * 0.18 * p.facing, 1.35);
  if (k === "stampede") for (let i = 0; i < 6; i++) goat(ctx, p.x - p.facing * i * 52, p.y + ((i * 37) % 60) - 14, p.facing, true, p.age + i * 3, 0, 1.5);
  if (k === "coin") {
    ctx.save(); ctx.translate(p.x, p.y);
    const sx = Math.abs(Math.cos(p.age * 0.3));
    ctx.scale(Math.max(0.15, sx), 1);
    ctx.fillStyle = "#f2c94c"; ctx.strokeStyle = "#7a5410"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, 14, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#7a5410"; ctx.font = "bold 16px serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("I", 0, 1);
    ctx.restore();
  }
  if (k === "mosquito") {
    ctx.fillStyle = "rgba(40,50,20,0.28)"; ctx.beginPath(); ctx.ellipse(p.x, p.y, p.def.w / 2, p.def.h / 2, 0, 0, Math.PI * 2); ctx.fill();
    for (let i = 0; i < 22; i++) {
      const a = i * 2.4 + frame * 0.21 * (i % 2 ? 1 : -1.3);
      const mx = p.x + Math.cos(a) * (20 + (i * 7) % 34), my = p.y + Math.sin(a * 1.3) * (14 + (i * 5) % 26);
      ctx.fillStyle = "#1a1210"; ctx.beginPath(); ctx.ellipse(mx, my, 5, 3.5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.85)"; ctx.lineWidth = 2;
      const fl = Math.sin(frame * 1.7 + i) * 5;
      ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(mx - 7, my - 6 - fl); ctx.moveTo(mx, my); ctx.lineTo(mx + 7, my - 6 + fl); ctx.stroke();
    }
  }
}

function effect(ctx: CanvasRenderingContext2D, f: Fx) {
  const t = f.age / f.life;
  if (f.kind === "spark") {
    const r = (f.big ? 70 : 42) * (0.4 + t);
    ctx.save(); ctx.translate(f.x, f.y);
    ctx.globalAlpha = 1 - t;
    ctx.fillStyle = f.big ? "#fff3b0" : "#ffffff";
    ctx.beginPath();
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2, rr = i % 2 ? r * 0.35 : r; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "#ff8a2a"; ctx.lineWidth = 4; ctx.stroke();
    ctx.restore();
  }
  if (f.kind === "block") {
    ctx.save(); ctx.globalAlpha = 1 - t;
    ctx.strokeStyle = "#7fd3ff"; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(f.x, f.y, 20 + t * 30, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
}

// ---------- HUD ----------
function hud(ctx: CanvasRenderingContext2D, s: GameState, v: View) {
  const barW = 500, barH = 30, top = 34;
  for (const k of [0, 1] as const) {
    const f = s.p[k], d = FIGHTERS[f.def];
    const left = k === 0;
    const x0 = left ? 40 : W - 40 - barW;
    // the bar: dark frame, red under-damage, gold health
    ctx.fillStyle = "rgba(15,10,8,0.85)"; ctx.fillRect(x0 - 4, top - 4, barW + 8, barH + 8);
    const hp = Math.max(0, f.hp) / MAX_HP;
    const g = ctx.createLinearGradient(0, top, 0, top + barH);
    g.addColorStop(0, hp < 0.25 ? "#ff6a4a" : "#ffe08a"); g.addColorStop(1, hp < 0.25 ? "#b3261e" : "#d29a2a");
    ctx.fillStyle = "#3a1414"; ctx.fillRect(x0, top, barW, barH);
    ctx.fillStyle = g;
    const w = barW * hp;
    ctx.fillRect(left ? x0 + barW - w : x0, top, w, barH);
    ctx.strokeStyle = "#e9c46a"; ctx.lineWidth = 2; ctx.strokeRect(x0 - 4, top - 4, barW + 8, barH + 8);
    // name and title
    ctx.font = "700 26px Cinzel, Georgia, serif"; ctx.textBaseline = "top";
    ctx.textAlign = left ? "left" : "right";
    ctx.fillStyle = "#fff"; ctx.shadowColor = "#000"; ctx.shadowBlur = 6;
    ctx.fillText(d.name.toUpperCase(), left ? x0 : x0 + barW, top + barH + 10);
    ctx.font = "600 15px Inter, system-ui, sans-serif"; ctx.fillStyle = "#e9c46a";
    ctx.fillText(`${d.title}${v.names[k] ? ` · ${v.names[k]}` : ""}`, left ? x0 : x0 + barW, top + barH + 42);
    ctx.shadowBlur = 0;
    // round wins: Indy Coins
    for (let r = 0; r < (s.roundsToWin ?? ROUNDS_TO_WIN); r++) {
      const cx = left ? x0 + barW - 14 - r * 30 : x0 + 14 + r * 30, cy = top + barH + 26;
      ctx.fillStyle = r < f.wins ? "#f2c94c" : "rgba(0,0,0,0.5)"; ctx.strokeStyle = "#7a5410"; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(cx, cy, 11, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    // the super meter, bottom corners
    const mw = 300, mh = 16, my = H - 44, mx = left ? 40 : W - 40 - mw;
    // up to three stocks: the bar fills toward the next one, the number shows how many are banked
    const stocks = Math.floor(f.meter / MAX_METER), maxed = f.meter >= METER_CAP;
    const m = maxed ? 1 : (f.meter % MAX_METER) / MAX_METER, full = stocks >= 1;
    ctx.fillStyle = "rgba(15,10,8,0.85)"; ctx.fillRect(mx - 3, my - 3, mw + 6, mh + 6);
    if (stocks > 0 && !maxed) { ctx.fillStyle = "rgba(255,200,80,0.25)"; ctx.fillRect(mx, my, mw, mh); }
    ctx.fillStyle = maxed ? `hsl(${45 + Math.sin(s.frame * 0.2) * 10},100%,60%)` : "#5aa9e6";
    ctx.fillRect(left ? mx : mx + mw * (1 - m), my, mw * m, mh);
    // the stock count
    const sx = left ? mx + mw + 22 : mx - 22;
    ctx.fillStyle = full ? "#ffd36b" : "rgba(0,0,0,0.55)"; ctx.strokeStyle = "#1a1210"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(sx, my + mh / 2, 15, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.font = "800 18px Cinzel, Georgia, serif"; ctx.fillStyle = full ? "#1a1210" : "#cfd8e3"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(String(stocks), sx, my + mh / 2 + 1);
    ctx.font = "700 14px Inter, system-ui, sans-serif"; ctx.fillStyle = full ? "#ffe08a" : "#cfd8e3";
    ctx.textAlign = left ? "left" : "right"; ctx.textBaseline = "bottom";
    ctx.fillText(full ? "SUPER READY · Special + Heavy" : "POWER", left ? mx : mx + mw, my - 6);
  }
  // the clock
  const secs = Math.ceil(s.clock / 60);
  ctx.fillStyle = "rgba(15,10,8,0.85)"; ctx.fillRect(W / 2 - 46, 22, 92, 62);
  ctx.strokeStyle = "#e9c46a"; ctx.lineWidth = 2; ctx.strokeRect(W / 2 - 46, 22, 92, 62);
  ctx.font = "800 44px Cinzel, Georgia, serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillStyle = secs <= 10 && s.phase === "fight" ? "#ff6a4a" : "#fff";
  ctx.fillText(String(Math.max(0, secs)), W / 2, 56);
}

// The super's cut-in: a gold band sweeps across, the fighter's portrait slides in on it with the move's name.
function cutIn(ctx: CanvasRenderingContext2D, s: GameState, v: View) {
  const f = v.focus!;
  const t = f.age;
  if (t > 44) return;
  const p = s.p[f.who];
  const set = sprites[p.def];
  const fromLeft = f.who === 0;
  const inT = Math.min(1, t / 7), outT = Math.max(0, (t - 36) / 8);
  const ease = (x: number) => 1 - (1 - x) ** 3;
  const slide = (1 - ease(inT)) * W * (fromLeft ? -1 : 1) + ease(outT) * W * (fromLeft ? 1 : -1);
  ctx.save();
  // the world dims behind it
  ctx.fillStyle = `rgba(8,4,16,${0.5 * (1 - outT)})`;
  ctx.fillRect(0, 0, W, H);
  ctx.translate(slide, 0);
  // the band, slanted
  const y = 250, h = 190;
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, "#3a1c08"); g.addColorStop(0.5, "#b8741c"); g.addColorStop(1, "#3a1c08");
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.moveTo(-40, y + 30); ctx.lineTo(W + 40, y - 30); ctx.lineTo(W + 40, y + h - 30); ctx.lineTo(-40, y + h + 30); ctx.closePath(); ctx.fill();
  // speed lines
  ctx.strokeStyle = "rgba(255,230,160,0.55)"; ctx.lineWidth = 3;
  for (let k = 0; k < 14; k++) {
    const ly = y + 12 + ((k * 37 + t * 23) % (h - 20)), lx = ((k * 211 + t * 90 * (fromLeft ? 1 : -1)) % (W + 400) + W + 400) % (W + 400) - 200;
    ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx + 160, ly - 8); ctx.stroke();
  }
  // the portrait
  const pic = set && set !== "loading" && set.anims.portrait ? img(`${set.base}/portrait.webp${set.v}`) : null;
  if (pic) {
    // the whole bust, rising out of the top of the band (never cut at the head), trimmed along the band's lower edge
    const ph = 330, pw = (pic.naturalWidth / pic.naturalHeight) * ph;
    const px = fromLeft ? 90 : W - 90 - pw;
    const bottomAt = (x: number) => y + h + 30 - (60 * (x + 40)) / (W + 80);
    const py = bottomAt(px + pw / 2) - ph + 8;
    ctx.save();
    ctx.beginPath(); ctx.moveTo(-40, -20); ctx.lineTo(W + 40, -20); ctx.lineTo(W + 40, y + h - 30); ctx.lineTo(-40, y + h + 30); ctx.closePath(); ctx.clip();
    ctx.shadowColor = "rgba(0,0,0,0.55)"; ctx.shadowBlur = 18;
    ctx.drawImage(pic, px, py, pw, ph);
    ctx.restore();
  }
  // the move's name
  const name = MOVE_NAMES[`${p.def}:${f.move}`] ?? "Super!";
  ctx.font = "800 54px Cinzel, Georgia, serif"; ctx.textBaseline = "middle"; ctx.textAlign = fromLeft ? "right" : "left";
  const tx = fromLeft ? W - 70 : 70, ty = y + h / 2 - 10;
  ctx.lineWidth = 10; ctx.strokeStyle = "#1a1210"; ctx.strokeText(name, tx, ty);
  const ng = ctx.createLinearGradient(0, ty - 30, 0, ty + 30); ng.addColorStop(0, "#fff6c8"); ng.addColorStop(1, "#ffcf5a");
  ctx.fillStyle = ng; ctx.fillText(name, tx, ty);
  ctx.font = "700 20px Inter, system-ui, sans-serif"; ctx.lineWidth = 6; ctx.strokeText(FIGHTERS[p.def].name.toUpperCase() + " · SUPER", tx, ty + 48);
  ctx.fillStyle = "#fff"; ctx.fillText(FIGHTERS[p.def].name.toUpperCase() + " · SUPER", tx, ty + 48);
  ctx.restore();
}

// "3 HITS" under the attacker's health bar
function combo(ctx: CanvasRenderingContext2D, v: View) {
  const c = v.combo;
  if (!c) return;
  const left = c.side === 0;
  const pop = c.age < 6 ? 1 + (6 - c.age) * 0.06 : 1;
  const alpha = Math.min(1, (70 - c.age) / 15);
  ctx.save();
  ctx.globalAlpha = Math.max(0, alpha);
  ctx.translate(left ? 70 : W - 70, 190);
  ctx.scale(pop, pop);
  ctx.textAlign = left ? "left" : "right"; ctx.textBaseline = "alphabetic";
  ctx.font = "800 64px Cinzel, Georgia, serif"; ctx.lineWidth = 10; ctx.strokeStyle = "#1a1210";
  ctx.strokeText(String(c.n), 0, 0);
  ctx.fillStyle = "#ffcf5a"; ctx.fillText(String(c.n), 0, 0);
  const w = ctx.measureText(String(c.n)).width;
  ctx.font = "800 26px Cinzel, Georgia, serif"; ctx.lineWidth = 7;
  const hx = left ? w + 10 : -w - 10;
  ctx.strokeText("HITS", hx, -6); ctx.fillStyle = "#fff"; ctx.fillText("HITS", hx, -6);
  ctx.restore();
}

// The voice line as a film subtitle at the bottom: who's speaking, the Roman Urdu, and the English under it.
function subtitle(ctx: CanvasRenderingContext2D, c: Caption) {
  const ln = LINES[c.id];
  if (!ln) return;
  const alpha = Math.min(1, c.age / 8, (c.life - c.age) / 12);
  const who = c.id.split("-")[0];
  const name = who === "game" ? "" : who.charAt(0).toUpperCase() + who.slice(1);
  ctx.save();
  ctx.globalAlpha = Math.max(0, alpha);
  ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
  ctx.font = "700 21px Inter, system-ui, sans-serif";
  const lines = wrap(ctx, ln.ur, 600);
  const y0 = H - 92 - (lines.length - 1) * 25 - (ln.en ? 20 : 0);
  ctx.lineJoin = "round"; ctx.lineWidth = 5; ctx.strokeStyle = "rgba(0,0,0,0.85)";
  lines.forEach((l, i) => {
    const text = i === 0 && name ? `${name}: ${l}` : l;
    ctx.strokeText(text, W / 2, y0 + i * 25);
    ctx.fillStyle = "#fff"; ctx.fillText(text, W / 2, y0 + i * 25);
    if (i === 0 && name) {
      // the speaker's name in gold, drawn over the start of the line
      const full = ctx.measureText(text).width;
      ctx.textAlign = "left"; ctx.fillStyle = "#ffd36b"; ctx.fillText(`${name}:`, W / 2 - full / 2, y0); ctx.textAlign = "center";
    }
  });
  if (ln.en) {
    ctx.font = "italic 500 16px Inter, system-ui, sans-serif";
    const y = y0 + lines.length * 25 - 2;
    ctx.lineWidth = 4; ctx.strokeText(ln.en, W / 2, y);
    ctx.fillStyle = "#e6d9c2"; ctx.fillText(ln.en, W / 2, y);
  }
  ctx.restore();
}

function wrap(ctx: CanvasRenderingContext2D, text: string, max: number) {
  const out: string[] = [];
  let cur = "";
  for (const word of text.split(" ")) {
    const t = cur ? `${cur} ${word}` : word;
    if (ctx.measureText(t).width > max && cur) { out.push(cur); cur = word; } else cur = t;
  }
  if (cur) out.push(cur);
  return out;
}

function banner(ctx: CanvasRenderingContext2D, v: View) {
  const b = v.banner;
  if (!b) return;
  const t = b.age;
  const sc = t < 10 ? 0.5 + (t / 10) * 0.6 : t < 16 ? 1.1 - ((t - 10) / 6) * 0.1 : 1;
  const alpha = Math.min(1, (b.life - t) / 12);
  ctx.save();
  ctx.globalAlpha = Math.max(0, alpha);
  ctx.translate(W / 2, H / 2 - 130);
  ctx.scale(sc, sc);
  ctx.font = "800 110px Cinzel, Georgia, serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.lineWidth = 14; ctx.strokeStyle = "#1a1210"; ctx.strokeText(b.text, 0, 0);
  const g = ctx.createLinearGradient(0, -50, 0, 50); g.addColorStop(0, "#fff6c8"); g.addColorStop(1, "#e2a53c");
  ctx.fillStyle = g; ctx.fillText(b.text, 0, 0);
  if (b.sub) {
    ctx.font = "700 34px Inter, system-ui, sans-serif"; ctx.lineWidth = 8; ctx.strokeText(b.sub, 0, 78);
    ctx.fillStyle = "#fff"; ctx.fillText(b.sub, 0, 78);
  }
  ctx.restore();
}

// ---------------------------------------------------------------- auras (drawing only: nothing here touches the fight)

/** A cheap repeatable "random" number in 0..1 from two integers (no Math.random: every viewer draws the same). */
const hash01 = (a: number, b: number) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };

/** Behind a fighter: MSultanr's rage as red flames with embers; a full super meter as a gold pulse. */
function aura(ctx: CanvasRenderingContext2D, f: FighterState, frame: number) {
  if (f.state === "ko" || f.state === "intro") return;
  const rage = isRaging(f), ready = f.meter >= MAX_METER;
  if (!rage && !ready) return;
  const h = FIGHTERS[f.def].h, cx = f.x, feet = f.y, cy = f.y - h * 0.5;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  if (ready) {
    // super ready: a soft gold glow that breathes, and a ring at the feet
    const p = 0.55 + 0.45 * Math.sin(frame / 9);
    const g = ctx.createRadialGradient(cx, cy, h * 0.1, cx, cy, h * 0.75);
    g.addColorStop(0, `rgba(255,214,110,${0.20 * p})`);
    g.addColorStop(0.6, `rgba(255,170,40,${0.10 * p})`);
    g.addColorStop(1, "rgba(255,170,40,0)");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(cx, cy, h * 0.55, h * 0.78, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = `rgba(255,210,90,${0.35 + 0.35 * p})`; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(cx, feet - 4, h * 0.36, h * 0.07, 0, 0, Math.PI * 2); ctx.stroke();
  }
  if (rage) {
    // Rola: a red-orange heat glow, flame tongues licking up around the body, and embers rising
    const g = ctx.createRadialGradient(cx, cy, h * 0.05, cx, cy, h * 0.8);
    g.addColorStop(0, "rgba(255,90,30,0.30)");
    g.addColorStop(0.55, "rgba(220,30,10,0.16)");
    g.addColorStop(1, "rgba(160,0,0,0)");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(cx, cy, h * 0.6, h * 0.85, 0, 0, Math.PI * 2); ctx.fill();
    // soft edges: the flames are drawn blurred (browsers without canvas filters just get crisper flames)
    ctx.filter = "blur(5px)";
    const tongues = 13;
    for (let i = 0; i < tongues; i++) {
      const u = (i + 0.5) / tongues; // across the body
      const x = cx + (u - 0.5) * h * 0.75;
      const flick = Math.sin(frame / 4 + i * 1.7) * 0.5 + 0.5;
      const tall = h * (0.55 + 0.55 * (1 - Math.abs(u - 0.5) * 1.7)) * (0.7 + 0.45 * flick);
      const w = h * 0.075;
      const sway = Math.sin(frame / 7 + i) * w * 0.6;
      const fg = ctx.createLinearGradient(x, feet, x, feet - tall);
      fg.addColorStop(0, "rgba(255,220,90,0.55)");
      fg.addColorStop(0.4, "rgba(255,90,20,0.40)");
      fg.addColorStop(1, "rgba(200,0,0,0)");
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(x - w, feet);
      ctx.quadraticCurveTo(x - w * 0.9 + sway * 0.5, feet - tall * 0.55, x + sway, feet - tall);
      ctx.quadraticCurveTo(x + w * 0.9 + sway * 0.5, feet - tall * 0.55, x + w, feet);
      ctx.closePath(); ctx.fill();
    }
    ctx.filter = "none";
    // embers: each rises over 50 frames, then starts again from the feet
    for (let i = 0; i < 14; i++) {
      const life = 50, t = (frame + Math.floor(hash01(i, 7) * life)) % life, cyc = Math.floor((frame + Math.floor(hash01(i, 7) * life)) / life);
      const x0 = cx + (hash01(i, cyc) - 0.5) * h * 0.8;
      const y = feet - (t / life) * h * 1.1;
      const x = x0 + Math.sin((frame + i * 13) / 6) * 6;
      const a = 1 - t / life, r = 1.5 + hash01(cyc, i) * 2.5;
      ctx.fillStyle = `rgba(255,${120 + Math.floor(100 * a)},40,${0.85 * a})`;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}
