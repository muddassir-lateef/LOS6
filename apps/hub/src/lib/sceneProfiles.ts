// Scene presets: every LOS6 scene knows which audio is live on it, so whoever runs
// the stream only switches scenes and the mics follow.
//
// Audio is set by role, not by device: each OBS audio input is tagged once as caster
// mics, game sound or music (guessed from its name, changeable in the Live tab). A
// scene then says per role: live or muted. Team comms are part of the Team A/B scenes
// themselves (setup.ts), so they're not a role here.
// Roles and per-scene changes live in the shared hub config (all admins see the same).

import { CASTER_MIC_INPUT, commsSourceName, DISCORD_COMMS_INPUT, effectiveCameras, GAME_SOUND_INPUT, MUSIC_INPUT, type HubConfig } from "./cameras";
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
  "Team A · In game": "The game with Team A's three player webcams stacked bottom left (each named), Team A's wall cam bottom right, the middle camera as in Game, and you hear Team A's voice comms. Go here to let viewers listen in on one team.",
  "Team B · In game": "The game with Team B's three player webcams stacked bottom left (each named), Team B's wall cam bottom right, the middle camera as in Game, and you hear Team B's voice comms. Go here to let viewers listen in on one team.",
  "Full Camera": "One camera full screen (the Feature spot: the crowd Insta360 by default; pick any camera in Cameras, e.g. a cabin's wall cam for a quick interview, or the roaming cam).",
  Replay: "Instant replays and highlight loops play here (the Replays panel cuts in and out by itself, always a plain cut). Not one to pick by hand.",
  "Team A · Room": "Team A's room when they're not playing: someone walks in after a win or a loss for a quick question. Team A's wall cam big (the whole room), the three players' faces beside it, the scoreboard, and you hear the room (their comms webcam).",
  "Team B · Room": "Team B's room when they're not playing: someone walks in after a win or a loss for a quick question. Team B's wall cam big (the whole room), the three players' faces beside it, the scoreboard, and you hear the room (their comms webcam).",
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
export const sceneInfo = (label: string) => SCENE_INFO[currentSceneName(label)]
  ?? (label.startsWith(CAM_SCENE) ? `${label.slice(CAM_SCENE.length)}, full screen: just this one camera (and the pop-ups), for a moment on one person or room. Its sound is set here like any scene's (caster mics live by default).` : "One of your own OBS scenes (not made by the hub).");

/** One scene per camera ("Cam · Cabin A · Wall cam"), made by Setup: that camera full screen. */
export const CAM_SCENE = "Cam · ";
export const camSceneName = (cameraName: string) => CAM_SCENE + cameraName;
export const camScenes = (cfg: HubConfig) => effectiveCameras(cfg).map((c) => camSceneName(c.name));

/** The scene list grouped by the moment in the show, in running order. */
export const SCENE_GROUPS: { title: string; hint: string; scenes: string[] }[] = [
  { title: "Before the match", hint: "Opening, intro and drafts", scenes: ["Starting Soon", "Trailer", "Versus", "Toss Fight", "Draft", "Draft · Bo5", "Line-up", "Map Pool"] },
  { title: "Game", hint: "While a game is on", scenes: ["Game", "Team A · In game", "Team B · In game", "Full Camera", "Replay"] },
  { title: "Desk & cameras", hint: "Casters talking, player cams", scenes: ["Casters", "Casters + Teams", "Wall View", "Team A · Room", "Team B · Room"] },
  { title: "Between games", hint: "Breaks and the table", scenes: ["Break", "Standings", "Teams", "Coins", "Scouting", "Fantasy", "BRB"] },
  { title: "Wrap-up", hint: "End of the day / event", scenes: ["Champions", "Prizes", "Ending"] },
];

/**
 * What's worth adding to a scene: the sources the automatic plan (the roles) would have live there, plus extras
 * (e.g. a team's comms on its own scenes). Music first.
 */
