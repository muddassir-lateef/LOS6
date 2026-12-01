// The Pakistani community list (aoepak.com front page, admin card on Users). Everything here talks to
// aoe2companion's public API straight from the browser (it allows that, and rate-limits per visitor), so no
// server of ours is involved. No React or Supabase imports: the static front page loads this too.
//
//   fetchPkPlayers()   every player with the Pakistani flag on any active aoe2companion leaderboard
//   fetchLinks(ids)    which accounts belong to one person (aoe2companion's linked profiles) + avatars
//   fetchAccount(id)   one account, for adding by link
//   liveMatches(ids)   the games those accounts are in right now
//   recentMatches(ids) their newest games (finished ones too), one request per 60 accounts
//   fetchWeek(ids)     every game they played in the last 7 days (the admin's sync; a few dozen requests)
//   profileIdFrom()    a pasted aoe2companion link or bare ID -> the profile ID

export const AOE2C = "https://data.aoe2companion.com/api";
export const profileUrl = (id: number) => `https://www.aoe2companion.com/players/${id}`;
export const avatarUrl = (hash: string | null | undefined) => (hash ? `https://avatars.steamstatic.com/${hash}_medium.jpg` : null);

export type Rating = { r: number; max?: number | null; games?: number | null };
/** a row of the list (also what community_sync / community_add take) */
export type CommunityPlayer = {
  profile_id: number; name: string; country: string | null; avatar?: string | null; person_id?: number | null;
  ratings: Record<string, Rating>; games: number | null; last_match: string | null;
  source?: "sync" | "manual" | "los6"; los6?: boolean; hidden?: boolean;
  /** games in the 7 days before the last sync: [matchId, started (epoch seconds)] */
  week?: [number, number][] | null; week_at?: string | null;
};

/** the leaderboards shown as ratings, in this order, with short names */
export const BOARDS: { id: string; short: string }[] = [
  { id: "rm_1v1", short: "1v1" }, { id: "rm_team", short: "Team" }, { id: "ew_1v1", short: "EW" }, { id: "ew_team", short: "EW Team" },
  { id: "dm_1v1", short: "DM" }, { id: "dm_team", short: "DM Team" }, { id: "unranked", short: "Unranked" },
];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** How long, in words, until aoe2companion takes requests again. */
export const waitText = (s: number) => (s < 90 ? `${Math.max(10, Math.round(s / 10) * 10)} seconds` : `about ${Math.ceil(s / 60)} minutes`);

/**
 * aoe2companion said this connection is making too many requests (it limits per internet connection, so
 * everyone on the same Wi-Fi shares it). `waitS`: about how long until it takes requests again.
 */
export class RateLimited extends Error {
  waitS: number;
  constructor(waitS: number) {
    super(`aoe2companion is limiting requests from your internet connection right now (too many in a short time). Try again in ${waitText(waitS)}.`);
    this.name = "RateLimited";
    this.waitS = waitS;
  }
}
let limitedUntil = 0;
/** seconds until aoe2companion should take requests from here again (0 = fine) */
export const limitedFor = () => Math.max(0, Math.round((limitedUntil - Date.now()) / 1000));

/**
 * GET with aoe2companion's rate limit in mind: paces itself by its headers, and when it says slow down, waits
 * and tries again (`retries` times). Still limited after that: throws RateLimited, and later calls throw it
 * straight away (no request) until the wait is over, so a blocked connection isn't kept blocked.
 */
