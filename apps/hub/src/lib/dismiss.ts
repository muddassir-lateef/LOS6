// Popovers (the status pill, Waiting for you): close on a click or tap anywhere else, or Esc.
import { useEffect, useRef } from "react";

export function useDismiss<T extends HTMLElement>(open: boolean, close: () => void) {
  const ref = useRef<T>(null);
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) latest.current(); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") latest.current(); };
    addEventListener("pointerdown", down, true);
    addEventListener("keydown", key);
    return () => { removeEventListener("pointerdown", down, true); removeEventListener("keydown", key); };
  }, [open]);
  return ref;
}
