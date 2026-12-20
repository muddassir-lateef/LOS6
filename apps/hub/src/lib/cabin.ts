// The two managed screens in each cabin (pages/Cabin.tsx), and what they need from the rest of the hub:
//   Intel screen   /cabin?team=A                    competitive intelligence, always (lib/intel.ts)
//   Action screen  /cabin?team=A&screen=action&key=…  the captain drafts here; after a game the loser picks the next
//                                                    map here (migration 0093, cabin_map_pick); otherwise the next
//                                                    game, the score, the result
// The crew runs them from the dashboard's Cabin screens tab: which set the cabins follow (the one on air by default),
// each Action screen's mode (Auto, or held on Welcome / Off), how long a map pick takes before it flashes, messages,
// and picking a map for a team that can't. Sides: the lower crowd-scouting seed is Team A in each set (it bans first
// and takes the first civ), sidesFromSeeds().

import { useEffect, useRef, useState } from "react";
import { supabase } from "./auth";
import { saveGame } from "./seriesGames";
import { sideTeam, updateSeries, type Series } from "./series";

export type CabinTeam = "A" | "B";
/** What an Action screen shows: auto (follows the set), or held by the crew on one view (Cabin screens tab). */
export type ActionMode = "auto" | "welcome" | "toss" | "draft" | "pick" | "next" | "off";
/** The views an Action screen can be on, for the crew's live status. */
export type ActionView = "off" | "welcome" | "toss" | "swap" | "draft" | "pick" | "game" | "next" | "over" | "none";
export const ACTION_MODES: [ActionMode, string][] = [
  ["auto", "Auto (follows the set)"], ["welcome", "Welcome"], ["toss", "Toss fight"], ["draft", "The draft"],
  ["pick", "Next map pick"], ["next", "Next game"], ["off", "Off (black)"],
];
export const VIEW_LABEL: Record<ActionView, string> = {
  off: "Off (black)", welcome: "Welcome", toss: "Toss fight (playing here)", swap: "Swap cabins (waiting for the teams)", draft: "The draft (drafting here)", pick: "Next map pick",
  game: "Game in progress", next: "Next game", over: "Set over", none: "No set",
};

/** The toss fight of a set for one cabin's team (its token, with the cabin key), or null. Polls every 3 s. */
export type CabinToss = { id: string; token: string; room: string; side: "a" | "b"; status: "waiting" | "decided" | "chosen"; team_a: string; team_b: string; winner: "a" | "b" | null; choice: "host" | "guest" | null; disputed: boolean };
export function useCabinToss(cabin: CabinTeam, key: string | null, seriesId: string | null) {
  const [t, setT] = useState<CabinToss | null>(null);
  useEffect(() => {
    if (!key || !seriesId) { setT(null); return; }
    let alive = true;
    const look = () => supabase.rpc("cabin_toss_get", { p_cabin: cabin, p_key: key, p_series: seriesId }).then(({ data }) => { if (alive) setT((data as CabinToss | null) ?? null); });
    look();
    const i = setInterval(look, 3000);
    return () => { alive = false; clearInterval(i); };
  }, [cabin, key, seriesId]);
  return t;
}

/** Live status: each cabin screen says what it's showing (Supabase presence; nothing saved). */
export type ScreenStatus = { cabin: CabinTeam; screen: "action" | "intel"; view: string; label: string; set: string | null; at: number };
const STATUS_CH = "cabin-screens";
/** On a cabin screen: report what it shows (again whenever it changes). */
export function useReportScreen(st: Omit<ScreenStatus, "at"> | null) {
  const json = st ? JSON.stringify(st) : null;
  useEffect(() => {
    if (!json) return;
    const me = JSON.parse(json) as Omit<ScreenStatus, "at">;
    const ch = supabase.channel(STATUS_CH, { config: { presence: { key: `${me.cabin}-${me.screen}-${Math.random().toString(36).slice(2, 7)}` } } });
    ch.subscribe((s) => { if (s === "SUBSCRIBED") void ch.track({ ...me, at: Date.now() }); });
    return () => { void supabase.removeChannel(ch); };
  }, [json]);
}
/** On the dashboard: every cabin screen open right now. */
export function useScreenStatus() {
  const [list, setList] = useState<ScreenStatus[]>([]);
  useEffect(() => {
    const ch = supabase.channel(STATUS_CH);
    const sync = () => setList(Object.values(ch.presenceState()).flat() as unknown as ScreenStatus[]);
    ch.on("presence", { event: "sync" }, sync).subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, []);
  return list;
}
/** A map pick for one set takes this long before the picking team's screen flashes (seconds). */
export const DEFAULT_PICK_FLASH = 120;

/** The set the cabin screens follow: the crew's choice (a code), else the set on air, else the next one. */
export const cabinSetOf = (series: Series[], chosen: string | null | undefined) =>
  (chosen ? series.find((s) => s.code === chosen) : null) ?? series.find((s) => s.status === "live") ?? [...series].filter((s) => s.status === "upcoming").sort((a, b) => a.position - b.position)[0] ?? null;

/** The cabins' links: a secret per cabin for the Action screens (staff only). */
export function useCabinKeys(enabled: boolean) {
  const [keys, setKeys] = useState<Record<CabinTeam, string> | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) return;
    supabase.rpc("cabin_keys_get").then(({ data, error: e }) => { if (e) setError(e.message); else setKeys(data as Record<CabinTeam, string>); });
  }, [enabled]);
  const reset = async () => { const { data, error: e } = await supabase.rpc("cabin_keys_reset"); if (e) throw new Error(e.message); setKeys(data as Record<CabinTeam, string>); };
  return { keys, error, reset };
}