export async function getJson<T>(path: string, signal?: AbortSignal, retries = 6): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    if (limitedFor() > 0) throw new RateLimited(limitedFor());
    const r = await fetch(AOE2C + path, { signal });
    if (r.ok) {
      limitedUntil = 0;
      // nearly out of requests for this window: pause before the next one
      if (Number(r.headers.get("X-RateLimit-Remaining") ?? 9) <= 1) await sleep(1000 * Number(r.headers.get("X-RateLimit-Reset") ?? 2));
      return (await r.json()) as T;
    }
    if (r.status === 429 || r.status === 403) {
      // 429: slow down for a few seconds. 403: "too many requests", a block that lasts minutes
      const wait = Number(r.headers.get("Retry-After")) || Number(r.headers.get("X-RateLimit-Reset")) || (r.status === 403 ? 300 : 30);
      if (attempt < (r.status === 403 ? Math.min(retries, 1) : retries) && wait <= 60) { await sleep(1000 * Math.max(2 + attempt * 2, wait)); continue; }
      if (attempt < (r.status === 403 ? Math.min(retries, 1) : retries)) { await sleep(1000 * (4 + attempt * 4)); continue; }
      limitedUntil = Date.now() + 1000 * wait;
      throw new RateLimited(wait);
    }
    if (r.status >= 500 && attempt < retries) { await sleep(1000 * (2 + attempt * 2)); continue; }
    throw new Error(r.status === 404 ? "aoe2companion doesn't know that account." : r.status >= 500 ? "aoe2companion isn't answering right now. Try again in a few minutes." : `aoe2companion answered ${r.status}.`);
  }
}

type LbPlayer = { profileId: number; name: string; country?: string | null; rating: number; maxRating?: number | null; games?: number | null; lastMatchTime?: string | null };
type LbPage = { total: number | null; perPage: number; players: LbPlayer[] };

const later = (a: string | null, b: string | null | undefined) => (!b ? a : !a || b > a ? b : a);

/** Every account with the Pakistani flag on any active leaderboard (about a dozen requests). */
export async function fetchPkPlayers(onProgress?: (text: string) => void, signal?: AbortSignal): Promise<CommunityPlayer[]> {
  const boards = (await getJson<{ leaderboardId: string; active?: boolean }[]>("/leaderboards", signal)).filter((b) => b.active !== false && !/console/.test(b.leaderboardId));
  const found = new Map<number, CommunityPlayer>();
  for (const b of boards) {
    for (let page = 1; page < 30; page++) {
      onProgress?.(`Reading ${b.leaderboardId.replace(/_/g, " ")}${page > 1 ? ` (page ${page})` : ""}… ${found.size} players so far`);
      const d = await getJson<LbPage>(`/leaderboards/${b.leaderboardId}?country=pk&page=${page}`, signal);
      for (const p of d.players) {
        const row = found.get(p.profileId) ?? { profile_id: p.profileId, name: p.name, country: p.country ?? "pk", ratings: {}, games: 0, last_match: null };
        row.ratings[b.leaderboardId] = { r: p.rating, max: p.maxRating ?? null, games: p.games ?? null };
        row.games = (row.games ?? 0) + (p.games ?? 0);
        row.last_match = later(row.last_match, p.lastMatchTime);
        found.set(p.profileId, row);
      }
      if (!d.players.length || page * d.perPage >= (d.total ?? 0)) break;
    }
  }
  return [...found.values()];
}

type ApiProfile = {
  profileId: number; name: string; country: string | null; avatarhash: string | null; games: string | number | null;
  linkedProfiles?: { profileId: number; games: string | number | null; avatarhash?: string | null }[];
  leaderboards?: { leaderboardId: string; rating: number; maxRating?: number | null; games?: number | null; lastMatchTime?: string | null }[];
};

/** One account, with its ratings (for adding someone by link). */
export async function fetchAccount(id: number, signal?: AbortSignal): Promise<CommunityPlayer & { linked: number[] }> {
  const p = await getJson<ApiProfile>(`/profiles/${id}`, signal);
  const ratings: Record<string, Rating> = {};
  let last: string | null = null;
  for (const l of p.leaderboards ?? []) { ratings[l.leaderboardId] = { r: l.rating, max: l.maxRating ?? null, games: l.games ?? null }; last = later(last, l.lastMatchTime); }
  return { profile_id: p.profileId, name: p.name, country: p.country, avatar: p.avatarhash, ratings, games: Number(p.games ?? 0) || null, last_match: last, linked: (p.linkedProfiles ?? []).map((x) => x.profileId) };
}

