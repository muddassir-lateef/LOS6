// Venue TVs, each set up on its own (Live → Graphics → Venue TVs; the page is /tv?screen=1, 2, …).
// A TV plays a list of slides: the TV's own panels (score, today, food…), any overlay scene of the
// stream (all fifteen Standings views, Break, Draft, Versus, Map Pool, Champions…), or a custom slide
// (big text, a QR code). It either rotates through them, holds one (a permanent page), or mirrors the
// scene on air. A takeover puts one slide on some or all TVs for a while (then they carry on). Saved
// lists (presets) switch a TV to "Match on", "Break", "Lunch"… in one click. All of it lives in
// hub_state.tv, so every TV follows the dashboard live.

import { TV_PANELS, TV_PANEL_LABEL, type TvPanel } from "./state";
import { SCENE_NAME, SCENE_PATH, sceneOfView, STANDINGS_VIEWS } from "./standingsViews";

export type TvSlide = { id: string; secs?: number } & (
  | { kind: "panel"; panel: TvPanel }
  | { kind: "overlay"; overlay: string }
  | { kind: "text"; title: string; sub?: string }
  | { kind: "qr"; title: string; url: string }
  /** the victory showcase of a set (code, e.g. M7): what a TV plays by itself when a set is won */
  | { kind: "victory"; series: string }
);
export type TvMode = "rotate" | "hold" | "mirror";
export type TvScreenConfig = {
  id: string;
  name: string;
  mode: TvMode;
  slides: TvSlide[];
  /** hold: the slide held (its id; else the first) */
  hold: string | null;
  /** seconds per slide (0 = the crew's usual, Timing → Venue TV) */
  secs: number;
  /** the ticker: the shared announcement, this TV's own, or none */
  ticker: "shared" | "own" | "off";
  message: string;
  /** the stinger between slides (off = always a soft fade) */
  stinger: boolean;
  /** with the stinger on: also while a game is being played (missing = no: a quiet fade during games) */
  stingerInGames?: boolean;
  look: "auto" | "v1" | "v2";
  /** the header with the event, the day and the clock */
  header: boolean;
  /** shrink to fit a TV that cuts off its edges (90–100 %) */
  zoom: number;
  /** the victory takeover the moment a set is won (missing = on) */
  celebrate?: boolean;
};
export type TvPreset = { id: string; name: string; slides: TvSlide[]; secs: number };
/**
 * One slide on some or all TVs until `until` (ms; null = until ended), then they carry on. `then`: one
 * more that waits for this one to end (an automation's takeover arriving during a victory showcase).
 */
export type TvTakeoverOne = { slide: TvSlide; until: number | null; at: number; screens: "all" | string[] };
export type TvTakeover = (TvTakeoverOne & { then?: TvTakeoverOne | null }) | null;

// ---------------------------------------------------------------- the catalog

export type OverlayDef = { id: string; label: string; group: string; path: string; /** the moving background under it, as in OBS */ bg?: boolean };
export const TV_OVERLAYS: OverlayDef[] = [
  ...STANDINGS_VIEWS.map((v) => {
    const sc = sceneOfView(v.id);
    return { id: `standings:${v.id}`, label: v.label === "Table" ? "Standings table" : sc === "standings" || sc === "teams" ? v.label : `${SCENE_NAME[sc]}: ${v.label}`, group: SCENE_NAME[sc], path: `/overlay/${SCENE_PATH[sc]}?view=${v.id}`, bg: true };
  }),
  { id: "break", label: "Break (countdown, up next)", group: "Scenes", path: "/overlay/break", bg: true },
  { id: "starting", label: "Starting Soon", group: "Scenes", path: "/overlay/screen?mode=starting" },
  { id: "brb", label: "BRB", group: "Scenes", path: "/overlay/screen?mode=brb" },
  { id: "ending", label: "Ending", group: "Scenes", path: "/overlay/screen?mode=ending" },
  { id: "versus", label: "Versus intro", group: "Scenes", path: "/overlay/versus" },
  { id: "lineup", label: "Line-up", group: "Scenes", path: "/overlay/lineup", bg: true },
  { id: "draft", label: "Draft", group: "Scenes", path: "/overlay/draft", bg: true },
  { id: "tossfight", label: "Toss fight", group: "Scenes", path: "/overlay/tossfight", bg: true },
  { id: "mappool", label: "Map Pool", group: "Scenes", path: "/overlay/mappool", bg: true },
  { id: "poll", label: "Poll (stream look)", group: "Scenes", path: "/overlay/poll" },
  { id: "champions", label: "Champions", group: "Scenes", path: "/overlay/champions" },
  { id: "prizes", label: "Prizes", group: "Scenes", path: "/overlay/prizes" },
  { id: "backdrop", label: "Background video only", group: "Scenes", path: "/overlay/backdrop3d" },
  // the cabins' own screens (pages/Cabin.tsx): only for TVs in the player area, never the crowd's
  { id: "cabinA", label: "Cabin A screen (competitive intelligence on Team A's opponent)", group: "Player area", path: "/cabin?team=A" },
  { id: "cabinB", label: "Cabin B screen (competitive intelligence on Team B's opponent)", group: "Player area", path: "/cabin?team=B" },
];
export const overlayDef = (id: string) => TV_OVERLAYS.find((o) => o.id === id) ?? null;

