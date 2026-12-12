// Rollback netcode for an online match (the way modern fighting games do it).
// Each side runs the fight on its own inputs at once and guesses the opponent's (they keep doing what they last
// did). When the opponent's real inputs arrive and the guess was wrong, it rewinds to that frame from a saved copy
// and replays forward with the right inputs, invisibly in a frame. The simulation (sim.ts) is deterministic, so
// both sides end up with exactly the same fight.
import { newGame, step } from "./sim";
import { NO_INPUT, type FighterId, type GameEvent, type GameState, type Input } from "./types";

export const MAX_ROLLBACK = 10; // frames we may run ahead of the opponent's confirmed inputs
const KEYS: (keyof Input)[] = ["left", "right", "up", "down", "light", "heavy", "special", "taunt"];
export const pack = (i: Input) => KEYS.reduce((m, k, b) => (i[k] ? m | (1 << b) : m), 0);
export const unpack = (m: number): Input => Object.fromEntries(KEYS.map((k, b) => [k, !!(m & (1 << b))])) as unknown as Input;

export class RollbackSession {
  state: GameState;
  /** the next frame to simulate */
  frame = 0;
  private local = new Map<number, number>();
  private remote = new Map<number, number>();
  /** the remote input each frame was simulated with (to spot a wrong guess) */
  private used = new Map<number, number>();
  private snaps = new Map<number, GameState>();
  /** every remote frame up to here has arrived */
  confirmed = -1;
  private rewindFrom: number | null = null;
  /** the opponent's current frame, as last reported */
  remoteFrame = 0;
  rollbacks = 0;
  /** Spectators: every frame's final inputs for both players, in order (p0, p1, p0, p1, …). Replayed by the watch view
   *  (the fight is deterministic, so it plays out exactly the same). */
  history: number[] = [];
  private checks = new Map<number, number>();
  desync: number | null = null;

  constructor(p1: FighterId, p2: FighterId, public me: 0 | 1, public delay: number, rounds?: number) {
    this.state = newGame(p1, p2, rounds);
  }

  /** Record this player's input for the frame it will apply to (now + the input delay). Returns that frame. */
  addLocal(i: Input) {
    const f = this.frame + this.delay;
    this.local.set(f, pack(i));
    return f;
  }

  /** The opponent has received our inputs up to here (they say so in every packet). */
  peerAck = -1;

  /** Our inputs up to frame f that the opponent hasn't confirmed yet, oldest first (at most a second's worth).
   *  Sent every frame until acknowledged, so lost packets, even a burst of them, can't leave a gap. */
  recentLocal(f: number, n = 60) {
    const out: number[] = [];
    for (let k = Math.max(0, this.peerAck + 1, f - n + 1); k <= f; k++) out.push(this.local.get(k) ?? 0);
    return out;
  }

  /** The opponent's inputs for frames [last - b.length + 1 .. last]. */
  addRemote(last: number, b: number[], theirFrame: number, ack?: number) {
    this.remoteFrame = Math.max(this.remoteFrame, theirFrame);
    if (ack !== undefined) this.peerAck = Math.max(this.peerAck, ack);
    const first = last - b.length + 1;
    b.forEach((m, k) => {
      const f = first + k;
      if (f < 0 || this.remote.has(f)) return;
      this.remote.set(f, m);
      const u = this.used.get(f);
      if (u !== undefined && u !== m) this.rewindFrom = this.rewindFrom === null ? f : Math.min(this.rewindFrom, f);
    });
    while (this.remote.has(this.confirmed + 1)) this.confirmed++;
  }

  /** Whether we may simulate another frame without getting too far ahead of the opponent. */
  canAdvance() { return this.frame - this.confirmed <= MAX_ROLLBACK; }

  /** How many frames we're ahead of the opponent (to slow down a little and stay in step). */
  advantage(rttFrames: number) { return this.frame - (this.remoteFrame + rttFrames / 2); }

  private guess(f: number) {
    if (this.remote.has(f)) return this.remote.get(f)!;
    // the opponent keeps doing what they last did
    for (let k = Math.min(f, this.confirmed); k >= 0; k--) if (this.remote.has(k)) return this.remote.get(k)!;
    return 0;
  }

  private sim(f: number) {
    const mine = this.local.get(f) ?? 0;
    const theirs = this.guess(f);
    this.used.set(f, theirs);
    const i0 = unpack(this.me === 0 ? mine : theirs), i1 = unpack(this.me === 0 ? theirs : mine);
    step(this.state, f < this.delay ? NO_INPUT : i0, f < this.delay ? NO_INPUT : i1);
  }

  /** Simulate the next frame (rewinding first if a guess was wrong). Returns that frame's events, for sound and effects. */
  advance(): GameEvent[] {
    if (this.rewindFrom !== null && this.snaps.has(this.rewindFrom)) {
      this.state = structuredClone(this.snaps.get(this.rewindFrom)!);
      for (let f = this.rewindFrom; f < this.frame; f++) {
        this.snaps.set(f, structuredClone(this.state));
        this.sim(f);
      }
      this.rollbacks++;
    }
    this.rewindFrom = null;
    this.snaps.set(this.frame, structuredClone(this.state));
    this.sim(this.frame);
    this.frame++;
    this.checkpoint();
    // the frames whose inputs are now final go into the spectators' record
    for (let f = this.history.length / 2; f <= this.confirmed && f < this.frame; f++) {
      const mine = f < this.delay ? 0 : this.local.get(f) ?? 0, theirs = f < this.delay ? 0 : this.remote.get(f) ?? 0;
      this.history.push(this.me === 0 ? mine : theirs, this.me === 0 ? theirs : mine);
    }
    // forget what can no longer be rewound
    const keep = this.confirmed - 2;
    for (const k of this.snaps.keys()) if (k < keep) this.snaps.delete(k);
    for (const k of this.used.keys()) if (k < keep) this.used.delete(k);
    for (const k of this.local.keys()) if (k < Math.min(keep, this.peerAck) - 30) this.local.delete(k);
    for (const k of this.remote.keys()) if (k < keep - 30) this.remote.delete(k);
    return this.state.events;
  }

  // Every second, both sides hash the fight at a frame both have final inputs for: if they differ, the match has split.
  private checkpoint() {
    for (let f = Math.floor(this.confirmed / 60) * 60; f > 0 && f >= this.confirmed - 120; f -= 60) {
      if (this.checks.has(f) || !this.snaps.has(f + 1) || f + 1 >= this.frame) continue;
      this.checks.set(f, hash(this.snaps.get(f + 1)!));
    }
  }
  /** The newest checksum to send: [frame, hash]. */
  latestCheck(): [number, number] | undefined {
    let best: [number, number] | undefined;
    for (const [f, h] of this.checks) if (!best || f > best[0]) best = [f, h];
    return best;
  }
  compareCheck(c: [number, number] | undefined) {
    if (!c) return;
    const mine = this.checks.get(c[0]);
    if (mine !== undefined && mine !== c[1] && this.desync === null) this.desync = c[0];
  }
}

function hash(s: GameState) {
  let h = 2166136261;
  const mix = (n: number) => { h ^= Math.round(n * 100); h = Math.imul(h, 16777619); };
  for (const f of s.p) { mix(f.x); mix(f.y); mix(f.hp); mix(f.meter); mix(f.wins); mix(f.t); }
  mix(s.proj.length); mix(s.clock); mix(s.round);
  return h >>> 0;
}
