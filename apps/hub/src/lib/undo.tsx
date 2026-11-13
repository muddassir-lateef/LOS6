// Undo for the crew's buttons. Anything that changes shared state offers an undo right
// after it runs: a bar at the bottom of the dashboard ("Game 2 ended · Undo") for a while,
// and Ctrl+Z (outside text boxes) undoes the latest one. The last few stay in the bar's
// list, so a mistake noticed a minute later can still be taken back.
//
// Callers: offerUndo("Game 2 ended", () => restore()). Works from any code (lib functions,
// Copilot actions); the bar is mounted once, in Control.

import { RotateCcw, Undo2, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { BroadcastAction } from "./actions";

type Entry = { id: number; text: string; at: number; undo: () => unknown };

const KEEP = 8;              // how many recent actions can still be undone
const SHOW_MS = 12_000;      // how long the bar stays up after an action
let entries: Entry[] = [];
let seq = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Registers an action that can be taken back. Returns its id. */
export function offerUndo(text: string, undo: () => unknown) {
  const e = { id: ++seq, text, at: Date.now(), undo };
  entries = [e, ...entries].slice(0, KEEP);
  emit();
  return e.id;
}

let undoError: string | null = null;
let dismissed = 0;           // the bar was closed at this time; older entries stay in Recent
async function runUndo(id: number) {
  const e = entries.find((x) => x.id === id);
  if (!e) return;
  entries = entries.filter((x) => x.id !== id);
  undoError = null;
  emit();
  try {
    await e.undo();
  } catch (err) {
    undoError = `Couldn’t undo “${e.text}”: ${(err as Error)?.message ?? err}`;
    emit();
  }
}

/** For tests and Copilot: the actions that can still be undone, newest first. */
export const undoable = () => entries.map(({ id, text, at }) => ({ id, text, at }));
export const undoLatest = () => (entries[0] ? runUndo(entries[0].id) : Promise.resolve());

/**
 * Copilot's undo: undo.list (safe) shows what can still be taken back; undo.run (sensitive,
 * Allow first) undoes one by its number, or the latest. Same list as the bar.
 */
export function undoActions(): BroadcastAction[] {
  const pick = (a?: Record<string, unknown>) => {
    const n = a?.id === undefined || a?.id === "" ? entries[0]?.id : Number(a.id);
    const e = entries.find((x) => x.id === n);
    if (!e) throw new Error(entries.length ? `Nothing with number ${a?.id}. Can be undone: ${entries.map((x) => `#${x.id} ${x.text}`).join("; ")}` : "There's nothing to undo.");
    return e;
  };
  return [
    { id: "undo.list", label: "List what can be undone", risk: "safe",
      description: "The last few changes made from this dashboard (buttons and your own actions) that can still be undone, newest first, with their numbers.",
      run: async () => entries.length ? entries.map((e) => `#${e.id} ${e.text} (${Math.round((Date.now() - e.at) / 1000)}s ago)`).join("\n") : "Nothing to undo." },
    { id: "undo.run", label: "Undo a change", risk: "sensitive",
      description: "Take back one change from undo.list: puts things back exactly as they were before it. Empty id = the latest change.",
      params: [{ name: "id", type: "number", description: "Its number from undo.list; empty = the latest", optional: true }],
      preview: (a) => { try { return `Undo: ${pick(a).text}.`; } catch (e) { return (e as Error).message; } },
      run: async (a) => {
        const e = pick(a);
        await runUndo(e.id);
        if (undoError) throw new Error(undoError);
        return `Undone: ${e.text}.`;
      } },
  ];
}

const typing = (el: Element | null) => !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || (el as HTMLElement).isContentEditable);

export function UndoBar() {
  const [, bump] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [list, setList] = useState(false);
  useEffect(() => {
    const l = () => { bump((n) => n + 1); setNow(Date.now()); };
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);
  // re-render while the bar is up, so it hides on time
  const latest = entries[0];
  const up = (latest && latest.at > dismissed && now - latest.at < SHOW_MS) || list || !!undoError;
  useEffect(() => {
    if (!up) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [up]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z" && !typing(document.activeElement) && entries.length) {
        e.preventDefault();
        undoLatest();
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  if (!up) {
    return entries.length ? (
      <button className="undo-peek btn btn-sm" onClick={() => setList(true)} title="Take back a recent action">
        <RotateCcw size={14} /> Recent ({entries.length})
      </button>
    ) : null;
  }
  const ago = (t: number) => { const s = Math.round((now - t) / 1000); return s < 60 ? `${s}s ago` : `${Math.floor(s / 60)} min ago`; };
  return (
    <div className="undo-bar" role="status" aria-live="polite">
      {undoError && <p className="error-text small">{undoError}</p>}
      {(list ? entries : latest ? [latest] : []).map((e) => (
        <div key={e.id} className="undo-row">
          <span className="undo-text">{e.text}</span>
          <span className="muted xs">{ago(e.at)}</span>
          <button className="btn btn-sm" onClick={() => runUndo(e.id)}><Undo2 size={14} /> Undo{e === latest && <span className="kbd">Ctrl Z</span>}</button>
        </div>
      ))}
      <div className="undo-foot">
        {!list && entries.length > 1 && <button className="btn btn-ghost btn-sm" onClick={() => setList(true)}>Earlier ({entries.length - 1})</button>}
        <button className="btn btn-ghost btn-icon btn-sm" aria-label="Hide" onClick={() => { setList(false); undoError = null; dismissed = Date.now(); bump((n) => n + 1); }}><X size={14} /></button>
      </div>
    </div>
  );
}
