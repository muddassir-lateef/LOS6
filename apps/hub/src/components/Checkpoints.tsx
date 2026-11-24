// Live → Simulator → Checkpoints (lib/checkpoints.ts): save the whole event under a name, load it back
// as a rehearsal (inside a simulation) or, for admins, for real (undoable: the event as it was is saved
// first). Shown in the simulator panel, running or not.

import { Bookmark, Download, Trash2, Upload } from "lucide-react";
import { useState } from "react";
import { ask } from "../lib/confirm";
import { deleteCheckpoint, loadCheckpoint, saveCheckpoint, suggestName, summaryText, useCheckpoints } from "../lib/checkpoints";
import { nextSeries, useSeries } from "../lib/series";
import { HelpLink } from "./HelpDrawer";

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Karachi", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });

export function CheckpointsPanel({ simOn, admin, say }: { simOn: boolean; admin: boolean; say: (t: string) => void }) {
  const rows = useCheckpoints();
  const series = useSeries() ?? [];
  const [name, setName] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState(() => { try { return localStorage.getItem("los6.cpOpen") !== "0"; } catch { return true; } });
  const toggle = () => { const n = !open; setOpen(n); try { localStorage.setItem("los6.cpOpen", n ? "1" : "0"); } catch {} };
  const live = series.find((s) => s.status === "live")?.code ?? null;
  const lastDone = [...series].filter((s) => s.status === "done").sort((a, b) => b.position - a.position)[0]?.code ?? null;
  const placeholder = suggestName(lastDone, live);
  const run = async (key: string, f: () => Promise<string | null>) => {
    setBusy(key);
    try { const r = await f(); if (r) say(r); } catch (e) { say(`Couldn't: ${(e as Error).message}`); }
    setBusy(null);
  };
  const next = nextSeries(series);
  return (
    <div className="cp" aria-label="Checkpoints">
      <div className="cp-head">
        <button className="cp-toggle" aria-expanded={open} onClick={toggle}><Bookmark size={14} /> Checkpoints {rows ? <span className="muted">({rows.length})</span> : null}</button>
        <HelpLink slug="checkpoints" label="Checkpoints" />
        <span className="muted small">Save the whole event under a name, load it back later.{simOn ? " Saved now = the simulated results." : ""}</span>
      </div>
      {open && (
        <>
          <form className="cp-save" onSubmit={(e) => { e.preventDefault(); run("save", async () => { const r = await saveCheckpoint(name.trim() || placeholder); setName(""); return `Checkpoint “${r.name}” saved.`; }); }}>
            <input className="input input-sm" value={name} maxLength={60} placeholder={placeholder} onChange={(e) => setName(e.target.value)} aria-label="Checkpoint name" />
            <button className="btn btn-sm" disabled={!!busy}><Download size={14} /> {busy === "save" ? "Saving…" : "Save checkpoint"}</button>
          </form>
          {rows && rows.length === 0 && <p className="muted small">None yet. Save one at the end of a day, before the Grand Final, or at any moment you'd like to come back to{next ? ` (e.g. before ${next.code})` : ""}.</p>}
          {rows && rows.length > 0 && (
            <ul className="cp-list">
              {rows.map((c) => (
                <li key={c.id} className="cp-row">
                  <span className="cp-what">
                    <b>{c.name}</b>
                    {c.during_sim && <span className="cp-tag sim" title="Saved while a simulation was running: its results are simulated">simulated</span>}
                    {c.auto && <span className="cp-tag" title="Saved by itself when a checkpoint was loaded for real: load it to undo that">undo point</span>}
                    <small>{summaryText(c.summary)} · saved {when(c.created_at)}{c.note ? ` · ${c.note}` : ""}</small>
                  </span>
                  <span className="cp-acts">
                    <button className="btn btn-sm btn-primary" disabled={!!busy} title={simOn ? "Replaces the simulation's results with this checkpoint; End simulation still puts today's event back" : "Starts a simulation and loads this checkpoint into it; End simulation puts today's event back"}
                      onClick={() => run(`sim-${c.id}`, async () => {
                        if (!(await ask(simOn ? `Load “${c.name}” into the simulation?\n\nThe simulation's results are replaced by the checkpoint's. End simulation still puts today's event back.` : `Rehearse from “${c.name}”?\n\nA simulation starts and the checkpoint is loaded into it: everyone watching sees it until you End the simulation, which puts today's event back.`))) return null;
                        const r = await loadCheckpoint(c.id, "sim");
                        return `Loaded “${c.name}” into ${r.started_sim ? "a new simulation" : "the simulation"}. End simulation puts today's event back.`;
                      })}>
                      <Upload size={14} /> {busy === `sim-${c.id}` ? "Loading…" : simOn ? "Load into simulation" : "Rehearse from here"}
                    </button>
                    {admin && !simOn && (
                      <button className="btn btn-sm btn-danger" disabled={!!busy} title="Replaces the event with this checkpoint (admins). The event as it is now is saved first, so Undo works"
                        onClick={() => run(`real-${c.id}`, async () => {
                          if (!(await ask(`Load “${c.name}” for real?\n\nThe event's results, game log, drafts, timers, polls and coins, crowns, schedule times and broadcast state are replaced by the checkpoint's.${c.during_sim ? "\n\nThis checkpoint was saved during a simulation: its results are simulated." : ""}\n\nThe event as it is now is saved first as “Before loading ${c.name}”, so you can load that to undo it.`))) return null;
                          await loadCheckpoint(c.id, "real");
                          return `Loaded “${c.name}” for real. The event as it was is saved as “Before loading ${c.name}” (Undo loads it).`;
                        })}>
                        Load for real
                      </button>
                    )}
                    <button className="btn btn-sm btn-ghost" disabled={!!busy} aria-label={`Delete ${c.name}`} title="Delete this checkpoint"
                      onClick={() => run(`del-${c.id}`, async () => {
                        if (!(await ask(`Delete the checkpoint “${c.name}”?\n\nThe event isn't changed; only this saved copy goes.`))) return null;
                        await deleteCheckpoint(c.id);
                        return `Checkpoint “${c.name}” deleted.`;
                      })}><Trash2 size={14} /></button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
