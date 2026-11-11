// Mughal Lahore at dusk: the animated brand background behind the full-screen
// scenes (backdrop, starting / brb / ending, champions). Art: brand-raw 57–61,
// keyed to /brand/lahore/.

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { BrandStage } from "./Overlays";
import "./lahore.css";

export type LahoreScene = "fort" | "road" | "oldcity";
const SCENES: LahoreScene[] = ["fort", "road", "oldcity"];
const CYCLE_MS = 80_000;

const art = (name: string) => `/brand/lahore/${name}.webp`;

// dust motes: fixed pseudo-random spots so the scene looks the same on every PC
const MOTES = Array.from({ length: 26 }, (_, i) => ({
  left: (i * 37.7) % 100, delay: -((i * 7.3) % 18), dur: 14 + ((i * 5.1) % 10), size: 3 + (i % 4),
}));

function Lantern({ src, side }: { src: string; side: "l1" | "l2" }) {
  return <div className={`lh-lantern ${side}`}><img src={art(src)} alt="" /></div>;
}

/** One wall torch with a flickering glow; `flip` mirrors it for the other side. */
export function Torch({ n, flip, style }: { n: 1 | 2 | 3; flip?: boolean; style: React.CSSProperties }) {
  return <div className={`lh-torch${flip ? " flip" : ""}`} style={style}><img src={art(`torch-${n}`)} alt="" /></div>;
}

function Layers({ scene }: { scene: LahoreScene }) {
  if (scene === "road") {
    // the fort gate with the elephant procession on the road, full bleed
    return (
      <>
        <img className="lh-road" src={art("fort-road")} alt="" />
        <div className="lh-haze" />
        <div className="lh-shade soft" />
        <Lantern src="lantern-3" side="l1" />
        <Lantern src="lantern-2" side="l2" />
      </>
    );
  }
  if (scene === "oldcity") {
    // the walled city around its gate, the mosque far off on the right
    return (
      <>
        <img className="lh-mosque r" src={art("mosque")} alt="" />
        <img className="lh-gate" src={art("city-gate")} alt="" />
        <div className="lh-haze" />
        <div className="lh-shade soft" />
        <Lantern src="lantern-1" side="l1" />
        <Lantern src="lantern-3" side="l2" />
      </>
    );
  }
  // the fort behind the walled-city rooftops, the mosque far off on the left
  return (
    <>
      <img className="lh-mosque" src={art("mosque")} alt="" />
      <img className="lh-fort" src={art("fort")} alt="" />
      <div className="lh-haze" />
      <img className="lh-city" src={art("city")} alt="" />
      <div className="lh-shade" />
      <Lantern src="lantern-2" side="l1" />
      <Lantern src="lantern-1" side="l2" />
    </>
  );
}

/**
 * The background: aged paper and a warm dusk glow, one of the Lahore scenes
 * (or all of them in turn with a slow crossfade, `scene="cycle"`), rising gold
 * dust and the falcon crossing now and then.
 */
export function LahoreStage({ scene = "fort" }: { scene?: LahoreScene | "cycle" }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (scene !== "cycle") return;
    const t = setInterval(() => setI((n) => n + 1), CYCLE_MS);
    return () => clearInterval(t);
  }, [scene]);
  const cur = scene === "cycle" ? SCENES[i % SCENES.length] : scene;
  return (
    <>
      <BrandStage corners={false} skyline={false} />
      <div className="lh-glow" />
      <AnimatePresence initial={false}>
        <motion.div key={cur} className="lh-scene" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 2.5 }}>
          <Layers scene={cur} />
        </motion.div>
      </AnimatePresence>
      <div className="lh-motes">
        {MOTES.map((m, k) => (
          <i key={k} style={{ left: `${m.left}%`, width: m.size, height: m.size, animationDelay: `${m.delay}s`, animationDuration: `${m.dur}s` }} />
        ))}
      </div>
      <motion.img className="lh-falcon" src="/brand/falcon-flight.svg" alt=""
        initial={{ x: 2100, y: 0 }} animate={{ x: -500, y: [0, -50, -10, -70] }}
        transition={{ duration: 26, repeat: Infinity, ease: "linear", repeatDelay: 14 }} />
    </>
  );
}

/** `?scene=fort|road|oldcity` pins a scene (handy for previews); otherwise `fallback`. */
export function sceneParam(fallback: LahoreScene | "cycle"): LahoreScene | "cycle" {
  const q = new URLSearchParams(location.search).get("scene");
  return q === "cycle" || SCENES.includes(q as LahoreScene) ? (q as LahoreScene | "cycle") : fallback;
}
