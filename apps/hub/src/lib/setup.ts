// Builds the whole LOS6 scene collection in OBS from the hub config.
//
// Layout model:
//   * Every camera is ONE browser source, created once and referenced from
//     every slot scene, so it stays connected and switching is instant.
//   * A "slot" is a nested scene (LOS6 [slot] Center, ...) holding all cameras,
//     with exactly one visible. The dashboard picks the camera by toggling
//     visibility. A slot is placed in any number of layout scenes.
//   * Layout scenes (LOS6 · Game, ...) position slots and overlays.
//
// Re-running removes everything prefixed "LOS6" and rebuilds it. Other
// scenes and sources in the collection are left alone.

import type OBSWebSocket from "obs-websocket-js";
import { camInputName, effectiveCameras, CASTER_MIC_INPUT, casterMicViewUrl, commsInputName, commsViewUrl, DISCORD_COMMS_INPUT, GAME_SOUND_INPUT, viewUrl, type HubConfig } from "./cameras";
import { addMusic, applyMusicDuck, musicOn } from "./music";
import { camSceneName } from "./sceneProfiles";
import { CENTER_FADE_FILTER, CENTER_FADE_SCENE, FRAME_PREFIX, SCENE_PREFIX, SLOT_PREFIX } from "./obs";

type Box = { x: number; y: number; w: number; h: number }; // fractions of the canvas
const FULL: Box = { x: 0, y: 0, w: 1, h: 1 };

/**
 * defaultCam: the camera a slot starts on, the first of these ids the camera list has (the LOS6
 * kit's ids, then the old 6-camera kit's), else the first camera. null: the game capture.
 */
type SlotDef = { name: string; defaultCam: string[] | null };
export const SLOTS: SlotDef[] = [
  { name: "Game", defaultCam: null }, // game window capture (+ placeholder)
  { name: "Desk", defaultCam: ["casters"] },
  { name: "Team A Cam", defaultCam: ["wallA", "aMain", "a2"] },
  { name: "Team B Cam", defaultCam: ["wallB", "bMain", "b2"] },
  // the two wall cams side by side (the "Both cabins · Wall cams joined" camera, 3840 x 1080), for Wall View.
  // Holds only joined cameras (a wide picture in a 16:9 spot would be squashed or cut).
  { name: "Wall", defaultCam: ["wall"] },
  { name: "Feature", defaultCam: ["crowd"] },
  // the game scenes' three cameras along the bottom (Game, Team A, Team B): a team each side, and the big
  // one in the middle rotating between the crowd and the casters (lib/centerCam.ts)
  // the game scenes' three cameras along the bottom (Game, Team A, Team B): each team side-on from its own wall
  // cam (the whole team, not one player), and the big one in the middle rotating between the crowd and the
  // casters (lib/centerCam.ts)
  { name: "Left", defaultCam: ["wallA", "aMain", "a2"] },
  { name: "Center", defaultCam: ["crowd", "casters"] },
  { name: "Right", defaultCam: ["wallB", "bMain", "b2"] },
  // Room 3: the team playing next warms up there (Break)
  { name: "Warm-up", defaultCam: ["room3", "crowd"] },
  // each team's scene: its three players' webcams stacked bottom left (one per seat, named after whoever sits
  // there) and its wall cam bottom right (the cabin's one room camera)
  ...(["A1", "A2", "A3", "B1", "B2", "B3"] as const).map((seat) => ({ name: `Seat ${seat}`, defaultCam: [seat.toLowerCase()] })),
  { name: "Back A", defaultCam: ["wallA", "backA", "aMain"] },
  { name: "Back B", defaultCam: ["wallB", "backB", "bMain"] },
  // a team's room scene (an interview after a game): its wall cam big, with the team's name on the frame
  { name: "Room A", defaultCam: ["wallA", "backA", "aMain"] },
  { name: "Room B", defaultCam: ["wallB", "backB", "bMain"] },
];
/** Which camera a slot starts on (index into the camera list). */
export function defaultCamIndex(slot: SlotDef, cameras: { id: string; kind?: string }[]) {
  const fits = (c: { kind?: string }) => (c.kind === "join") === (slot.name === "Wall");
  for (const id of slot.defaultCam ?? []) {
    const i = cameras.findIndex((c) => c.id === id && fits(c));
    if (i >= 0) return i;
  }
  return Math.max(0, cameras.findIndex(fits));
}

type Overlay = "backdrop" | "replay" | "scoreboard" | "lowerthird" | "casters" | "commsA" | "commsB" | "starting" | "brb" | "ending"
  | "backdrop3d" | "versus" | "draft" | "tossfight" | "break" | "standings" | "teams" | "fantasy" | "coins" | "scouting" | "mappool" | "poll" | "champions" | "clock" | "lineup" | "prizes" | "wallview";
const OVERLAY_PATH: Record<Overlay, string> = {
  backdrop: "/overlay/backdrop",
  replay: "/overlay/replay",
  scoreboard: "/overlay/scoreboard",
  commsA: "/overlay/comms?team=A",
  commsB: "/overlay/comms?team=B",
  lowerthird: "/overlay/lowerthird",
  casters: "/overlay/casters",
  starting: "/overlay/screen?mode=starting",
  brb: "/overlay/screen?mode=brb",
  ending: "/overlay/screen?mode=ending",
  backdrop3d: "/overlay/backdrop3d",
  versus: "/overlay/versus",
  draft: "/overlay/draft",
  tossfight: "/overlay/tossfight",
  break: "/overlay/break",
  standings: "/overlay/standings",
  teams: "/overlay/teams",
  fantasy: "/overlay/fantasy",
  coins: "/overlay/coins",
  scouting: "/overlay/scouting",
  mappool: "/overlay/mappool",
  poll: "/overlay/poll",
  champions: "/overlay/champions",
  clock: "/overlay/clock",
  lineup: "/overlay/lineup",
  prizes: "/overlay/prizes",
  wallview: "/overlay/wallview",
};
const OVERLAY_NAME: Record<Overlay, string> = {
  backdrop: "LOS6 Overlay · Backdrop",
  replay: "LOS6 Overlay · Replay",
  scoreboard: "LOS6 Overlay · Scoreboard",
  commsA: "LOS6 Overlay · Comms Badge A",
  commsB: "LOS6 Overlay · Comms Badge B",
  lowerthird: "LOS6 Overlay · Lower Third",
  casters: "LOS6 Overlay · Casters",
  starting: "LOS6 Overlay · Starting Soon",
  brb: "LOS6 Overlay · BRB",
  ending: "LOS6 Overlay · Ending",
  backdrop3d: "LOS6 Overlay · 3D Backdrop",
  versus: "LOS6 Overlay · Versus",
  draft: "LOS6 Overlay · Draft",
  tossfight: "LOS6 Overlay · Toss Fight",
  break: "LOS6 Overlay · Break",
  standings: "LOS6 Overlay · Standings",
  teams: "LOS6 Overlay · Teams",
  fantasy: "LOS6 Overlay · Fantasy",
  coins: "LOS6 Overlay · Coins",
  scouting: "LOS6 Overlay · Scouting",
  mappool: "LOS6 Overlay · Map Pool",
  poll: "LOS6 Overlay · Poll",
  champions: "LOS6 Overlay · Champions",
  clock: "LOS6 Overlay · Clock",
  lineup: "LOS6 Overlay · Line-up",
  prizes: "LOS6 Overlay · Prizes",
  wallview: "LOS6 Overlay · Wall View",
};

