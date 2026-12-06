// What every LOS6 player has been playing outside the event (table ladder_intel, migration 0094): their recent team
// games on aoe2companion, ranked and lobbies, summed up per player and per team. Built on the server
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
  /** team games looked at, ranked ones among them */
  games: number; ranked: number;
  civs: Tally[];
  maps: Tally[];
  /** games on the LOS6 maps (ranked or practice lobbies) */
  pool: Tally[];
  last: string | null;
};
export type LadderTeam = { team: number; name: string; together: number; togetherWon: number; togetherKnown: number; maps: Tally[] };
/** teamBuilt: when each team's games were last fetched (a build that runs out of time carries on next time) */
export type LadderData = { built: string; days: number; complete: boolean; players: Record<string, LadderPlayer>; teams: LadderTeam[]; teamBuilt?: Record<number, string> };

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

/** Sums up each team's matches (all its players' accounts, newest first) into LadderData. */
export function buildLadder(roster: RosterTeam[], matchesByTeam: Map<number, LadderMatch[]>, days: number, complete: boolean): LadderData {
  const players: Record<string, LadderPlayer> = {};
  const teams: LadderTeam[] = [];
  const since = Date.now() - days * 86_400_000;
  for (const t of roster) {
    const owner = new Map<number, string>();
    for (const p of t.players) for (const a of p.accounts) owner.set(a, p.user_id);
    const per = new Map(t.players.map((p) => [p.user_id, { civs: new Map<string, Tally>(), maps: new Map<string, Tally>(), pool: new Map<string, Tally>(), games: 0, ranked: 0, last: null as string | null }]));
    const tMaps = new Map<string, Tally>();
    let together = 0, togetherWon = 0, togetherKnown = 0;
    const seen = new Set<number>();
    for (const m of matchesByTeam.get(t.team) ?? []) {
      if (seen.has(m.matchId) || m.abandoned || Date.parse(m.started) < since) continue;
      seen.add(m.matchId);
      if (m.gameMode && m.gameMode !== "random_map") continue;
      // team games only (2+ a side)
      if (m.teams.length < 2 || m.teams.some((x) => x.players.length < 2)) continue;
      const map = mapName(m.mapName), inPool = !!findMap(map);
      const ranked = (m.leaderboardId ?? "").startsWith("rm_");
      const mates = new Map<number | string, string[]>();
      for (const side of m.teams) for (const pl of side.players) {
        const uid = owner.get(pl.profileId);
        if (!uid || !per.has(uid)) continue;
        const me = per.get(uid)!;
        const won = typeof pl.won === "boolean" ? pl.won : null;
        me.games++; if (ranked) me.ranked++;
        if (!me.last || m.started > me.last) me.last = m.started;
        const civ = civName(pl.civName);
        if (civ) add(me.civs, civ, won);
        add(me.maps, map, won);
        if (inPool) add(me.pool, map, won);
        const key = side.teamId ?? pl.team ?? "?";
        mates.set(key, [...(mates.get(key) ?? []), uid]);
      }
      // two or more of the team on the same side: they played together
      const grp = [...mates.entries()].find(([, ids]) => new Set(ids).size >= 2);
      if (grp) {
        const side = m.teams.find((x) => (x.teamId ?? x.players[0]?.team ?? "?") === grp[0]);
        const w = side?.players.find((x) => typeof x.won === "boolean")?.won;
        together++; if (typeof w === "boolean") { togetherKnown++; if (w) togetherWon++; }
        add(tMaps, map, typeof w === "boolean" ? w : null);
      }
    }
    for (const p of t.players) {
      const x = per.get(p.user_id)!;
      players[p.user_id] = { name: p.name, accounts: p.accounts, tg: p.tg, solo: p.solo, games: x.games, ranked: x.ranked, civs: sorted(x.civs, 12), maps: sorted(x.maps, 8), pool: sorted(x.pool, 13), last: x.last };
    }
    teams.push({ team: t.team, name: t.name, together, togetherWon, togetherKnown, maps: sorted(tMaps, 10) });
  }
  return { built: new Date().toISOString(), days, complete, players, teams };
}
