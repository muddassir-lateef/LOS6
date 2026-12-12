// Online play: finding an opponent and talking to them.
//  - Matchmaker: the quick-match lobby (a Supabase realtime presence channel; the two longest-waiting players pair up).
//  - Link: one match room. Control messages (picks, start, rematch) go over the Supabase channel; the per-frame
//    inputs go over a direct WebRTC data channel between the two browsers when one can be made (much lower lag), else
//    over the Supabase channel too ("relay").
// Nothing here needs a login: the channels are public and carry only game inputs and a display name.
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "../../lib/auth";

export const myId = (() => {
  let id = sessionStorage.getItem("ww-id");
  if (!id) { id = Math.random().toString(36).slice(2, 10); sessionStorage.setItem("ww-id", id); }
  return id;
})();

const ICE: RTCIceServer[] = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }];

export interface Peer { id: string; name: string; at: number }

/** The quick-match lobby. Calls onMatch once with the room to join and whether you host it. */
export class Matchmaker {
  private ch: RealtimeChannel | null = null;
  private done = false;
  waiting = 0;
  constructor(private name: string, private onMatch: (room: string, host: boolean, opponent: string) => void, private onCount: (n: number) => void) {}

  start() {
    const at = Date.now();
    this.ch = supabase.channel("ww-lobby", { config: { presence: { key: myId }, broadcast: { self: false } } });
    // whoever spots the pair first tells the other directly (they may not have seen us arrive yet)
    this.ch.on("broadcast", { event: "pair" }, ({ payload }) => {
      const p = payload as { room: string; host: string; names: Record<string, string> };
      if (this.done || !p.room.includes(myId)) return;
      this.matched(p.room, p.host === myId, Object.entries(p.names).find(([id]) => id !== myId)?.[1] ?? "Opponent");
    });
    this.ch.on("presence", { event: "sync" }, () => {
      if (this.done || !this.ch) return;
      const people = Object.values(this.ch.presenceState<Peer>()).map((l) => l[0]).filter(Boolean)
        .sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
      this.waiting = people.length;
      this.onCount(people.length);
      // pair them off in order of arrival: 1st with 2nd, 3rd with 4th…
      const i = people.findIndex((p) => p.id === myId);
      if (i < 0) return;
      const j = i % 2 === 0 ? i + 1 : i - 1;
      const other = people[j];
      if (!other) return;
      const host = i < j;
      const [a, b] = host ? [myId, other.id] : [other.id, myId];
      const room = `ww-m-${a}-${b}`;
      void this.ch.send({ type: "broadcast", event: "pair", payload: { room, host: a, names: { [myId]: this.name, [other.id]: other.name } } });
      this.matched(room, host, other.name);
    });
    this.ch.subscribe((s) => { if (s === "SUBSCRIBED") void this.ch?.track({ id: myId, name: this.name, at }); });
  }

  private matched(room: string, host: boolean, opponent: string) {
    this.done = true;
    // stay in the lobby a moment longer, so the other player's view catches up, then leave
    const ch = this.ch;
    this.ch = null;
    setTimeout(() => { if (ch) { void ch.untrack(); void supabase.removeChannel(ch); } }, 3000);
    this.onMatch(room, host, opponent);
  }

  stop() {
    const ch = this.ch;
    this.ch = null;
    if (ch) { void ch.untrack(); void supabase.removeChannel(ch); }
  }
}

export type Ctl =
  | { t: "hello"; name: string }
  | { t: "pick"; fighter: string; ready: boolean; stage?: string }
  | { t: "start"; p1: string; p2: string; stage: string; delay: number; in: number }
  | { t: "rematch" }
  | { t: "bye" }
  | { t: "ping"; at: number; from: string; e?: number }
  | { t: "pong"; at: number; to: string; e?: number }
  | { t: "sig"; to: string; sdp?: RTCSessionDescriptionInit; cand?: RTCIceCandidateInit };

/** Inputs for frames [f - b.length + 1 .. f] (7-bit masks), plus the sender's current frame and an optional checksum. */
export interface InputMsg { t: "i"; f: number; b: number[]; cf: number; ck?: [number, number]; /** our confirmed frame of their inputs */ a?: number }

export class Link {
  private ch: RealtimeChannel | null = null;
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private candQueue: RTCIceCandidateInit[] = [];
  private pingTimer = 0;
  host = false;
  opponent: Peer | null = null;
  mode: "connecting" | "direct" | "relay" = "connecting";
  rtt = 150;
  private fresh = true;
  private epoch = 0;
  lastHeard = Date.now();
  /** when the opponent's inputs last arrived (pings don't count: a frozen game still answers pings) */
  lastInput = Date.now();
  full = false;

  onCtl: (m: Ctl) => void = () => {};
  onInput: (m: InputMsg) => void = () => {};
  onChange: () => void = () => {};

  constructor(public room: string, private name: string) {}

