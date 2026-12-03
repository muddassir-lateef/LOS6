// The big camera in the middle of the game scenes (the Center slot, lib/setup.ts) rotates between
// the crowd and the casters by itself (hub_state.show.centerCam). Every dashboard connected to OBS
// works out the same camera from the clock (server time), so two open dashboards never fight: they
// both pick the same one, and only switch when it isn't showing already. Tapping a camera in the
// Center spot (On air → Cameras) stops the rotation and holds that one.

import { useEffect, useRef } from "react";
import { RequestBatchExecutionType } from "obs-websocket-js";
import type { BroadcastAction } from "./actions";
import { offerUndo } from "./undo";
import { camInputName, type HubConfig } from "./cameras";
import { CENTER_FADE_FILTER, CENTER_FADE_SCENE, type Obs } from "./obs";
import { serverNow } from "./serverTime";
import type { useHubState } from "./state";

type Hub = ReturnType<typeof useHubState>;
export type CenterCam = { on: boolean; secs: number; cams: string[] };
export const DEFAULT_CENTER: CenterCam = { on: true, secs: 20, cams: ["crowd", "casters"] };
export const CENTER_SECS = [10, 15, 20, 30, 45, 60] as const;
export const CENTER_SLOT = "Center";

export const centerOf = (show: { centerCam?: Partial<CenterCam> | null }): CenterCam => ({ ...DEFAULT_CENTER, ...(show.centerCam ?? {}) });

/** The camera (id) the rotation shows at this moment (server time, ms); null when it's off or has nothing to rotate. */
export function centerTarget(c: CenterCam, cameras: { id: string }[], now: number): string | null {
  const cams = c.cams.filter((id) => cameras.some((x) => x.id === id));
  if (!c.on || !cams.length) return null;
  const secs = Math.max(5, c.secs || 20);
  return cams[Math.floor(now / 1000 / secs) % cams.length];
}

/** Copilot: the big centre camera's rotation (on or held, how often, which cameras). Undo works. */
export function centerActions(hub: Hub, cameras: { id: string; name: string }[]): BroadcastAction[] {
  return [{
    id: "cam.center", label: "Centre camera rotation", risk: "safe",
    description: `The big camera in the middle of the Game and Team scenes rotates between cameras (default the crowd and the casters, every 20 s). Turn the rotation on or off (off holds whichever is showing), set the seconds per camera, or which cameras rotate (ids: ${cameras.map((c) => `${c.id} = ${c.name}`).join(", ")}). Undo works.`,
    params: [
      { name: "on", type: "boolean", description: "true = rotate, false = hold", optional: true },
      { name: "secs", type: "number", description: "Seconds per camera (5-120)", optional: true, min: 5, max: 120 },
      { name: "cams", type: "string", description: "Comma-separated camera ids to rotate between", optional: true },
    ],
    run: async (a) => {
      const cur = centerOf(hub.state.show);
      const next = { ...cur };
      if (a?.on !== undefined && a.on !== "") next.on = !(a.on === false || a.on === "false");
      if (a?.secs !== undefined && a.secs !== "") next.secs = Math.max(5, Math.min(120, Math.round(Number(a.secs)) || cur.secs));
      if (typeof a?.cams === "string" && a.cams.trim()) {
        const ids = a.cams.split(",").map((x) => x.trim()).filter((id) => cameras.some((c) => c.id === id));
        if (!ids.length) throw new Error(`No such camera. Ids: ${cameras.map((c) => c.id).join(", ")}`);
        next.cams = ids;
      }
      const prev = hub.state.show.centerCam ?? null;
      hub.patch({ show: { centerCam: next } });
      offerUndo("Centre camera changed", () => hub.patch({ show: { centerCam: prev ?? cur } }));
      const names = next.cams.map((id) => cameras.find((c) => c.id === id)?.name ?? id).join(" and ");
      return next.on ? `The centre camera rotates between ${names} every ${next.secs} s.` : "The centre camera is held on the one showing.";
    },
  } as BroadcastAction];
}

const FADE_MS = 900;

/**
 * A soft change of the centre camera: the next camera fades in over the one showing (on the fade layer, setup.ts),
 * then the slot below switches to it and the layer goes back to see-through, so nothing jumps. The whole fade is
 * one batch that OBS runs on its own clock (its timed waits between the steps): a dashboard in a background tab,
 * whose timers the browser slows to once a second, can't leave it half-way (two pictures blended). False when
 * there's no fade layer (scenes built before it): the caller cuts instead.
 */
