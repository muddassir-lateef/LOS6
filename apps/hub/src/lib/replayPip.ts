// "Live game in the corner": while a replay plays, the live game shrinks into the top-right
// corner of the Replay scene, then grows back before cutting back to the game.
// "Casters camera" instead: the casters' camera (the Desk slot, the same feed as the Casters
// scene) sits in that same corner, framed the same way, from the cut until the cut back.
//
// The Replay scene holds the whole scene that was on air (game and its overlays; setup.ts,
// hidden, full size). The move
// runs inside OBS itself: one request batch of transform steps, one per video frame
// (obs-websocket's SerialFrame batches + Sleep), so it's smooth however slow the network is.
// Nothing extra to install. The gold frame around the corner is in OBS too (four thin colour bars,
// moved in the same batch steps, so it shrinks with the scene in the same frames); the replay
// overlay only adds the LIVE tag once the scene has arrived (state.replay.pip).

import { RequestBatchExecutionType } from "obs-websocket-js";
import type { Obs } from "./obs";
import { SCENE_PREFIX, SLOT_PREFIX } from "./obs";
import { OLD_REPLAY_PIP_SOURCE, REPLAY_PIP_SOURCE, REPLAY_PLAYER, REPLAY_PLAYER_B, REPLAY_SCENE } from "./setup";

type Box = { x: number; y: number; w: number; h: number }; // fractions of the canvas
export const PIP_FULL: Box = { x: 0, y: 0, w: 1, h: 1 };
/** Top right, 16:9, clear of the clock (when it's top right) and the replay title (moved left). */
export const PIP_BOX: Box = { x: 0.695, y: 0.075, w: 0.285, h: 0.285 };
const SCENE = SCENE_PREFIX + REPLAY_SCENE;
/** Scenes that show the live game full screen: coming from one, the game shrinks; going back, it grows. */
export const GAME_SCENES = ["Game", "Game + PiP", "Player Cams", "Team A", "Team B"].map((n) => SCENE_PREFIX + n);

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

/** The casters' camera: the Desk slot (setup.ts), the feed the Casters scene shows. */
export const CASTERS_CORNER_SOURCE = SLOT_PREFIX + "Desk";
export type CornerCam = "game" | "casters";

/** The scene shown in the corner by the replay playing now (the scene that was on air before it, or the casters' camera). */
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
  bars = await ensureFrame(obs, id);
  return id;
}

/* ---- the gold frame: one colour source, four items (top, bottom, left, right), just above the corner ---- */
const FRAME_INPUT = "LOS6 Replay Corner Frame";
const GOLD = 0xff78c4e8; // #e8c478 (OBS colours are 0xAABBGGRR)
let bars: number[] | null = null;

async function ensureFrame(obs: Obs, cornerId: number): Promise<number[] | null> {
  const call = obs.obs.call.bind(obs.obs);
  try {
    const list = ((await call("GetSceneItemList", { sceneName: SCENE })).sceneItems ?? []) as unknown as { sceneItemId: number; sourceName: string }[];
    const ids = list.filter((it) => it.sourceName === FRAME_INPUT).map((it) => it.sceneItemId);
    if (!ids.length) {
      const exists = await call("GetInputSettings", { inputName: FRAME_INPUT }).then(() => true, () => false);
      if (exists) ids.push((await call("CreateSceneItem", { sceneName: SCENE, sourceName: FRAME_INPUT, sceneItemEnabled: false })).sceneItemId as number);
      else ids.push((await call("CreateInput", {
        sceneName: SCENE, inputName: FRAME_INPUT, inputKind: "color_source_v3", sceneItemEnabled: false,
        inputSettings: { color: GOLD, width: 64, height: 64 },
      })).sceneItemId as number);
    }
    while (ids.length < 4) ids.push((await call("CreateSceneItem", { sceneName: SCENE, sourceName: FRAME_INPUT, sceneItemEnabled: false })).sceneItemId as number);
    for (const extra of ids.slice(4)) await call("RemoveSceneItem", { sceneName: SCENE, sceneItemId: extra }).catch(() => {});
    const four = ids.slice(0, 4);
    const idx = async (n: number) => (await call("GetSceneItemIndex", { sceneName: SCENE, sceneItemId: n })).sceneItemIndex as number;
    // each bar just above the corner (indexes count from the bottom)
    for (const b of four) {
      const c = await idx(cornerId), i = await idx(b);
      if (!(i > c && i <= c + 4)) await call("SetSceneItemIndex", { sceneName: SCENE, sceneItemId: b, sceneItemIndex: i < c ? c : c + 1 });
    }
    return four;
  } catch (e) {
    console.warn("[replay] no gold frame for the corner:", e);
    return null;
  }
}

