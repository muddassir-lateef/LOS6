// Broadcast actions: everything an operator does in the Live tab, as named, typed,
// labelled functions in one place. The dashboard buttons call these, and a future
// admin AI assistant will call the same list:
//   risk "safe"       switching scenes, overlays, replays, mics: runs straight away
//   risk "sensitive"  consequences on air (going live, ending the stream, stopping the
//                     recording): the caller must get an explicit Allow first
// Destructive operations (rebuilding or removing OBS scenes, deleting data) are not
// actions on purpose: they stay manual in the Setup tab.

import { mvpTally, openMvpVote } from "./votes";
import { offerUndo } from "./undo";
import { restoreClock } from "./seriesClock";
import { resolveTag } from "./showcase";
import { supabase } from "./auth";
import { MUSIC_INPUT, type HubConfig } from "./cameras";
import type { PublishedTeam } from "./publishedTeams";
import { putOnScoreboard, updateSeries, type Poll, type Series } from "./series";
import { TV_PANELS, type HubState } from "./state";
import { tvControlAction } from "./tvScreens";
import { isStandingsView, SCENE_NAME, sceneOfView, STANDINGS_VIEW_IDS, VIEW_KEYS, VIEW_SCENES, viewInfo, viewsOfScene, type StandingsView, type ViewScene } from "./standingsViews";
import { clampTiming, describeTiming, fit, rangeText, TEXT, TIMING, untilFrom, type TimingKey } from "./limits";
import { SCENE_PREFIX, type Obs } from "./obs";
import { audioPlan, currentSceneName, holdCasters, REPLAY_LABEL, roleOf, sceneFade, sceneTransition, sceneVolume } from "./sceneProfiles";
import { fadeIn, fadeOut, ramp, stopRamp } from "./audioFade";
import { cutTo, setTransitionKind } from "./replayPip";
import type { useHubState } from "./state";

type Hub = ReturnType<typeof useHubState>;
export type Risk = "safe" | "sensitive";
/** min/max: the allowed range (lib/limits.ts); values outside it are pulled back in. */
export type ActionParam = { name: string; type: "string" | "number" | "boolean"; description: string; optional?: boolean; enum?: string[]; min?: number; max?: number };
export type BroadcastAction = {
  id: string;
  label: string;
  description: string;
  risk: Risk;
  params?: ActionParam[];
  /** Plain-words version of the arguments for the Allow card (instead of listing them raw). */
  preview?: (args: Record<string, unknown>) => string;
  /** Resolves with a short note on what happened (for Copilot), or nothing. */
  run: (args?: Record<string, unknown>) => Promise<void | string>;
};

/** The highlights hook's surface the actions need (pages/Highlights.tsx). */
export type ReplayControls = {
  clip: (seconds?: number) => Promise<unknown>;
  instant: (seconds?: number, o?: { slow?: boolean }) => Promise<unknown>;
  /** why a clip of this length can't be taken now (a replay on air or just ended), or null */
  replayBlock?: (seconds: number) => string | null;
  /** the clip length used last (the default) */
  lastLen?: number;
  playStarred: () => Promise<void>;
  /** Plays the latest clip of a game (or the series) once. */
  playLast: (series?: string | null, game?: number | null, o?: { slow?: boolean }) => string;
  /** "½ speed" switch on this dashboard (instant replays default to it). */
  slow?: boolean;
  /** Opens the clip of the day vote; plays the winner. */
  clipVote: () => Promise<string>;
  playClipWinner: () => string;
  /** Loops a game's clips until stopped (game null = draft / between games, "all" = whole series). */
  loop: (series?: string | null, game?: number | null | "all") => string;
  stop: () => void;
  /** "Live game in the corner" during replays: on/off (undoable; moves at once if a replay is playing). */
  setPip?: (on: boolean) => Promise<string>;
  pipOn?: boolean;
  /** The replay corner: the live game, the casters' camera, or off (one corner, so one at a time). */
  setCorner?: (kind: "game" | "casters" | "off") => Promise<string>;
  castersOn?: boolean;
  /** The saved clips (for Copilot's context: how many per game; clips.goodplay tags them). */
  items?: { id: string; created_at: string; label: string | null; series_id: string | null; game: number | null; play_team: number | null; play_player: string | null }[];
  /** Reloads the clips list (after Copilot tagged one). */
  reload?: () => void;
  /** Showcase: one team's (or player's) good plays back to back. */
  showcase?: (who: { team: number } | { player: string }, o?: { loop?: boolean }) => string;
  /** The teams (for naming a showcase). */
  teams?: PublishedTeam[];
};

