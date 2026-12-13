// The fight simulation: step(state, p1Input, p2Input) advances one frame (1/60 s). No randomness, no clocks, no
// DOM: the same inputs always give the same fight, so it can be replayed or rolled back for online play.
import { ALTS, FIGHTERS, ROSTER, matchIntro } from "./fighters";
import {
  FPS, GROUND, MAX_HP, MAX_METER, METER_CAP, NO_INPUT, ROUND_SECONDS, ROUNDS_TO_WIN, STAGE_W, WALL,
  type FighterDef, type FighterId, type FighterState, type GameEvent, type GameState, type HitBox, type HitDef, type Input,
  type MoveDef, type Projectile, type ProjectileDef,
} from "./types";

const GRAVITY = 0.85;
const BUFFER = 9; // frames a button press is remembered
/** How fast the power meter fills (a super costs 1000): a share of the damage, plus a little for each special used. */
const METER_GAIN = { hit: 1.5, hurt: 1.1, blockAtk: 0.45, blockDef: 0.6, special: 45 };
/** Spam: the same special again within STALE_FRAMES of the last use loses STALE_STEP of its damage each time
 *  (down to STALE_MIN); using a different special, or waiting, resets it */
const STALE_FRAMES = 180, STALE_STEP = 0.15, STALE_MIN = 0.55;
/** frames after getting up, or leaving hitstun/blockstun, in which you can't be thrown (no unescapable throw loops) */
const WAKE_NO_THROW = 10, STUN_NO_THROW = 6;
/** frames at the start of a throw in which the one thrown can break it with Light or Heavy */
const THROW_BREAK = 10;
/** chip damage through a block: a share of the hit (blocking never finishes a fighter: it stops at 1 health) */
const CHIP = { normal: 0.06, super: 0.15 };
const DIR_MEMORY = 10; // frames a direction tapped before Special still counts (↓ then D is enough, no need to hold it)
const INTRO_FRAMES = 170;
const READY_FRAMES = 110;
const KO_FRAMES = 110;
const ROUND_END_FRAMES = 140;

// Moves the simulation makes up itself (the super's flurry, the grab's slam).
const FLURRY: MoveDef = { id: "flurry", anim: "superHit", frames: 56 };
const SLAM: MoveDef = { id: "slam", anim: "grabSlam", frames: 40 };

const def = (f: FighterState): FighterDef => FIGHTERS[f.def];
// King of Fighters movement every fighter has: the backstep (double-tap back), the evasive roll (Light + Heavy,
// with back to roll away), and the throw (close, toward or back + Heavy)
const BACKSTEP: MoveDef = { id: "backstep", anim: "backstep", frames: 20, move: { from: 1, to: 11, vx: -9 }, invuln: [0, 7] };
const ROLL: MoveDef = { id: "roll", anim: "roll", frames: 28, move: { from: 3, to: 20, vx: 11 }, invuln: [2, 20] };
const ROLL_BACK: MoveDef = { id: "rollBack", anim: "roll", frames: 28, move: { from: 3, to: 20, vx: -11 }, invuln: [2, 20] };
const THROW: MoveDef = { id: "throw", anim: "throw", frames: 32 };
// landing from an air attack takes a moment (so a jump-in can't be repeated straight away)
const LAND: MoveDef = { id: "land", anim: "crouch", frames: 6 };
const GEN: Record<string, MoveDef> = { flurry: FLURRY, slam: SLAM, backstep: BACKSTEP, roll: ROLL, rollBack: ROLL_BACK, throw: THROW, land: LAND };
const NORMALS = new Set(["light", "heavy", "crouchLight", "crouchHeavy"]);
const moveOf = (f: FighterState): MoveDef | null =>
  f.moveId ? GEN[f.moveId] ?? def(f).moves[f.moveId] ?? null : null;

function fighter(id: FighterId, x: number, facing: 1 | -1, wins = 0, reviveUsed = false): FighterState {
  return {
    def: id, x, y: GROUND, vx: 0, vy: 0, facing, hp: MAX_HP, meter: 0, state: "idle", moveId: null, t: 0, stun: 0,
    crouching: false, lastHitT: -99, hitsThisMove: 0, stored: 0, absorbed: 0, reviveUsed, lowHpSaid: false,
    tapF: 0, tapB: 0, jumpDir: 0, throwDir: 1,
    prev: NO_INPUT, buf: { light: 0, heavy: 0, special: 0 }, pressDown: false, pressFwd: false, pressBack: false, dirDown: 0, dirFwd: 0, dirBack: 0, rage: 0, noThrow: 0, tauntPaid: false, airUsed: false, staleMove: "", staleN: 0, staleAt: -999, power: 1, combo: 0, wins,
  };
}

export function newGame(a: FighterId, b: FighterId, roundsToWin = ROUNDS_TO_WIN): GameState {
  return {
    frame: 0, phase: "intro", phaseT: 0, round: 1, clock: ROUND_SECONDS * FPS,
    p: [fighter(a, STAGE_W / 2 - 220, 1), fighter(b, STAGE_W / 2 + 220, -1)],
    proj: [], freeze: 0, roundWinner: null, matchWinner: null, events: [], rng: 1, slow: 0, roundsToWin,
  };
}

