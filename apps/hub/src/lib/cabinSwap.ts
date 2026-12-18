// "Teams in swapped cabins": the hub takes Team A (the toss winner, the scoreboard's left) to sit in Cabin A. When
// the teams sit the other way round, the crew turns this on for the set (Live → Cameras) instead of changing the
// set's teams, so the drafts, the game log and the team books keep the toss's sides. It's kept as the set's id
// (state.show.cabinSwap), so it ends by itself when another set is on air or next.
//   OBS: every Cabin A / Cabin B spot (Left, Right, Team A/B Cam, Back A/B, Room A/B, Seat A1–B3) shows the other
//        cabin's matching camera (a1 ↔ b1, wallA ↔ wallB…), mirrored from what's picked now; the two webcam comms
//        sources swap links (lib/setup.ts syncCameraSources). Applied by the dashboard that runs OBS.
//   Overlays: Wall View swaps its halves; the single-camera labels name the team that sits in that cabin.
import { useEffect, useRef } from "react";
import { camInputName, effectiveCameras, type Camera, type HubConfig } from "./cameras";
import type { Obs } from "./obs";
import { currentSeries, useSeries } from "./series";
import { useHubState, type HubState } from "./state";

type Cabin = "A" | "B";
const other = (c: Cabin): Cabin => (c === "A" ? "B" : "A");

/** Whether the teams sit in swapped cabins for this set. */
export const cabinSwapOn = (show: HubState["show"], seriesId: string | null | undefined) => !!seriesId && show.cabinSwap === seriesId;

/** For overlays: whether the set on air (or next) has its teams in swapped cabins. */
export function useCabinSwap() {
  const { state } = useHubState();
  const live = currentSeries(useSeries() ?? []);
  return cabinSwapOn(state.show, live?.id);
}

/** The cabin a seat or camera is physically in, given the swap: seat "A1" shows Team B's seat 1 when swapped. */
export const swapSeat = (seat: string, swapped: boolean) => (swapped && /^[AB]\d$/.test(seat) ? other(seat[0] as Cabin) + seat.slice(1) : seat);
/** The team (A / B) sitting in a cabin. */
export const teamInCabin = (cabin: Cabin, swapped: boolean): Cabin => (swapped ? other(cabin) : cabin);

/** The cabin an OBS spot is for (null: not a cabin spot, e.g. Center, Desk, Wall). */
export function slotCabin(label: string): Cabin | null {
  if (label === "Left") return "A";
  if (label === "Right") return "B";
  const m = /^(?:Seat ([AB])\d|Team ([AB]) Cam|Back ([AB])|Room ([AB]))$/.exec(label);
  return (m?.slice(1).find(Boolean) as Cabin | undefined) ?? null;
}
/** The cabin a camera is in (from its room or seat), null for the others. */
export const camCabin = (c: Camera): Cabin | null => (/Cabin ([AB])/.exec(c.room ?? "")?.[1] as Cabin | undefined) ?? (c.seat ? (c.seat[0] as Cabin) : null);

/** The other cabin's matching camera: the same seat, else the same id with the other letter (wallA ↔ wallB, aMain ↔ bMain). */
export function partnerCam(c: Camera, cams: Camera[]): Camera | null {
  const cab = camCabin(c);
  if (!cab) return null;
  if (c.seat) return cams.find((x) => x.seat === other(cab) + c.seat!.slice(1)) ?? null;
  const flip = (s: string) => ({ a: "b", b: "a", A: "B", B: "A" } as Record<string, string>)[s];
  const id = /^[ab](?=\d|Main$)/.test(c.id) ? flip(c.id[0]) + c.id.slice(1) : /[AB]$/.test(c.id) ? c.id.slice(0, -1) + flip(c.id.slice(-1)) : null;
  return (id && cams.find((x) => x.id === id && x.id !== c.id)) || null;
}

/** OBS: puts every cabin spot on the right cabin's camera for the swap (or back). Idempotent. Returns a line per change. */
export async function applyCabinSwap(obs: Obs, cfg: HubConfig, swapped: boolean): Promise<string[]> {
  const cams = effectiveCameras(cfg);
  const bySource = new Map(cams.map((c) => [camInputName(c), c]));
  const out: string[] = [];
  for (const slot of obs.info.slots) {
    const cab = slotCabin(slot.label);
    if (!cab) continue;
    const want = swapped ? other(cab) : cab; // the cabin whose camera this spot should show
    for (const it of slot.items.filter((x) => x.enabled)) {
      const cam = bySource.get(it.source);
      const cc = cam && camCabin(cam);
      if (!cam || !cc || cc === want) continue;
      const p = partnerCam(cam, cams);
      const pItem = p && slot.items.find((x) => x.source === camInputName(p));
      if (!pItem) continue;
      // the new one first, then the old one off: no empty frame in between
      await obs.obs.call("SetSceneItemEnabled", { sceneName: slot.scene, sceneItemId: pItem.id, sceneItemEnabled: true });
      await obs.obs.call("SetSceneItemEnabled", { sceneName: slot.scene, sceneItemId: it.id, sceneItemEnabled: false });
      out.push(`${slot.label}: ${cam.name} → ${p!.name}`);
    }
  }
  return out;
}

/** On the dashboard that runs OBS: applies the swap when it's turned on or off (or ends with the set). */
export function useApplyCabinSwap(obs: Obs, cfg: HubConfig, swapped: boolean) {
  const latest = useRef({ obs, cfg });
  latest.current = { obs, cfg };
  const seen = useRef<boolean | null>(null);
  useEffect(() => {
    if (obs.status !== "connected" || !obs.info.slots.length) return;
    if (seen.current === null) { seen.current = swapped; return; } // on load: leave OBS as it is
    if (seen.current === swapped) return;
    seen.current = swapped;
    void applyCabinSwap(latest.current.obs, latest.current.cfg, swapped).catch(() => {});
  }, [swapped, obs.status, obs.info.slots.length]);
}
