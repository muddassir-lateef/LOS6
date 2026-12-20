// The automation whiteboard: draw "when this happens → do these things" with cards and links.
//   When cards  (what starts it)    Do cards  (an action)    Check cards  (yes / no)
// Drag a card from the left, or click one to add it after the selected card. Drag from a card's
// dot to another card to link them (drop on empty board to make a new Do card there). Click a
// link's label to add a wait to it or delete it. On Save the board is compiled into the steps
// the engine runs (lib/automationBoard.ts) and checked like any other automation.

import { createPortal } from "react-dom";
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { CircleAlert, GitBranch, LayoutGrid, Link2, Maximize2, Minus, Plus, Save, Search, Trash2, Workflow, X, Zap } from "lucide-react";
import {
  AUTO, COND_OPS, COND_VARS, describeStep, describeTrigger, normalize, saveAutomation, deleteAutomation, TRIGGER_HELP, TRIGGERS, VARS,
  type ActionStep, type Automation, type AutomationEngine, type Cond, type CondOp, type Step, type Trigger, type TriggerKind,
} from "../lib/automations";
import { blankBoard, BoardError, COL, compile, decompile, sigOf, tidy, uid, type Board, type BLink, type BNode } from "../lib/automationBoard";
import type { BroadcastAction } from "../lib/actions";
import { offerUndo } from "../lib/undo";
import { ask } from "../lib/confirm";
import "./automationBoard.css";

const W = 230;          // card width
const PORT_Y = 26;      // the first dot, from the card's top
const NO_Y = 58;        // a Check's "no" dot
const SNAP = 10;

type Sel = { kind: "node" | "link"; id: string } | null;
type View = { x: number; y: number; k: number };

/** A board for this row: its own drawing, or one drawn from its steps if they changed since. */
function boardFor(row: Automation | null): Board {
  if (!row) return blankBoard();
  const b = row.board as Board | null | undefined;
  if (b?.v === 1 && b.sig === sigOf(row)) return b;
  return tidy(decompile(row));
}

const groupOf = (id: string) => {
  const g = id.split(".")[0];
  return ({ scene: "Scenes", replay: "Replays", clips: "Replays", poll: "Polls & predictions", mvp: "Polls & predictions", game: "Games", series: "Series", lowerthird: "Lower thirds", stream: "Stream", record: "Stream" } as Record<string, string>)[g] ?? g[0].toUpperCase() + g.slice(1);
};

