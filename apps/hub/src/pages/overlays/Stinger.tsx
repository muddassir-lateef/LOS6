// Stinger transition: an oxblood banner with gold edges sweeps across, led by
// the falcon wing and a scatter of feathers; the crest stamps in while the
// screen is covered, then the banner sweeps off to reveal the next scene.
//
// Every frame is a pure function of time, so the same component plays live
// (TV mode, previews) and renders frame-by-frame for the transparent video
// OBS uses (scripts/render-stinger.mjs → public/brand/los6-stinger.webm).

import { useEffect, useState } from "react";

export const STINGER_MS = 1500;
/** When the screen is fully covered: set this as the Stinger "transition point" in OBS. */
export const STINGER_CUT_MS = 720;

const W = 1920;
const H = 1080;
const SLANT = 520; // the banner edges lean right by this much from bottom to top

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const easeInOut = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const easeOut = (k: number) => 1 - Math.pow(1 - k, 3);
const easeIn = (k: number) => k * k * k;
const easeOutBack = (k: number) => 1 + 2.4 * Math.pow(k - 1, 3) + 1.4 * Math.pow(k - 1, 2);
const seg = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));

/** Parallelogram between a trailing and a leading bottom-edge x, leaning by SLANT. */
const band = (trail: number, lead: number) =>
  `polygon(${trail + SLANT}px 0, ${lead + SLANT}px 0, ${lead}px ${H}px, ${trail}px ${H}px)`;

const FEATHERS = [
  { n: 1, dy: -330, delay: 40, spin: 220, size: 120 },
  { n: 2, dy: 260, delay: 90, spin: -160, size: 105 },
  { n: 3, dy: -120, delay: 150, spin: 300, size: 90 },
  { n: 4, dy: 380, delay: 200, spin: -260, size: 130 },
  { n: 5, dy: 40, delay: 260, spin: 180, size: 100 },
  { n: 6, dy: -420, delay: 310, spin: -200, size: 85 },
];

export function StingerFrame({ t }: { t: number }) {
  // banner: leading edge sweeps in, trailing edge follows after the cut
  const lead = lerp(-SLANT - 80, W + 60, easeInOut(seg(t, 0, 560)));
  const trail = lerp(-SLANT - 140, W + 40, easeInOut(seg(t, 860, 1440)));
  const goldLead = lead + 30; // thin gold strip ahead of the banner…
  const goldTrail = trail - 18; // …and behind it on the way out

  // wing rides just ahead of the banner, then flies off
  const wk = seg(t, 0, 820);
  const wingX = t <= 560 ? lead - 760 : lerp(W + 60 - 760, W + 320, easeIn(seg(t, 560, 820)));
  const wingY = lerp(420, 40, easeOut(wk));
  const wingRot = lerp(14, -16, wk);

  // crest stamps in while covered
  const cin = seg(t, 440, 640);
  const cout = seg(t, 880, 1020);
  const crestScale = t < 880 ? lerp(0.55, 1, easeOutBack(cin)) : lerp(1, 1.18, easeIn(cout));
  const crestOpacity = t < 880 ? clamp01(cin * 1.6) : 1 - cout;
  const ringK = seg(t, 600, 900);

  return (
    <div className="stg" aria-hidden="true">
      <div className="stg-gold" style={{ clipPath: band(goldTrail, goldLead) }} />
      <div className="stg-band" style={{ clipPath: band(trail, lead) }}>
        <div className="stg-paper" />
        <div className="stg-lines" />
      </div>
      {crestOpacity > 0 && (
        <div className="stg-crest" style={{ opacity: crestOpacity, transform: `translate(-50%, -50%) scale(${crestScale})` }}>
          <span className="stg-ring" style={{ opacity: (1 - ringK) * 0.8, transform: `translate(-50%, -50%) scale(${0.9 + ringK * 0.9})` }} />
          <img src="/brand/logo-full.svg" alt="" />
        </div>
      )}
      {FEATHERS.map((f) => {
        const k = seg(t, f.delay, f.delay + 900);
        if (k <= 0 || k >= 1) return null;
        const x = lerp(-300, W + 200, easeInOut(k)) - 180;
        const y = H / 2 + f.dy * easeOut(k) + 120 * Math.sin(k * Math.PI * 2 + f.n);
        return (
          <img key={f.n} className="stg-feather" src={`/brand/feather-${f.n}.svg`} alt=""
            style={{ width: f.size, transform: `translate(${x}px, ${y}px) rotate(${f.spin * k + 60}deg)`, opacity: Math.sin(k * Math.PI) }} />
        );
      })}
      {wk > 0 && wk < 1 && (
        <img className="stg-wing" src="/brand/falcon-wing.svg" alt=""
          style={{ transform: `translate(${wingX}px, ${wingY}px) rotate(${wingRot}deg)` }} />
      )}
    </div>
  );
}

/** Plays the stinger once (or on a loop) in real time. */
export function useStingerClock({ playing, loop, onCut, onDone }: { playing: boolean; loop?: boolean; onCut?: () => void; onDone?: () => void }) {
  const [t, setT] = useState(-1);
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let start = performance.now();
    let cut = false;
    const tick = (now: number) => {
      let el = now - start;
      if (!cut && el >= STINGER_CUT_MS) { cut = true; onCut?.(); }
      if (el >= STINGER_MS) {
        if (!loop) { setT(-1); onDone?.(); return; }
        start = now + 900; // pause between loops
        cut = false;
        el = 0;
      }
      setT(el);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, loop]);
  return t;
}