  open() {
    const at = Date.now();
    this.ch = supabase.channel(this.room, { config: { broadcast: { self: false }, presence: { key: myId } } });
    this.ch.on("presence", { event: "sync" }, () => {
      const people = Object.values(this.ch!.presenceState<Peer>()).map((l) => l[0]).filter(Boolean)
        .sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
      const mine = people.findIndex((p) => p.id === myId);
      if (mine < 0) return;
      // first two in are the players; anyone after is turned away
      this.full = mine >= 2;
      this.host = mine === 0;
      const other = people.find((p, k) => k < 2 && p.id !== myId) ?? null;
      const changed = other?.id !== this.opponent?.id;
      this.opponent = other;
      if (changed && other && !this.full) this.connect();
      this.onChange();
    });
    this.ch.on("broadcast", { event: "c" }, ({ payload }) => this.ctl(payload as Ctl));
    this.ch.on("broadcast", { event: "i" }, ({ payload }) => { if (this.mode !== "direct") { this.lastHeard = this.lastInput = Date.now(); this.onInput(payload as InputMsg); } });
    this.ch.subscribe((s) => { if (s === "SUBSCRIBED") void this.ch?.track({ id: myId, name: this.name, at }); });
    // measure the lag once a second
    this.pingTimer = window.setInterval(() => this.ping(), 1000);
  }

  private ctl(m: Ctl) {
    this.lastHeard = Date.now();
    if (m.t === "ping") { this.send({ t: "pong", at: m.at, to: m.from, e: m.e }); return; }
    if (m.t === "pong") {
      // only answers to my own pings count (their clock isn't mine)
      const d = performance.now() - m.at;
      // the first reading on a new path replaces the old one outright (the relay and a direct link differ a lot)
      // (and only replies to pings sent on the current path: e is bumped when the direct link opens)
      if (m.to === myId && (m.e ?? 0) === this.epoch && d >= 0 && d < 5000) { this.rtt = this.fresh ? d : this.rtt * 0.7 + d * 0.3; this.fresh = false; this.onChange(); }
      return;
    }
    if (m.t === "sig") { if (m.to === myId) void this.signal(m); return; }
    this.onCtl(m);
  }

  private ping() { this.send({ t: "ping", at: performance.now(), from: myId, e: this.epoch }); }

  /** A control message, to the other player. */
  send(m: Ctl) {
    if (m.t === "ping" || m.t === "pong") {
      // pings measure the path the inputs actually take
      if (this.dc?.readyState === "open") { this.dc.send(JSON.stringify(m)); return; }
    }
    void this.ch?.send({ type: "broadcast", event: "c", payload: m });
  }

  /** This frame's inputs: straight to the other browser when the direct link is up. */
  sendInput(m: InputMsg) {
    if (this.dc?.readyState === "open") this.dc.send(JSON.stringify(m));
    else void this.ch?.send({ type: "broadcast", event: "i", payload: m });
  }

  // ---- the direct link (WebRTC), set up through the channel
  private connect() {
    this.closePeer();
    this.mode = "connecting";
    const pc = new RTCPeerConnection({ iceServers: ICE });
    this.pc = pc;
    pc.onicecandidate = (e) => { if (e.candidate && this.opponent) this.send({ t: "sig", to: this.opponent.id, cand: e.candidate.toJSON() }); };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed" || pc.connectionState === "disconnected") { this.mode = "relay"; this.onChange(); }
    };
    const wire = (dc: RTCDataChannel) => {
      this.dc = dc;
      dc.onopen = () => { this.mode = "direct"; this.fresh = true; this.epoch++; this.ping(); this.onChange(); };
      dc.onclose = () => { if (this.mode === "direct") { this.mode = "relay"; this.onChange(); } };
      dc.onmessage = (e) => {
        this.lastHeard = Date.now();
        const m = JSON.parse(e.data);
        if (m.t === "i") { this.lastInput = Date.now(); this.onInput(m as InputMsg); } else this.ctl(m as Ctl);
      };
    };
    if (this.host) {
      wire(pc.createDataChannel("ww", { ordered: false, maxRetransmits: 0 }));
      void pc.createOffer().then((o) => pc.setLocalDescription(o)).then(() => {
        if (this.opponent && pc.localDescription) this.send({ t: "sig", to: this.opponent.id, sdp: pc.localDescription.toJSON() });
      });
    } else pc.ondatachannel = (e) => wire(e.channel);
    // no direct link within 6 s: play over the relay
    window.setTimeout(() => { if (this.pc === pc && this.mode === "connecting") { this.mode = "relay"; this.onChange(); } }, 6000);
  }

  private async signal(m: Extract<Ctl, { t: "sig" }>) {
    const pc = this.pc;
    if (!pc) return;
    try {
      if (m.sdp) {
        await pc.setRemoteDescription(m.sdp);
        for (const c of this.candQueue.splice(0)) await pc.addIceCandidate(c);
        if (m.sdp.type === "offer") {
          await pc.setLocalDescription(await pc.createAnswer());
          if (this.opponent && pc.localDescription) this.send({ t: "sig", to: this.opponent.id, sdp: pc.localDescription.toJSON() });
        }
      } else if (m.cand) {
        if (pc.remoteDescription) await pc.addIceCandidate(m.cand); else this.candQueue.push(m.cand);
      }
    } catch { /* a bad candidate just doesn't connect */ }
  }

  private closePeer() {
    try { this.dc?.close(); } catch { /* closed */ }
    try { this.pc?.close(); } catch { /* closed */ }
    this.dc = null; this.pc = null; this.candQueue = [];
  }

  close() {
    this.send({ t: "bye" });
    window.clearInterval(this.pingTimer);
    this.closePeer();
    const ch = this.ch;
    this.ch = null;
    if (ch) setTimeout(() => { void ch.untrack(); void supabase.removeChannel(ch); }, 200);
  }
}

/** A short room code people can read out: no 0/O or 1/I. */
export const newRoomCode = () => Array.from({ length: 4 }, () => "ABCDEFGHJKMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 31)]).join("");
