// The Indy Coin, in 3D where it can be: the flat artwork shows at once, and the three.js coin
// (components/coin/scene.ts) takes its place when it has loaded. Tap it to flip it.
//   <IndyCoin size={84} />        a turning coin
//   coinShower(amount, label)     coins thrown up the screen, with "+amount" (a payout)
//   useCoinFlip(value)            a key that changes when a number goes up (to flip a coin then)

import { useEffect, useRef, useState } from "react";
import { fx } from "../lib/coinFx";
import type { CoinHandle } from "./coin/scene";
import "./indyCoin.css";

const load = () => import("./coin/scene");
const webgl = (() => {
  try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { return false; }
})();

export function IndyCoin({ size = 84, className = "", flipKey, speed, quiet }: {
  size?: number; className?: string;
  /** flips the coin whenever this changes (not on the first render) */
  flipKey?: unknown;
  speed?: number;
  /** no sound when tapped */
  quiet?: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const coin = useRef<CoinHandle | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!webgl) return;
    let gone = false;
    load().then(({ mountCoin }) => {
      if (gone || !canvas.current) return;
      try {
        coin.current = mountCoin(canvas.current, { speed });
        setReady(true);
      } catch { /* no WebGL after all: the picture stays */ }
    });
    return () => { gone = true; coin.current?.dispose(); coin.current = null; };
  }, [speed]);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    coin.current?.flip();
  }, [flipKey]);
  const tap = () => { coin.current?.flip(); if (!quiet) fx.flip(); };
  return (
    <span className={`indy-coin ${ready ? "is-3d" : ""} ${className}`} style={{ width: size, height: size }} onClick={tap} aria-hidden="true">
      {/* the canvas is a bit bigger than the coin, so its edge isn't clipped as it tilts */}
      {webgl && <canvas ref={canvas} />}
      <img src="/brand/coin-512.webp" alt="" width={size} height={size} />
    </span>
  );
}

let showing = false;
/** Coins thrown up the screen and a big "+amount" (a prediction paid out). Plays the win sound. */
export function coinShower(amount: number, label = "You called it!") {
  fx.win(amount);
  if (showing) return;
  showing = true;
  const wrap = document.createElement("div");
  wrap.className = "coin-shower";
  wrap.setAttribute("role", "status");
  const c = document.createElement("canvas");
  const text = document.createElement("div");
  text.className = "coin-shower-text";
  text.innerHTML = `<span></span><b class="mono"></b>`;
  text.querySelector("span")!.textContent = label;
  const num = text.querySelector("b")!;
  wrap.append(c, text);
  document.body.append(wrap);
  // count up to the amount
  const t0 = performance.now();
  const tick = (now: number) => {
    const k = Math.min(1, (now - t0) / 1100);
    num.textContent = `+${Math.round(amount * (1 - Math.pow(1 - k, 3))).toLocaleString("en-US")}`;
    if (k < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  const end = () => { wrap.classList.add("is-out"); setTimeout(() => { wrap.remove(); showing = false; }, 400); };
  const reduced = (() => { try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; } })();
  if (!webgl || reduced) { setTimeout(end, 2200); return; }
  load().then(({ mountShower }) => {
    const s = mountShower(c, { amount });
    s.then(() => { s.dispose(); end(); });
  }, () => setTimeout(end, 2200));
}
