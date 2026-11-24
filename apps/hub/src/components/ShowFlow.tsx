// Live → Show flow: the usual broadcast of a set on one calm screen (lib/showFlow.ts works out the
// step from the real state). One big "next" button, a few branches, the scenes that make sense
// now and the replay buttons. Everything else stays in On air / Match / Graphics ("Full controls").

import { ArrowRight, Check, Coins, ExternalLink, IdCard, Radio, Workflow } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ask } from "../lib/confirm";
import { broadcastActions, sceneLabel, showActions, type BroadcastAction } from "../lib/actions";
import type { HubConfig } from "../lib/cameras";
import { featureOn, toolOn } from "../lib/features";
import { bindings, shortcutFor } from "../lib/shortcuts";
import { PreShowCheck } from "./PreShowCheck";
import { CARD_SECONDS, showPlayerCard } from "../lib/players";
import { gameActions } from "../lib/gameActions";
import { SCENE_PREFIX, type Obs } from "../lib/obs";
import { nextSeries, sideName, sideTeam, teamAt, usePolls, useSeries, useTeamsOrPlaceholders } from "../lib/series";
import { useSeriesClock } from "../lib/seriesClock";
import { useSeriesDraftPair, useSeriesGames } from "../lib/seriesGames";
import { draftsBlock, draftSteps } from "../lib/seriesDrafts";
import { flowTriggers, showFlow, type FlowOption } from "../lib/showFlow";
import { describeTrigger, isAction, switchAutomation, triggersOf, useAutomations, type Automation } from "../lib/automations";
import { offerUndo } from "../lib/undo";
import type { Poll } from "../lib/series";
import type { useHubState } from "../lib/state";
import type { useHighlights } from "../pages/Highlights";
import { GameLog } from "./GameLog";
import { FlowTiming } from "./FlowTiming";
import { usePlan } from "../lib/runOfShow";
import { HelpLink } from "./HelpDrawer";
import { saveCheckpoint, useCheckpoints } from "../lib/checkpoints";
import { eventDay, EVENT } from "../lib/event";
import { predictorActions } from "../lib/predictors";
import { PUBLIC_SITE } from "../lib/site";
import { ReadyList } from "./ReadyCheck";

type Hub = ReturnType<typeof useHubState>;

