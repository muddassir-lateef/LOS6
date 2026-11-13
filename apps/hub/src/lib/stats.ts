// Civ, map and player stats for the whole event, from the game log (series_games) and
// the finished drafts (series_drafts.result). Shown on the Standings scene ("Civ & map
// stats"), a venue TV panel and the spectator app.

import { useMemo } from "react";
import type { LiveDraft } from "./draft";
import { useSeriesDrafts } from "./seriesDrafts";
import { useSeriesGames, type SeriesGame } from "./seriesGames";

export type CivStat = { civ: string; played: number; wins: number; picks: number; bans: number };
export type MapStat = { map: string; played: number };
export type PlayerStat = { player: string; games: number; wins: number; civs: { civ: string; games: number; wins: number }[]; pocket: number; flank: number };
export type Stats = { games: number; civs: CivStat[]; maps: MapStat[]; players: PlayerStat[] };

export function computeStats(games: SeriesGame[], drafts: LiveDraft[]): Stats {
  const done = games.filter((g) => g.winner);
  const civ = new Map<string, CivStat>();
  const getCiv = (name: string) => civ.get(name) ?? civ.set(name, { civ: name, played: 0, wins: 0, picks: 0, bans: 0 }).get(name)!;
  const map = new Map<string, MapStat>();
  const player = new Map<string, PlayerStat>();
  for (const g of done) {
    if (g.map) map.set(g.map, { map: g.map, played: (map.get(g.map)?.played ?? 0) + 1 });
    for (const c of g.civs) {
      const won = g.winner === c.side;
      const s = getCiv(c.civ);
      s.played++; if (won) s.wins++;
      if (c.player) {
        const p = player.get(c.player) ?? player.set(c.player, { player: c.player, games: 0, wins: 0, civs: [], pocket: 0, flank: 0 }).get(c.player)!;
        p.games++; if (won) p.wins++;
        if (c.position === "pocket") p.pocket++; else if (c.position === "flank") p.flank++;
        const pc = p.civs.find((x) => x.civ === c.civ) ?? (p.civs.push({ civ: c.civ, games: 0, wins: 0 }), p.civs[p.civs.length - 1]);
        pc.games++; if (won) pc.wins++;
      }
    }
  }
  for (const d of drafts.filter((x) => !x.isMaps)) {
    for (const e of d.entries) {
      if (e.name === "Hidden") continue;
      if (e.action === "pick" || e.action === "steal") getCiv(e.name).picks++;
      else if (e.action === "ban" || e.action === "snipe") getCiv(e.name).bans++;
    }
  }
  return {
    games: done.length,
    civs: [...civ.values()].sort((a, b) => b.played - a.played || b.wins - a.wins || b.picks - a.picks),
    maps: [...map.values()].sort((a, b) => b.played - a.played),
    players: [...player.values()].sort((a, b) => b.wins - a.wins || b.games - a.games),
  };
}

/** Live stats for the event (official, finished drafts only). */
export function useStats(): Stats | null {
  const games = useSeriesGames();
  const rows = useSeriesDrafts();
  return useMemo(() => {
    if (!games || !rows) return null;
    const drafts = rows.filter((r) => !r.practice && !r.voided_at && r.result).map((r) => r.result as LiveDraft);
    return computeStats(games, drafts);
  }, [games, rows]);
}

export const winRate = (wins: number, played: number) => (played ? Math.round((wins / played) * 100) : 0);
