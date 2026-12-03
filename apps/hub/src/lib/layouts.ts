// Layout calibration: read positions/sizes/crops of everything in the LOS6
// scenes from OBS, save them (Supabase, admins only), and put them back after a
// rebuild or on demand. No saved layout = the built-in defaults from setup.ts.

import type OBSWebSocket from "obs-websocket-js";
import { supabase } from "./auth";
import { SLOT_PREFIX } from "./obs";

// Transform fields OBS accepts back in SetSceneItemTransform (the rest are computed).
const WRITABLE = [
  "positionX", "positionY", "rotation", "scaleX", "scaleY", "alignment",
  "boundsType", "boundsAlignment", "boundsWidth", "boundsHeight",
  "cropLeft", "cropRight", "cropTop", "cropBottom", "cropToBounds",
] as const;

type Transform = Partial<Record<(typeof WRITABLE)[number], number | string | boolean>>;

export type SavedItem = {
  source: string;
  transform: Transform;
  /** Only recorded for layout scenes: in slots, which camera is visible is live state, not layout. */
  enabled?: boolean;
};

export type SavedLayout = {
  canvas: { width: number; height: number };
  scenes: Record<string, { items: SavedItem[] }>;
};

export type LayoutRow = { data: SavedLayout; updated_at: string; updated_by: string | null };

const ROW_ID = "default";

export async function loadLayout(): Promise<LayoutRow | null> {
  const { data, error } = await supabase.from("obs_layouts").select("data, updated_at, updated_by").eq("id", ROW_ID).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as LayoutRow) ?? null;
}

export async function saveLayout(layout: SavedLayout, userId: string | undefined) {
  const { error } = await supabase
    .from("obs_layouts")
    .upsert({ id: ROW_ID, data: layout, updated_at: new Date().toISOString(), updated_by: userId ?? null });
  if (error) throw new Error(error.message);
}

export async function clearLayout() {
  const { error } = await supabase.from("obs_layouts").delete().eq("id", ROW_ID);
  if (error) throw new Error(error.message);
}

/** Snapshot every item in every LOS6 scene (layouts and slots). */
export async function captureLayout(obs: OBSWebSocket): Promise<SavedLayout> {
  const video = await obs.call("GetVideoSettings");
  const { scenes } = await obs.call("GetSceneList");
  const out: SavedLayout = { canvas: { width: video.baseWidth, height: video.baseHeight }, scenes: {} };
  for (const { sceneName } of scenes as { sceneName: string }[]) {
    if (!sceneName.startsWith("LOS6")) continue;
    const isSlot = sceneName.startsWith(SLOT_PREFIX);
    const { sceneItems } = await obs.call("GetSceneItemList", { sceneName });
    const seen = new Set<string>();
    const items: SavedItem[] = [];
    for (const it of sceneItems as any[]) {
      if (seen.has(it.sourceName)) continue; // one entry per source per scene
      seen.add(it.sourceName);
      const t: Transform = {};
      for (const k of WRITABLE) if (it.sceneItemTransform?.[k] !== undefined) t[k] = it.sceneItemTransform[k];
      items.push({ source: it.sourceName, transform: writable(t), ...(isSlot ? {} : { enabled: it.sceneItemEnabled }) });
    }
    out.scenes[sceneName] = { items };
  }
  return out;
}

/**
 * What OBS will take back: an item with no picture (an audio-only source: comms, the caster mic, music) reports
 * a 0 x 0 bounding box, which OBS then refuses ("below the minimum of 1"): leave the box out for those.
 */
function writable(t: Transform): Transform {
  const out = { ...t };
  if (!(Number(out.boundsWidth) >= 1) || !(Number(out.boundsHeight) >= 1)) {
    delete out.boundsWidth; delete out.boundsHeight;
    if (out.boundsType && out.boundsType !== "OBS_BOUNDS_NONE") delete out.boundsType;
  }
  return out;
}

/** Scale a saved transform to the current canvas (e.g. layout saved at 1080p, OBS now 1440p). */
function scaled(t: Transform, f: number): Transform {
  if (f === 1) return writable(t);
  t = writable(t);
  const n = (k: keyof Transform) => (typeof t[k] === "number" ? (t[k] as number) * f : t[k]);
  return { ...t, positionX: n("positionX"), positionY: n("positionY"), boundsWidth: n("boundsWidth"), boundsHeight: n("boundsHeight"),
    ...(t.boundsType === "OBS_BOUNDS_NONE" ? { scaleX: n("scaleX"), scaleY: n("scaleY") } : {}) };
}

/**
 * Put a saved layout onto the current LOS6 scenes. Items are matched by source
 * name; your own sources that were in a LOS6 scene when saved (logos etc.) are
 * added back if OBS still has them. Returns how many items were placed.
 */
export async function applyLayout(obs: OBSWebSocket, layout: SavedLayout, log: (s: string) => void) {
  const video = await obs.call("GetVideoSettings");
  const f = video.baseWidth / layout.canvas.width;
  const { scenes } = await obs.call("GetSceneList");
  const existing = new Set((scenes as { sceneName: string }[]).map((s) => s.sceneName));
  const { inputs } = await obs.call("GetInputList");
  const sources = new Set([...existing, ...(inputs as { inputName: string }[]).map((i) => i.inputName)]);

  let placed = 0;
  let added = 0;
  const missing = new Set<string>();
  const skipped: string[] = [];
  for (const [scene, { items }] of Object.entries(layout.scenes)) {
    if (!existing.has(scene)) continue;
    const { sceneItems } = await obs.call("GetSceneItemList", { sceneName: scene });
    const bySource = new Map((sceneItems as any[]).map((it) => [it.sourceName as string, it.sceneItemId as number]));
    for (const item of items) {
      let id = bySource.get(item.source);
      if (id === undefined) {
        if (item.source.startsWith("LOS6") || !sources.has(item.source)) {
          if (!item.source.startsWith("LOS6")) missing.add(item.source);
          continue;
        }
        id = (await obs.call("CreateSceneItem", { sceneName: scene, sourceName: item.source })).sceneItemId as number;
        added++;
      }
      // one item OBS won't take mustn't stop the rest of the layout
      try {
        await obs.call("SetSceneItemTransform", { sceneName: scene, sceneItemId: id, sceneItemTransform: scaled(item.transform, f) as any });
        if (item.enabled !== undefined) await obs.call("SetSceneItemEnabled", { sceneName: scene, sceneItemId: id, sceneItemEnabled: item.enabled });
        placed++;
      } catch (e: any) {
        skipped.push(`${item.source} in ${scene.replace(/^LOS6 · /, "")} (${e?.message ?? e})`);
      }
    }
  }
  log(`Applied saved layout: ${placed} items placed${added ? `, ${added} of your own sources added back` : ""}${f !== 1 ? ` (scaled ×${f.toFixed(2)} for this canvas)` : ""}`);
  if (missing.size) log(`Not in OBS any more, skipped: ${[...missing].join(", ")}`);
  if (skipped.length) log(`Couldn't place ${skipped.length} saved item${skipped.length === 1 ? "" : "s"} (left as built): ${skipped.slice(0, 4).join("; ")}${skipped.length > 4 ? "…" : ""}`);
  return placed;
}