export function recommendedSources(cfg: HubConfig, scene: string, audio: AudioInput[]) {
  const rec = audio.filter((a) => isSwitched(cfg, a.name) && autoWanted(cfg, scene, a)).map((a) => a.name);
  return rec.sort((a, b) => (b === MUSIC_INPUT ? 1 : 0) - (a === MUSIC_INPUT ? 1 : 0));
}
/** Every source on a scene's list: the ones added by hand, else its default list (all live when it goes on air). */
export const sceneSources = (cfg: HubConfig, scene: string, audio: AudioInput[]) =>
  manualSources(cfg, scene) ? audio.filter((a) => onScene(cfg, scene, a.name)).map((a) => a.name).concat(manualSources(cfg, scene)!.filter((n) => !audio.some((a) => a.name === n))) : recommendedSources(cfg, scene, audio);

/** The scene groups plus "Single cameras" (one scene per camera in the list). */
export const sceneGroups = (cfg: HubConfig) => [
  ...SCENE_GROUPS,
  { title: "Single cameras", hint: "One camera full screen", scenes: camScenes(cfg) },
];
export const allScenes = (cfg: HubConfig) => sceneGroups(cfg).flatMap((g) => g.scenes);

/**
 * One scene's sound back to the default: the saved setup marked as the default (Live → Sound), else the hub's own.
 * Roles, single inputs, levels, fade and transition.
 */
export function resetSceneSound(cfg: HubConfig, scene: string): HubConfig {
  const base = cfg.soundPresets?.find((p) => p.name === cfg.soundDefault)?.sound;
  const pick = <T,>(cur: Record<string, T> | undefined, def: Record<string, T> | undefined) => {
    const { [scene]: _x, ...rest } = cur ?? {};
    return def?.[scene] !== undefined ? { ...rest, [scene]: def[scene] } : rest;
  };
  return {
    ...cfg,
    sceneAudio: pick(cfg.sceneAudio, base?.sceneAudio), sceneInputs: pick(cfg.sceneInputs, base?.sceneInputs), sceneVolumes: pick(cfg.sceneVolumes, base?.sceneVolumes),
    sceneFades: pick(cfg.sceneFades, base?.sceneFades), sceneTransitions: pick(cfg.sceneTransitions, base?.sceneTransitions),
    sceneManual: pick(cfg.sceneManual, base?.sceneManual),
  };
}
/** Whether a scene's sound differs from its default. */
export function sceneSoundChanged(cfg: HubConfig, scene: string) {
  const j = (v: unknown) => JSON.stringify(v ?? null);
  const d = resetSceneSound(cfg, scene);
  if (!!cfg.sceneManual?.[scene] !== !!d.sceneManual?.[scene]) return true;
  return (["sceneAudio", "sceneInputs", "sceneVolumes", "sceneFades", "sceneTransitions", "sceneManual"] as const).some((k) => {
    const a = (cfg[k] as Record<string, unknown> | undefined)?.[scene], b = (d[k] as Record<string, unknown> | undefined)?.[scene];
    const empty = (v: unknown) => v === undefined || v === 0 || (typeof v === "object" && v !== null && !Object.keys(v).length);
    return !(empty(a) && empty(b)) && j(a) !== j(b);
  });
}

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
  (cfg.sceneManual?.[scene] && !onScene(cfg, scene, input)) ? undefined
  : cfg.sceneVolumes?.[scene]?.[input]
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

/** Real sound sources (mics, game sound, music, comms, media), not the silent camera and overlay pages. */
const SOUND_KIND = /^(wasapi_|coreaudio_|pulse_|alsa_|jack_|sndio_|pipewire_audio|ffmpeg_source|vlc_source)/;
export const isSoundSource = (a: { name: string; kind: string }) =>
  a.name.startsWith("LOS6 Comms") || a.name === CASTER_MIC_INPUT || a.name === GAME_SOUND_INPUT || a.name === MUSIC_INPUT || (!a.name.startsWith("LOS6") && SOUND_KIND.test(a.kind));