export async function crossfade(o: Obs, slot: { scene: string; items: { id: number; enabled: boolean }[] }, itemId: number, source: string) {
  const call = o.obs.call.bind(o.obs);
  const layer = (await call("GetSceneItemList", { sceneName: CENTER_FADE_SCENE }).catch(() => null))?.sceneItems as { sceneItemId: number; sourceName: string; sceneItemEnabled: boolean }[] | undefined;
  const top = layer?.find((it) => it.sourceName === source);
  if (!layer || !top) return false;
  const f = await call("GetSourceFilter", { sourceName: CENTER_FADE_SCENE, filterName: CENTER_FADE_FILTER }).catch(() => null);
  if (!f) return false; // no fade filter
  // part-way up: another dashboard fading right now (it moves: leave it to that one), or left stuck by an older
  // version (it doesn't move: clear it and go on)
  const level = (x: unknown) => Number(((x as { filterSettings?: { opacity?: number } } | null)?.filterSettings?.opacity) ?? 0);
  if (level(f) > 0.02) {
    await new Promise((r) => setTimeout(r, FADE_MS + 300));
    const again = await call("GetSourceFilter", { sourceName: CENTER_FADE_SCENE, filterName: CENTER_FADE_FILTER }).catch(() => null);
    if (Math.abs(level(again) - level(f)) > 0.001) return true;
  }
  const opacity = (v: number) => ({ requestType: "SetSourceFilterSettings", requestData: { sourceName: CENTER_FADE_SCENE, filterName: CENTER_FADE_FILTER, filterSettings: { opacity: v }, overlay: true } });
  const enable = (sceneName: string, sceneItemId: number, sceneItemEnabled: boolean) => ({ requestType: "SetSceneItemEnabled", requestData: { sceneName, sceneItemId, sceneItemEnabled } });
  const wait = (ms: number) => ({ requestType: "Sleep", requestData: { sleepMillis: Math.round(ms) } });
  const steps = Math.round(FADE_MS / 75); // each step also takes OBS a little time to apply: fewer, longer steps keep it near FADE_MS
  const batch = [
    opacity(0),
    // the next camera on the (still see-through) layer, alone
    enable(CENTER_FADE_SCENE, top.sceneItemId, true),
    ...layer.filter((it) => it.sceneItemId !== top.sceneItemId && it.sceneItemEnabled).map((it) => enable(CENTER_FADE_SCENE, it.sceneItemId, false)),
    // fade it in, easing in and out
    ...Array.from({ length: steps }, (_, i) => { const t = (i + 1) / steps; return [opacity(t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2), wait(FADE_MS / steps)]; }).flat(),
    // the slot below takes the same camera (no visible change), then the layer goes back to see-through
    enable(slot.scene, itemId, true),
    ...slot.items.filter((it) => it.id !== itemId && it.enabled).map((it) => enable(slot.scene, it.id, false)),
    wait(80),
    opacity(0),
  ];
  try {
    await o.obs.callBatch(batch as any, { executionType: RequestBatchExecutionType.SerialRealtime, haltOnFailure: false });
  } catch {
    await call("SetSourceFilterSettings", { sourceName: CENTER_FADE_SCENE, filterName: CENTER_FADE_FILTER, filterSettings: { opacity: 0 }, overlay: true }).catch(() => {});
    return false;
  }
  return true;
}

/** On the dashboard: keeps the Center slot on the rotation's camera, cross-fading between them. */
export function useCenterCam(obs: Obs, config: HubConfig, hub: Hub) {
  const latest = useRef({ obs, config, hub });
  latest.current = { obs, config, hub };
  const busy = useRef(false);
  useEffect(() => {
    const t = setInterval(async () => {
      const { obs: o, config: cfg, hub: h } = latest.current;
      if (busy.current || o.status !== "connected") return;
      const c = centerOf(h.state.show);
      const id = centerTarget(c, cfg.cameras, serverNow());
      if (!id) return;
      const slot = o.info.slots.find((s) => s.label === CENTER_SLOT);
      const cam = cfg.cameras.find((x) => x.id === id);
      const item = cam && slot?.items.find((it) => it.source === camInputName(cam));
      if (!slot || !item || (item.enabled && slot.items.every((it) => it === item || !it.enabled))) return;
      busy.current = true;
      try {
        // a soft cross-fade; without the fade layer (older scenes): the new one first, then the rest off
        if (!(await crossfade(o, slot, item.id, item.source))) {
          await o.obs.call("SetSceneItemEnabled", { sceneName: slot.scene, sceneItemId: item.id, sceneItemEnabled: true });
          for (const it of slot.items) if (it.id !== item.id && it.enabled) await o.obs.call("SetSceneItemEnabled", { sceneName: slot.scene, sceneItemId: it.id, sceneItemEnabled: false });
        }
      } catch { /* OBS busy or rebuilding: next tick tries again */ } finally { busy.current = false; }
    }, 1000);
    return () => clearInterval(t);
  }, []);
}