// comms: that team's voice feed. It only exists in the scenes that list it, so OBS
// plays it only while one of those scenes is live.
// A slot placed with a box (i.e. not full screen) is shown through its framed
// wrapper scene, so the camera and its frame resize together in OBS.
// pip: the live slot again, full size and hidden; the dashboard shrinks it into a corner during a replay.
// mic: the VDO.Ninja caster mic (audio only).
type Layer = { slot: string; box?: Box } | { overlay: Overlay } | { comms: "A" | "B" } | { media: "replay" } | { pip: string } | { mic: true } | { trailer: true };

/** The LOS6 trailer: a media source playing the video from the hub (public/brand/los6-trailer.mp4), from the top
 *  every time its scene goes live, holding the last frame at the end. Its sound is in the OBS mixer like any media. */
export const TRAILER_PLAYER = "LOS6 Trailer";
export const TRAILER_FILE = "/brand/los6-trailer.mp4";

/** Media source the dashboard loads highlight clips into; lives only in the Replay scene. */
export const REPLAY_PLAYER = "LOS6 Replay Player";
/** The second player: clips take turns between the two so back-to-back clips don't flash black (lib/replayPlayers.ts). Kept off screen when idle. */
export const REPLAY_PLAYER_B = "LOS6 Replay Player B";
export const REPLAY_SCENE = "Replay";
/** The live game inside the Replay scene, with its overlays (the whole Game scene),
 *  shrunk into a corner while a clip plays (lib/replayPip.ts). */
export const REPLAY_PIP_SOURCE = SCENE_PREFIX + "Game";
/** What the corner used to be (the bare game capture): replaced on the next replay. */
export const OLD_REPLAY_PIP_SOURCE = SLOT_PREFIX + "Game";

/**
 * Pop-ups that can be shown on any scene: on top of every scene, in this order (one shared
 * source each, so they keep their state when the scene changes). The Pakistan-time clock too.
 */
const TOP_LAYERS: Overlay[] = ["poll", "lowerthird", "clock"];

/** Frame style per camera slot (query string for /overlay/frame). */
const FRAME_STYLE: Record<string, string> = {
  "Team A Cam": "team=A",
  "Team B Cam": "team=B",
  Desk: "label=Casters",
  Feature: "",
  "Warm-up": "label=Room 3",
  Wall: "wide=1",
  "Back A": "thin=1",
  "Back B": "thin=1",
  "Room A": "team=A",
  "Room B": "team=B",
  Left: "side=A",
  Center: "thin=1", // the thin gold line only: the ornate frame is too much on a camera this size
  Right: "side=B",
  ...Object.fromEntries((["A1", "A2", "A3", "B1", "B2", "B3"] as const).map((s) => [`Seat ${s}`, `seat=${s}`])),
};
const frameInputName = (slot: string) => `LOS6 Frame · ${slot}`;

// The game scenes' cameras, as laid out by hand on CaptureAge's 1920x1080 layout and saved (Save layout,
// 3 Dec 2026), in canvas pixels: a small one bottom left, the middle one between the minimap and the team
// panel, a small one bottom right above the panel. Every scene with the game uses the same middle camera.
// CaptureAge has to fill the frame at 16:9 for these to line up; otherwise move them in OBS and Save layout.
const px = (x: number, y: number, w: number, h: number): Box => ({ x: x / 1920, y: y / 1080, w: w / 1920, h: h / 1080 });
const CAM_LEFT = px(0, 815, 263, 148);
const CAM_CENTER = px(728, 822, 459, 258);
const CAM_RIGHT = px(1657, 765, 263, 148);
/** a camera the size of the bottom-left one, `up` places above it (stacked edge to edge) */
const leftStack = (up: number) => px(0, 815 - up * 148, 263, 148);

// A team's scene: the game, the middle camera as always, that team's three players' webcams stacked bottom left
// (each named; the bottom one where the Game scene's left camera is), its wall cam bottom right, and its comms
// (with a badge saying whose comms you hear).
const teamScene = (team: "A" | "B"): { name: string; layers: Layer[] } => ({
  name: `Team ${team} · In game`,
  layers: [
    { slot: "Game" },
    { slot: `Seat ${team}1`, box: leftStack(2) },
    { slot: `Seat ${team}2`, box: leftStack(1) },
    { slot: `Seat ${team}3`, box: leftStack(0) },
    { slot: "Center", box: CAM_CENTER },
    { slot: `Back ${team}`, box: CAM_RIGHT },
    { overlay: team === "A" ? "commsA" : "commsB" },
    { comms: team },
  ],
});

// A team's room, not in game: someone walks in after a win or a loss for a quick question. The room's wall cam big
// (the whole room, the team's name on its frame), the three players' faces stacked beside it, the scoreboard, and
// the room's voices (the team's comms webcam hears the room).
const roomScene = (team: "A" | "B"): { name: string; layers: Layer[] } => ({
  name: `Team ${team} · Room`,
  layers: [
    { overlay: "backdrop" },
    { slot: `Room ${team}`, box: { x: 0.03, y: 0.12, w: 0.62, h: 0.62 } },
    { slot: `Seat ${team}1`, box: { x: 0.67, y: 0.12, w: 0.2, h: 0.2 } },
    { slot: `Seat ${team}2`, box: { x: 0.67, y: 0.33, w: 0.2, h: 0.2 } },
    { slot: `Seat ${team}3`, box: { x: 0.67, y: 0.54, w: 0.2, h: 0.2 } },
    { overlay: "scoreboard" },
    { comms: team },
  ],
});