/** The overlay that matches a scene on air (mirror mode); scenes of cameras or the game: the score panel. */
const MIRROR: Record<string, string> = {
  Standings: "", Teams: "teams", Break: "break", "Starting Soon": "starting", BRB: "brb", Ending: "ending", Versus: "versus",
  "Line-up": "lineup", Draft: "draft", "Map Pool": "mappool", Champions: "champions", Prizes: "prizes", Fantasy: "fantasy", Coins: "coins", Scouting: "scouting",
};
export function mirrorSlide(onAir: string | null | undefined, standingsView: string, teamsView = "h2h", fantasyView = "fl_board", coinsView = "coins", scoutView = "crowd"): TvSlide {
  const k = onAir ? MIRROR[onAir] : undefined;
  if (k === "") return { id: "mirror-standings", kind: "overlay", overlay: `standings:${standingsView}` };
  if (k === "teams") return { id: "mirror-teams", kind: "overlay", overlay: `standings:${teamsView}` };
  if (k === "fantasy") return { id: "mirror-fantasy", kind: "overlay", overlay: `standings:${fantasyView}` };
  if (k === "coins") return { id: "mirror-coins", kind: "overlay", overlay: `standings:${coinsView}` };
  if (k === "scouting") return { id: "mirror-scouting", kind: "overlay", overlay: `standings:${scoutView}` };
  if (k) return { id: `mirror-${k}`, kind: "overlay", overlay: k };
  return { id: "mirror-live", kind: "panel", panel: "live" };
}

export const slideLabel = (s: TvSlide) =>
  s.kind === "panel" ? TV_PANEL_LABEL[s.panel] : s.kind === "overlay" ? (overlayDef(s.overlay)?.label ?? s.overlay) : s.kind === "text" ? `Text: ${s.title}` : s.kind === "victory" ? `Victory showcase: ${s.series}` : `QR: ${s.title}`;

let n = 0;
export const newId = (p = "s") => `${p}${Date.now().toString(36)}${(n++).toString(36)}`;
export const panelSlide = (panel: TvPanel): TvSlide => ({ id: `p-${panel}`, kind: "panel", panel });

export function defaultScreen(id: string, name: string, slides?: TvSlide[]): TvScreenConfig {
  return { id, name, mode: "rotate", slides: slides ?? TV_PANELS.map(panelSlide), hold: null, secs: 0, ticker: "shared", message: "", stinger: true, stingerInGames: false, look: "auto", header: true, zoom: 100, celebrate: true };
}
/** Two TVs to start with: the main hall (everything) and the players' area (the games, standings, food). */
export const DEFAULT_SCREENS: TvScreenConfig[] = [
  defaultScreen("tv1", "Main hall"),
  defaultScreen("tv2", "Players' area", (["live", "today", "standings", "food", "next", "join"] as TvPanel[]).map(panelSlide)),
];
export const DEFAULT_PRESETS: TvPreset[] = [
  { id: "match", name: "Match on", secs: 15, slides: [panelSlide("live"), panelSlide("draft"), panelSlide("poll"), panelSlide("today"), { id: "o-road", kind: "overlay", overlay: "standings:bracket" }] },
  { id: "break", name: "Break", secs: 20, slides: [{ id: "o-changed", kind: "overlay", overlay: "standings:changed" }, { id: "o-table", kind: "overlay", overlay: "standings:table" }, panelSlide("coins"), { id: "o-grid", kind: "overlay", overlay: "standings:grid" }, panelSlide("photos"), panelSlide("join")] },
  { id: "lunch", name: "Lunch", secs: 20, slides: [panelSlide("food"), panelSlide("today"), { id: "o-players", kind: "overlay", overlay: "standings:players" }, panelSlide("photos"), panelSlide("join")] },
  { id: "dayend", name: "Day end", secs: 20, slides: [{ id: "o-today", kind: "overlay", overlay: "standings:today" }, { id: "o-table2", kind: "overlay", overlay: "standings:table" }, { id: "o-records", kind: "overlay", overlay: "standings:records" }, panelSlide("coins"), panelSlide("join")] },
];

