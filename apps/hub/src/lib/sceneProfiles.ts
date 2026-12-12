// Scene presets: every LOS6 scene knows which audio is live on it, so whoever runs
// the stream only switches scenes and the mics follow.
//
// Audio is set by role, not by device: each OBS audio input is tagged once as caster
// mics, game sound or music (guessed from its name, changeable in the Live tab). A
// scene then says per role: live or muted. Team comms are part of the Team A/B scenes
// themselves (setup.ts), so they're not a role here.
// Roles and per-scene changes live in the shared hub config (all admins see the same).

import { CASTER_MIC_INPUT, GAME_SOUND_INPUT, MUSIC_INPUT, type HubConfig } from "./cameras";
import type { AudioInput } from "./obs";

export type AudioRole = "casters" | "game" | "music";
export const ROLES: AudioRole[] = ["casters", "game", "music"];
export const ROLE_LABEL: Record<AudioRole, string> = { casters: "Caster mics", game: "Game sound", music: "Music" };

/** Scenes renamed since: an old name still works (a saved setting, an automation, a Copilot request, OBS before a Rebuild). */
export const SCENE_RENAMES: Record<string, string> = { "Game + PiP": "Game", "Game + Camera": "Game", "Player Cams": "Game", "Room Cam": "Full Camera", "Both Teams": "Wall View", "Team A": "Team A · In game", "Team B": "Team B · In game" }; // removed scenes go to the Game scene
export const currentSceneName = (label: string) => SCENE_RENAMES[label] ?? label;

/** What each LOS6 scene shows and when to use it (the ? next to a scene's name, and its settings panel). */
export const SCENE_INFO: Record<string, string> = {
  "Starting Soon": "The holding screen before the show starts: the countdown, with music. Go here while people settle in.",
  Trailer: "Plays the LOS6 trailer full screen, with its own sound and nothing on top. Use it once at the start of the day.",
  Versus: "The two teams of the set on air, face to face, with an intro animation each time it comes on. Open a set with it.",
  Draft: "Both drafts (maps, then civs), with the casters' camera on top and both cabins along the bottom (the two wall cams side by side). For best-of-3 sets and the show match. The captains draft beforehand, each in their own cabin.",
  "Draft · Bo5": "The draft for a best-of-5 set (the Grand Final): the same, but each team's own wall cam sits in its bottom corner, under its bans, so the five-game list has room. Show flow picks it by itself for a best of 5.",
  "Toss Fight": "Before a set's draft: the toss fight (one player per team plays Wehle Warriors) full screen, live from the spectator view with the game's own sound, then who won and whether they chose host or guest. It follows the latest toss fight the crew start on the draft page by itself.",
  "Line-up": "Before each game: both teams' civs, who plays which, flank or pocket, and their record on it. Saved from Record game.",
  "Map Pool": "Every map in the pool, for the casters to talk through.",
  Game: "The main game scene: CaptureAge full screen, Team A side-on from its wall cam bottom left (the whole team), Team B's bottom right, and a camera in the middle rotating between the crowd and the casters. Swap any of them in Cameras.",
  "Team A · In game": "The game with Team A's three player webcams stacked bottom left (each named), Team A's back cam bottom right, the middle camera as in Game, and you hear Team A's voice comms. Go here to let viewers listen in on one team.",
  "Team B · In game": "The game with Team B's three player webcams stacked bottom left (each named), Team B's back cam bottom right, the middle camera as in Game, and you hear Team B's voice comms. Go here to let viewers listen in on one team.",
  "Full Camera": "One camera full screen (the Feature spot: the crowd Insta360 by default; pick any camera in Cameras, e.g. a cabin's back cam for a quick interview, or the roaming cam).",
  Replay: "Instant replays and highlight loops play here (the Replays panel cuts in and out by itself, always a plain cut). Not one to pick by hand.",
  "Team A · Room": "Team A's room when they're not playing: someone walks in after a win or a loss for a quick question. Team A's back cam big (the whole room), their side view and a player's face beside it, the scoreboard, and you hear the room (their comms webcam).",
  "Team B · Room": "Team B's room when they're not playing: someone walks in after a win or a loss for a quick question. Team B's back cam big (the whole room), their side view and a player's face beside it, the scoreboard, and you hear the room (their comms webcam).",
  Casters: "The casters' desk camera full screen, with their names. For the casters' intro, analysis and sign-off.",
  "Casters + Teams": "The casters big on the left, a camera from each team on the right, with the scoreboard. Between games, while the casters talk.",
  "Wall View": "Both cabins big: the two wall cams side by side in one wide gold frame, each team's crest and name above its side, the LOS6 mark on the join and the series score below. Great before a game and between fights.",
  Break: "Between sets: up next with the countdown, the team playing next warming up in Room 3, the standings and the donor ticker.",
  Standings: "The table and its other views (scenarios, what changed, road to the final); can rotate between them.",
  Teams: "Head to head of the set on air, a team's profile, the player leaders; can rotate.",
  Coins: "The Indy Coin race: who has the most, the biggest calls; can rotate.",
  Scouting: "The crowd scouting report: the crowd's top players and team ratings; can rotate.",
  Fantasy: "The fantasy league (My Team): the leaderboard and the most picked players; can rotate.",
  Champions: "The winning team with the trophy, at the end of the Grand Final.",
  Prizes: "The prize ceremony (awards, the draft board, the wheel), run from the Prizes page.",
  BRB: "Be right back: a short holding screen with music, for an unplanned pause.",
  Ending: "The end screen with music, after the sign-off.",
};
export const sceneInfo = (label: string) => SCENE_INFO[currentSceneName(label)] ?? "One of your own OBS scenes (not made by the hub).";

