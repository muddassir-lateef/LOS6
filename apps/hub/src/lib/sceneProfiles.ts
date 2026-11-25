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
  { title: "Between games", hint: "Breaks and the table", scenes: ["Break", "Standings", "Teams", "BRB"] },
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
  BRB: A(false, false, true),
  Champions: A(true, false, true),
  Prizes: A(true, false, true),
  Ending: A(false, false, true),
};
const FALLBACK = A(true, false, false);

/** What a scene wants live, defaults merged with the admins' changes. */
export const sceneAudio = (cfg: HubConfig, scene: string): Record<AudioRole, boolean> => ({ ...(DEFAULT_SCENE_AUDIO[scene] ?? FALLBACK), ...cfg.sceneAudio?.[scene] });

/** A first guess from the input's name and kind; the admin can correct it. */
export function guessRole(a: AudioInput): AudioRole | "none" {
  const n = a.name.toLowerCase();
  if (a.name === CASTER_MIC_INPUT) return "casters";
  if (a.name === GAME_SOUND_INPUT) return "game";
  if (a.name.startsWith("LOS6")) return "none"; // our comms feeds, replay player and overlays
  if (/music|spotify|playlist|song|bgm|lofi/.test(n)) return "music";
  // Desktop Audio would carry Discord and Windows sounds too: it stays muted (the Ready check says so);
  // the game's sound comes from LOS6 Game Sound (Setup), which only hears CaptureAge / AoE2.
  if (/wasapi_output/.test(a.kind) || /^desktop audio/.test(n)) return "none";
  if (/game|aoe|captureage/.test(n) || /wasapi_process_output/.test(a.kind)) return "game";
  if (/mic|caster|\bdesk\b|host|rode|shure|yeti|headset|voice/.test(n)) return "casters";
  if (/wasapi_input|coreaudio_input/.test(a.kind)) return "casters";
  return "none";
}
export const roleOf = (cfg: HubConfig, a: AudioInput) => cfg.audioRoles?.[a.name] ?? guessRole(a);

/**
 * The casters muted themselves (state.show.castersMuted, synced by every dashboard): scene presets
 * then keep the caster mics muted instead of bringing them back up on the next cut.
 */
let castersHeld = false;
export const holdCasters = (on: boolean) => { castersHeld = on; };

/** Inputs to unmute and to mute for a scene. */
export function audioPlan(cfg: HubConfig, scene: string, audio: AudioInput[]) {
  const want = sceneAudio(cfg, scene);
  const on: string[] = [], off: string[] = [];
  for (const a of audio) {
    const r = roleOf(cfg, a);
    if (r === "none") continue;
    if (r === "casters" && castersHeld) { if (!a.muted) off.push(a.name); continue; }
    if (want[r] && a.muted) on.push(a.name);
    if (!want[r] && !a.muted) off.push(a.name);
  }
  return { on, off };
}
