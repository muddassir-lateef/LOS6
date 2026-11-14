// Undo for the crew's buttons. Anything that changes shared state offers an undo right
// after it runs: a bar at the bottom of the dashboard ("Game 2 ended · Undo") for a while,
// and Ctrl+Z (outside text boxes) undoes the latest one. The last few stay in the bar's
// list, so a mistake noticed a minute later can still be taken back.
//
// Callers: offerUndo("Game 2 ended", () => restore()). Works from any code (lib functions,
// Copilot actions); the bar is mounted once, in Control.
//
// Every change offered here also goes to the shared activity log (table activity_log,
// migration 0045), so everyone sees who did what on any dashboard (ActivityFeed). An
// entry can be undone from the feed by the person who made it, while their dashboard
// still holds its undo (this session, the last few).

import { Bot, History, RotateCcw, Undo2, Workflow, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { BroadcastAction } from "./actions";
import { supabase } from "./auth";

type Entry = { id: number; text: string; at: number; undo: () => unknown; logId?: Promise<number | null> };
export type Source = "button" | "copilot" | "automation";

// who is using this dashboard, and what's making changes right now (Copilot / an automation)
let me: { id: string | null; name: string } = { id: null, name: "" };
export const setActivityUser = (id: string | null, name: string) => { me = { id, name }; };
let source: Source = "button";
/** Runs fn with its changes logged as made by Copilot or an automation. */
export async function asSource<T>(s: Source, fn: () => Promise<T>): Promise<T> {
  const prev = source;
  source = s;
  try { return await fn(); } finally { source = prev; }
}

/** Adds a line to the shared activity log (best effort; never blocks the change). Returns its id. */
export function logActivity(text: string): Promise<number | null> {
  if (!me.id) return Promise.resolve(null);
  return Promise.resolve(supabase.from("activity_log").insert({ by: me.id, by_name: me.name.slice(0, 60) || null, text: text.slice(0, 300), source }).select("id").single())
    .then(({ data }) => (data?.id as number) ?? null, () => null);
}

const KEEP = 8;              // how many recent actions can still be undone
const SHOW_MS = 12_000;      // how long the bar stays up after an action
let entries: Entry[] = [];
let seq = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Registers an action that can be taken back. Returns its id. */
export function offerUndo(text: string, undo: () => unknown) {
  const e: Entry = { id: ++seq, text, at: Date.now(), undo, logId: logActivity(text) };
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
    e.logId?.then((id) => { if (id) supabase.from("activity_log").update({ undone_at: new Date().toISOString() }).eq("id", id).then(() => {}); });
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
    { id: "activity.read", label: "What has the crew been doing", risk: "safe",
      description: "The shared activity log: recent changes by everyone (who, what, when, made by a button, Copilot or an automation, and whether it was undone). Read-only.",
      params: [{ name: "limit", type: "number", description: "How many (default 30, max 100)", optional: true, min: 1, max: 100 }],
      run: async (a) => {
        const { data, error } = await supabase.from("activity_log").select("*").order("at", { ascending: false }).limit(Math.min(100, Number(a?.limit) || 30));
        if (error) throw new Error(error.message);
        return (data as LogRow[]).map((r) => `${new Date(r.at).toLocaleString("en-GB", { timeZone: "Asia/Karachi", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} ${r.by_name ?? "someone"}${r.source !== "button" ? ` (${r.source})` : ""}: ${r.text}${r.undone_at ? " [undone]" : ""}`).join("\n").slice(0, 7000) || "Nothing logged yet.";
      } },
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

/** Undo by the activity log's id (from the feed): only for entries this dashboard still holds. */
async function undoByLog(logId: number) {
  for (const e of entries) if ((await e.logId) === logId) return runUndo(e.id);
}

type LogRow = { id: number; at: string; by: string | null; by_name: string | null; text: string; source: Source; undone_at: string | null };

/** The shared activity feed: what everyone did, newest first, live. */
export function ActivityFeed({ onClose }: { onClose: () => void }) {
  const [rows, setRows] = useState<LogRow[] | null>(null);
  const [mine, setMine] = useState<Map<number, number>>(new Map()); // log id → local entry id
  const [tick, bump] = useState(0);
  useEffect(() => {
    let alive = true;
    const load = () => supabase.from("activity_log").select("*").order("at", { ascending: false }).limit(100)
      .then(({ data }) => { if (alive && data) setRows(data as LogRow[]); });
    load();
    const ch = supabase.channel("activity-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "*", schema: "public", table: "activity_log" }, load)
      .subscribe((s) => s === "SUBSCRIBED" && load());
    const l = () => bump((n) => n + 1);
    listeners.add(l);
    return () => { alive = false; supabase.removeChannel(ch); listeners.delete(l); };
  }, []);
  // which log rows this dashboard can still undo: worked out when the feed or the undo list
  // changes, and only stored when it's different (storing a new Map every render looped forever)
  useEffect(() => {
    let alive = true;
    Promise.all(entries.map(async (e) => [await e.logId, e.id] as const)).then((pairs) => {
      if (!alive) return;
      const next = new Map(pairs.filter(([l]) => l).map(([l, id]) => [l as number, id]));
      setMine((was) => (was.size === next.size && [...next].every(([k, v]) => was.get(k) === v) ? was : next));
    });
    return () => { alive = false; };
  }, [rows, tick]);
  const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  let lastDay = "";
  return (
    <aside className="act-feed" aria-label="Activity">
      <div className="act-head">
        <b><History size={16} /> Activity</b>
        <span className="muted xs">Everyone’s changes, live</span>
        <span className="spacer" />
        <button className="btn btn-ghost btn-icon btn-sm" aria-label="Close" onClick={onClose}><X size={15} /></button>
      </div>
      <ol className="act-list">
        {rows === null && <li className="muted small">Loading…</li>}
        {rows?.length === 0 && <li className="muted small">Nothing yet. Changes anyone makes show up here.</li>}
        {rows?.map((r) => {
          const d = day(r.at), head = d !== lastDay ? (lastDay = d) : null;
          const canUndo = !r.undone_at && r.by === me.id && mine.has(r.id);
          return (
            <li key={r.id} className={r.undone_at ? "is-undone" : ""}>
              {head && <span className="act-day">{head}</span>}
              <span className="act-time mono">{new Date(r.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</span>
              <span className="act-text">
                <b>{r.by === me.id ? "You" : r.by_name || "Someone"}</b>{r.source === "copilot" ? <span className="act-src"><Bot size={11} /> Copilot</span> : r.source === "automation" ? <span className="act-src"><Workflow size={11} /> automation</span> : null}
                {" "}{r.text}{r.undone_at && <span className="act-undone"> · undone</span>}
              </span>
              {canUndo && <button className="btn btn-sm btn-ghost" onClick={() => undoByLog(r.id)}><Undo2 size={13} /> Undo</button>}
            </li>
          );
        })}
      </ol>
      <p className="muted xs act-foot">You can undo your own recent changes here (this dashboard, the last {KEEP}). Someone else’s: ask them, or put it right by hand.</p>
    </aside>
  );
}

const typing = (el: Element | null) => !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || (el as HTMLElement).isContentEditable);

/** "Recent (3)" in the top bar: opens the list of recent changes this dashboard can still undo. */
export function RecentButton() {
  const [, bump] = useState(0);
  useEffect(() => {
    const l = () => bump((n) => n + 1);
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);
  if (!entries.length) return null;
  return (
    <button className="btn btn-sm btn-ghost" onClick={() => dispatchEvent(new Event("los6:undo-list"))} title="Recent changes on this dashboard you can still undo">
      <RotateCcw size={14} /> Recent ({entries.length})
    </button>
  );
}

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

  // the top bar's Recent button opens the list
  useEffect(() => {
    const open = () => { setList(true); setNow(Date.now()); };
    addEventListener("los6:undo-list", open);
    return () => removeEventListener("los6:undo-list", open);
  }, []);

  if (!up) return null;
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
