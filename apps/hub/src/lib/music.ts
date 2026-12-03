// Music for the whole event: "LOS6 Music", a browser source (built into OBS: nothing to install) playing the LOS6
// trailer's music on a loop from the hub (public/brand/los6-music.mp3, overlays/Overlays.tsx MusicOverlay), carrying
// on across scenes. Setup puts it in every scene; each scene's sound settings decide where it's
// live (the Music role: Starting Soon, Break, the boards…; off during games). It goes quieter by itself while
// the casters talk: an OBS compressor on the music listening to the caster mic (a sidechain), so it runs inside
// OBS, smoothly, with no dashboard needed.
import type OBSWebSocket from "obs-websocket-js";
import { CASTER_MIC_INPUT, MUSIC_INPUT, type HubConfig } from "./cameras";
import { roleOf } from "./sceneProfiles";

export { MUSIC_INPUT };
export const MUSIC_DUCK_FILTER = "LOS6 Lower under voices";
export type MusicConfig = NonNullable<HubConfig["music"]>;
export const DEFAULT_MUSIC: MusicConfig = { on: true, volumeDb: -14, duck: true, duckAmount: "medium" };
/** The track: the LOS6 trailer's music, served by the hub like the trailer itself. */
export const MUSIC_FILE = "/brand/los6-music.mp3";
export const musicOn = (cfg: HubConfig) => cfg.music?.on !== false;

/** How much quieter the music gets while someone talks: the compressor's ratio and threshold. */
const DUCK: Record<NonNullable<MusicConfig["duckAmount"]>, { ratio: number; threshold: number; label: string }> = {
  light: { ratio: 4, threshold: -32, label: "A little (about 6 dB)" },
  medium: { ratio: 10, threshold: -36, label: "Clearly (about 12 dB)" },
  strong: { ratio: 20, threshold: -42, label: "A lot (about 20 dB)" },
};
export const DUCK_LABEL = Object.fromEntries(Object.entries(DUCK).map(([k, v]) => [k, v.label])) as Record<keyof typeof DUCK, string>;

/** The input the music listens to: the VDO.Ninja caster mic, else the first input tagged Caster mics. */
async function casterInput(obs: OBSWebSocket, cfg: HubConfig) {
  const { inputs } = await obs.call("GetInputList");
  const list = inputs as { inputName: string; inputKind: string }[];
  if (cfg.casterMic?.source === "vdo" && list.some((i) => i.inputName === CASTER_MIC_INPUT)) return CASTER_MIC_INPUT;
  return list.find((i) => i.inputName !== MUSIC_INPUT && roleOf(cfg, { name: i.inputName, kind: i.inputKind, muted: false, volumeDb: 0 }) === "casters")?.inputName ?? null;
}

/** Puts the "lower under voices" compressor on the music (or takes it off). Returns a line for the log. */
export async function applyMusicDuck(obs: OBSWebSocket, cfg: HubConfig): Promise<string> {
  const m = { ...DEFAULT_MUSIC, ...cfg.music };
  const { inputs } = await obs.call("GetInputList");
  if (!(inputs as { inputName: string }[]).some((i) => i.inputName === MUSIC_INPUT)) return "No LOS6 Music in OBS yet: Rebuild.";
  await obs.call("RemoveSourceFilter", { sourceName: MUSIC_INPUT, filterName: MUSIC_DUCK_FILTER }).catch(() => {});
  if (!m.duck) return "Music: stays at its level while the casters talk.";
  const mic = await casterInput(obs, cfg);
  if (!mic) return "Music: nothing to listen to for the casters yet (tag their mic as Caster mics in Live → Sound, then Rebuild).";
  const d = DUCK[m.duckAmount ?? "medium"];
  await obs.call("CreateSourceFilter", {
    sourceName: MUSIC_INPUT, filterName: MUSIC_DUCK_FILTER, filterKind: "compressor_filter",
    filterSettings: { ratio: d.ratio, threshold: d.threshold, attack_time: 10, release_time: 900, output_gain: 0, sidechain_source: mic },
  });
  return `Music: goes quieter while ${mic} picks up voices.`;
}

/** Adds LOS6 Music to a scene (the first call creates it: one source, shared by every scene). */
export async function addMusic(obs: OBSWebSocket, scene: string, cfg: HubConfig, created: boolean) {
  if (created) {
    await obs.call("CreateSceneItem", { sceneName: scene, sourceName: MUSIC_INPUT });
    return;
  }
  const m = { ...DEFAULT_MUSIC, ...cfg.music };
  // kept running when its scene isn't showing (shutdown off), so the music carries on across cuts; its sound goes
  // to the mixer (reroute_audio), where each scene's settings mute it or set its level
  await obs.call("CreateInput", {
    sceneName: scene, inputName: MUSIC_INPUT, inputKind: "browser_source", sceneItemEnabled: true,
    inputSettings: { url: `${cfg.overlayBase}/overlay/music?src=${encodeURIComponent(cfg.overlayBase + MUSIC_FILE)}`, width: 64, height: 64, fps: 30, shutdown: false, restart_when_active: false, reroute_audio: true }, // 30 fps: OBS's browser sends no sound at a very low frame rate (a 64 x 64 page costs nothing)
  });
  await obs.call("SetInputVolume", { inputName: MUSIC_INPUT, inputVolumeDb: m.volumeDb ?? -14 }).catch(() => {});
}
