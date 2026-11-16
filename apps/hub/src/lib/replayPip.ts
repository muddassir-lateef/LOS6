// "Live game in the corner": while a replay plays, the live game shrinks into the top-right
// corner of the Replay scene, then grows back before cutting back to the game.
//
// The Replay scene holds the Game slot a second time (setup.ts, hidden, full size). The move
// runs inside OBS itself: one request batch of transform steps, one per video frame
// (obs-websocket's SerialFrame batches + Sleep), so it's smooth however slow the network is.
// Nothing extra to install. The replay overlay draws the LIVE tag over the corner (state.replay.pip).

import { RequestBatchExecutionType } from "obs-websocket-js";
import type { Obs } from "./obs";
import { SCENE_PREFIX } from "./obs";
import { REPLAY_PIP_SOURCE, REPLAY_PLAYER, REPLAY_PLAYER_B, REPLAY_SCENE } from "./setup";

type Box = { x: number; y: number; w: number; h: number }; // fractions of the canvas
export const PIP_FULL: Box = { x: 0, y: 0, w: 1, h: 1 };
/** Top right, 16:9, clear of the clock (when it's top right) and the replay title (moved left). */
export const PIP_BOX: Box = { x: 0.695, y: 0.075, w: 0.285, h: 0.285 };
const SCENE = SCENE_PREFIX + REPLAY_SCENE;
/** Scenes that show the live game full screen: coming from one, the game shrinks; going back, it grows. */
export const GAME_SCENES = ["Game", "Game + PiP", "Team A", "Team B"].map((n) => SCENE_PREFIX + n);

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2); // ease in-out cubic

function transform(box: Box, W: number, H: number) {
  return {
    positionX: Math.round(box.x * W), positionY: Math.round(box.y * H), alignment: 5,
    boundsType: "OBS_BOUNDS_SCALE_INNER", boundsAlignment: 0,
    boundsWidth: Math.max(2, Math.round(box.w * W)), boundsHeight: Math.max(2, Math.round(box.h * H)),
  };
}

const idIn = async (obs: Obs, name: string) => {
  try { return (await obs.obs.call("GetSceneItemId", { sceneName: SCENE, sourceName: name })).sceneItemId as number; } catch { return null; }
};

/** The live game's item in the Replay scene, or null (no Replay scene / no Game slot). */
async function item(obs: Obs) {
  return idIn(obs, REPLAY_PIP_SOURCE);
}

/**
 * The live game's item, made to work: added (hidden) when the Replay scene was built before the
 * corner existed, and kept just above the replay players (so a clip never covers it) and under
 * the replay overlay (so the LIVE tag sits on it).
 */
async function ensureItem(obs: Obs) {
  const call = obs.obs.call.bind(obs.obs);
  let id = await item(obs);
  if (id === null) {
    try {
      id = (await call("CreateSceneItem", { sceneName: SCENE, sourceName: REPLAY_PIP_SOURCE, sceneItemEnabled: false })).sceneItemId as number;
    } catch (e) {
      console.warn("[replay] couldn't add the live game to the Replay scene:", e);
      return null;
    }
  }
  try {
    const idx = async (n: number) => (await call("GetSceneItemIndex", { sceneName: SCENE, sceneItemId: n })).sceneItemIndex as number;
    let top = -1;
    for (const name of [REPLAY_PLAYER, REPLAY_PLAYER_B]) {
      const p = await idIn(obs, name);
      if (p !== null) top = Math.max(top, await idx(p));
    }
    const mine = await idx(id);
    // indexes count from the bottom; moving up past a player shifts it down by one
    if (top >= 0 && mine !== top + 1) await call("SetSceneItemIndex", { sceneName: SCENE, sceneItemId: id, sceneItemIndex: mine < top ? top : top + 1 });
  } catch {}
  return id;
}

const lerp = (a: Box, b: Box, t: number): Box => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, w: a.w + (b.w - a.w) * t, h: a.h + (b.h - a.h) * t });

/** Sets the item at `box` (and shown/hidden) at once. */
async function setNow(obs: Obs, id: number, box: Box, enabled: boolean) {
  const { width: W, height: H } = obs.info.canvas;
  await obs.obs.callBatch([
    { requestType: "SetSceneItemTransform", requestData: { sceneName: SCENE, sceneItemId: id, sceneItemTransform: transform(box, W, H) } },
    { requestType: "SetSceneItemEnabled", requestData: { sceneName: SCENE, sceneItemId: id, sceneItemEnabled: enabled } },
  ] as any);
}

