// The ? next to a scene's name (scene deck, Sound grid): what the scene shows and when to use it
// (lib/sceneProfiles.ts SCENE_INFO). Hover for the text; click or tap to keep it open.
import { HelpCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { sceneInfo } from "../lib/sceneProfiles";

export function SceneHelp({ scene }: { scene: string }) {
  // where to draw the bubble: fixed on the page, under the button (a scrolling table would clip it otherwise)
  const [open, setOpen] = useState<{ x: number; y: number } | null>(null);
  const ref = useRef<HTMLSpanElement>(null);
  const pop = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!ref.current?.contains(e.target as Node) && !pop.current?.contains(e.target as Node)) setOpen(null); };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    const gone = () => setOpen(null);
    addEventListener("pointerdown", away); addEventListener("keydown", esc); addEventListener("scroll", gone, true);
    return () => { removeEventListener("pointerdown", away); removeEventListener("keydown", esc); removeEventListener("scroll", gone, true); };
  }, [open]);
  const text = sceneInfo(scene);
  return (
    <span className="scene-help" ref={ref}>
      <button type="button" className="scene-help-btn" aria-label={`What ${scene} is for`} aria-expanded={!!open} title={text}
        onClick={(e) => {
          e.stopPropagation();
          if (open) return setOpen(null);
          const r = e.currentTarget.getBoundingClientRect();
          setOpen({ x: Math.max(8, Math.min(innerWidth - 288, r.left + r.width / 2 - 140)), y: r.bottom + 6 + 160 > innerHeight ? r.top - 6 : r.bottom + 6 });
        }}><HelpCircle size={13} /></button>
      {open && createPortal(
        <span ref={pop} className={`scene-help-pop${open.y < (ref.current?.getBoundingClientRect().top ?? 0) ? " is-up" : ""}`} role="tooltip" style={{ left: open.x, top: open.y }}><b>{scene}</b>{text}</span>,
        document.body)}
    </span>
  );
}
