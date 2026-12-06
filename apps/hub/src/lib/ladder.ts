// What every LOS6 player has been playing outside the event (table ladder_intel, migration 0094): their recent games
// on aoe2companion (every linked account), ranked and lobbies, summed up per player and per team. Team random-map
// games count most; 1v1 and deathmatch games are counted on their own (some players hardly play team games). Built on the server
// (server/intel.ts, buildLadder below) and read by the cabin screens (pages/Cabin.tsx) and the AI briefs.
// No browser or React imports: the server uses this file too.

import { CIVS } from "./cmPresets";
import { findMap } from "./maps";

/** n games, w won, of k with a known result (lobby games often have none) */
export type Tally = { name: string; n: number; w: number; k: number };
export type LadderPlayer = {
  name: string; accounts: number[];
  /** current ratings: team random map and 1v1 (best of their accounts) */
  tg: number | null; solo: number | null;
  /** team random-map games looked at, ranked ones among them */
  games: number; ranked: number;
  /** 1v1 random-map games, and anything else (deathmatch, king of the hill, empire wars…) */
  solo1v1?: number; other?: number;
  /** civs in team games */
  civs: Tally[];
  /** civs in 1v1 games */
  civs1v1?: Tally[];
  maps: Tally[];
  /** games on the LOS6 maps (ranked or practice lobbies) */
  pool: Tally[];
  last: string | null;
};
export type LadderTeam = { team: number; name: string; together: number; togetherWon: number; togetherKnown: number; maps: Tally[] };
/** playerBuilt: when each player's games were last fetched (a build that runs out of time carries on next time) */
export type LadderData = { built: string; days: number; complete: boolean; players: Record<string, LadderPlayer>; teams: LadderTeam[]; playerBuilt?: Record<string, string> };

/** aoe2companion's civ name -> ours (CIVS) */
export function civName(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const k = raw.toLowerCase().replace(/[^a-z]/g, "");
  return CIVS.find((c) => c.toLowerCase() === k || c.toLowerCase().replace(/s$/, "") === k.replace(/s$/, "")) ?? null;
}
/** "LOS6 Menindee (Custom)" -> "Menindee"; maps not in the LOS6 pools keep their name */
export function mapName(raw: string | null | undefined): string {
  const clean = (raw ?? "").replace(/\.rms$/i, "").replace(/\s*\(custom\)\s*$/i, "").replace(/^los6[\s_-]*/i, "").trim();
  return findMap(clean)?.name ?? clean;
}

export const pct = (t: Pick<Tally, "w" | "k">) => (t.k ? Math.round((100 * t.w) / t.k) : null);
/** "Franks 14 (64%)" */
export const tallyText = (t: Tally) => `${t.name} ${t.n}${t.k >= 3 ? ` (${pct(t)}% won)` : ""}`;

// ---------------------------------------------------------------- building it (server)

type MPlayer = { profileId: number; civName?: string | null; won?: boolean | null; team?: number | null };
export type LadderMatch = {
  matchId: number; started: string; finished: string | null; abandoned?: boolean | null; mapName: string;
  leaderboardId?: string | null; gameMode?: string | null; teams: { teamId?: number | null; players: MPlayer[] }[];
};
export type RosterTeam = { team: number; name: string; players: { user_id: string; name: string; accounts: number[]; tg: number | null; solo: number | null }[] };

const add = (m: Map<string, Tally>, name: string, won: boolean | null) => {
  const t = m.get(name) ?? { name, n: 0, w: 0, k: 0 };
  t.n++; if (won !== null) { t.k++; if (won) t.w++; }
  m.set(name, t);
};
const sorted = (m: Map<string, Tally>, max: number) => [...m.values()].sort((a, b) => b.n - a.n || b.w - a.w).slice(0, max);
const kindOf = (m: LadderMatch) =>
  m.gameMode && m.gameMode !== "random_map" ? "other" : m.teams.length === 2 && m.teams.every((x) => x.players.length === 1) ? "1v1" : m.teams.length >= 2 && m.teams.every((x) => x.players.length >= 2) ? "team" : "other";

/** One player's games (all their accounts, any order) summed up. */
export function playerLadder(p: RosterTeam["players"][number], matches: LadderMatch[], days: number): LadderPlayer {
  const since = Date.now() - days * 86_400_000, mine = new Set(p.accounts), seen = new Set<number>();
  const civs = new Map<string, Tally>(), civs1 = new Map<string, Tally>(), maps = new Map<string, Tally>(), pool = new Map<string, Tally>();
  let games = 0, ranked = 0, solo1v1 = 0, other = 0, last: string | null = null;
  for (const m of matches) {
    if (seen.has(m.matchId) || m.abandoned || Date.parse(m.started) < since) continue;
    seen.add(m.matchId);
    const me = m.teams.flatMap((x) => x.players).find((x) => mine.has(x.profileId));
    if (!me) continue;
    if (!last || m.started > last) last = m.started;
    const won = typeof me.won === "boolean" ? me.won : null, civ = civName(me.civName), kind = kindOf(m);
    if (kind === "other") { other++; continue; }
    const map = mapName(m.mapName);
    if (findMap(map)) add(pool, map, won);
    if (kind === "1v1") { solo1v1++; if (civ) add(civs1, civ, won); continue; }
    games++; if ((m.leaderboardId ?? "").startsWith("rm_")) ranked++;
    if (civ) add(civs, civ, won);
    add(maps, map, won);
  }
  return { name: p.name, accounts: p.accounts, tg: p.tg, solo: p.solo, games, ranked, solo1v1, other, civs: sorted(civs, 12), civs1v1: sorted(civs1, 8), maps: sorted(maps, 8), pool: sorted(pool, 13), last };
}

/** A team's games together lately: two or more of its players on the same side of a team game. */
export function teamLadder(t: RosterTeam, matches: LadderMatch[], days: number): LadderTeam {
  const since = Date.now() - days * 86_400_000, owner = new Map<number, string>(), seen = new Set<number>();
  for (const p of t.players) for (const a of p.accounts) owner.set(a, p.user_id);
  const tMaps = new Map<string, Tally>();
  let together = 0, togetherWon = 0, togetherKnown = 0;
  for (const m of matches) {
    if (seen.has(m.matchId) || m.abandoned || Date.parse(m.started) < since || kindOf(m) !== "team") continue;
    seen.add(m.matchId);
    const side = m.teams.find((x) => new Set(x.players.map((pl) => owner.get(pl.profileId)).filter(Boolean)).size >= 2);
    if (!side) continue;
    const w = side.players.find((x) => typeof x.won === "boolean")?.won;
    together++; if (typeof w === "boolean") { togetherKnown++; if (w) togetherWon++; }
    add(tMaps, mapName(m.mapName), typeof w === "boolean" ? w : null);
  }
  return { team: t.team, name: t.name, together, togetherWon, togetherKnown, maps: sorted(tMaps, 10) };
}