/** The frame's line width in canvas pixels. */
const lineW = (H: number) => Math.max(2, Math.round((4 * H) / 1080));

/** The four bars' transforms for a box (inside its edges) with line width `th`. */
function barTransforms(box: Box, th: number, W: number, H: number) {
  const x = Math.round(box.x * W), y = Math.round(box.y * H), w = Math.round(box.w * W), h = Math.round(box.h * H);
  const t = Math.max(1, Math.round(th));
  const r = (bx: number, by: number, bw: number, bh: number) => ({ positionX: bx, positionY: by, alignment: 5, boundsType: "OBS_BOUNDS_STRETCH", boundsAlignment: 0, boundsWidth: Math.max(1, bw), boundsHeight: Math.max(1, bh) });
  return [r(x, y, w, t), r(x, y + h - t, w, t), r(x, y, t, h), r(x + w - t, y, t, h)];
}

type Key = { box: Box; th: number; frame: boolean };

/** Requests putting the corner (and its frame) at one key. */
function keyRequests(id: number, k: Key, W: number, H: number, enable?: boolean) {
  const out: unknown[] = [{ requestType: "SetSceneItemTransform", requestData: { sceneName: SCENE, sceneItemId: id, sceneItemTransform: transform(k.box, W, H) } }];
  if (enable !== undefined) out.push({ requestType: "SetSceneItemEnabled", requestData: { sceneName: SCENE, sceneItemId: id, sceneItemEnabled: enable } });
  if (bars) {
    const tr = barTransforms(k.box, k.th, W, H);
    bars.forEach((b, i) => {
      out.push({ requestType: "SetSceneItemTransform", requestData: { sceneName: SCENE, sceneItemId: b, sceneItemTransform: tr[i] } });
      out.push({ requestType: "SetSceneItemEnabled", requestData: { sceneName: SCENE, sceneItemId: b, sceneItemEnabled: k.frame && k.th >= 0.5 } });
    });
  }
  return out;
}

/** Plays keys one video frame each, inside OBS (the corner and its frame move in the same frames). */
async function play(obs: Obs, id: number, keys: Key[]) {
  const { width: W, height: H } = obs.info.canvas;
  const steps: unknown[] = [];
  keys.forEach((k, i) => {
    steps.push(...keyRequests(id, k, W, H));
    if (i < keys.length - 1) steps.push({ requestType: "Sleep", requestData: { sleepFrames: 1 } });
  });
  await obs.obs.callBatch(steps as any, { executionType: RequestBatchExecutionType.SerialFrame, haltOnFailure: false });
}

/** Keys from a to b over `frames` (eased), the line width going thA -> thB. */
function tween(a: Box, b: Box, thA: number, thB: number, frames: number): Key[] {
  return Array.from({ length: frames }, (_, i) => { const t = ease((i + 1) / frames); return { box: lerp(a, b, t), th: thA + (thB - thA) * t, frame: true }; });
}

const lerp = (a: Box, b: Box, t: number): Box => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, w: a.w + (b.w - a.w) * t, h: a.h + (b.h - a.h) * t });

/** Sets the corner at `box` (and shown/hidden) at once; its frame too when `frame`. */
async function setNow(obs: Obs, id: number, box: Box, enabled: boolean, frame = false) {
  const { width: W, height: H } = obs.info.canvas;
  await obs.obs.callBatch(keyRequests(id, { box, th: lineW(H), frame: enabled && frame }, W, H, enabled) as any);
}

/** Moves the corner (and its frame) from `a` to `b` over `frames` video frames, inside OBS. */
async function animate(obs: Obs, id: number, a: Box, b: Box, frames = 20) {
  const th = lineW(obs.info.canvas.height);
  await play(obs, id, tween(a, b, th, th, frames));
}

/**
 * Switches to a scene with a plain cut (no stinger), then puts everything back. Belt and braces,
 * because OBS can keep using the stinger otherwise: the main transition is switched to Cut (and
 * read back until OBS has really applied it), the target scene's own transition override is set
 * to Cut too, and both are restored only once OBS reports the new scene on air.
 * localStorage "los6.debugReplay" = "1" logs each step.
 */
