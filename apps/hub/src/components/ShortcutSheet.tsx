// Press ? anywhere on the dashboard (not while typing) for every keyboard shortcut. "Change keys"
// (also Settings → Keyboard shortcuts) lets this dashboard use its own keys, e.g. for a Stream Deck
// or macro pad (lib/shortcuts.ts). Each change can be undone.

import { Keyboard, RotateCcw, X } from "lucide-react";
import { useEffect, useState } from "react";
import { bindings, comboOf, FIXED, isDefault, keycaps, resetBindings, setBindings, SHORTCUTS, type ShortcutId } from "../lib/shortcuts";
import { offerUndo } from "../lib/undo";

const FIXED_ROWS: { keys: string[]; what: string }[] = [
  { keys: ["Ctrl", "K"], what: "Command box: type a command or search" },
  { keys: ["Ctrl", "Z"], what: "Undo the latest change" },
  { keys: ["Esc"], what: "Close a box, dialog or this sheet" },
  { keys: ["?"], what: "Show this sheet" },
];

const Caps = ({ combo }: { combo: string | null }) =>
  combo ? <span className="kb-keys">{keycaps(combo).map((x, i) => <span key={i} className="kbd">{x}</span>)}</span> : <span className="muted xs">none</span>;

export function ShortcutSheet() {
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState(false);
  const [waiting, setWaiting] = useState<ShortcutId | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [, bump] = useState(0);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable=true]")) return;
      if (e.key === "?") { e.preventDefault(); setOpen((o) => !o); }
      else if (e.key === "Escape") { setOpen(false); setEdit(false); }
    };
    addEventListener("keydown", on);
    const show = (e: Event) => { setOpen(true); setEdit((e as CustomEvent<{ edit?: boolean }>).detail?.edit === true); };
    const changed = () => bump((n) => n + 1);
    addEventListener("los6:shortcuts", show);
    addEventListener("los6:keys", changed);
    return () => { removeEventListener("keydown", on); removeEventListener("los6:shortcuts", show); removeEventListener("los6:keys", changed); };
  }, []);

  // waiting for a key: the next press becomes the shortcut (Esc cancels, Backspace/Delete = none)
  useEffect(() => {
    if (!waiting) return;
    const grab = (e: KeyboardEvent) => {
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.key === "Escape") return setWaiting(null);
      const combo = e.key === "Backspace" || e.key === "Delete" ? null : comboOf(e);
      if (combo === null && e.key !== "Backspace" && e.key !== "Delete") return; // a lone Shift/Ctrl: keep waiting
      if (combo && FIXED.includes(combo)) { setNote(`${combo} is fixed (${combo === "Shift+/" ? "?" : combo}): pick another key.`); return; }
      const was = { ...bindings() };
      const next = { ...was, [waiting]: combo };
      const clash = combo ? (Object.keys(was) as ShortcutId[]).find((id) => id !== waiting && was[id] === combo) : undefined;
      if (clash) next[clash] = null;
      setBindings(next);
      const label = SHORTCUTS.find((s) => s.id === waiting)!.label;
      setNote(clash ? `${combo} now does “${label}”; “${SHORTCUTS.find((s) => s.id === clash)!.label}” has no key now.` : null);
      offerUndo(`Shortcut: ${label} → ${combo ?? "none"}`, () => setBindings(was));
      setWaiting(null);
    };
    addEventListener("keydown", grab, true);
    return () => removeEventListener("keydown", grab, true);
  }, [waiting]);

  if (!open) return null;
  const b = bindings();
  const close = () => { setOpen(false); setEdit(false); setWaiting(null); setNote(null); };
  return (
    <div className="cfm-back" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="kb-sheet" role="dialog" aria-label="Keyboard shortcuts">
        <div className="kb-head">
          <h2><Keyboard size={18} /> Keyboard shortcuts</h2>
          <button className="btn btn-ghost btn-icon btn-sm" aria-label="Close" onClick={close}><X size={16} /></button>
        </div>
        <ul>
          {SHORTCUTS.filter((s) => edit || b[s.id]).map((s) => (
            <li key={s.id} className={waiting === s.id ? "is-waiting" : ""}>
              {edit
                ? <button className="btn btn-sm kb-bind" onClick={() => { setNote(null); setWaiting(waiting === s.id ? null : s.id); }} aria-label={`Change the key for: ${s.label}`}>
                    {waiting === s.id ? "Press a key…" : <Caps combo={b[s.id]} />}
                  </button>
                : <Caps combo={b[s.id]} />}
              <span>{s.label} <small> · {s.where}</small></span>
            </li>
          ))}
          {FIXED_ROWS.map((k) => (
            <li key={k.what}><span className="kb-keys">{k.keys.map((x) => <span key={x} className="kbd">{x}</span>)}</span><span>{k.what}</span></li>
          ))}
        </ul>
        {note && <p className="small kb-note" role="status">{note}</p>}
        {edit
          ? <p className="muted xs">Click a key, then press the new one (Backspace = no key, Esc = cancel). <b>Stream Deck or macro pad:</b> set each of its buttons to send a key nobody types (F13–F24 are free) and bind that key here. These keys are for this dashboard only.</p>
          : <p className="muted xs">The scene and replay keys work on Live → On air while OBS is connected, and never while you’re typing in a box.</p>}
        <div className="kb-foot">
          <button className={`btn btn-sm ${edit ? "btn-on" : ""}`} aria-pressed={edit} onClick={() => { setEdit(!edit); setWaiting(null); setNote(null); }}>{edit ? "Done" : "Change keys"}</button>
          {edit && !isDefault() && <button className="btn btn-sm btn-ghost" onClick={() => { const was = { ...bindings() }; resetBindings(); offerUndo("Shortcuts back to the usual keys", () => setBindings(was)); }}><RotateCcw size={13} /> Usual keys</button>}
          <span className="spacer" />
          <button className="btn btn-sm btn-ghost" onClick={() => { close(); dispatchEvent(new Event("los6:tour")); }}>Take the dashboard tour</button>
        </div>
      </div>
    </div>
  );
}