function newRound(s: GameState) {
  const [a, b] = s.p;
  // the meter carries over between rounds; health and position reset; Malik's revive is once a match
  const ma = a.meter, mb = b.meter;
  s.p = [fighter(a.def, STAGE_W / 2 - 220, 1, a.wins, a.reviveUsed), fighter(b.def, STAGE_W / 2 + 220, -1, b.wins, b.reviveUsed)];
  s.p[0].meter = ma; s.p[1].meter = mb;
  s.proj = [];
  s.round++;
  s.clock = ROUND_SECONDS * FPS;
  s.phase = "ready"; s.phaseT = 0; s.roundWinner = null; s.freeze = 0;
}

const ev = (s: GameState, e: GameEvent) => { s.events.push(e); };
/** A line, or one of its other takes (ALTS), picked by the frame number so both sides of an online match agree. */
const take = (s: GameState, id: string) => { const a = ALTS[id]; return a ? [id, ...a][s.frame % (a.length + 1)] : id; };
const line = (s: GameState, who: 0 | 1, id: string | undefined) => { if (id) ev(s, { kind: "line", line: take(s, id), who }); };

/** Advance one frame. Mutates and returns the state. */
export function step(s: GameState, i0: Input, i1: Input): GameState {
  s.events = [];
  s.frame++;
  const inputs = [i0, i1] as const;
  // remember presses even during hitstop, so inputs aren't lost
  for (const k of [0, 1] as const) remember(s.p[k], inputs[k], s.freeze > 0);
  if (s.freeze > 0) { s.freeze--; for (const k of [0, 1] as const) s.p[k].prev = inputs[k]; return s; }
  // slow motion: the fight moves one frame in three
  if (s.slow > 0) { s.slow--; if (s.slow % 3 !== 0) { for (const k of [0, 1] as const) s.p[k].prev = inputs[k]; return s; } }
  s.phaseT++;

  switch (s.phase) {
    case "intro":
    {
      // a matchup intro when there is one for these two (the one first in the roster speaks first), else their own
      const [a, b] = [s.p[0].def, s.p[1].def], ma = matchIntro(a, b), mb = matchIntro(b, a);
      const first: 0 | 1 = ma && mb && ROSTER.indexOf(b) < ROSTER.indexOf(a) ? 1 : 0;
      const say = (k: 0 | 1) => line(s, k, (k === 0 ? ma && mb && ma : ma && mb && mb) || def(s.p[k]).lines.intro);
      if (s.phaseT === 1) { s.p[0].state = "intro"; s.p[1].state = "intro"; say(first); }
      if (s.phaseT === 70) say((1 - first) as 0 | 1);
    }
      if (s.phaseT >= INTRO_FRAMES) { s.phase = "ready"; s.phaseT = 0; s.p[0].state = "idle"; s.p[1].state = "idle"; }
      break;
    case "ready":
      if (s.phaseT === 1) ev(s, { kind: "round" });
      if (s.phaseT === 12) { const who = (s.round % 2 === 1 ? 0 : 1) as 0 | 1; const L = def(s.p[who]).lines; line(s, who, s.round > 1 && L.round2 ? L.round2 : L.round); }
      if (s.phaseT >= READY_FRAMES) { s.phase = "fight"; s.phaseT = 0; ev(s, { kind: "fight" }); ev(s, { kind: "sfx", sfx: "bell" }); }
      break;
    case "fight":
      s.clock--;
      if (s.clock <= 0) { timeOver(s); break; }
      break;
    case "ko":
      if (s.phaseT >= KO_FRAMES) endRound(s);
      break;
    case "roundEnd":
      if (s.phaseT === 40 && (s.roundWinner === 0 || s.roundWinner === 1) && s.p[s.roundWinner].hp >= MAX_HP) line(s, s.roundWinner, def(s.p[s.roundWinner]).lines.perfect);
      if (s.phaseT >= ROUND_END_FRAMES) {
        // the first to the target wins; level on it (a drawn last round) plays one more
        const [a, b] = s.p, t = s.roundsToWin ?? ROUNDS_TO_WIN;
        const champ = a.wins >= t && a.wins > b.wins ? 0 : b.wins >= t && b.wins > a.wins ? 1 : -1;
        if (champ >= 0) {
          s.phase = "matchEnd"; s.phaseT = 0; s.matchWinner = champ as 0 | 1;
        } else newRound(s);
      }
      break;
    case "matchEnd": {
      const w = s.matchWinner!;
      if (s.phaseT === 10) line(s, w, def(s.p[w]).lines.win);
      if (s.phaseT === 230) line(s, (1 - w) as 0 | 1, def(s.p[1 - w]).lines.lose);
      break;
    }
  }

  const live = s.phase === "fight";
  for (const k of [0, 1] as const) {
    const f = s.p[k], o = s.p[1 - k];
    update(s, k, f, o, live ? inputs[k] : NO_INPUT, live);
    f.prev = inputs[k];
  }
  // safety net: nobody stays "grabbed" once the one holding them has stopped (they drop to the floor)
  for (const k of [0, 1] as const) {
    const f = s.p[k], o = s.p[1 - k];
    if (f.state === "grabbed" && !(o.state === "move" && (o.moveId === "throw" || o.moveId === "slam"))) {
      f.state = "knockdown"; f.stun = 30; f.vx = 0; f.vy = 0; f.y = Math.min(f.y, GROUND - 1);
    }
  }
  separate(s);
  if (live || s.phase === "ko") { hits(s); projectiles(s); }
  for (const k of [0, 1] as const) checkHealth(s, k);
  return s;
}

