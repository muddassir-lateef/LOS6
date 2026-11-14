// Press ? anywhere on the dashboard (not while typing) for every keyboard shortcut.

import { Keyboard, X } from "lucide-react";
import { useEffect, useState } from "react";

const KEYS: { keys: string[]; what: string; where?: string }[] = [
  { keys: ["Ctrl", "K"], what: "Command box: type a command or search" },
  { keys: ["Ctrl", "Z"], what: "Undo the latest change" },
  { keys: ["1", "–", "9"], what: "Put scene 1–9 on air", where: "Live → On air" },
  { keys: ["R"], what: "Instant replay (the length you used last)", where: "Live → On air" },
  { keys: ["Shift", "R"], what: "Instant replay in slow motion", where: "Live → On air" },
  { keys: ["H"], what: "Save a clip (no replay)", where: "Live → On air" },
  { keys: ["Esc"], what: "Close a box, dialog or this sheet" },
  { keys: ["?"], what: "Show this sheet" },
];

export function ShortcutSheet() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable=true]")) return;
      if (e.key === "?") { e.preventDefault(); setOpen((o) => !o); }
      else if (e.key === "Escape") setOpen(false);
    };
    addEventListener("keydown", on);
    const show = () => setOpen(true);
    addEventListener("los6:shortcuts", show);
    return () => { removeEventListener("keydown", on); removeEventListener("los6:shortcuts", show); };
  }, []);
  if (!open) return null;
  return (
    <div className="cfm-back" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
      <div className="kb-sheet" role="dialog" aria-label="Keyboard shortcuts">
        <div className="kb-head">
          <h2><Keyboard size={18} /> Keyboard shortcuts</h2>
          <button className="btn btn-ghost btn-icon btn-sm" aria-label="Close" onClick={() => setOpen(false)}><X size={16} /></button>
        </div>
        <ul>
          {KEYS.map((k) => (
            <li key={k.what}>
              <span className="kb-keys">{k.keys.map((x, i) => (x === "–" ? <span key={i}>–</span> : <span key={i} className="kbd">{x}</span>))}</span>
              <span>{k.what}{k.where && <small> · {k.where}</small>}</span>
            </li>
          ))}
        </ul>
        <p className="muted xs">The scene and replay keys work on Live → On air while OBS is connected, and never while you’re typing in a box.</p>
        <button className="btn btn-sm" onClick={() => { setOpen(false); dispatchEvent(new Event("los6:tour")); }}>Take the dashboard tour</button>
      </div>
    </div>
  );
}
