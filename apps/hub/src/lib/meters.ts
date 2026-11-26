// Live audio levels from OBS (the InputVolumeMeters event, ~20 a second), and "is the mic
// actually working?": a caster mic that's meant to be live on the scene on air but has been
// silent for 30 s (muted by mistake, phone asleep, cable out), or no game sound for 60 s on a
// game scene. The levels live outside React (a module store); components poll it a few times
// a second, so the dashboard doesn't re-render 20 times a second.

import { useEffect, useState } from "react";
import type { HubConfig } from "./cameras";
import type { Obs } from "./obs";
import { inputWanted, roleOf, type AudioRole } from "./sceneProfiles";

/** Below this the input counts as silent (room noise on a live mic is usually -60…-45 dB). */
export const SILENT_DB = -55;
const SILENT_FOR: Partial<Record<AudioRole, number>> = { casters: 30_000, game: 60_000 };

type Level = { db: number; at: number; loudAt: number };
const store = new WeakMap<object, Map<string, Level>>();
const attached = new WeakSet<object>();

const toDb = (mul: number) => (mul > 0 ? 20 * Math.log10(mul) : -100);

/** Starts listening on this OBS connection (once). */
export function attachMeters(obs: Obs) {
  const o = obs.obs as unknown as object;
  if (attached.has(o)) return;
  attached.add(o);
  const levels = new Map<string, Level>();
  store.set(o, levels);
  obs.obs.on("InputVolumeMeters" as any, (d: { inputs: { inputName: string; inputLevelsMul: number[][] }[] }) => {
    const now = Date.now();
    for (const i of d.inputs) {
      // per channel: [magnitude, peak, input peak]; the loudest channel's peak
      const peak = Math.max(-100, ...i.inputLevelsMul.map((c) => toDb(c[1] ?? 0)));
      const prev = levels.get(i.inputName);
      levels.set(i.inputName, { db: peak, at: now, loudAt: peak > SILENT_DB ? now : prev?.loudAt ?? now });
    }
  });
}

/** Latest peak (dB) per input, and when it was last above the silence line. */
export function levelsOf(obs: Obs): Map<string, Level> {
  return store.get(obs.obs as unknown as object) ?? new Map();
}

export type SilentInput = { name: string; role: AudioRole; secs: number; muted: boolean };

/**
 * Inputs that should be heard on the scene on air but have been silent too long. Muted inputs
 * aren't listed (the scene presets mute what isn't wanted); a mic muted by hand on a scene that
 * wants it live is: muted → no meter movement → silent.
 */
export function silentInputs(obs: Obs, config: HubConfig, now = Date.now()): SilentInput[] {
  if (obs.status !== "connected" || !obs.info.program) return [];
  const scene = obs.info.program.replace(/^LOS6 · /, "");
  const levels = levelsOf(obs);
  const out: SilentInput[] = [];
  for (const a of obs.info.audio) {
    const role = roleOf(config, a);
    // live on this scene: its own setting there (always live / always muted), else its role's
    if (role === "none" || !inputWanted(config, scene, a)) continue;
    const limit = SILENT_FOR[role];
    if (!limit) continue;
    // OBS's meters still move on a muted input, so a mute where the scene wants it live is its own problem
    if (a.muted) { out.push({ name: a.name, role, secs: 0, muted: true }); continue; }
    const l = levels.get(a.name);
    if (!l) continue; // OBS sends no meters for inputs not in the scene on air: not our business
    if (now - l.at > 3000) continue;
    const quiet = now - l.loudAt;
    if (quiet >= limit) out.push({ name: a.name, role, secs: Math.round(quiet / 1000), muted: false });
  }
  return out;
}

/** Re-renders every `ms` while mounted (for meters and the silence warning). */
export function useTick(ms: number) {
  const [, set] = useState(0);
  useEffect(() => {
    const t = setInterval(() => set((n) => n + 1), ms);
    return () => clearInterval(t);
  }, [ms]);
}

/** One line per input for Copilot: level and whether it's silent where it should be heard. */
export function levelsText(obs: Obs, config: HubConfig) {
  const levels = levelsOf(obs);
  const silent = silentInputs(obs, config);
  const rows = obs.info.audio
    .map((a) => ({ a, role: roleOf(config, a), l: levels.get(a.name) }))
    .filter((x) => x.role !== "none" || x.l)
    .map(({ a, role, l }) => `${a.name} (${role === "none" ? "untagged" : role})${a.muted ? " muted" : ""}: ${l && Date.now() - l.at < 3000 ? `${Math.round(l.db)} dB peak` : "no level (not in the scene on air)"}`);
  return [
    ...rows,
    silent.length ? `NOT HEARD where it should be: ${silent.map((s) => (s.muted ? `${s.name} is muted` : `${s.name} silent for ${s.secs} s`)).join(", ")}` : "Nothing that should be heard is silent.",
  ].join("\n");
}