// (presses wait out the hit-pause: a special pressed as the punch lands still cancels it)
function remember(f: FighterState, i: Input, paused = false) {
  let pressed = false;
  for (const b of ["light", "heavy", "special"] as const) {
    if (i[b] && !f.prev[b]) { f.buf[b] = BUFFER; pressed = true; }
    else if (f.buf[b] > 0 && !paused) f.buf[b]--;
  }
  const fwdNow = f.facing === 1 ? i.right : i.left, backNow = f.facing === 1 ? i.left : i.right;
  f.dirDown = i.down ? DIR_MEMORY : Math.max(0, f.dirDown - 1);
  f.dirFwd = fwdNow ? DIR_MEMORY : Math.max(0, f.dirFwd - 1);
  f.dirBack = backNow ? DIR_MEMORY : Math.max(0, f.dirBack - 1);
  if (pressed) {
    // the direction held now, or the last one tapped just before (down wins over a side)
    const down = i.down || (!fwdNow && !backNow && f.dirDown > 0);
    f.pressDown = down;
    f.pressFwd = !down && (fwdNow || (!backNow && f.dirFwd > 0 && f.dirFwd >= f.dirBack));
    f.pressBack = !down && !f.pressFwd && (backNow || f.dirBack > 0);
  }
  else if (!f.buf.light && !f.buf.heavy && !f.buf.special) { f.pressDown = false; f.pressFwd = false; f.pressBack = false; }
}

const grounded = (f: FighterState) => f.y >= GROUND - 0.01;
const free = (f: FighterState) => f.state === "idle" || f.state === "walk" || f.state === "run" || f.state === "crouch";

function start(s: GameState, k: 0 | 1, f: FighterState, id: string) {
  const m = GEN[id] ?? def(f).moves[id];
  if (!m) return;
  if (m.cost && f.meter < m.cost) return;
  // one projectile on screen at a time per fighter (supers excepted): no endless coin or goat spam
  if (m.projectile && !m.cost && s.proj.some((p) => p.owner === k && p.hitsLeft > 0)) return;
  // Rola can't be topped up: it runs out, then needs a rest before it can be used again
  if (m.kind === "rage" && f.rage > 0) return;
  if (m.cost) f.meter -= m.cost;
  const d = def(f);
  const special = [d.map.special, d.map.specialFwd, d.map.specialDown, d.map.specialBack].includes(id);
  f.power = 1;
  if (special) {
    f.staleN = id === f.staleMove && s.frame - f.staleAt < STALE_FRAMES ? f.staleN + 1 : 0;
    f.staleMove = id; f.staleAt = s.frame;
    f.power = Math.max(STALE_MIN, 1 - STALE_STEP * f.staleN);
  }
  f.state = "move"; f.moveId = id; f.t = 0; f.hitsThisMove = 0; f.lastHitT = -99; f.stored = 0; f.absorbed = 0;
  if (!m.air) f.vx = 0;
  f.buf = { light: 0, heavy: 0, special: 0 };
  f.pressDown = false; f.pressFwd = false; f.pressBack = false;
  if (m.kind === "rage") f.rage = RAGE_FRAMES + RAGE_REST;
  // the move's own sound and voice line, tagged with the move (the sound board can swap them per move)
  ev(s, { kind: "move", who: k, move: id });
  if (m.sfx) ev(s, { kind: "sfx", sfx: m.sfx, who: k, move: id });
  if (m.line) ev(s, { kind: "line", line: take(s, m.line), who: k, move: id });
  // the focus: a super stops the world for its cut-in; a special for a blink
  if (m.cost) { ev(s, { kind: "flash", who: k }); ev(s, { kind: "sfx", sfx: "super", who: k }); ev(s, { kind: "focus", who: k, big: true, move: id }); s.freeze = Math.max(s.freeze, 44); }
  else if (special) {
    if (m.kind !== "rage") f.meter = Math.min(METER_CAP, f.meter + METER_GAIN.special * f.power); ev(s, { kind: "focus", who: k, move: id }); s.freeze = Math.max(s.freeze, 7); }
  if (m.kind === "tarzan" && !m.sfx) ev(s, { kind: "sfx", sfx: "vine", who: k });
  if (m.kind === "grab") ev(s, { kind: "sfx", sfx: "grab", who: k });
}

const ABSORB_MAX = 130; // most extra damage Indy's absorb can pay back
const RAGE_FRAMES = 600, RAGE_REST = 300; // 10 s of rage, then 5 s before it can be used again
const raging = (f: FighterState) => f.rage > RAGE_REST;
/** For the renderer: MSultanr is in his Rola rage (30% more damage, faster feet). */
export const isRaging = raging;
/** Special alone, down + Special, toward + Special, or back + Special (for the fighters that have one). */
function pickSpecial(d: FighterDef, down: boolean, toward: boolean, back: boolean): string {
  if (down) return d.map.specialDown;
  if (toward) return d.map.specialFwd;
  if (back && d.map.specialBack) return d.map.specialBack;
  return d.map.special;
}