/**
 * The main transition our scene switches want (set by setTransitionKind): a cut puts this back afterwards,
 * not whatever it read, so a cut that started while another one still had Cut set can't leave OBS on Cut
 * for every later switch (which is how the stinger used to go missing).
 */
let mainWanted: string | null = null;
let cutsRunning = 0;
let mainBeforeCuts: string | undefined;

/** OBS's transition of a kind: the LOS6 Stinger (else any stinger), a fade, or a cut. Null if OBS has none. */
async function transitionOf(obs: Obs, kind: "stinger" | "fade" | "cut") {
  const list = await obs.obs.call("GetSceneTransitionList").catch(() => null);
  const all = (list?.transitions ?? []) as { transitionName: string; transitionKind: string }[];
  if (kind === "stinger") return all.find((t) => t.transitionName === "LOS6 Stinger")?.transitionName ?? all.find((t) => t.transitionKind === "obs_stinger_transition")?.transitionName ?? null;
  return all.find((t) => t.transitionKind === (kind === "fade" ? "fade_transition" : "cut_transition"))?.transitionName ?? null;
}

/** Makes OBS's main transition the stinger / a fade / a cut (confirmed), for the next scene switch. False if OBS has none of that kind. */
export async function setTransitionKind(obs: Obs, kind: "stinger" | "fade" | "cut") {
  const name = await transitionOf(obs, kind);
  if (!name) return false;
  mainWanted = name;
  if (cutsRunning > 0) mainBeforeCuts = name; // a replay cut is mid-way: it puts this one back when it's done
  const call = obs.obs.call.bind(obs.obs);
  const current = async () => ((await call("GetCurrentSceneTransition").catch(() => null)) as { transitionName?: string } | null)?.transitionName;
  if ((await current()) === name) return true;
  await call("SetCurrentSceneTransition", { transitionName: name }).catch(() => {});
  for (let t = Date.now(); Date.now() - t < 700 && (await current()) !== name; ) await new Promise((r) => setTimeout(r, 25));
  return true;
}

