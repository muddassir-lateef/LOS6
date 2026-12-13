// Competitive intelligence for the cabin screens (pages/Cabin.tsx): what a team wants to know about its opponent,
// the maps and the civs, worked out from what's public (finished drafts, the game log), live as the set goes on.
//   phaseOf()      where the set is: before the drafts, map draft, civ draft, before a game, in a game, over
//   mapIntel()     each pool map: banned / picked now, how often the opponent picks or bans it, both teams' record on it
//   civIntel()     the opponent's civ habits against what's still free in the civ draft running now
//   meta()         the whole event: the most picked and banned civs, games and winners per map
//   MAP_NOTES      what each map does with hunt and its random variations (from its map script, LOS6 Map Pack)

import { DRAFT_MAPS } from "./cmPresets";
import type { LiveDraft } from "./draft";
import { draftPicks, type SeriesDraft } from "./seriesDrafts";
import type { SeriesGame, Side } from "./seriesGames";
import type { Series } from "./series";
import { other, type Scouting, type SeriesSheet } from "./teamSheets";

export type Phase = "none" | "before" | "maps" | "civs" | "pick" | "pregame" | "game" | "over";

/** Where the set stands: drafts (which), between games, a game on, or over. `gameOn`: a game's timer is running. */
export function phaseOf(sheet: SeriesSheet | null, gameOn: boolean): Phase {
  if (!sheet) return "none";
  if (sheet.over) return "over";
  if (sheet.mapDraft !== "done") return sheet.mapDraft === "none" && sheet.civDraft === "none" ? "before" : "maps";
  if (sheet.civDraft !== "done") return "civs";
  if (gameOn) return "game";
  return sheet.pick ? "pick" : "pregame";
}
export const PHASE_LABEL: Record<Phase, string> = {
  none: "Scouting", before: "Before the drafts", maps: "Map draft", civs: "Civ draft", pick: "Map pick", pregame: "Before the game", game: "Game on", over: "Set over",
};

const officialDone = (drafts: SeriesDraft[], s: Series, kind: "maps" | "civs") =>
  (drafts.find((d) => d.series_id === s.id && d.kind === kind && !d.practice && !d.voided_at)?.result ?? null) as LiveDraft | null;
const banned = (d: LiveDraft | null, side?: Side) =>
  (d?.entries ?? []).filter((e) => (e.action === "ban" || e.action === "snipe") && (!side || (e.side === "host" ? "a" : "b") === side)).map((e) => e.name);

export type MapRow = {
  map: string; admin: boolean;
  /** in the set on air: banned by us / them, picked by us / them, or open */
  now: "open" | "banned-us" | "banned-them" | "picked-us" | "picked-them" | "admin";
  theyPicked: number; theyBanned: number;
  them: { w: number; l: number }; us: { w: number; l: number };
  games: number;
};

/** Every pool map for this set: its status now, the opponent's draft habits on it, both teams' record there. */
/** pool: the set's drafted maps (the show match keeps its own: cmPresets draftMaps). Game 1 ("admin" below) is the
 *  show match's admin map (not drafted: no habits) or, in the tournament, the map the draft picked at random. */
export function mapIntel(sheet: SeriesSheet, maps: LiveDraft | null, opp: Scouting | null, ours: Scouting | null, games: SeriesGame[], series: Series[], pool: string[] = DRAFT_MAPS): MapRow[] {
  const adminM = sheet.maps.find((m) => m.by === "admin")?.map ?? null;
  const g1 = adminM ?? maps?.game1?.name ?? null;
  const side = sheet.side;
  const rec = (sc: Scouting | null, m: string) => {
    const r = { w: 0, l: 0 };
    for (const x of sc?.sets ?? []) for (const g of x.maps) if ((g.map ?? "").toLowerCase() === m.toLowerCase()) { if (g.won) r.w++; else r.l++; }
    return r;
  };
  const doneIds = new Set(series.filter((s) => s.status !== "upcoming").map((s) => s.id));
  return [...(adminM ? [adminM] : []), ...pool].map((m) => {
    const admin = m === adminM;
    const picked = (maps?.entries ?? []).find((e) => (e.action === "pick" || e.action === "steal") && e.name === m);
    const ban = (maps?.entries ?? []).find((e) => (e.action === "ban" || e.action === "snipe") && e.name === m);
    const who = (e: { side: "host" | "guest" }) => ((e.side === "host" ? "a" : "b") === side ? "us" : "them");
    const now: MapRow["now"] = m === g1 ? "admin" : picked ? (`picked-${who(picked)}` as const) : ban ? (`banned-${who(ban)}` as const) : "open";
    return {
      map: m, admin, now,
      theyPicked: opp?.mapPicks.find((x) => x.name === m)?.n ?? 0,
      theyBanned: opp?.mapBans.find((x) => x.name === m)?.n ?? 0,
      them: rec(opp, m), us: rec(ours, m),
      games: games.filter((g) => g.winner && doneIds.has(g.series_id) && (g.map ?? "").toLowerCase() === m.toLowerCase()).length,
    };
  });
}

export type CivHabit = { civ: string; picked: number; banned: number; won: number; played: number; free: boolean; takenBy: "us" | "them" | "ban" | null };