function update(s: GameState, k: 0 | 1, f: FighterState, o: FighterState, i: Input, live: boolean) {
  const d = def(f);
  if (f.rage > 0) f.rage--;
  if (f.noThrow > 0) f.noThrow--;
  const speed = raging(f) ? 1.2 : 1;
  const fwd = f.facing === 1 ? i.right : i.left;
  const back = f.facing === 1 ? i.left : i.right;

  // turn to face the opponent whenever free on the ground
  if (grounded(f) && (free(f) || f.state === "intro")) f.facing = o.x >= f.x ? 1 : -1;
  if (f.tapF > 0) f.tapF--;
  if (f.tapB > 0) f.tapB--;
  const ready = (n: number) => n > 0 && n < BUFFER - 1;

  // a normal that touched (hit or blocked) can be cancelled into a special or the super: the KOF combo
  if (live && f.state === "move" && f.moveId && NORMALS.has(f.moveId) && f.hitsThisMove > 0 && f.t < (moveOf(f)?.frames ?? 0) - 2) {
    const b = f.buf;
    if (b.special && b.heavy && f.meter >= MAX_METER) return start(s, k, f, d.map.super);
    if (ready(b.special) && !b.heavy) {
      return start(s, k, f, pickSpecial(d, i.down || f.pressDown, fwd || f.pressFwd, back || f.pressBack));
    }
  }

  if (live && free(f) && grounded(f)) {
    const b = f.buf;
    // a press waits 2 frames, so two buttons pressed together (super, roll) are seen as a pair
    if (b.special && b.heavy && f.meter >= MAX_METER) return start(s, k, f, d.map.super);
    if (b.light && b.heavy) return start(s, k, f, back ? "rollBack" : "roll");
    if (b.light && b.special && d.moves.antiAir) return start(s, k, f, "antiAir");
    if (i.taunt && !f.prev.taunt) return start(s, k, f, d.map.taunt);
    const down = i.down || f.pressDown, toward = fwd || f.pressFwd;
    // the throw: close, toward or back + Heavy (can't be blocked; jump or roll out of it)
    if (ready(b.heavy) && !b.light && !b.special && !down && (toward || back) && canThrow(f, o)) {
      f.state = "move"; f.moveId = "throw"; f.t = 0; f.vx = 0; f.hitsThisMove = 1; f.throwDir = back && !toward ? -1 : 1;
      f.buf = { light: 0, heavy: 0, special: 0 };
      o.state = "grabbed"; o.moveId = null; o.t = 0; o.vx = 0; o.vy = 0;
      line(s, k, d.lines.throw);
      // only a press from now on (or one in the last 3 frames: pressing at the same moment) breaks it
      for (const b of ["light", "heavy", "special"] as const) if (o.buf[b] < BUFFER - 3) o.buf[b] = 0;
      ev(s, { kind: "sfx", sfx: "grab", who: k });
      return;
    }
    if (ready(b.special) && !b.heavy) return start(s, k, f, pickSpecial(d, down, toward, back || f.pressBack));
    if (ready(b.heavy) && !b.light && !b.special) return start(s, k, f, down ? d.map.crouchHeavy : d.map.heavy);
    if (ready(b.light) && !b.heavy) return start(s, k, f, down ? d.map.crouchLight : d.map.light);
    // double taps: forward runs, back backsteps
    const fwdTap = fwd && !(f.facing === 1 ? f.prev.right : f.prev.left);
    const backTap = back && !(f.facing === 1 ? f.prev.left : f.prev.right);
    if (backTap) { if (f.tapB > 0) { f.tapB = 0; return start(s, k, f, "backstep"); } f.tapB = 12; }
    if (fwdTap) { if (f.tapF > 0) { f.tapF = 0; f.state = "run"; } else f.tapF = 12; }
    if (i.up) {
      // a short wind-up; let go of up before it ends for a short hop
      f.state = "prejump"; f.t = 0; f.vx = 0;
      f.jumpDir = i.right ? 1 : i.left ? -1 : 0;
    } else if (i.down) { f.state = "crouch"; f.vx = 0; }
    else if (fwd && f.state === "run") { f.vx = d.walk * 2.3 * speed * f.facing; }
    else if (fwd) { f.state = "walk"; f.vx = d.walk * speed * f.facing; }
    else if (back) { f.state = "walk"; f.vx = -d.backWalk * f.facing; }
    else { f.state = "idle"; f.vx = 0; }
  }
  f.crouching = f.state === "crouch" || (f.state === "move" && (f.moveId === "crouchLight" || f.moveId === "crouchHeavy")) || (f.state === "blockstun" && i.down);

  if (live && f.state === "jump" && !f.airUsed && (f.buf.light || f.buf.heavy)) { f.airUsed = true; start(s, k, f, f.buf.heavy ? d.map.airHeavy : d.map.airLight); }

  f.t++;
  switch (f.state) {
    case "prejump":
      if (f.t >= 4) {
        const hop = !i.up;
        f.state = "jump"; f.t = 0; f.airUsed = false;
        f.vy = d.jumpV * (hop ? 0.72 : 1);
        f.vx = f.jumpDir * d.jumpX * (hop ? 1.15 : 1);
        ev(s, { kind: "sfx", sfx: "jump", who: k });
      }
      break;
    case "move": {
      const m = moveOf(f)!;
      if (m.move && f.t >= m.move.from && f.t <= m.move.to) {
        f.vx = m.move.vx * f.facing;
        if (m.move.vy !== undefined && f.t === m.move.from) f.vy = m.move.vy;
      } else if (!m.air && grounded(f)) f.vx = 0;
      if (m.throwAt !== undefined && f.t === m.throwAt && m.projectile) {
        for (const p of Array.isArray(m.projectile) ? m.projectile : [m.projectile]) spawn(s, k, f, p);
      }
      if (m.kind === "taunt" && f.t === m.frames - 1 && !f.tauntPaid) { f.tauntPaid = true; f.meter = Math.min(METER_CAP, f.meter + 250); }
      if (f.moveId === "flurry") flurry(s, k, f, o);
      if (f.moveId === "slam") slam(s, k, f, o);
      if (f.moveId === "throw") throwStep(s, k, f, o);
      // an air attack ends when you land; a jumping special (Tarzan) lands into its recovery
      if (m.air && grounded(f) && f.t > 2) { f.moveId = "land"; f.t = 0; f.vx = 0; break; }
      if (f.t >= m.frames) { f.moveId = null; f.state = grounded(f) ? "idle" : "jump"; }
      break;
    }
    case "hitstun":
    case "blockstun":
      if (--f.stun <= 0 && grounded(f)) { f.state = "idle"; f.combo = 0; f.noThrow = STUN_NO_THROW; }
      break;
    case "knockdown":
      if (grounded(f) && --f.stun <= 0) { f.state = "getup"; f.t = 0; }
      break;
    case "getup":
      if (f.t >= 24) { f.state = "idle"; f.combo = 0; f.noThrow = WAKE_NO_THROW; }
      break;
  }

  // physics
  if (f.state !== "grabbed") {
    f.x += f.vx;
    if (!grounded(f) || f.vy < 0) {
      f.vy += GRAVITY;
      f.y += f.vy;
      if (f.y >= GROUND) {
        f.y = GROUND; f.vy = 0;
        if (f.state === "jump") { f.state = "idle"; f.vx = 0; ev(s, { kind: "sfx", sfx: "land", who: k }); }
        if (f.state === "knockdown" || f.state === "ko") { f.vx = 0; ev(s, { kind: "sfx", sfx: "slam" }); ev(s, { kind: "shake" }); }
        if (f.state === "move" && moveOf(f)?.kind === "tarzan") f.vx = 0;
      }
    }
    if ((f.state === "hitstun" || f.state === "blockstun") && grounded(f)) f.vx *= 0.82;
  }
  f.x = Math.max(WALL, Math.min(STAGE_W - WALL, f.x));
}

