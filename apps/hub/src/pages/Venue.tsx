// Dashboard → Venue: the floor plan of GG Gaming Zone. Rooms (walls), furniture, PC
// stations with their roles, TVs, cameras with their view, sockets and cable runs
// (with lengths and what to buy). Drag things around; everyone sees the same plan.

import { ask } from "../lib/confirm";
import {
  Cable as CableIcon, Copy, Download, Eye, EyeOff, Grid3x3, Lock, Maximize, MousePointer2, Plus, Printer,
  Redo2, RotateCcw, RotateCw, Ruler, Trash2, Undo2, Unlock, X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LOS6_CAMERAS } from "../lib/cameras";
import {
  CABLES, LAYERS, ROLES, TYPES, cableAdvice, cableLength, sketchLayout, uid, useVenueLayout,
  type Cable, type CableKind, type Item, type ItemType, type Layer, type Layout, type PcRole, type Room,
} from "../lib/venue";

type Sel = { kind: "item" | "room" | "cable"; id: string } | null;
type Mode = { m: "select" } | { m: "cable"; kind: CableKind } | { m: "measure" };
type View = { x: number; y: number; w: number; h: number };
type Drag =
  | { t: "pan"; sx: number; sy: number; v: View }
  | { t: "item"; id: string; dx: number; dy: number; moved: boolean }
  | { t: "room"; id: string; dx: number; dy: number; moved: boolean }
  | { t: "point"; id: string; i: number; moved: boolean };

const WALL = "#3b2f2a", INK = "#2b2420", PAPER = "#fbf7ee";
const snap = (v: number, s = 0.05) => Math.round(v / s) * s;
const r2 = (v: number) => Math.round(v * 100) / 100;
const fmtM = (v: number) => `${v.toFixed(1)} m`;

