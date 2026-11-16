// "Live game in the corner": while a replay plays, the live game shrinks into the top-right
// corner of the Replay scene, then grows back before cutting back to the game.
//
// The Replay scene holds the whole Game scene (game + scoreboard and the other overlays; setup.ts,
// hidden, full size). The move
// runs inside OBS itself: one request batch of transform steps, one per video frame
// (obs-websocket's SerialFrame batches + Sleep), so it's smooth however slow the network is.
// Nothing extra to install. The replay overlay draws the LIVE tag over the corner (state.replay.pip).

import { RequestBatchExecutionType } from "obs-websocket-js";
import type { Obs } from "./obs";
import { SCENE_PREFIX } from "./obs";
import { OLD_REPLAY_PIP_SOURCE, REPLAY_PIP_SOURCE, REPLAY_PLAYER, REPLAY_PLAYER_B, REPLAY_SCENE } from "./setup";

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

/** The scene shown in the corner by the replay playing now (the scene that was on air before it). */
let cornerSource = REPLAY_PIP_SOURCE;

/** The corner's item in the Replay scene, or null. */
async function item(obs: Obs, source = cornerSource) {
  return idIn(obs, source);
}

/**
 * The corner's item for `source` (a scene: whatever was on air), made to work: added (hidden) when
 * the Replay scene doesn't have it yet, every other scene in there hidden, and kept just above the
 * replay players (so a clip never covers it) and under the replay overlay (so the LIVE tag sits on it).
 */
async function ensureItem(obs: Obs, source = cornerSource) {
  const call = obs.obs.call.bind(obs.obs);
  // scenes built before the corner showed a whole scene: drop the bare game capture
  const old = await idIn(obs, OLD_REPLAY_PIP_SOURCE);
  if (old !== null) await call("RemoveSceneItem", { sceneName: SCENE, sceneItemId: old }).catch(() => {});
  // only one scene in the corner at a time
  const items = ((await call("GetSceneItemList", { sceneName: SCENE }).catch(() => null))?.sceneItems ?? []) as { sceneItemId: number; sourceName: string; sourceType?: string; sceneItemEnabled?: boolean }[];
  for (const it of items) {
    if (it.sourceType === "OBS_SOURCE_TYPE_SCENE" && it.sourceName !== source && it.sceneItemEnabled)
      await call("SetSceneItemEnabled", { sceneName: SCENE, sceneItemId: it.sceneItemId, sceneItemEnabled: false }).catch(() => {});
  }
  let id = await item(obs, source);
  if (id === null) {
    try {
      id = (await call("CreateSceneItem", { sceneName: SCENE, sourceName: source, sceneItemEnabled: false })).sceneItemId as number;
    } catch (e) {
      console.warn("[replay] couldn't add", source, "to the Replay scene:", e);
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
 * Switches to a scene with a plain cut (no stinger), leaving the crew's transition alone. It uses
 * the target scene's own "transition override" (the strongest setting in OBS, same as right-click a
 * scene → Transition Override), set to Cut just for this switch and put back right after.
 * If that's not possible it changes the main transition to Cut for the switch instead.
 */
export async function cutTo(obs: Obs, sceneName: string) {
  const call = obs.obs.call.bind(obs.obs);
  const list = await call("GetSceneTransitionList").catch(() => null);
  const all = (list?.transitions ?? []) as { transitionName: string; transitionKind: string }[];
  const cut = all.find((t) => t.transitionKind === "cut_transition")?.transitionName ?? "Cut";
  const debug = (() => { try { return localStorage.getItem("los6.debugReplay") === "1"; } catch { return false; } })();
  if (debug) console.log("[replay] cut to", sceneName, "with", cut, "transitions:", all.map((t) => `${t.transitionName} (${t.transitionKind})`));
  // 1) the scene's own override
  const prev = await call("GetSceneSceneTransitionOverride", { sceneName } as any).catch(() => null) as { transitionName: string | null; transitionDuration: number | null } | null;
  const set = prev && await call("SetSceneSceneTransitionOverride", { sceneName, transitionName: cut, transitionDuration: 50 } as any).then(() => true, (e) => { console.warn("[replay] couldn't set the cut override:", e); return false; });
  if (set) {
    try {
      await call("SetCurrentProgramScene", { sceneName });
      await new Promise((r) => setTimeout(r, 300));
    } finally {
      await call("SetSceneSceneTransitionOverride", { sceneName, transitionName: prev!.transitionName ?? null, transitionDuration: prev!.transitionDuration ?? null } as any).catch(() => {});
    }
    return;
  }
  // 2) the main transition, switched to Cut for this one switch
  const was = list?.currentSceneTransitionName as string | undefined;
  if (!was || was === cut) { await call("SetCurrentProgramScene", { sceneName }); return; }
  await call("SetCurrentSceneTransition", { transitionName: cut });
  try {
    await new Promise((r) => setTimeout(r, 100)); // OBS applies the transition change on its own thread
    await call("SetCurrentProgramScene", { sceneName });
    await new Promise((r) => setTimeout(r, 300));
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
 * Before cutting to the Replay scene: with the corner on, the scene that's on air now (any scene,
 * overlays and all; the Game scene if we don't know) sits full size in the Replay scene, so the cut
 * shows no change and it then shrinks into the corner. Off: hidden. Returns what `shrink` needs.
 */
export async function preparePip(obs: Obs, on: boolean, from: string | null) {
  const known = !!from && from !== SCENE && obs.info.scenes.includes(from);
  if (on) cornerSource = known ? from! : REPLAY_PIP_SOURCE;
  let id = on ? await ensureItem(obs) : await item(obs);
  // a scene that can't go inside the Replay scene (e.g. one that holds it): the Game scene instead
  if (on && id === null && cornerSource !== REPLAY_PIP_SOURCE) { cornerSource = REPLAY_PIP_SOURCE; id = await ensureItem(obs); }
  if (id === null) return null;
  const shrink = on && known && cornerSource === from;
  await setNow(obs, id, shrink ? PIP_FULL : PIP_BOX, on);
  return on ? { id, shrink } : null;
}

/** After the cut: the live scene shrinks into the corner. */
export async function shrinkPip(obs: Obs, p: { id: number; shrink: boolean } | null) {
  if (p?.shrink) await animate(obs, p.id, PIP_FULL, PIP_BOX);
}

/** Before cutting back: the live scene grows back to full screen when it's the scene we go back to. */
export async function growPip(obs: Obs, p: { id: number } | null, to: string | null) {
  if (p && to && to === cornerSource) await animate(obs, p.id, PIP_BOX, PIP_FULL, 16);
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

/** Puts the corner back where a new replay expects it (hidden, in the corner box): after a reload mid-replay. */
export async function resetPip(obs: Obs) {
  const items = ((await obs.obs.call("GetSceneItemList", { sceneName: SCENE }).catch(() => null))?.sceneItems ?? []) as { sceneItemId: number; sourceType?: string }[];
  for (const it of items) if (it.sourceType === "OBS_SOURCE_TYPE_SCENE") await setNow(obs, it.sceneItemId, PIP_BOX, false).catch(() => {});
}
