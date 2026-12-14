// Sound sources into the OBS scenes, from each scene's list (Live → a scene's settings → Sources on this scene).
// A source only plays on stream if it's inside the scene on air; the list then mutes or unmutes it. So:
//   add     a sound source on a scene's list that the OBS scene doesn't have (directly or inside a nested scene)
//   remove  a sound-only source sitting directly in an OBS scene that isn't on its list
// Only sound-only sources are ever added or removed: the music, the caster mic, the game sound, team comms, and your
// own mics / app or desktop captures. Anything with a picture (cameras, graphics, media) is never touched: if one is
// on a list but missing from its scene, it's reported, to place by hand in OBS. OBS's global devices (Settings → Audio:
// Desktop Audio, Mic/Aux) aren't in any scene: they play everywhere and only the list's muting applies to them.
import type OBSWebSocket from "obs-websocket-js";
import { CASTER_MIC_INPUT, GAME_SOUND_INPUT, MUSIC_INPUT, type HubConfig } from "./cameras";
import type { AudioInput } from "./obs";
import { SCENE_PREFIX } from "./obs";
import { sceneSources } from "./sceneProfiles";

const CAPTURE_KIND = /^(wasapi_input|wasapi_output|wasapi_process_output|coreaudio_|pulse_|alsa_|jack_|sndio_|pipewire_audio)/;
/** A source with sound and no picture: safe to add to or take out of a scene. */
export const soundOnly = (a: { name: string; kind: string }) =>
  a.name === MUSIC_INPUT || a.name === CASTER_MIC_INPUT || a.name === GAME_SOUND_INPUT || a.name.startsWith("LOS6 Comms · ") || (!a.name.startsWith("LOS6") && CAPTURE_KIND.test(a.kind));

export type SyncStep = { scene: string; add: string[]; remove: { name: string; id: number }[]; byHand: string[] };
type Item = { sceneItemId: number; sourceName: string; sourceType?: string };

/** What a sync would change, scene by scene (only scenes with something to do). only: just this scene. */
export async function planSync(obs: OBSWebSocket, cfg: HubConfig, only?: string): Promise<{ steps: SyncStep[]; global: string[] }> {
  const { inputs } = await obs.call("GetInputList");
  const audio: AudioInput[] = (inputs as { inputName: string; inputKind: string }[]).map((i) => ({ name: i.inputName, kind: i.inputKind, muted: false, volumeDb: 0 }));
  const special = Object.values(await obs.call("GetSpecialInputs").catch(() => ({}))).filter((x): x is string => typeof x === "string" && !!x);
  const { scenes } = await obs.call("GetSceneList");
  const ours = (scenes as { sceneName: string }[]).map((s) => s.sceneName).filter((n) => n.startsWith(SCENE_PREFIX) && (!only || n === SCENE_PREFIX + only));
  const itemsOf = new Map<string, Item[]>();
  const items = async (scene: string) => {
    if (!itemsOf.has(scene)) itemsOf.set(scene, ((await obs.call("GetSceneItemList", { sceneName: scene }).catch(() => ({ sceneItems: [] }))).sceneItems ?? []) as unknown as Item[]);
    return itemsOf.get(scene)!;
  };
  /** every source a scene holds, nested scenes included */
  const holds = async (scene: string, seen = new Set<string>()): Promise<Set<string>> => {
    const out = new Set<string>();
    if (seen.has(scene)) return out;
    seen.add(scene);
    for (const it of await items(scene)) {
      out.add(it.sourceName);
      if (it.sourceType === "OBS_SOURCE_TYPE_SCENE") for (const n of await holds(it.sourceName, seen)) out.add(n);
    }
    return out;
  };
  const steps: SyncStep[] = [];
  for (const full of ours) {
    const scene = full.slice(SCENE_PREFIX.length);
    const list = new Set(sceneSources(cfg, scene, audio));
    const has = await holds(full);
    const step: SyncStep = { scene, add: [], remove: [], byHand: [] };
    for (const n of list) {
      if (has.has(n) || special.includes(n)) continue;
      const a = audio.find((x) => x.name === n);
      if (!a) continue; // not in OBS at all
      (soundOnly(a) ? step.add : step.byHand).push(n);
    }
    for (const it of await items(full)) {
      const a = audio.find((x) => x.name === it.sourceName);
      if (a && it.sourceType !== "OBS_SOURCE_TYPE_SCENE" && soundOnly(a) && !list.has(a.name) && !special.includes(a.name)) step.remove.push({ name: a.name, id: it.sceneItemId });
    }
    if (step.add.length || step.remove.length || step.byHand.length) steps.push(step);
  }
  return { steps, global: special.filter((n) => audio.some((a) => a.name === n)) };
}

/** Does the plan. Returns a line per change. */
export async function applySync(obs: OBSWebSocket, steps: SyncStep[], removeToo = true): Promise<string[]> {
  const log: string[] = [];
  for (const s of steps) {
    const sceneName = SCENE_PREFIX + s.scene;
    for (const n of s.add) {
      await obs.call("CreateSceneItem", { sceneName, sourceName: n, sceneItemEnabled: true })
        .then(() => log.push(`${s.scene}: added ${n}`), (e) => log.push(`${s.scene}: couldn't add ${n} (${(e as Error).message})`));
    }
    if (removeToo) for (const r of s.remove) {
      await obs.call("RemoveSceneItem", { sceneName, sceneItemId: r.id })
        .then(() => log.push(`${s.scene}: took out ${r.name}`), (e) => log.push(`${s.scene}: couldn't take out ${r.name} (${(e as Error).message})`));
    }
  }
  return log;
}

/** Plan and apply in one go (after a rebuild, or for one scene when a source is added to its list). */
export async function syncSources(obs: OBSWebSocket, cfg: HubConfig, only?: string, removeToo = true) {
  const { steps } = await planSync(obs, cfg, only);
  const log = await applySync(obs, steps, removeToo);
  return { log, byHand: steps.flatMap((s) => s.byHand.map((n) => `${s.scene}: ${n}`)) };
}