/** Sound a scene brings itself (names as lib/setup.ts makes them): a team's comms, the trailer, the toss fight. */
const SCENE_OWN: Record<string, string[]> = { Trailer: ["LOS6 Trailer"], "Toss Fight": ["LOS6 Overlay · Toss Fight"] };
export const ownSound = (cfg: HubConfig, scene: string, input: string) => {
  const team = commsTeam(scene);
  if (input === DISCORD_COMMS_INPUT) return !!team && commsSourceName(cfg, team as "A" | "B") === DISCORD_COMMS_INPUT;
  const own = /^LOS6 Comms · Team ([AB])$/.exec(input)?.[1];
  return own ? team === own && commsSourceName(cfg, own as "A" | "B") === input : !!SCENE_OWN[currentSceneName(scene)]?.includes(input);
};
/** The replay players: the replay code keeps them muted, scenes leave them alone. */
const isReplayPlayer = (n: string) => n.startsWith("LOS6 Replay Player");
/** Hub sources with no sound of their own (cameras, frames, graphics): listed, but not switched unless added somewhere. */
export const isSilentSource = (n: string) => /^LOS6 (Cam|Frame|Overlay|Game Placeholder)\b/.test(n) && n !== "LOS6 Overlay · Toss Fight";
/** Whether scenes switch this input: every source but the replay players and the silent hub pages (unless one was added to a scene). */
export const isSwitched = (cfg: HubConfig, n: string) =>
  !isReplayPlayer(n) && (!isSilentSource(n) || Object.values(cfg.sceneManual ?? {}).some((l) => l.includes(n)));
/** The sources worth listing on a scene: everything OBS has but the replay players. */
export const listedSources = (audio: AudioInput[]) => audio.filter((a) => !isReplayPlayer(a.name));

/** The team whose comms a scene carries (Team A · In game, Team A · Room…). */
export const commsTeam = (scene: string) => /^Team ([AB]) · /.exec(currentSceneName(scene))?.[1] ?? null;

/** A scene set up by hand: the sources added to it (undefined: its default list, from the roles). */
export const manualSources = (cfg: HubConfig, scene: string) => cfg.sceneManual?.[scene];
/** Whether an input is one of a hand-set scene's sources (set "always live" in the Sound grid counts as added). */
export const onScene = (cfg: HubConfig, scene: string, input: string) =>
  !!cfg.sceneManual?.[scene]?.includes(input) || cfg.sceneInputs?.[scene]?.[input] === true;

/** The default plan: its own setting, the scene's own sound, else its role's ("Leave alone" sources: muted). */
function autoWanted(cfg: HubConfig, scene: string, a: AudioInput): boolean {
  const o = inputOverride(cfg, scene, a.name);
  if (o !== undefined) return o;
  if (ownSound(cfg, scene, a.name)) return true;
  const r = roleOf(cfg, a);
  return r === "none" ? false : sceneAudio(cfg, scene)[r];
}

/** Whether an input will be live on a scene: its own setting, else its role's (null: the scene leaves it alone). */
export function inputWanted(cfg: HubConfig, scene: string, a: AudioInput): boolean | null {
  if (!isSwitched(cfg, a.name)) return null;
  if (manualSources(cfg, scene)) return onScene(cfg, scene, a.name) ? inputOverride(cfg, scene, a.name) ?? true : false;
  return autoWanted(cfg, scene, a);
}

/** Inputs to unmute and to mute for a scene. */
export function audioPlan(cfg: HubConfig, scene: string, audio: AudioInput[]) {
  // a strict allow-list: the scene's sources as set, every other switched source muted (a held caster mic stays muted)
  const on: string[] = [], off: string[] = [];
  for (const a of audio) {
    const w = inputWanted(cfg, scene, a);
    if (w === null) continue;
    const live = w && !(roleOf(cfg, a) === "casters" && castersHeld);
    if (live && a.muted) on.push(a.name);
    if (!live && !a.muted) off.push(a.name);
  }
  return { on, off };
}