/**
 * Which accounts are one person: asks aoe2companion for each account's linked profiles and groups them;
 * the account with the most games is the person's main one. Returns [{profile_id, person_id, avatar}] for
 * every account asked about (person_id = itself for a main account).
 */
export async function fetchLinks(ids: number[], onProgress?: (text: string) => void, signal?: AbortSignal) {
  const games = new Map<number, number>(), avatar = new Map<number, string | null>(), edges: [number, number][] = [];
  let i = 0;
  for (const id of ids) {
    onProgress?.(`Checking linked accounts ${++i} of ${ids.length}…`);
    try {
      const p = await getJson<ApiProfile>(`/profiles/${id}`, signal);
      games.set(id, Number(p.games ?? 0)); avatar.set(id, p.avatarhash);
      for (const l of p.linkedProfiles ?? []) { edges.push([id, l.profileId]); if (!games.has(l.profileId)) games.set(l.profileId, Number(l.games ?? 0)); }
    } catch (e) { if ((e as Error).name === "AbortError") throw e; }
  }
  // union-find over the links
  const up = new Map<number, number>();
  const root = (x: number): number => { let r = x; while (up.has(r) && up.get(r) !== r) r = up.get(r)!; up.set(x, r); return r; };
  for (const [a, b] of edges) { const ra = root(a), rb = root(b); if (ra !== rb) up.set(ra, rb); }
  const groups = new Map<number, number[]>();
  for (const id of new Set([...ids, ...edges.flat()])) { const r = root(id); groups.set(r, [...(groups.get(r) ?? []), id]); }
  const mainOf = new Map<number, number>();
  for (const g of groups.values()) { const main = g.reduce((m, x) => ((games.get(x) ?? 0) > (games.get(m) ?? 0) ? x : m), g[0]); g.forEach((x) => mainOf.set(x, main)); }
  return ids.map((id) => ({ profile_id: id, person_id: mainOf.get(id) ?? id, avatar: avatar.get(id) ?? null }));
}

export type LivePlayer = { profileId: number; name: string; civName: string | null; civImageUrl: string | null; team: number | null; rating: number | null; ratingDiff?: number | null; won?: boolean | null; colorHex: string | null; country: string | null };
export type LiveMatch = {
  matchId: number; started: string; finished: string | null; mapName: string; mapImageUrl: string | null; leaderboardName: string | null; name: string | null;
  server: string | null; teams: { teamId?: number | null; players: LivePlayer[] }[];
};

export type Match = LiveMatch & { abandoned?: boolean | null };

/** The newest games of these accounts, finished or not (one request per 60 accounts, newest 20 each). */
export async function recentMatches(ids: number[], signal?: AbortSignal, retries?: number): Promise<Match[]> {
  const out = new Map<number, Match>();
  for (let i = 0; i < ids.length; i += 60) {
    const d = await getJson<{ matches: Match[] }>(`/matches?profile_ids=${ids.slice(i, i + 60).join(",")}&page=1`, signal, retries);
    for (const m of d.matches) out.set(m.matchId, m);
  }
  return [...out.values()].sort((a, b) => b.started.localeCompare(a.started));
}

/** in progress: not finished, not abandoned, started in the last 4 hours (older ones are stale) */
export const isLive = (m: Match) => !m.finished && !m.abandoned && Date.now() - Date.parse(m.started) < 4 * 3600_000;

/** Games in progress for these accounts. */
export async function liveMatches(ids: number[], signal?: AbortSignal): Promise<LiveMatch[]> {
  return (await recentMatches(ids, signal)).filter(isLive);
}

