// Indy Coin sounds and buzzes. Every sound is made on the spot with Web Audio (struck-metal
// partials plus a short noise tick), so there are no files to download and it works offline.
//   stake   a few coins dropped on a pile          (a prediction placed or changed)
//   reward  two quick rising clinks                 (+10 for voting)
//   win     a cascade of coins and a bright chord  (a prediction paid out to you)
//   lose    one dull, low clink                      (a prediction that didn't come in)
//   flip    a single thumb-flick ting                (tapping the coin)
// Phones also get a short vibration. Off switch: useCoinSound() (kept per device).

import { useEffect, useState } from "react";

const KEY = "los6.coinSound";
const listeners = new Set<(on: boolean) => void>();
let on = (() => { try { return localStorage.getItem(KEY) !== "off"; } catch { return true; } })();

export function setCoinSound(v: boolean) {
  on = v;
  try { localStorage.setItem(KEY, v ? "on" : "off"); } catch { /* private mode */ }
  listeners.forEach((f) => f(v));
  if (v) fx.flip();
}
export function useCoinSound() {
  const [v, set] = useState(on);
  useEffect(() => { listeners.add(set); return () => { listeners.delete(set); }; }, []);
  return [v, setCoinSound] as const;
}

const reduced = () => { try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; } };
const buzz = (p: number | number[]) => { if (on && !reduced()) try { navigator.vibrate?.(p); } catch { /* not a phone */ } };

let ctx: AudioContext | null = null;
let out: GainNode | null = null;
let noise: AudioBuffer | null = null;
function audio() {
  if (!ctx) {
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!C) return null;
    ctx = new C();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.connect(ctx.destination);
    out = ctx.createGain();
    out.gain.value = 0.55;
    out.connect(comp);
    noise = ctx.createBuffer(1, ctx.sampleRate * 0.05, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  }
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  return ctx;
}
// Browsers only allow sound after a tap: wake the audio on the first one, so a payout that
// arrives later (no tap) can still be heard.
if (typeof window !== "undefined") {
  const wake = () => { if (on) audio(); removeEventListener("pointerdown", wake); removeEventListener("keydown", wake); };
  addEventListener("pointerdown", wake);
  addEventListener("keydown", wake);
}

/** One struck coin. f: base pitch (Hz), at: seconds from now, v: loudness, dull: softer and shorter. */
function clink(f: number, at = 0, v = 0.5, dull = false) {
  const a = audio();
  if (!a || !out) return;
  const t = a.currentTime + at;
  // inharmonic partials of a small metal disc
  const parts: [number, number, number][] = dull
    ? [[1, 1, 0.09], [2.3, 0.35, 0.05]]
    : [[1, 1, 0.38], [2.76, 0.6, 0.26], [5.4, 0.35, 0.16], [8.93, 0.18, 0.09]];
  for (const [ratio, amp, decay] of parts) {
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = "sine";
    o.frequency.value = f * ratio * (1 + (Math.random() - 0.5) * 0.01);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(v * amp * 0.3, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay * (0.8 + Math.random() * 0.4));
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + decay + 0.05);
  }
  // the tick of contact
  if (noise) {
    const n = a.createBufferSource();
    n.buffer = noise;
    const bp = a.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = dull ? 1200 : 5200;
    bp.Q.value = 1.2;
    const g = a.createGain();
    g.gain.value = v * (dull ? 0.25 : 0.35);
    n.connect(bp).connect(g).connect(out);
    n.start(t);
  }
}

/** A low body thump (a coin landing on a table). */
function thump(at = 0, v = 0.4) {
  const a = audio();
  if (!a || !out) return;
  const t = a.currentTime + at;
  const o = a.createOscillator();
  const g = a.createGain();
  o.frequency.setValueAtTime(180, t);
  o.frequency.exponentialRampToValueAtTime(60, t + 0.12);
  g.gain.setValueAtTime(v * 0.5, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + 0.2);
}

const play = (f: () => void) => { if (on) try { f(); } catch { /* no audio */ } };

export const fx = {
  flip: () => play(() => { clink(2600, 0, 0.35); }),
  stake: () => {
    play(() => {
      const n = 3;
      for (let i = 0; i < n; i++) clink(1700 + Math.random() * 500, i * 0.07 + Math.random() * 0.02, 0.45 - i * 0.08);
      thump(0.01, 0.3);
    });
    buzz(18);
  },
  reward: () => {
    play(() => { clink(2100, 0, 0.4); clink(2800, 0.09, 0.45); });
    buzz(12);
  },
  /** amount: the payout; a bigger win, a longer cascade */
  win: (amount = 100) => {
    play(() => {
      const n = Math.max(10, Math.min(30, Math.round(amount / 25)));
      for (let i = 0; i < n; i++) {
        const k = i / n;
        clink(1500 + k * 1100 + Math.random() * 400, k * 1.1 + Math.random() * 0.05, 0.25 + Math.random() * 0.25);
      }
      thump(0, 0.35);
      // the chord at the end
      [2093, 2637, 3136].forEach((f, i) => clink(f, 1.2 + i * 0.03, 0.55));
    });
    buzz([20, 40, 20, 40, 60]);
  },
  lose: () => {
    play(() => { clink(900, 0, 0.35, true); thump(0.02, 0.25); });
    buzz(30);
  },
};