/** Moves the item from `a` to `b` over `frames` video frames, inside OBS. */
async function animate(obs: Obs, id: number, a: Box, b: Box, frames = 20) {
  const { width: W, height: H } = obs.info.canvas;
  const steps: unknown[] = [];
  for (let i = 1; i <= frames; i++) {
    steps.push({ requestType: "SetSceneItemTransform", requestData: { sceneName: SCENE, sceneItemId: id, sceneItemTransform: transform(lerp(a, b, ease(i / frames)), W, H) } });
    if (i < frames) steps.push({ requestType: "Sleep", requestData: { sleepFrames: 1 } });
  }
  await obs.obs.callBatch(steps as any, { executionType: RequestBatchExecutionType.SerialFrame, haltOnFailure: false });
}

/**
 * Switches scene with a plain cut (no stinger), then puts the crew's transition back. Used when the
 * live game's own move (shrink into the corner / grow back) is the transition.
 */
export async function cutTo(obs: Obs, sceneName: string) {
  const call = obs.obs.call.bind(obs.obs);
  const list = await call("GetSceneTransitionList").catch(() => null);
  const cut = (list?.transitions as { transitionName: string; transitionKind: string }[] | undefined)?.find((t) => t.transitionKind === "cut_transition")?.transitionName;
  const was = list?.currentSceneTransitionName as string | undefined;
  if (!cut || !was || was === cut) { await call("SetCurrentProgramScene", { sceneName }); return; }
  await call("SetCurrentSceneTransition", { transitionName: cut });
  try {
    await call("SetCurrentProgramScene", { sceneName });
    await new Promise((r) => setTimeout(r, 120)); // let OBS start the cut before the transition changes back
  } finally {
    await call("SetCurrentSceneTransition", { transitionName: was }).catch(() => {});
  }
}

/** Resolves when the scene transition (e.g. the stinger) has finished, or after `cap` ms. */
export function transitionDone(obs: Obs, cap = 2500) {
  return new Promise<void>((resolve) => {
    const done = () => { clearTimeout(t); obs.obs.off("SceneTransitionVideoEnded" as any, done); obs.obs.off("SceneTransitionEnded" as any, done); resolve(); };
    const t = setTimeout(done, cap);
    obs.obs.on("SceneTransitionVideoEnded" as any, done);
    obs.obs.on("SceneTransitionEnded" as any, done);
  });
}

/**
 * Before cutting to the Replay scene: with the corner on, the live game sits full size when we
 * come from a game scene (so it can shrink once the cut is done), or already in the corner when
 * we come from anywhere else. Off: hidden. Returns what `shrink` needs.
 */
export async function preparePip(obs: Obs, on: boolean, from: string | null) {
  const id = on ? await ensureItem(obs) : await item(obs);
  if (id === null) return null;
  const fromGame = !!from && GAME_SCENES.includes(from);
  await setNow(obs, id, on && fromGame ? PIP_FULL : PIP_BOX, on);
  return on ? { id, shrink: fromGame } : null;
}

/** After the cut: the live game shrinks into the corner. */
export async function shrinkPip(obs: Obs, p: { id: number; shrink: boolean } | null) {
  if (p?.shrink) await animate(obs, p.id, PIP_FULL, PIP_BOX);
}

/** Before cutting back to a game scene: the live game grows back to full screen. */
export async function growPip(obs: Obs, p: { id: number } | null, to: string | null) {
  if (p && to && GAME_SCENES.includes(to)) await animate(obs, p.id, PIP_BOX, PIP_FULL, 16);
}

/** Turns the corner on or off while a replay is playing. */
export async function togglePipNow(obs: Obs, on: boolean) {
  const id = on ? await ensureItem(obs) : await item(obs);
  if (id === null) return false;
  if (obs.info.program !== SCENE) return true;
  if (on) {
    await setNow(obs, id, { ...PIP_BOX, x: 1.02 }, true);
    await animate(obs, id, { ...PIP_BOX, x: 1.02 }, PIP_BOX, 14);
  } else {
    await animate(obs, id, PIP_BOX, { ...PIP_BOX, x: 1.02 }, 14);
    await setNow(obs, id, PIP_BOX, false);
  }
  return true;
}

/** Puts the live game back where a new replay expects it (hidden, in the corner box): after a reload mid-replay. */
export async function resetPip(obs: Obs) {
  const id = await item(obs);
  if (id !== null) await setNow(obs, id, PIP_BOX, false);
}
