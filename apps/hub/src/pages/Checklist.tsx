// Organisers' checklist: categories of tasks with an owner, due date and notes.
// Fully editable: add / rename / delete tasks and categories, tick them off.

import { ask } from "../lib/confirm";
import { Check, ChevronDown, ChevronRight, ListChecks, Plus, StickyNote, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase, type Auth } from "../lib/auth";
import { offerUndo } from "../lib/undo";

type Item = {
  id: string; category: string; title: string; owner: string | null; notes: string | null;
  due: string | null; done: boolean; done_at: string | null; position: number;
};

const today = () => new Date().toISOString().slice(0, 10);

export function Checklist({ auth }: { auth: Auth }) {
  const [items, setItems] = useState<Item[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "open" | "done">("open");
  const [ownerFilter, setOwnerFilter] = useState("");
  const [newCat, setNewCat] = useState("");

  const load = useCallback(async () => {
    const { data, error } = await supabase.from("checklist_items").select("*").order("position").order("created_at");
    if (error) setError(error.message);
    else setItems(data as Item[]);
  }, []);
  useEffect(() => { load(); }, [load]);

  const run = async (p: PromiseLike<{ error: { message: string } | null }>) => {
    const { error } = await p;
    if (error) setError(error.message);
    else { setError(null); load(); }
  };
  /** Changes a task; with `text`, offers an undo that puts the changed fields back. */
  const update = (id: string, patch: Partial<Item>, text?: string) => {
    const was = items.find((x) => x.id === id);
    setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...patch } : x))); // optimistic
    run(supabase.from("checklist_items").update(patch).eq("id", id));
    if (text && was) {
      const before = Object.fromEntries(Object.keys(patch).map((k) => [k, (was as Record<string, unknown>)[k] ?? null])) as Partial<Item>;
      offerUndo(text, () => update(id, before));
    }
  };
  const toggle = (it: Item) => update(it.id, { done: !it.done, done_at: !it.done ? new Date().toISOString() : null, ...( !it.done ? { done_by: auth.profile?.id ?? null } as any : { done_by: null }) },
    `“${it.title}” ${it.done ? "marked not done" : "ticked off"}`);
  const add = (category: string, title: string) => {
    const pos = Math.max(0, ...items.filter((x) => x.category === category).map((x) => x.position)) + 1;
    run(supabase.from("checklist_items").insert({ category, title, position: pos, created_by: auth.profile?.id ?? null }));
  };
  /** Full rows of these tasks, so a delete can be put back exactly (done_by, created_by…). */
  const fullRows = async (q: { id?: string; category?: string }) => {
    let r = supabase.from("checklist_items").select("*");
    r = q.id ? r.eq("id", q.id) : r.eq("category", q.category!);
    const { data, error } = await r;
    if (error) throw new Error(error.message);
    return data ?? [];
  };
  const putBack = (rows: unknown[]) => async () => {
    const { error } = await supabase.from("checklist_items").insert(rows as object[]);
    if (error) throw new Error(error.message);
    load();
  };
  const remove = async (it: Item) => {
    try {
      const rows = await fullRows({ id: it.id });
      const { error } = await supabase.from("checklist_items").delete().eq("id", it.id);
      if (error) throw new Error(error.message);
      setError(null); load();
      offerUndo(`Task “${it.title}” deleted`, putBack(rows));
    } catch (e) { setError((e as Error).message); }
  };
  const renameCategory = (from: string) => {
    const to = prompt("Rename category", from)?.trim();
    if (!to || to === from) return;
    const ids = items.filter((x) => x.category === from).map((x) => x.id);
    run(supabase.from("checklist_items").update({ category: to }).eq("category", from));
    offerUndo(`Category “${from}” renamed to “${to}”`, async () => {
      const { error } = await supabase.from("checklist_items").update({ category: from }).in("id", ids);
      if (error) throw new Error(error.message);
      load();
    });
  };
  const deleteCategory = async (cat: string, n: number) => {
    if (!(await ask(`Delete the “${cat}” category and its ${n} task${n === 1 ? "" : "s"}? (You can undo it right after.)`))) return;
    try {
      const rows = await fullRows({ category: cat });
      const { error } = await supabase.from("checklist_items").delete().eq("category", cat);
      if (error) throw new Error(error.message);
      setError(null); load();
      offerUndo(`Category “${cat}” and its ${rows.length} task${rows.length === 1 ? "" : "s"} deleted`, putBack(rows));
    } catch (e) { setError((e as Error).message); }
  };

  // categories in the order they first appear
  const categories = useMemo(() => [...new Set(items.map((x) => x.category))], [items]);
  const owners = useMemo(() => [...new Set(items.map((x) => x.owner?.trim()).filter(Boolean) as string[])].sort(), [items]);
  const done = items.filter((x) => x.done).length;
  const shown = (x: Item) => (filter === "all" || (filter === "open" ? !x.done : x.done)) && (!ownerFilter || x.owner?.trim() === ownerFilter);

  return (
    <>
      <section className="card">
        <div className="card-head">
          <h2 className="card-title"><ListChecks size={16} /> Organiser checklist</h2>
          <span className="spacer" />
          <span className="muted small"><b>{done}</b> of {items.length} done</span>
        </div>
        <div className="card-body stack">
          <div className="cl-progress"><i style={{ width: `${items.length ? (100 * done) / items.length : 0}%` }} /></div>
          <div className="row">
            <div className="seg">
              {(["open", "all", "done"] as const).map((f) => <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>{f === "open" ? "To do" : f === "all" ? "All" : "Done"}</button>)}
            </div>
            {owners.length > 0 && (
              <select className="select" style={{ width: "auto" }} value={ownerFilter} onChange={(e) => setOwnerFilter(e.target.value)} aria-label="Filter by owner">
                <option value="">Everyone</option>
                {owners.map((o) => <option key={o}>{o}</option>)}
              </select>
            )}
            <span className="spacer" />
            <form className="row" onSubmit={(e) => { e.preventDefault(); const c = newCat.trim(); if (c) { add(c, "New task"); setNewCat(""); } }}>
              <input className="input" style={{ width: 200 }} placeholder="New category" value={newCat} onChange={(e) => setNewCat(e.target.value)} />
              <button className="btn btn-sm" disabled={!newCat.trim()}><Plus size={14} /> Add category</button>
            </form>
          </div>
          {error && <p className="error-text small" role="alert">{error}</p>}
        </div>
      </section>

      <div className="cl-grid">
        {categories.map((cat) => {
          const all = items.filter((x) => x.category === cat);
          const list = all.filter(shown);
          const catDone = all.filter((x) => x.done).length;
          return (
            <Category key={cat} name={cat} done={catDone} total={all.length}
              onRename={() => renameCategory(cat)} onDelete={() => deleteCategory(cat, all.length)} onAdd={(t) => add(cat, t)}>
              {list.length === 0 && <li className="muted xs cl-empty">{filter === "open" && all.length ? "All done here." : "Nothing to show."}</li>}
              {list.map((it) => <Task key={it.id} it={it} onToggle={() => toggle(it)} onChange={(p, text) => update(it.id, p, text)} onDelete={() => remove(it)} />)}
            </Category>
          );
        })}
      </div>
    </>
  );
}