function bounds(l: Layout) {
  const xs: number[] = [], ys: number[] = [];
  for (const r of l.rooms) { xs.push(r.x, r.x + r.w); ys.push(r.y, r.y + r.h); }
  for (const i of l.items) { xs.push(i.x); ys.push(i.y); }
  if (!xs.length) return { x: 0, y: 0, w: 10, h: 10 };
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

export function Venue() {
  const { layout, setLayout, status } = useVenueLayout();
  const [sel, setSel] = useState<Sel>(null);
  const [mode, setMode] = useState<Mode>({ m: "select" });
  const [draft, setDraft] = useState<[number, number][]>([]);
  const [cursor, setCursor] = useState<[number, number] | null>(null);
  const [measure, setMeasure] = useState<[number, number][]>([]);
  const [view, setView] = useState<View | null>(null);
  const [grid, setGrid] = useState(true);
  const [wallsLocked, setWallsLocked] = useState(true);
  const [hidden, setHidden] = useState<Layer[]>(() => { try { return JSON.parse(localStorage.getItem("los6.venueHidden") ?? "[]"); } catch { return []; } });
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);
  const past = useRef<Layout[]>([]), future = useRef<Layout[]>([]);
  const [, bump] = useState(0);

  const fit = useCallback((l: Layout) => {
    const b = bounds(l), el = svgRef.current;
    const ar = el ? el.clientWidth / Math.max(1, el.clientHeight) : 1;
    let w = b.w + 2, h = b.h + 2;
    if (w / h < ar) w = h * ar; else h = w / ar;
    setView({ x: b.x + b.w / 2 - w / 2, y: b.y + b.h / 2 - h / 2, w, h });
  }, []);
  // fit once on load, and again once the canvas has its real size
  const fitted = useRef(false);
  useEffect(() => {
    if (!layout) return;
    if (!view) fit(layout);
    else if (svgRef.current && !fitted.current) { fitted.current = true; fit(layout); }
  });

  const toggleLayer = (l: Layer) => setHidden((h) => {
    const n = h.includes(l) ? h.filter((x) => x !== l) : [...h, l];
    try { localStorage.setItem("los6.venueHidden", JSON.stringify(n)); } catch {}
    return n;
  });

  /** Change the plan; `record` adds an undo step (drags record once, at their start). */
  const apply = useCallback((next: Layout, record = true) => {
    if (record && layout) { past.current = [...past.current.slice(-60), layout]; future.current = []; }
    setLayout(next);
    bump((n) => n + 1);
  }, [layout, setLayout]);
  const undo = () => { const p = past.current.pop(); if (p && layout) { future.current.push(layout); setLayout(p); bump((n) => n + 1); } };
  const redo = () => { const f = future.current.pop(); if (f && layout) { past.current.push(layout); setLayout(f); bump((n) => n + 1); } };

  const patchItem = (id: string, p: Partial<Item>, record = true) => layout && apply({ ...layout, items: layout.items.map((i) => (i.id === id ? { ...i, ...p } : i)) }, record);
  const patchRoom = (id: string, p: Partial<Room>, record = true) => layout && apply({ ...layout, rooms: layout.rooms.map((r) => (r.id === id ? { ...r, ...p } : r)) }, record);
  const patchCable = (id: string, p: Partial<Cable>, record = true) => layout && apply({ ...layout, cables: layout.cables.map((c) => (c.id === id ? { ...c, ...p } : c)) }, record);

  const remove = useCallback(async () => {
    if (!layout || !sel) return;
    if (sel.kind === "item") apply({ ...layout, items: layout.items.filter((i) => i.id !== sel.id) });
    if (sel.kind === "cable") apply({ ...layout, cables: layout.cables.filter((c) => c.id !== sel.id) });
    if (sel.kind === "room") { if (!(await ask("Delete this room?"))) return; apply({ ...layout, rooms: layout.rooms.filter((r) => r.id !== sel.id) }); }
    setSel(null);
  }, [layout, sel, apply]);
  const duplicate = useCallback(() => {
    if (!layout || sel?.kind !== "item") return;
    const src = layout.items.find((i) => i.id === sel.id);
    if (!src) return;
    const copy = { ...src, id: uid(), x: r2(src.x + 0.95 * Math.cos((src.rot * Math.PI) / 180)), y: r2(src.y + 0.95 * Math.sin((src.rot * Math.PI) / 180)), label: nextLabel(src.label, layout) };
    apply({ ...layout, items: [...layout.items, copy] });
    setSel({ kind: "item", id: copy.id });
  }, [layout, sel, apply]);
  const add = (type: ItemType) => {
    if (!layout || !view) return;
    const t = TYPES[type];
    const it: Item = { id: uid(), type, x: r2(snap(view.x + view.w / 2)), y: r2(snap(view.y + view.h / 2)), w: t.w, h: t.h, rot: 0, label: type === "note" ? "Note" : type === "pc" ? nextLabel("P0", layout) : t.label, ...(type === "pc" ? { role: "player" as PcRole } : {}) };
    apply({ ...layout, items: [...layout.items, it] });
    setSel({ kind: "item", id: it.id });
    if (hidden.includes(t.layer)) toggleLayer(t.layer);
  };
  const addRoom = () => {
    if (!layout || !view) return;
    const r: Room = { id: uid(), name: "New room", x: r2(snap(view.x + view.w / 2 - 2)), y: r2(snap(view.y + view.h / 2 - 1.5)), w: 4, h: 3, color: "#e6e0d0" };
    apply({ ...layout, rooms: [...layout.rooms, r] });
    setSel({ kind: "room", id: r.id });
    setWallsLocked(false);
  };
  const finishCable = useCallback(() => {
    if (!layout || mode.m !== "cable") return;
    if (draft.length >= 2) {
      const c: Cable = { id: uid(), kind: mode.kind, points: draft, label: `${CABLES[mode.kind].label} run` };
      apply({ ...layout, cables: [...layout.cables, c] });
      setSel({ kind: "cable", id: c.id });
    }
    setDraft([]);
    setMode({ m: "select" });
  }, [layout, mode, draft, apply]);

  // keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
      if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); redo(); return; }
      if (mod && e.key.toLowerCase() === "d") { e.preventDefault(); duplicate(); return; }
      if (e.key === "Escape") { setDraft([]); setMeasure([]); setMode({ m: "select" }); setSel(null); return; }
      if (e.key === "Enter" && mode.m === "cable") { finishCable(); return; }
      if (!layout || !sel) return;
      if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); remove(); return; }
      if (sel.kind === "item") {
        const it = layout.items.find((i) => i.id === sel.id);
        if (!it) return;
        const step = e.shiftKey ? 0.5 : 0.05;
        const mv: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
        if (mv[e.key]) { e.preventDefault(); patchItem(it.id, { x: r2(it.x + mv[e.key][0]), y: r2(it.y + mv[e.key][1]) }); }
        if (e.key.toLowerCase() === "r") patchItem(it.id, { rot: (it.rot + (e.shiftKey ? -90 : 90) + 360) % 360 });
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });

  // wheel zoom around the cursor (needs a non-passive listener)
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setView((v) => {
        if (!v) return v;
        const p = toWorld(e.clientX, e.clientY);
        if (!p) return v;
        const k = Math.exp(e.deltaY * 0.0015);
        const w = Math.min(80, Math.max(2, v.w * k)), h = (v.h * w) / v.w;
        return { x: p[0] - ((p[0] - v.x) * w) / v.w, y: p[1] - ((p[1] - v.y) * h) / v.h, w, h };
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  });

  const toWorld = (cx: number, cy: number): [number, number] | null => {
    const el = svgRef.current, m = el?.getScreenCTM();
    if (!el || !m) return null;
    const p = new DOMPoint(cx, cy).matrixTransform(m.inverse());
    return [p.x, p.y];
  };
  const ortho = (p: [number, number], prev?: [number, number], on?: boolean): [number, number] => {
    if (!prev || !on) return p;
    return Math.abs(p[0] - prev[0]) > Math.abs(p[1] - prev[1]) ? [p[0], prev[1]] : [prev[0], p[1]];
  };

  const onBgDown = (e: React.PointerEvent) => {
    const p = toWorld(e.clientX, e.clientY);
    if (!p || !view) return;
    if (mode.m === "cable") {
      const q = ortho([r2(snap(p[0])), r2(snap(p[1]))], draft[draft.length - 1], e.shiftKey);
      setDraft((d) => [...d, q]);
      return;
    }
    if (mode.m === "measure") {
      const q: [number, number] = [r2(snap(p[0])), r2(snap(p[1]))];
      setMeasure((m) => (m.length >= 2 ? [q] : [...m, q]));
      return;
    }
    setSel(null);
    drag.current = { t: "pan", sx: e.clientX, sy: e.clientY, v: view };
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  };
  const startItem = (e: React.PointerEvent, it: Item) => {
    if (mode.m !== "select") return;
    e.stopPropagation();
    const p = toWorld(e.clientX, e.clientY);
    if (!p) return;
    setSel({ kind: "item", id: it.id });
    drag.current = { t: "item", id: it.id, dx: p[0] - it.x, dy: p[1] - it.y, moved: false };
    svgRef.current?.setPointerCapture(e.pointerId);
  };
  const startRoom = (e: React.PointerEvent, r: Room) => {
    if (mode.m !== "select") return;
    e.stopPropagation();
    const p = toWorld(e.clientX, e.clientY);
    if (!p || !view) return;
    // locked walls behave like the background: click deselects, drag pans
    if (wallsLocked) { setSel(null); drag.current = { t: "pan", sx: e.clientX, sy: e.clientY, v: view }; }
    else { setSel({ kind: "room", id: r.id }); drag.current = { t: "room", id: r.id, dx: p[0] - r.x, dy: p[1] - r.y, moved: false }; }
    svgRef.current?.setPointerCapture(e.pointerId);
  };
  const startCable = (e: React.PointerEvent, c: Cable) => {
    if (mode.m !== "select") return;
    e.stopPropagation();
    setSel({ kind: "cable", id: c.id });
  };
  const startPoint = (e: React.PointerEvent, c: Cable, i: number) => {
    e.stopPropagation();
    drag.current = { t: "point", id: c.id, i, moved: false };
    svgRef.current?.setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    const p = toWorld(e.clientX, e.clientY);
    if (p && (mode.m === "cable" || mode.m === "measure")) setCursor(ortho([r2(snap(p[0])), r2(snap(p[1]))], mode.m === "cable" ? draft[draft.length - 1] : undefined, e.shiftKey));
    const d = drag.current;
    if (!d || !layout) return;
    if (d.t === "pan") {
      const el = svgRef.current!;
      const k = d.v.w / el.clientWidth;
      setView({ ...d.v, x: d.v.x - (e.clientX - d.sx) * k, y: d.v.y - (e.clientY - d.sy) * k });
      return;
    }
    if (!p) return;
    const s = e.altKey ? 0.01 : 0.05;
    if (d.t === "item") { patchItem(d.id, { x: r2(snap(p[0] - d.dx, s)), y: r2(snap(p[1] - d.dy, s)) }, !d.moved); d.moved = true; }
    if (d.t === "room") { patchRoom(d.id, { x: r2(snap(p[0] - d.dx, s)), y: r2(snap(p[1] - d.dy, s)) }, !d.moved); d.moved = true; }
    if (d.t === "point") {
      const c = layout.cables.find((x) => x.id === d.id);
      if (!c) return;
      const pts = c.points.map((q, i) => (i === d.i ? [r2(snap(p[0], s)), r2(snap(p[1], s))] : q)) as [number, number][];
      patchCable(c.id, { points: pts }, !d.moved);
      d.moved = true;
    }
  };
  const onUp = () => { drag.current = null; };

  const current = useMemo(() => {
    if (!layout || !sel) return null;
    if (sel.kind === "item") return layout.items.find((i) => i.id === sel.id) ?? null;
    if (sel.kind === "room") return layout.rooms.find((r) => r.id === sel.id) ?? null;
    return layout.cables.find((c) => c.id === sel.id) ?? null;
  }, [layout, sel]);

  if (!layout || !view) return <section className="card"><div className="card-body muted small">{status === "error" ? "Couldn’t load the floor plan." : "Loading the floor plan…"}</div></section>;

  const pxPerM = (svgRef.current?.clientWidth ?? 800) / view.w;
  const scaleM = [0.5, 1, 2, 5, 10].find((m) => m * pxPerM >= 60) ?? 10;
  const b = bounds(layout);
  const showItem = (i: Item) => !hidden.includes(TYPES[i.type].layer);
  const showCable = (c: Cable) => !hidden.includes(CABLES[c.kind].layer);

  return (
    <>
      <section className="card no-print">
        <div className="card-head vn-toolbar">
          <div className="seg" role="group" aria-label="Tool">
            <button aria-pressed={mode.m === "select"} onClick={() => { setMode({ m: "select" }); setDraft([]); setMeasure([]); }} title="Select and move (drag the background to pan, scroll to zoom)"><MousePointer2 size={14} /> Select</button>
            <button aria-pressed={mode.m === "measure"} onClick={() => { setMode({ m: "measure" }); setMeasure([]); }} title="Click two points to measure"><Ruler size={14} /> Measure</button>
            {(Object.keys(CABLES) as CableKind[]).map((k) => (
              <button key={k} aria-pressed={mode.m === "cable" && mode.kind === k} onClick={() => { setMode({ m: "cable", kind: k }); setDraft([]); }} title={`Draw a ${CABLES[k].label} cable: click points, Enter or double-click to finish, Shift for straight lines`}>
                <CableIcon size={14} style={{ color: CABLES[k].color }} /> {CABLES[k].label}
              </button>
            ))}
          </div>
          <span className="spacer" />
          <button className="btn btn-ghost btn-icon btn-sm" onClick={undo} disabled={!past.current.length} title="Undo (Ctrl+Z)"><Undo2 size={15} /></button>
          <button className="btn btn-ghost btn-icon btn-sm" onClick={redo} disabled={!future.current.length} title="Redo (Ctrl+Y)"><Redo2 size={15} /></button>
          <button className={`btn btn-icon btn-sm ${grid ? "btn-on" : "btn-ghost"}`} onClick={() => setGrid((g) => !g)} title="Grid (0.5 m)"><Grid3x3 size={15} /></button>
          <button className={`btn btn-sm ${wallsLocked ? "btn-ghost" : "btn-on"}`} onClick={() => setWallsLocked((w) => !w)} title="Walls are locked so they don’t move by accident">{wallsLocked ? <Lock size={14} /> : <Unlock size={14} />} Walls</button>
          <button className="btn btn-ghost btn-icon btn-sm" onClick={() => fit(layout)} title="Fit to screen"><Maximize size={15} /></button>
          <span className={`muted xs vn-status is-${status}`}>{status === "saving" ? "Saving…" : status === "saved" ? "Saved" : status === "error" ? "Not saved" : ""}</span>
        </div>
        <div className="card-body vn-palette">
          {(Object.keys(TYPES) as ItemType[]).map((t) => <button key={t} className="btn btn-sm" onClick={() => add(t)}><Plus size={13} /> {TYPES[t].label}</button>)}
          <button className="btn btn-sm" onClick={addRoom}><Plus size={13} /> Room</button>
          <span className="spacer" />
          {(Object.keys(LAYERS) as Layer[]).map((l) => (
            <button key={l} className={`sc-chip${hidden.includes(l) ? "" : " is-on"}`} style={{ ["--k" as any]: "var(--accent)" }} onClick={() => toggleLayer(l)}>
              {hidden.includes(l) ? <EyeOff size={12} /> : <Eye size={12} />} {LAYERS[l]}
            </button>
          ))}
        </div>
      </section>

      <div className="vn-wrap">
        <div className="card vn-canvas">
          <svg ref={svgRef} viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} onPointerDown={onBgDown} onPointerMove={onMove} onPointerUp={onUp}
            onDoubleClick={() => mode.m === "cable" && finishCable()} style={{ cursor: mode.m === "select" ? "grab" : "crosshair" }} role="img" aria-label="Venue floor plan">
            <defs>
              <pattern id="vn-grid" width="0.5" height="0.5" patternUnits="userSpaceOnUse"><path d="M 0.5 0 L 0 0 0 0.5" fill="none" stroke="#c9bfa8" strokeWidth="0.01" /></pattern>
              <pattern id="vn-grid1" width="1" height="1" patternUnits="userSpaceOnUse"><rect width="1" height="1" fill="url(#vn-grid)" /><path d="M 1 0 L 0 0 0 1" fill="none" stroke="#b5a98e" strokeWidth="0.02" /></pattern>
            </defs>
            <rect x={view.x - 50} y={view.y - 50} width={view.w + 100} height={view.h + 100} fill={PAPER} />
            {grid && <rect x={Math.floor(b.x) - 4} y={Math.floor(b.y) - 4} width={b.w + 8} height={b.h + 8} fill="url(#vn-grid1)" />}

            {layout.rooms.map((r) => (
              <g key={r.id} onPointerDown={(e) => startRoom(e, r)} style={{ cursor: wallsLocked ? undefined : "move" }}>
                <rect x={r.x} y={r.y} width={r.w} height={r.h} fill={r.color} fillOpacity={0.75} stroke={WALL} strokeWidth={0.12} />
                <text x={r.x + 0.25} y={r.nameBottom ? r.y + r.h - 0.5 : r.y + 0.45} fontSize={0.32} fontWeight={700} fill={WALL}>{r.name}</text>
                <text x={r.x + 0.25} y={r.nameBottom ? r.y + r.h - 0.2 : r.y + 0.8} fontSize={0.2} fill={WALL} opacity={0.7}>{r.w.toFixed(1)} × {r.h.toFixed(1)} m</text>
                {sel?.kind === "room" && sel.id === r.id && <rect x={r.x} y={r.y} width={r.w} height={r.h} fill="none" stroke="#2563eb" strokeWidth={0.06} strokeDasharray="0.2 0.12" />}
              </g>
            ))}

            {layout.cables.filter(showCable).map((c) => {
              const mid = c.points[Math.floor((c.points.length - 1) / 2)], nxt = c.points[Math.floor((c.points.length - 1) / 2) + 1] ?? mid;
              const isSel = sel?.kind === "cable" && sel.id === c.id;
              return (
                <g key={c.id} onPointerDown={(e) => startCable(e, c)} style={{ cursor: "pointer" }}>
                  <polyline points={c.points.map((p) => p.join(",")).join(" ")} fill="none" stroke="transparent" strokeWidth={0.4} />
                  <polyline points={c.points.map((p) => p.join(",")).join(" ")} fill="none" stroke={CABLES[c.kind].color} strokeWidth={isSel ? 0.09 : 0.06}
                    strokeDasharray={c.kind === "network" ? "0.25 0.12" : c.kind === "power" ? "0.08 0.08" : undefined} strokeLinejoin="round" strokeLinecap="round" />
                  <text x={(mid[0] + nxt[0]) / 2 + 0.12} y={(mid[1] + nxt[1]) / 2 - 0.12} fontSize={0.22} fontWeight={700} fill={CABLES[c.kind].color} paintOrder="stroke" stroke={PAPER} strokeWidth={0.06}>{fmtM(cableLength(c))}</text>
                  {isSel && c.points.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r={0.13} fill="#fff" stroke={CABLES[c.kind].color} strokeWidth={0.04} style={{ cursor: "move" }} onPointerDown={(e) => startPoint(e, c, i)} />)}
                </g>
              );
            })}

            {layout.items.filter(showItem).sort((a, b) => Number(b.type === "zone") - Number(a.type === "zone")).map((it) => (
              <g key={it.id} transform={`translate(${it.x} ${it.y})`} onPointerDown={(e) => startItem(e, it)} style={{ cursor: mode.m === "select" ? "move" : undefined }}>
                {it.notes && <title>{`${it.label ? it.label + ": " : ""}${it.notes}`}</title>}
                <g transform={`rotate(${it.rot})`}>
                  <Shape it={it} />
                  {sel?.kind === "item" && sel.id === it.id && <SelBox it={it} />}
                </g>
                {it.type === "zone" && it.label && <text x={-it.w / 2 + 0.15} y={-it.h / 2 + 0.3} fontSize={0.22} fontWeight={700} fill="#8a6a2e" style={{ pointerEvents: "none" }}>{it.label}</text>}
                {it.label && it.type !== "note" && it.type !== "door" && it.type !== "zone" && (
                  <text x={it.lo?.[0] ?? 0} y={labelY(it) + (it.lo?.[1] ?? 0)} fontSize={it.type === "pc" ? 0.2 : 0.18} textAnchor="middle" dominantBaseline="middle" fontWeight={it.type === "pc" ? 700 : 500}
                    fill={it.type === "pc" ? "#fff" : INK} paintOrder={it.type === "pc" ? undefined : "stroke"} stroke={it.type === "pc" ? undefined : PAPER} strokeWidth={0.05} style={{ pointerEvents: "none" }}>
                    {it.label}
                  </text>
                )}
                {it.type === "note" && <text fontSize={0.24} textAnchor="middle" dominantBaseline="middle" fontStyle="italic" fill={INK}>{it.label}</text>}
              </g>
            ))}

            {mode.m === "cable" && draft.length > 0 && (
              <polyline points={[...draft, ...(cursor ? [cursor] : [])].map((p) => p.join(",")).join(" ")} fill="none" stroke={CABLES[mode.kind].color} strokeWidth={0.06} strokeDasharray="0.15 0.1" />
            )}
            {mode.m === "measure" && measure.length > 0 && (() => {
              const a = measure[0], z = measure[1] ?? cursor ?? a;
              return (
                <g style={{ pointerEvents: "none" }}>
                  <line x1={a[0]} y1={a[1]} x2={z[0]} y2={z[1]} stroke="#0f766e" strokeWidth={0.05} />
                  <circle cx={a[0]} cy={a[1]} r={0.08} fill="#0f766e" /><circle cx={z[0]} cy={z[1]} r={0.08} fill="#0f766e" />
                  <text x={(a[0] + z[0]) / 2 + 0.15} y={(a[1] + z[1]) / 2 - 0.15} fontSize={0.3} fontWeight={700} fill="#0f766e" paintOrder="stroke" stroke={PAPER} strokeWidth={0.08}>{fmtM(Math.hypot(z[0] - a[0], z[1] - a[1]))}</text>
                </g>
              );
            })()}
          </svg>
          <div className="vn-scale no-print"><i style={{ width: scaleM * pxPerM }} /> {scaleM} m</div>
          {mode.m === "cable" && <div className="vn-hint no-print">Click to add points{draft.length >= 2 ? ` · ${fmtM(cableLength({ id: "", kind: mode.kind, points: draft }))}` : ""} · <b>Enter</b> or double-click to finish · <b>Shift</b> for straight lines · <b>Esc</b> to cancel</div>}
          {mode.m === "measure" && <div className="vn-hint no-print">Click two points to measure.</div>}
        </div>

        <aside className="card vn-side no-print">
          {!current && <Summary layout={layout} onReset={async () => { if ((await ask("Replace the whole plan with the original sketch?"))) { apply(sketchLayout()); setSel(null); } }} svgRef={svgRef} />}
          {current && sel?.kind === "item" && <ItemPanel it={current as Item} onChange={(p) => patchItem((current as Item).id, p)} onDelete={remove} onDuplicate={duplicate} onClose={() => setSel(null)} />}
          {current && sel?.kind === "room" && <RoomPanel r={current as Room} onChange={(p) => patchRoom((current as Room).id, p)} onDelete={remove} onClose={() => setSel(null)} />}
          {current && sel?.kind === "cable" && <CablePanel c={current as Cable} onChange={(p) => patchCable((current as Cable).id, p)} onDelete={remove} onClose={() => setSel(null)} />}
        </aside>
      </div>
    </>
  );
}