/** The TVs (the two defaults until the crew changes anything) and the saved lists. */
export const screensOf = (tv: { screens?: TvScreenConfig[] | null }) => (tv.screens?.length ? tv.screens : DEFAULT_SCREENS);
export const presetsOf = (tv: { presets?: TvPreset[] | null }) => tv.presets ?? DEFAULT_PRESETS;

/** Which TV a page is: ?screen=2 (its place in the list), its id or its name; else the first. */
export function pickScreen(screens: TvScreenConfig[], q: string | null): TvScreenConfig {
  const list = screens.length ? screens : DEFAULT_SCREENS;
  if (!q) return list[0];
  const k = Number(q);
  if (Number.isInteger(k) && k >= 1 && k <= list.length) return list[k - 1];
  const s = q.toLowerCase();
  return list.find((x) => x.id.toLowerCase() === s) ?? list.find((x) => x.name.toLowerCase() === s) ?? list.find((x) => x.name.toLowerCase().includes(s)) ?? list[0];
}

/** The takeover on now: this one, or the one waiting after it once its time has come. */
export function currentTakeover(t: TvTakeover, now: number): TvTakeoverOne | null {
  if (!t) return null;
  if (now >= t.at - 60_000 && (t.until === null || now < t.until)) return t;
  const n = t.then;
  return n && now >= n.at && (n.until === null || now < n.until) ? n : null;
}
export const takeoverOn = (t: TvTakeover, screenId: string, now: number) => {
  const c = currentTakeover(t, now);
  return !!c && (c.screens === "all" || c.screens.includes(screenId));
};
/**
 * A takeover from an automation: a victory showcase is never cut short. Anything else arriving while
 * one is on waits and starts the moment it ends; a new victory replaces anything. (By hand, the crew's
 * takeover always replaces what's on.)
 */
export function queueTakeover(cur: TvTakeover, next: TvTakeoverOne, now: number): TvTakeover {
  const on = currentTakeover(cur, now);
  if (on && on.slide.kind === "victory" && next.slide.kind !== "victory" && on.until !== null) {
    const secs = next.until === null ? null : next.until - next.at;
    return { ...on, then: { ...next, at: on.until, until: secs === null ? null : on.until + secs } };
  }
  return { ...next, then: null };
}