export function AutomationBoard({ engine, row, onClose }: { engine: AutomationEngine; row: Automation | null; onClose: () => void }) {
  const catalog = engine.catalog;
  const [board, setBoard] = useState<Board>(() => boardFor(row));
  const [name, setName] = useState(row?.name ?? "");
  const [cooldown, setCooldown] = useState(row?.cooldown_secs ?? AUTO.cooldown.def);
  const [sel, setSel] = useState<Sel>(null);
  const [view, setView] = useState<View>({ x: 260, y: 140, k: 1 });
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState<string | null>(null);
  const [linking, setLinking] = useState<{ from: string; port?: "yes" | "no"; x: number; y: number } | null>(null);
  const area = useRef<HTMLDivElement>(null);

  const edit = useCallback((f: (b: Board) => Board) => { setBoard((b) => f(b)); setDirty(true); setSaveErr(null); }, []);
  const node = (id: string) => board.nodes.find((n) => n.id === id);
  const patchNode = (id: string, p: Partial<BNode>) => edit((b) => ({ ...b, nodes: b.nodes.map((n) => (n.id === id ? ({ ...n, ...p } as BNode) : n)) }));
  const patchLink = (id: string, p: Partial<BLink>) => edit((b) => ({ ...b, links: b.links.map((l) => (l.id === id ? { ...l, ...p } : l)) }));
  const remove = (s: Sel) => {
    if (!s) return;
    if (s.kind === "link") edit((b) => ({ ...b, links: b.links.filter((l) => l.id !== s.id) }));
    else edit((b) => ({ ...b, nodes: b.nodes.filter((n) => n.id !== s.id), links: b.links.filter((l) => l.from !== s.id && l.to !== s.id) }));
    setSel(null);
  };

  // what it compiles to, checked like any other automation
  const result = useMemo(() => {
    let origin: (string | undefined)[] = [];
    try {
      const c = compile(board);
      origin = c.origin;
      return { ok: normalize({ trigger: c.trigger, steps: c.steps, cooldown }, catalog) };
    } catch (e) {
      if (e instanceof BoardError) return { err: e.message, node: e.node };
      // the checks speak of step numbers: point at the card instead
      const m = /^Step (\d+)(?: \(([^)]*)\))?:? ?(.*)$/.exec((e as Error).message);
      if (m) {
        const node = origin[Number(m[1]) - 1];
        return { err: m[2] ? `${m[2]} ${m[3]}` : m[3][0].toUpperCase() + m[3].slice(1), node };
      }
      return { err: (e as Error).message };
    }
  }, [board, cooldown, catalog]);

  // ---- view: fit everything in
  const fit = useCallback(() => {
    const el = area.current;
    if (!el || !board.nodes.length) return;
    const xs = board.nodes.map((n) => n.x), ys = board.nodes.map((n) => n.y);
    const x0 = Math.min(...xs), x1 = Math.max(...xs) + W, y0 = Math.min(...ys), y1 = Math.max(...ys) + 90;
    const k = Math.max(0.4, Math.min(1.1, (el.clientWidth - 80) / (x1 - x0), (el.clientHeight - 80) / (y1 - y0)));
    setView({ k, x: (el.clientWidth - (x1 - x0) * k) / 2 - x0 * k, y: (el.clientHeight - (y1 - y0) * k) / 2 - y0 * k });
  }, [board.nodes]);
  useEffect(() => { fit(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const toBoard = (cx: number, cy: number) => {
    const r = area.current!.getBoundingClientRect();
    return { x: (cx - r.left - view.x) / view.k, y: (cy - r.top - view.y) / view.k };
  };
  const zoomBy = (f: number, cx?: number, cy?: number) => setView((v) => {
    const r = area.current!.getBoundingClientRect();
    const px = (cx ?? r.left + r.width / 2) - r.left, py = (cy ?? r.top + r.height / 2) - r.top;
    const k = Math.max(0.35, Math.min(1.8, v.k * f));
    return { k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k };
  });
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => { e.preventDefault(); zoomBy(e.deltaY < 0 ? 1.1 : 1 / 1.1, e.clientX, e.clientY); };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  });

  // ---- dragging: the board (pan), a card (move), a dot (link)
  const drag = useRef<{ mode: "pan" | "card"; id?: string; sx: number; sy: number; ox: number; oy: number; moved: boolean } | null>(null);
  const downBoard = (e: RPointerEvent) => {
    if (e.button !== 0) return;
    drag.current = { mode: "pan", sx: e.clientX, sy: e.clientY, ox: view.x, oy: view.y, moved: false };
    (e.target as Element).setPointerCapture?.(e.pointerId);
  };
  const downCard = (e: RPointerEvent, n: BNode) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    setSel({ kind: "node", id: n.id });
    drag.current = { mode: "card", id: n.id, sx: e.clientX, sy: e.clientY, ox: n.x, oy: n.y, moved: false };
  };
  const downPort = (e: RPointerEvent, n: BNode, port?: "yes" | "no") => {
    e.stopPropagation();
    e.preventDefault();
    const p = toBoard(e.clientX, e.clientY);
    setLinking({ from: n.id, port, ...p });
  };
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const d = drag.current;
      if (linking) { const p = toBoard(e.clientX, e.clientY); setLinking((l) => (l ? { ...l, ...p } : l)); return; }
      if (!d) return;
      const dx = e.clientX - d.sx, dy = e.clientY - d.sy;
      if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
      if (d.mode === "pan") setView((v) => ({ ...v, x: d.ox + dx, y: d.oy + dy }));
      else if (d.moved) {
        const x = Math.round((d.ox + dx / view.k) / SNAP) * SNAP, y = Math.round((d.oy + dy / view.k) / SNAP) * SNAP;
        setBoard((b) => ({ ...b, nodes: b.nodes.map((n) => (n.id === d.id ? { ...n, x, y } : n)) }));
        setDirty(true);
      }
    };
    const up = (e: PointerEvent) => {
      const d = drag.current;
      drag.current = null;
      if (d?.mode === "pan" && !d.moved) setSel(null);
      if (!linking) return;
      const target = (document.elementFromPoint(e.clientX, e.clientY) as Element | null)?.closest("[data-node]")?.getAttribute("data-node");
      const from = linking.from, port = linking.port;
      setLinking(null);
      if (target) { connect(from, target, port); return; }
      // dropped on empty board: a new Do card there, linked
      if ((document.elementFromPoint(e.clientX, e.clientY) as Element | null)?.closest(".ab-area")) {
        const p = toBoard(e.clientX, e.clientY);
        const n: BNode = { id: uid(), kind: "do", x: Math.round(p.x / SNAP) * SNAP, y: Math.round((p.y - PORT_Y) / SNAP) * SNAP, step: { do: "" } };
        edit((b) => ({ ...b, nodes: [...b.nodes, n], links: [...b.links, { id: uid(), from, to: n.id, ...(port ? { port } : {}) }] }));
        setSel({ kind: "node", id: n.id });
      }
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
    return () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); };
  });

  const connect = (from: string, to: string, port?: "yes" | "no") => {
    if (from === to) return;
    const t = node(to);
    if (!t || t.kind === "when") return;
    if (board.links.some((l) => l.from === from && l.to === to && (l.port ?? null) === (port ?? null))) return;
    const id = uid();
    edit((b) => ({ ...b, links: [...b.links, { id, from, to, ...(port ? { port } : {}) }] }));
  };

  // ---- adding cards
  const place = (kind: BNode["kind"]) => {
    // after the selected card (and linked from it), or in the middle of the view
    const s = sel?.kind === "node" ? node(sel.id) : null;
    if (s && kind !== "when") {
      const after = board.nodes.filter((n) => n.x === s.x + COL && Math.abs(n.y - s.y) < 400).length;
      return { x: s.x + COL, y: s.y + after * 130, from: s };
    }
    const el = area.current!;
    const p = toBoard(el.getBoundingClientRect().left + el.clientWidth / 2 - (W * view.k) / 2, el.getBoundingClientRect().top + el.clientHeight / 2 - 40);
    if (kind === "when") {
      const whens = board.nodes.filter((n) => n.kind === "when");
      if (whens.length) return { x: Math.min(...whens.map((n) => n.x)), y: Math.max(...whens.map((n) => n.y)) + 130, from: null };
    }
    return { x: Math.round(p.x / SNAP) * SNAP, y: Math.round(p.y / SNAP) * SNAP, from: null };
  };
  const add = (kind: BNode["kind"], extra: Partial<BNode>, at?: { x: number; y: number }) => {
    const p = at ? { ...at, from: null } : place(kind);
    const base = kind === "when" ? { t: { on: "game.won" as TriggerKind } } : kind === "do" ? { step: { do: "" } } : { if: [{ v: "winner", op: "is" as CondOp, value: "" }] };
    const n = { id: uid(), kind, x: p.x, y: p.y, ...base, ...extra } as BNode;
    if (board.nodes.filter((x) => x.kind === "when").length >= AUTO.maxTriggers && kind === "when") { setSaveErr(`At most ${AUTO.maxTriggers} When cards.`); return; }
    const from = p.from;
    const port = from?.kind === "check" ? (board.links.some((l) => l.from === from.id && l.port === "yes") ? "no" : "yes") : undefined;
    edit((b) => ({ ...b, nodes: [...b.nodes, n], links: from ? [...b.links, { id: uid(), from: from.id, to: n.id, ...(port ? { port } : {}) }] : b.links }));
    setSel({ kind: "node", id: n.id });
    reveal(n);
  };
  /** Moves the board so a card is in view (with room around it). */
  const reveal = (n: { x: number; y: number }) => setView((v) => {
    const el = area.current;
    if (!el) return v;
    const pad = 60, sx = n.x * v.k + v.x, sy = n.y * v.k + v.y, w = W * v.k, h = 90 * v.k;
    let { x, y } = v;
    if (sx + w + pad > el.clientWidth) x -= sx + w + pad - el.clientWidth;
    if (sx < pad) x += pad - sx;
    if (sy + h + pad > el.clientHeight) y -= sy + h + pad - el.clientHeight;
    if (sy < pad) y += pad - sy;
    return { ...v, x, y };
  });
  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const raw = e.dataTransfer.getData("application/x-los6-card");
    if (!raw) return;
    const { kind, extra } = JSON.parse(raw) as { kind: BNode["kind"]; extra: Partial<BNode> };
    const p = toBoard(e.clientX, e.clientY);
    add(kind, extra, { x: Math.round((p.x - W / 2) / SNAP) * SNAP, y: Math.round((p.y - 20) / SNAP) * SNAP });
  };

  // ---- keys
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable]")) return;
      if ((e.key === "Delete" || e.key === "Backspace") && sel) { e.preventDefault(); remove(sel); }
      if (e.key === "Escape") { if (linking) setLinking(null); else if (sel) setSel(null); else close(); }
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  });

  // ---- saving
  const close = async () => {
    if (dirty && !(await ask("Close without saving? Your changes to this board will be lost.", { ok: "Close", danger: true }))) return;
    onClose();
  };
  const save = async () => {
    if ("err" in result) { setSaveErr(result.err ?? "It can't be saved yet."); if (result.node) setSel({ kind: "node", id: result.node }); return; }
    const r = result.ok!;
    const title = name.trim() || autoName(r.trigger, r.steps, catalog);
    setSaving(true);
    try {
      const saved = { ...board, sig: sigOf(r) };
      const id = await saveAutomation({ id: row?.id, name: title, enabled: row?.enabled ?? false, ...r, board: saved });
      if (row) {
        const before = { id: row.id, name: row.name, enabled: row.enabled, trigger: row.trigger, steps: row.steps, cooldown_secs: row.cooldown_secs, board: row.board ?? null };
        offerUndo(`Automation “${title}” changed`, () => saveAutomation(before));
      } else offerUndo(`Automation “${title}” added (switched off)`, () => deleteAutomation(id));
      setDirty(false);
      onClose();
    } catch (e) {
      setSaveErr((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const selNode = sel?.kind === "node" ? node(sel.id) ?? null : null;
  const selLink = sel?.kind === "link" ? board.links.find((l) => l.id === sel.id) ?? null : null;
  const bad = "err" in result ? result.node : undefined;

  return createPortal(
    <div className="ab" role="dialog" aria-label={row ? `Edit automation ${row.name}` : "New automation"}>
      <header className="ab-top">
        <Workflow size={18} />
        <input className="input ab-name" value={name} placeholder={"ok" in result && result.ok ? autoName(result.ok.trigger, result.ok.steps, catalog) : "Name it"} maxLength={60}
          onChange={(e) => { setName(e.target.value); setDirty(true); }} aria-label="Name" />
        <label className="ab-cool small muted">Can run again after
          <input className="input" type="number" min={AUTO.cooldown.min} max={AUTO.cooldown.max} value={cooldown}
            onChange={(e) => { setCooldown(Number(e.target.value)); setDirty(true); }} /> s</label>
        <span className="spacer" />
        {"err" in result
          ? <button className="ab-status is-bad small" onClick={() => result.node && setSel({ kind: "node", id: result.node })}><CircleAlert size={14} /> {result.err}</button>
          : <span className="ab-status is-ok small">{result.ok!.steps.length} step{result.ok!.steps.length === 1 ? "" : "s"} · ready</span>}
        <button className="btn btn-sm" onClick={() => { edit(tidy); setTimeout(fit, 0); }} title="Line the cards up"><LayoutGrid size={14} /> Tidy</button>
        <button className="btn btn-primary btn-sm" onClick={save} disabled={saving}><Save size={14} /> {row ? "Save" : "Save (off)"}</button>
        <button className="btn btn-ghost btn-icon btn-sm" onClick={close} aria-label="Close"><X size={16} /></button>
      </header>
      {saveErr && <p className="ab-err error-text small" role="alert">{saveErr}</p>}

      <div className="ab-body">
        <Palette catalog={catalog} onAdd={add} hasSel={!!selNode && selNode.kind !== "when"} />

        <div ref={area} className={`ab-area${linking ? " is-linking" : ""}`} onPointerDown={downBoard} onDragOver={(e) => e.preventDefault()} onDrop={onDrop}
          style={{ backgroundPosition: `${view.x}px ${view.y}px`, backgroundSize: `${24 * view.k}px ${24 * view.k}px` }}>
          <div className="ab-layer" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}>
            <svg className="ab-wires" width="1" height="1">
              {board.links.map((l) => {
                const a = node(l.from), b = node(l.to);
                if (!a || !b) return null;
                const p1 = { x: a.x + W, y: a.y + (l.port === "no" ? NO_Y : PORT_Y) }, p2 = { x: b.x, y: b.y + PORT_Y };
                return <path key={l.id} d={curve(p1, p2)} className={`ab-wire${l.port ? ` is-${l.port}` : ""}${sel?.id === l.id ? " is-sel" : ""}`} />;
              })}
              {linking && (() => {
                const a = node(linking.from);
                if (!a) return null;
                return <path d={curve({ x: a.x + W, y: a.y + (linking.port === "no" ? NO_Y : PORT_Y) }, linking)} className="ab-wire is-draft" />;
              })()}
            </svg>
            {board.links.map((l) => {
              const a = node(l.from), b = node(l.to);
              if (!a || !b) return null;
              const m = mid({ x: a.x + W, y: a.y + (l.port === "no" ? NO_Y : PORT_Y) }, { x: b.x, y: b.y + PORT_Y });
              return (
                <button key={l.id} className={`ab-chip${l.port ? ` is-${l.port}` : ""}${sel?.id === l.id ? " is-sel" : ""}`} style={{ left: m.x, top: m.y }}
                  onPointerDown={(e) => e.stopPropagation()} onClick={() => setSel({ kind: "link", id: l.id })} title="Click to add a wait or delete this link">
                  {l.port ?? "then"}{l.wait ? ` · ${l.wait} s` : ""}
                </button>
              );
            })}
            {board.nodes.map((n) => (
              <Card key={n.id} n={n} catalog={catalog} sel={sel?.id === n.id} bad={bad === n.id} linkTarget={!!linking && linking.from !== n.id && n.kind !== "when"}
                onDown={(e) => downCard(e, n)} onPort={(e, port) => downPort(e, n, port)} />
            ))}
          </div>
          <div className="ab-zoom">
            <button className="btn btn-sm btn-icon" onClick={() => zoomBy(1.2)} aria-label="Zoom in"><Plus size={14} /></button>
            <button className="btn btn-sm btn-icon" onClick={() => zoomBy(1 / 1.2)} aria-label="Zoom out"><Minus size={14} /></button>
            <button className="btn btn-sm btn-icon" onClick={fit} aria-label="Fit to screen"><Maximize2 size={14} /></button>
          </div>
          {board.nodes.length <= 1 && !board.links.length && (
            <p className="ab-hint small muted">Drag from the dot on the right of a card to another card to link them, or let go on empty board to make a new card there.</p>
          )}
        </div>

        <aside className="ab-side">
          {selNode ? (
            <NodeForm key={selNode.id} n={selNode} catalog={catalog} scenes={engine.scenes} onChange={(p) => patchNode(selNode.id, p)} onDelete={() => remove(sel)} />
          ) : selLink ? (
            <LinkForm l={selLink} from={node(selLink.from)} onChange={(p) => patchLink(selLink.id, p)} onDelete={() => remove(sel)} />
          ) : (
            <Overview result={result} catalog={catalog} />
          )}
        </aside>
      </div>
    </div>,
    document.body,
  );
}

const curve = (a: { x: number; y: number }, b: { x: number; y: number }) => {
  const dx = Math.max(50, Math.abs(b.x - a.x) / 2);
  return `M ${a.x} ${a.y} C ${a.x + dx} ${a.y}, ${b.x - dx} ${b.y}, ${b.x} ${b.y}`;
};
const mid = (a: { x: number; y: number }, b: { x: number; y: number }) => {
  const dx = Math.max(50, Math.abs(b.x - a.x) / 2);
  // the bezier at t = 0.5
  return { x: (a.x + 3 * (a.x + dx) + 3 * (b.x - dx) + b.x) / 8, y: (a.y + b.y) / 2 };
};

function autoName(t: Trigger, steps: Step[], catalog: BroadcastAction[]) {
  const first = steps.find((s): s is ActionStep => "do" in s);
  const what = first ? catalog.find((a) => a.id === first.do)?.label ?? first.do : "";
  const when = describeTrigger(t).replace(/^When /, "").replace(/ \(.*\)$/, "");
  return `${when[0].toUpperCase()}${when.slice(1)} → ${what}`.slice(0, 60);
}

// ---------------------------------------------------------------- a card

function Card({ n, catalog, sel, bad, linkTarget, onDown, onPort }: {
  n: BNode; catalog: BroadcastAction[]; sel: boolean; bad: boolean; linkTarget: boolean;
  onDown: (e: RPointerEvent) => void; onPort: (e: RPointerEvent, port?: "yes" | "no") => void;
}) {
  const action = n.kind === "do" ? catalog.find((a) => a.id === n.step.do) : null;
  const title = n.kind === "when" ? describeTrigger(n.t).replace(/^When /, "")
    : n.kind === "do" ? (n.step.do ? action?.label ?? `${n.step.do} (not available)` : "Pick an action…")
    : condsText(n.if, n.any);
  const sub = n.kind === "do" && n.step.do ? argsText(n.step) : n.kind === "when" ? null : null;
  return (
    <div data-node={n.id} className={`ab-card is-${n.kind}${sel ? " is-sel" : ""}${bad ? " is-bad" : ""}${linkTarget ? " is-target" : ""}`}
      style={{ left: n.x, top: n.y, width: W }} onPointerDown={onDown}>
      {n.kind !== "when" && <span className="ab-in" />}
      <div className="ab-card-kind">
        {n.kind === "when" ? <><Zap size={12} /> When</> : n.kind === "do" ? <><Workflow size={12} /> Do</> : <><GitBranch size={12} /> Check</>}
        {action?.risk === "sensitive" && <span className="ab-asks">asks first</span>}
      </div>
      <div className="ab-card-title">{title}</div>
      {sub && <div className="ab-card-sub">{sub}</div>}
      {n.kind === "check" ? (
        <>
          <span className="ab-out is-yes" style={{ top: PORT_Y }} onPointerDown={(e) => onPort(e, "yes")} title="Drag to what happens when it holds"><i>yes</i></span>
          <span className="ab-out is-no" style={{ top: NO_Y }} onPointerDown={(e) => onPort(e, "no")} title="Drag to what happens when it doesn't"><i>no</i></span>
        </>
      ) : (
        <span className="ab-out" style={{ top: PORT_Y }} onPointerDown={(e) => onPort(e)} title="Drag to the next card" />
      )}
    </div>
  );
}

const argsText = (s: ActionStep) => Object.entries(s.args ?? {}).map(([k, v]) => (typeof v === "string" ? v : `${k} ${v}`)).join(" · ");
const condsText = (c: Cond[], any?: boolean) => c.length
  ? c.map((x) => (x.v === "via" ? `it was trigger ${Number(x.value) + 1}` : `${x.v} ${COND_OPS[x.op]}${x.op === "set" || x.op === "empty" ? "" : ` “${x.value ?? ""}”`}`)).join(any ? " or " : " and ")
  : "Add a condition…";

// ---------------------------------------------------------------- the palette

function Palette({ catalog, onAdd, hasSel }: { catalog: BroadcastAction[]; onAdd: (k: BNode["kind"], extra: Partial<BNode>) => void; hasSel: boolean }) {
  const [q, setQ] = useState("");
  const groups = useMemo(() => {
    const m = new Map<string, BroadcastAction[]>();
    const s = q.trim().toLowerCase();
    for (const a of catalog) {
      if (a.id.startsWith("automation.")) continue;
      if (s && !`${a.label} ${a.description} ${a.id}`.toLowerCase().includes(s)) continue;
      const g = groupOf(a.id);
      m.set(g, [...(m.get(g) ?? []), a]);
    }
    return [...m.entries()];
  }, [catalog, q]);
  const triggers = (Object.keys(TRIGGERS) as TriggerKind[]).filter((k) => !q.trim() || `${k} ${TRIGGERS[k]}`.toLowerCase().includes(q.trim().toLowerCase()));
  const item = (kind: BNode["kind"], extra: Partial<BNode>, label: string, title: string, cls = "") => (
    <button key={label + kind} className={`ab-pal-item is-${kind} ${cls}`} draggable title={title}
      onDragStart={(e) => { e.dataTransfer.setData("application/x-los6-card", JSON.stringify({ kind, extra })); e.dataTransfer.effectAllowed = "copy"; }}
      onClick={() => onAdd(kind, extra)}>{label}</button>
  );
  return (
    <nav className="ab-pal" aria-label="Cards">
      <label className="ab-search"><Search size={14} /><input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a trigger or action" /></label>
      <p className="xs muted">{hasSel ? "Click to add after the selected card (linked), or drag onto the board." : "Click to add, or drag onto the board."}</p>
      <h3><Zap size={13} /> When</h3>
      {triggers.map((k) => item("when", { t: { on: k, ...(k === "every" ? { minutes: 5 } : {}), ...(k === "draft.done" ? { draft: "any" as const } : {}) } } as Partial<BNode>, cap(TRIGGERS[k]), TRIGGER_HELP[k]))}
      <h3><GitBranch size={13} /> Check</h3>
      {item("check", {}, "Check something (yes / no)", "Only carry on one way if a condition holds, e.g. the winner is a team, or it's game 3")}
      {item("check", { if: [{ v: "stage", op: "is", value: "final" }] } as Partial<BNode>, "Only in the Grand Final", "A check: {stage} is final")}
      {item("check", { if: [{ v: "game", op: "is", value: "1" }] } as Partial<BNode>, "Only for game 1", "A check: {game} is 1")}
      <h3><Workflow size={13} /> Do</h3>
      {groups.map(([g, list]) => (
        <div key={g} className="ab-pal-group">
          <h4>{g}</h4>
          {list.map((a) => item("do", { step: { do: a.id, args: {} } } as Partial<BNode>, a.label, a.description, a.risk === "sensitive" ? "is-asks" : ""))}
        </div>
      ))}
    </nav>
  );
}
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

// ---------------------------------------------------------------- the side panel

function NodeForm({ n, catalog, scenes, onChange, onDelete }: { n: BNode; catalog: BroadcastAction[]; scenes: string[]; onChange: (p: Partial<BNode>) => void; onDelete: () => void }) {
  return (
    <div className="stack ab-form">
      <div className="ab-form-head">
        <b>{n.kind === "when" ? "When" : n.kind === "do" ? "Do" : "Check"}</b>
        <button className="btn btn-sm btn-ghost btn-danger" onClick={onDelete}><Trash2 size={13} /> Delete card</button>
      </div>
      {n.kind === "when" && <WhenForm t={n.t} scenes={scenes} onChange={(t) => onChange({ t } as Partial<BNode>)} />}
      {n.kind === "do" && <DoForm step={n.step} catalog={catalog} scenes={scenes} onChange={(step) => onChange({ step } as Partial<BNode>)} />}
      {n.kind === "check" && <CheckForm conds={n.if} any={!!n.any} onChange={(p) => onChange(p as Partial<BNode>)} />}
    </div>
  );
}

function WhenForm({ t, scenes, onChange }: { t: Trigger; scenes: string[]; onChange: (t: Trigger) => void }) {
  const set = (p: Partial<Trigger>) => onChange(clean({ ...t, ...p }));
  return (
    <>
      <label className="field">What starts it
        <select className="select" value={t.on} onChange={(e) => onChange(clean({ on: e.target.value as TriggerKind, series: t.series, stage: t.stage, ...(e.target.value === "every" ? { minutes: 5 } : {}) }))}>
          {(Object.keys(TRIGGERS) as TriggerKind[]).map((k) => <option key={k} value={k}>{cap(TRIGGERS[k])}</option>)}
        </select>
      </label>
      <p className="xs muted">{TRIGGER_HELP[t.on]}</p>
      {t.on === "draft.done" && (
        <label className="field">Which draft
          <select className="select" value={t.draft ?? "any"} onChange={(e) => set({ draft: e.target.value as Trigger["draft"] })}>
            <option value="any">Either</option><option value="maps">Map draft</option><option value="civs">Civ draft</option>
          </select>
        </label>
      )}
      {(t.on === "scene.changed" || t.on === "every") && (
        <label className="field">{t.on === "every" ? "Only while this scene is on air (optional)" : "To this scene"}
          <input className="input" list="ab-scenes" value={t.scene ?? ""} onChange={(e) => set({ scene: e.target.value || undefined })} placeholder="e.g. Break" />
          <datalist id="ab-scenes">{scenes.map((s) => <option key={s} value={s} />)}</datalist>
        </label>
      )}
      {t.on === "every" && (
        <label className="field">Every (minutes)
          <input className="input" type="number" min={AUTO.everyMins.min} max={AUTO.everyMins.max} value={t.minutes ?? 5} onChange={(e) => set({ minutes: Number(e.target.value) })} />
        </label>
      )}
      <div className="row">
        <label className="field grow">Only this series (code)
          <input className="input" value={t.series ?? ""} maxLength={8} placeholder="any, or e.g. GF" onChange={(e) => set({ series: e.target.value.toUpperCase() || undefined })} />
        </label>
        <label className="field grow">Only this stage
          <select className="select" value={t.stage ?? ""} onChange={(e) => set({ stage: (e.target.value || undefined) as Trigger["stage"] })}>
            <option value="">Any</option><option value="group">Group matches</option><option value="playoff">Playoffs</option><option value="final">Grand Final</option><option value="show">Show match</option>
          </select>
        </label>
      </div>
      <p className="xs muted">Link several When cards to the same card: any one of them starts it. Link them to different cards: each does its own.</p>
    </>
  );
}
const clean = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== "")) as T;