// Bottom layer first.
const LAYOUTS: { name: string; layers: Layer[] }[] = [
  { name: "Starting Soon", layers: [{ overlay: "starting" }] },
  { name: "Trailer", layers: [{ trailer: true }] }, // full screen, nothing on top (no pop-ups or clock)
  { name: "Casters", layers: [{ slot: "Desk" }, { overlay: "casters" }] },
  {
    name: "Casters + Teams",
    layers: [
      { overlay: "backdrop" },
      { slot: "Desk", box: { x: 0.03, y: 0.2, w: 0.55, h: 0.55 } },
      { slot: "Team A Cam", box: { x: 0.61, y: 0.12, w: 0.36, h: 0.36 } },
      { slot: "Team B Cam", box: { x: 0.61, y: 0.52, w: 0.36, h: 0.36 } },
      { overlay: "scoreboard" },
    ],
  },
  // Game scenes carry no scoreboard of ours: CaptureAge (the spectator tool) draws its own.
  // the game with Team A's camera bottom left, Team B's bottom right, and the crowd / casters rotating in the big one
  { name: "Game", layers: [{ slot: "Game" }, { slot: "Left", box: CAM_LEFT }, { slot: "Center", box: CAM_CENTER }, { slot: "Right", box: CAM_RIGHT }] },
  teamScene("A"),
  teamScene("B"),
  { name: "Full Camera", layers: [{ slot: "Feature" }] },
  roomScene("A"),
  roomScene("B"),
  // both cabins as one picture, as if a camera saw through the glass: the joined wall cams in one frame, the
  // team names on their sides (big enough here to name them)
  // the wide picture across the middle (a band 1843 x 518 px, y 281–799), the team names and crests above it, the
  // LOS6 mark on the join, the series score below (overlays/Overlays.tsx WallViewOverlay)
  { name: "Wall View", layers: [{ overlay: "backdrop" }, { slot: "Wall", box: { x: 0.02, y: 0.02, w: 0.96, h: 0.96 } }, { overlay: "wallview" }] },

  { name: REPLAY_SCENE, layers: [{ media: "replay" }, { pip: "Game" }, { overlay: "replay" }] },
  // Before a set: the versus intro (plays each time it's cut to), then the civ draft with the casters on top.
  { name: "Versus", layers: [{ overlay: "versus" }] },
  // before each game: both teams' civs, who plays each, flank/pocket and their record on it
  { name: "Line-up", layers: [{ overlay: "backdrop3d" }, { overlay: "lineup" }] },
  // The draft happens beforehand, each captain in their own cabin (so neither hears the other team): the scene
  // shows both cabins, the wall cams side by side, along the bottom under the games list, as wide as the centre
  // column allows without touching the team columns or their bans (the band is 676 x 190 px, x 622–1298,
  // y 886–1076, in the middle of its 16:9 spot)
  { name: "Draft", layers: [{ overlay: "backdrop3d" }, { slot: "Desk", box: { x: 0.3646, y: 0.139, w: 0.2708, h: 0.2708 } }, { overlay: "draft" },
    { slot: "Wall", box: px(622, 791, 676, 380) }] },
  // A best-of-5 draft lists five games, which runs the centre column down over that band: here each team's own
  // wall cam sits in its bottom corner instead, under its column's bans (231 x 130 px; the 3v3 bans end at y 942)
  { name: "Draft · Bo5", layers: [{ overlay: "backdrop3d" }, { slot: "Desk", box: { x: 0.3646, y: 0.139, w: 0.2708, h: 0.2708 } }, { overlay: "draft" },
    { slot: "Left", box: px(70, 946, 231, 130) }, { slot: "Right", box: px(1619, 946, 231, 130) }] },
  // Before the draft: the toss fight (Wehle Warriors), full screen with its own sound, then the winner's choice
  { name: "Toss Fight", layers: [{ overlay: "tossfight" }] },
  // Between sets: up next, countdown, Room 3 (the next team warming up), standings, donor ticker.
  { name: "Break", layers: [{ overlay: "backdrop3d" }, { slot: "Warm-up", box: { x: 0.552, y: 0.148, w: 0.406, h: 0.406 } }, { overlay: "break" }] },
  { name: "Standings", layers: [{ overlay: "backdrop3d" }, { overlay: "standings" }] },
  // the teams and players: head to head, a team profile, player leaders
  { name: "Teams", layers: [{ overlay: "backdrop3d" }, { overlay: "teams" }] },
  { name: "Coins", layers: [{ overlay: "backdrop3d" }, { overlay: "coins" }] },
  { name: "Scouting", layers: [{ overlay: "backdrop3d" }, { overlay: "scouting" }] },
  { name: "Fantasy", layers: [{ overlay: "backdrop3d" }, { overlay: "fantasy" }] },
  { name: "Map Pool", layers: [{ overlay: "backdrop3d" }, { overlay: "mappool" }] },
  { name: "Champions", layers: [{ overlay: "champions" }] },
  // the prize ceremony: awards, the draft board, the wheel (Dashboard → Prizes)
  { name: "Prizes", layers: [{ overlay: "prizes" }] }, // draws its own background
  { name: "BRB", layers: [{ overlay: "brb" }] },
  { name: "Ending", layers: [{ overlay: "ending" }] },
];

const GAME_CAPTURE = "LOS6 Game Capture";
/** CaptureAge first (the observer spectates in it), the AoE2 window as the fallback (Steam/Proton names it steam_app_813780) */
const GAME_RE = [/CaptureAge|CA:DE/i, /AoE2DE|Age of Empires II|steam_app_813780/i];
/** an input's settings before the rebuild, with its kind (only reused by the same kind: a Windows choice means nothing on Linux) */
export type PrevInput = { kind: string; settings: Record<string, unknown> } | null;