function Category({ name, done, total, onRename, onDelete, onAdd, children }: {
  name: string; done: number; total: number; onRename: () => void; onDelete: () => void; onAdd: (title: string) => void; children: React.ReactNode;
}) {
  const [title, setTitle] = useState("");
  return (
    <section className="card cl-cat">
      <div className="card-head">
        <button className="cl-cat-name" onClick={onRename} title="Rename category">{name}</button>
        <span className="muted xs">{done}/{total}</span>
        <span className="spacer" />
        <button className="btn btn-ghost btn-icon btn-sm" onClick={onDelete} aria-label={`Delete ${name}`} title="Delete category"><Trash2 size={14} /></button>
      </div>
      <div className="card-body">
        <ul className="cl-list">{children}</ul>
        <form className="cl-add" onSubmit={(e) => { e.preventDefault(); if (title.trim()) { onAdd(title.trim()); setTitle(""); } }}>
          <input className="input" placeholder="Add a task…" value={title} onChange={(e) => setTitle(e.target.value)} />
          <button className="btn btn-sm" disabled={!title.trim()} aria-label="Add task"><Plus size={14} /></button>
        </form>
      </div>
    </section>
  );
}

/** Sizes a one-row textarea to its text, so long tasks wrap and show in full. */
const grow = (el: HTMLTextAreaElement | null) => { if (el) { el.style.height = "auto"; el.style.height = el.scrollHeight + "px"; } };

function Task({ it, onToggle, onChange, onDelete }: { it: Item; onToggle: () => void; onChange: (p: Partial<Item>, text?: string) => void; onDelete: () => void }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(it.title);
  useEffect(() => setTitle(it.title), [it.title]);
  const overdue = !it.done && it.due && it.due < today();
  return (
    <li className={`cl-item${it.done ? " is-done" : ""}`}>
      <div className="cl-row">
        <button className={`cl-check${it.done ? " on" : ""}`} onClick={onToggle} aria-pressed={it.done} aria-label={it.done ? "Mark not done" : "Mark done"}>{it.done && <Check size={14} />}</button>
        {/* wraps onto more lines instead of cutting long tasks off; Enter still saves */}
        <textarea className="cl-title" rows={1} value={title} ref={grow} onInput={(e) => grow(e.currentTarget)}
          onChange={(e) => setTitle(e.target.value.replace(/\n/g, " "))} onBlur={() => title.trim() && title !== it.title && onChange({ title: title.trim() })}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }} aria-label="Task" />
        {it.owner && <span className="pill cl-owner">{it.owner}</span>}
        {it.due && <span className={`pill${overdue ? " pill-live" : ""}`}>{new Date(it.due + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>}
        {it.notes && <StickyNote size={14} className="muted" />}
        <button className="btn btn-ghost btn-icon btn-sm" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label="Details">{open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</button>
      </div>
      {open && (
        <div className="cl-details">
          <label className="field">Owner<input className="input" defaultValue={it.owner ?? ""} placeholder="Who’s doing it" onBlur={(e) => e.target.value.trim() !== (it.owner ?? "") && onChange({ owner: e.target.value.trim() || null })} /></label>
          <label className="field">Due<input className="input" type="date" defaultValue={it.due ?? ""} onChange={(e) => onChange({ due: e.target.value || null })} /></label>
          <label className="field cl-notes">Notes<textarea className="input" rows={2} defaultValue={it.notes ?? ""} onBlur={(e) => e.target.value !== (it.notes ?? "") && onChange({ notes: e.target.value || null })} /></label>
          <div className="row">
            {it.due && <button className="btn btn-ghost btn-sm" onClick={() => onChange({ due: null }, "Due date cleared")}><X size={14} /> Clear date</button>}
            <span className="spacer" />
            <button className="btn btn-ghost btn-sm sp-danger" onClick={onDelete}><Trash2 size={14} /> Delete task</button>
          </div>
        </div>
      )}
    </li>
  );
}