function DoForm({ step, catalog, scenes, onChange }: { step: ActionStep; catalog: BroadcastAction[]; scenes: string[]; onChange: (s: ActionStep) => void }) {
  const a = catalog.find((x) => x.id === step.do);
  const last = useRef<string | null>(null);
  const setArg = (k: string, v: string | number | boolean | undefined) => {
    const args = { ...(step.args ?? {}) };
    if (v === undefined || v === "") delete args[k]; else args[k] = v;
    onChange({ ...step, args });
  };
  const options = useMemo(() => {
    const m = new Map<string, BroadcastAction[]>();
    for (const x of catalog) if (!x.id.startsWith("automation.")) m.set(groupOf(x.id), [...(m.get(groupOf(x.id)) ?? []), x]);
    return [...m.entries()];
  }, [catalog]);
  const strings = (a?.params ?? []).filter((p) => p.type === "string" && !p.enum);
  return (
    <>
      <label className="field">Action
        <select className="select" value={step.do} onChange={(e) => onChange({ do: e.target.value, args: {} })}>
          <option value="">Pick an action…</option>
          {options.map(([g, list]) => <optgroup key={g} label={g}>{list.map((x) => <option key={x.id} value={x.id}>{x.label}{x.risk === "sensitive" ? " (asks first)" : ""}</option>)}</optgroup>)}
          {step.do && !a && <option value={step.do}>{step.do} (not available here)</option>}
        </select>
      </label>
      {a && <p className="xs muted">{a.description}{a.risk === "sensitive" ? " It stops and asks for an OK on the dashboard running it." : ""}</p>}
      {(a?.params ?? []).map((p) => {
        const v = step.args?.[p.name];
        return (
          <label key={p.name} className="field">{p.name}{p.optional ? " (optional)" : ""}
            {p.type === "boolean" ? (
              <select className="select" value={v === undefined ? "" : String(v)} onChange={(e) => setArg(p.name, e.target.value === "" ? undefined : e.target.value === "true")}>
                <option value="">{p.optional ? "Default" : "Pick…"}</option><option value="true">Yes</option><option value="false">No</option>
              </select>
            ) : p.enum ? (
              <select className="select" value={String(v ?? "")} onChange={(e) => setArg(p.name, e.target.value || undefined)}>
                <option value="">{p.optional ? "Default" : "Pick…"}</option>
                {p.enum.map((x) => <option key={x} value={x}>{x}</option>)}
              </select>
            ) : p.type === "number" ? (
              <input className="input" type="text" inputMode="numeric" value={v === undefined ? "" : String(v)} placeholder={p.min !== undefined ? `${p.min}–${p.max}` : ""}
                onChange={(e) => setArg(p.name, e.target.value === "" ? undefined : /^\{\w+\}$/.test(e.target.value) || isNaN(Number(e.target.value)) ? e.target.value : Number(e.target.value))} />
            ) : (
              <>
                <input className="input" value={String(v ?? "")} onFocus={() => { last.current = p.name; }} onChange={(e) => setArg(p.name, e.target.value)}
                  list={p.name === "scene" ? "ab-scenes-do" : undefined} />
                {p.name === "scene" && <datalist id="ab-scenes-do">{scenes.map((s) => <option key={s} value={s} />)}</datalist>}
              </>
            )}
            <span className="xs muted ab-param-help">{p.description}</span>
          </label>
        );
      })}
      {strings.length > 0 && (
        <div className="ab-vars">
          <span className="xs muted">Fill in when it runs (click to add to “{last.current ?? strings[0].name}”):</span>
          <div>{Object.entries(VARS).map(([k, d]) => (
            <button key={k} className="chip" title={d} onClick={() => { const f = last.current ?? strings[0].name; setArg(f, `${step.args?.[f] ?? ""}{${k}}`); }}>{`{${k}}`}</button>
          ))}</div>
        </div>
      )}
    </>
  );
}