/** Pick CaptureAge (else AoE2) from one of an input's list properties; null when neither is running. */
async function pickGame(obs: OBSWebSocket, inputName: string, props: string[]) {
  for (const propertyName of props) {
    try {
      const { propertyItems } = await obs.call("GetInputPropertiesListPropertyItems", { inputName, propertyName });
      const items = propertyItems as { itemName: string; itemValue: string }[];
      for (const re of GAME_RE) {
        const it = items.find((x) => re.test(`${x.itemName} ${x.itemValue}`));
        if (it) return { prop: propertyName, ...it };
      }
    } catch { /* not this input's property */ }
  }
  return null;
}

const kindsOf = async (obs: OBSWebSocket) => new Set((await obs.call("GetInputKindList")).inputKinds as string[]);
const isLinux = (k: Set<string>) => [...k].some((x) => /^(pulse_|alsa_|jack_|xcomposite_|xshm_|pipewire)/i.test(x));

/**
 * The game's own sound, hearing only CaptureAge (or the AoE2 window), so Desktop Audio can stay muted (no
 * Discord or system sounds on stream). It sits in the Game slot, so it plays wherever the game is on screen;
 * the scene presets mute it where the game's sound isn't wanted (e.g. the Replay scene).
 *   Windows: Application Audio Capture (built into OBS 28+).
 *   Linux:   the obs-pipewire-audio-capture plugin's Application Audio Capture (OBS has none built in).
 */
const SOUND_KINDS = [
  { kind: "wasapi_process_output_capture", props: ["window"], base: { priority: 2 /* match by executable */ } },
  { kind: "pipewire_audio_application_capture", props: ["TargetName"], base: {} },
];
async function addGameSound(obs: OBSWebSocket, scene: string, previous: PrevInput, log: (s: string) => void) {
  const kinds = await kindsOf(obs);
  const k = SOUND_KINDS.find((x) => kinds.has(x.kind));
  if (!k) {
    log(isLinux(kinds)
      ? "Game sound on Linux needs the obs-pipewire-audio-capture plugin (OBS has no app audio capture built in): install it, restart OBS and Rebuild. Until then, add the game’s sound by hand; keep Desktop Audio muted."
      : "Application Audio Capture isn’t available (needs OBS 28+): add the game’s sound another way.");
    return;
  }
  const settings: Record<string, unknown> = previous?.kind === k.kind ? previous.settings : { ...k.base };
  await obs.call("CreateInput", { sceneName: scene, inputName: GAME_SOUND_INPUT, inputKind: k.kind, inputSettings: settings as any, sceneItemEnabled: true });
  if (previous?.kind === k.kind && k.props.some((p) => settings[p])) return log("Game sound keeps its previous program");
  const pick = await pickGame(obs, GAME_SOUND_INPUT, k.props);
  if (pick) {
    await obs.call("SetInputSettings", { inputName: GAME_SOUND_INPUT, inputSettings: { ...k.base, [pick.prop]: pick.itemValue } as any });
    return log(`Game sound → ${pick.itemName}`);
  }
  log(`Game sound created. Open CaptureAge, then pick it in OBS → “${GAME_SOUND_INPUT}” → Properties (or rebuild).`);
}

/** Application Audio Capture of the Discord app (matched by its program, whatever the window title says). */
const DISCORD_CAPTURE = { kind: "wasapi_process_output_capture", settings: { window: "Discord:Chrome_WidgetWin_1:Discord.exe", priority: 2 } };

/**
 * Puts "LOS6 Comms · Discord" (the stream PC's Discord sound) into the existing Team scenes whose comms come from
 * Discord, without rebuilding: nothing else in OBS is touched. Safe to run again (skips what's already there).
 */
export async function addDiscordComms(obs: OBSWebSocket, cfg: HubConfig): Promise<string[]> {
  const out: string[] = [];
  const teams = (cfg.comms ?? []).filter((c) => c.source === "discord").map((c) => c.team);
  if (!teams.length) return ["Set a team's comms to “Discord on the stream PC” first."];
  const kinds = await kindsOf(obs);
  if (!kinds.has(DISCORD_CAPTURE.kind)) return ["✖ This OBS has no Application Audio Capture (needs OBS 28+ on Windows)."];
  const { scenes } = await obs.call("GetSceneList");
  const have = new Set((scenes as { sceneName: string }[]).map((x) => x.sceneName));
  const { inputs } = await obs.call("GetInputList");
  let exists = (inputs as { inputName: string }[]).some((i) => i.inputName === DISCORD_COMMS_INPUT);
  for (const [name, team] of Object.entries(COMMS_SCENES)) {
    if (!teams.includes(team)) continue;
    const sceneName = SCENE_PREFIX + name;
    if (!have.has(sceneName)) { out.push(`• ${name}: no such scene in OBS, skipped`); continue; }
    const items = ((await obs.call("GetSceneItemList", { sceneName })).sceneItems ?? []) as unknown as { sourceName: string }[];
    if (items.some((i) => i.sourceName === DISCORD_COMMS_INPUT)) { out.push(`• ${name}: already has it`); continue; }
    if (!exists) {
      await obs.call("CreateInput", { sceneName, inputName: DISCORD_COMMS_INPUT, inputKind: DISCORD_CAPTURE.kind, inputSettings: DISCORD_CAPTURE.settings, sceneItemEnabled: true });
      exists = true;
    } else await obs.call("CreateSceneItem", { sceneName, sourceName: DISCORD_COMMS_INPUT, sceneItemEnabled: true });
    out.push(`✔ ${name}: added`);
  }
  // live only if a Team scene with Discord comms is on air now; the scene presets handle it from the next cut
  const { currentProgramSceneName: prog } = await obs.call("GetCurrentProgramScene");
  const live = teams.includes(COMMS_SCENES[String(prog).slice(SCENE_PREFIX.length)]);
  await obs.call("SetInputMute", { inputName: DISCORD_COMMS_INPUT, inputMuted: !live }).catch(() => {});
  return out;
}

/**
 * Puts the VDO.Ninja caster mic ("LOS6 Caster Mic", an audio-only browser source) into every existing LOS6 scene,
 * without rebuilding: nothing else in OBS is touched. Each scene's sound settings then decide where it's live
 * (the Caster mics role). Safe to run again (skips scenes that already have it).
 */