export const sceneName = (label: string) => (label.startsWith(SCENE_PREFIX) ? label : SCENE_PREFIX + label);
export const sceneLabel = (s: string | null | undefined) => (s?.startsWith(SCENE_PREFIX) ? s.slice(SCENE_PREFIX.length) : s ?? "");
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * A scene's sound (Live → Sound, the scene pane): mutes/unmutes by role and per input, sets the levels
 * given for that scene, and fades over the scene's fade time. "before" (ahead of the cut): what comes up,
 * and level changes on inputs already live. "after" (once the transition has covered the screen): what goes.
 * Fades run on their own (the cut doesn't wait for them).
 */
export async function applySceneAudio(obs: Obs, config: HubConfig, label: string, when: "before" | "after" | "both" = "both") {
  if (config.autoAudio === false) return;
  const scene = sceneLabel(label);
  const { on, off } = audioPlan(config, scene, obs.info.audio);
  const call = obs.obs.call.bind(obs.obs);
  const fade = sceneFade(config, scene);
  const level = (n: string) => obs.info.audio.find((a) => a.name === n)?.volumeDb ?? 0;
  if (when !== "after") {
    for (const n of on) {
      const to = sceneVolume(config, scene, n) ?? level(n);
      if (fade > 0) void fadeIn(obs, n, to, fade);
      else {
        stopRamp(n);
        if (sceneVolume(config, scene, n) !== undefined) await call("SetInputVolume", { inputName: n, inputVolumeDb: to }).catch(() => {});
        await call("SetInputMute", { inputName: n, inputMuted: false }).catch(() => {});
      }
    }
    // inputs already live that this scene wants at another level
    for (const a of obs.info.audio) {
      const to = sceneVolume(config, scene, a.name);
      if (to === undefined || a.muted || on.includes(a.name) || off.includes(a.name) || Math.abs(a.volumeDb - to) < 0.25) continue;
      // the music glides to its new level (down under a game, back up after) even when the scene has no fade
      const glide = fade > 0 ? fade : a.name === MUSIC_INPUT ? 1200 : 0;
      if (glide > 0) void ramp(obs, a.name, a.volumeDb, to, glide);
      else { stopRamp(a.name); await call("SetInputVolume", { inputName: a.name, inputVolumeDb: to }).catch(() => {}); }
    }
  }
  if (when !== "before") {
    for (const n of off) {
      if (fade > 0) void fadeOut(obs, n, level(n), fade);
      else { stopRamp(n); await call("SetInputMute", { inputName: n, inputMuted: true }).catch(() => {}); }
    }
  }
}

/**
 * The casters' mute (phone remote "Mute casters", the dashboard's "Casters muted" pill): mutes every
 * caster mic now and holds them muted through scene cuts; unmuting brings them back as the scene on
 * air wants (its audio preset). Returns how many mics it changed.
 */
export async function setCastersMuted(obs: Obs, hub: Hub, config: HubConfig, on: boolean) {
  holdCasters(on);
  hub.patch({ show: { castersMuted: on } });
  const mics = obs.info.audio.filter((a) => roleOf(config, a) === "casters");
  if (on || config.autoAudio === false) {
    for (const a of mics) await obs.obs.call("SetInputMute", { inputName: a.name, inputMuted: on }).catch(() => {});
  } else {
    await applySceneAudio(obs, config, sceneLabel(obs.info.program), "before");
  }
  return mics.length;
}

/**
 * Puts a scene on air with its sound and its transition (Live → Sound): voices come up before the cut, the
 * rest drops once the transition has covered the screen. Into or out of the Replay scene it's always a plain
 * cut (the replays' own way, lib/replayPip.ts cutTo); otherwise the scene's transition, the LOS6 Stinger
 * unless set otherwise.
 */
export async function goToScene(obs: Obs, config: HubConfig, asked: string) {
  // a renamed scene: the new name, unless this OBS still has the old one (not rebuilt yet)
  const renamed = currentSceneName(asked);
  const label = obs.info.scenes.some((s) => sceneLabel(s) === renamed || s === renamed) ? renamed : obs.info.scenes.some((s) => sceneLabel(s) === asked) ? asked : renamed;
  await applySceneAudio(obs, config, label, "before");
  // Our scenes go by their short label ("Game"); the user's own OBS scenes by their full name.
  const target = obs.info.scenes.includes(label) ? label : sceneName(label);
  const replay = sceneLabel(target) === REPLAY_LABEL || sceneLabel(obs.info.program) === REPLAY_LABEL;
  const how = replay ? "cut" : sceneTransition(config, sceneLabel(target));
  if (how === "cut") await cutTo(obs, target);
  else {
    await setTransitionKind(obs, how);
    await obs.obs.call("SetCurrentProgramScene", { sceneName: target });
  }
  await wait(how === "cut" ? 150 : 700);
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
      description: "Clip the last N seconds, play it on the Replay scene, then cut back. slow = half speed (slow motion); empty = the dashboard's ½ speed switch.",
      params: [
        { name: "seconds", type: "number", description: "Clip length", optional: true, min: TIMING.replaySecs.min, max: TIMING.replaySecs.max },
        { name: "slow", type: "boolean", description: "true = half speed (slow motion)", optional: true },
      ],
      run: async (a) => {
        const why = replay.replayBlock?.(a?.seconds === undefined ? replay.lastLen ?? 20 : clampTiming("replaySecs", a.seconds));
        if (why) throw new Error(why);
        const back = sceneLabel(obs.info.program);
        await applySceneAudio(obs, config, "Replay", "before");
        await replay.instant(a?.seconds === undefined ? undefined : clampTiming("replaySecs", a.seconds), a?.slow === undefined || a?.slow === "" ? {} : { slow: a.slow === true || a.slow === "true" });
        if (back) await applySceneAudio(obs, config, back);
      },
    },
    { id: "replay.clip", label: "Save a clip", risk: "safe", description: "Save the last N seconds to the highlights list without playing it.",
      params: [{ name: "seconds", type: "number", description: "Clip length", optional: true, min: TIMING.replaySecs.min, max: TIMING.replaySecs.max }],
      run: async (a) => {
        const why = replay.replayBlock?.(a?.seconds === undefined ? replay.lastLen ?? 20 : clampTiming("replaySecs", a.seconds));
        if (why) throw new Error(why);
        await replay.clip(a?.seconds === undefined ? undefined : clampTiming("replaySecs", a.seconds));
      } },
    { id: "replay.reel", label: "Play the highlight reel", risk: "safe", description: "Play every starred clip back to back, then cut back.", run: () => replay.playStarred() },
    { id: "replay.loop", label: "Loop a game's highlights", risk: "safe",
      description: "Play the clips of one game over and over on the Replay scene until stopped (replay.stop) or someone cuts to another scene. Clips are tagged with the game that was running when they were saved.",
      params: [
        { name: "series", type: "string", description: "Series code, e.g. M3. Empty = the one on air", optional: true },
        { name: "game", type: "string", description: "Game number, \"between\" for the draft and between games, or \"all\" for the whole series (default)", optional: true },
      ],
      run: async (a) => {
        const g = String(a?.game ?? "all").trim().toLowerCase();
        const game = g === "" || g === "all" ? "all" : /^(between|draft|none|0)$/.test(g) ? null : Number(g.replace(/\D/g, ""));
        if (typeof game === "number" && !(game >= 1 && game <= 7)) throw new Error(`“${a?.game}” isn’t a game number.`);
        await applySceneAudio(obs, config, "Replay", "before");
        return replay.loop(a?.series ? String(a.series) : null, game);
      } },
    { id: "replay.showcase", label: "Play a team's or player's showcase", risk: "safe",
      description: "Every clip tagged as a good play by one team (its players' plays too) or by one player, oldest first, on the Replay scene with \"Showcase · <name>\" on the badge. loop=true plays them over and over until replay.stop.",
      params: [
        { name: "team", type: "string", description: "Team name (or its first word); empty with a player", optional: true },
        { name: "player", type: "string", description: "Player name: only their own good plays", optional: true },
        { name: "loop", type: "boolean", description: "Loop until stopped", optional: true },
      ],
      run: async (a) => {
        if (!replay.showcase) throw new Error("Showcase isn't available here.");
        const tag = resolveTag(replay.teams ?? [], String(a?.team ?? ""), String(a?.player ?? ""));
        if (!tag) throw new Error("Say which team or player.");
        await applySceneAudio(obs, config, "Replay", "before");
        return replay.showcase(tag.player ? { player: tag.player } : { team: tag.team }, { loop: a?.loop === true || a?.loop === "true" });
      } },
    { id: "replay.last", label: "Play the last clip of a game", risk: "safe",
      description: "Play the most recent saved clip of a game (or of the series) once on the Replay scene, then cut back. For automations: when a game ends, show its last big moment.",
      params: [
        { name: "series", type: "string", description: "Series code, e.g. M3. Empty = the one on air", optional: true },
        { name: "game", type: "number", description: "Game number. Empty = the latest clip of the series", optional: true, min: 1, max: 7 },
        { name: "slow", type: "boolean", description: "true = half speed (slow motion)", optional: true },
      ],
      run: async (a) => {
        await applySceneAudio(obs, config, "Replay", "before");
        return replay.playLast(a?.series ? String(a.series) : null, a?.game === undefined || a?.game === "" ? null : Number(a.game), { slow: a?.slow === true || a?.slow === "true" });
      } },
    { id: "clips.vote", label: "Open the clip of the day vote", risk: "safe",
      description: "Turn today's starred clips (up to 6) into a spectator poll and put it on stream. Voting earns Indy Coins. Can be undone.",
      run: async () => replay.clipVote() },
    { id: "clips.winner", label: "Play the clip of the day", risk: "safe",
      description: "Play the clip with the most votes in the latest clip of the day vote on the Replay scene, then cut back.",
      run: async () => { await applySceneAudio(obs, config, "Replay", "before"); return replay.playClipWinner(); } },
    { id: "replay.stop", label: "Stop the replay", risk: "safe", description: "Stop a playing replay and cut back.", run: async () => replay.stop() },
    { id: "replay.corner", label: "Live game in the corner (replays)", risk: "safe",
      description: `While a replay, reel or loop plays, the top-right corner of the Replay scene shows the live game (it shrinks there after the cut and grows back before cutting back) or, instead, the casters' camera. One corner, so one of the two. Now: ${replay.castersOn ? "casters camera" : replay.pipOn === false ? "off" : "live game"}. Changes at once if a replay is playing; can be undone.`,
      params: [
        { name: "on", type: "boolean", description: "true = something in the corner, false = the clip alone" },
        { name: "show", type: "string", description: "\"game\" (default) = the live game, \"casters\" = the casters' camera", optional: true },
      ],
      run: async (a) => {
        const on = a?.on === true || a?.on === "true";
        const casters = /cast/i.test(String(a?.show ?? ""));
        if (replay.setCorner) return replay.setCorner(!on ? "off" : casters ? "casters" : "game");
        if (!replay.setPip) throw new Error("Not available on this dashboard.");
        return replay.setPip(on);
      } },
    {
      id: "lowerthird.show", label: "Show a lower third", risk: "safe",
      description: `Show a title strip at the bottom. It hides itself after the crew's lower-third time unless seconds is given (0 = until hidden). Title up to ${TEXT.lowerThirdTitle} characters, subtitle up to ${TEXT.lowerThirdSub}.`,
      params: [
        { name: "title", type: "string", description: "Main line" }, { name: "subtitle", type: "string", description: "Second line", optional: true },
        { name: "seconds", type: "number", description: "Hide after (0 = until hidden)", optional: true, min: 0, max: TIMING.lowerThirdSecs.max },
      ],
      run: async (a) => {
        const secs = clampTiming("lowerThirdSecs", a?.seconds ?? hub.state.timing.lowerThirdSecs);
        const title = fit(a?.title, TEXT.lowerThirdTitle), subtitle = fit(a?.subtitle, TEXT.lowerThirdSub);
        hub.patch({ lowerThird: { title, subtitle, visible: true, until: untilFrom(secs) } });
        return `Lower third "${title}" on screen, ${secs ? `hides after ${secs} s` : "until hidden"}.${String(a?.title ?? "").length > TEXT.lowerThirdTitle ? " (Title was shortened to fit.)" : ""}`;
      },
    },
    { id: "lowerthird.hide", label: "Hide the lower third", risk: "safe", description: "Hide the lower third.", run: async () => hub.patch({ lowerThird: { visible: false, until: null } }) },
    { id: "countdown.start", label: "Start a countdown", risk: "safe", description: "Countdown on Starting Soon, BRB and Break.",
      params: [{ name: "minutes", type: "number", description: "Minutes", min: TIMING.countdownMins.min, max: TIMING.countdownMins.max }],
      run: async (a) => { const m = clampTiming("countdownMins", num(a?.minutes, hub.state.timing.countdownMins)); hub.patch({ countdown: { endsAt: Date.now() + m * 60000 } }); return `Countdown running: ${m} min.`; } },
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
  /** Changes a poll and offers an undo that puts the changed fields back (payouts follow the answer). */
  const setPoll = async (p: Poll, patch: Partial<Poll>, text: string) => {
    const before = Object.fromEntries(Object.keys(patch).map((k) => [k, (p as Record<string, unknown>)[k] ?? null]));
    const { error } = await supabase.from("polls").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", p.id);
    if (error) throw new Error(error.message);
    offerUndo(`${text}`, async () => {
      const r = await supabase.from("polls").update({ ...before, updated_at: new Date().toISOString() }).eq("id", p.id);
      if (r.error) throw new Error(r.error.message);
    });
  };
  const live = () => series.find((x) => x.status === "live");
  return [
    {
      id: "series.scoreboard", label: "Put a series on the scoreboard", risk: "safe",
      description: "Make a series the one on air: fills the scoreboard with its teams, colours and best-of. Any other live series goes back to upcoming with its score kept.",
      params: [{ name: "code", type: "string", description: "Series code, e.g. M3 or GF" }],
      run: async (a) => {
        const s = findSeries(a?.code);
        const before = { status: s.status, team_a: s.team_a, team_b: s.team_b }, prevLive = live(), prevSb = { ...sb };
        await putOnScoreboard(s, series, teams, hub.patch, sb);
        offerUndo(`${s.label} put on the scoreboard`, async () => {
          await updateSeries(s.id, before);
          if (prevLive && prevLive.id !== s.id) await updateSeries(prevLive.id, { status: "live" });
          hub.patch({ scoreboard: prevSb });
        });
        return `${s.label} is now on air: the scoreboard shows its teams, Bo${s.best_of}, score ${s.score_a}-${s.score_b}.`;
      },
    },
    {
      id: "poll.open", label: "Open a poll or prediction", risk: "safe",
      description: "Create a poll (voters earn coins) or a prediction (voters stake coins) and put it on stream.",
      params: [
        { name: "kind", type: "string", description: "poll or predict", enum: ["poll", "predict"] },
        { name: "question", type: "string", description: `The question, up to ${TEXT.pollQuestion} characters` },
        { name: "options", type: "string", description: `2 to ${TEXT.pollOptions} options separated by |, each up to ${TEXT.pollOption} characters, e.g. \"Team A | Team B\"` },
        { name: "voteSeconds", type: "number", description: "Voting closes after this many seconds (0 = until locked). Default: the crew's setting.", optional: true, min: 0, max: TIMING.voteSecs.max },
        { name: "showSeconds", type: "number", description: "Leaves the stream after this many seconds (0 = until hidden). Default: the crew's setting.", optional: true, min: 0, max: TIMING.pollSecs.max },
        { name: "series", type: "string", description: "Predictions: the series it is about (code, e.g. M3). Empty = the one on air", optional: true },
        { name: "game", type: "number", description: "Predictions: the game it is about. Then recording that game's result pays out exactly this prediction, and a second one for the same game isn't opened", optional: true, min: 1, max: 7 },
      ],
      run: async (a) => {
        const options = String(a?.options ?? "").split("|").map((o) => fit(o, TEXT.pollOption)).filter(Boolean).slice(0, TEXT.pollOptions);
        if (options.length < 2) throw new Error("A poll needs at least two options.");
        const question = fit(a?.question, TEXT.pollQuestion);
        const vote = clampTiming("voteSecs", a?.voteSeconds ?? hub.state.timing.voteSecs);
        const show = clampTiming("pollSecs", a?.showSeconds ?? hub.state.timing.pollSecs);
        const kind = a?.kind === "poll" ? "poll" : "predict";
        // a prediction about one game: tied to its series and game number (migration 0059)
        const game = kind === "predict" && a?.game !== undefined && a?.game !== "" ? Number(a.game) : null;
        let link: { series_id: string; game: number } | null = null;
        if (game !== null) {
          const s = a?.series ? findSeries(a.series) : live();
          if (!s) throw new Error("Say which series the prediction is about (e.g. M3).");
          if (!Number.isInteger(game) || game < 1 || game > s.best_of) throw new Error(`${s.label} is a Bo${s.best_of}: the game must be 1 to ${s.best_of}.`);
          const { data: have } = await supabase.from("polls").select("id, question").eq("kind", "predict").eq("series_id", s.id).eq("game", game).is("answer", null).limit(1);
          if (have?.length) return `${s.label} game ${game} already has a prediction ("${have[0].question}"), so no second one was opened.`;
          link = { series_id: s.id, game };
        }
        // the database starts the voting window on its own clock (migration 0050)
        const { data, error } = await supabase.from("polls").insert({ question, options, kind, vote_secs: vote > 0 ? vote : null, ...(link ?? {}) }).select("id").single();
        if (error) throw new Error(error.message);
        const wasShown = { poll: hub.state.show.poll, pollUntil: hub.state.show.pollUntil };
        hub.patch({ show: { poll: data.id, pollUntil: untilFrom(show) } });
        offerUndo(`Poll “${question}” opened`, async () => {
          hub.patch({ show: wasShown });
          const r = await supabase.from("polls").delete().eq("id", data.id);
          if (r.error) throw new Error(r.error.message);
        });
        return `Opened ${kind === "poll" ? "poll" : "prediction"} "${question}" (id ${data.id}) and put it on stream and the venue TVs (replacing any poll showing). Voting: ${describeTiming("voteSecs", vote)}. On stream: ${describeTiming("pollSecs", show)}.`;
      },
    },
    { id: "poll.lock", label: "Lock a poll", risk: "safe", description: "Stop voting (do it when the game starts).",
      params: [{ name: "poll", type: "string", description: "Poll id from the context" }],
      run: async (a) => { const p = findPoll(a?.poll); await setPoll(p, { status: "locked" }, `Votes locked on “${p.question}”`); return `Locked "${p.question}". Votes are frozen; it stays on stream.`; } },
    {
      id: "poll.settle", label: "Pay out a prediction", risk: "sensitive",
      description: "Mark the right answer. Closes the poll and pays Indy Coins to the people who called it.",
      params: [{ name: "poll", type: "string", description: "Poll id" }, { name: "answer", type: "string", description: "The option that was right, exactly as written" }],
      run: async (a) => {
        const p = findPoll(a?.poll);
        const i = p.options.findIndex((o) => o.toLowerCase() === String(a?.answer ?? "").trim().toLowerCase());
        if (i < 0) throw new Error(`“${a?.answer}” isn’t one of: ${p.options.join(", ")}`);
        await setPoll(p, { answer: i, status: "closed" }, `“${p.options[i]}” marked right on “${p.question}”`);
        return `Settled "${p.question}": ${p.options[i]} was right. Coins paid out; the overlay shows the winners.`;
      },
    },
    { id: "poll.show", label: "Show a poll on stream", risk: "safe", description: "Put a poll in the corner of the stream and on the venue TVs.",
      params: [{ name: "poll", type: "string", description: "Poll id" }, { name: "seconds", type: "number", description: "Leaves the stream after this many seconds (0 = until hidden). Default: the crew's setting.", optional: true, min: 0, max: TIMING.pollSecs.max }],
      run: async (a) => {
        const p = findPoll(a?.poll);
        const show = clampTiming("pollSecs", a?.seconds ?? hub.state.timing.pollSecs);
        hub.patch({ show: { poll: p.id, pollUntil: untilFrom(show) } });
        return `"${p.question}" is on stream and the venue TVs: ${describeTiming("pollSecs", show)}.`;
      } },
    { id: "mvp.open", label: "Open a series MVP vote", risk: "safe",
      description: "Spectators pick the MVP of a series from its six players (a poll on stream; voting earns Indy Coins). One per series. Can be undone.",
      params: [{ name: "series", type: "string", description: "Series code, e.g. M3. Empty = the one on air, else the last finished one", optional: true }],
      run: async (a) => {
        const s = a?.series ? findSeries(a.series) : live() ?? [...series].filter((x) => x.status === "done").sort((x, y) => y.position - x.position)[0];
        if (!s) throw new Error("Say which series (e.g. M3).");
        return openMvpVote(hub, s, series, teams);
      } },
    { id: "mvp.read", label: "Series and tournament MVPs", risk: "safe",
      description: "Each series' MVP from the spectator votes, and the tournament MVP ranking (most series MVP titles, then most votes). Read-only.",
      run: async () => {
        const t = mvpTally(polls, series);
        if (!t.perSeries.length) return "No MVP votes yet.";
        return `Series MVPs: ${t.perSeries.map((x) => `${x.series.code} ${x.player} (${x.votes}/${x.total} votes)`).join("; ")}.\nTournament MVP race: ${t.ranking.slice(0, 6).map((r, i) => `${i + 1}. ${r.player}: ${r.titles} title${r.titles === 1 ? "" : "s"}, ${r.votes} votes`).join("; ")}.`;
      } },
    { id: "casters.cue", label: "Send the casters a cue", risk: "safe",
      description: "Show a short message on the casters' tablet page (/casters), e.g. \"30 seconds to break\", \"Go to replay\", \"Wrap up\". Empty text clears it. Can be undone.",
      params: [{ name: "text", type: "string", description: "Up to 80 characters; empty = clear", optional: true }],
      run: async (a) => {
        const text = fit(a?.text, 80);
        const was = { ...hub.state.cue };
        hub.patch({ cue: { text, at: text ? Date.now() : null } });
        offerUndo(text ? `Caster cue “${text}”` : "Caster cue cleared", () => hub.patch({ cue: was }));
        return text ? `The casters see: “${text}”.` : "Caster cue cleared.";
      } },
    { id: "poll.hide", label: "Hide the poll", risk: "safe", description: "Take the poll off the stream.", run: async () => { hub.patch({ show: { poll: null, pollUntil: null } }); return "No poll on stream now."; } },
    { id: "overlay.look", label: "Switch the overlay look", risk: "safe", description: "The overlays' look for every scene: v1 the painted Lahore backgrounds (the original), v2 the AI video backgrounds.",
      params: [{ name: "look", type: "string", description: "Which look", enum: ["v1", "v2"] }],
      run: async (a) => {
        const was = hub.state.show.look === "v2" ? "v2" : "v1";
        const look = a?.look === "v2" ? "v2" : "v1";
        hub.patch({ show: { look } });
        offerUndo(`Overlay look ${look}`, () => hub.patch({ show: { look: was } }));
        return `Overlays now use look ${look}.`;
      } },
    { id: "tv.announce", label: "Announce on the venue TVs", risk: "safe", description: "Scroll a message along the bottom of every venue TV. Empty text clears it.",
      params: [{ name: "message", type: "string", description: `Short message, up to ${TEXT.tvMessage} characters, e.g. \"Food is here!\"` }], run: async (a) => hub.patch({ tv: { message: fit(a?.message, TEXT.tvMessage) } }) },
    { id: "tv.pin", label: "Pin a venue TV panel", risk: "safe", description: "Hold one panel on every venue TV, or go back to rotating.",
      params: [{ name: "panel", type: "string", description: "Panel, or none to rotate", enum: [...TV_PANELS, "none"] }],
      run: async (a) => hub.patch({ tv: { pin: (TV_PANELS as readonly string[]).includes(String(a?.panel)) ? (a?.panel as HubState["tv"]["pin"]) : null } }) },
    tvControlAction(hub, offerUndo),
    { id: "standings.view", label: "Change the Standings, Teams, Coins, Scouting or Fantasy screen", risk: "safe",
      description: "What the Standings, Teams, Coins, Scouting and Fantasy scenes show, and their rotations. Standings views: " + viewsOfScene("standings").map((v) => `${v.id} (${v.label}: ${v.hint})`).join("; ")
        + ". Teams scene views (its own OBS scene, Teams): " + viewsOfScene("teams").map((v) => `${v.id} (${v.label}: ${v.hint})`).join("; ")
        + ". Coins scene views (its own OBS scene, Coins: Indy Coins): " + viewsOfScene("coins").map((v) => `${v.id} (${v.label}: ${v.hint})`).join("; ")
        + ". Scouting scene views (its own OBS scene, Scouting: the Crowd Scouting Report): " + viewsOfScene("scout").map((v) => `${v.id} (${v.label}: ${v.hint})`).join("; ")
        + ". Fantasy scene views (its own OBS scene, Fantasy: the fantasy league My Team): " + viewsOfScene("fantasy").map((v) => `${v.id} (${v.label}: ${v.hint})`).join("; ")
        + ". A view goes to its own scene. team: whose Team profile (a team name, or 'auto' = side A of the set on air or next). rotate on/off (scene standings, teams, coins, scout or fantasy; default: the scene of the views given, else standings) plays the views listed in views (comma separated ids, all of one scene) in turn, each for secs seconds; choosing a view stops that scene's rotation on it. "
        + `Now: Standings ${hub.state.show.standingsCycle.on ? `rotating ${hub.state.show.standingsCycle.views.join(", ")} every ${hub.state.show.standingsCycle.secs} s` : `showing ${hub.state.show.standingsView}`}; Teams ${hub.state.show.teamsCycle.on ? `rotating ${hub.state.show.teamsCycle.views.join(", ")}` : `showing ${hub.state.show.teamsView}`}; ${(["coins", "scout", "fantasy"] as const).map((sc) => { const c = hub.state.show[VIEW_KEYS[sc].cycle]; return `${SCENE_NAME[sc]} ${c?.on ? `rotating ${c.views.join(", ")}` : `showing ${hub.state.show[VIEW_KEYS[sc].view]}`}`; }).join("; ")}.`,
      params: [
        { name: "view", type: "string", description: "Which view", enum: STANDINGS_VIEW_IDS, optional: true },
        { name: "team", type: "string", description: "Team profile: a team name, or auto", optional: true },
        { name: "rotate", type: "string", description: "Rotation on or off", enum: ["on", "off"], optional: true },
        { name: "scene", type: "string", description: "Which scene's rotation", enum: VIEW_SCENES, optional: true },
        { name: "views", type: "string", description: "Rotation: view ids of one scene, comma separated (at least two)", optional: true },
        { name: "secs", type: "number", description: "Rotation: seconds per view", optional: true, min: 5, max: 120 },
      ],
      run: async (a) => {
        const show = hub.state.show;
        const was = { standingsView: show.standingsView, standingsTeam: show.standingsTeam, standingsCycle: show.standingsCycle, teamsView: show.teamsView, teamsCycle: show.teamsCycle, fantasyView: show.fantasyView, fantasyCycle: show.fantasyCycle, coinsView: show.coinsView, coinsCycle: show.coinsCycle, scoutView: show.scoutView, scoutCycle: show.scoutCycle };
        const next: Partial<HubState["show"]> = {};
        const list = a?.views !== undefined && a?.views !== "" ? String(a.views).split(/[,\s]+/).filter(Boolean) : null;
        const bad = (list ?? []).filter((x) => !isStandingsView(x));
        if (bad.length) throw new Error(`Unknown view${bad.length === 1 ? "" : "s"}: ${bad.join(", ")}. Views: ${STANDINGS_VIEW_IDS.join(", ")}.`);
        if (a?.view !== undefined && a?.view !== "" && !isStandingsView(a.view)) throw new Error(`No view "${a.view}". Views: ${STANDINGS_VIEW_IDS.join(", ")}.`);
        const view = isStandingsView(a?.view) ? a.view : null;
        // which scene: as asked, else the views', else the chosen view's, else Standings
        const scene: ViewScene = VIEW_SCENES.includes(a?.scene as ViewScene) ? (a?.scene as ViewScene) : list?.length ? sceneOfView(list[0] as StandingsView) : view ? sceneOfView(view) : "standings";
        if (list && list.some((x) => sceneOfView(x as StandingsView) !== scene)) throw new Error(`A rotation plays views of one scene. ${SCENE_NAME[scene]}: ${viewsOfScene(scene).map((v) => v.id).join(", ")}.`);
        const cKey = VIEW_KEYS[scene].cycle;
        const cycle = { ...show[cKey] };
        if (view) {
          (next as Record<string, unknown>)[VIEW_KEYS[sceneOfView(view)].view] = view;
          if (a?.rotate === undefined && sceneOfView(view) === scene) cycle.on = false; // a chosen view shows now
        }
        if (a?.team !== undefined && a?.team !== "") {
          const q = String(a.team).trim().toLowerCase();
          if (q === "auto") next.standingsTeam = null;
          else {
            const i = ctx.teams.findIndex((t) => t.name.toLowerCase() === q) >= 0 ? ctx.teams.findIndex((t) => t.name.toLowerCase() === q) : ctx.teams.findIndex((t) => t.name.toLowerCase().includes(q));
            if (i < 0) throw new Error(`No team "${a.team}". Teams: ${ctx.teams.map((t) => t.name).join(", ")}.`);
            next.standingsTeam = i;
          }
        }
        if (list) cycle.views = list as StandingsView[];
        if (a?.secs !== undefined) cycle.secs = Math.max(5, Math.min(120, Math.round(Number(a.secs)) || 20));
        if (a?.rotate === "on") { if (cycle.views.length < 2) throw new Error(`The rotation needs at least two views (views=${viewsOfScene(scene).slice(0, 3).map((v) => v.id).join(",")},...).`); cycle.on = true; }
        if (a?.rotate === "off") cycle.on = false;
        next[cKey] = cycle;
        hub.patch({ show: next });
        offerUndo(`${SCENE_NAME[scene]} screen`, () => hub.patch({ show: was }));
        const team = next.standingsTeam !== undefined ? (next.standingsTeam === null ? " (team profile: the set on air)" : ` (team profile: ${ctx.teams[next.standingsTeam]?.name})`) : "";
        const showing = view ?? (show[VIEW_KEYS[scene].view] as StandingsView);
        return cycle.on ? `${SCENE_NAME[scene]} rotates ${cycle.views.map((v) => viewInfo(v).label).join(", ")}, ${cycle.secs} s each${team}.` : `${SCENE_NAME[sceneOfView(showing)]} shows ${viewInfo(showing).label}${team}.`;
      } },
    {
      id: "timing.set", label: "Change a timing", risk: "safe",
      description: "Change one of the crew's timing settings. Values outside the allowed range are pulled back into it. Ranges: "
        + (Object.keys(TIMING) as TimingKey[]).map((k) => `${k} (${TIMING[k].label}): ${rangeText(k)}`).join("; ") + ".",
      params: [
        { name: "setting", type: "string", description: "Which timing", enum: Object.keys(TIMING) },
        { name: "value", type: "number", description: "New value in that setting's unit" },
      ],
      run: async (a) => {
        const k = String(a?.setting) as TimingKey;
        if (!(k in TIMING)) throw new Error(`Unknown timing “${a?.setting}”. One of: ${Object.keys(TIMING).join(", ")}`);
        const v = clampTiming(k, a?.value);
        hub.patch({ timing: { [k]: v } });
        const asked = Number(a?.value);
        return `${TIMING[k].label}: ${describeTiming(k, v)}.${asked !== v ? ` (Asked for ${a?.value}; the allowed range is ${rangeText(k)}.)` : ""}`;
      },
    },
    { id: "champion.reveal", label: "Play the champions reveal", risk: "safe", description: "Play the trophy reveal on the Champions scene for the Grand Final winner. Cut to the Champions scene to show it.",
      run: async () => { hub.patch({ show: { champion: null, trophyKey: Date.now() } }); return "Champions reveal playing on the Champions scene (Grand Final winner)."; } },
    { id: "intro.replay", label: "Replay the versus intro", risk: "safe", description: "Play the Versus scene's team intro again.", run: async () => hub.patch({ show: { introKey: Date.now() } }) },
  ];
}