function CheckForm({ conds, any, onChange }: { conds: Cond[]; any: boolean; onChange: (p: { if?: Cond[]; any?: boolean }) => void }) {
  const set = (i: number, p: Partial<Cond>) => onChange({ if: conds.map((c, j) => (j === i ? clean({ ...c, ...p }) : c)) });
  const vars = Object.entries(COND_VARS).filter(([k]) => k !== "via");
  return (
    <>
      <p className="xs muted">Carries on the <b>yes</b> way when this holds, the <b>no</b> way when it doesn't. A way with nothing linked just ends there.</p>
      {conds.length > 1 && (
        <div className="seg" role="group" aria-label="Which must hold">
          <button className="chip" aria-pressed={!any} onClick={() => onChange({ any: false })}>All of these</button>
          <button className="chip" aria-pressed={any} onClick={() => onChange({ any: true })}>Any of these</button>
        </div>
      )}
      {conds.map((c, i) => (
        <div key={i} className="ab-cond">
          {c.v === "via" ? <span className="small">Started by trigger {Number(c.value) + 1}</span> : (
            <>
              <select className="select" value={c.v} onChange={(e) => set(i, { v: e.target.value })} aria-label="What">
                {vars.map(([k, d]) => <option key={k} value={k} title={d}>{k}</option>)}
              </select>
              <select className="select" value={c.op} onChange={(e) => set(i, { op: e.target.value as CondOp, ...(e.target.value === "set" || e.target.value === "empty" ? { value: undefined } : {}) })} aria-label="Comparison">
                {(Object.keys(COND_OPS) as CondOp[]).map((o) => <option key={o} value={o}>{COND_OPS[o]}</option>)}
              </select>
              {c.op !== "set" && c.op !== "empty" && <input className="input" value={c.value ?? ""} onChange={(e) => set(i, { value: e.target.value })} aria-label="Value" placeholder="value" />}
            </>
          )}
          <button className="btn btn-ghost btn-icon btn-sm" aria-label="Remove this condition" onClick={() => onChange({ if: conds.filter((_, j) => j !== i) })}><X size={13} /></button>
          {c.v !== "via" && <span className="xs muted ab-cond-help">{COND_VARS[c.v]}</span>}
        </div>
      ))}
      {conds.length < 6 && <button className="btn btn-sm" onClick={() => onChange({ if: [...conds, { v: "winner", op: "is", value: "" }] })}><Plus size={13} /> Add a condition</button>}
      <p className="xs muted">Not case-sensitive. “is more / less than” compares numbers (game, nextGame).</p>
    </>
  );
}