export async function addCasterMic(obs: OBSWebSocket, cfg: HubConfig): Promise<string[]> {
  if (cfg.casterMic?.source !== "vdo") return ["Set the caster mic to “VDO.Ninja (phone or laptop)” first."];
  const out: string[] = [];
  const { scenes } = await obs.call("GetSceneList");
  const ours = (scenes as { sceneName: string }[]).map((x) => x.sceneName).filter((n) => n.startsWith(SCENE_PREFIX)).reverse();
  if (!ours.length) return ["✖ No LOS6 scenes in OBS."];
  const { inputs } = await obs.call("GetInputList");
  let exists = (inputs as { inputName: string }[]).some((i) => i.inputName === CASTER_MIC_INPUT);
  let added = 0, had = 0;
  for (const sceneName of ours) {
    const items = ((await obs.call("GetSceneItemList", { sceneName })).sceneItems ?? []) as unknown as { sourceName: string }[];
    if (items.some((i) => i.sourceName === CASTER_MIC_INPUT)) { had++; continue; }
    try {
      if (!exists) {
        await obs.call("CreateInput", {
          sceneName, inputName: CASTER_MIC_INPUT, inputKind: "browser_source", sceneItemEnabled: true,
          inputSettings: { url: casterMicViewUrl(cfg), width: 320, height: 180, fps: 30, shutdown: false, restart_when_active: false, reroute_audio: true },
        });
        exists = true;
      } else await obs.call("CreateSceneItem", { sceneName, sourceName: CASTER_MIC_INPUT, sceneItemEnabled: true });
      added++;
    } catch (e) { out.push(`✖ ${sceneName.slice(SCENE_PREFIX.length)}: ${(e as Error).message}`); }
  }
  // live now only if the scene on air wants the caster mics; the scene presets handle it from the next cut
  const { currentProgramSceneName: prog } = await obs.call("GetCurrentProgramScene");
  const { inputWanted } = await import("./sceneProfiles");
  const live = String(prog).startsWith(SCENE_PREFIX) && inputWanted(cfg, String(prog).slice(SCENE_PREFIX.length), { name: CASTER_MIC_INPUT, kind: "browser_source", muted: true, volumeDb: 0 }) === true;
  await obs.call("SetInputMute", { inputName: CASTER_MIC_INPUT, inputMuted: !live }).catch(() => {});
  out.unshift(`✔ Caster mic added to ${added} scene${added === 1 ? "" : "s"}${had ? ` (${had} already had it)` : ""}. ${live ? "Live now" : "Muted on the scene on air"}; the scenes' sound settings switch it from here.`);
  return out;
}

/**
 * Capture of the observer's view: CaptureAge (CA:DE) preferred, the AoE2 window as the fallback. Reuses the
 * previous window across rebuilds.
 *   Windows:      Window Capture, "Windows 10 (1903 and up)" method (GPU windows come out black with BitBlt).
 *   Linux (X11):  Window Capture (Xcomposite), picked by window like on Windows.
 *   Linux (Wayland): Window Capture (PipeWire). Apps can't be picked from outside there: OBS opens the
 *                 system's "share a window" dialog, the operator picks CaptureAge once, and OBS remembers it.
 *   Otherwise a whole-screen capture (X11 screen, Windows display, macOS screen): the game must be on it.
 * With none of these the placeholder stays and the operator adds a capture by hand. Any capture that isn't
 * pointed at a window yet sits over the "Game feed" placeholder, which shows until it draws something.
 */
const CAPTURE_KINDS = [
  { kind: "window_capture", props: ["window"], base: { capture_cursor: false, priority: 2 /* match by executable */, method: 2 } },
  { kind: "xcomposite_input", props: ["capture_window"], base: { show_cursor: false } },
  { kind: "pipewire-window-capture-source", props: [], base: { ShowCursor: false } },
  { kind: "pipewire-screen-capture-source", props: [], base: { ShowCursor: false } },
  { kind: "pipewire-desktop-capture-source", props: [], base: { ShowCursor: false } },
  // whole screen only: last resorts
  { kind: "xshm_input", props: [], base: { show_cursor: false }, screen: true },
  { kind: "monitor_capture", props: [], base: { capture_cursor: false }, screen: true },
  { kind: "screen_capture", props: [], base: { show_cursor: false }, screen: true },
  { kind: "display_capture", props: [], base: { show_cursor: false }, screen: true },
] as { kind: string; props: string[]; base: Record<string, unknown>; screen?: boolean }[];
async function addGameCapture(obs: OBSWebSocket, scene: string, previous: PrevInput, log: (s: string) => void) {
  const kinds = await kindsOf(obs);
  // a PipeWire capture under a name we don't know yet (OBS renames these now and then) counts too
  const k = CAPTURE_KINDS.find((x) => kinds.has(x.kind))
    ?? [...kinds].filter((x) => /^pipewire.*capture/i.test(x) && !/audio/i.test(x)).map((kind) => ({ kind, props: [] as string[], base: {} as Record<string, unknown>, screen: false }))[0];
  if (!k) {
    log("This OBS has no window capture: add your game capture to the Game slot by hand.");
    return null;
  }
  const same = previous?.kind === k.kind;
  const settings: Record<string, unknown> = same ? previous!.settings : { ...k.base };
  const { sceneItemId } = await obs.call("CreateInput", {
    sceneName: scene, inputName: GAME_CAPTURE, inputKind: k.kind, inputSettings: settings as any, sceneItemEnabled: true,
  });
  if (k.screen) {
    log("Game capture: this OBS only captures the whole screen. Put CaptureAge (or the game) full screen on that display, or swap “LOS6 Game Capture” for a window capture in the Game slot.");
    return { id: sceneItemId as number, hasWindow: false };
  }
  // PipeWire (Wayland): the choice lives in a restore token; without one OBS is showing the share dialog now
  if (!k.props.length) {
    const kept = same && Boolean(settings.RestoreToken);
    log(kept ? "Game capture keeps its previous window"
      : `Game capture (Wayland): OBS is asking what to share. Pick the CaptureAge or “Age of Empires II” window (not the monitor). No dialog? OBS → “${GAME_CAPTURE}” → Properties → Open Selector. Some desktops ask again after OBS restarts.`);
    return { id: sceneItemId as number, hasWindow: kept };
  }
  let hasWindow = same && k.props.some((p) => settings[p]);
  if (hasWindow) log("Game capture keeps its previous window");
  else {
    const pick = await pickGame(obs, GAME_CAPTURE, k.props);
    if (pick) {
      await obs.call("SetInputSettings", { inputName: GAME_CAPTURE, inputSettings: { ...k.base, [pick.prop]: pick.itemValue } as any });
      hasWindow = true;
      log(`Game capture → ${pick.itemName}`);
    }
  }
  if (!hasWindow) log(`Game capture created. Open CaptureAge, then pick its window in OBS → “${GAME_CAPTURE}” → Properties (or rebuild).`);
  return { id: sceneItemId as number, hasWindow };
}

