// Keeps the scene on air to its sources: a source that isn't on the scene's list (Live → a scene's settings →
// Sources on this scene) and gets switched on anyway (in OBS, or a stray button) is muted again after a few seconds.
// The wait lets a cut's own fades and the stinger finish first (lib/actions.ts applySceneAudio does those).
import { useEffect, useRef } from "react";
import { sceneLabel } from "./actions";
import type { HubConfig } from "./cameras";
import { SCENE_PREFIX, type Obs } from "./obs";
import { inputWanted } from "./sceneProfiles";

/**
 * Switched off (2026-12-17, at the crew's request): a source you unmute by hand, or add in OBS, stays live. Scene
 * cuts still set the sound from each scene's list (lib/actions.ts applySceneAudio). Set true to bring the guard back.
 */
const GUARD_ON = false;

/** The sources live on the scene on air that shouldn't be (null when nothing is enforced). */
export function strays(obs: Obs, config: HubConfig): string[] {
  if (!GUARD_ON || obs.status !== "connected" || config.autoAudio === false || !obs.info.program?.startsWith(SCENE_PREFIX)) return [];
  const scene = sceneLabel(obs.info.program);
  return obs.info.audio.filter((a) => !a.muted && inputWanted(config, scene, a) === false).map((a) => a.name);
}
/** Whether a source may be switched on for the scene on air (false: it isn't on that scene's list). */
export function allowedNow(obs: Obs, config: HubConfig, input: string) {
  if (!GUARD_ON || obs.status !== "connected" || config.autoAudio === false || !obs.info.program?.startsWith(SCENE_PREFIX)) return true;
  const a = obs.info.audio.find((x) => x.name === input);
  return !a || inputWanted(config, sceneLabel(obs.info.program), a) !== false;
}

export function useSceneGuard(obs: Obs, config: HubConfig) {
  const list = strays(obs, config);
  const key = `${obs.info.program}|${list.join("|")}`;
  const latest = useRef({ obs, config });
  latest.current = { obs, config };
  useEffect(() => {
    if (!list.length) return;
    const t = setTimeout(() => {
      const { obs, config } = latest.current;
      for (const n of strays(obs, config)) obs.obs.call("SetInputMute", { inputName: n, inputMuted: true }).catch(() => {});
    }, 4500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}
