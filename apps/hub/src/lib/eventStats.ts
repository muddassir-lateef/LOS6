// The Standings scene's number screens (lib/standingsViews.ts): the results grid, the day's sets,
// records, player leaders and the draft meta. Pure functions over what the event already has: the
// series, the game log (series_games), the series timers (series_clock), finished drafts and the MVP
// votes. The overlay boards (pages/overlays/StandingsBoards.tsx) only lay them out.

import { eventDay } from "./event";
import type { LiveDraft } from "./draft";
import { sideTeam, type Poll, type Series } from "./series";
import type { ClockRow } from "./seriesClock";
import type { SeriesGame } from "./seriesGames";
import type { PublishedTeam } from "./publishedTeams";
import type { Stats } from "./stats";
import { topOption } from "./votes";

const sides = (s: Series, all: Series[], n: number) => ({ a: sideTeam(s, "a", all, n), b: sideTeam(s, "b", all, n) });
const secsOf = (c: ClockRow) => Math.round((Date.parse(c.ended_at!) - Date.parse(c.started_at)) / 1000);
const norm = (x: string) => x.trim().toLowerCase();

// ---------------------------------------------------------------- results grid

export type GridCell = { series: Series; mine: number; theirs: number; status: Series["status"]; won: boolean | null };

/** grid[row][col]: the group set between two teams, from the row team's side (null on the diagonal / not drawn). */
export function resultsGrid(all: Series[], n: number): (GridCell | null)[][] {
  const grid: (GridCell | null)[][] = Array.from({ length: n }, () => Array(n).fill(null));
  for (const s of all.filter((x) => x.stage === "group")) {
    const { a, b } = sides(s, all, n);
    if (a === null || b === null || a >= n || b >= n || a === b) continue;
    const done = s.status === "done" && s.score_a !== s.score_b;
    grid[a][b] = { series: s, mine: s.score_a, theirs: s.score_b, status: s.status, won: done ? s.score_a > s.score_b : null };
    grid[b][a] = { series: s, mine: s.score_b, theirs: s.score_a, status: s.status, won: done ? s.score_b > s.score_a : null };
  }
  return grid;
}

// ---------------------------------------------------------------- today

/**
 * The sets of the day being played: the day of the set on air, else of the last finished set, else of
 * the next one (event days run to 4 am). Every stage, in running order.
 */
export function todaySets(all: Series[]): { day: string | null; sets: Series[] } {
  const timed = all.filter((s) => s.starts_at);
  const live = timed.find((s) => s.status === "live");
  const last = [...timed].filter((s) => s.status === "done").sort((a, b) => b.position - a.position)[0];
  const next = [...timed].filter((s) => s.status === "upcoming").sort((a, b) => a.position - b.position)[0];
  const anchor = live ?? last ?? next;
  if (!anchor?.starts_at) return { day: null, sets: [] };
  const day = eventDay(anchor.starts_at);
  return { day, sets: timed.filter((s) => eventDay(s.starts_at!) === day).sort((a, b) => a.position - b.position) };
}

// ---------------------------------------------------------------- records

export type RecordRow = { id: string; label: string; value: string; detail: string; team?: number | null };

type Played = { s: Series; g: SeriesGame; a: number | null; b: number | null; winner: number | null; loser: number | null; secs: number | null };

/** Every played game (with a winner) in running order, with its teams and length. */
function playedGames(all: Series[], games: SeriesGame[], clock: ClockRow[], n: number): Played[] {
  const byId = new Map(all.map((s) => [s.id, s]));
  return games.filter((g) => g.winner && byId.has(g.series_id)).map((g) => {
    const s = byId.get(g.series_id)!;
    const { a, b } = sides(s, all, n);
    const c = clock.find((r) => r.series_id === g.series_id && r.game === g.game && r.ended_at);
    const secs = c ? secsOf(c) : null;
    return { s, g, a, b, winner: g.winner === "a" ? a : b, loser: g.winner === "a" ? b : a, secs: secs !== null && secs >= 60 ? secs : null };
  }).sort((x, y) => x.s.position - y.s.position || x.g.game - y.g.game);
}

