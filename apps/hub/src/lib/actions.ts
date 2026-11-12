// Broadcast actions: everything an operator does in the Live tab, as named, typed,
// labelled functions in one place. The dashboard buttons call these, and a future
// admin AI assistant will call the same list:
//   risk "safe"       switching scenes, overlays, replays, mics: runs straight away
//   risk "sensitive"  consequences on air (going live, ending the stream, stopping the
//                     recording): the caller must get an explicit Allow first
// Destructive operations (rebuilding or removing OBS scenes, deleting data) are not
// actions on purpose: they stay manual in the Setup tab.

import type { HubConfig } from "./cameras";
import { SCENE_PREFIX, type Obs } from "./obs";
import { audioPlan } from "./sceneProfiles";
import type { useHubState } from "./state";

type Hub = ReturnType<typeof useHubState>;
export type Risk = "safe" | "sensitive";
export type ActionParam = { name: string; type: "string" | "number" | "boolean"; description: string; optional?: boolean };
export type BroadcastAction = {
  id: string;
  label: string;
  description: string;
  risk: Risk;
  params?: ActionParam[];
  run: (args?: Record<string, unknown>) => Promise<void>;
};

/** The highlights hook's surface the actions need (pages/Highlights.tsx). */
export type ReplayControls = {
  clip: (seconds?: number) => Promise<unknown>;
  instant: (seconds?: number) => Promise<void>;
  playStarred: () => Promise<void>;
  stop: () => void;
};

export const sceneName = (label: string) => (label.startsWith(SCENE_PREFIX) ? label : SCENE_PREFIX + label);
export const sceneLabel = (s: string | null | undefined) => (s?.startsWith(SCENE_PREFIX) ? s.slice(SCENE_PREFIX.length) : s ?? "");
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Mutes/unmutes the scene's audio roles. Unmutes happen before a cut, mutes after it. */
export async function applySceneAudio(obs: Obs, config: HubConfig, label: string, when: "before" | "after" | "both" = "both") {
  if (config.autoAudio === false) return;
  const { on, off } = audioPlan(config, sceneLabel(label), obs.info.audio);
  const call = obs.obs.call.bind(obs.obs);
  if (when !== "after") for (const n of on) await call("SetInputMute", { inputName: n, inputMuted: false }).catch(() => {});
  if (when !== "before") for (const n of off) await call("SetInputMute", { inputName: n, inputMuted: true }).catch(() => {});
}

/** Cuts to a scene with its audio preset: voices come up before the cut, the rest drops after the transition. */
export async function goToScene(obs: Obs, config: HubConfig, label: string) {
  await applySceneAudio(obs, config, label, "before");
  // Our scenes go by their short label ("Game"); the user's own OBS scenes by their full name.
  await obs.obs.call("SetCurrentProgramScene", { sceneName: obs.info.scenes.includes(label) ? label : sceneName(label) });
  await wait(700);
  await applySceneAudio(obs, config, label, "after");
}

export function broadcastActions(ctx: { obs: Obs; hub: Hub; config: HubConfig; replay: ReplayControls }): BroadcastAction[] {
  const { obs, hub, config, replay } = ctx;
  const call = obs.obs.call.bind(obs.obs);
  const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);
  return [
    {
      id: "scene.go", label: "Switch scene", risk: "safe",
      description: "Put a scene on air. Its mics come with it (caster mics, game sound, music).",
      params: [{ name: "scene", type: "string", description: "Scene name, e.g. \"Game\", \"Casters\", \"Break\"" }],
      run: async (a) => goToScene(obs, config, String(a?.scene ?? "")),
    },
    {
      id: "replay.instant", label: "Instant replay", risk: "safe",
      description: "Clip the last N seconds, play it on the Replay scene, then cut back.",
      params: [{ name: "seconds", type: "number", description: "Clip length, 5 to 60", optional: true }],
      run: async (a) => {
        const back = sceneLabel(obs.info.program);
        await applySceneAudio(obs, config, "Replay", "before");
        await replay.instant(a?.seconds as number | undefined);
        if (back) await applySceneAudio(obs, config, back);
      },
    },
    { id: "replay.clip", label: "Save a clip", risk: "safe", description: "Save the last N seconds to the highlights list without playing it.",
      params: [{ name: "seconds", type: "number", description: "Clip length", optional: true }], run: async (a) => { await replay.clip(a?.seconds as number | undefined); } },
    { id: "replay.reel", label: "Play the highlight reel", risk: "safe", description: "Play every starred clip back to back, then cut back.", run: () => replay.playStarred() },
    { id: "replay.stop", label: "Stop the replay", risk: "safe", description: "Stop a playing replay and cut back.", run: async () => replay.stop() },
    {
      id: "score.set", label: "Set the scoreboard score", risk: "safe", description: "Set the games won on the scoreboard overlay.",
      params: [{ name: "a", type: "number", description: "Team A games" }, { name: "b", type: "number", description: "Team B games" }],
      run: async (a) => hub.patch({ scoreboard: { scoreA: num(a?.a, 0), scoreB: num(a?.b, 0) } }),
    },
    {
      id: "lowerthird.show", label: "Show a lower third", risk: "safe", description: "Show a title strip at the bottom; hides itself after N seconds if given.",
      params: [{ name: "title", type: "string", description: "Main line" }, { name: "subtitle", type: "string", description: "Second line", optional: true }, { name: "seconds", type: "number", description: "Auto-hide after", optional: true }],
      run: async (a) => {
        hub.patch({ lowerThird: { title: String(a?.title ?? ""), subtitle: String(a?.subtitle ?? ""), visible: true } });
        const s = num(a?.seconds, 0);
        if (s > 0) setTimeout(() => hub.patch({ lowerThird: { visible: false } }), s * 1000);
      },
    },
    { id: "lowerthird.hide", label: "Hide the lower third", risk: "safe", description: "Hide the lower third.", run: async () => hub.patch({ lowerThird: { visible: false } }) },
    { id: "countdown.start", label: "Start a countdown", risk: "safe", description: "Countdown on Starting Soon, BRB and Break.",
      params: [{ name: "minutes", type: "number", description: "Minutes" }], run: async (a) => hub.patch({ countdown: { endsAt: Date.now() + num(a?.minutes, 5) * 60000 } }) },
    { id: "draft.show", label: "Show a draft on stream", risk: "safe", description: "Point the Draft scene at a draft (link or code from /draft).",
      params: [{ name: "draft", type: "string", description: "Draft link or code" }], run: async (a) => hub.patch({ draft: { id: String(a?.draft ?? "").trim() } }) },
    { id: "audio.mute", label: "Mute or unmute an input", risk: "safe", description: "Mute or unmute one OBS audio input.",
      params: [{ name: "input", type: "string", description: "OBS input name" }, { name: "muted", type: "boolean", description: "true to mute" }],
      run: async (a) => { await call("SetInputMute", { inputName: String(a?.input), inputMuted: !!a?.muted }); } },
    { id: "record.start", label: "Start recording", risk: "safe", description: "Start the OBS recording.", run: async () => { await call("StartRecord"); } },
    { id: "record.stop", label: "Stop recording", risk: "sensitive", description: "Stop the OBS recording.", run: async () => { await call("StopRecord"); } },
    { id: "stream.start", label: "Go live", risk: "sensitive", description: "Start streaming to the platform.", run: async () => { await call("StartStream"); } },
    { id: "stream.stop", label: "End the stream", risk: "sensitive", description: "Stop streaming. Viewers are cut off.", run: async () => { await call("StopStream"); } },
  ];
}
