// Which venue TVs are on (Live → status line, the Ready list, Graphics → Venue TVs): every /tv page
// joins one realtime presence channel and says which TV it is and what it's showing; the dashboard
// reads who's there. Nothing is written to the database: a TV that closes (or loses the network)
// drops out within seconds by itself.

import { useEffect, useRef, useSyncExternalStore } from "react";
import { supabase } from "./auth";

const CHANNEL = "los6-tvs";
export type TvHere = { screen: string; name: string; slide: string; since: number };

/** On a /tv page: be counted as this TV, showing `slide`. */
export function useTvBeacon(screen: string, name: string, slide: string) {
  const ch = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const ready = useRef(false);
  const latest = useRef({ screen, name, slide });
  latest.current = { screen, name, slide };
  useEffect(() => {
    const c = supabase.channel(CHANNEL, { config: { presence: { key: `${screen}-${Math.random().toString(36).slice(2, 8)}` } } });
    ch.current = c;
    c.subscribe((st) => {
      if (st !== "SUBSCRIBED") return;
      ready.current = true;
      void c.track({ ...latest.current, since: Date.now() });
    });
    return () => { ready.current = false; void supabase.removeChannel(c); };
  }, [screen]);
  useEffect(() => {
    if (ready.current) void ch.current?.track({ screen, name, slide, since: Date.now() });
  }, [name, slide, screen]);
}

/** On the dashboard: the TVs that are on now (several pages showing the same TV count once). One
 *  channel per page, shared by every part that asks (the status chips, the Ready list, Venue TVs). */
let here: TvHere[] | null = null;
let watching = false;
const listeners = new Set<() => void>();
function watch() {
  if (watching || typeof window === "undefined") return;
  watching = true;
  const c = supabase.channel(CHANNEL);
  const read = () => {
    const all = Object.values(c.presenceState()).flat() as unknown as TvHere[];
    const by = new Map<string, TvHere>();
    for (const t of all) if (t?.screen && (!by.has(t.screen) || by.get(t.screen)!.since < t.since)) by.set(t.screen, t);
    here = [...by.values()];
    listeners.forEach((l) => l());
  };
  c.on("presence", { event: "sync" }, read).subscribe((st) => { if (st === "SUBSCRIBED") read(); });
}
const subscribe = (l: () => void) => { watch(); listeners.add(l); return () => { listeners.delete(l); }; };

export function useTvsOnline(): TvHere[] | null {
  return useSyncExternalStore(subscribe, () => here, () => here);
}