// Fighters can't stand inside each other.
function separate(s: GameState) {
  const [a, b] = s.p;
  if (a.state === "grabbed" || b.state === "grabbed" || a.state === "knockdown" || b.state === "knockdown") return;
  const minGap = (FIGHTERS[a.def].w + FIGHTERS[b.def].w) / 2;
  // only when their bodies overlap vertically too (one can jump over the other)
  if (Math.abs(a.y - b.y) > 120) return;
  const gap = Math.abs(a.x - b.x);
  if (gap >= minGap) return;
  const push = (minGap - gap) / 2;
  const dir = a.x <= b.x ? -1 : 1;
  a.x += dir * push; b.x -= dir * push;
  for (const f of [a, b]) f.x = Math.max(WALL, Math.min(STAGE_W - WALL, f.x));
  // pinned against a wall: the other one moves
  if (Math.abs(a.x - b.x) < minGap - 1) {
    if (a.x <= WALL + 1 || a.x >= STAGE_W - WALL - 1) b.x = a.x - dir * minGap;
    else a.x = b.x + dir * minGap;
  }
}

interface Rect { x: number; y: number; w: number; h: number }
const overlap = (a: Rect, b: Rect) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

function hurtbox(f: FighterState): Rect {
  const d = def(f);
  // a knocked-down fighter lying on the floor can't be hit
  const h = f.state === "knockdown" && grounded(f) ? 0 : f.crouching ? d.h * 0.62 : d.h;
  return { x: f.x - d.w / 2, y: f.y - h, w: d.w, h };
}

function worldBox(f: FighterState, b: HitBox): Rect {
  const x = f.facing === 1 ? f.x + b.x : f.x - b.x - b.w;
  return { x, y: f.y + b.y, w: b.w, h: b.h };
}

const invulnerable = (f: FighterState) => {
  if (f.state === "getup" || f.state === "ko" || f.state === "grabbed" || f.state === "intro") return true;
  // a throw or a grab's slam plays out untouched (a stray projectile used to break it and leave the other one stuck)
  if (f.state === "move" && (f.moveId === "throw" || f.moveId === "slam")) return true;
  if (f.state === "knockdown" && grounded(f)) return true;
  const m = f.state === "move" ? moveOf(f) : null;
  return !!(m?.invuln && f.t >= m.invuln[0] && f.t <= m.invuln[1]);
};

function blocking(f: FighterState, attackerX: number, level: HitDef["level"]): boolean {
  if (level === "grab") return false;
  if (!grounded(f)) return false;
  if (!(free(f) || f.state === "blockstun")) return false;
  const i = f.prev;
  const holdingBack = attackerX > f.x ? i.left : i.right;
  if (!holdingBack) return false;
  if (level === "low") return i.down;
  if (level === "overhead") return !i.down;
  return true;
}