/** "A3" → "A4", "P07" → "P08": the next free station name after `l`. */
function nextLabel(l: string | undefined, layout: Layout) {
  const m = /^(.*?)(\d+)$/.exec(l ?? "");
  if (!m) return l ? `${l} (copy)` : "";
  const taken = new Set(layout.items.map((i) => i.label));
  for (let n = Number(m[2]) + 1; ; n++) { const c = `${m[1]}${n}`; if (!taken.has(c)) return c; }
}
const labelY = (it: Item) => (it.type === "tv" ? 0.28 : it.type === "chair" ? 0.42 : it.type === "camera" ? -0.32 : it.type === "socket" || it.type === "mic" || it.type === "speaker" || it.type === "light" || it.type === "router" ? -0.3 : 0);

function SelBox({ it }: { it: Item }) {
  const pad = 0.08;
  const [x, y, w, h] = it.type === "door" ? [-it.w / 2, -it.w, it.w, it.w] : it.type === "pc" ? [-it.w / 2, -it.h / 2, it.w, it.h + 0.5] : [-it.w / 2, -it.h / 2, it.w, it.h];
  return <rect x={x - pad} y={y - pad} width={w + pad * 2} height={h + pad * 2} fill="none" stroke="#2563eb" strokeWidth={0.04} strokeDasharray="0.12 0.08" style={{ pointerEvents: "none" }} />;
}