/**
 * Remove every scene and source named "LOS6…" from OBS (the user's own scenes
 * and sources are untouched). Returns what a rebuild should restore: the user's
 * own sources that sat inside slots, and the game capture's window choice.
 */
/**
 * Point the existing LOS6 camera and comms sources in OBS at the current links.
 * Only sources whose URL actually changed are touched, so nothing reloads needlessly.
 */
export async function syncCameraSources(obs: OBSWebSocket, cfg: HubConfig, cabinsSwapped = false): Promise<string[]> {
  // teams in swapped cabins (lib/cabinSwap.ts): Team A's comms source plays the other cabin's webcam mic
  const commsFor = (team: "A" | "B") => {
    const own = cfg.comms.find((c) => c.team === team)!, theirs = cfg.comms.find((c) => c.team !== team);
    return cabinsSwapped && theirs && theirs.source !== "discord" ? theirs : own;
  };
  const out: string[] = [];
  const { inputs } = await obs.call("GetInputList");
  const existing = new Set((inputs as { inputName: string }[]).map((i) => i.inputName));
  const targets = [
    ...effectiveCameras(cfg).map((c) => ({ name: camInputName(c), url: viewUrl(c, cfg), label: `${c.name} → ${c.kind === "vdo" ? `VDO.Ninja “${c.streamId}”` : c.kind === "join" ? "two cameras joined" : "sample picture"}` })),
    ...cfg.comms.filter((cm) => cm.source !== "discord").map((cm) => ({ name: commsInputName(cm.team), url: commsViewUrl(commsFor(cm.team), cfg), label: `Team ${cm.team} comms${commsFor(cm.team) !== cm ? " (swapped cabins)" : ""}` })),
    ...(cfg.casterMic?.source === "vdo" ? [{ name: CASTER_MIC_INPUT, url: casterMicViewUrl(cfg), label: "Caster mic (VDO.Ninja)" }] : []),
  ];
  for (const t of targets) {
    if (!existing.has(t.name)) continue;
    const { inputSettings } = await obs.call("GetInputSettings", { inputName: t.name });
    if ((inputSettings as { url?: string }).url === t.url) continue;
    await obs.call("SetInputSettings", { inputName: t.name, inputSettings: { url: t.url } });
    out.push(`✔ ${t.label}`);
  }
  return out;
}

export async function removeLos6(obs: OBSWebSocket, log: (s: string) => void) {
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
  // Remember which window the game capture (and game sound) was pointed at, so a rebuild doesn't lose it.
  const settingsOf = async (name: string): Promise<PrevInput> => {
    const inp = (inputs as { inputName: string; inputKind: string }[]).find((i) => i.inputName === name);
    return inp ? { kind: inp.inputKind, settings: (await obs.call("GetInputSettings", { inputName: name })).inputSettings as Record<string, unknown> } : null;
  };
  const captureSettings = await settingsOf(GAME_CAPTURE);
  const soundSettings = await settingsOf(GAME_SOUND_INPUT);
  for (const inp of inputs as { inputName: string }[]) {
    if (inp.inputName.startsWith("LOS6")) {
      try {
        await obs.call("RemoveInput", { inputName: inp.inputName });
      } catch {}
    }
  }
  // OBS lets go of removed scenes and sources a moment later; a rebuild straight away would
  // hit "a source already exists by that name". Wait (up to ~6 s) until they're really gone.
  for (let i = 0; i < 30; i++) {
    const [{ scenes: sl }, { inputs: il }] = await Promise.all([obs.call("GetSceneList"), obs.call("GetInputList")]);
    const left = [...(sl as { sceneName: string }[]).map((s) => s.sceneName), ...(il as { inputName: string }[]).map((x) => x.inputName)].filter((n) => n.startsWith("LOS6"));
    if (!left.length) break;
    for (const n of left) {
      await obs.call("RemoveScene", { sceneName: n }).catch(() => obs.call("RemoveInput", { inputName: n }).catch(() => {}));
    }
    await new Promise((r) => setTimeout(r, 200));
  }

  return { kept, captureSettings, soundSettings };
}

