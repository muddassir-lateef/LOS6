// The big camera in the middle of the game scenes (the Center slot, lib/setup.ts) rotates between
// the crowd and the casters by itself (hub_state.show.centerCam). Every dashboard connected to OBS
// works out the same camera from the clock (server time), so two open dashboards never fight: they
// both pick the same one, and only switch when it isn't showing already. Tapping a camera in the
// Center spot (On air → Cameras) stops the rotation and holds that one.

import { useEffect, useRef } from "react";
import type { BroadcastAction } from "./actions";
import { offerUndo } from "./undo";
import { camInputName, type HubConfig } from "./cameras";
import type { Obs } from "./obs";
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

/** On the dashboard: keeps the Center slot on the rotation's camera. */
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
        // the new one first, then the rest off: no empty frame in between
        await o.obs.call("SetSceneItemEnabled", { sceneName: slot.scene, sceneItemId: item.id, sceneItemEnabled: true });
        for (const it of slot.items) if (it.id !== item.id && it.enabled) await o.obs.call("SetSceneItemEnabled", { sceneName: slot.scene, sceneItemId: it.id, sceneItemEnabled: false });
      } catch { /* OBS busy or rebuilding: next tick tries again */ } finally { busy.current = false; }
    }, 1000);
    return () => clearInterval(t);
  }, []);
}