function Shape({ it }: { it: Item }) {
  const { w, h } = it, x = -w / 2, y = -h / 2;
  switch (it.type) {
    case "pc": {
      const c = ROLES[it.role ?? "player"].color;
      return (
        <>
          <circle cx={0} cy={h / 2 + 0.26} r={0.22} fill="#fff" stroke={c} strokeWidth={0.04} />
          <rect x={x} y={y} width={w} height={h} rx={0.05} fill={c} stroke={WALL} strokeWidth={0.02} />
          <rect x={-w * 0.32} y={y + 0.05} width={w * 0.64} height={0.06} rx={0.02} fill="#111" />
        </>
      );
    }
    case "tv": return <rect x={x} y={y} width={w} height={h} rx={0.02} fill="#111" />;
    case "sofa": return <path d={`M${x} ${y} h0.22 v${h - 0.25} h${w - 0.44} v${-(h - 0.25)} h0.22 v${h} h${-w} z`} fill="#5b4a43" stroke={WALL} strokeWidth={0.02} />;
    case "counter": return <rect x={x} y={y} width={w} height={h} fill="#d8cdb6" stroke={WALL} strokeWidth={0.03} />;
    case "table": return <rect x={x} y={y} width={w} height={h} fill="#e8dfcb" stroke={WALL} strokeWidth={0.03} />;
    case "door": return (
      <>
        <rect x={x} y={-0.09} width={w} height={0.18} fill={PAPER} />
        <line x1={x} y1={0} x2={x} y2={-w} stroke={WALL} strokeWidth={0.04} />
        <path d={`M${x} ${-w} A ${w} ${w} 0 0 1 ${-x} 0`} fill="none" stroke={WALL} strokeWidth={0.02} strokeDasharray="0.06 0.05" />
        <rect x={x} y={-w} width={w} height={w} fill="transparent" />
      </>
    );
    case "glass": return <rect x={x} y={y} width={w} height={h} fill="#bfe3f5" stroke="#4a9cc4" strokeWidth={0.02} />;
    case "camera": return (
      <>
        <path d={`M0 0 L${-3 * Math.sin(0.6)} ${-3 * Math.cos(0.6)} A 3 3 0 0 1 ${3 * Math.sin(0.6)} ${-3 * Math.cos(0.6)} Z`} fill="#dc2626" fillOpacity={0.08} stroke="#dc2626" strokeOpacity={0.35} strokeWidth={0.015} style={{ pointerEvents: "none" }} />
        <rect x={x} y={y} width={w} height={h} rx={0.04} fill="#dc2626" />
        <rect x={-0.06} y={y - 0.08} width={0.12} height={0.1} fill="#dc2626" />
      </>
    );
    case "socket": return <><rect x={x} y={y} width={w} height={h} rx={0.03} fill="#fff" stroke="#d97706" strokeWidth={0.03} /><text fontSize={0.16} textAnchor="middle" dominantBaseline="central" fill="#d97706">⚡</text></>;
    case "router": return <><rect x={x} y={y} width={w} height={h} rx={0.03} fill="#2563eb" /><text fontSize={0.1} textAnchor="middle" dominantBaseline="central" fill="#fff" fontWeight={700}>NET</text></>;
    case "ac": return <><rect x={x} y={y} width={w} height={h} rx={0.04} fill="#f3f4f6" stroke={WALL} strokeWidth={0.02} /><line x1={x + 0.08} y1={0} x2={-x - 0.08} y2={0} stroke={WALL} strokeWidth={0.015} /></>;
    case "speaker": return <circle r={w / 2} fill="#1f2937" />;
    case "mic": return <circle r={w / 2} fill="#7c3aed" />;
    case "light": return <circle r={w / 2} fill="#fde68a" stroke="#d97706" strokeWidth={0.02} />;
    case "note": return <rect x={x} y={y} width={w} height={h} fill="transparent" />;
    case "zone": return <rect x={x} y={y} width={w} height={h} rx={0.12} fill="#b8893a" fillOpacity={0.09} stroke="#b8893a" strokeWidth={0.03} strokeDasharray="0.18 0.1" />;
    case "chair": return <><circle r={w / 2 - 0.02} fill="#fff" stroke={INK} strokeWidth={0.03} /><rect x={-w / 2 + 0.04} y={h / 2 - 0.14} width={w - 0.08} height={0.1} rx={0.04} fill={INK} /></>;
    case "monitor": return <><rect x={x} y={y} width={w} height={h} rx={0.02} fill="#111" /><rect x={-0.06} y={h / 2} width={0.12} height={0.08} fill="#444" /></>;
    default: return null;
  }
}

