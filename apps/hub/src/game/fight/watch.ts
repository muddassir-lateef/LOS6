// Spectating an online fight (the toss fight on stream, or any room): the host sends every frame's final inputs on
// a separate Supabase channel (<room>-watch), and watchers replay them through the same deterministic simulation,
// about 1.5 s behind live so playback is smooth whatever the network does. Watchers never slow the players down.
import { supabase } from "../../lib/auth";
import type { RealtimeChannel } from "@supabase/supabase-js";

export interface WatchStart { p1: string; p2: string; stage: string; names: [string, string]; id: number; rounds?: number }
type Msg =
  | { t: "start"; s: WatchStart; d: number[] }
  | { t: "in"; id: number; from: number; d: number[] }
  | { t: "hello" }
  | { t: "end"; id: number };

/** The players' side: the host feeds spectators. */
export class WatchFeed {
  private ch: RealtimeChannel;
  private sent = 0;
  constructor(room: string, private start: WatchStart, private history: () => number[]) {
    this.ch = supabase.channel(`${room}-watch`, { config: { broadcast: { self: false } } });
    this.ch.on("broadcast", { event: "w" }, ({ payload }) => { if ((payload as Msg).t === "hello") this.full(); });
    this.ch.subscribe((st) => { if (st === "SUBSCRIBED") this.full(); });
  }
  private send(m: Msg) { void this.ch.send({ type: "broadcast", event: "w", payload: m }); }
  /** everything so far (a watcher who just arrived, or the match just started) */
  private full() { const d = this.history(); this.sent = d.length; this.send({ t: "start", s: this.start, d }); }
  /** call a few times a second: the new frames since last time */
  tick() {
    const d = this.history();
    if (d.length > this.sent) { this.send({ t: "in", id: this.start.id, from: this.sent / 2, d: d.slice(this.sent) }); this.sent = d.length; }
  }
  close() { void supabase.removeChannel(this.ch); }
}

/** The watcher's side. */
export class WatchClient {
  private ch: RealtimeChannel;
  start: WatchStart | null = null;
  inputs: number[] = [];
  onStart = (_s: WatchStart) => {};
  constructor(room: string) {
    this.ch = supabase.channel(`${room}-watch`, { config: { broadcast: { self: false } } });
    this.ch.on("broadcast", { event: "w" }, ({ payload }) => {
      const m = payload as Msg;
      if (m.t === "start") {
        if (!this.start || this.start.id !== m.s.id) { this.start = m.s; this.inputs = m.d.slice(); this.onStart(m.s); }
        else if (m.d.length > this.inputs.length) this.inputs = m.d.slice();
      }
      // a gap (a lost message): ask for everything again
      if (m.t === "in" && this.start && m.id === this.start.id && m.from * 2 > this.inputs.length && Date.now() - this.asked > 1500) { this.asked = Date.now(); void this.ch.send({ type: "broadcast", event: "w", payload: { t: "hello" } }); }
      if (m.t === "in" && this.start && m.id === this.start.id && m.from * 2 <= this.inputs.length) {
        this.inputs.push(...m.d.slice(this.inputs.length - m.from * 2));
      }
    });
    this.ch.subscribe((st) => { if (st === "SUBSCRIBED") void this.ch.send({ type: "broadcast", event: "w", payload: { t: "hello" } }); });
    // ask again now and then, in case the first hello went before the host was listening
    this.hello = window.setInterval(() => { if (!this.start) void this.ch.send({ type: "broadcast", event: "w", payload: { t: "hello" } }); }, 2000);
  }
  private hello: number;
  private asked = 0;
  /** frames available to play */
  get frames() { return this.inputs.length / 2; }
  close() { window.clearInterval(this.hello); void supabase.removeChannel(this.ch); }
}