/** The losing cabin picks the next game's map on its Action screen. */
export async function cabinMapPick(cabin: CabinTeam, key: string, seriesId: string, game: number, map: string) {
  const { data, error } = await supabase.rpc("cabin_map_pick", { p_cabin: cabin, p_key: key, p_series: seriesId, p_game: game, p_map: map });
  if (error) throw new Error(error.message);
  return data as { ok: true; game: number; map: string };
}

/** Staff: set the next game's map for a team that can't pick on its screen. */
export const crewMapPick = (seriesId: string, game: number, map: string) => saveGame({ series_id: seriesId, game, map, winner: null, civs: [] });

// ---------------------------------------------------------------- sides from the crowd scouting seeds

export type SeedFlip = { id: string; code: string; nowA: number; nowB: number };
/**
 * Which group sets change sides so the lower crowd-scouting seed is Team A (aoe2cm's host: it bans first and takes
 * the first civ; Team B picks the first map). `order`: team indexes from the best rated down (lib/scout.ts
 * crowdTeamOrder). Sets with a draft started or a game played keep their sides.
 */
export function sidesFromSeeds(series: Series[], order: number[], started: Set<string>): SeedFlip[] {
  const seed = (t: number | null) => (t === null ? -1 : order.indexOf(t));
  return series
    .filter((s) => s.stage === "group" && s.status === "upcoming" && !started.has(s.id) && s.team_a !== null && s.team_b !== null)
    .filter((s) => seed(s.team_a) < seed(s.team_b)) // Team A is the better seed: swap
    .map((s) => ({ id: s.id, code: s.code, nowA: s.team_a!, nowB: s.team_b! }));
}
/** Swaps the sides of those sets; returns the undo. */
export async function applySeedSides(flips: SeedFlip[]) {
  for (const f of flips) await updateSeries(f.id, { team_a: f.nowB, team_b: f.nowA });
  return async () => { for (const f of flips) await updateSeries(f.id, { team_a: f.nowA, team_b: f.nowB }); };
}

/**
 * The playoffs and the Grand Final the same way: a set's teams come from its seeds ("1st" ... "5th" once the group
 * stage is over, "Winner TB" once that set is done); the lower crowd seed of the two is set as Team A. Null when
 * nothing needs to change: no seeded set is known yet, it has a draft or a game, or its sides are already right. The
 * seeds stay, so a corrected result before the set starts is followed (the sides are worked out again).
 */
export function finalSides(series: Series[], order: number[], teamCount: number, started: Set<string>) {
  if (!order.length) return null;
  for (const gf of series.filter((s) => (s.stage === "final" || s.stage === "playoff") && (s.seed_a || s.seed_b))) {
    if (gf.status !== "upcoming" || started.has(gf.id)) continue;
    const bare = { ...gf, team_a: null, team_b: null };
    const x = sideTeam(bare, "a", series, teamCount), y = sideTeam(bare, "b", series, teamCount);
    if (x === null || y === null) continue;
    const [a, b] = order.indexOf(x) > order.indexOf(y) ? [x, y] : [y, x]; // the lower seed (further down the order) is Team A
    if (gf.team_a === a && gf.team_b === b) continue;
    return { id: gf.id, code: gf.code, a, b, was: { team_a: gf.team_a, team_b: gf.team_b } };
  }
  return null;
}

/** Dashboard: keeps the playoff and Grand Final sides seeded by itself (finalSides), so nobody has to remember. */
export function useSeededFinal(series: Series[] | null, order: number[], teamCount: number, started: Set<string>, onDone?: (text: string) => void) {
  const busy = useRef(false);
  const fix = series ? finalSides(series, order, teamCount, started) : null;
  useEffect(() => {
    if (!fix || busy.current) return;
    busy.current = true;
    updateSeries(fix.id, { team_a: fix.a, team_b: fix.b })
      .then(() => onDone?.(`${fix.code} sides set from the crowd scouting seeds (the lower seed is Team A).`), () => {})
      .finally(() => { busy.current = false; });
  }, [fix?.id, fix?.a, fix?.b]);
}