/**
 * Every game these accounts played in the last 7 days: { profileId: [[matchId, started epoch s], ...] }.
 * Pages back through their games 60 accounts at a time (20 games a page), slowly enough for aoe2companion.
 */
export async function fetchWeek(ids: number[], onProgress?: (text: string) => void, signal?: AbortSignal) {
  const since = Date.now() - 7 * 86400_000;
  const out = new Map<number, Map<number, number>>(ids.map((id) => [id, new Map()]));
  let req = 0;
  for (let i = 0; i < ids.length; i += 60) {
    const batch = ids.slice(i, i + 60);
    for (let page = 1; page <= 60; page++) {
      onProgress?.(`Counting games in the last 7 days: players ${i + 1}–${i + batch.length} of ${ids.length}, page ${page} (${++req} requests)…`);
      const d = await getJson<{ matches: Match[] }>(`/matches?profile_ids=${batch.join(",")}&page=${page}`, signal);
      await sleep(400);   // well under aoe2companion's limit: a long run shouldn't get this connection blocked
      let older = false;
      for (const m of d.matches) {
        const t = Date.parse(m.started);
        if (t < since) { older = true; continue; }
        for (const tm of m.teams ?? []) for (const p of tm.players ?? []) out.get(p.profileId)?.set(m.matchId, Math.round(t / 1000));
      }
      if (older || d.matches.length < 20) break;
    }
  }
  return new Map([...out].map(([id, g]) => [id, [...g.entries()] as [number, number][]]));
}

/** A pasted aoe2companion link (players/ or profile/) or a bare profile ID. */
export function profileIdFrom(text: string): number | null {
  const t = text.trim();
  const m = t.match(/aoe2companion\.com\/(?:profile|players?)\/(\d+)/i) ?? t.match(/aoe2insights\.com\/user\/(\d+)/i) ?? t.match(/^(\d{3,12})$/);
  return m ? Number(m[1]) : null;
}

/** "[isb_tarkans] Decade" -> { clan: "isb_tarkans", name: "Decade" } */
export function splitClan(name: string) {
  const m = name.match(/^\s*\[([^\]]{1,24})\]\s*(.+)$/);
  return m ? { clan: m[1], name: m[2] } : { clan: null, name };
}

/** the best current rating to sort by: 1v1, else team, else any */
export function mainRating(p: Pick<CommunityPlayer, "ratings">) {
  for (const b of BOARDS) if (p.ratings?.[b.id]?.r) return { board: b.short, r: p.ratings[b.id].r };
  const any = Object.values(p.ratings ?? {})[0];
  return any ? { board: "", r: any.r } : null;
}

/** One entry per person: their main account first, linked ones as alts; ratings take the best of each board. */
export function groupPeople(rows: CommunityPlayer[]) {
  const byMain = new Map<number, CommunityPlayer[]>();
  for (const r of rows) { const k = r.person_id ?? r.profile_id; byMain.set(k, [...(byMain.get(k) ?? []), r]); }
  return [...byMain.entries()].map(([main, accs]) => {
    accs.sort((a, b) => (a.profile_id === main ? -1 : b.profile_id === main ? 1 : (b.games ?? 0) - (a.games ?? 0)));
    const ratings: Record<string, Rating> = {};
    for (const a of accs) for (const [k, v] of Object.entries(a.ratings ?? {})) if (!ratings[k] || v.r > ratings[k].r) ratings[k] = v;
    const last = accs.reduce<string | null>((m, a) => later(m, a.last_match), null);
    // recent games of all their accounts (a game two of them were in counts once); null: never counted
    const week = accs.some((a) => a.week) ? new Map(accs.flatMap((a) => a.week ?? [])) : null;
    return { main: accs[0], accounts: accs, ids: accs.map((a) => a.profile_id), ratings, last_match: last, los6: accs.some((a) => a.los6), week };
  });
}
export type Person = ReturnType<typeof groupPeople>[number];
