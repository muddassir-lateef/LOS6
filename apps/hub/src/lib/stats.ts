// Civ, map and player stats for the whole event, from the game log (series_games) and
// the finished drafts (series_drafts.result). Shown on the Standings scene ("Civ & map
// stats"), a venue TV panel and the spectator app.

import { useSeriesClock, type ClockRow } from "./seriesClock";
import { useMemo } from "react";
import type { LiveDraft } from "./draft";
import { useSeriesDrafts } from "./seriesDrafts";
import { useSeriesGames, type SeriesGame } from "./seriesGames";

export type CivStat = { civ: string; played: number; wins: number; picks: number; bans: number };
export type MapStat = { map: string; played: number };
export type PlayerStat = { player: string; games: number; wins: number; civs: { civ: string; games: number; wins: number }[]; pocket: number; flank: number; pocketWins: number; flankWins: number };
export type Stats = { games: number; civs: CivStat[]; maps: MapStat[]; players: PlayerStat[]; length: LengthStats | null };
/** Game lengths from the series timer (Start game → End game), finished games only. Seconds. */
export type GameLen = { secs: number; map: string | null; series_id: string; game: number };
export type LengthStats = { timed: number; avg: number; longest: GameLen; shortest: GameLen; perMap: { map: string; avg: number; longest: number; games: number }[] };

export function lengthStats(games: SeriesGame[], clock: ClockRow[]): LengthStats | null {
  const lens: GameLen[] = [];
  for (const r of clock) {
    if (r.game < 1 || !r.ended_at) continue;
    const g = games.find((x) => x.series_id === r.series_id && x.game === r.game);
    if (!g?.winner) continue; // only games that were played out
    const secs = Math.round((Date.parse(r.ended_at) - Date.parse(r.started_at)) / 1000);
    if (secs < 60) continue; // a mis-click, not a game
    lens.push({ secs, map: g.map, series_id: r.series_id, game: r.game });
  }
  if (!lens.length) return null;
  const sorted = [...lens].sort((a, b) => b.secs - a.secs);
  const per = new Map<string, number[]>();
  for (const l of lens) if (l.map) (per.get(l.map) ?? per.set(l.map, []).get(l.map)!).push(l.secs);
  return {
    timed: lens.length,
    avg: Math.round(lens.reduce((a, l) => a + l.secs, 0) / lens.length),
    longest: sorted[0], shortest: sorted[sorted.length - 1],
    perMap: [...per.entries()].map(([map, xs]) => ({ map, avg: Math.round(xs.reduce((a, b) => a + b, 0) / xs.length), longest: Math.max(...xs), games: xs.length })).sort((a, b) => b.longest - a.longest),
  };
}

/** 34 min, 1 h 05 */
export const minutes = (secs: number) => { const m = Math.round(secs / 60); return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}` : `${m} min`; };

export function computeStats(games: SeriesGame[], drafts: LiveDraft[], clock: ClockRow[] = []): Stats {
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
        const p = player.get(c.player) ?? player.set(c.player, { player: c.player, games: 0, wins: 0, civs: [], pocket: 0, flank: 0, pocketWins: 0, flankWins: 0 }).get(c.player)!;
        p.games++; if (won) p.wins++;
        if (c.position === "pocket") { p.pocket++; if (won) p.pocketWins++; } else if (c.position === "flank") { p.flank++; if (won) p.flankWins++; }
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
    length: lengthStats(games, clock),
  };
}

/** Live stats for the event (official, finished drafts only). */
export function useStats(): Stats | null {
  const games = useSeriesGames();
  const rows = useSeriesDrafts();
  const clock = useSeriesClock();
  return useMemo(() => {
    if (!games || !rows) return null;
    const drafts = rows.filter((r) => !r.practice && !r.voided_at && r.result).map((r) => r.result as LiveDraft);
    return computeStats(games, drafts, clock ?? []);
  }, [games, rows, clock]);
}

export const winRate = (wins: number, played: number) => (played ? Math.round((wins / played) * 100) : 0);

// ---------------------------------------------------------------- the map pool, over the event
// Per map: how often it was picked and banned in the finished official map drafts, and by which
// teams (the draft's host/guest are the team names), and how often it was played (game log).
// Shown on the Map Pool scene.

export type TeamCount = { team: string; n: number };
export type MapPoolStat = { picks: TeamCount[]; bans: TeamCount[]; picked: number; banned: number; played: number };
export type MapPoolStats = { drafts: number; byMap: Map<string, MapPoolStat> };

const mapKey = (name: string) => name.trim().toLowerCase().replace(/[^a-z]/g, "");

export function mapPoolStats(drafts: LiveDraft[], games: SeriesGame[]): MapPoolStats {
  const byMap = new Map<string, MapPoolStat>();
  const get = (name: string) => byMap.get(mapKey(name)) ?? byMap.set(mapKey(name), { picks: [], bans: [], picked: 0, banned: 0, played: 0 }).get(mapKey(name))!;
  const add = (list: TeamCount[], team: string) => { const t = list.find((x) => x.team === team); if (t) t.n++; else list.push({ team, n: 1 }); };
  const maps = drafts.filter((d) => d.isMaps && d.done);
  for (const d of maps) {
    for (const e of d.entries) {
      if (e.name === "Hidden") continue;
      const team = e.side === "host" ? d.host : d.guest, s = get(e.name);
      if (e.action === "pick" || e.action === "steal") { s.picked++; add(s.picks, team); }
      else if (e.action === "ban" || e.action === "snipe") { s.banned++; add(s.bans, team); }
    }
  }
  for (const g of games) if (g.winner && g.map) get(g.map).played++;
  for (const s of byMap.values()) { s.picks.sort((a, b) => b.n - a.n); s.bans.sort((a, b) => b.n - a.n); }
  return { drafts: maps.length, byMap };
}

/** The map pool's numbers so far: finished official map drafts and the game log, live. */
export function useMapPoolStats(): MapPoolStats | null {
  const games = useSeriesGames();
  const rows = useSeriesDrafts();
  return useMemo(() => {
    if (!games || !rows) return null;
    return mapPoolStats(rows.filter((r) => !r.practice && !r.voided_at && r.result).map((r) => r.result as LiveDraft), games);
  }, [games, rows]);
}
export const mapPoolStat = (st: MapPoolStats | null, name: string) => st?.byMap.get(mapKey(name)) ?? null;