function hits(s: GameState) {
  for (const k of [0, 1] as const) {
    const a = s.p[k], v = s.p[1 - k];
    if (a.state !== "move") continue;
    const m = moveOf(a);
    if (!m?.hit || !m.active) continue;
    if (a.t < m.active[0] || a.t > m.active[1]) continue;
    const every = m.hit.rehitEvery;
    if (a.hitsThisMove > 0 && (!every || a.t - a.lastHitT < every)) continue;
    if (invulnerable(v)) continue;
    { const vm = v.state === "move" ? moveOf(v) : null; if (vm?.antiAirInvuln && !grounded(a) && v.t >= vm.antiAirInvuln[0] && v.t <= vm.antiAirInvuln[1]) continue; }
    if (!overlap(worldBox(a, m.hit.box), hurtbox(v))) continue;
    if (m.kind === "grab") {
      // a grab needs the victim on the ground and not already being hit
      if (!grounded(v) || v.state === "hitstun" || v.state === "blockstun" || v.state === "prejump" || v.noThrow > 0) continue;
      a.hitsThisMove++; a.lastHitT = a.t;
      v.state = "grabbed"; v.moveId = null; v.t = 0; v.vx = 0; v.vy = 0;
      a.moveId = "slam"; a.t = 0;
      line(s, k, def(a).lines.slam);
      ev(s, { kind: "sfx", sfx: "handshake", who: k });
      continue;
    }
    // Indy's absorb only punches back if it took a hit (it's a counter, not a free attack); the payback is capped
    if (m.kind === "absorb" && a.absorbed === 0) continue;
    let hit = a.power < 1 ? { ...m.hit, damage: m.hit.damage * a.power } : m.hit;
    if (m.kind === "absorb") hit = { ...hit, damage: hit.damage + Math.min(ABSORB_MAX, Math.round(a.stored * 1.1)) };
    a.hitsThisMove++; a.lastHitT = a.t;
    if (m.kind === "absorb") ev(s, { kind: "sfx", sfx: "release", who: k });
    const landed = apply(s, k, a.x, hit, v, m.cost ? "super" : hit.damage >= 90 ? "heavy" : "light");
    if (landed && m.kind === "rush") { a.moveId = "flurry"; a.t = 0; v.state = "hitstun"; v.stun = 60; v.vx = 0; }
  }
}

/** Hit or block. Returns true when it hit. */
function apply(s: GameState, k: 0 | 1, fromX: number, hit: HitDef, v: FighterState, weight: "light" | "heavy" | "super"): boolean {
  const a = s.p[k];
  const dir = fromX <= v.x ? 1 : -1;
  // Indy's absorb stance takes the hit without flinching
  if (v.state === "move" && v.moveId && def(v).moves[v.moveId]?.kind === "absorb" && v.t >= 4 && v.t < 50 && hit.level !== "grab" && weight !== "super") {
    const dmg = Math.round(hit.damage * 0.5);
    v.hp -= dmg; v.stored += hit.damage; v.absorbed++;
    v.meter = Math.min(METER_CAP, v.meter + dmg);
    ev(s, { kind: "sfx", sfx: "absorb", who: (1 - k) as 0 | 1 });
    ev(s, { kind: "block", x: v.x, y: v.y - 120 });
    s.freeze = 5;
    if (v.absorbed >= 2) v.t = 50; // full: pay it back now
    return false;
  }
  if (blocking(v, fromX, hit.level)) {
    const chip = Math.round(hit.damage * (weight === "super" ? CHIP.super : CHIP.normal));
    v.hp = Math.max(Math.min(v.hp, 1), v.hp - chip);
    v.state = "blockstun"; v.stun = hit.blockstun; v.vx = dir * hit.push * 0.6; v.moveId = null;
    a.meter = Math.min(METER_CAP, a.meter + hit.damage * METER_GAIN.blockAtk);
    v.meter = Math.min(METER_CAP, v.meter + hit.damage * METER_GAIN.blockDef);
    ev(s, { kind: "block", x: v.x - dir * 20, y: v.y - 110 });
    ev(s, { kind: "sfx", sfx: "block" });
    s.freeze = 4;
    return false;
  }
  const scale = Math.max(0.4, 1 - 0.12 * v.combo) * (raging(a) ? 1.3 : 1);
  const dmg = Math.round(hit.damage * scale);
  v.hp -= dmg;
  v.combo++;
  a.meter = Math.min(METER_CAP, a.meter + dmg * METER_GAIN.hit);
  v.meter = Math.min(METER_CAP, v.meter + dmg * METER_GAIN.hurt);
  v.moveId = null; v.t = 0;
  if (hit.knockdown || !grounded(v)) {
    v.state = "knockdown"; v.stun = 40; v.vy = hit.launch ?? -9; v.vx = dir * Math.max(5, hit.push * 0.6);
    v.y = Math.min(v.y, GROUND - 1);
  } else {
    v.state = "hitstun"; v.stun = hit.hitstun; v.vx = dir * hit.push;
  }
  // against the wall the attacker is pushed back instead
  if (v.x <= WALL + 2 || v.x >= STAGE_W - WALL - 2) a.vx = -dir * hit.push * 0.7;
  s.freeze = weight === "super" ? 14 : weight === "heavy" ? 9 : 6;
  // the first hit of a super: the one hit says something about it
  if (weight === "super" && v.combo === 1) line(s, (1 - k) as 0 | 1, def(v).lines.hurt);
  ev(s, { kind: "hit", x: v.x - dir * 15, y: v.y - (v.crouching ? 70 : 120), big: weight !== "light", who: (1 - k) as 0 | 1 });
  ev(s, { kind: "sfx", sfx: weight === "light" ? "hit" : "heavyHit" });
  if (weight !== "light") ev(s, { kind: "shake", big: weight === "super" });
  return true;
}