/* ------------------------------------------------------------------ side panels */

function Num({ label, value, onChange, step = 0.05 }: { label: string; value: number; onChange: (v: number) => void; step?: number }) {
  const [s, setS] = useState(String(value));
  useEffect(() => setS(String(value)), [value]);
  return (
    <label className="field">{label}
      <input className="input mono" type="number" step={step} value={s} onChange={(e) => setS(e.target.value)}
        onBlur={() => { const n = Number(s); if (Number.isFinite(n) && n !== value) onChange(r2(n)); else setS(String(value)); }}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
    </label>
  );
}
function TextField({ label, value, onChange, area }: { label: string; value: string; onChange: (v: string) => void; area?: boolean }) {
  const [s, setS] = useState(value);
  useEffect(() => setS(value), [value]);
  const p = { className: "input", value: s, onChange: (e: React.ChangeEvent<any>) => setS(e.target.value), onBlur: () => s !== value && onChange(s) };
  return <label className="field">{label}{area ? <textarea rows={3} {...p} /> : <input {...p} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />}</label>;
}
function Head({ title, onClose }: { title: string; onClose: () => void }) {
  return <div className="card-head"><h2 className="card-title">{title}</h2><span className="spacer" /><button className="btn btn-ghost btn-icon btn-sm" onClick={onClose} aria-label="Close"><X size={15} /></button></div>;
}

