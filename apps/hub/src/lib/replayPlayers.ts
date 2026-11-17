// Two replay players that take turns, so replays never show black. OBS blanks a media source for
// about a second whenever it jumps to a point in a file (and while a file opens), and a replay
// always jumps ("the last 20 seconds"). So every clip is loaded into the player that's off screen,
// muted; once it has jumped and shows a picture (held there, paused), it comes on screen and plays
// and the other one stops,
// in the same video frame. For back-to-back clips (Loop, Play starred) the next one is loaded and
// held on its first frame while the current one plays, then swapped in the moment it ends. The second player is added to the Replay
// scene by itself the first time (Setup → Rebuild makes it too); without it, playback falls back
// to the one player.

import { RequestBatchExecutionType } from "obs-websocket-js";
import type { Obs } from "./obs";
import { SCENE_PREFIX } from "./obs";
import { REPLAY_PLAYER, REPLAY_PLAYER_B, REPLAY_SCENE } from "./setup";

const SCENE = SCENE_PREFIX + REPLAY_SCENE;
export type Player = { name: string; id: number };
export type Players = { a: Player; b: Player | null; onX: number; offX: number };
/** Settings both players need: keep files open between replays, hold the last frame, never restart by themselves. */
const STEADY = { restart_on_activate: false, close_when_inactive: false, clear_on_media_end: false, looping: false };

const idOf = async (obs: Obs, name: string) => {
  try { return (await obs.obs.call("GetSceneItemId", { sceneName: SCENE, sourceName: name })).sceneItemId as number; } catch { return null; }
};

/** Both players, the second created (just above the first, same size, off screen) if it's missing. */
export async function ensurePlayers(obs: Obs): Promise<Players | null> {
  const call = obs.obs.call.bind(obs.obs);
  const aId = await idOf(obs, REPLAY_PLAYER);
  if (aId === null) return null;
  const t = (await call("GetSceneItemTransform", { sceneName: SCENE, sceneItemId: aId })).sceneItemTransform as Record<string, number | string>;
  const offX = obs.info.canvas.width * 2 + 100;
  const onX = Number(t.positionX ?? 0) >= offX - 1 ? 0 : Number(t.positionX ?? 0); // left off screen by a crash: setup puts it at 0
  await call("SetInputSettings", { inputName: REPLAY_PLAYER, inputSettings: STEADY }).catch(() => {});
  await call("SetInputMute", { inputName: REPLAY_PLAYER, inputMuted: true }).catch(() => {}); // replays have no sound of their own
  let bId = await idOf(obs, REPLAY_PLAYER_B);
  if (bId === null) {
    try {
      const exists = await call("GetInputSettings", { inputName: REPLAY_PLAYER_B }).then(() => true, () => false);
      if (exists) bId = (await call("CreateSceneItem", { sceneName: SCENE, sourceName: REPLAY_PLAYER_B })).sceneItemId as number;
      else bId = (await call("CreateInput", {
        sceneName: SCENE, inputName: REPLAY_PLAYER_B, inputKind: "ffmpeg_source", sceneItemEnabled: true,
        inputSettings: { is_local_file: true, local_file: "", ...STEADY },
      })).sceneItemId as number;
      const { sourceWidth: _w, sourceHeight: _h, width: _x, height: _y, ...copy } = t;
      await call("SetSceneItemTransform", { sceneName: SCENE, sceneItemId: bId, sceneItemTransform: { ...copy, positionX: offX } });
      const idx = (await call("GetSceneItemIndex", { sceneName: SCENE, sceneItemId: aId })).sceneItemIndex as number;
      await call("SetSceneItemIndex", { sceneName: SCENE, sceneItemId: bId, sceneItemIndex: idx + 1 });
      const mon = await call("GetInputAudioMonitorType", { inputName: REPLAY_PLAYER }).catch(() => null);
      if (mon) await call("SetInputAudioMonitorType", { inputName: REPLAY_PLAYER_B, monitorType: mon.monitorType }).catch(() => {});
    } catch {
      return { a: { name: REPLAY_PLAYER, id: aId }, b: null, onX, offX };
    }
  } else {
    await call("SetInputSettings", { inputName: REPLAY_PLAYER_B, inputSettings: STEADY }).catch(() => {});
  }
  return { a: { name: REPLAY_PLAYER, id: aId }, b: { name: REPLAY_PLAYER_B, id: bId }, onX, offX };
}

