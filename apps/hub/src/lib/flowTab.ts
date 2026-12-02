// Live → Show flow: hidden unless this dashboard turns it on (Settings → This dashboard → Show flow tab).
// Off, Live opens on On air (which has the scenes, replays, player cards and the same keyboard keys).
// Remembered per browser; shared by the page (the settings sheet and Live see the change at once).
import { useSyncExternalStore } from "react";

const KEY = "los6.flowTab";
let on = (() => { try { return localStorage.getItem(KEY) === "on"; } catch { return false; } })();
const subs = new Set<() => void>();
export const setFlowTab = (v: boolean) => { on = v; try { localStorage.setItem(KEY, v ? "on" : "off"); } catch { /* private window */ } subs.forEach((f) => f()); };
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const useFlowTab = () => useSyncExternalStore(subscribe, () => on);
