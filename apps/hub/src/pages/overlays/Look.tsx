// The overlay "look": v1 is the painted Lahore backgrounds (the original), v2 swaps the full-screen
// backgrounds for the AI-made video loops in /brand/v2 (torch-lit fort gate, torchlight on stone,
// smoke through light beams, the six team beams, a gold burst for the champions). The crew switches it live from the dashboard's top bar (state.show.look);
// ?look=v1|v2 on an overlay's address pins one (handy for previews).
import { useEffect, useRef } from "react";
import type { HubState } from "../../lib/state";

export type Look = "v1" | "v2";

export function useLook(state: HubState): Look {
  const q = new URLSearchParams(location.search).get("look");
  if (q === "v1" || q === "v2") return q;
  return state.show.look === "v2" ? "v2" : "v1";
}

/** The v2 clips (public/brand/v2), by what they show. */
export const V2 = {
  gate: "/brand/v2/gate.webm", // the Alamgiri Gate at night, torches along the steps
  badshahi: "/brand/v2/badshahi.webm", // a banner in the wind over the Badshahi Mosque at dusk
  feather: "/brand/v2/feather.webm", // a golden feather drifting through sparks
  stone: "/brand/v2/stone.webm", // torchlight flickering on carved stone
  hall: "/brand/v2/hall.webm", // smoke and a torch in a dark hall
  beams: "/brand/v2/beams.webm", // smoke drifting through warm light beams
  teams: "/brand/v2/teams.webm", // six beams of light, one per team colour
  burst: "/brand/v2/burst.webm", // gold dust bursting outward
} as const;

/**
 * A looping background video, slowed down (calmer) and darkened so text stays readable
 * (dim: 0 as shot, 1 black). Without `src`, just the darkening (over a ClipLoop).
 * The clips were cropped of the letterbox bars they were generated with.
 */
export function VideoBg({ src, rate = 0.8, dim = 0.35 }: { src?: string; rate?: number; dim?: number }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.playbackRate = rate;
    v.play().catch(() => {});
  }, [src, rate]);
  return (
    <>
      {src && <video ref={ref} key={src} className="v2-bg" src={src} muted autoPlay loop playsInline preload="auto" />}
      <div className="v2-dim" style={{ ["--dim" as any]: dim }} />
    </>
  );
}

const CITIES = ["lahore", "quetta", "multan", "islamabad", "karachi", "peshawar"];
/** A team's own world for the v2 Versus (its banner, from the trailer kits), by the city in its name. */
export function teamVideo(name: string | null | undefined): string | null {
  const n = (name ?? "").toLowerCase();
  const city = CITIES.find((c) => n.includes(c));
  return city ? `/brand/v2/team-${city}.webm` : null;
}