const move = (p: Player, x: number) => ({ requestType: "SetSceneItemTransform", requestData: { sceneName: SCENE, sceneItemId: p.id, sceneItemTransform: { positionX: x } } });
const media = (p: Player, a: "STOP" | "PLAY" | "PAUSE") => ({ requestType: "TriggerMediaInputAction", requestData: { inputName: p.name, mediaAction: `OBS_WEBSOCKET_MEDIA_INPUT_ACTION_${a}` } });
const mute = (p: Player, m: boolean) => ({ requestType: "SetInputMute", requestData: { inputName: p.name, inputMuted: m } });

/** Mean brightness of what a source shows right now (0 = nothing, not even a dark frame). */
async function picture(obs: Obs, name: string) {
  const r = await obs.obs.call("GetSourceScreenshot", { sourceName: name, imageFormat: "bmp", imageWidth: 16, imageHeight: 9 }).catch(() => null);
  if (!r) return 0;
  const b = Uint8Array.from(atob(String(r.imageData).split(",")[1]), (c) => c.charCodeAt(0));
  const dv = new DataView(b.buffer);
  const off = dv.getUint32(10, true), bpp = dv.getUint16(28, true) / 8, w = dv.getInt32(18, true), h = Math.abs(dv.getInt32(22, true));
  const row = Math.ceil((w * bpp) / 4) * 4;
  let s = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = off + y * row + x * bpp; s += b[p] + b[p + 1] + b[p + 2]; }
  return s / (w * h * 3);
}

/** The clip's length in ms once OBS knows it (0 if it never says). */
async function duration(obs: Obs, p: Player) {
  for (let t = 0; t < 75; t++) {
    const st = await obs.obs.call("GetMediaInputStatus", { inputName: p.name }).catch(() => null);
    const d = Number(st?.mediaDuration ?? 0);
    if (d > 0) return d;
    await new Promise((r) => setTimeout(r, 40));
  }
  return 0;
}

const status = (obs: Obs, p: Player) => obs.obs.call("GetMediaInputStatus", { inputName: p.name }).catch(() => null);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Loads a clip into a player that's off screen (muted), jumps exactly to "the last N seconds",
 * waits until it shows a picture there, and holds it paused on that frame. Resolves true when it's
 * ready (false if it never shows a picture in time, or `alive` says to give up); `show` then puts
 * it on screen and plays it, in one frame.
 */
export async function startOffscreen(obs: Obs, p: Player, file: string, seconds: number | null, slow: boolean, alive: () => boolean = () => true) {
  const call = obs.obs.call.bind(obs.obs);
  await call("SetInputMute", { inputName: p.name, inputMuted: true });
  if (!alive()) return false;
  // stopped first, so the checks below can't pass on the clip this player held before
  await call("TriggerMediaInputAction", { inputName: p.name, mediaAction: "OBS_WEBSOCKET_MEDIA_INPUT_ACTION_STOP" });
  await wait(40);
  await call("SetInputSettings", { inputName: p.name, inputSettings: { local_file: file, speed_percent: slow ? 50 : 100 } });
  await call("TriggerMediaInputAction", { inputName: p.name, mediaAction: "OBS_WEBSOCKET_MEDIA_INPUT_ACTION_RESTART" });
  const t0 = Date.now();
  // the new file is open once the player says it's playing from near the start (it was stopped before)
  let d = 0;
  while (Date.now() - t0 < 3000) {
    if (!alive()) return false;
    const st = await status(obs, p);
    if (st?.mediaState === "OBS_MEDIA_STATE_PLAYING" && Number(st.mediaDuration) > 0 && Number(st.mediaCursor) < 1500) { d = Number(st.mediaDuration); break; }
    await wait(30);
  }
  const at = seconds && d > seconds * 1000 + 250 ? d - seconds * 1000 : null;
  if (at !== null) {
    // A jump sent the moment the file opens is ignored: wait until it's really playing (a few
    // frames in), then jump. OBS lands on the keyframe before the point (with a 2 s keyframe
    // interval, up to 2 s early; it can be the very start of a short file), so any change in the
    // cursor that isn't normal playback means it took; only a jump that changed nothing is resent.
    for (let t = Date.now(); Date.now() - t < 1500 && Number((await status(obs, p))?.mediaCursor ?? 0) < 200; ) await wait(30);
    for (let tries = 0; tries < 3 && alive(); tries++) {
      const t1 = Date.now();
      const before = Number((await status(obs, p))?.mediaCursor ?? 0);
      await call("SetMediaInputCursor", { inputName: p.name, mediaCursor: at });
      await wait(90);
      const now = Number((await status(obs, p))?.mediaCursor ?? 0);
      const expected = before + (Date.now() - t1) * (slow ? 0.5 : 1);
      if (Math.abs(now - expected) > 250) break;
    }
  }
  // the jump blanks it for a moment; wait for a picture (a busy OBS can take a while)
  const t2 = Date.now();
  while (Date.now() - t2 < 6000) {
    if (!alive()) return false;
    // a picture twice in a row (a single bright frame can be the old file's last one)
    if ((await picture(obs, p.name)) > 1 && (await wait(60), (await picture(obs, p.name)) > 1)) {
      await call("TriggerMediaInputAction", { inputName: p.name, mediaAction: "OBS_WEBSOCKET_MEDIA_INPUT_ACTION_PAUSE" });
      return true;
    }
    await wait(20);
  }
  return false;
}

