// Fading OBS inputs up and down (Live → Sound: a scene's fade), one ramp per input at a time: a new
// ramp on an input cancels the one still running on it. Volumes are in dB; -60 counts as silent.
import type { Obs } from "./obs";

const SILENT = -60;
const STEP_MS = 50;
const gen = new Map<string, number>();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Ramp an input's volume from `from` to `to` dB over `ms`. Resolves false if a newer ramp took over. */
export async function ramp(obs: Obs, input: string, from: number, to: number, ms: number): Promise<boolean> {
  const my = (gen.get(input) ?? 0) + 1;
  gen.set(input, my);
  const call = obs.obs.call.bind(obs.obs);
  const steps = Math.max(1, Math.round(ms / STEP_MS));
  for (let i = 1; i <= steps; i++) {
    if (gen.get(input) !== my) return false;
    const db = from + ((to - from) * i) / steps;
    await call("SetInputVolume", { inputName: input, inputVolumeDb: Math.max(-100, db) }).catch(() => {});
    if (i < steps) await sleep(STEP_MS);
  }
  return gen.get(input) === my;
}

/** Cancel any ramp running on an input (an instant change is about to happen). */
export const stopRamp = (input: string) => gen.set(input, (gen.get(input) ?? 0) + 1);

/** Unmute an input, rising from silence to `to` dB over `ms`. */
export async function fadeIn(obs: Obs, input: string, to: number, ms: number) {
  const call = obs.obs.call.bind(obs.obs);
  stopRamp(input);
  await call("SetInputVolume", { inputName: input, inputVolumeDb: SILENT }).catch(() => {});
  await call("SetInputMute", { inputName: input, inputMuted: false }).catch(() => {});
  await ramp(obs, input, SILENT, to, ms);
}

/** Fade an input down to silence over `ms`, mute it, then put its fader back where it was (so it comes back at that level). */
export async function fadeOut(obs: Obs, input: string, from: number, ms: number) {
  const call = obs.obs.call.bind(obs.obs);
  if (!(await ramp(obs, input, from, SILENT, ms))) return; // a newer change on it (e.g. the next cut brings it back)
  await call("SetInputMute", { inputName: input, inputMuted: true }).catch(() => {});
  await call("SetInputVolume", { inputName: input, inputVolumeDb: from }).catch(() => {});
}
