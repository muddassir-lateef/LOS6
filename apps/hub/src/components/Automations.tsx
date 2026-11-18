// Live → Automations ("when this happens → do these steps") and the strip under the top
// bar that shows what's running on any dashboard, with Cancel and Stop all.
// The engine and the rules live in lib/automations.ts.

import { offerUndo } from "../lib/undo";
import { supabase } from "../lib/auth";
import { CircleAlert, Hand, Loader2, OctagonX, PenLine, Play, Plus, ShieldQuestion, Trash2, Workflow } from "lucide-react";
import { lazyNamed } from "../lib/lazyRetry";
import { ErrorBoundary } from "./ErrorBoundary";
// the whiteboard loads when first opened
const AutomationBoard = lazyNamed(() => import("./AutomationBoard"), "AutomationBoard");
import { Suspense, useEffect, useState } from "react";
import {
  AUTO, deleteAutomation, describeStep, describeTrigger, saveAutomation, switchAutomation, TEMPLATES, normalize,
  type Automation, type AutomationEngine,
} from "../lib/automations";
import { lahoreTime } from "../lib/series";
import { HelpLink } from "./HelpDrawer";

const isRunning = (a: Automation) =>
  (a.run_status === "running" || a.run_status === "asking") && !!a.run_started_at && Date.now() - Date.parse(a.run_started_at) < 6 * 60000;

export function AutomationsPanel({ engine }: { engine: AutomationEngine }) {
  const { rows, catalog } = engine;
  const [err, setErr] = useState<string | null>(null);
  const [pick, setPick] = useState("");
  /** the whiteboard: "new", or the automation being edited */
  const [board, setBoard] = useState<"new" | string | null>(null);
  const list = rows ?? [];
  const on = list.filter((a) => a.enabled).length;
  const tryIt = (p: Promise<unknown>) => p.then(() => setErr(null), (e) => setErr((e as Error).message));

  const addTemplate = (key: string) => {
    const t = TEMPLATES.find((x) => x.key === key);
    if (!t) return;
    setPick("");
    tryIt((async () => {
      const r = normalize({ trigger: t.trigger, steps: t.steps, cooldown: t.cooldown }, catalog);
      const id = await saveAutomation({ name: t.name, enabled: false, ...r });
      offerUndo(`Automation “${t.name}” added`, () => deleteAutomation(id));
    })());
  };

  return (
    <section className="card auto-card" aria-labelledby="auto-title">
      <div className="card-head">
        <h2 className="card-title" id="auto-title"><Workflow size={16} /> Automations</h2>
        <HelpLink slug="copilot" label="Automations" />
        <span className={`pill ${on ? "pill-ok" : ""}`}>{on} on</span>
        <div className="auto-head-actions">
          <button className="btn btn-sm btn-primary" onClick={() => setBoard("new")} disabled={list.length >= AUTO.max} title="Draw one on the whiteboard: triggers, checks and actions, linked up">
            <Plus size={14} /> Draw a new one
          </button>
          <label className="sr-only" htmlFor="auto-add">Add a ready-made automation</label>
          <select id="auto-add" className="select" value={pick} disabled={list.length >= AUTO.max}
            onChange={(e) => { setPick(e.target.value); addTemplate(e.target.value); }}>
            <option value="">{list.length >= AUTO.max ? `Full (${AUTO.max})` : "+ Add a ready-made one…"}</option>
            {TEMPLATES.map((t) => <option key={t.key} value={t.key}>{t.name}</option>)}
          </select>
          <button className="btn btn-sm btn-danger" onClick={() => tryIt(engine.stopAll())} disabled={!list.some((a) => a.enabled || isRunning(a))}>
            <OctagonX size={14} /> Stop all
          </button>
        </div>
      </div>
      <div className="card-body stack">
        <p className="muted xs">
          “When this happens → do these steps.” They run while a dashboard is open (the one connected to OBS goes first) and fire once,
          however many dashboards are open. What an automation changes never sets off another one. Steps that need your OK (going live,
          paying out, finishing a series) stop and ask on the dashboard running it. New ones start <b>off</b>: press Test, then switch on.
          <b> Draw a new one</b> (or <b>Edit</b> any of them) opens the whiteboard: When cards, Do cards and Check cards with yes / no ways, linked up, with waits on the links.
          Or ask Copilot: “when a game is won, show the winner’s lower third”.
        </p>
        {err && <p className="error-text small" role="alert">{err}</p>}
        {!list.length && <p className="small muted">No automations yet. Add a ready-made one above, or describe one to Copilot.</p>}
        <ul className="auto-list">
          {list.map((a) => <AutomationRow key={a.id} a={a} engine={engine} onError={setErr} onEdit={() => setBoard(a.id)} />)}
        </ul>
      </div>
      {board && (
        <ErrorBoundary key={board} name="The whiteboard">
          <Suspense fallback={null}>
            <AutomationBoard engine={engine} row={board === "new" ? null : list.find((a) => a.id === board) ?? null} onClose={() => setBoard(null)} />
          </Suspense>
        </ErrorBoundary>
      )}
    </section>
  );
}

