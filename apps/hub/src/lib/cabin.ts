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
export type ActionMode = "auto" | "welcome" | "off";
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
 * The Grand Final the same way: once the group stage is over its finalists are known ("1st" and "2nd" in the
 * standings); the lower crowd seed of the two is set as Team A. Null when nothing needs to change: the group stage
 * isn't over, the final has a draft or a game, or its sides are already right. Its seeds ("1st" / "2nd") stay, so a
 * corrected group result before the final starts is followed (the sides are worked out again).
 */
export function finalSides(series: Series[], order: number[], teamCount: number, started: Set<string>) {
  const gf = series.find((s) => s.stage === "final");
  if (!gf || gf.status !== "upcoming" || started.has(gf.id) || !order.length) return null;
  const bare = { ...gf, team_a: null, team_b: null };
  const x = sideTeam(bare, "a", series, teamCount), y = sideTeam(bare, "b", series, teamCount);
  if (x === null || y === null) return null;
  const [a, b] = order.indexOf(x) > order.indexOf(y) ? [x, y] : [y, x]; // the lower seed (further down the order) is Team A
  return gf.team_a === a && gf.team_b === b ? null : { id: gf.id, code: gf.code, a, b, was: { team_a: gf.team_a, team_b: gf.team_b } };
}

/** Dashboard: keeps the Grand Final's sides seeded by itself (finalSides), so nobody has to remember. */
export function useSeededFinal(series: Series[] | null, order: number[], teamCount: number, started: Set<string>, onDone?: (text: string) => void) {
  const busy = useRef(false);
  const fix = series ? finalSides(series, order, teamCount, started) : null;
  useEffect(() => {
    if (!fix || busy.current) return;
    busy.current = true;
    updateSeries(fix.id, { team_a: fix.a, team_b: fix.b })
      .then(() => onDone?.(`Grand Final sides set from the crowd scouting seeds (the lower seed is Team A).`), () => {})
      .finally(() => { busy.current = false; });
  }, [fix?.id, fix?.a, fix?.b]);
}