// Malik's super, once it connects: five blows, the last one launches.
function flurry(s: GameState, k: 0 | 1, f: FighterState, o: FighterState) {
  f.vx = 0;
  o.x = f.x + f.facing * 80;
  if (f.t % 10 === 0 && f.t <= 50) {
    const last = f.t === 50;
    o.hp -= last ? 96 : 56;
    o.state = last ? "knockdown" : "hitstun";
    o.stun = last ? 50 : 30;
    if (last) { o.vy = -12; o.vx = f.facing * 9; o.y = GROUND - 1; }
    s.freeze = last ? 16 : 4;
    ev(s, { kind: "hit", x: o.x - f.facing * 15, y: o.y - 120 - (f.t % 20), big: true, who: (1 - k) as 0 | 1 });
    ev(s, { kind: "sfx", sfx: "heavyHit" });
    ev(s, { kind: "shake", big: last });
  }
}

// Indy's handshake, once it grabs: a slam.
function slam(s: GameState, k: 0 | 1, f: FighterState, o: FighterState) {
  f.vx = 0;
  // the arc in plain arithmetic: Math.sin can differ between browsers, which would split an online match
  if (f.t < 26) { o.x = f.x + f.facing * 70; const p = f.t / 26; o.y = GROUND - 4 * p * (1 - p) * 90; }
  if (f.t === 26) {
    o.y = GROUND; o.hp -= Math.round(120 * f.power); o.state = "knockdown"; o.stun = 46; o.vy = -6; o.vx = f.facing * 4; o.y = GROUND - 1;
    s.freeze = 10;
    ev(s, { kind: "hit", x: o.x, y: GROUND - 40, big: true, who: (1 - k) as 0 | 1 });
    ev(s, { kind: "sfx", sfx: "slam" });
    ev(s, { kind: "shake", big: true });
    f.meter = Math.min(METER_CAP, f.meter + 90);
  }
}

// Who can be thrown: on the ground, not already being hit, knocked down or untouchable.
function canThrow(f: FighterState, o: FighterState) {
  if (!grounded(o) || invulnerable(o) || o.noThrow > 0) return false;
  if (o.state === "hitstun" || o.state === "blockstun" || o.state === "knockdown" || o.state === "getup" || o.state === "grabbed" || o.state === "prejump") return false;
  return Math.abs(o.x - f.x) < (def(f).w + def(o).w) / 2 + 34;
}

function throwStep(s: GameState, k: 0 | 1, f: FighterState, o: FighterState) {
  f.vx = 0;
  // the break: Light or Heavy pressed quickly frees the one being thrown; both stagger apart
  if (f.t <= THROW_BREAK && (o.buf.light > 0 || o.buf.heavy > 0)) {
    const dir = o.x >= f.x ? 1 : -1;
    for (const [w, side] of [[f, -dir], [o, dir]] as const) {
      w.state = "blockstun"; w.stun = 14; w.moveId = null; w.t = 0; w.vx = side * 7; w.buf = { light: 0, heavy: 0, special: 0 };
    }
    ev(s, { kind: "block", x: (f.x + o.x) / 2, y: GROUND - 120 });
    ev(s, { kind: "sfx", sfx: "block" });
    s.freeze = 6;
    return;
  }
  if (f.t < 12) { o.x = f.x + f.facing * 62; o.y = GROUND; }
  if (f.t === 12) {
    // over the shoulder: they land behind you
    if (f.throwDir < 0) o.x = f.x - f.facing * 62;
    const dir = f.facing * f.throwDir;
    o.hp -= 90; o.state = "knockdown"; o.stun = 44; o.vy = -8; o.vx = dir * 7; o.y = GROUND - 1;
    f.meter = Math.min(METER_CAP, f.meter + 80);
    s.freeze = 9;
    ev(s, { kind: "hit", x: o.x, y: GROUND - 90, big: true, who: (1 - k) as 0 | 1 });
    ev(s, { kind: "sfx", sfx: "slam" });
    ev(s, { kind: "shake", big: true });
  }
}

function spawn(s: GameState, k: 0 | 1, f: FighterState, p: ProjectileDef) {
  const o = s.p[1 - k];
  s.proj.push({
    owner: k, def: p, x: p.fromSky ? o.x + p.x * f.facing : f.x + p.x * f.facing, y: p.fromSky ? p.y : f.y + p.y, vx: p.vx * f.facing, vy: p.vy ?? 0,
    age: 0, hitsLeft: p.hits, facing: f.facing, cool: 0, power: f.power,
  });
  if (p.kind === "goat") ev(s, { kind: "sfx", sfx: "goat", who: k });
  if (p.kind === "coin") ev(s, { kind: "sfx", sfx: "coin", who: k });
  if (p.kind === "cannonball") ev(s, { kind: "sfx", sfx: "cannon", who: k });
  if (p.kind === "chord") ev(s, { kind: "sfx", sfx: "chord", who: k });
  if (p.kind === "boulder") ev(s, { kind: "sfx", sfx: "trebuchet", who: k });
}