/** The scene list grouped by the moment in the show, in running order. */
export const SCENE_GROUPS: { title: string; hint: string; scenes: string[] }[] = [
  { title: "Before the match", hint: "Opening, intro and drafts", scenes: ["Starting Soon", "Trailer", "Versus", "Toss Fight", "Draft", "Draft · Bo5", "Line-up", "Map Pool"] },
  { title: "Game", hint: "While a game is on", scenes: ["Game", "Team A · In game", "Team B · In game", "Full Camera", "Replay"] },
  { title: "Desk & cameras", hint: "Casters talking, player cams", scenes: ["Casters", "Casters + Teams", "Wall View", "Team A · Room", "Team B · Room"] },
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
  "Draft · Bo5": A(true, false, true),
  "Toss Fight": A(true, false, false), // the fight brings its own music and sound; the casters talk over it
  "Map Pool": A(true, false, true),
  "Line-up": A(true, false, true),
  // the game scenes keep the music on, very low (MUSIC_GAME_DB): a quiet bed under the game
  Game: A(true, true, true),
  "Team A · In game": A(true, true, true),
  "Team B · In game": A(true, true, true),
  "Team A · Room": A(true, false, false),
  "Team B · Room": A(true, false, false),
  "Full Camera": A(true, true, false),
  Replay: A(true, false, true),
  Casters: A(true, false, false),
  "Casters + Teams": A(true, false, false),
  "Wall View": A(true, false, false),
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
/** Scenes that show the game: the event's music plays very low there, just a bed under it. */
export const GAME_SHOWN = ["Game", "Team A · In game", "Team B · In game", "Replay"];
export const MUSIC_DB = -14, MUSIC_GAME_DB = -34;
/**
 * An input's level on a scene in dB, or undefined: leave its fader where it is. The event's music has one by
 * default once it's set up: low in the game scenes (Setup → Music: level during games), its normal level elsewhere.
 */
export const sceneVolume = (cfg: HubConfig, scene: string, input: string): number | undefined =>
  cfg.sceneVolumes?.[scene]?.[input]
  ?? (input === MUSIC_INPUT && cfg.music?.on !== false ? (GAME_SHOWN.includes(scene) ? cfg.music?.gameVolumeDb ?? MUSIC_GAME_DB : cfg.music?.volumeDb ?? MUSIC_DB) : undefined);
export const FADES = [0, 500, 1000, 2000, 3000];

/** What a scene wants live, defaults merged with the admins' changes. */
export const sceneAudio = (cfg: HubConfig, scene: string): Record<AudioRole, boolean> => ({ ...(DEFAULT_SCENE_AUDIO[scene] ?? FALLBACK), ...cfg.sceneAudio?.[scene] });

/** A first guess from the input's name and kind; the admin can correct it. */
export function guessRole(a: AudioInput): AudioRole | "none" {
  const n = a.name.toLowerCase();
  if (a.name === CASTER_MIC_INPUT) return "casters";
  if (a.name === GAME_SOUND_INPUT) return "game";
  if (a.name === MUSIC_INPUT) return "music";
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