export async function cutTo(obs: Obs, sceneName: string) {
  const call = obs.obs.call.bind(obs.obs);
  const debug = (() => { try { return localStorage.getItem("los6.debugReplay") === "1"; } catch { return false; } })();
  const log = (...a: unknown[]) => { if (debug) console.log("[replay cut]", ...a); };
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const list = await call("GetSceneTransitionList").catch(() => null);
  const all = (list?.transitions ?? []) as { transitionName: string; transitionKind: string }[];
  const cut = all.find((t) => t.transitionKind === "cut_transition")?.transitionName ?? "Cut";
  // what to put back afterwards: the transition our switches want, else what was set before the first of
  // any cuts running at once (never the Cut that another cut set a moment ago)
  const seen = list?.currentSceneTransitionName as string | undefined;
  if (cutsRunning === 0) mainBeforeCuts = mainWanted ?? seen;
  cutsRunning++;
  const was = mainBeforeCuts;
  log("to", sceneName, "| main transition", was, "| cut =", cut, "| all:", all.map((t) => `${t.transitionName} (${t.transitionKind})`).join(", "));

  // 1) the main transition -> Cut, confirmed
  const current = async () => ((await call("GetCurrentSceneTransition").catch(() => null)) as { transitionName?: string } | null)?.transitionName;
  const switchMain = seen !== cut;
  if (switchMain) {
    await call("SetCurrentSceneTransition", { transitionName: cut }).catch((e) => log("couldn't set main", e));
    for (let t = Date.now(); Date.now() - t < 700 && (await current()) !== cut; ) await sleep(25);
    log("main now", await current());
  }
  // 2) the target scene's own override -> Cut
  const prev = (await call("GetSceneSceneTransitionOverride", { sceneName } as any).catch(() => null)) as { transitionName: string | null; transitionDuration: number | null } | null;
  const overridden = !!prev && (await call("SetSceneSceneTransitionOverride", { sceneName, transitionName: cut, transitionDuration: 50 } as any).then(() => true, (e) => { log("couldn't set override", e); return false; }));

  // 3) switch, and wait until OBS says it's on air
  const onAir = new Promise<void>((resolve) => {
    const done = (d?: { sceneName?: string }) => { if (d && d.sceneName !== sceneName) return; clearTimeout(t); obs.obs.off("CurrentProgramSceneChanged" as any, done as any); resolve(); };
    const t = setTimeout(() => done(), 1200);
    obs.obs.on("CurrentProgramSceneChanged" as any, done as any);
  });
  try {
    await call("SetCurrentProgramScene", { sceneName });
    await onAir;
    await sleep(150);
    log("on air");
  } finally {
    // 4) everything back
    if (overridden) await call("SetSceneSceneTransitionOverride", { sceneName, transitionName: prev!.transitionName ?? null, transitionDuration: prev!.transitionDuration ?? null } as any).catch(() => {});
    cutsRunning = Math.max(0, cutsRunning - 1);
    // the last cut running puts the main transition back
    const back = mainBeforeCuts;
    if (cutsRunning === 0 && back && back !== cut) {
      await call("SetCurrentSceneTransition", { transitionName: back }).catch(() => {});
      for (let t = Date.now(); Date.now() - t < 700 && (await current()) !== back; ) await sleep(25);
      log("main back to", await current());
    }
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
export async function preparePip(obs: Obs, on: boolean, from: string | null, cam: CornerCam = "game") {
  const known = !!from && from !== SCENE && obs.info.scenes.includes(from);
  if (on) cornerSource = cam === "casters" ? CASTERS_CORNER_SOURCE : known ? from! : REPLAY_PIP_SOURCE;
  let id = on ? await ensureItem(obs) : await item(obs);
  // no casters' camera (the Desk slot isn't built): the live game instead
  if (on && id === null && cam === "casters") { cornerSource = known ? from! : REPLAY_PIP_SOURCE; id = await ensureItem(obs); }
  // a scene that can't go inside the Replay scene (e.g. one that holds it): the Game scene instead
  if (on && id === null && cornerSource !== REPLAY_PIP_SOURCE) { cornerSource = REPLAY_PIP_SOURCE; id = await ensureItem(obs); }
  if (id === null) return null;
  const shrink = on && known && cornerSource === from;
  // shrinking: the frame draws in on the full screen after the cut; already in the corner: framed now
  await setNow(obs, id, shrink ? PIP_FULL : PIP_BOX, on, on && !shrink);
  return on ? { id, shrink } : null;
}

/** After the cut: the live scene shrinks into the corner. */
export async function shrinkPip(obs: Obs, p: { id: number; shrink: boolean } | null) {
  if (!p?.shrink) return;
  const th = lineW(obs.info.canvas.height);
  // the gold frame draws in around the full screen, then the screen and the frame shrink into the corner together
  const drawIn = Array.from({ length: 8 }, (_, i): Key => ({ box: PIP_FULL, th: th * 2.2 * ease((i + 1) / 8), frame: true }));
  await play(obs, p.id, [...drawIn, ...tween(PIP_FULL, PIP_BOX, th * 2.2, th, 22)]);
}

/** Before cutting back: the live scene grows back to full screen when it's the scene we go back to. */
export async function growPip(obs: Obs, p: { id: number } | null, to: string | null) {
  if (!(p && to && to === cornerSource)) return;
  const th = lineW(obs.info.canvas.height);
  // the screen and its frame grow back together, then the frame thins out before the cut back
  const fade = Array.from({ length: 6 }, (_, i): Key => ({ box: PIP_FULL, th: th * 2.2 * (1 - (i + 1) / 6), frame: i < 5 }));
  await play(obs, p.id, [...tween(PIP_BOX, PIP_FULL, th, th * 2.2, 18), ...fade]);
}

/** Turns the corner on or off while a replay is playing (on: showing `cam`, default what it showed). */
export async function togglePipNow(obs: Obs, on: boolean, cam?: CornerCam) {
  if (on && cam === "casters") cornerSource = CASTERS_CORNER_SOURCE;
  else if (on && cam === "game" && cornerSource === CASTERS_CORNER_SOURCE) cornerSource = REPLAY_PIP_SOURCE;
  const id = on ? await ensureItem(obs) : await item(obs);
  if (id === null) return false;
  if (obs.info.program !== SCENE) return true;
  if (on) {
    await setNow(obs, id, { ...PIP_BOX, x: 1.02 }, true, true);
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
  const all = ((await obs.obs.call("GetSceneItemList", { sceneName: SCENE }).catch(() => null))?.sceneItems ?? []) as unknown as { sceneItemId: number; sourceName: string }[];
  for (const it of all) if (it.sourceName === FRAME_INPUT) await obs.obs.call("SetSceneItemEnabled", { sceneName: SCENE, sceneItemId: it.sceneItemId, sceneItemEnabled: false }).catch(() => {});
}
