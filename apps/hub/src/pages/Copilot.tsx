// Dashboard → Copilot: the crew's AI assistant, a sidebar on every dashboard tab.
// Tell it what to do ("put M3 on the scoreboard and open a who-wins prediction");
// it calls the same named actions the buttons use (lib/actions.ts):
//   safe       runs straight away and shows a tick
//   sensitive  waits for Allow / Deny here first
//   anything destructive isn't an action at all, so it can't be asked for
// Every action and its outcome goes to assistant_log.

import { loginPassActions } from "../lib/loginPass";
import { communityActions } from "../lib/communityAdmin";
import { intelActions } from "../lib/intelData";
import { noteActions } from "../lib/gameNotes";
import { sceneAudioActions } from "../lib/sceneAudioActions";
import { showMatchActions } from "../lib/showMatchActions";
import { clipActions } from "../lib/showcase";
import { featureOn, toolOn } from "../lib/features";
import { useReadyChecks } from "../components/ReadyCheck";
import { photoActions, type Photo } from "../lib/photos";
import { healthNow, healthText } from "../lib/streamHealth";
import { levelsText } from "../lib/meters";
import { nextStep, nextText } from "../lib/nextStep";
import { buildEventRecap, buildRecap, eventRecapText, recapText } from "../lib/recap";
import { playerActions } from "../lib/players";
import { planActions, planText, readPlan, usePlan } from "../lib/runOfShow";
import { exportActions } from "../lib/exportAll";
import { cardActions } from "../lib/resultCard";
import { checkData, checkImages, issuesText } from "../lib/dataCheck";
import { usePublishedTeams } from "../lib/publishedTeams";
import { captainActions, useCaptains, useTeamLeads } from "../lib/captains";
import { useStats } from "../lib/stats";
import { mvpTally } from "../lib/votes";
import { dayPredictors, predictorActions } from "../lib/predictors";
import { scoutActions } from "../lib/scout";
import { fantasyActions } from "../lib/fantasy";
import { centerActions } from "../lib/centerCam";
import { EVENT, eventDay } from "../lib/event";
import { supabase } from "../lib/auth";
import { asSource } from "../lib/undo";
import { Check, CircleAlert, Loader2, Lock, Send, ShieldQuestion, Sparkles, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChatText } from "../components/ChatText";
import { actionId, ask, logAction, toolDefs, type ChatMsg } from "../lib/assistant";
import { adminActions } from "../lib/adminActions";
import { simActions, useSim } from "../lib/simulator";
import { checkpointActions, useCheckpoints } from "../lib/checkpoints";
import { gameActions } from "../lib/gameActions";
import { useOnAirDrafts, useSeriesGames } from "../lib/seriesGames";
import { draftsBlock, draftSteps } from "../lib/seriesDrafts";
import { clockState, elapsed, recordedGames, useSeriesClock } from "../lib/seriesClock";
import { undoActions } from "../lib/undo";
import { automationActions, describe, type AutomationEngine } from "../lib/automations";
import { broadcastActions, sceneLabel, showActions, type BroadcastAction, type ReplayControls } from "../lib/actions";
import type { HubConfig } from "../lib/cameras";
import { pot } from "../lib/coins";
import { describeTiming, rangeText, TIMING, type TimingKey } from "../lib/limits";
import { SCENE_PREFIX, type Obs } from "../lib/obs";
import { lahoreTime, pollTotal, sideName, standings, usePolls, useSeries, useTeamsOrPlaceholders } from "../lib/series";
import type { useHubState } from "../lib/state";
import { SITE_URL } from "../lib/site";

type Hub = ReturnType<typeof useHubState>;
type Step = { id: string; action: string; label: string; risk: string; args: Record<string, unknown>; state: "running" | "asking" | "done" | "failed" | "denied"; note?: string };
type Entry = { kind: "user"; text: string } | { kind: "assistant"; text: string } | { kind: "steps"; steps: Step[] } | { kind: "error"; text: string };

const ADMIN_SUGGESTIONS = [
  "Who still needs a ride on day 1?",
  "How much is in the event fund so far?",
  "What's left on the checklist?",
];
const SUGGESTIONS = [
  "When a game is won, show the winner's lower third for 8 seconds",
  "Put the next match on the scoreboard",
  "Open a who-wins prediction for this game",
  "Instant replay the last 20 seconds",
  "Show the Indy Coin leaderboard on Standings",
  "Tell the venue TVs that food is here",
];