function projectiles(s: GameState) {
  for (const p of s.proj) {
    p.age++;
    if (p.cool > 0) p.cool--;
    p.vy += p.def.gravity ?? 0;
    p.x += p.vx; p.y += p.vy;
    if (p.def.bounce && p.y > GROUND - p.def.h / 2) {
      p.y = GROUND - p.def.h / 2; p.vy = -Math.abs(p.vy) * p.def.bounce;
      if (Math.abs(p.vy) < 2) p.vy = -5; // coins keep hopping
    } else if (p.y > GROUND - p.def.h / 2) { p.y = GROUND - p.def.h / 2; p.vy = 0; }
  }
  // opposing projectiles cancel each other (the stampede runs through everything)
  for (const a of s.proj) for (const b of s.proj) {
    if (a.owner >= b.owner || a.hitsLeft <= 0 || b.hitsLeft <= 0) continue;
    if (!overlap(pRect(a), pRect(b))) continue;
    if (a.def.kind !== "stampede") a.hitsLeft--;
    if (b.def.kind !== "stampede") b.hitsLeft--;
    ev(s, { kind: "block", x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  }
  for (const p of s.proj) {
    if (p.hitsLeft <= 0 || p.cool > 0) continue;
    const v = s.p[1 - p.owner];
    if (invulnerable(v) || !overlap(pRect(p), hurtbox(v))) continue;
    p.hitsLeft--;
    p.cool = p.def.hit.rehitEvery ?? 999;
    const weight = p.def.kind === "stampede" ? "super" : p.def.hit.damage >= 90 ? "heavy" : "light";
    // which way to block: away from the thrower (a boulder dropping straight onto you, or a coin that has passed
    // behind you, would otherwise make it a guess)
    apply(s, p.owner, s.p[p.owner].x, p.power < 1 ? { ...p.def.hit, damage: p.def.hit.damage * p.power } : p.def.hit, v, weight);
    if (weight === "super") s.freeze = 3;
  }
  s.proj = s.proj.filter((p) => p.hitsLeft > 0 && p.age < p.def.life && p.x > -200 && p.x < STAGE_W + 200);
}

const pRect = (p: Projectile): Rect => ({ x: p.x - p.def.w / 2, y: p.y - p.def.h / 2, w: p.def.w, h: p.def.h });

function checkHealth(s: GameState, k: 0 | 1) {
  const f = s.p[k];
  if (f.hp < 0 && s.phase !== "fight") f.hp = 0;
  const d = def(f);
  if (s.phase !== "fight") return;
  if (f.hp <= 0 && d.lines.revive && !f.reviveUsed) {
    // Malik: "Bimari itni jaldi nahi jaati." Once a match he gets back up.
    f.reviveUsed = true; f.hp = 150;
    line(s, k, d.lines.revive);
    ev(s, { kind: "flash", who: k });
    return;
  }
  if (f.hp <= 0) {
    f.hp = 0;
    f.state = "ko"; f.moveId = null; f.vy = -10; f.vx = (s.p[1 - k].x < f.x ? 1 : -1) * 6; f.y = Math.min(f.y, GROUND - 1);
    s.phase = "ko"; s.phaseT = 0;
    s.roundWinner = (1 - k) as 0 | 1;
    s.p[1 - k].wins++;
    // the KO hangs for a beat, then plays out in slow motion
    s.freeze = 14; s.slow = 120;
    ev(s, { kind: "ko", who: k });
    ev(s, { kind: "sfx", sfx: "ko" });
    ev(s, { kind: "shake", big: true });
    return;
  }
  if (!f.lowHpSaid && f.hp < MAX_HP * 0.25 && d.lines.lowHp) { f.lowHpSaid = true; line(s, k, d.lines.lowHp); }
}

function timeOver(s: GameState) {
  const [a, b] = s.p;
  s.phase = "ko"; s.phaseT = 0;
  if (a.hp === b.hp) s.roundWinner = -1;
  else { const w = a.hp > b.hp ? 0 : 1; s.roundWinner = w; s.p[w].wins++; }
  ev(s, { kind: "ko" });
}

function endRound(s: GameState) {
  s.phase = "roundEnd"; s.phaseT = 0;
  const w = s.roundWinner;
  for (const k of [0, 1] as const) {
    const f = s.p[k];
    f.moveId = null; f.vx = 0;
    if (f.state === "ko") continue;
    f.state = w === k ? "victory" : w === -1 ? "idle" : "defeat";
    f.t = 0;
  }
}

/** For the renderer: which animation a fighter is in, and how far through it. */
export function animOf(f: FighterState): { anim: string; t: number; len: number } {
  if (f.state === "move") { const m = moveOf(f)!; return { anim: m.anim, t: f.t, len: m.frames }; }
  if (f.state === "jump") return { anim: "jump", t: f.t, len: 50 };
  if (f.state === "crouch") return { anim: "crouch", t: f.t, len: 30 };
  if (f.state === "walk") return { anim: "walk", t: f.t, len: 40 };
  if (f.state === "run") return { anim: "run", t: f.t, len: 40 };
  if (f.state === "prejump") return { anim: "crouch", t: f.t, len: 4 };
  if (f.state === "hitstun") return { anim: "hurt", t: f.t, len: 20 };
  if (f.state === "blockstun") return { anim: f.crouching ? "crouchBlock" : "block", t: f.t, len: 14 };
  if (f.state === "knockdown" || f.state === "ko") return { anim: "knockdown", t: f.t, len: 60 };
  if (f.state === "getup") return { anim: "getup", t: f.t, len: 24 };
  if (f.state === "grabbed") return { anim: "grabbed", t: f.t, len: 30 };
  if (f.state === "victory") return { anim: "victory", t: f.t, len: 90 };
  if (f.state === "defeat") return { anim: "defeat", t: f.t, len: 90 };
  if (f.state === "intro") return { anim: "intro", t: f.t, len: 120 };
  return { anim: "idle", t: f.t, len: 60 };
}

export { moveOf };
