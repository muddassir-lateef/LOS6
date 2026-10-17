// Builds the whole LOS6 scene collection in OBS from the hub config.
//
// Layout model:
//   * Every camera is ONE browser source, created once and referenced from
//     every slot scene, so it stays connected and switching is instant.
//   * A "slot" is a nested scene (LOS6 [slot] PiP, ...) holding all cameras,
//     with exactly one visible. The dashboard picks the camera by toggling
//     visibility. A slot is placed in any number of layout scenes.
//   * Layout scenes (LOS6 · Game, ...) position slots and overlays.
//
// Re-running removes everything prefixed "LOS6" and rebuilds it. Other
// scenes and sources in the collection are left alone.

import type OBSWebSocket from "obs-websocket-js";
import { camInputName, viewUrl, type HubConfig } from "./cameras";
import { SCENE_PREFIX, SLOT_PREFIX } from "./obs";

type Box = { x: number; y: number; w: number; h: number }; // fractions of the canvas
const FULL: Box = { x: 0, y: 0, w: 1, h: 1 };

type SlotDef = { name: string; defaultCam: number | null };
const SLOTS: SlotDef[] = [
  { name: "Game", defaultCam: null }, // holds the game placeholder; add your game capture here
  { name: "Desk", defaultCam: 2 },
  { name: "Pod A", defaultCam: 0 },
  { name: "Pod B", defaultCam: 1 },
  { name: "PiP", defaultCam: 0 },
  { name: "Feature", defaultCam: 0 },
];

type Overlay = "scoreboard" | "lowerthird" | "casters" | "starting" | "brb" | "ending";
const OVERLAY_PATH: Record<Overlay, string> = {
  scoreboard: "/overlay/scoreboard",
  lowerthird: "/overlay/lowerthird",
  casters: "/overlay/casters",
  starting: "/overlay/screen?mode=starting",
  brb: "/overlay/screen?mode=brb",
  ending: "/overlay/screen?mode=ending",
};
const OVERLAY_NAME: Record<Overlay, string> = {
  scoreboard: "LOS6 Overlay · Scoreboard",
  lowerthird: "LOS6 Overlay · Lower Third",
  casters: "LOS6 Overlay · Casters",
  starting: "LOS6 Overlay · Starting Soon",
  brb: "LOS6 Overlay · BRB",
  ending: "LOS6 Overlay · Ending",
};

type Layer = { slot: string; box?: Box } | { overlay: Overlay };

// Bottom layer first. PiP sits mid-left, clear of the AoE2 minimap and score panel.
const LAYOUTS: { name: string; layers: Layer[] }[] = [
  { name: "Starting Soon", layers: [{ overlay: "starting" }] },
  { name: "Casters", layers: [{ slot: "Desk" }, { overlay: "casters" }, { overlay: "lowerthird" }] },
  {
    name: "Casters + Teams",
    layers: [
      { slot: "Desk", box: { x: 0.03, y: 0.2, w: 0.55, h: 0.55 } },
      { slot: "Pod A", box: { x: 0.61, y: 0.12, w: 0.36, h: 0.36 } },
      { slot: "Pod B", box: { x: 0.61, y: 0.52, w: 0.36, h: 0.36 } },
      { overlay: "scoreboard" },
      { overlay: "lowerthird" },
    ],
  },
  { name: "Game", layers: [{ slot: "Game" }, { overlay: "scoreboard" }, { overlay: "lowerthird" }] },
  {
    name: "Game + PiP",
    layers: [
      { slot: "Game" },
      { slot: "PiP", box: { x: 0.012, y: 0.5, w: 0.24, h: 0.24 } },
      { overlay: "scoreboard" },
      { overlay: "lowerthird" },
    ],
  },
  { name: "Pod Cam", layers: [{ slot: "Feature" }, { overlay: "lowerthird" }] },
  {
    name: "Both Pods",
    layers: [
      { slot: "Pod A", box: { x: 0, y: 0.25, w: 0.5, h: 0.5 } },
      { slot: "Pod B", box: { x: 0.5, y: 0.25, w: 0.5, h: 0.5 } },
      { overlay: "scoreboard" },
      { overlay: "lowerthird" },
    ],
  },
  { name: "BRB", layers: [{ overlay: "brb" }] },
  { name: "Ending", layers: [{ overlay: "ending" }] },
];

