// Live → Simulator: rehearse sets on the real system, then put the event back (lib/simulator.ts,
// migration 0065). Start copies the event; Next plays the set one step at a time (as the crew would);
// the controls choose who wins, how close and how long; Jump moves time; the schedule can be lined
// up around now so "late" and "overdue" can be tried. End puts everything back as it was.

import { FastForward, FlaskConical, Play, RotateCcw, SkipForward, Timer, Zap } from "lucide-react";
import { useState } from "react";
import { ask } from "../lib/confirm";
import { usePlan } from "../lib/runOfShow";
import { nextSeries, sideName, useSeries, useTeamsOrPlaceholders, type Series } from "../lib/series";
import type { PublishedTeam } from "../lib/publishedTeams";
import { setsBefore, simSkipTo, SKIP_STAGES, type SkipPicks, type SkipStage } from "../lib/simInstant";
import { endSim, lineUpSchedule, resetPlans, SIM_DEFAULTS, simJump, simNext, simPlay, startSim, useSim, type SimOptions } from "../lib/simulator";
import type { useHubState } from "../lib/state";
import { HelpLink } from "./HelpDrawer";
import { CheckpointsPanel } from "./Checkpoints";
import { SimCrowd } from "./SimCrowd";

type Hub = ReturnType<typeof useHubState>;
const KEY = "los6.sim.options";
const load = (): SimOptions => { try { return { ...SIM_DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; } catch { return SIM_DEFAULTS; } };

export function SimulatorBar({ hub, me, admin = false, onClose }: { hub: Hub; me: string | null; admin?: boolean; onClose?: () => void }) {
  const sim = useSim();
  const series = useSeries() ?? [];
  const teams = useTeamsOrPlaceholders();
  const plan = usePlan();
  const [o, setO] = useState<SimOptions>(load);
  const [busy, setBusy] = useState<string | null>(null);
  const [nSets, setNSets] = useState(5);
  const [log, setLog] = useState<string[]>([]);
  const on = !!sim?.started_at;
  const set = (p: Partial<SimOptions>) => { const n = { ...o, ...p }; setO(n); resetPlans(); try { localStorage.setItem(KEY, JSON.stringify(n)); } catch {} };
  const say = (t: string) => setLog((l) => [`${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}  ${t}`, ...l].slice(0, 8));
  const run = async (label: string, f: () => Promise<unknown>) => {
    setBusy(label);
    try { const r = await f(); if (typeof r === "string") say(r); } catch (e) { say(`Couldn't: ${(e as Error).message}`); }
    setBusy(null);
  };
  const world = { hub, teams, by: me };
  const focus = series.find((s) => s.status === "live") ?? nextSeries(series);
  const nm = focus ? { a: sideName(focus, "a", series, teams), b: sideName(focus, "b", series, teams) } : { a: "Team A", b: "Team B" };

  if (!sim) return null;
  if (!on) {
    return (
      <section className="card sim sim-off" aria-label="Simulator">
        <div className="sim-head">
          <span className="sim-title"><FlaskConical size={16} /> Simulator <HelpLink slug="simulator" label="Simulator" /></span>
          <span className="muted small">Rehearse whole sets on the real system: drafts, games, results, predictions, the overlays and the Road to the Grand Final. Start copies the event as it is now; <b>End</b> puts every result, draft, timer, poll, coin and schedule time back exactly.</span>
          <span className="spacer" />
          <button className="btn btn-primary" disabled={!!busy} onClick={() => run("start", async () => {
            if (!(await ask("Start a simulation?\n\nEverything you do from now on is real for everyone watching (phones get the predictions, overlays show it) until you End the simulation, which puts the event back as it is now.\n\nNot during the real event."))) return null;
            await startSim(); setLog([]); resetPlans(); return "Simulation started: the event as it was is saved. Press Next.";
          })}><FlaskConical size={15} /> Start simulation</button>
          {onClose && <button className="btn btn-ghost btn-sm" onClick={onClose}>Hide</button>}
        </div>
        <CheckpointsPanel simOn={false} admin={admin} say={say} />
        {log.length > 0 && <ol className="sim-log">{log.map((l, i) => <li key={i}>{l}</li>)}</ol>}
      </section>
    );
  }

  const mins = sim.shifted_min;
  return (
    <section className="card sim sim-on" aria-label="Simulator">
      <div className="sim-head">
        <span className="sim-title"><FlaskConical size={16} /> Simulation running <HelpLink slug="simulator" label="Simulator" /></span>
        <span className="small">since {new Date(sim.started_at!).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}{mins ? ` · ${mins >= 60 ? `${Math.floor(mins / 60)} h ${mins % 60} min` : `${mins} min`} of time simulated` : ""} · everything comes back when you end it</span>
        <span className="spacer" />
        <button className="btn btn-danger" disabled={!!busy} onClick={() => run("end", async () => {
          if (!(await ask("End the simulation?\n\nEvery result, draft, timer, prediction (and its coins) and schedule time goes back to how it was when you started, and so do the Crowd scouting and fantasy league switches. The test crowd is deleted with everything it did. Clips saved during it are removed from the list."))) return null;
          const r = await endSim(); resetPlans();
          if (hub.state.show.simNoPolls) hub.patch({ show: { simNoPolls: false } });
          return `Simulation ended: the event is back as it was${r?.test_spectators_removed ? `, ${r.test_spectators_removed} test spectators removed` : ""}${r?.clips_removed ? ` (${r.clips_removed} clip${r.clips_removed === 1 ? "" : "s"} from the simulation removed)` : ""}.`;
        })}><RotateCcw size={15} /> End and put everything back</button>
      </div>

      <div className="sim-row">
        <button className="btn btn-primary sim-next" disabled={!!busy} onClick={() => run("next", () => simNext(world, o))}>
          <SkipForward size={18} /> {busy === "next" ? "Working…" : "Next"}
        </button>
        <button className="btn" disabled={!!busy} onClick={() => run("set", () => simPlay(world, o, 1, say))} title="Every step until the set on air is finished"><Play size={15} /> Play out this set</button>
        <span className="row" style={{ gap: 6 }}>
          <select className="select select-sm" aria-label="How many sets" value={nSets} onChange={(e) => setNSets(Number(e.target.value))}>
            {[2, 3, 4, 5, 6, 8, 10, 12, 15, 99].map((k) => <option key={k} value={k}>{k === 99 ? "every set left" : `${k} sets`}</option>)}
          </select>
          <button className="btn" disabled={!!busy} onClick={() => run("sets", () => simPlay(world, o, nSets, say))} title="Whole sets one after another: drafts (each team by its style), line-ups, games and results, so the cabin screens' intelligence has a history to work from"><FastForward size={15} /> Play them</button>
        </span>
        <span className="muted small">{focus ? `${focus.status === "live" ? "On air" : "Next"}: ${focus.code} · ${nm.a} vs ${nm.b} · ${focus.score_a}–${focus.score_b}` : "No sets left"}{busy && busy !== "next" ? ` · ${busy === "start" || busy === "end" ? "" : "playing…"}` : ""}</span>
      </div>

      <div className="sim-controls">
        <label>Who wins the set
          <div className="seg" role="group">
            {([["a", nm.a], ["b", nm.b], ["random", "Random"]] as const).map(([v, l]) => <button key={v} aria-pressed={o.winner === v} onClick={() => set({ winner: v })}>{l}</button>)}
          </div>
        </label>
        <label>How close
          <div className="seg" role="group">
            {([["sweep", focus?.best_of === 5 ? "3–0" : "2–0"], ["close", "Goes the distance"], ["random", "Random"]] as const).map(([v, l]) => <button key={v} aria-pressed={o.result === v} onClick={() => set({ result: v })}>{l}</button>)}
          </div>
        </label>
        <label>Game length
          <select className="input input-sm" value={o.game} onChange={(e) => set({ game: Number(e.target.value) })}>
            {[[20, "20 min"], [30, "30 min"], [40, "40 min"], [55, "55 min"], [75, "75 min"], [0, "Random 25–55"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label>Changeover
          <select className="input input-sm" value={o.gap} onChange={(e) => set({ gap: Number(e.target.value) })}>
            {[3, 5, 10, 15, 25].map((v) => <option key={v} value={v}>{v} min</option>)}
          </select>
        </label>
        <label>Drafts
          <select className="input input-sm" value={o.draft} onChange={(e) => set({ draft: Number(e.target.value) })}>
            {[5, 10, 15, 25, 40].map((v) => <option key={v} value={v}>{v} min</option>)}
          </select>
        </label>
        <label className="sim-check" title="Each step moves the clock by its length, so the Timing card sees real durations">
          <input type="checkbox" checked={o.realistic} onChange={(e) => set({ realistic: e.target.checked })} /> Realistic time
        </label>
        <label className="sim-check" title="Off: the automations don't open who-wins predictions or polls while the simulation runs, so sets play straight through. Turn it back on any time; ending the simulation turns it back on.">
          <input type="checkbox" checked={!hub.state.show.simNoPolls} onChange={(e) => hub.patch({ show: { simNoPolls: !e.target.checked } })} /> Predictions and polls
        </label>
      </div>

      <div className="sim-row">
        <span className="sim-l"><Timer size={14} /> Time passes</span>
        {[5, 15, 30, 60, 120].map((m) => (
          <button key={m} className="btn btn-sm" disabled={!!busy} onClick={() => run("jump", async () => { await simJump(m); return `${m >= 60 ? `${m / 60} h` : `${m} min`} passed: the timers, predictions and countdowns moved on.`; })}>+{m >= 60 ? `${m / 60} h` : `${m} min`}</button>
        ))}
        <span className="sim-l">Schedule: {focus?.code ?? "the set"}'s slot</span>
        {([[0, "starts now"], [-15, "was due 15 min ago"], [-45, "45 min ago"], [20, "in 20 min"]] as const).map(([m, l]) => (
          <button key={m} className="btn btn-sm" disabled={!!busy || !focus || !plan} onClick={() => run("plan", () => lineUpSchedule(plan ?? [], series, focus!, m))}>{l}</button>
        ))}
      </div>

      <SimSkip series={series} teams={teams} busy={busy} run={run} go={(x) => simSkipTo(world, { ...x, o, plan })} />

      <SimCrowd busy={busy} run={run} />

      <CheckpointsPanel simOn admin={admin} say={say} />
      {log.length > 0 && <ol className="sim-log" aria-live="polite">{log.map((l, i) => <li key={i}>{l}</li>)}</ol>}
    </section>
  );
}

/**
 * Skip to: straight to any set on the schedule at a chosen stage, every set before it played out at once (drafts,
 * game log, crew notes), with who wins each one picked here (lib/simInstant.ts).
 */
function SimSkip({ series, teams, busy, run, go }: {
  series: Series[]; teams: PublishedTeam[]; busy: string | null;
  run: (label: string, f: () => Promise<unknown>) => Promise<void>;
  go: (x: { targetId: string; stage: SkipStage; picks: SkipPicks; notes: boolean }) => Promise<string>;
}) {
  const open = [...series].sort((a, b) => a.position - b.position).filter((s) => s.status !== "done");
  const [target, setTarget] = useState<string>("");
  const [stage, setStage] = useState<SkipStage>("drafted");
  const [notes, setNotes] = useState(true);
  const [picks, setPicks] = useState<SkipPicks>({});
  const [show, setShow] = useState(false);
  const t = open.find((s) => s.id === target) ?? open[1] ?? open[0];
  if (!t) return null;
  const fill = setsBefore(series, t.id);
  const nm = (s: Series, side: "a" | "b") => sideName(s, side, series, teams);
  return (
    <div className="sim-skip">
      <div className="sim-row">
        <span className="sim-l"><Zap size={14} /> Skip to</span>
        <select className="select select-sm" aria-label="Set to skip to" value={t.id} onChange={(e) => setTarget(e.target.value)}>
          {open.map((s) => <option key={s.id} value={s.id}>{s.code}: {nm(s, "a")} vs {nm(s, "b")}</option>)}
        </select>
        <select className="select select-sm" aria-label="Stage" value={stage} onChange={(e) => setStage(e.target.value as SkipStage)}>
          {SKIP_STAGES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <label className="sim-check" title="Each game gets 0-2 made-up crew notes from templates, written around who won (End removes them)">
          <input type="checkbox" checked={notes} onChange={(e) => setNotes(e.target.checked)} /> Crew notes
        </label>
        <button className="btn btn-sm btn-ghost" onClick={() => setShow((v) => !v)} disabled={!fill.length}>
          {fill.length ? `Who wins the ${fill.length} set${fill.length === 1 ? "" : "s"} before ${show ? "▴" : "▾"}` : "Nothing to play before it"}
        </button>
        <button className="btn btn-primary btn-sm" disabled={!!busy} onClick={() => run("skip", () => go({ targetId: t.id, stage, picks, notes }))}>
          <Zap size={14} /> {busy === "skip" ? "Skipping…" : "Skip"}
        </button>
      </div>
      {show && fill.length > 0 && (
        <div className="sim-skip-picks">
          {fill.map((s) => {
            const v = picks[s.id] ?? "random";
            const set = (p: "a" | "b" | "random") => setPicks((x) => ({ ...x, [s.id]: p }));
            return (
              <div key={s.id} className="sim-skip-pick">
                <b>{s.code}</b>
                <div className="seg" role="group" aria-label={`Who wins ${s.code}`}>
                  <button aria-pressed={v === "a"} onClick={() => set("a")}>{nm(s, "a")}</button>
                  <button aria-pressed={v === "random"} onClick={() => set("random")}>Random</button>
                  <button aria-pressed={v === "b"} onClick={() => set("b")}>{nm(s, "b")}</button>
                </div>
              </div>
            );
          })}
          <span className="muted small">"How close" above sets the scores. Sets decided by earlier results (the Grand Final) show their seeds until then.</span>
        </div>
      )}
    </div>
  );
}
