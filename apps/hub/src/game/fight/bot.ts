// The practice bot. It looks at the fight every few frames (slower on easy, so it reacts later) and holds its
// decision until the next look. Buttons are tapped (pressed for 2 frames), like a person would.
import { moveOf } from "./sim";
import { NO_INPUT, type GameState, type Input } from "./types";

/** "dummy" just stands there, for learning the moves */
export type Level = "dummy" | "easy" | "normal" | "hard";
const REACT: Record<Level, number> = { dummy: 999, easy: 24, normal: 13, hard: 7 };
const BLOCK: Record<Level, number> = { dummy: 0, easy: 0.25, normal: 0.55, hard: 0.8 };
const AGGRO: Record<Level, number> = { dummy: 0, easy: 0.35, normal: 0.55, hard: 0.7 };
/** how often it answers a jump-in with an anti-air, breaks a throw, or rolls through a projectile */
const ANTI_AIR: Record<Level, number> = { dummy: 0, easy: 0.1, normal: 0.35, hard: 0.65 };
const TECH: Record<Level, number> = { dummy: 0, easy: 0.1, normal: 0.35, hard: 0.6 };

export class Bot {
  private hold: Input = { ...NO_INPUT };
  private tap: Partial<Input> = {};
  private tapFrames = 0;
  private next = 0;
  private grabbedAt = -1;
  private lastState = "";
  private breaks = false;
  constructor(public me: 0 | 1, public level: Level = "normal") {}

  think(s: GameState): Input {
    if (s.phase !== "fight" || this.level === "dummy") { this.hold = { ...NO_INPUT }; return { ...NO_INPUT }; }
    // being thrown: a quick Light breaks it (decided once per throw, pressed after a human-ish delay)
    const me = s.p[this.me];
    if (me.state === "grabbed") {
      if (this.grabbedAt < 0) { this.grabbedAt = s.frame; this.breaks = Math.random() < TECH[this.level]; }
      if (this.breaks && s.frame - this.grabbedAt === 5) return { ...NO_INPUT, light: true };
      return { ...NO_INPUT };
    }
    this.grabbedAt = -1;
    // just blocked something slow: punish it while they're still recovering
    const wasBlocking = this.lastState === "blockstun";
    this.lastState = me.state;
    if (wasBlocking && me.state !== "blockstun") {
      const o = s.p[1 - this.me], om = o.state === "move" ? moveOf(o) : null;
      const left = om ? om.frames - o.t : 0, dist = Math.abs(o.x - me.x);
      if (om && left > 8 && dist < 150 && Math.random() < TECH[this.level]) { this.press({ heavy: true }); this.next = s.frame + 6; }
    }
    if (s.frame >= this.next) {
      this.next = s.frame + REACT[this.level] + Math.floor(Math.random() * 6);
      this.decide(s);
    }
    const out = { ...this.hold };
    if (this.tapFrames > 0) { Object.assign(out, this.tap); this.tapFrames--; }
    return out;
  }

  private press(b: Partial<Input>) { this.tap = b; this.tapFrames = 2; }