const mins = (secs: number) => { const m = Math.round(secs / 60); return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}` : `${m} min`; };

/** The event's records so far, the most interesting first; only the ones with something to show. */
export function records(all: Series[], games: SeriesGame[], clock: ClockRow[], teams: PublishedTeam[]): RecordRow[] {
  const n = teams.length;
  const name = (t: number | null) => (t === null ? "?" : teams[t]?.name ?? `Team ${t + 1}`);
  const list = playedGames(all, games, clock, n);
  const out: RecordRow[] = [];
  const timed = list.filter((p) => p.secs !== null);
  if (timed.length) {
    const long = [...timed].sort((x, y) => y.secs! - x.secs!)[0];
    out.push({ id: "longest", label: "Longest game", value: mins(long.secs!), detail: `${long.s.code} game ${long.g.game}${long.g.map ? ` · ${long.g.map}` : ""} · ${name(long.winner)} beat ${name(long.loser)}`, team: long.winner });
  }
  if (timed.length >= 2) {
    const fast = [...timed].sort((x, y) => x.secs! - y.secs!)[0];
    out.push({ id: "fastest", label: "Fastest win", value: mins(fast.secs!), detail: `${name(fast.winner)} over ${name(fast.loser)} · ${fast.s.code}${fast.g.map ? ` · ${fast.g.map}` : ""}`, team: fast.winner });
  }
  // sets: a comeback (lost game 1, won the set), went the distance, sweeps, the longest set
  const done = all.filter((s) => s.status === "done" && s.score_a !== s.score_b && s.stage !== "show");
  const setGames = (s: Series) => list.filter((p) => p.s.id === s.id);
  const comebacks = done.filter((s) => {
    const first = setGames(s)[0];
    const w = s.score_a > s.score_b ? "a" : "b";
    return first && first.g.winner !== w;
  });
  if (comebacks.length) {
    const c = comebacks[comebacks.length - 1];
    const { a, b } = sides(c, all, n);
    const w = c.score_a > c.score_b ? a : b, l = w === a ? b : a;
    out.push({ id: "comebacks", label: comebacks.length === 1 ? "Comeback" : "Comebacks", value: String(comebacks.length), detail: `Latest: ${name(w)} lost game 1, then beat ${name(l)} ${Math.max(c.score_a, c.score_b)}–${Math.min(c.score_a, c.score_b)} (${c.code})`, team: w });
  }
  if (done.length) {
    const distance = done.filter((s) => Math.min(s.score_a, s.score_b) > 0).length;
    const sweeps = done.length - distance;
    out.push({ id: "distance", label: "Went the distance", value: `${distance} of ${done.length}`, detail: `${distance === 1 ? "set" : "sets"} needed a deciding game · ${sweeps} clean sweep${sweeps === 1 ? "" : "s"}` });
  }
  const setLen = done.map((s) => ({ s, secs: setGames(s).reduce((a, p) => a + (p.secs ?? 0), 0), all: setGames(s).every((p) => p.secs !== null) && setGames(s).length > 0 })).filter((x) => x.all);
  if (setLen.length) {
    const L = setLen.sort((x, y) => y.secs - x.secs)[0];
    const { a, b } = sides(L.s, all, n);
    out.push({ id: "longset", label: "Longest set", value: mins(L.secs), detail: `${L.s.code} · ${name(a)} ${L.s.score_a}–${L.s.score_b} ${name(b)}, games only` });
  }
  // streaks: a team's sets in a row, a player's games in a row
  const groupDone = done.filter((s) => s.stage === "group").sort((x, y) => x.position - y.position);
  let bestTeam: { t: number; run: number; live: boolean } | null = null;
  for (let t = 0; t < n; t++) {
    let run = 0, best = 0;
    for (const s of groupDone) {
      const { a, b } = sides(s, all, n);
      if (a !== t && b !== t) continue;
      const won = (a === t) === (s.score_a > s.score_b);
      run = won ? run + 1 : 0;
      best = Math.max(best, run);
    }
    if (best >= 2 && (!bestTeam || best > bestTeam.run || (best === bestTeam.run && run === best))) bestTeam = { t, run: best, live: run === best };
  }
  if (bestTeam) out.push({ id: "teamrun", label: "Longest winning run", value: `${bestTeam.run} sets`, detail: `${name(bestTeam.t)}${bestTeam.live ? ", and still going" : ""}`, team: bestTeam.t });
  const runs = new Map<string, { name: string; run: number; best: number }>();
  for (const p of list) for (const c of p.g.civs) {
    if (!c.player) continue;
    const r = runs.get(norm(c.player)) ?? runs.set(norm(c.player), { name: c.player.trim(), run: 0, best: 0 }).get(norm(c.player))!;
    r.run = p.g.winner === c.side ? r.run + 1 : 0;
    r.best = Math.max(r.best, r.run);
  }
  const pr = [...runs.values()].sort((x, y) => y.best - x.best || y.run - x.run)[0];
  if (pr && pr.best >= 3) out.push({ id: "playerrun", label: "Player winning run", value: `${pr.best} games`, detail: `${pr.name}${pr.run === pr.best ? ", and still going" : ""}`, team: teamOfPlayer(pr.name, teams) });
  // a player and one civ
  const civUse = new Map<string, { player: string; civ: string; games: number; wins: number }>();
  for (const p of list) for (const c of p.g.civs) {
    if (!c.player) continue;
    const k = `${norm(c.player)}|${c.civ}`;
    const r = civUse.get(k) ?? civUse.set(k, { player: c.player.trim(), civ: c.civ, games: 0, wins: 0 }).get(k)!;
    r.games++; if (p.g.winner === c.side) r.wins++;
  }
  const spec = [...civUse.values()].sort((x, y) => y.games - x.games || y.wins - x.wins)[0];
  if (spec && spec.games >= 2) out.push({ id: "specialist", label: "Civ specialist", value: `${spec.games}× ${spec.civ}`, detail: `${spec.player} · ${spec.wins}–${spec.games - spec.wins} with it`, team: teamOfPlayer(spec.player, teams) });
  // the map most played, and the one that ran longest on average
  const per = new Map<string, number[]>();
  for (const p of timed) if (p.g.map) (per.get(p.g.map) ?? per.set(p.g.map, []).get(p.g.map)!).push(p.secs!);
  const slow = [...per.entries()].filter(([, xs]) => xs.length >= 2).map(([map, xs]) => ({ map, avg: xs.reduce((a, b) => a + b, 0) / xs.length, n: xs.length })).sort((x, y) => y.avg - x.avg)[0];
  if (slow) out.push({ id: "slowmap", label: "Slowest map", value: slow.map, detail: `${mins(slow.avg)} on average over ${slow.n} games` });
  return out;
}

/** A player's team, by the published rosters (null: not on one). */
export function teamOfPlayer(player: string, teams: PublishedTeam[]): number | null {
  const k = norm(player);
  const i = teams.findIndex((t) => (t.players ?? []).some((p) => norm(p.name) === k));
  return i >= 0 ? i : null;
}

// ---------------------------------------------------------------- player leaders

export type Leader = { name: string; team: number | null; games: number; wins: number; rate: number; note?: string };
export type Leaders = { most: Leader[]; rate: Leader[]; rateMin: number; pocket: Leader[]; flank: Leader[]; mvp: { name: string; team: number | null; times: number; sets: string[] }[] };

/** Leaders from the game log, plus MVP votes (each finished MVP vote's top pick). */
export function playerLeaders(stats: Stats, teams: PublishedTeam[], mvpPolls: Poll[], all: Series[]): Leaders {
  const ps = stats.players.filter((p) => p.games > 0);
  const lead = (p: (typeof ps)[number], games = p.games, wins = p.wins, note?: string): Leader =>
    ({ name: p.player, team: teamOfPlayer(p.player, teams), games, wins, rate: games ? wins / games : 0, note });
  const fav = (p: (typeof ps)[number]) => [...p.civs].sort((a, b) => b.games - a.games || b.wins - a.wins)[0]?.civ;
  const most = [...ps].sort((a, b) => b.wins - a.wins || a.games - b.games).slice(0, 6).map((p) => lead(p, p.games, p.wins, fav(p)));
  const maxGames = Math.max(0, ...ps.map((p) => p.games));
  const rateMin = maxGames >= 6 ? 4 : maxGames >= 3 ? 3 : 1;
  const rate = ps.filter((p) => p.games >= rateMin).sort((a, b) => b.wins / b.games - a.wins / a.games || b.games - a.games).slice(0, 5).map((p) => lead(p, p.games, p.wins, fav(p)));
  const byPos = (k: "pocket" | "flank") => ps.filter((p) => p[k] >= 2).sort((a, b) => b[`${k}Wins`] / b[k] - a[`${k}Wins`] / a[k] || b[k] - a[k]).slice(0, 3).map((p) => lead(p, p[k], p[`${k}Wins`]));
  const code = new Map(all.map((s) => [s.id, s.code]));
  const mv = new Map<string, { name: string; team: number | null; times: number; sets: string[] }>();
  for (const p of mvpPolls.filter((x) => x.purpose === "mvp" && x.status !== "open" && x.status !== "draft")) {
    const top = topOption(p);
    if (!top) continue;
    const who = p.options[top.i];
    const r = mv.get(norm(who)) ?? mv.set(norm(who), { name: who, team: teamOfPlayer(who, teams), times: 0, sets: [] }).get(norm(who))!;
    r.times++; if (p.series_id && code.get(p.series_id)) r.sets.push(code.get(p.series_id)!);
  }
  return { most, rate, rateMin, pocket: byPos("pocket"), flank: byPos("flank"), mvp: [...mv.values()].sort((a, b) => b.times - a.times).slice(0, 4) };
}

// ---------------------------------------------------------------- draft meta

export type DraftCiv = { civ: string; picks: number; bans: number; firstBans: number; played: number; wins: number; presence: number };
export type DraftMeta = { drafts: number; civs: DraftCiv[]; firstBans: DraftCiv[]; mapDrafts: number; maps: { map: string; picks: number; bans: number; played: number }[] };

/** Civ and map drafts over the event: picks, bans, first bans, presence (picked or banned, share of drafts). */
export function draftMeta(drafts: LiveDraft[], stats: Stats, games: SeriesGame[]): DraftMeta {
  const civDrafts = drafts.filter((d) => !d.isMaps && d.entries.length);
  const civ = new Map<string, DraftCiv>();
  const get = (c: string) => civ.get(c) ?? civ.set(c, { civ: c, picks: 0, bans: 0, firstBans: 0, played: 0, wins: 0, presence: 0 }).get(c)!;
  for (const d of civDrafts) {
    const seen = new Set<string>();
    let first = true;
    for (const e of d.entries) {
      if (e.name === "Hidden") continue;
      const c = get(e.name);
      if (e.action === "pick" || e.action === "steal") c.picks++;
      else if (e.action === "ban" || e.action === "snipe") { c.bans++; if (first && e.action === "ban") { c.firstBans++; first = false; } }
      seen.add(e.name);
    }
    for (const s of seen) get(s).presence++;
  }
  for (const s of stats.civs) { const c = civ.get(s.civ); if (c) { c.played = s.played; c.wins = s.wins; } }
  const civs = [...civ.values()].map((c) => ({ ...c, presence: civDrafts.length ? c.presence / civDrafts.length : 0 }));
  const mapDrafts = drafts.filter((d) => d.isMaps && d.entries.length);
  const maps = new Map<string, { map: string; picks: number; bans: number; played: number }>();
  const gm = (m: string) => maps.get(m) ?? maps.set(m, { map: m, picks: 0, bans: 0, played: 0 }).get(m)!;
  for (const d of mapDrafts) for (const e of d.entries) {
    if (e.name === "Hidden") continue;
    if (e.action === "pick" || e.action === "steal") gm(e.name).picks++;
    else if (e.action === "ban" || e.action === "snipe") gm(e.name).bans++;
  }
  for (const g of games) if (g.winner && g.map) gm(g.map).played++;
  return {
    drafts: civDrafts.length, civs, mapDrafts: mapDrafts.length,
    firstBans: civs.filter((c) => c.firstBans).sort((a, b) => b.firstBans - a.firstBans || b.bans - a.bans).slice(0, 3),
    maps: [...maps.values()].sort((a, b) => b.picks + b.played - (a.picks + a.played) || b.bans - a.bans),
  };
}