function LinkForm({ l, from, onChange, onDelete }: { l: BLink; from?: BNode; onChange: (p: Partial<BLink>) => void; onDelete: () => void }) {
  return (
    <div className="stack ab-form">
      <div className="ab-form-head">
        <b><Link2 size={14} /> {l.port === "yes" ? "Yes link" : l.port === "no" ? "No link" : "Link"}</b>
        <button className="btn btn-sm btn-ghost btn-danger" onClick={onDelete}><Trash2 size={13} /> Delete link</button>
      </div>
      <p className="xs muted">{l.port ? `Taken when the check ${l.port === "yes" ? "holds" : "doesn't hold"}.` : from?.kind === "when" ? "What this trigger starts." : "The next card, once this one is done."}</p>
      <label className="field">Wait before the next card (seconds)
        <input className="input" type="number" min={0} max={AUTO.maxWait} value={l.wait ?? 0}
          onChange={(e) => { const w = Math.max(0, Math.min(AUTO.maxWait, Math.round(Number(e.target.value) || 0))); onChange({ wait: w || undefined }); }} />
      </label>
      <p className="xs muted">Up to {AUTO.maxWait} s on a link, {AUTO.maxTotalWait} s in all.</p>
    </div>
  );
}

function Overview({ result, catalog }: { result: { ok?: { trigger: Trigger; steps: Step[] }; err?: string; node?: string }; catalog: BroadcastAction[] }) {
  let depth = 0;
  const ends: number[] = [];
  return (
    <div className="stack ab-form">
      <b>What it will do</b>
      {result.ok ? (
        <>
          <p className="small"><b>{describeTrigger(result.ok.trigger)}</b></p>
          <ol className="ab-plan">
            {result.ok.steps.map((s, i) => {
              while (ends.length && ends[ends.length - 1] < i) { ends.pop(); depth--; }
              const el = <li key={i} style={{ paddingLeft: depth * 14 }} className={"if" in s ? "is-check" : "skip" in s ? "is-skip" : undefined}>{describeStep(s, catalog)}</li>;
              if ("if" in s && s.skip) { ends.push(i + s.skip); depth++; }
              return el;
            })}
          </ol>
        </>
      ) : <p className="small error-text"><CircleAlert size={13} /> {result.err}</p>}
      <hr />
      <b className="small">Ways to link cards</b>
      <ul className="ab-legend xs">
        <li><span className="ab-chip is-static">then</span> one after another (drag from a card's dot to the next card)</li>
        <li><span className="ab-chip is-static">then · 5 s</span> with a wait: click a link's label</li>
        <li><span className="ab-chip is-static is-yes">yes</span><span className="ab-chip is-static is-no">no</span> out of a Check: the way taken when it holds or not</li>
        <li><b>Any of these:</b> several When cards linked to the same card</li>
        <li><b>One each:</b> When cards linked to different cards, each trigger does its own</li>
        <li><b>Each in turn:</b> one card linked to several, done top one first</li>
        <li><b>Join up:</b> two ways linked into the same card, it's done on either way</li>
      </ul>
      <p className="xs muted">Delete or Backspace removes the selected card or link. Scroll to zoom, drag the board to move around. New automations are saved <b>off</b>: Test them, then switch on.</p>
    </div>
  );
}