function ItemPanel({ it, onChange, onDelete, onDuplicate, onClose }: { it: Item; onChange: (p: Partial<Item>) => void; onDelete: () => void; onDuplicate: () => void; onClose: () => void }) {
  return (
    <>
      <Head title={TYPES[it.type].label} onClose={onClose} />
      <div className="card-body stack">
        <TextField label={it.type === "note" ? "Text" : "Name"} value={it.label ?? ""} onChange={(v) => onChange({ label: v })} />
        {it.type === "pc" && (
          <label className="field">Used for
            <select className="select" value={it.role ?? "player"} onChange={(e) => onChange({ role: e.target.value as PcRole })}>
              {(Object.keys(ROLES) as PcRole[]).map((r) => <option key={r} value={r}>{ROLES[r].label}</option>)}
            </select>
          </label>
        )}
        {it.type === "camera" && (
          <label className="field">Hub camera
            <select className="select" value={it.cameraId ?? ""} onChange={(e) => onChange({ cameraId: e.target.value || undefined, label: LOS6_CAMERAS.find((c) => c.id === e.target.value)?.name ?? it.label })}>
              <option value="">—</option>
              {LOS6_CAMERAS.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        )}
        <div className="vn-grid2">
          <Num label="X (m)" value={it.x} onChange={(v) => onChange({ x: v })} />
          <Num label="Y (m)" value={it.y} onChange={(v) => onChange({ y: v })} />
          <Num label="Width (m)" value={it.w} onChange={(v) => onChange({ w: Math.max(0.05, v) })} />
          {it.type !== "door" && <Num label="Depth (m)" value={it.h} onChange={(v) => onChange({ h: Math.max(0.02, v) })} />}
        </div>
        <div className="row">
          <span className="small">Facing {it.rot}°</span>
          <span className="spacer" />
          <button className="btn btn-sm" onClick={() => onChange({ rot: (it.rot + 270) % 360 })} title="Rotate left (Shift+R)"><RotateCcw size={14} /> 90°</button>
          <button className="btn btn-sm" onClick={() => onChange({ rot: (it.rot + 345) % 360 })}>−15°</button>
          <button className="btn btn-sm" onClick={() => onChange({ rot: (it.rot + 15) % 360 })}>+15°</button>
          <button className="btn btn-sm" onClick={() => onChange({ rot: (it.rot + 90) % 360 })} title="Rotate right (R)"><RotateCw size={14} /> 90°</button>
        </div>
        <TextField label="Notes" area value={it.notes ?? ""} onChange={(v) => onChange({ notes: v || undefined })} />
        <div className="row">
          <button className="btn btn-sm" onClick={onDuplicate} title="Ctrl+D"><Copy size={14} /> Duplicate</button>
          <span className="spacer" />
          <button className="btn btn-ghost btn-sm sp-danger" onClick={onDelete}><Trash2 size={14} /> Delete</button>
        </div>
        <p className="muted xs">Drag to move (hold Alt for fine steps), arrow keys nudge 5 cm (Shift: 50 cm), R rotates.</p>
      </div>
    </>
  );
}

function RoomPanel({ r, onChange, onDelete, onClose }: { r: Room; onChange: (p: Partial<Room>) => void; onDelete: () => void; onClose: () => void }) {
  return (
    <>
      <Head title="Room" onClose={onClose} />
      <div className="card-body stack">
        <TextField label="Name" value={r.name} onChange={(v) => onChange({ name: v || "Room" })} />
        <div className="vn-grid2">
          <Num label="X (m)" value={r.x} onChange={(v) => onChange({ x: v })} />
          <Num label="Y (m)" value={r.y} onChange={(v) => onChange({ y: v })} />
          <Num label="Width (m)" value={r.w} onChange={(v) => onChange({ w: Math.max(0.5, v) })} step={0.1} />
          <Num label="Length (m)" value={r.h} onChange={(v) => onChange({ h: Math.max(0.5, v) })} step={0.1} />
        </div>
        <label className="field">Colour<input className="input" type="color" value={r.color} onChange={(e) => onChange({ color: e.target.value })} /></label>
        <p className="muted xs">Measured the room on site? Type the real width and length here; everything else stays where it is. Unlock <b>Walls</b> in the toolbar to drag rooms.</p>
        <div className="row"><span className="spacer" /><button className="btn btn-ghost btn-sm sp-danger" onClick={onDelete}><Trash2 size={14} /> Delete room</button></div>
      </div>
    </>
  );
}

function CablePanel({ c, onChange, onDelete, onClose }: { c: Cable; onChange: (p: Partial<Cable>) => void; onDelete: () => void; onClose: () => void }) {
  const len = cableLength(c), adv = cableAdvice(c.kind, len);
  return (
    <>
      <Head title={`${CABLES[c.kind].label} cable`} onClose={onClose} />
      <div className="card-body stack">
        <TextField label="Name" value={c.label ?? ""} onChange={(v) => onChange({ label: v })} />
        <label className="field">Type
          <select className="select" value={c.kind} onChange={(e) => onChange({ kind: e.target.value as CableKind })}>
            {(Object.keys(CABLES) as CableKind[]).map((k) => <option key={k} value={k}>{CABLES[k].label}</option>)}
          </select>
        </label>
        <div className="vn-cable-len"><b className="mono">{fmtM(len)}</b><span className="muted small">along the drawn route</span></div>
        <p className="small">Buy at least <b>{adv.buy} m</b>: {adv.tip}.</p>
        <p className="muted xs">Includes 15% slack and a metre for drops. Drag the white dots to re-route it along the walls.</p>
        <div className="row"><span className="spacer" /><button className="btn btn-ghost btn-sm sp-danger" onClick={onDelete}><Trash2 size={14} /> Delete cable</button></div>
      </div>
    </>
  );
}

function Summary({ layout, onReset, svgRef }: { layout: Layout; onReset: () => void; svgRef: React.RefObject<SVGSVGElement | null> }) {
  const pcs = layout.items.filter((i) => i.type === "pc");
  const inRoom = (i: Item) => [...layout.rooms].reverse().find((r) => i.x >= r.x && i.x <= r.x + r.w && i.y >= r.y && i.y <= r.y + r.h)?.name ?? "Outside";
  const byRoom = new Map<string, Item[]>();
  for (const p of pcs) byRoom.set(inRoom(p), [...(byRoom.get(inRoom(p)) ?? []), p]);
  const cams = layout.items.filter((i) => i.type === "camera");
  const exportSvg = () => {
    const el = svgRef.current;
    if (!el) return;
    const b = bounds(layout);
    const clone = el.cloneNode(true) as SVGSVGElement;
    clone.setAttribute("viewBox", `${b.x - 1} ${b.y - 1} ${b.w + 2} ${b.h + 2}`);
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    clone.setAttribute("width", String(Math.round((b.w + 2) * 60)));
    clone.setAttribute("height", String(Math.round((b.h + 2) * 60)));
    clone.setAttribute("font-family", "Arial, sans-serif");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([clone.outerHTML], { type: "image/svg+xml" }));
    a.download = "los6-venue-plan.svg";
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <>
      <div className="card-head"><h2 className="card-title">GG Gaming Zone</h2></div>
      <div className="card-body stack">
        {layout.note && <p className="muted xs vn-note">{layout.note}</p>}
        <div>
          <h3 className="vn-h">PC stations · {pcs.length}</h3>
          {[...byRoom].map(([room, list]) => (
            <div key={room} className="vn-room-row">
              <b className="small">{room}</b>
              <span className="vn-roles">
                {(Object.keys(ROLES) as PcRole[]).map((r) => { const n = list.filter((p) => (p.role ?? "player") === r).length; return n ? <span key={r} className="pill" style={{ borderColor: ROLES[r].color, color: ROLES[r].color }}>{n} {ROLES[r].label.toLowerCase()}</span> : null; })}
              </span>
            </div>
          ))}
        </div>
        <div>
          <h3 className="vn-h">Cameras · {cams.length}</h3>
          <ul className="vn-list small">{cams.map((c) => <li key={c.id}>{c.label} <span className="muted xs">· {inRoom(c)}</span></li>)}</ul>
        </div>
        <div>
          <h3 className="vn-h">Cable runs</h3>
          {layout.cables.length === 0 ? <p className="muted xs">None drawn yet. Pick HDMI, Network or Power in the toolbar and click along the walls.</p> : (
            <ul className="vn-list small">
              {layout.cables.map((c) => { const len = cableLength(c), a = cableAdvice(c.kind, len); return <li key={c.id}><b style={{ color: CABLES[c.kind].color }}>{c.label || CABLES[c.kind].label}</b>: {fmtM(len)} → buy {a.buy} m <span className="muted xs">({a.tip})</span></li>; })}
            </ul>
          )}
        </div>
        <div className="row">
          <button className="btn btn-sm" onClick={() => print()}><Printer size={14} /> Print</button>
          <button className="btn btn-sm" onClick={exportSvg}><Download size={14} /> SVG</button>
          <span className="spacer" />
          <button className="btn btn-ghost btn-sm" onClick={onReset} title="Start again from the hand sketch">Reset to sketch</button>
        </div>
        <p className="muted xs">Click anything to edit it. Drag the background to move around, scroll to zoom. Changes save automatically and everyone on the dashboard sees the same plan.</p>
      </div>
    </>
  );
}
