// The captain's civ categories, between the map draft and the civ draft (pages/Draft.tsx, lib/civCats.ts): like
// Dota 2's hero grid. The captain's categories are the board; the civs sit in a compact panel beside it (type
// anywhere to find one). Pick a category, then click civs (or drag them onto any category) to put them in; a civ
// can be in several, and its tile says how many. The civ draft then filters and marks the civs by these categories.

import { Check, Plus, Search, Sparkles, Trash2, Undo2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { CIVS, civPortrait } from "../lib/cmPresets";
import { catsOf, makeCat, techTreeCats, type CivCat } from "../lib/civCats";

type Props = {
  cats: CivCat[];
  setCats: (next: CivCat[] | ((c: CivCat[]) => CivCat[])) => void;
  /** one-click names: the set's maps */
  suggest?: string[];
};

const match = (civ: string, q: string) => !q || civ.toLowerCase().split(/\s+/).some((w) => w.startsWith(q)) || civ.toLowerCase().includes(q);
const BASE = ["Cavalry", "Archers", "Infantry", "Boom", "Rush"];

export function CatBuilder({ cats, setCats, suggest = [] }: Props) {
  const [active, setActive] = useState<string | null>(cats[0]?.id ?? null);
  const [query, setQuery] = useState("");
  const [hl, setHl] = useState(0);
  const [newName, setNewName] = useState("");
  const [renaming, setRenaming] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [undo, setUndo] = useState<{ cat: CivCat; at: number } | null>(null);
  const search = useRef<HTMLInputElement>(null);
  const cur = cats.find((c) => c.id === active) ?? null;
  useEffect(() => { if (!cur && cats.length) setActive(cats[0].id); }, [cur, cats]);
  useEffect(() => setHl(0), [query]);

  // type anywhere: the search takes it (as in the drafts)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.ctrlKey || e.metaKey || e.altKey || t?.closest("input, textarea, select")) return;
      if (/^[a-z]$/i.test(e.key)) search.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const qn = query.trim().toLowerCase();
  const hits = useMemo(() => (qn ? CIVS.filter((c) => match(c, qn)) : []), [qn]);
  const hlCiv = hits.length ? hits[Math.min(hl, hits.length - 1)] : null;
  const have = new Set(cats.map((c) => c.name.toLowerCase()));
  const ideas = [...BASE, ...suggest].filter((n, i, a) => !have.has(n.toLowerCase()) && a.indexOf(n) === i).slice(0, 8);

  const toggle = (catId: string, civ: string) =>
    setCats((cs) => cs.map((c) => (c.id !== catId ? c : { ...c, civs: c.civs.includes(civ) ? c.civs.filter((x) => x !== civ) : [...c.civs, civ] })));
  const addTo = (catId: string, civ: string) =>
    setCats((cs) => cs.map((c) => (c.id !== catId || c.civs.includes(civ) ? c : { ...c, civs: [...c.civs, civ] })));
  const create = (raw: string) => {
    const name = raw.trim();
    if (!name) return;
    const c = makeCat(cats, name);
    setCats((cs) => [...cs, c]);
    setActive(c.id);
    setNewName("");
  };
  const remove = (c: CivCat) => {
    setUndo({ cat: c, at: cats.indexOf(c) });
    setCats((cs) => cs.filter((x) => x.id !== c.id));
  };
  const restore = () => {
    if (!undo) return;
    setCats((cs) => [...cs.slice(0, undo.at), undo.cat, ...cs.slice(undo.at)]);
    setActive(undo.cat.id);
    setUndo(null);
  };
  useEffect(() => { if (!undo) return; const t = setTimeout(() => setUndo(null), 8000); return () => clearTimeout(t); }, [undo]);

  const board = (
    <section className="cb-board" aria-label="Your categories">
      <div className="cb-board-h">
        <form className="cb-new" onSubmit={(e) => { e.preventDefault(); create(newName); }}>
          <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="New category" aria-label="New category name" maxLength={24} />
          <button className="cb-add" disabled={!newName.trim()} aria-label="Add category"><Plus size={16} /></button>
        </form>
        {ideas.length > 0 && (
          <div className="cb-ideas" aria-label="Quick add">
            {ideas.map((n) => <button key={n} onClick={() => create(n)}><Plus size={12} />{n}</button>)}
            {!cats.length && <button className="tech" onClick={() => { const v = techTreeCats(cats); setCats(v); setActive(v[0]?.id ?? null); }} title="Archers (full Arbalester), Cavalry (full Cavalier), Paladin: yours to change"><Sparkles size={12} />From the tech tree</button>}
          </div>
        )}
      </div>

      {cats.length ? (
        <ol className="cb-cards">
          {cats.map((c) => (
            <li key={c.id} className={`cb-card${c.id === active ? " on" : ""}${over === c.id ? " over" : ""}`} style={{ ["--cc" as string]: c.color }}
              onClick={() => setActive(c.id)}
              onDragOver={(e) => { e.preventDefault(); setOver(c.id); }}
              onDragLeave={() => setOver((o) => (o === c.id ? null : o))}
              onDrop={(e) => { e.preventDefault(); setOver(null); const civ = e.dataTransfer.getData("text/civ"); if (civ) { addTo(c.id, civ); setActive(c.id); } }}>
              <div className="cb-card-h">
                <i className="cb-sw" />
                {renaming === c.id
                  ? <input autoFocus defaultValue={c.name} maxLength={24} aria-label="Category name"
                      onClick={(e) => e.stopPropagation()}
                      onBlur={(e) => { const v = e.target.value.trim(); if (v) setCats((cs) => cs.map((x) => (x.id === c.id ? { ...x, name: v } : x))); setRenaming(null); }}
                      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setRenaming(null); }} />
                  : <b onDoubleClick={() => setRenaming(c.id)} title="Double-click to rename">{c.name}</b>}
                <em>{c.civs.length}</em>
                <button className="cb-x" aria-label={`Delete ${c.name}`} title="Delete" onClick={(e) => { e.stopPropagation(); remove(c); }}><Trash2 size={13} /></button>
              </div>
              {c.civs.length > 0 ? (
                <div className="cb-faces">
                  {c.civs.map((civ) => (
                    <button key={civ} className="cb-face" title={`${civ}: click to take it out`} onClick={(e) => { e.stopPropagation(); toggle(c.id, civ); }}>
                      <img src={civPortrait(civ)} alt={civ} loading="lazy" /><X size={12} />
                    </button>
                  ))}
                </div>
              ) : <p className="cb-empty-cat">{c.id === active ? "Click civs on the right to add them" : "Drop civs here"}</p>}
            </li>
          ))}
        </ol>
      ) : (
        <div className="cb-start">
          <ol>
            <li><b>Name a category</b>: type one above, or tap a suggestion.</li>
            <li><b>Add civs</b>: click them on the right, or drag them onto a category.</li>
            <li><b>In the draft</b>: your categories become filters and a dot on each civ.</li>
          </ol>
        </div>
      )}
      {undo && <div className="cb-undo" role="status">Deleted <b>{undo.cat.name}</b><button onClick={restore}><Undo2 size={14} /> Undo</button></div>}
    </section>
  );

  const picker = (
    <section className="cb-civs" aria-label="Civilisations">
      <label className="rm-search">
        <Search size={15} aria-hidden />
        <input ref={search} value={query} placeholder="Find a civ" aria-label="Find a civ" spellCheck={false} autoComplete="off"
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") { setQuery(""); (e.target as HTMLInputElement).blur(); e.stopPropagation(); }
            else if (e.key === "ArrowRight" || e.key === "ArrowDown") { e.preventDefault(); setHl((h) => (hits.length ? (h + 1) % hits.length : 0)); }
            else if (e.key === "ArrowLeft" || e.key === "ArrowUp") { e.preventDefault(); setHl((h) => (hits.length ? (h - 1 + hits.length) % hits.length : 0)); }
            else if (e.key === "Enter" && hlCiv && cur) { e.preventDefault(); toggle(cur.id, hlCiv); setQuery(""); }
          }} />
        {query && <button className="rm-clear" aria-label="Clear" onClick={() => { setQuery(""); search.current?.focus(); }}><X size={14} /></button>}
      </label>
      <p className="cb-hint" aria-live="polite">
        {!cur ? "Make a category first" : hlCiv ? <>Enter: {cur.civs.includes(hlCiv) ? "remove" : "add"} {hlCiv}</> : qn ? "No civ matches" : <>Adding to <b style={{ color: cur.color }}>{cur.name}</b></>}
      </p>
      <div className={`cb-grid${qn ? " filtering" : ""}${cur ? "" : " idle"}`}>
        {CIVS.map((civ) => {
          const ins = catsOf(cats, civ);
          const inCur = !!cur && cur.civs.includes(civ);
          const hit = !qn || match(civ, qn);
          return (
            <button key={civ} draggable className={`cb-civ${inCur ? " in" : ""}${qn ? (hit ? " hit" : " dim") : ""}${hlCiv === civ ? " hl" : ""}`}
              style={cur ? { ["--cc" as string]: cur.color } : undefined}
              onClick={() => cur && toggle(cur.id, civ)}
              onDragStart={(e) => { e.dataTransfer.setData("text/civ", civ); e.dataTransfer.effectAllowed = "copy"; }}
              title={ins.length ? `${civ}\nIn: ${ins.map((c) => c.name).join(", ")}` : civ}
              aria-pressed={inCur}
              aria-label={`${civ}${ins.length ? `, in ${ins.map((c) => c.name).join(", ")}` : ""}`}>
              <img src={civPortrait(civ)} alt="" loading="lazy" />
              {ins.length > 1 && <i className="cb-n" title={`In ${ins.length} categories`}>{ins.length}</i>}
              {inCur && <Check className="cb-tick" size={12} strokeWidth={3} />}
              <span className="cb-name">{civ}</span>
            </button>
          );
        })}
      </div>
    </section>
  );

  return <div className="cb-build">{board}{picker}</div>;
}

/** Each category's count in a team's picks, by this captain's categories: "2 Cavalry · 1 Archers". */
export function CatCount({ cats, picks }: { cats: CivCat[]; picks: string[] }) {
  if (!cats.length) return null;
  const rows = cats.map((c) => ({ c, n: picks.filter((p) => c.civs.includes(p)).length }));
  const show = rows.length <= 4 ? rows : rows.filter((r) => r.n > 0);
  if (!show.length) return null;
  return (
    <span className="rm-rc" title="Their picks by your categories">
      {show.map(({ c, n }) => <i key={c.id} style={{ ["--cc" as string]: c.color }}><b>{n}</b> {c.name}</i>)}
    </span>
  );
}