/**
 * admin: Copilot · Admin. On top of the broadcast it reads every area (sign-ups, fund,
 * food & stay, users…) and can add or edit records, each only after an Allow click.
 * Crew get the broadcast part only. Neither can delete anything.
 */
/** One awards tool instead of two: series MVPs (mvp.read) + predictor of the day (predictor.read). */
function mergeAwards(list: BroadcastAction[]): BroadcastAction[] {
  const m = list.find((a) => a.id === "mvp.read"), p = list.find((a) => a.id === "predictor.read");
  if (!m && !p) return list;
  return [...list.filter((a) => a !== m && a !== p), {
    id: "awards.read", label: "Awards: MVPs and predictor of the day", risk: "safe",
    description: (m ? "Read-only: each series' MVP (from its vote) and the tournament MVP race" : "Read-only") + (p ? "; a day's best predictors (right calls, coins won, streaks) and who's crowned predictor of the day" : "") + ".",
    params: p ? [{ name: "day", type: "string", description: "For the predictor of the day: YYYY-MM-DD (Pakistan). Empty = today", optional: true }] : undefined,
    run: async (a) => [m && "MVPS\n" + (await m.run({})), p && "PREDICTOR OF THE DAY\n" + (await p.run(a ?? {}))].filter(Boolean).join("\n\n"),
  }];
}