/**
 * On screen and (unless `play` is false) playing, silent unless `sound` (the highlights' "Clip sound"
 * switch, off by default: the casters talk over them); the other one off screen, muted, paused on its
 * last frame (not stopped: a stopped player shows nothing, and `settle` may need it back). One video frame.
 */
export async function show(obs: Obs, ps: Players, to: Player, from: Player | null, play = true, sound = false) {
  const steps: unknown[] = [move(to, ps.onX), mute(to, !sound)];
  if (play) steps.push(media(to, "PLAY"));
  if (from && from.name !== to.name) steps.push(move(from, ps.offX), mute(from, true), media(from, "PAUSE"));
  await obs.obs.callBatch(steps as any, { executionType: RequestBatchExecutionType.SerialFrame, haltOnFailure: false });
}

/**
 * Never black: right after a swap, checks the new clip really shows a picture (OBS can still be
 * opening the file, or blank it after a late jump). If it goes dark, the previous clip's last frame
 * comes back on screen until the new one has a picture, then they swap again. About a second.
 */
export async function settle(obs: Obs, ps: Players, to: Player, from: Player | null, alive: () => boolean = () => true) {
  if (!from || from.name === to.name) return;
  let dark = 0;
  for (let t = Date.now(); Date.now() - t < 1200 && alive(); ) {
    dark = (await picture(obs, to.name)) > 1 ? 0 : dark + 1;
    if (dark >= 2) break;
    await wait(60);
  }
  if (dark < 2 || !alive()) return;
  console.warn("[replay] the new clip went dark after the swap: holding the last one until it has a picture");
  await obs.obs.callBatch([move(from, ps.onX), move(to, ps.offX)] as any, { executionType: RequestBatchExecutionType.SerialFrame, haltOnFailure: false });
  for (let t = Date.now(); Date.now() - t < 6000 && alive(); ) {
    if ((await picture(obs, to.name)) > 1) break;
    await wait(60);
  }
  await obs.obs.callBatch([move(to, ps.onX), move(from, ps.offX)] as any, { executionType: RequestBatchExecutionType.SerialFrame, haltOnFailure: false });
}

/** Plays a player held by startOffscreen (after the live game has shrunk into the corner). */
export const play = (obs: Obs, p: Player) => obs.obs.call("TriggerMediaInputAction", { inputName: p.name, mediaAction: "OBS_WEBSOCKET_MEDIA_INPUT_ACTION_PLAY" });

/** After playback (or a reload mid-replay): both stopped and muted, the first player back on screen. */
export async function resetPlayers(obs: Obs, ps?: Players | null) {
  const p = ps ?? (await currentPlayers(obs));
  if (!p) return;
  const steps: unknown[] = [media(p.a, "STOP"), move(p.a, p.onX), mute(p.a, true)];
  if (p.b) steps.push(media(p.b, "STOP"), move(p.b, p.offX), mute(p.b, true));
  await obs.obs.callBatch(steps as any, { executionType: RequestBatchExecutionType.SerialFrame, haltOnFailure: false });
}

/** The players as they are, without creating anything. */
async function currentPlayers(obs: Obs): Promise<Players | null> {
  const aId = await idOf(obs, REPLAY_PLAYER);
  if (aId === null) return null;
  const bId = await idOf(obs, REPLAY_PLAYER_B);
  const t = (await obs.obs.call("GetSceneItemTransform", { sceneName: SCENE, sceneItemId: aId }).catch(() => null))?.sceneItemTransform as Record<string, number> | undefined;
  const offX = obs.info.canvas.width * 2 + 100;
  const x = Number(t?.positionX ?? 0);
  return { a: { name: REPLAY_PLAYER, id: aId }, b: bId === null ? null : { name: REPLAY_PLAYER_B, id: bId }, onX: x >= offX - 1 ? 0 : x, offX };
}

/** Old one-player way (no second player): load and jump on screen. */
export async function seekToLast(obs: Obs, p: Player, seconds: number | null) {
  if (!seconds) return;
  const d = await duration(obs, p);
  if (d > seconds * 1000 + 250) await obs.obs.call("SetMediaInputCursor", { inputName: p.name, mediaCursor: d - seconds * 1000 });
}
