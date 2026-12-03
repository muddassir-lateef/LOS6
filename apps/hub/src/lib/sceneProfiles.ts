// Scene presets: every LOS6 scene knows which audio is live on it, so whoever runs
// the stream only switches scenes and the mics follow.
//
// Audio is set by role, not by device: each OBS audio input is tagged once as caster
// mics, game sound or music (guessed from its name, changeable in the Live tab). A
// scene then says per role: live or muted. Team comms are part of the Team A/B scenes
// themselves (setup.ts), so they're not a role here.
// Roles and per-scene changes live in the shared hub config (all admins see the same).

import { CASTER_MIC_INPUT, GAME_SOUND_INPUT, type HubConfig } from "./cameras";
import type { AudioInput } from "./obs";

export type AudioRole = "casters" | "game" | "music";
export const ROLES: AudioRole[] = ["casters", "game", "music"];
export const ROLE_LABEL: Record<AudioRole, string> = { casters: "Caster mics", game: "Game sound", music: "Music" };

/** The scene list grouped by the moment in the show, in running order. */
export const SCENE_GROUPS: { title: string; hint: string; scenes: string[] }[] = [
  { title: "Before the match", hint: "Opening, intro and drafts", scenes: ["Starting Soon", "Trailer", "Versus", "Draft", "Line-up", "Map Pool"] },
  { title: "Game", hint: "While a game is on", scenes: ["Game", "Game + PiP", "Player Cams", "Team A", "Team B", "Room Cam", "Replay"] },
  { title: "Desk & cameras", hint: "Casters talking, player cams", scenes: ["Casters", "Casters + Teams", "Both Teams"] },
  { title: "Between games", hint: "Breaks and the table", scenes: ["Break", "Standings", "Teams", "Coins", "Scouting", "Fantasy", "BRB"] },
  { title: "Wrap-up", hint: "End of the day / event", scenes: ["Champions", "Prizes", "Ending"] },
];

const A = (casters: boolean, game: boolean, music: boolean) => ({ casters, game, music });
/** Sensible defaults; an admin can change any scene in the Live tab. */
export const DEFAULT_SCENE_AUDIO: Record<string, Record<AudioRole, boolean>> = {
  "Starting Soon": A(false, false, true),
  Trailer: A(false, false, false), // the trailer brings its own music and voices
  Versus: A(true, false, true),
  Draft: A(true, false, true),
  "Map Pool": A(true, false, true),
  "Line-up": A(true, false, true),
  Game: A(true, true, false),
  "Game + PiP": A(true, true, false),
  "Player Cams": A(true, true, false),
  "Team A": A(true, true, false),
  "Team B": A(true, true, false),
  "Room Cam": A(true, true, false),
  Replay: A(true, false, false),
  Casters: A(true, false, false),
  "Casters + Teams": A(true, false, false),
  "Both Teams": A(true, false, false),
  Break: A(true, false, true),
  Standings: A(true, false, true),
  Teams: A(true, false, true),
  Fantasy: A(true, false, true),
  Coins: A(true, false, true),
  Scouting: A(true, false, true),
  BRB: A(false, false, true),
  Champions: A(true, false, true),
  Prizes: A(true, false, true),
  Ending: A(false, false, true),
};
const FALLBACK = A(true, false, false);

/** How a scene comes on air (Live → Sound). Replays always cut in and out (lib/replayPip.ts cutTo). */
export type SceneTransition = "stinger" | "fade" | "cut";
export const TRANSITION_LABEL: Record<SceneTransition, string> = { stinger: "LOS6 Stinger", fade: "Fade", cut: "Cut" };
export const REPLAY_LABEL = "Replay";
export const sceneTransition = (cfg: HubConfig, scene: string): SceneTransition => (scene === REPLAY_LABEL ? "cut" : cfg.sceneTransitions?.[scene] ?? "stinger");
/** ms a scene's sounds take to come up / go down (0 = at once) */
export const sceneFade = (cfg: HubConfig, scene: string) => Math.max(0, Math.min(5000, cfg.sceneFades?.[scene] ?? 0));
/** an input's level on a scene in dB, or undefined: leave its fader where it is */
export const sceneVolume = (cfg: HubConfig, scene: string, input: string): number | undefined => cfg.sceneVolumes?.[scene]?.[input];
export const FADES = [0, 500, 1000, 2000, 3000];