/** The slide from a short description ("standings:grid", "panel:food", "text:Food is served|Upstairs", "qr:Vote|https://…"). */
export function parseSlide(spec: string): TvSlide | null {
  const [kind, ...rest] = spec.split(":");
  const v = rest.join(":").trim();
  const k = kind.trim().toLowerCase();
  if (!v && (TV_PANELS as readonly string[]).includes(k)) return panelSlide(k as TvPanel);
  if (k === "panel" && (TV_PANELS as readonly string[]).includes(v)) return panelSlide(v as TvPanel);
  if (k === "standings" && overlayDef(`standings:${v}`)) return { id: newId("o"), kind: "overlay", overlay: `standings:${v}` };
  if (overlayDef(k)) return { id: newId("o"), kind: "overlay", overlay: k };
  if (k === "overlay" && overlayDef(v)) return { id: newId("o"), kind: "overlay", overlay: v };
  if (k === "text" && v) { const [title, sub] = v.split("|"); return { id: newId("t"), kind: "text", title: title.trim().slice(0, 60), sub: sub?.trim().slice(0, 120) || undefined }; }
  if (k === "victory" && v) return { id: newId("v"), kind: "victory", series: v.toUpperCase() };
  if (k === "qr" && v.includes("|")) { const [title, url] = v.split("|"); if (/^https?:\/\//.test(url.trim())) return { id: newId("q"), kind: "qr", title: title.trim().slice(0, 60), url: url.trim() }; }
  return null;
}
export const SLIDE_SPEC_HELP = `victory:<set code> (the victory showcase, e.g. victory:M7), panel names (${TV_PANELS.join(", ")}), standings:<view> (${STANDINGS_VIEWS.map((v) => v.id).join(", ")}), scenes (${TV_OVERLAYS.filter((o) => o.group === "Scenes").map((o) => o.id).join(", ")}), text:Title|optional line, qr:Title|https://link`;

// ---------------------------------------------------------------- Copilot and automations

type HubLike = { state: { tv: { screens?: TvScreenConfig[] | null; presets?: TvPreset[] | null; takeover: TvTakeover; message: string } }; patch: (p: { tv: Record<string, unknown> }) => void };

/** One tool for the venue TVs: what each shows, how, takeovers, saved lists, tickers. */
export function tvControlAction(hub: HubLike, undo?: (text: string, f: () => unknown) => void): import("./actions").BroadcastAction {
  const screens = screensOf(hub.state.tv);
  const presets = presetsOf(hub.state.tv);
  const describe = screens.map((s, i) => `${i + 1}. ${s.name}: ${s.mode === "mirror" ? "mirrors the stream" : s.mode === "hold" ? `holds ${slideLabel(s.slides.find((x) => x.id === s.hold) ?? s.slides[0] ?? panelSlide("join"))}` : `rotates ${s.slides.map(slideLabel).join(", ")}`}`).join("; ");
  return {
    id: "tv.control", label: "Control the venue TVs", risk: "safe",
    description: `The venue TVs, each set up on its own (/tv?screen=N). Now: ${describe}. Saved lists: ${presets.map((p) => p.name).join(", ")}. ${hub.state.tv.takeover ? `A takeover is on: ${slideLabel(hub.state.tv.takeover.slide)}.` : ""}`
      + ` do: status; mode (mode rotate|hold|mirror); hold (slide: holds it as a permanent page); add / remove (slide); list (slides: comma separated, replaces the TV's list); preset (preset name: use a saved list); takeover (slide, seconds, 0 = until ended; screen or all); end_takeover; ticker (message; with screen = that TV's own ticker, else the shared announcement); secs (seconds per slide, 0 = usual). screen = a TV's number or name, or all (default: all for a takeover, else TV 1). Slides: ${SLIDE_SPEC_HELP}.`,
    params: [
      { name: "do", type: "string", description: "What to do", enum: ["status", "mode", "hold", "add", "remove", "list", "preset", "takeover", "end_takeover", "ticker", "secs"] },
      { name: "screen", type: "string", description: "Which TV: its number or name, or all", optional: true },
      { name: "mode", type: "string", description: "mode: rotate, hold or mirror", enum: ["rotate", "hold", "mirror"], optional: true },
      { name: "slide", type: "string", description: "A slide, e.g. standings:grid, food, text:Food is served|Upstairs", optional: true },
      { name: "slides", type: "string", description: "list: slides, comma separated", optional: true },
      { name: "preset", type: "string", description: "preset: a saved list's name", optional: true },
      { name: "seconds", type: "number", description: "takeover: how long (0 = until ended); secs: per slide", optional: true, min: 0, max: 3600 },
      { name: "message", type: "string", description: "ticker: the text (empty clears)", optional: true },
    ],
    run: async (a) => {
      const what = String(a?.do ?? "status");
      const tv = hub.state.tv;
      const all = screensOf(tv);
      const who = String(a?.screen ?? "").trim();
      const targets = who.toLowerCase() === "all" ? all : who ? [pickScreen(all, who)] : what === "takeover" ? all : [all[0]];
      const wasScreens = tv.screens, wasTake = tv.takeover, wasMsg = tv.message;
      const setScreens = (f: (s: TvScreenConfig) => TvScreenConfig, text: string) => {
        hub.patch({ tv: { screens: all.map((s) => (targets.some((t) => t.id === s.id) ? f(s) : s)) } });
        undo?.(text, () => hub.patch({ tv: { screens: wasScreens } }));
        return text;
      };
      const names = targets.map((t) => t.name).join(", ");
      const slideArg = () => { const s = parseSlide(String(a?.slide ?? "")); if (!s) throw new Error(`Which slide? ${SLIDE_SPEC_HELP}.`); return s; };
      if (what === "status") return describe + (tv.takeover ? ` · Takeover: ${slideLabel(tv.takeover.slide)}` : "");
      if (what === "mode") {
        const m = a?.mode as TvMode;
        if (!["rotate", "hold", "mirror"].includes(m)) throw new Error("mode: rotate, hold or mirror.");
        return setScreens((s) => ({ ...s, mode: m }), `${names}: ${m === "mirror" ? "mirrors the stream" : m === "hold" ? "holds one page" : "rotates"}.`);
      }
      if (what === "hold") {
        const s = slideArg();
        return setScreens((x) => {
          const same = x.slides.find((y) => slideLabel(y) === slideLabel(s));
          return same ? { ...x, mode: "hold", hold: same.id } : { ...x, mode: "hold", slides: [...x.slides, s], hold: s.id };
        }, `${names}: holds ${slideLabel(s)}.`);
      }
      if (what === "add") { const s = slideArg(); return setScreens((x) => ({ ...x, slides: [...x.slides, { ...s, id: newId(s.kind[0]) }] }), `${slideLabel(s)} added to ${names}.`); }
      if (what === "remove") { const s = slideArg(); return setScreens((x) => ({ ...x, slides: x.slides.filter((y) => slideLabel(y) !== slideLabel(s)) }), `${slideLabel(s)} taken off ${names}.`); }
      if (what === "list") {
        const specs = String(a?.slides ?? "").split(",").map((x) => x.trim()).filter(Boolean);
        const list = specs.map(parseSlide);
        const bad = specs.filter((_, i) => !list[i]);
        if (!specs.length || bad.length) throw new Error(`Unknown slide${bad.length === 1 ? "" : "s"}: ${bad.join(", ") || "(none given)"}. ${SLIDE_SPEC_HELP}.`);
        return setScreens((x) => ({ ...x, mode: "rotate", slides: list as TvSlide[] }), `${names}: rotates ${(list as TvSlide[]).map(slideLabel).join(", ")}.`);
      }
      if (what === "preset") {
        const k = String(a?.preset ?? "").toLowerCase();
        const p = presetsOf(tv).find((x) => x.name.toLowerCase() === k) ?? presetsOf(tv).find((x) => x.name.toLowerCase().includes(k));
        if (!p) throw new Error(`No saved list “${a?.preset}”. Saved: ${presetsOf(tv).map((x) => x.name).join(", ")}.`);
        return setScreens((x) => ({ ...x, mode: "rotate", secs: p.secs, slides: p.slides.map((s) => ({ ...s, id: newId(s.kind[0]) })) }), `${names}: ${p.name}.`);
      }
      if (what === "takeover") {
        const s = slideArg();
        const secs = Math.max(0, Math.min(3600, Math.round(Number(a?.seconds ?? 60))));
        const one = { slide: s, at: Date.now(), until: secs ? Date.now() + secs * 1000 : null, screens: (targets.length === all.length ? "all" : targets.map((t) => t.id)) as TvTakeoverOne["screens"] };
        hub.patch({ tv: { takeover: queueTakeover(tv.takeover, one, Date.now()) } });
        undo?.("TV takeover", () => hub.patch({ tv: { takeover: wasTake } }));
        return `${slideLabel(s)} on ${targets.length === all.length ? "every TV" : names}${secs ? ` for ${secs} s` : " until ended"}.`;
      }
      if (what === "end_takeover") { hub.patch({ tv: { takeover: null } }); return "Takeover ended: the TVs carry on."; }
      if (what === "ticker") {
        const msg = String(a?.message ?? "").slice(0, 140);
        if (!who) { hub.patch({ tv: { message: msg } }); undo?.("TV announcement", () => hub.patch({ tv: { message: wasMsg } })); return msg ? `Every TV's ticker: “${msg}”.` : "Announcement cleared."; }
        return setScreens((x) => ({ ...x, ticker: msg ? "own" : "shared", message: msg }), msg ? `${names}: own ticker “${msg}”.` : `${names}: back on the shared announcement.`);
      }
      if (what === "secs") { const v = Math.max(0, Math.min(300, Math.round(Number(a?.seconds ?? 0)))); return setScreens((x) => ({ ...x, secs: v && v < 5 ? 5 : v }), `${names}: ${v ? `${Math.max(5, v)} s` : "the usual time"} per slide.`); }
      throw new Error(`Unknown: ${what}`);
    },
  };
}
