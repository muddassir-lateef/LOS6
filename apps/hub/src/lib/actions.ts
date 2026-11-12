// Broadcast actions: everything an operator does in the Live tab, as named, typed,
// labelled functions in one place. The dashboard buttons call these, and a future
// admin AI assistant will call the same list:
//   risk "safe"       switching scenes, overlays, replays, mics: runs straight away
//   risk "sensitive"  consequences on air (going live, ending the stream, stopping the
//                     recording): the caller must get an explicit Allow first
// Destructive operations (rebuilding or removing OBS scenes, deleting data) are not
// actions on purpose: they stay manual in the Setup tab.

import { supabase } from "./auth";
import type { HubConfig } from "./cameras";
import type { PublishedTeam } from "./publishedTeams";
import { putOnScoreboard, updateSeries, type Poll, type Series } from "./series";
import { TV_PANELS, type HubState } from "./state";
import { SCENE_PREFIX, type Obs } from "./obs";
import { audioPlan } from "./sceneProfiles";
import type { useHubState } from "./state";

type Hub = ReturnType<typeof useHubState>;
export type Risk = "safe" | "sensitive";
export type ActionParam = { name: string; type: "string" | "number" | "boolean"; description: string; optional?: boolean; enum?: string[] };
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

/**
 * The show itself (no OBS needed): series on the scoreboard, polls and predictions,
 * the standings screen, the venue TVs. Copilot gets these next to the OBS actions.
 * Settling a prediction and finishing a series move coins and results: sensitive.
 */
export function showActions(ctx: { hub: Hub; series: Series[]; teams: PublishedTeam[]; polls: Poll[] }): BroadcastAction[] {
  const { hub, series, teams, polls } = ctx;
  const sb = hub.state.scoreboard;
  const findSeries = (code: unknown) => {
    const c = String(code ?? "").trim().toLowerCase();
    const s = series.find((x) => x.code.toLowerCase() === c || x.label.toLowerCase() === c || x.label.toLowerCase() === `match ${c.replace(/^m/, "")}`);
    if (!s) throw new Error(`No series “${code}”. Use a code like M3 or GF.`);
    return s;
  };
  const findPoll = (id: unknown) => {
    const p = polls.find((x) => x.id === id) ?? polls.find((x) => x.question.toLowerCase() === String(id ?? "").toLowerCase());
    if (!p) throw new Error(`No poll “${id}”.`);
    return p;
  };
  const setPoll = async (p: Poll, patch: Partial<Poll>) => {
    const { error } = await supabase.from("polls").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", p.id);
    if (error) throw new Error(error.message);
  };
  const live = () => series.find((x) => x.status === "live");
  return [
    {
      id: "series.scoreboard", label: "Put a series on the scoreboard", risk: "safe",
      description: "Make a series the one on air: fills the scoreboard with its teams, colours and best-of. Any other live series goes back to upcoming with its score kept.",
      params: [{ name: "code", type: "string", description: "Series code, e.g. M3 or GF" }],
      run: async (a) => putOnScoreboard(findSeries(a?.code), series, teams, hub.patch, sb),
    },
    {
      id: "series.finish", label: "Finish the series on air", risk: "sensitive",
      description: "Record the series on air as finished with the scoreboard's score. Standings change.",
      run: async () => {
        const s = live();
        if (!s) throw new Error("No series is on air.");
        await updateSeries(s.id, { status: "done", score_a: sb.scoreA, score_b: sb.scoreB });
      },
    },
    {
      id: "poll.open", label: "Open a poll or prediction", risk: "safe",
      description: "Create a poll (voters earn coins) or a prediction (voters stake coins) and put it on stream.",
      params: [
        { name: "kind", type: "string", description: "poll or predict", enum: ["poll", "predict"] },
        { name: "question", type: "string", description: "The question" },
        { name: "options", type: "string", description: "2 to 6 options separated by |, e.g. \"Team A | Team B\"" },
      ],
      run: async (a) => {
        const options = String(a?.options ?? "").split("|").map((o) => o.trim()).filter(Boolean).slice(0, 6);
        if (options.length < 2) throw new Error("A poll needs at least two options.");
        const { data, error } = await supabase.from("polls")
          .insert({ question: String(a?.question ?? "").trim(), options, kind: a?.kind === "poll" ? "poll" : "predict" }).select("id").single();
        if (error) throw new Error(error.message);
        hub.patch({ show: { poll: data.id } });
      },
    },
    { id: "poll.lock", label: "Lock a poll", risk: "safe", description: "Stop voting (do it when the game starts).",
      params: [{ name: "poll", type: "string", description: "Poll id from the context" }], run: async (a) => setPoll(findPoll(a?.poll), { status: "locked" }) },
    {
      id: "poll.settle", label: "Pay out a prediction", risk: "sensitive",
      description: "Mark the right answer. Closes the poll and pays Indie Coins to the people who called it.",
      params: [{ name: "poll", type: "string", description: "Poll id" }, { name: "answer", type: "string", description: "The option that was right, exactly as written" }],
      run: async (a) => {
        const p = findPoll(a?.poll);
        const i = p.options.findIndex((o) => o.toLowerCase() === String(a?.answer ?? "").trim().toLowerCase());
        if (i < 0) throw new Error(`“${a?.answer}” isn’t one of: ${p.options.join(", ")}`);
        await setPoll(p, { answer: i, status: "closed" });
      },
    },
    { id: "poll.show", label: "Show a poll on stream", risk: "safe", description: "Put a poll in the corner of the stream and on the venue TVs.",
      params: [{ name: "poll", type: "string", description: "Poll id" }], run: async (a) => hub.patch({ show: { poll: findPoll(a?.poll).id } }) },
    { id: "poll.hide", label: "Hide the poll", risk: "safe", description: "Take the poll off the stream.", run: async () => hub.patch({ show: { poll: null } }) },
    { id: "standings.view", label: "Change the Standings screen", risk: "safe", description: "What the Standings scene shows: table, the race to the final, 3D towers, or the Indie Coin leaderboard (results screen).",
      params: [{ name: "view", type: "string", description: "Which view", enum: ["table", "bracket", "towers", "coins"] }],
      run: async (a) => hub.patch({ show: { standingsView: (["table", "bracket", "towers", "coins"].includes(String(a?.view)) ? a?.view : "table") as HubState["show"]["standingsView"] } }) },
    { id: "intro.replay", label: "Replay the versus intro", risk: "safe", description: "Play the Versus scene's team intro again.", run: async () => hub.patch({ show: { introKey: Date.now() } }) },
    { id: "tv.announce", label: "Announce on the venue TVs", risk: "safe", description: "Scroll a message along the bottom of every venue TV. Empty text clears it.",
      params: [{ name: "message", type: "string", description: "Short message, e.g. \"Food is here!\"" }], run: async (a) => hub.patch({ tv: { message: String(a?.message ?? "").slice(0, 200) } }) },
    { id: "tv.pin", label: "Pin a venue TV panel", risk: "safe", description: "Hold one panel on every venue TV, or go back to rotating.",
      params: [{ name: "panel", type: "string", description: "Panel, or none to rotate", enum: [...TV_PANELS, "none"] }],
      run: async (a) => hub.patch({ tv: { pin: (TV_PANELS as readonly string[]).includes(String(a?.panel)) ? (a?.panel as HubState["tv"]["pin"]) : null } }) },
  ];
}
