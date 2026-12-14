// Saved sound setups (Live → Sound): a named copy of every sound setting (each scene's roles, single inputs, levels,
// fades and transitions, which input is which, the music's level and lowering) plus the OBS fader levels at the time.
// Load one back at any time; mark one as the default, and every "Back to the default" goes back to it instead of the
// hub's own. Kept in the shared hub config (hub_config), which a tournament reset never touches.
import { SOUND_KEYS, type HubConfig, type SoundPreset, type SoundSettings } from "./cameras";
import type { AudioInput } from "./obs";

/** The current sound settings, every key present (an empty one too, so loading it clears what's there). */
export function currentSound(cfg: HubConfig): SoundSettings {
  return {
    audioRoles: { ...cfg.audioRoles }, sceneAudio: { ...cfg.sceneAudio }, sceneInputs: { ...cfg.sceneInputs }, sceneVolumes: { ...cfg.sceneVolumes },
    sceneFades: { ...cfg.sceneFades }, sceneTransitions: { ...cfg.sceneTransitions }, sceneManual: { ...cfg.sceneManual }, autoAudio: cfg.autoAudio !== false, music: { ...cfg.music },
  };
}

/** Saves the current setup under a name (replacing one of the same name). faders: OBS levels now, if connected. */
export function savePreset(cfg: HubConfig, name: string, audio: AudioInput[] | null, makeDefault: boolean): HubConfig {
  const faders = audio ? Object.fromEntries(audio.filter((a) => a.volumeDb > -100).map((a) => [a.name, Math.round(a.volumeDb * 10) / 10])) : undefined;
  const p: SoundPreset = { name, savedAt: new Date().toISOString(), sound: currentSound(cfg), ...(faders ? { faders } : {}) };
  const list = (cfg.soundPresets ?? []).filter((x) => x.name !== name);
  return { ...cfg, soundPresets: [...list, p], ...(makeDefault ? { soundDefault: name } : {}) };
}

/** The config with a saved setup loaded (the saved setups themselves and the default stay as they are). */
export function loadPreset(cfg: HubConfig, p: SoundPreset): HubConfig {
  const s = p.sound;
  const next: HubConfig = { ...cfg };
  for (const k of SOUND_KEYS) (next as Record<string, unknown>)[k] = k === "autoAudio" ? s.autoAudio !== false : { ...(s[k] as object | undefined) };
  return next;
}

export const deletePreset = (cfg: HubConfig, name: string): HubConfig => ({
  ...cfg, soundPresets: (cfg.soundPresets ?? []).filter((x) => x.name !== name), soundDefault: cfg.soundDefault === name ? "" : cfg.soundDefault,
});

/** Whether the current settings match a saved setup (faders aside). */
export const matchesPreset = (cfg: HubConfig, p: SoundPreset) => JSON.stringify(sorted(currentSound(cfg))) === JSON.stringify(sorted(currentSound(loadPreset(cfg, p))));
const sorted = (v: unknown): unknown => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, sorted(x)])) : v);
