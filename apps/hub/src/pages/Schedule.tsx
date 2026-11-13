// Dashboard → Schedule: the event's run sheet (arrivals, matches, meals, ceremonies,
// broadcast and logistics tasks). Admins only and standalone for now.

import { AlarmClock, Check, Copy, Download, Pencil, Plus, Printer, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { offerUndo } from "../lib/undo";
import { supabase } from "../lib/auth";
import { EVENT } from "../lib/event";

type Kind = "arrival" | "match" | "showmatch" | "meal" | "break" | "ceremony" | "broadcast" | "logistics" | "other";
type Item = {
  id: string; day: string; starts: string; ends: string | null; title: string; kind: Kind;
  place: string | null; owner: string | null; notes: string | null; done: boolean;
};
type DraftItem = Omit<Item, "id" | "done"> & { id?: string };

const KINDS: { v: Kind; label: string; color: string }[] = [
  { v: "arrival", label: "Arrival / departure", color: "#2f6fd6" },
  { v: "match", label: "Match", color: "#9b1c1f" },
  { v: "showmatch", label: "Show match", color: "#c2410c" },
  { v: "meal", label: "Meal", color: "#2f8f4e" },
  { v: "break", label: "Break / buffer", color: "#6b7280" },
  { v: "ceremony", label: "Ceremony", color: "#b8893a" },
  { v: "broadcast", label: "Broadcast / tech", color: "#8a4fd6" },
  { v: "logistics", label: "Logistics", color: "#1f9fb0" },
  { v: "other", label: "Other", color: "#4b5563" },
];
const kindOf = (k: Kind) => KINDS.find((x) => x.v === k) ?? KINDS[KINDS.length - 1];

const hm = (t: string) => t.slice(0, 5);
/** "21:30" → "9:30 pm", "00:00" → "12:00 am". */
export const ampm = (t: string) => { const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`; };
/** Minutes from 06:00 of the item's day, so 00:30 sorts after 23:00 (play runs past midnight). */
const mins = (t: string) => { const [h, m] = t.split(":").map(Number); return (h < 6 ? h + 24 : h) * 60 + m; };
const fromMins = (n: number) => { const m = ((n % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
const dur = (a: string, b: string | null) => {
  if (!b) return null;
  let d = mins(b) - mins(a);
  if (d < 0) d += 1440;
  return d ? `${Math.floor(d / 60) ? `${Math.floor(d / 60)} h ` : ""}${d % 60 ? `${d % 60} min` : ""}`.trim() : null;
};
/** Real date-time of an item's start/end (times before 06:00 belong to the next calendar day). */
const at = (day: string, t: string) => {
  const d = new Date(`${day}T${hm(t)}:00`);
  if (Number(t.slice(0, 2)) < 6) d.setDate(d.getDate() + 1);
  return d;
};
const dayLabel = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
const dayTag = (d: string) => {
  const i = EVENT.days.indexOf(d);
  return i >= 0 ? `Day ${i + 1}` : d < EVENT.days[0] ? "Before" : "After";
};
const blank = (day: string): DraftItem => ({ day, starts: "12:00", ends: null, title: "", kind: "other", place: null, owner: null, notes: null });

export function Schedule() {
  const [items, setItems] = useState<Item[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [day, setDay] = useState<string>("all");
  const [kinds, setKinds] = useState<Kind[]>([]);
  const [owner, setOwner] = useState("");
  const [editing, setEditing] = useState<DraftItem | null>(null);
  const [delayFrom, setDelayFrom] = useState<Item | null>(null);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 30_000); return () => clearInterval(t); }, []);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from("schedule_items").select("*").order("day").order("starts");
    if (error) setError(error.message);
    else { setError(null); setItems(data as Item[]); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const days = useMemo(() => {
    const set = new Set<string>(items.map((i) => i.day));
    for (let d = new Date(EVENT.stayFrom + "T12:00:00"); d <= new Date(EVENT.stayTo + "T12:00:00"); d.setDate(d.getDate() + 1)) set.add(d.toISOString().slice(0, 10));
    return [...set].sort();
  }, [items]);
  const owners = useMemo(() => [...new Set(items.map((i) => i.owner?.trim()).filter(Boolean) as string[])].sort(), [items]);

  // now / next across the whole event
  const timeline = useMemo(() => [...items].sort((a, b) => +at(a.day, a.starts) - +at(b.day, b.starts)), [items]);
  const current = timeline.filter((i) => i.ends && at(i.day, i.starts) <= now && now < at(i.day, i.ends!) && !i.done).map((i) => i.id);
  const nextItem = timeline.find((i) => at(i.day, i.starts) > now && !i.done)?.id;

  const run = async (q: PromiseLike<{ error: { message: string } | null }>) => {
    const { error } = await q;
    if (error) setError(error.message); else load();
  };
  /** Full rows, so a change can be put back exactly. */
  const fullRows = async (ids: string[]) => {
    const { data, error } = await supabase.from("schedule_items").select("*").in("id", ids);
    if (error) throw new Error(error.message);
    return data ?? [];
  };
  const putBack = (rows: object[]) => async () => {
    const { error } = await supabase.from("schedule_items").upsert(rows);
    if (error) throw new Error(error.message);
    load();
  };
  const save = async (d: DraftItem) => {
    if (!d.title.trim()) return setError("Give the item a title.");
    const row = { day: d.day, starts: d.starts, ends: d.ends || null, title: d.title.trim(), kind: d.kind, place: d.place?.trim() || null, owner: d.owner?.trim() || null, notes: d.notes?.trim() || null, updated_at: new Date().toISOString() };
    try {
      if (d.id) {
        const was = await fullRows([d.id]);
        await run(supabase.from("schedule_items").update(row).eq("id", d.id));
        offerUndo(`“${row.title}” edited`, putBack(was));
      } else {
        const { data, error } = await supabase.from("schedule_items").insert(row).select("id").single();
        if (error) throw new Error(error.message);
        load();
        offerUndo(`“${row.title}” added`, async () => {
          const r = await supabase.from("schedule_items").delete().eq("id", data.id);
          if (r.error) throw new Error(r.error.message);
          load();
        });
      }
    } catch (e) { return setError((e as Error).message); }
    setEditing(null);
  };
  const remove = async (i: Item) => {
    try {
      const was = await fullRows([i.id]);
      await run(supabase.from("schedule_items").delete().eq("id", i.id));
      offerUndo(`“${i.title}” deleted`, async () => {
        const r = await supabase.from("schedule_items").insert(was);
        if (r.error) throw new Error(r.error.message);
        load();
      });
    } catch (e) { setError((e as Error).message); }
  };
  const toggleDone = (i: Item) => {
    setItems((xs) => xs.map((x) => (x.id === i.id ? { ...x, done: !x.done } : x)));
    run(supabase.from("schedule_items").update({ done: !i.done }).eq("id", i.id));
    offerUndo(`“${i.title}” ${i.done ? "marked not done" : "marked done"}`, async () => {
      const r = await supabase.from("schedule_items").update({ done: i.done }).eq("id", i.id);
      if (r.error) throw new Error(r.error.message);
      load();
    });
  };
  /** Push an item and everything after it that day by n minutes (negative = earlier). */
  const shift = async (from: Item, n: number) => {
    const later = items.filter((i) => i.day === from.day && mins(i.starts) >= mins(from.starts));
    const was = later.map((i) => ({ id: i.id, starts: i.starts, ends: i.ends }));
    offerUndo(`${later.length} item${later.length === 1 ? "" : "s"} from “${from.title}” moved ${Math.abs(n)} min ${n > 0 ? "later" : "earlier"}`, async () => {
      for (const w of was) {
        const r = await supabase.from("schedule_items").update({ starts: w.starts, ends: w.ends, updated_at: new Date().toISOString() }).eq("id", w.id);
        if (r.error) throw new Error(r.error.message);
      }
      load();
    });
    for (const i of later) {
      const { error } = await supabase.from("schedule_items").update({
        starts: fromMins(mins(i.starts) + n), ends: i.ends ? fromMins(mins(i.ends) + n) : null, updated_at: new Date().toISOString(),
      }).eq("id", i.id);
      if (error) { setError(error.message); break; }
    }
    setDelayFrom(null);
    load();
  };

  const shown = (i: Item) => (day === "all" || i.day === day) && (!kinds.length || kinds.includes(i.kind)) && (!owner || i.owner?.trim() === owner);
  const byDay = days.map((d) => ({
    day: d,
    list: items.filter((i) => i.day === d && shown(i)).sort((a, b) => mins(a.starts) - mins(b.starts)),
  })).filter((g) => day === "all" ? g.list.length > 0 : g.day === day);

  /** Items that overlap the one before them on the same day. */
  const overlaps = useMemo(() => {
    const out = new Set<string>();
    for (const d of days) {
      const list = items.filter((i) => i.day === d && i.ends).sort((a, b) => mins(a.starts) - mins(b.starts));
      for (let k = 1; k < list.length; k++) {
        const prevEnd = mins(list[k - 1].ends!) < mins(list[k - 1].starts) ? mins(list[k - 1].ends!) + 1440 : mins(list[k - 1].ends!);
        if (mins(list[k].starts) < prevEnd && list[k - 1].kind !== "logistics" && list[k].kind !== "logistics" && list[k - 1].kind !== "broadcast" && list[k].kind !== "broadcast") out.add(list[k].id);
      }
    }
    return out;
  }, [items, days]);

  const exportCsv = () => {
    const head = ["Day", "Date", "Start", "End", "Duration", "Title", "Type", "Place", "Owner", "Notes", "Done"];
    const rows = timeline.map((i) => [dayTag(i.day), i.day, ampm(i.starts), i.ends ? ampm(i.ends) : "", dur(i.starts, i.ends) ?? "", i.title, kindOf(i.kind).label, i.place ?? "", i.owner ?? "", i.notes ?? "", i.done ? "yes" : ""]);
    const esc = (v: unknown) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + [head, ...rows].map((r) => r.map(esc).join(",")).join("\n")], { type: "text/csv;charset=utf-8" }));
    a.download = "los6-schedule.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <>
      {error && <p className="error-text small" role="alert">{error}</p>}
      <section className="card sc-head no-print">
        <div className="card-head">
          <h2 className="card-title"><AlarmClock size={16} /> Event schedule</h2>
          <span className="spacer" />
          <button className="btn btn-sm btn-primary" onClick={() => setEditing(blank(day === "all" ? EVENT.days[0] : day))}><Plus size={14} /> Add item</button>
          <button className="btn btn-sm" onClick={exportCsv}><Download size={14} /> CSV</button>
          <button className="btn btn-sm" onClick={() => print()}><Printer size={14} /> Print</button>
        </div>
        <div className="card-body stack">
          <div className="seg sc-days" role="tablist">
            <button aria-pressed={day === "all"} onClick={() => setDay("all")}>All days</button>
            {days.map((d) => (
              <button key={d} aria-pressed={day === d} onClick={() => setDay(d)}>
                {new Date(d + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric" })}
                {EVENT.days.includes(d) && <span className="muted xs"> · {dayTag(d)}</span>}
              </button>
            ))}
          </div>
          <div className="row sc-filters">
            {KINDS.map((k) => (
              <button key={k.v} className={`sc-chip${kinds.includes(k.v) ? " is-on" : ""}`} style={{ ["--k" as any]: k.color }}
                onClick={() => setKinds((ks) => (ks.includes(k.v) ? ks.filter((x) => x !== k.v) : [...ks, k.v]))}>
                <i /> {k.label} <span className="muted xs">{items.filter((i) => i.kind === k.v).length}</span>
              </button>
            ))}
            {owners.length > 0 && (
              <select className="select" style={{ width: "auto" }} value={owner} onChange={(e) => setOwner(e.target.value)} aria-label="Filter by owner">
                <option value="">Everyone</option>
                {owners.map((o) => <option key={o}>{o}</option>)}
              </select>
            )}
            {(kinds.length > 0 || owner) && <button className="btn btn-ghost btn-sm" onClick={() => { setKinds([]); setOwner(""); }}><X size={13} /> Clear filters</button>}
          </div>
        </div>
      </section>

      {byDay.length === 0 && <p className="muted small">Nothing on this day yet. Use <b>Add item</b>.</p>}

      {byDay.map(({ day: d, list }) => (
        <section key={d} className="card sc-day">
          <div className="card-head">
            <h2 className="sc-day-title">{dayLabel(d)}</h2>
            <span className="pill">{dayTag(d)}</span>
            <span className="spacer" />
            <span className="muted xs">{list.length} item{list.length === 1 ? "" : "s"}{list.length ? ` · ${ampm(list[0].starts)} – ${ampm(list[list.length - 1].ends ?? list[list.length - 1].starts)}` : ""}</span>
            <button className="btn btn-ghost btn-sm no-print" onClick={() => setEditing(blank(d))}><Plus size={14} /> Add</button>
          </div>
          <ol className="sc-list">
            {list.map((i) => {
              const k = kindOf(i.kind);
              const isNow = current.includes(i.id), isNext = i.id === nextItem;
              return (
                <li key={i.id} className={`sc-item${i.done ? " is-done" : ""}${isNow ? " is-now" : ""}`} style={{ ["--k" as any]: k.color }}>
                  <div className="sc-time mono">
                    <b>{ampm(i.starts)}</b>
                    {i.ends && <span>{ampm(i.ends)}</span>}
                    {dur(i.starts, i.ends) && <small className="muted">{dur(i.starts, i.ends)}</small>}
                  </div>
                  <span className="sc-bar" />
                  <div className="sc-main">
                    <div className="sc-title">
                      <b>{i.title}</b>
                      {isNow && <span className="pill pill-live"><span className="dot dot-pulse" /> Now</span>}
                      {isNext && <span className="pill pill-accent">Next</span>}
                      {overlaps.has(i.id) && <span className="pill pill-warn" title="Starts before the previous item ends">Overlaps</span>}
                    </div>
                    <div className="sc-meta small muted">
                      <span className="sc-kind" style={{ color: k.color }}>{k.label}</span>
                      {i.place && <span>{i.place}</span>}
                      {i.owner && <span>👤 {i.owner}</span>}
                    </div>
                    {i.notes && <p className="sc-notes small">{i.notes}</p>}
                    {delayFrom?.id === i.id && (
                      <div className="sc-delay no-print">
                        <span className="small">Push this and everything after it on {dayTag(d).toLowerCase()} by</span>
                        {[5, 15, 30, 60].map((n) => <button key={n} className="btn btn-sm" onClick={() => shift(i, n)}>+{n} min</button>)}
                        <button className="btn btn-sm btn-ghost" onClick={() => shift(i, -15)}>−15 min</button>
                        <button className="btn btn-sm btn-ghost" onClick={() => { const n = Number(prompt("Minutes (negative = earlier)", "20")); if (n) shift(i, n); }}>Other…</button>
                        <button className="btn btn-sm btn-ghost" onClick={() => setDelayFrom(null)}>Cancel</button>
                      </div>
                    )}
                  </div>
                  <div className="sc-actions no-print">
                    <button className={`btn btn-icon btn-sm ${i.done ? "btn-on" : "btn-ghost"}`} onClick={() => toggleDone(i)} title={i.done ? "Mark not done" : "Mark done"} aria-pressed={i.done}><Check size={14} /></button>
                    <button className="btn btn-ghost btn-icon btn-sm" onClick={() => setDelayFrom(delayFrom?.id === i.id ? null : i)} title="Running late: shift this and later items"><AlarmClock size={14} /></button>
                    <button className="btn btn-ghost btn-icon btn-sm" onClick={() => setEditing({ ...i })} title="Edit"><Pencil size={14} /></button>
                    <button className="btn btn-ghost btn-icon btn-sm" onClick={() => { const { id: _id, done: _done, ...rest } = i; setEditing({ ...rest, title: `${i.title} (copy)` }); }} title="Duplicate"><Copy size={14} /></button>
                    <button className="btn btn-ghost btn-icon btn-sm" onClick={() => remove(i)} title="Delete"><Trash2 size={14} /></button>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      ))}

      {editing && <Editor item={editing} days={days} owners={owners} onCancel={() => setEditing(null)} onSave={save} />}
    </>
  );
}

function Editor({ item, days, owners, onCancel, onSave }: { item: DraftItem; days: string[]; owners: string[]; onCancel: () => void; onSave: (d: DraftItem) => void }) {
  const [d, setD] = useState<DraftItem>(item);
  const set = (p: Partial<DraftItem>) => setD((x) => ({ ...x, ...p }));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [onCancel]);
  return (
    <div className="sc-scrim" role="dialog" aria-modal="true" aria-label={d.id ? "Edit item" : "Add item"} onClick={onCancel}>
      <form className="card sc-editor" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); onSave(d); }}>
        <div className="card-head"><h2 className="card-title">{d.id ? "Edit item" : "Add to the schedule"}</h2><span className="spacer" /><button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={onCancel} aria-label="Close"><X size={16} /></button></div>
        <div className="card-body sc-form">
          <label className="field sc-wide">What<input className="input" autoFocus value={d.title} onChange={(e) => set({ title: e.target.value })} placeholder="e.g. Match 4 · A vs C" /></label>
          <label className="field">Day
            <select className="select" value={d.day} onChange={(e) => set({ day: e.target.value })}>
              {days.map((x) => <option key={x} value={x}>{dayLabel(x)}</option>)}
            </select>
          </label>
          <label className="field">Type
            <select className="select" value={d.kind} onChange={(e) => set({ kind: e.target.value as Kind })}>
              {KINDS.map((k) => <option key={k.v} value={k.v}>{k.label}</option>)}
            </select>
          </label>
          <label className="field">Starts<input className="input" type="time" value={hm(d.starts)} onChange={(e) => set({ starts: e.target.value })} required /></label>
          <label className="field">Ends <span className="muted xs">(optional; after midnight is fine)</span><input className="input" type="time" value={d.ends ? hm(d.ends) : ""} onChange={(e) => set({ ends: e.target.value || null })} /></label>
          <label className="field">Where<input className="input" value={d.place ?? ""} onChange={(e) => set({ place: e.target.value })} placeholder="e.g. Cabins, Stage" /></label>
          <label className="field">Who's responsible
            <input className="input" list="sc-owners" value={d.owner ?? ""} onChange={(e) => set({ owner: e.target.value })} placeholder="e.g. Decade" />
            <datalist id="sc-owners">{owners.map((o) => <option key={o} value={o} />)}</datalist>
          </label>
          <label className="field sc-wide">Notes<textarea className="input" rows={3} value={d.notes ?? ""} onChange={(e) => set({ notes: e.target.value })} /></label>
          <div className="row sc-wide">
            <span className="spacer" />
            <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>
            <button className="btn btn-primary">{d.id ? "Save" : "Add"}</button>
          </div>
        </div>
      </form>
    </div>
  );
}