export async function setupObs(obs: OBSWebSocket, cfg: HubConfig, log: (s: string) => void) {
  const video = await obs.call("GetVideoSettings");
  const W = video.baseWidth;
  const H = video.baseHeight;
  const browser = (url: string) => ({
    url, width: W, height: H, fps: 30, shutdown: false, restart_when_active: false, reroute_audio: false,
  });

  // --- 1. clear previous LOS6 build ---
  const { kept, captureSettings, soundSettings } = await removeLos6(obs, log);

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
      const phId = await addSource(scene, "LOS6 Game Placeholder",
        browser(`${cfg.overlayBase}/placeholder?label=${encodeURIComponent("Game feed")}&hint=${encodeURIComponent(`Pick the game window in "${GAME_CAPTURE}"`)}&color=%23334155`));
      const found = await addGameCapture(obs, scene, captureSettings, log);
      if (found !== null) {
        await place(scene, found.id, FULL);
        // Placeholder stays visible underneath until a window is chosen (an empty capture is transparent).
        if (found.hasWindow) await obs.call("SetSceneItemEnabled", { sceneName: scene, sceneItemId: phId, sceneItemEnabled: false });
      }
      await addGameSound(obs, scene, soundSettings, log);
      continue;
    }
    const cams = effectiveCameras(cfg);
    for (const [i, cam] of cams.entries()) {
      // the wide joined camera: only in its own spot (Wall); the Wall spot holds nothing else
      if ((cam.kind === "join") !== (slot.name === "Wall")) continue;
      if (cam.kind === "join") {
        // two 1920 x 1080 pictures side by side, fitted across the spot's width (a band through its middle)
        const id = await addSource(scene, camInputName(cam), { ...browser(viewUrl(cam, cfg)), width: W * 2, height: H }, i === defaultCamIndex(slot, cams));
        await place(scene, id, FULL);
        continue;
      }
      // a light webcam renders at 720p: a quarter less work for OBS per camera, and it's only ever shown small
      const src = cam.quality === "light" ? { ...browser(viewUrl(cam, cfg)), width: Math.round(W * 2 / 3), height: Math.round(H * 2 / 3) } : browser(viewUrl(cam, cfg));
      const camId = await addSource(scene, camInputName(cam), src, i === defaultCamIndex(slot, cams));
      if (cam.quality === "light") await place(scene, camId, FULL); // scaled up to fill the slot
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
  const added = effectiveCameras(cfg).length - cfg.cameras.length;
  log(`Created ${SLOTS.length} camera slots with ${effectiveCameras(cfg).length} cameras (${cfg.cameras.length} from Setup → Cameras${added ? " + the joined wall camera" : ""})`);
  // an older camera list: no player webcams, so the player-cam spots borrow another camera
  if (!cfg.cameras.some((c) => c.seat)) log("No player webcams in the camera list: Setup → Cameras → Load LOS6 camera kit (12 cameras), then Rebuild.");

  // --- 3b. the rotating centre camera's fade layer: the same cameras again, see-through (a Color Correction
  // filter at 0 opacity). On a rotation the next camera fades in on top of the one showing, then the slot below
  // takes it over and the layer goes back to see-through (lib/centerCam.ts): a soft cross-fade, not a cut.
  {
    await obs.call("CreateScene", { sceneName: CENTER_FADE_SCENE });
    const cams = effectiveCameras(cfg).filter((c) => c.kind !== "join");
    for (const cam of cams) {
      const id = await addSource(CENTER_FADE_SCENE, camInputName(cam), null, false);
      if (cam.quality === "light") await place(CENTER_FADE_SCENE, id, FULL);
    }
    await obs.call("CreateSourceFilter", { sourceName: CENTER_FADE_SCENE, filterName: CENTER_FADE_FILTER, filterKind: "color_filter_v2", filterSettings: { opacity: 0 } }).catch(() => log("Couldn't add the centre camera's fade (it will cut instead)."));
  }

  // --- 4. framed wrappers: slot + frame, as one resizable item ---
  const framed = [...new Set(LAYOUTS.flatMap((l) => l.layers.filter((x): x is { slot: string; box: Box } => "slot" in x && !!x.box).map((x) => x.slot)))];
  for (const slot of framed.reverse()) {
    const scene = FRAME_PREFIX + slot;
    await obs.call("CreateScene", { sceneName: scene });
    const camId = await addSource(scene, SLOT_PREFIX + slot, null);
    await place(scene, camId, FULL);
    // the centre camera: its fade layer just above it, under the frame
    if (slot === "Center") await place(scene, await addSource(scene, CENTER_FADE_SCENE, null), FULL);
    const frameId = await addSource(scene, frameInputName(slot), browser(`${cfg.overlayBase}/overlay/frame?${FRAME_STYLE[slot] ?? ""}`));
    await place(scene, frameId, FULL);
  }
  log(`Created ${framed.length} framed camera groups`);

  // --- 4b. one scene per camera ("LOS6 · Cam · Cabin A · Wall cam"): that camera full screen, the pop-ups and the
  // clock on top, the music in it like every scene (its sound settings say whether it's live). Made first, so OBS
  // lists them under the show's scenes. The camera is the same shared source as everywhere: no new connection.
  const camScenes = [...effectiveCameras(cfg)].reverse();
  for (const cam of camScenes) await obs.call("CreateScene", { sceneName: SCENE_PREFIX + camSceneName(cam.name) });
  let musicFirst = false;
  for (const cam of camScenes) {
    const scene = SCENE_PREFIX + camSceneName(cam.name);
    if (musicOn(cfg)) { await addMusic(obs, scene, cfg, musicFirst); musicFirst = true; }
    await place(scene, await addSource(scene, camInputName(cam), null), FULL);
    // who or what it shows, bottom centre (overlays/Overlays.tsx CamLabelOverlay)
    const lq = new URLSearchParams({ cam: cam.id, name: cam.name, ...(cam.room ? { room: cam.room } : {}), ...(cam.seat ? { seat: cam.seat } : {}) });
    await place(scene, await addSource(scene, `LOS6 Overlay · Cam label · ${cam.name}`, browser(`${cfg.overlayBase}/overlay/camlabel?${lq}`)), FULL);
    for (const overlay of TOP_LAYERS) await place(scene, await addSource(scene, OVERLAY_NAME[overlay], browser(cfg.overlayBase + OVERLAY_PATH[overlay])), FULL);
    if (cfg.casterMic?.source === "vdo") {
      await addSource(scene, CASTER_MIC_INPUT, { url: casterMicViewUrl(cfg), width: 320, height: 180, fps: 30, shutdown: false, restart_when_active: false, reroute_audio: true });
    }
  }
  log(`Created ${camScenes.length} single-camera scenes (Cam · …)`);

  // --- 5. layout scenes ---
  // OBS puts each new scene at the top of its list, so create them last-first. All of them exist
  // (empty) before any is filled: the Replay scene holds the Game scene, which is created after it.
  for (const layout of [...LAYOUTS].reverse()) await obs.call("CreateScene", { sceneName: SCENE_PREFIX + layout.name });
  let musicMade = musicFirst;
  for (const layout of [...LAYOUTS].reverse()) {
    const scene = SCENE_PREFIX + layout.name;
    // On top of every scene: the poll, the lower third and the Pakistan-time clock (one shared
    // source each), and the VDO.Ninja caster mic when that's where the mic comes from
    // (an audio-only source has to be in a scene to be heard; the scene presets mute it).
    const bare = layout.layers.some((x) => "trailer" in x); // the trailer plays clean
    const top: Layer[] = bare ? [] : TOP_LAYERS.map((overlay) => ({ overlay }));
    const mic: Layer[] = cfg.casterMic?.source === "vdo" ? [{ mic: true }] : [];
    // the event's music: in every scene but the trailer (each scene's sound settings say where it's live)
    if (!bare && musicOn(cfg)) { await addMusic(obs, scene, cfg, musicMade); musicMade = true; }
    for (const layer of [...layout.layers, ...top, ...mic]) {
      if ("mic" in layer) {
        await addSource(scene, CASTER_MIC_INPUT, {
          url: casterMicViewUrl(cfg), width: 320, height: 180, fps: 30, shutdown: false, restart_when_active: false, reroute_audio: true,
        });
      } else if ("trailer" in layer) {
        const { sceneItemId } = await obs.call("CreateInput", {
          sceneName: scene, inputName: TRAILER_PLAYER, inputKind: "ffmpeg_source", sceneItemEnabled: true,
          inputSettings: { is_local_file: false, input: cfg.overlayBase + TRAILER_FILE, looping: false, restart_on_activate: true, close_when_inactive: true, clear_on_media_end: false },
        });
        await place(scene, sceneItemId as number, FULL);
      } else if ("pip" in layer) {
        // hidden until a replay plays with "Live game in the corner" on
        const id = await addSource(scene, SCENE_PREFIX + layer.pip, null, false); // the whole scene, overlays included
        await place(scene, id, FULL);
      } else if ("slot" in layer) {
        const id = await addSource(scene, (layer.box ? FRAME_PREFIX : SLOT_PREFIX) + layer.slot, null);
        await place(scene, id, layer.box ?? FULL);

      } else if ("media" in layer) {
        const { sceneItemId } = await obs.call("CreateInput", {
          sceneName: scene, inputName: REPLAY_PLAYER, inputKind: "ffmpeg_source", sceneItemEnabled: true,
          inputSettings: { is_local_file: true, local_file: "", looping: false, restart_on_activate: true, close_when_inactive: true, clear_on_media_end: false },
        });
        await place(scene, sceneItemId as number, FULL);
        await obs.call("SetInputMute", { inputName: REPLAY_PLAYER, inputMuted: true }); // replays have no sound of their own
        // the second player, just above it, off screen until a clip swaps onto it
        const b = await obs.call("CreateInput", {
          sceneName: scene, inputName: REPLAY_PLAYER_B, inputKind: "ffmpeg_source", sceneItemEnabled: true,
          inputSettings: { is_local_file: true, local_file: "", looping: false, restart_on_activate: false, close_when_inactive: false, clear_on_media_end: false },
        });
        await place(scene, b.sceneItemId as number, FULL);
        const { baseWidth } = await obs.call("GetVideoSettings");
        await obs.call("SetSceneItemTransform", { sceneName: scene, sceneItemId: b.sceneItemId as number, sceneItemTransform: { positionX: Number(baseWidth) * 2 + 100 } });
        await obs.call("SetInputMute", { inputName: REPLAY_PLAYER_B, inputMuted: true });
      } else if ("comms" in layer) {
        const cm = cfg.comms.find((c) => c.team === layer.comms);
        if (!cm) continue;
        if (cm.source === "discord") {
          if (!created.has(DISCORD_COMMS_INPUT)) {
            await obs.call("CreateInput", { sceneName: scene, inputName: DISCORD_COMMS_INPUT, inputKind: DISCORD_CAPTURE.kind, inputSettings: DISCORD_CAPTURE.settings, sceneItemEnabled: true })
              .then(() => created.add(DISCORD_COMMS_INPUT), (e) => log(`Couldn't add the Discord capture: ${e?.message ?? e}`));
          } else await obs.call("CreateSceneItem", { sceneName: scene, sourceName: DISCORD_COMMS_INPUT, sceneItemEnabled: true });
          continue;
        }
        // Audio-only browser source; "reroute_audio" puts it in the OBS mixer so it can be muted/monitored.
        await addSource(scene, commsInputName(cm.team), {
          url: commsViewUrl(cm, cfg), width: 320, height: 180, fps: 30, shutdown: false, restart_when_active: false, reroute_audio: true,
        });
      } else {
        // the toss fight brings its own sound (into the OBS mixer) and moves fast (60 fps)
        const settings = layer.overlay === "tossfight"
          ? { ...browser(cfg.overlayBase + OVERLAY_PATH[layer.overlay]), fps: 60, reroute_audio: true }
          : browser(cfg.overlayBase + OVERLAY_PATH[layer.overlay]);
        const id = await addSource(scene, OVERLAY_NAME[layer.overlay], settings);
        await place(scene, id, FULL);
      }
    }
  }
  log(`Created ${LAYOUTS.length} layout scenes`);
  if (musicMade) log(`Music: LOS6 Music plays the trailer's music on a loop in every scene. ${await applyMusicDuck(obs, cfg).catch((e) => `Couldn't set its lowering under voices: ${e?.message ?? e}`)}`);
  else log("Music is switched off (Setup → Music).");

  // each scene's own list of sound sources (Live → a scene's settings): put in what it adds, take out what it left off
  try {
    const { syncSources } = await import("./sceneSync");
    const r = await syncSources(obs, cfg);
    if (r.log.length) log(`Sound sources from each scene's list: ${r.log.length} change${r.log.length === 1 ? "" : "s"} (${r.log.slice(0, 6).join("; ")}${r.log.length > 6 ? "…" : ""})`);
    if (r.byHand.length) log(`On a scene's list but has a picture, so place it by hand in OBS: ${r.byHand.join("; ")}`);
  } catch (e) { log(`Couldn't sync the scenes' sound sources: ${(e as Error).message}`); }

  await obs.call("SetCurrentProgramScene", { sceneName: SCENE_PREFIX + "Starting Soon" });
  log("Done. Program is on “LOS6 · Starting Soon”.");
}

/** Scenes that carry a team's comms audio (for the dashboard). */
export const COMMS_SCENES: Record<string, "A" | "B"> = Object.fromEntries(
  LAYOUTS.flatMap((l) => l.layers.filter((x): x is { comms: "A" | "B" } => "comms" in x).map((x) => [l.name, x.comms])),
);

/** Which layout scenes each slot appears in (for the dashboard). */
export const SLOT_USAGE: Record<string, string[]> = Object.fromEntries(
  SLOTS.map((s) => [s.name, LAYOUTS.filter((l) => l.layers.some((x) => "slot" in x && x.slot === s.name)).map((l) => l.name)]),
);

/** Overlay URLs, for adding sources to OBS by hand or opening on a TV. */
export const OVERLAY_URLS = Object.entries(OVERLAY_PATH).map(([k, path]) => ({ name: OVERLAY_NAME[k as Overlay], path }));
