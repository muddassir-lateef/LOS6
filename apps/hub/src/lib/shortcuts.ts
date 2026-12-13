// Keyboard shortcuts, changeable per dashboard (Settings → Keyboard shortcuts, or the ? sheet).
// Also how a Stream Deck or a cheap macro pad drives the show: set its buttons to send a key
// (F13–F24 are free on every keyboard) and bind that key here. Kept in this browser only, since
// the pad is plugged into this PC. Ctrl+K, Ctrl+Z, ? and Esc are fixed.

export type ShortcutId =
  | "scene1" | "scene2" | "scene3" | "scene4" | "scene5" | "scene6" | "scene7" | "scene8" | "scene9"
  | "replay" | "replaySlow" | "clip" | "stopReplay" | "corner" | "nextStep"
  | `go.${GotoId}`;

/** Places on the dashboard a shortcut jumps to: the tab, Live's part (for Live), and the section to scroll to
 *  (an element with data-goto="<id>"; none = the top of the part or tab). */
export type GotoId = "replays" | "scenes" | "cameras" | "mixer" | "showflow" | "matches" | "drafts" | "polls" | "gamelog" | "sound" | "graphics"
  | "schedule" | "casting" | "cabins" | "pcsetup" | "checklist";
export const GOTO: { id: GotoId; label: string; tab: string; part?: "flow" | "air" | "sound" | "match" | "graphics"; anchor?: string; def: string | null }[] = [
  { id: "replays", label: "Replays & highlights (Loop, Loop series, clips)", tab: "live", part: "air", anchor: "replays", def: "Alt+R" },
  { id: "scenes", label: "Scenes (put a scene on air)", tab: "live", part: "air", anchor: "scenes", def: "Alt+S" },
  { id: "cameras", label: "Cameras", tab: "live", part: "air", anchor: "cameras", def: null },
  { id: "mixer", label: "Audio mixer", tab: "live", part: "air", anchor: "mixer", def: null },
  { id: "showflow", label: "Show flow", tab: "live", part: "flow", def: null },
  { id: "matches", label: "Matches (the series, score, start a set)", tab: "live", part: "match", anchor: "matches", def: "Alt+M" },
  { id: "drafts", label: "Drafts", tab: "live", part: "match", anchor: "drafts", def: null },
  { id: "polls", label: "Polls & predictions", tab: "live", part: "match", anchor: "polls", def: "Alt+P" },
  { id: "gamelog", label: "Record a game (game log)", tab: "live", part: "match", anchor: "gamelog", def: "Alt+G" },
  { id: "sound", label: "Sound (every scene's levels)", tab: "live", part: "sound", def: null },
  { id: "graphics", label: "Graphics (scoreboard, lower third, TVs)", tab: "live", part: "graphics", def: null },
  { id: "schedule", label: "Schedule tab", tab: "schedule", def: null },
  { id: "casting", label: "Casting tab", tab: "casting", def: null },
  { id: "cabins", label: "Cabin screens tab", tab: "cabins", def: null },
  { id: "pcsetup", label: "PC setup tab", tab: "pcsetup", def: null },
  { id: "checklist", label: "Checklist tab", tab: "checklist", def: null },
];

/** Jump there: the dashboard (pages/Control.tsx) switches tab and part, then scrolls to the section and flashes it. */
export function goto(id: GotoId) {
  const g = GOTO.find((x) => x.id === id);
  if (g) dispatchEvent(new CustomEvent("los6:goto", { detail: g }));
}

export type Shortcut = { id: ShortcutId; label: string; def: string | null; where: string };

export const SHORTCUTS: Shortcut[] = [
  { id: "nextStep", label: "Do the next step (the big button in Show flow, or Next step in On air)", def: "Space", where: "Live" },
  ...([1, 2, 3, 4, 5, 6, 7, 8, 9] as const).map((n) => ({ id: `scene${n}` as ShortcutId, label: n <= 4 ? `Put scene ${n} on air (in Show flow: other choice ${n})` : `Put scene ${n} on air`, def: String(n), where: n <= 4 ? "Live → On air / Show flow" : "Live → On air" })),
  { id: "replay", label: "Instant replay (the length you used last)", def: "R", where: "Live → On air" },
  { id: "replaySlow", label: "Instant replay in slow motion", def: "Shift+R", where: "Live → On air" },
  { id: "clip", label: "Save a clip (no replay)", def: "H", where: "Live → On air" },
  { id: "stopReplay", label: "Stop the replay (cuts back)", def: null, where: "Live → On air" },
  { id: "corner", label: "Live game in the corner on/off", def: null, where: "Live → On air" },
  ...GOTO.map((g) => ({ id: `go.${g.id}` as ShortcutId, label: `Go to: ${g.label}`, def: g.def, where: "Go to (from any tab)" })),
];

/** Fixed keys, never bound to anything else. */
export const FIXED = ["Ctrl+K", "Ctrl+Z", "Shift+/", "Escape"];

const KEY = "los6.keys.v1";
type Bindings = Record<ShortcutId, string | null>;
const defaults = () => Object.fromEntries(SHORTCUTS.map((s) => [s.id, s.def])) as Bindings;
let cache: Bindings | null = null;

export function bindings(): Bindings {
  if (cache) return cache;
  let saved: Partial<Bindings> = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch {}
  return (cache = { ...defaults(), ...saved });
}
export function setBindings(b: Bindings) {
  cache = b;
  try { localStorage.setItem(KEY, JSON.stringify(b)); } catch {}
  dispatchEvent(new Event("los6:keys"));
}
export const resetBindings = () => setBindings(defaults());
export const isDefault = () => JSON.stringify(bindings()) === JSON.stringify(defaults());

/** "Shift+R", "F13", "Num 1", "Ctrl+Alt+P" from a key press; null for a lone modifier. */
export function comboOf(e: KeyboardEvent): string | null {
  const c = e.code;
  let k: string;
  if (/^Key[A-Z]$/.test(c)) k = c.slice(3);
  else if (/^Digit\d$/.test(c)) k = c.slice(5);
  else if (/^Numpad\d$/.test(c)) k = "Num " + c.slice(6);
  else if (/^F\d{1,2}$/.test(c)) k = c;
  else if (/^(Shift|Control|Alt|Meta)(Left|Right)?$/.test(c) || !c) return null;
  else k = ({ Slash: "/", Space: "Space", Enter: "Enter", Backquote: "`", Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]", Semicolon: ";", Quote: "'", Comma: ",", Period: ".", Backslash: "\\" } as Record<string, string>)[c] ?? c;
  return [(e.ctrlKey || e.metaKey) && "Ctrl", e.altKey && "Alt", e.shiftKey && "Shift", k].filter(Boolean).join("+");
}

/** The shortcut a key press means, if any (never while typing in a box). */
export function shortcutFor(e: KeyboardEvent): ShortcutId | null {
  if ((e.target as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable=true]")) return null;
  const combo = comboOf(e);
  if (!combo) return null;
  // Space and Enter on a focused button press that button, not a shortcut
  if ((combo === "Space" || combo === "Enter") && (e.target as HTMLElement | null)?.closest?.("button, a, summary, [role=button], [role=dialog]")) return null;
  const b = bindings();
  return (Object.keys(b) as ShortcutId[]).find((id) => b[id] === combo) ?? null;
}

/** "Shift+R" → ["Shift", "R"] for showing as keycaps. */
export const keycaps = (combo: string | null) => (combo ? combo.split("+").map((x) => (x === "" ? "+" : x)) : []);