export function Copilot({ obs, hub, config, hl, open, onClose, admin, meId, auto }: { obs: Obs; hub: Hub; config: HubConfig; hl: ReplayControls; open: boolean; onClose: () => void; admin: boolean; meId: string | null; auto: AutomationEngine }) {
  const mode = admin ? "admin" : "crew";
  const series = useSeries() ?? [];
  const teams = useTeamsOrPlaceholders();
  const polls = usePolls() ?? [];
  const games = useSeriesGames() ?? [];
  const clock = useSeriesClock() ?? [];
  const published = usePublishedTeams();
  const captains = useCaptains();
  const leads = useTeamLeads();
  const stats = useStats();
  const hlItems = hl.items ?? [];
  const plan = usePlan();
  const planRef = useRef(plan);
  planRef.current = plan;
  const onAirDrafts = useOnAirDrafts(series.find((x) => x.status === "live")?.id ?? null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [usage, setUsage] = useState<{ used: number; limit: number } | null>(null);
  const [asking, setAsking] = useState<{ step: Step; resolve: (ok: boolean) => void } | null>(null);
  const history = useRef<ChatMsg[]>([]);
  const end = useRef<HTMLDivElement>(null);
  const connected = obs.status === "connected";
  // "Ready for show?" (the same checks as the top bar), for status.read
  const ready = useReadyChecks(obs, hub, config, 60_000);
  const sim = useSim();
  const checkpoints = useCheckpoints();
  const readyRef = useRef(ready.checks);
  readyRef.current = ready.checks;

  // The latest actions and context, read when a tool call arrives (the loop outlives renders).
  const actions = useMemo(() => mergeAwards([
    ...(connected ? broadcastActions({ obs, hub, config, replay: hl }) : []),
    ...showActions({ hub, series, teams, polls }),
    ...gameActions({ hub, series, teams, games, polls, clock }),
    ...automationActions(auto),
    ...undoActions(),
    ...photoActions(meId),
    ...predictorActions(hub),
    ...centerActions(hub, config.cameras),
    ...scoutActions(meId, (t) => published?.[t]?.name ?? `Team ${t + 1}`),
    ...fantasyActions(),
    ...captainActions(published ?? [], captains, meId ?? null, leads),
    ...playerActions({ hub, stats, teams: published ?? [], polls, series }),
    ...planActions({ series, clock }),
    ...exportActions(),
    ...cardActions(),
    ...showMatchActions(),
    ...simActions({ world: { hub, teams: published ?? [], by: meId ?? null }, on: !!sim?.started_at, shifted: sim?.shifted_min ?? 0 }),
    ...checkpointActions({ rows: checkpoints ?? [], simOn: !!sim?.started_at, fullAdmin: !!admin }),
    ...loginPassActions(!!admin),
    ...communityActions(!!admin),
    ...intelActions(),
    ...noteActions(),
    ...sceneAudioActions(config),
    ...clipActions({ items: hlItems, teams, series, reload: hl.reload }),
    { id: "recap.read", label: "A day's recap", risk: "safe",
      description: "A day's recap as WhatsApp-ready text (results, MVPs, longest game, clip and predictor of the day) with the public link to the recap page (/recap). Read-only.",
      params: [{ name: "day", type: "string", description: "YYYY-MM-DD, \"day 2\", or \"all\" for the whole event (champions, table, MVP, each day's picks). Empty = today's event day", optional: true }],
      run: async (a) => {
        const q = String(a?.day ?? "").trim().toLowerCase();
        if (/^(all|event|whole|tournament)/.test(q)) {
          const [{ data: ph }, { data: pl }, { data: lb }, perDay] = await Promise.all([
            supabase.from("crowd_photos").select("*").eq("status", "approved").limit(300),
            supabase.from("polls").select("*").not("purpose", "is", null),
            supabase.rpc("coin_leaderboard", { n: 5 }),
            Promise.all(EVENT.days.map((d) => dayPredictors(d, 3).then((r) => [d, r] as const, () => [d, []] as const))).then((l) => Object.fromEntries(l)),
          ]);
          const allPolls = (pl ?? []) as typeof polls;
          const ev = buildEventRecap(EVENT.days, { series, teams, games, clock, polls: allPolls, photos: (ph ?? []) as Photo[], predictors: [], coins: (lb ?? []) as { name: string; coins: number; right_calls: number }[], perDay },
            mvpTally(allPolls, series).ranking, series.some((s) => s.stage === "group" && s.status === "done") ? standings(series, teams.length) : []);
          return eventRecapText(ev, "LOS6: the whole event", (d) => `Day ${EVENT.days.indexOf(d) + 1}`, `${SITE_URL}/recap?day=all`);
        }
        const n = q.match(/^day\s*(\d)$/);
        const day = n ? EVENT.days[Number(n[1]) - 1] : /^\d{4}-\d{2}-\d{2}$/.test(q) ? q : eventDay();
        if (!day) throw new Error(`The event has ${EVENT.days.length} days.`);
        const [{ data: ph }, { data: pl }, preds] = await Promise.all([
          supabase.from("crowd_photos").select("*").eq("status", "approved").limit(300),
          supabase.from("polls").select("*").not("purpose", "is", null),
          dayPredictors(day, 5),
        ]);
        const r = buildRecap(day, { series, teams, games, clock, polls: (pl ?? []) as typeof polls, photos: (ph ?? []) as Photo[], predictors: preds });
        const dn = EVENT.days.indexOf(day) + 1;
        return recapText(r, `LOS6 ${dn ? `Day ${dn}` : day} recap`, `${SITE_URL}/recap?day=${day}`) + (r.photos.length ? `\n(${r.photos.length} crowd photos on the page)` : "");
      } } as BroadcastAction,
    { id: "status.read", label: "Status: next step, schedule, ready, stream, audio, data", risk: "safe",
      description: "How things stand, in one read-only tool. what = next (the obvious next step, like the dashboard's Next step bar; then do it with the action it names), "
        + "schedule (the run of show: on time or how many minutes behind, what's on now and next from the Schedule tab, a break about to run over), "
        + "ready (the Ready for show list: OBS, scenes, replay buffer, disk, overlays, cameras, audio, teams, data, next series), "
        + "stream (stream health: PC, encoder, CPU, network, disk; needs OBS), audio (each input's level and any mic that should be heard but is muted or silent; needs OBS), "
        + "data (what would look wrong on stream: teams, players, series, game-log civs and maps, missing pictures), or all (next + schedule + ready + stream + audio). "
        + "Use it for: what now?, are we on time?, are we ready?, is the stream OK?, are the mics working?, check the data.",
      params: [{ name: "what", type: "string", description: "next | schedule | ready | stream | audio | data | all (default all)", optional: true, enum: ["next", "schedule", "ready", "stream", "audio", "data", "all"] }],
      run: async (a) => {
        const what = String(a?.what ?? "all").toLowerCase();
        const parts: string[] = [];
        const want = (k: string) => what === k || (what === "all" && k !== "data");
        if (want("next")) parts.push("NEXT STEP\n" + nextText(nextStep({ series, clock, games, polls, clips: hlItems, program: connected ? sceneLabel(obs.info.program) : null,
          scenes: connected ? obs.info.scenes.filter((x) => x.startsWith(SCENE_PREFIX)).map(sceneLabel) : undefined, mvp: featureOn(hub.state, "mvp"),
          late: planRef.current?.length ? readPlan(planRef.current, series, clock).late : null, draftsBlock: draftsBlock(draftSteps(onAirDrafts)) })));
        if (want("schedule")) parts.push("RUN OF SHOW\n" + (planRef.current?.length ? planText(readPlan(planRef.current, series, clock)) : "Nothing on the Schedule tab yet."));
        if (want("ready")) parts.push("READY FOR SHOW\n" + readyRef.current.map((c) => `${c.label}: ${c.level === "ok" ? "OK" : c.level === "warn" ? "worth a look" : "NOT OK (fix this)"}. ${c.note}`).join("\n"));
        if (want("stream")) parts.push("STREAM HEALTH\n" + (connected ? healthText(await healthNow(obs)) : "OBS isn't connected on this dashboard."));
        if (want("audio")) parts.push("AUDIO\n" + (connected ? levelsText(obs, config) : "OBS isn't connected on this dashboard."));
        if (what === "data") parts.push("DATA CHECK\n" + issuesText([...checkData({ teams: published, series, games }), ...(await checkImages(published ?? []))]));
        return parts.join("\n\n") || "Say what: next, schedule, ready, stream, audio, data or all.";
      } } as BroadcastAction,
    ...(admin ? adminActions({ id: meId }) : []),
  ].filter((a) => toolOn(hub.state, a.id))), [connected, obs, hub, config, hl, series, teams, polls, games, clock, admin, meId, auto, sim, published, checkpoints]);
  const live = useRef({ actions, context: () => ({}) as unknown });
  live.current.actions = actions;
  live.current.context = () => {
    const s = hub.state;
    const info = obs.info;
    return {
      obs: connected ? {
        connected: true, onAir: sceneLabel(info.program), streaming: info.streaming, recording: info.recording,
        replayBuffer: info.replayBuffer, scenes: info.scenes.map((x) => (x.startsWith(SCENE_PREFIX) ? sceneLabel(x) : x)),
      } : { connected: false, note: "OBS isn't connected: scene, replay, audio and stream tools are unavailable." },
      scoreboard: { teamA: s.scoreboard.teamA, teamB: s.scoreboard.teamB, score: `${s.scoreboard.scoreA}-${s.scoreboard.scoreB}`, bestOf: s.scoreboard.bestOf, title: s.scoreboard.title },
      series: series.map((x) => ({
        code: x.code, label: x.label, teams: `${sideName(x, "a", series, teams)} vs ${sideName(x, "b", series, teams)}`, bestOf: x.best_of,
        status: x.status, score: x.status === "upcoming" ? undefined : `${x.score_a}-${x.score_b}`, starts: x.starts_at ? lahoreTime(x.starts_at) : undefined,
      })),
      pollOnStream: s.show.poll ? { id: s.show.poll, question: polls.find((p) => p.id === s.show.poll)?.question } : null,
      polls: polls.slice(0, 8).map((p) => ({
        id: p.id, created: new Date(p.created_at).toLocaleTimeString("en-GB", { timeZone: "Asia/Karachi", hour: "2-digit", minute: "2-digit" }), kind: p.kind, question: p.question, options: p.options, status: p.status, votes: pollTotal(p),
        answer: p.answer === null ? null : p.options[p.answer], pot: p.kind === "predict" ? pot(p).total : undefined, onStream: s.show.poll === p.id,
      })),
      lowerThird: s.lowerThird.visible ? s.lowerThird.title : "hidden",
      standingsView: s.show.standingsView, venueTv: s.tv, drafts: { maps: onAirDrafts.maps ? (onAirDrafts.maps.done ? "done" : `turn ${onAirDrafts.maps.next + 1} of ${onAirDrafts.maps.turns.length}`) : "not started",
        civs: onAirDrafts.civs ? (onAirDrafts.civs.done ? "done" : `turn ${onAirDrafts.civs.next + 1} of ${onAirDrafts.civs.turns.length}`) : "not started" },
      pollOnStreamUntil: s.show.pollUntil ? new Date(s.show.pollUntil).toLocaleTimeString("en-GB", { timeZone: "Asia/Karachi" }) : "until hidden",
      replayCorner: hl.castersOn ? "casters camera" : hl.pipOn === false ? "off" : "live game",
      nextStep: nextText(nextStep({ series, clock, games, polls, clips: hlItems, program: connected ? sceneLabel(obs.info.program) : null,
        scenes: connected ? obs.info.scenes.filter((x) => x.startsWith(SCENE_PREFIX)).map(sceneLabel) : undefined, draftsBlock: draftsBlock(draftSteps(onAirDrafts)) })),
      casterCue: s.cue.text ? { text: s.cue.text, sentMinutesAgo: s.cue.at ? Math.round((Date.now() - s.cue.at) / 60000) : null } : "none",
      gameLog: (() => {
        const on = series.find((x) => x.status === "live");
        if (!on) return "No series on air.";
        const t = clockState(clock, on, recordedGames(games, on.id));
        return { series: on.code, bestOf: on.best_of, teamA: sideName(on, "a", series, teams), teamB: sideName(on, "b", series, teams),
          timer: { series: t.series ? (t.series.ended_at ? "finished" : `running ${elapsed(t.series.started_at)}`) : "not started",
            gameRunning: t.running ? { game: t.running.game, for: elapsed(t.running.started_at) } : null, lastEnded: t.last?.game ?? null, nextToStart: t.canStart ? t.next : null,
            recordFirst: t.needsRecord, timerEnded: t.over },
          clips: hlItems.filter((h) => h.series_id === on.id).reduce<Record<string, number>>((m, h) => { const k = h.game ? `game ${h.game}` : "between games"; m[k] = (m[k] ?? 0) + 1; return m; }, {}),
          games: games.filter((g) => g.series_id === on.id).map((g) => ({ game: g.game, map: g.map, winner: g.winner ? sideName(on, g.winner, series, teams) : null,
            civs: g.civs.map((c) => `${sideName(on, c.side, series, teams)}: ${c.civ}${c.player ? ` (${c.player}${c.position ? `, ${c.position}` : ""})` : c.position ? ` (${c.position})` : ""}`) })) };
      })(),
      automations: (auto.rows ?? []).map((a) => ({
        name: a.name, id: a.id, on: a.enabled, does: describe(a, auto.catalog), status: a.run_status,
        lastRun: a.last_run_at ? new Date(a.last_run_at).toLocaleTimeString("en-GB", { timeZone: "Asia/Karachi", hour: "2-digit", minute: "2-digit" }) : null,
      })),
      timings: Object.fromEntries((Object.keys(TIMING) as TimingKey[]).map((k) => [k, `${describeTiming(k, s.timing[k])} (allowed ${rangeText(k)})`])),
    };
  };

  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [entries, asking]);

  const updateStep = (id: string, patch: Partial<Step>) =>
    setEntries((es) => es.map((e) => (e.kind === "steps" ? { ...e, steps: e.steps.map((st) => (st.id === id ? { ...st, ...patch } : st)) } : e)));

  const send = async (msg: string) => {
    const q = msg.trim();
    if (!q || busy) return;
    setText("");
    setBusy(true);
    setEntries((es) => [...es, { kind: "user", text: q }]);
    const before = history.current;
    history.current = [...history.current, { role: "user", content: q }];
    try {
      for (let round = 0; round < 8; round++) {
        const reply = await ask(mode, history.current, live.current.context(), toolDefs(live.current.actions));
        setUsage(reply.usage);
        const m = reply.message;
        history.current = [...history.current, { role: "assistant", content: m.content || null, ...(m.tool_calls.length ? { tool_calls: m.tool_calls } : {}) }];
        if (m.content?.trim()) setEntries((es) => [...es, { kind: "assistant", text: m.content }]);
        if (!m.tool_calls.length) break;

        const steps: Step[] = m.tool_calls.map((c) => {
          const a = live.current.actions.find((x) => x.id === actionId(c.function.name));
          let args: Record<string, unknown> = {};
          try { args = JSON.parse(c.function.arguments || "{}"); } catch { /* bad args: the action reports it */ }
          return { id: c.id, action: actionId(c.function.name), label: a?.label ?? c.function.name, risk: a?.risk ?? "unknown", args, state: "running" };
        });
        setEntries((es) => [...es, { kind: "steps", steps }]);

        for (const st of steps) {
          const a: BroadcastAction | undefined = live.current.actions.find((x) => x.id === st.action);
          let result: string;
          if (!a) {
            result = `Not available: ${st.action}${connected ? "" : " (OBS isn't connected)"}`;
            updateStep(st.id, { state: "failed", note: "Not available" });
          } else {
            let ok = true;
            if (a.risk === "sensitive") {
              updateStep(st.id, { state: "asking" });
              ok = await new Promise<boolean>((resolve) => setAsking({ step: st, resolve }));
              setAsking(null);
            }
            if (!ok) {
              result = "Denied: the person chose not to do this. Don't retry unless they ask again.";
              updateStep(st.id, { state: "denied" });
              logAction({ mode, action: a.id, args: st.args, risk: a.risk, outcome: "denied" });
            } else {
              try {
                updateStep(st.id, { state: "running" });
                result = (await asSource("copilot", () => a.run(st.args))) || "Done.";
                updateStep(st.id, { state: "done" });
                logAction({ mode, action: a.id, args: st.args, risk: a.risk, outcome: "done" });
              } catch (e) {
                const err = (e as Error).message ?? String(e);
                result = `Failed: ${err}`;
                updateStep(st.id, { state: "failed", note: err });
                logAction({ mode, action: a.id, args: st.args, risk: a.risk, outcome: "failed", reply: err });
              }
            }
          }
          history.current = [...history.current, { role: "tool", tool_call_id: st.id, content: result }];
        }
        // let the hub state settle so the next round sees the change
        await new Promise((r) => setTimeout(r, 400));
      }
    } catch (e) {
      setEntries((es) => [...es, { kind: "error", text: (e as Error).message }]);
      // forget the failed turn so the next message starts clean (anything already done stays done)
      history.current = before;
    } finally {
      setBusy(false);
    }
  };

  const clear = () => { history.current = []; setEntries([]); };

  return (
    <aside className={`cop${open ? " is-open" : ""}`} aria-label="Copilot" aria-hidden={!open}>
      <header className="cop-head">
        <img src="/brand/logo-icon-96.webp" alt="" width={28} height={28} />
        <div className="cop-title">
          <b className="display">Copilot{admin && <span className="cop-tier"> · Admin</span>}</b>
          <span className="muted xs">{admin ? "The whole event. Edits ask you first; it never deletes." : "Runs the show with you. Asks before anything big."}</span>
        </div>
        {entries.length > 0 && <button className="btn btn-ghost btn-icon btn-sm" onClick={clear} aria-label="Clear the conversation" title="Clear"><Trash2 size={15} /></button>}
        <button className="btn btn-ghost btn-icon btn-sm" onClick={onClose} aria-label="Close Copilot"><X size={16} /></button>
      </header>

      <div className="cop-body">
        {!entries.length && (
          <div className="cop-empty">
            <Sparkles size={22} />
            <p>Tell it what you need in plain words. It presses the same buttons you would.</p>
            <ul className="cop-legend">
              <li><Check size={14} /> Routine things (scenes, replays, scores, polls) happen straight away.</li>
              <li><ShieldQuestion size={14} /> Going live, paying out predictions or finishing a series ask you first.</li>
              <li><ShieldQuestion size={14} /> It can record games: the map, the winner, and every player’s civ and flank/pocket (it asks if anything’s missing). It shows the whole result, the new score and the prediction it pays out, and saves only when you press Allow.</li>
              <li><ShieldQuestion size={14} /> It can set up automations (“when a game is won, show the winner’s lower third”). Creating or changing one asks you first; “stop all automations” never does.</li>
              {admin ? <>
                <li><ShieldQuestion size={14} /> It can look up sign-ups, teams, the schedule, the fund, food &amp; stay, users and the checklist. Any edit or add (schedule, checklist, fund, meals, nicknames, roles, team lock) asks you first and shows the exact change.</li>
                <li><Lock size={14} /> It can’t delete anything or make anyone an admin.</li>
              </> : <li><Lock size={14} /> It can’t delete anything or touch teams, users, the fund or food.</li>}
            </ul>
            <div className="cop-chips">{[...(admin ? ADMIN_SUGGESTIONS : []), ...SUGGESTIONS].slice(0, 6).map((s) => <button key={s} className="chip" onClick={() => send(s)}>{s}</button>)}</div>
            {!connected && <p className="muted xs">OBS isn’t connected, so scene, replay and stream commands won’t work until it is.</p>}
          </div>
        )}
        {entries.map((e, i) =>
          e.kind === "user" ? <div key={i} className="cop-user">{e.text}</div>
          : e.kind === "assistant" ? <div key={i} className="cop-bot"><ChatText text={e.text} /></div>
          : e.kind === "error" ? <div key={i} className="cop-err" role="alert"><CircleAlert size={15} /> {e.text}</div>
          : (
            <ul key={i} className="cop-steps">
              {e.steps.map((st) => (
                <li key={st.id} className={`is-${st.state}`}>
                  <span className="cop-step-ic">
                    {st.state === "done" ? <Check size={15} /> : st.state === "failed" ? <CircleAlert size={15} /> : st.state === "denied" ? <X size={15} /> : st.state === "asking" ? <ShieldQuestion size={15} /> : <Loader2 size={15} className="spin" />}
                  </span>
                  <span className="cop-step-l">
                    {st.label}{argText(st.args) && <span className="muted"> · {argText(st.args)}</span>}
                    {st.note && <span className="cop-step-note">{st.note}</span>}
                  </span>
                  <span className="cop-step-id mono">{st.state === "denied" ? "denied" : st.action}</span>
                </li>
              ))}
            </ul>
          ),
        )}
        {asking && (
          <div className="cop-ask" role="alertdialog" aria-label={`Allow ${asking.step.label}?`}>
            <div className="row"><span className="cop-ask-tag">Needs your OK</span><span className="mono xs muted">{asking.step.action} · sensitive</span></div>
            <b>{asking.step.label}?</b>
            {(() => {
              const a = live.current.actions.find((x) => x.id === asking.step.action);
              return a?.preview ? <p className="small cop-ask-preview">{a.preview(asking.step.args)}</p> : <span className="small">{a?.description}</span>;
            })()}
            {!live.current.actions.find((x) => x.id === asking.step.action)?.preview && Object.keys(asking.step.args).length > 0 && (
              <dl className="cop-ask-args">
                {Object.entries(asking.step.args).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{typeof v === "string" ? v : JSON.stringify(v)}</dd></div>)}
              </dl>
            )}
            <div className="row">
              <button className="btn btn-primary grow" onClick={() => asking.resolve(true)}>Allow</button>
              <button className="btn grow" onClick={() => asking.resolve(false)}>Deny</button>
            </div>
          </div>
        )}
        {busy && !asking && <div className="cop-typing" aria-live="polite"><Loader2 size={14} className="spin" /> Working…</div>}
        <div ref={end} />
      </div>

      <form className="cop-form" onSubmit={(e) => { e.preventDefault(); send(text); }}>
        <div className="cop-ctx">
          <span>{connected ? `On air: ${sceneLabel(obs.info.program) || "—"}` : "OBS not connected"}</span>
          <span>{series.find((x) => x.status === "live")?.label ?? "No series on air"} · {hub.state.scoreboard.scoreA}–{hub.state.scoreboard.scoreB}</span>
          {usage && <span title="Messages today">{usage.used}/{usage.limit}</span>}
        </div>
        <div className="row">
          <label htmlFor="cop-in" className="sr-only">Tell Copilot what to do</label>
          <input id="cop-in" className="input grow" placeholder="Ask or tell it what to do…" value={text} onChange={(e) => setText(e.target.value)} disabled={busy} autoComplete="off" />
          <button className="btn btn-primary btn-icon" disabled={busy || !text.trim()} aria-label="Send"><Send size={16} /></button>
        </div>
      </form>
    </aside>
  );
}

const argText = (a: Record<string, unknown>) =>
  Object.values(a).filter((v) => v !== undefined && v !== null && v !== "").map((v) => String(v)).join(", ").slice(0, 80);