/** The opponent's civ habits (picks, bans, wins) against the civ draft running now: which of their favourites are still free. */
export function civIntel(opp: Scouting | null, civs: LiveDraft | null, side: Side): { favourites: CivHabit[]; likelyBans: CivHabit[] } {
  const taken = new Map<string, CivHabit["takenBy"]>();
  for (const e of civs?.entries ?? []) {
    const mine = (e.side === "host" ? "a" : "b") === side;
    taken.set(e.name, e.action === "ban" || e.action === "snipe" ? "ban" : mine ? "us" : "them");
  }
  const habit = (civ: string): CivHabit => {
    const p = opp?.played.find((x) => x.civ === civ);
    return {
      civ, picked: opp?.picks.find((x) => x.name === civ)?.n ?? 0, banned: opp?.bans.find((x) => x.name === civ)?.n ?? 0,
      won: p?.wins ?? 0, played: p?.games ?? 0, free: !taken.has(civ), takenBy: taken.get(civ) ?? null,
    };
  };
  const favourites = (opp?.picks ?? []).map((x) => habit(x.name)).sort((a, b) => b.picked - a.picked || b.won - a.won).slice(0, 12);
  const likelyBans = (opp?.bans ?? []).map((x) => habit(x.name)).slice(0, 6);
  return { favourites, likelyBans };
}

export type Meta = { sets: number; picks: { name: string; n: number }[]; bans: { name: string; n: number }[]; winners: { civ: string; w: number; g: number }[] };

/** The event so far: the most picked and banned civs, and the civs that win most. Optionally only games on one map.
 *  show: the show match's own meta (the show match and the tournament never mix). */
export function meta(series: Series[], drafts: SeriesDraft[], games: SeriesGame[], onMap?: string | null, show = false): Meta {
  const done = series.filter((s) => s.status !== "upcoming" && (s.stage === "show") === show);
  const count = (names: string[]) => { const m = new Map<string, number>(); for (const n of names) m.set(n, (m.get(n) ?? 0) + 1); return [...m].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n); };
  const civDrafts = done.map((s) => officialDone(drafts, s, "civs")).filter((d): d is LiveDraft => !!d?.done);
  const picks = count(civDrafts.flatMap((d) => [...draftPicks(d, "a"), ...draftPicks(d, "b")]));
  const bans = count(civDrafts.flatMap((d) => banned(d)));
  const ids = new Set(done.map((s) => s.id));
  const w = new Map<string, { w: number; g: number }>();
  for (const g of games.filter((x) => x.winner && ids.has(x.series_id) && (!onMap || (x.map ?? "").toLowerCase() === onMap.toLowerCase()))) {
    for (const c of g.civs) { const r = w.get(c.civ) ?? { w: 0, g: 0 }; r.g++; if (c.side === g.winner) r.w++; w.set(c.civ, r); }
  }
  const winners = [...w].map(([civ, r]) => ({ civ, ...r })).filter((r) => r.g >= 1).sort((a, b) => b.w - a.w || a.g - b.g);
  return { sets: civDrafts.length, picks, bans, winners };
}

/** The opponent's players: who plays pocket most, each one's civs and record (from their sets so far). */
export function pocketRead(opp: Scouting | null) {
  const ps = [...(opp?.players ?? [])];
  const pocket = ps.filter((p) => p.pocket > 0).sort((a, b) => b.pocket - a.pocket)[0] ?? null;
  return { pocket, players: ps };
}

/** What each map does with hunt and its random variations (read from its map script in the LOS6 Map Pack). */
export const MAP_NOTES: Record<string, string[]> = {
  "Arabia": ["2–4 deer-type hunt near (20–28 tiles), 2–4 more at 36–40", "Never small hunt in the LOS6 version", "One of 11 biomes; hills, cliffs and ponds vary"],
  "Arena": ["3–4 deer-type hunt", "Relics can be anywhere", "One of 10 biomes, snow included"],
  "Black Forest": ["3–4 deer-type hunt (never small hunt in the LOS6 version)", "An extra boar further out", "Relics spread per player"],
  "Front Line": ["6 hunt per player", "Season varies: spring, alpine, frozen, autumn, tropical"],
  "Hideout": ["3–4 hunt, always inside the walls (10–14 tiles)", "Season varies; walls are palisades"],
  "Land Nomad": ["No Town Center at the start", "Deer-type hunt only", "One of 11 biomes"],
  "Grand Bara": ["Zebra and ostrich hunt", "Elephant and rhino to lure (400 food each)", "Goats to herd; lions about"],
  "Menindee": ["3–4 emus and 2 boars per player", "Sheep near home"],
  "Team Acropolis": ["Ibex and deer hunt, boars to lure", "Wolves and bears about"],
  "Tres Leches": ["4 ostriches and 2 rhinos per player", "Water buffalo to herd; elephants in the mangrove shallows", "Deer, ibex and zebra herds across the map"],
};
export const mapNotes = (m: string | null | undefined) => (m ? MAP_NOTES[m] ?? MAP_NOTES[Object.keys(MAP_NOTES).find((k) => k.replace(/\s/g, "").toLowerCase() === m.replace(/\s/g, "").toLowerCase()) ?? ""] ?? [] : []);
export { other };