function AutomationRow({ a, engine, onError, onEdit }: { a: Automation; engine: AutomationEngine; onError: (e: string | null) => void; onEdit: () => void }) {
  const running = isRunning(a);
  const tryIt = (p: Promise<unknown>) => p.then(() => onError(null), (e) => onError((e as Error).message));
  return (
    <li className={`auto-item${a.enabled ? " is-on" : ""}${running ? " is-running" : ""}`}>
      <div className="auto-item-head">
        <button className={`btn btn-sm auto-switch ${a.enabled ? "btn-on" : ""}`} aria-pressed={a.enabled} onClick={() => tryIt(switchAutomation(a.id, !a.enabled).then(() => offerUndo(`“${a.name}” switched ${a.enabled ? "off" : "on"}`, () => switchAutomation(a.id, a.enabled))))}
          title={a.enabled ? "Switch off" : "Switch on"}>{a.enabled ? "On" : "Off"}</button>
        <b className="auto-name">{a.name}</b>
        <span className="auto-actions">
          {running
            ? <button className="btn btn-sm btn-danger" onClick={() => tryIt(engine.cancel(a.id))}><Hand size={13} /> Cancel</button>
            : <button className="btn btn-sm" onClick={() => tryIt(engine.test(a.id))} title="Run it once now (its steps really happen)"><Play size={13} /> Test</button>}
          <button className="btn btn-sm" onClick={onEdit} disabled={running} title={running ? "Wait for it to finish" : "Open it on the whiteboard"}><PenLine size={13} /> Edit</button>
          <button className="btn btn-ghost btn-icon btn-sm" aria-label={`Delete ${a.name}`} title="Delete"
            onClick={() => tryIt(deleteAutomationUndoable(a))}><Trash2 size={14} /></button>
        </span>
      </div>
      <b className="auto-when">{describeTrigger(a.trigger)}</b>
      <ol className="auto-steps">
        {a.steps.map((s, i) => (
          <li key={i} className={running && a.run_step === i ? "is-now" : undefined}>
            {running && a.run_step === i && <Loader2 size={12} className="spin" />} {describeStep(s, engine.catalog)}
          </li>
        ))}
      </ol>
      <p className="xs muted auto-last">
        {a.last_run_at ? <>Last ran {lahoreTime(a.last_run_at)} · {running ? (a.run_status === "asking" ? "waiting for an OK" : "running") : a.run_status}{a.run_note && !running ? ` · ${a.run_note}` : ""} · {a.runs} run{a.runs === 1 ? "" : "s"}</> : "Hasn’t run yet"}
        {" · "}can run again after {a.cooldown_secs} s
      </p>
    </li>
  );
}

/**
 * Under the top bar on every tab: what's running anywhere (Cancel, Stop all), and the
 * Allow / Deny card when an automation running on this dashboard reaches a step that asks.
 */
export function AutomationStrip({ engine }: { engine: AutomationEngine }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, []);
  const running = (engine.rows ?? []).filter(isRunning);
  const ask = engine.asking;
  if (!running.length && !ask) return null;
  return (
    <div className="auto-strip" role="status">
      {running.map((a) => (
        <div key={a.id} className="auto-run">
          {a.run_status === "asking" ? <ShieldQuestion size={15} /> : <Loader2 size={15} className="spin" />}
          <span><b>{a.name}</b> · step {(a.run_step ?? 0) + 1}/{a.steps.length}{a.run_note ? `: ${a.run_note}` : ""}
            {!engine.localRuns.includes(a.id) && <span className="muted"> (on another dashboard)</span>}</span>
          <button className="btn btn-sm" onClick={() => engine.cancel(a.id)}><Hand size={13} /> Cancel</button>
        </div>
      ))}
      {ask && (
        <div className="cop-ask auto-ask" role="alertdialog" aria-label={`Allow ${ask.action.label}?`}>
          <div className="row"><span className="cop-ask-tag">Automation needs your OK</span><span className="mono xs muted">{ask.automation} · {Math.max(0, Math.ceil((ask.until - Date.now()) / 1000))} s</span></div>
          <b>{ask.action.label}?</b>
          <span className="small">{ask.action.description}</span>
          {Object.keys(ask.args).length > 0 && (
            <dl className="cop-ask-args">
              {Object.entries(ask.args).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{typeof v === "string" ? v : JSON.stringify(v)}</dd></div>)}
            </dl>
          )}
          <div className="row">
            <button className="btn btn-primary grow" onClick={() => ask.resolve(true)}>Allow</button>
            <button className="btn grow" onClick={() => ask.resolve(false)}>Skip this step</button>
          </div>
          <span className="xs muted">No answer in {AUTO.askSecs / 60} minutes = skipped.</span>
        </div>
      )}
      <button className="btn btn-sm btn-danger auto-stopall" onClick={() => engine.stopAll()}><OctagonX size={14} /> Stop all automations</button>
      {!ask && running.some((a) => a.run_status === "asking" && !engine.localRuns.includes(a.id)) && (
        <p className="xs muted"><CircleAlert size={12} /> A step is waiting for an OK on the dashboard running it.</p>
      )}
    </div>
  );
}

/** Deletes an automation; undo puts the same row back (its id, steps and switch). */
async function deleteAutomationUndoable(a: Automation) {
  const { data } = await supabase.from("automations").select("*").eq("id", a.id);
  await deleteAutomation(a.id);
  offerUndo(`Automation “${a.name}” deleted`, async () => {
    const { error } = await supabase.from("automations").insert(data ?? []);
    if (error) throw new Error(error.message);
  });
}