export function ShowFlow({ obs, hub, config, hl, tc, onFull }: {
  obs: Obs; hub: Hub; config: HubConfig; hl: ReturnType<typeof useHighlights>;
  tc: () => Promise<string | null>; onFull: () => void;
}) {
  const series = useSeries();
  const teams = useTeamsOrPlaceholders();
  const polls = usePolls() ?? [];
  const games = useSeriesGames() ?? [];
  const clock = useSeriesClock() ?? [];
  const live = series?.find((s) => s.status === "live") ?? null;
  // before a set: the one coming up (its drafts, for the pre-show check)
  const upNext = live ?? (series ? nextSeries(series) : null);
  const pair = useSeriesDraftPair(upNext?.id ?? null);
  const autos = useAutomations();
  const checkpoints = useCheckpoints();
  const plan = usePlan();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [record, setRecord] = useState<{ series: string; game: number; key: number } | null>(null);
  const recordRef = useRef<HTMLDivElement>(null);
  // the replay keys work here too (on On air the scene deck handles them; it isn't shown here)
  const hlRef = useRef(hl);
  hlRef.current = hl;
  // the flow's own keys: the big button (Space, or the "next step" key; Control sends los6:nextstep)
  // and 1-4 for the other choices (the same keys as scenes 1-4 in On air)
  const keysRef = useRef<{ primary: FlowOption | null; options: FlowOption[]; run: (o: FlowOption) => void; busy: boolean }>({ primary: null, options: [], run: () => {}, busy: false });
  useEffect(() => {
    const go = () => { const k = keysRef.current; if (k.primary && !k.busy) k.run(k.primary); };
    addEventListener("los6:nextstep", go);
    return () => removeEventListener("los6:nextstep", go);
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const id = shortcutFor(e);
      const h = hlRef.current;
      const opt = id && /^scene[1-4]$/.test(id) ? Number(id.slice(5)) - 1 : -1;
      if (opt >= 0) { const k = keysRef.current; const o = k.options[opt]; if (o && !k.busy) { e.preventDefault(); k.run(o); } }
      else if (id === "clip") { e.preventDefault(); void h.clip(); }
      else if (id === "replay" || id === "replaySlow") { e.preventDefault(); void h.instant(h.lastLen, id === "replaySlow" ? { slow: true } : {}); }
      else if (id === "stopReplay") { e.preventDefault(); h.stop(); }
      else if (id === "corner") { e.preventDefault(); void h.setPip(!h.pipOn); }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => { if (record) setTimeout(() => recordRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 60); }, [record?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!series) return null;

  const on = obs.status === "connected";
  const program = on ? sceneLabel(obs.info.program) : null;
  const scenes = on ? obs.info.scenes.filter((s) => s.startsWith(SCENE_PREFIX)).map(sceneLabel) : undefined;
  const names = live ? { a: sideName(live, "a", series, teams), b: sideName(live, "b", series, teams) } : { a: "Team A", b: "Team B" };
  const upNames = upNext ? { a: sideName(upNext, "a", series, teams), b: sideName(upNext, "b", series, teams) } : names;
  // an enabled automation opens the who-wins prediction when a game starts
  const autoPredict = !!autos?.some((r) => r.enabled && triggersOf(r.trigger).some((t) => t.on === "game.started") && r.steps.some((st) => isAction(st) && st.do === "poll.open"));
  const f = showFlow({ series, clock, games, polls, names, program, scenes, clips: hl.items, draftsBlock: live ? draftsBlock(draftSteps(pair)) : null, mvp: featureOn(hub.state, "mvp"), autoPredict,
    streaming: on ? !!obs.info.streaming : undefined, today: eventDay(), days: EVENT.days, checkpoints: (checkpoints ?? []).map((c) => c.name) });
  // the automations that fire from this step on, and the game's prediction (opened by one, paid out by the result)
  const kinds = flowTriggers(f);
  const here = (autos ?? []).filter((r) => triggersOf(r.trigger).some((t) => kinds.includes(t.on)));
  const game = f.phase === "game" && typeof f.primary?.args?.game === "number" ? (f.primary.args.game as number) : null;
  const gamePoll = live && game ? [...polls].filter((p) => p.kind === "predict" && p.series_id === live.id && p.game === game).sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null : null;
  const showPoll = !!game;

  const catalog = (): BroadcastAction[] => [
    ...(on ? broadcastActions({ obs, hub, config, replay: hl }) : []),
    ...showActions({ hub, series, teams, polls }),
    ...gameActions({ hub, series, teams, games, polls, clock }),
    ...predictorActions(hub),
  ].filter((x) => toolOn(hub.state, x.id));
  const runId = async (id: string, args?: Record<string, unknown>) => {
    const a = catalog().find((x) => x.id === id);
    if (!a) throw new Error(on ? "That isn't available here." : "Connect OBS for that (On air).");
    if (a.risk === "sensitive" && !(await ask(`${a.preview?.(args ?? {}) ?? a.label}\n\nGo ahead?`))) return null;
    return a.run(args ?? {});
  };
  const run = async (st: FlowOption) => {
    setMsg(null);
    if (st.id === "record") {
      const s = series.find((x) => x.code === st.args?.series);
      if (s) setRecord({ series: s.id, game: Number(st.args?.game), key: Date.now() });
      return;
    }
    setBusy(st.label);
    try {
      let r: unknown;
      if (st.id === "flow.checkpoint") {
        const name = String(st.args?.name ?? "End of the day");
        await saveCheckpoint(name);
        r = `Checkpoint “${name}” saved (Live → Simulator → Checkpoints).`;
      } else if (st.id === "flow.recap") {
        await navigator.clipboard?.writeText(`${PUBLIC_SITE}/recap`);
        r = `Copied: ${PUBLIC_SITE}/recap. Paste it in the WhatsApp groups.`;
      } else if (st.id === "flow.standings") {
        await runId("standings.view", { view: st.args?.view });
        await runId("scene.go", { scene: String(st.args?.scene ?? "Standings") });
        r = `Standings: ${st.label}.`;
      } else if (st.id === "flow.break") {
        await runId("countdown.start", {});
        r = await runId("scene.go", { scene: "Break" });
        r = "Break scene, with the break countdown running.";
      } else r = await runId(st.id, st.args);
      setMsg(typeof r === "string" ? r : null);
    } catch (e) {
      setMsg((e as Error).message);
    }
    setBusy(null);
  };
  const scene = (s: string) => run({ label: s, id: "scene.go", args: { scene: s }, hint: "" });
  keysRef.current = { primary: f.primary, options: f.options, run, busy: !!busy };
  const kb = bindings();
  const optKey = (i: number) => kb[`scene${i + 1}` as "scene1"] ?? null;
  // the player cards: the players of the set on air (or about to be)
  const focus = live ?? null;
  const players = focus ? (["a", "b"] as const).flatMap((side) => {
    const t = teamAt(teams, sideTeam(focus, side, series, teams.length));
    return t ? t.players.map((p) => ({ name: p.name, color: t.color })) : [];
  }) : [];
  const card = hub.state.show.playerCard;
  const cardOn = card && card.until && card.until > Date.now() ? card.name : null;

  return (
    <section className="flow" aria-label="Show flow">
      <ol className="flow-rail" aria-label="Where the set is">
        {f.rail.map((r) => (
          <li key={r.key} className={`is-${r.state}`} aria-current={r.state === "now" ? "step" : undefined}>
            <span className="flow-dot">{r.state === "done" ? <Check size={12} /> : null}</span>{r.label}
          </li>
        ))}
      </ol>

      <div className="card flow-now">
        <div className="flow-head">
          <span className="flow-kicker">{live ? `${live.code} · ${names.a} vs ${names.b} · ${live.score_a}–${live.score_b}` : "Between sets"}</span>
          {program !== null ? <span className={`pill ${f.gameLive ? "pill-live" : ""}`}><Radio size={12} /> On air: {program || "?"}</span>
            : <span className="pill pill-warn">OBS not connected</span>}
          <HelpLink slug="show-flow" label="Show flow" />
        </div>
        <h2 className="flow-title">{f.title}</h2>
        <p className="flow-why">{f.why}{f.phase === "drafts" && <> <a href="/draft" target="_blank" rel="noreferrer">Open /draft <ExternalLink size={12} /></a></>}</p>
        {f.primary && (
          <button className="btn btn-primary flow-go" disabled={!!busy} onClick={() => run(f.primary!)}>
            <span><b>{f.primary.label}</b><small>{f.primary.hint}</small></span>
            {kb.nextStep && <span className="kbd flow-key" title="Keyboard shortcut (Settings → Keyboard shortcuts)">{kb.nextStep}</span>}
            <ArrowRight size={20} />
          </button>
        )}
        {f.options.length > 0 && (
          <div className="flow-opts" role="group" aria-label="Or">
            {f.options.map((o, i) => (
              <button key={o.label} className="flow-opt" disabled={!!busy} onClick={() => run(o)}>
                <b>{optKey(i) && i < 4 && <span className="kbd flow-key">{optKey(i)}</span>}{o.label}</b><small>{o.hint}</small>
              </button>
            ))}
          </div>
        )}
        {(busy || msg) && <p className="muted small flow-msg" role="status">{busy ? `${busy}…` : msg}</p>}
      </div>

      {f.phase === "doors" && <ReadyList obs={obs} hub={hub} config={config} />}
      {f.phase === "before" && upNext && <PreShowCheck obs={obs} hub={hub} config={config} s={upNext} names={upNames} pair={pair} plan={plan} series={series} clock={clock} />}

      <FlowTiming items={plan} series={series} clock={clock} />

      {(here.length > 0 || showPoll) && (
        <div className="card flow-autos" aria-label="Automations at this step">
          <div className="flow-row-l"><Workflow size={14} /> Automatic</div>
          {showPoll && game && <PredictionLine p={gamePoll} game={game} names={names} autoPredict={autoPredict} running={f.gameLive}
            showsResult={!!autos?.some((r) => r.enabled && triggersOf(r.trigger).some((t) => t.on === "poll.settled") && r.steps.some((st) => isAction(st) && st.do === "poll.show"))} />}
          {here.map((r) => <AutoLine key={r.id} r={r} />)}
        </div>
      )}

      {on && (
        <div className="card flow-tools">
          <div className="flow-row" role="group" aria-label="Scenes for now">
            <span className="flow-row-l">Scenes</span>
            {f.scenes.map((s) => (
              <button key={s} className={`btn ${program === s ? "btn-primary" : ""}`} aria-pressed={program === s} disabled={!!busy} onClick={() => scene(s)}>{s}</button>
            ))}
          </div>
        </div>
      )}

      {players.length > 0 && (
        <div className="card flow-tools">
          <div className="flow-row" role="group" aria-label="Player cards">
            <span className="flow-row-l" title={`Their card on stream, bottom left, for ${CARD_SECONDS} s (any scene)`}><IdCard size={14} /> Player card</span>
            {players.map((p) => (
              <button key={p.name} className={`btn btn-sm flow-pc${cardOn === p.name ? " btn-primary" : ""}`} style={{ ["--c" as any]: p.color }} aria-pressed={cardOn === p.name}
                onClick={() => { showPlayerCard(hub, p.name); setMsg(`${p.name}'s card is on stream for ${CARD_SECONDS} s.`); }}>{p.name}</button>
            ))}
          </div>
        </div>
      )}

      {record && (
        <div ref={recordRef} className="flow-record">
          <div className="row"><b>Line-up and result</b><span className="spacer" /><button className="btn btn-sm btn-ghost" onClick={() => setRecord(null)}>Close</button></div>
          <GameLog open={record} tc={tc} />
        </div>
      )}

      <p className="muted small flow-more">Something the flow doesn’t cover? <button className="btn btn-sm btn-ghost" onClick={onFull}>Full controls</button> (scenes, cameras, sound, graphics). The flow keeps up with whatever is done there.</p>
    </section>
  );
}

/** One automation that fires from this step: what starts it, on/off (Undo), when it last ran. */
function AutoLine({ r }: { r: Automation }) {
  const [busy, setBusy] = useState(false);
  const flip = async (on: boolean) => {
    setBusy(true);
    try {
      await switchAutomation(r.id, on);
      offerUndo(`Automation “${r.name}” ${on ? "on" : "off"}`, () => switchAutomation(r.id, !on));
    } finally { setBusy(false); }
  };
  const last = r.run_status === "running" || r.run_status === "asking" ? "running now"
    : r.last_run_at ? `last ran ${new Date(r.last_run_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}${r.run_status === "failed" ? " (failed)" : ""}` : "hasn't run yet";
  return (
    <div className={`flow-auto${r.enabled ? "" : " is-off"}`}>
      <label className="flow-auto-sw" title={r.enabled ? "On: it runs by itself" : "Off: it won't run"}>
        <input type="checkbox" checked={r.enabled} disabled={busy} onChange={(e) => flip(e.target.checked)} />
      </label>
      <span className="flow-auto-text"><b>{r.name}</b><small>{describeTrigger(r.trigger)} · {r.enabled ? last : "off"}{r.run_status === "failed" && r.run_note ? `: ${r.run_note}` : ""}</small></span>
    </div>
  );
}

/** The game's who-wins prediction: opened by the automation, voting, then paid out by saving the winner. */
function PredictionLine({ p, game, names, autoPredict, running, showsResult }: { p: Poll | null; game: number; names: { a: string; b: string }; autoPredict: boolean; running: boolean; showsResult: boolean }) {
  const [, tick] = useState(0);
  const closes = p?.closes_at ? Date.parse(p.closes_at) : null;
  useEffect(() => {
    if (!closes || closes < Date.now()) return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [closes]);
  const votes = p ? Object.values(p.counts ?? {}).reduce((a, b) => a + (Number(b) || 0), 0) : 0;
  const left = closes ? Math.max(0, Math.round((closes - Date.now()) / 1000)) : null;
  let state: string;
  if (!p) state = running ? (autoPredict ? "not opened (check the automation below)" : "none for this game") : autoPredict ? `opens by itself when game ${game} starts` : "none yet";
  else if (p.answer !== null) state = `paid out: ${p.options[p.answer]} was right`;
  else if (p.status === "open" && left !== null && left > 0) state = `voting · ${votes} vote${votes === 1 ? "" : "s"} · closes in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
  else state = `voting closed · ${votes} vote${votes === 1 ? "" : "s"} · pays out when you save the winner`;
  return (
    <div className={`flow-auto flow-pred${p?.answer != null ? " is-done" : p ? " is-live" : ""}`}>
      <span className="flow-auto-sw"><Coins size={16} /></span>
      <span className="flow-auto-text"><b>Who wins game {game}? ({names.a} | {names.b})</b><small>{state}. Saving the winner pays it out to whoever called it{showsResult ? ", and the result goes on stream for 30 s" : ""}.</small></span>
    </div>
  );
}