export async function setupObs(obs: OBSWebSocket, cfg: HubConfig, log: (s: string) => void) {
  const video = await obs.call("GetVideoSettings");
  const W = video.baseWidth;
  const H = video.baseHeight;
  const browser = (url: string) => ({
    url, width: W, height: H, fps: 30, shutdown: false, restart_when_active: false, reroute_audio: false,
  });

  // --- 1. clear previous LOS6 build ---
  const { scenes } = await obs.call("GetSceneList");
  const allScenes = (scenes as { sceneName: string }[]).map((s) => s.sceneName);
  const ours = allScenes.filter((n) => n.startsWith("LOS6"));

  // Keep sources the user added into slots themselves (e.g. game capture in the Game slot).
  const kept: { slot: string; source: string; enabled: boolean }[] = [];
  for (const scene of ours.filter((n) => n.startsWith(SLOT_PREFIX))) {
    const { sceneItems } = await obs.call("GetSceneItemList", { sceneName: scene });
    for (const it of sceneItems as any[]) {
      if (!String(it.sourceName).startsWith("LOS6")) kept.push({ slot: scene, source: it.sourceName, enabled: it.sceneItemEnabled });
    }
  }

  if (ours.length) {
    let safe = allScenes.find((n) => !n.startsWith("LOS6"));
    if (!safe) {
      safe = "Scene";
      await obs.call("CreateScene", { sceneName: safe });
    }
    await obs.call("SetCurrentProgramScene", { sceneName: safe });
    const { studioModeEnabled } = await obs.call("GetStudioModeEnabled");
    if (studioModeEnabled) await obs.call("SetCurrentPreviewScene", { sceneName: safe });
    for (const n of ours) await obs.call("RemoveScene", { sceneName: n });
    log(`Removed ${ours.length} old LOS6 scenes`);
  }
  const { inputs } = await obs.call("GetInputList");
  for (const inp of inputs as { inputName: string }[]) {
    if (inp.inputName.startsWith("LOS6")) {
      try {
        await obs.call("RemoveInput", { inputName: inp.inputName });
      } catch {}
    }
  }

  // --- 2. helpers ---
  const created = new Set<string>();
  const addSource = async (scene: string, source: string, settings: object | null, enabled = true) => {
    let id: number;
    if (!created.has(source) && settings) {
      const r = await obs.call("CreateInput", {
        sceneName: scene, inputName: source, inputKind: "browser_source", inputSettings: settings as any, sceneItemEnabled: enabled,
      });
      id = r.sceneItemId;
      created.add(source);
    } else {
      const r = await obs.call("CreateSceneItem", { sceneName: scene, sourceName: source, sceneItemEnabled: enabled });
      id = r.sceneItemId;
    }
    return id;
  };
  const place = async (scene: string, id: number, box: Box) => {
    await obs.call("SetSceneItemTransform", {
      sceneName: scene,
      sceneItemId: id,
      sceneItemTransform: {
        positionX: Math.round(box.x * W),
        positionY: Math.round(box.y * H),
        alignment: 5, // top-left
        boundsType: "OBS_BOUNDS_SCALE_INNER",
        boundsAlignment: 0,
        boundsWidth: Math.round(box.w * W),
        boundsHeight: Math.round(box.h * H),
      },
    });
  };

  // --- 3. slots (cameras live here) ---
  for (const slot of SLOTS) {
    const scene = SLOT_PREFIX + slot.name;
    await obs.call("CreateScene", { sceneName: scene });
    if (slot.defaultCam === null) {
      await addSource(scene, "LOS6 Game Placeholder",
        browser(`${cfg.overlayBase}/placeholder?label=${encodeURIComponent("Game feed")}&hint=${encodeURIComponent(`Add your game capture to "${scene}"`)}&color=%23334155`));
      continue;
    }
    for (const [i, cam] of cfg.cameras.entries()) {
      await addSource(scene, camInputName(cam), browser(viewUrl(cam, cfg)), i === (slot.defaultCam < cfg.cameras.length ? slot.defaultCam : 0));
    }
  }
  for (const k of kept) {
    const id = await addSource(k.slot, k.source, null, k.enabled);
    await place(k.slot, id, FULL);
    if (k.enabled) {
      // A user source that was showing wins over our placeholders/cameras.
      const { sceneItems } = await obs.call("GetSceneItemList", { sceneName: k.slot });
      for (const it of sceneItems as any[]) {
        if (it.sceneItemId !== id && it.sceneItemEnabled) {
          await obs.call("SetSceneItemEnabled", { sceneName: k.slot, sceneItemId: it.sceneItemId, sceneItemEnabled: false });
        }
      }
    }
  }
  if (kept.length) log(`Kept ${kept.length} of your own sources in slots (${[...new Set(kept.map((k) => k.source))].join(", ")})`);
  log(`Created ${SLOTS.length} camera slots with ${cfg.cameras.length} cameras`);

  // --- 4. layout scenes ---
  for (const layout of LAYOUTS) {
    const scene = SCENE_PREFIX + layout.name;
    await obs.call("CreateScene", { sceneName: scene });
    for (const layer of layout.layers) {
      if ("slot" in layer) {
        const id = await addSource(scene, SLOT_PREFIX + layer.slot, null);
        await place(scene, id, layer.box ?? FULL);
      } else {
        const id = await addSource(scene, OVERLAY_NAME[layer.overlay], browser(cfg.overlayBase + OVERLAY_PATH[layer.overlay]));
        await place(scene, id, FULL);
      }
    }
  }
  log(`Created ${LAYOUTS.length} layout scenes`);

  await obs.call("SetCurrentProgramScene", { sceneName: SCENE_PREFIX + "Starting Soon" });
  log("Done. Program is on “LOS6 · Starting Soon”.");
}

/** Which layout scenes each slot appears in (for the dashboard). */
export const SLOT_USAGE: Record<string, string[]> = Object.fromEntries(
  SLOTS.map((s) => [s.name, LAYOUTS.filter((l) => l.layers.some((x) => "slot" in x && x.slot === s.name)).map((l) => l.name)]),
);

/** Overlay URLs, for adding sources to OBS by hand or opening on a TV. */
export const OVERLAY_URLS = Object.entries(OVERLAY_PATH).map(([k, path]) => ({ name: OVERLAY_NAME[k as Overlay], path }));