  private decide(s: GameState) {
    const f = s.p[this.me], o = s.p[1 - this.me];
    const dist = Math.abs(o.x - f.x);
    const toward = o.x > f.x ? "right" : "left";
    const away = toward === "right" ? "left" : "right";
    const r = Math.random();
    this.hold = { ...NO_INPUT };

    // a jump-in: hit them out of the air (Zaryab spins the lance)
    const jumpingIn = (o.state === "prejump" || (o.state === "jump" || (o.state === "move" && o.y < 600))) && o.vx !== 0 && Math.sign(o.vx) === Math.sign(f.x - o.x);
    if (jumpingIn && dist < 280 && r < ANTI_AIR[this.level]) {
      if (f.def === "zaryab" && dist < 200 && Math.random() < 0.4) this.press({ special: true, down: true });
      else this.press(Math.random() < 0.7 ? { light: true, special: true } : { heavy: true }); // the anti-air, or standing Heavy
      return;
    }
    // a throw when right next to them
    if (dist < 100 && o.state !== "knockdown" && o.state !== "getup" && r < AGGRO[this.level] * 0.15) { this.press({ heavy: true, [toward]: true }); return; }
    // a threat: the opponent mid-attack nearby, or a projectile coming
    const om = o.state === "move" ? moveOf(o) : null;
    const attacking = !!om && (om.hit || om.projectile) && dist < 260;
    const incoming = s.proj.find((p) => p.owner !== this.me && Math.sign(p.vx) === Math.sign(f.x - p.x) && Math.abs(p.x - f.x) < 320);
    if ((attacking || incoming) && r < BLOCK[this.level]) {
      const low = om?.hit?.level === "low" || incoming?.def.hit.level === "low";
      if (incoming && incoming.def.kind !== "stampede" && Math.random() < 0.35) {
        // roll through it (and closer) or jump it
        if (Math.random() < ANTI_AIR[this.level] && Math.abs(incoming.x - f.x) < 200) this.press({ light: true, heavy: true });
        else { this.hold.up = true; this.hold[toward] = true; }
        return;
      }
      if (f.def === "indy" && attacking && Math.random() < 0.12) { this.press({ special: true, down: true }); return; }
      this.hold[away] = true;
      // crouch for lows, and under a projectile flying over a crouch
      const over = incoming && 620 - (incoming.y + incoming.def.h / 2) > 125;
      if (low || over) this.hold.down = true;
      return;
    }

    if (f.meter >= 1000 && dist < 420 && Math.random() < 0.5) { this.press({ special: true, heavy: true }); return; }

    if (dist > 380) {
      if (Math.random() < 0.35) { this.press({ special: true }); return; } // goat / coins
      if (f.def === "malik" && Math.random() < 0.15) { this.press({ special: true, down: true }); return; } // mosquitoes
      if (f.def === "msultanr" && f.rage === 0 && Math.random() < 0.12) { this.press({ special: true, down: true }); return; } // rola
      if (f.def === "irtaza" && Math.random() < 0.15) { this.press({ special: true, down: true }); return; } // the cannon
      if (f.def === "zaryab" && Math.random() < 0.12) { this.press({ special: true, [toward]: true }); return; } // horse charge
      this.hold[toward] = true;
      return;
    }
    if (dist > 140) {
      const a = Math.random();
      if (a < AGGRO[this.level] * 0.25) { this.hold.up = true; this.hold[toward] = true; return; } // jump in
      if ((f.def === "malik" || f.def === "msultanr") && a < AGGRO[this.level] * 0.45) { this.press({ special: true, [toward]: true }); return; } // Tarzan / 1650 slam
      if (f.def === "zaryab" && a < 0.3) { this.press({ special: true }); return; } // lance jabs reach from here
      if (f.def === "zaryab" && a < 0.4) { this.press({ special: true, [away]: true }); return; } // pole vault
      if (f.def === "irtaza" && a < AGGRO[this.level] * 0.35) { this.press({ special: true, [toward]: true }); return; } // shoulder charge
      if (a < 0.2) { this.press({ special: true }); return; }
      this.hold[toward] = true;
      return;
    }
    // close
    const a = Math.random();
    if (f.def === "indy" && a < 0.18) { this.press({ special: true, [toward]: true }); return; } // the handshake grab
    if (f.def === "zaryab" && o.state === "jump" && a < 0.4) { this.press({ special: true, down: true }); return; } // whirlwind anti-air
    if (a < 0.3) { this.press({ light: true }); return; }
    if (a < 0.48) { this.press({ heavy: true }); return; }
    if (a < 0.62) { this.press({ heavy: true, down: true }); this.hold.down = true; return; }
    if (a < 0.72) { this.press({ light: true, down: true }); this.hold.down = true; return; }
    if (a < 0.82 + (1 - AGGRO[this.level]) * 0.1) { this.hold[away] = true; return; }
    if (o.state === "knockdown" && dist > 200 && Math.random() < 0.1) { this.press({ light: true, heavy: true }); return; } // taunt
  }
}