/** What a scene wants live, defaults merged with the admins' changes. */
export const sceneAudio = (cfg: HubConfig, scene: string): Record<AudioRole, boolean> => ({ ...(DEFAULT_SCENE_AUDIO[scene] ?? FALLBACK), ...cfg.sceneAudio?.[scene] });

/** A first guess from the input's name and kind; the admin can correct it. */
export function guessRole(a: AudioInput): AudioRole | "none" {
  const n = a.name.toLowerCase();
  if (a.name === CASTER_MIC_INPUT) return "casters";
  if (a.name === GAME_SOUND_INPUT) return "game";
  if (a.name.startsWith("LOS6")) return "none"; // our comms feeds, replay player and overlays
  if (/music|spotify|playlist|song|bgm|lofi/.test(n)) return "music";
  // Desktop Audio would carry Discord and system sounds too: it stays muted (the Ready check says so);
  // the game's sound comes from LOS6 Game Sound (Setup), which only hears CaptureAge / AoE2.
  if (/wasapi_output|pulse_output|pipewire_audio_output/.test(a.kind) || /^desktop audio/.test(n)) return "none";
  if (/game|aoe|captureage/.test(n) || /wasapi_process_output|pipewire_audio_application/.test(a.kind)) return "game";
  if (/mic|caster|\bdesk\b|host|rode|shure|yeti|headset|voice/.test(n)) return "casters";
  if (/wasapi_input|coreaudio_input|pulse_input|alsa_input|pipewire_audio_input/.test(a.kind)) return "casters";
  return "none";
}
export const roleOf = (cfg: HubConfig, a: AudioInput) => cfg.audioRoles?.[a.name] ?? guessRole(a);

/**
 * The casters muted themselves (state.show.castersMuted, synced by every dashboard): scene presets
 * then keep the caster mics muted instead of bringing them back up on the next cut.
 */
let castersHeld = false;
export const holdCasters = (on: boolean) => { castersHeld = on; };

/** An input's own setting on a scene (always live / always muted), if it has one: it beats its role. */
export const inputOverride = (cfg: HubConfig, scene: string, input: string): boolean | undefined => cfg.sceneInputs?.[scene]?.[input];

/** Whether an input will be live on a scene: its own setting, else its role's (null: the scene leaves it alone). */
export function inputWanted(cfg: HubConfig, scene: string, a: AudioInput): boolean | null {
  const o = inputOverride(cfg, scene, a.name);
  if (o !== undefined) return o;
  const r = roleOf(cfg, a);
  return r === "none" ? null : sceneAudio(cfg, scene)[r];
}

/** Inputs to unmute and to mute for a scene. */
export function audioPlan(cfg: HubConfig, scene: string, audio: AudioInput[]) {
  const want = sceneAudio(cfg, scene);
  const on: string[] = [], off: string[] = [];
  for (const a of audio) {
    const r = roleOf(cfg, a);
    // an input set for this scene by name: always live or always muted (a held caster mic stays muted)
    const o = inputOverride(cfg, scene, a.name);
    if (o !== undefined) {
      const live = o && !(r === "casters" && castersHeld);
      if (live && a.muted) on.push(a.name);
      if (!live && !a.muted) off.push(a.name);
      continue;
    }
    if (r === "none") continue;
    if (r === "casters" && castersHeld) { if (!a.muted) off.push(a.name); continue; }
    if (want[r] && a.muted) on.push(a.name);
    if (!want[r] && !a.muted) off.push(a.name);
  }
  return { on, off };
}
