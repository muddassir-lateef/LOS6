// Head to head before a set, and talking points for the casters: everything here comes from data the
// event already has (finished series, the game log, the series clock, the road to the Grand Final).
// Pure functions: the Head to head scene (Standings → Head to head) and /casters both read them.

import { chanceText, needsText, type Road } from "./road";
import { sideTeam, standings, winnerOf, type Series } from "./series";
import type { ClockRow } from "./seriesClock";
import type { SeriesGame } from "./seriesGames";
import type { PublishedTeam } from "./publishedTeams";

export type TeamGame = { series: Series; game: number; map: string | null; won: boolean; civs: { civ: string; player: string | null; position: string | null }[]; vs: number | null; minutes: number | null };

/** Every recorded game a team played (with a winner), oldest first. */
export function teamGames(team: number, series: Series[], games: SeriesGame[], clock: ClockRow[], n: number): TeamGame[] {
  const out: TeamGame[] = [];
  const byId = new Map(series.map((s) => [s.id, s]));
  for (const g of games) {
    if (!g.winner) continue;
    const s = byId.get(g.series_id);
    if (!s) continue;
    const ta = sideTeam(s, "a", series, n), tb = sideTeam(s, "b", series, n);
    const side = ta === team ? "a" : tb === team ? "b" : null;
    if (!side) continue;
    const c = clock.find((r) => r.series_id === s.id && r.game === g.game && r.ended_at);
    out.push({
      series: s, game: g.game, map: g.map, won: g.winner === side, vs: side === "a" ? tb : ta,
      civs: g.civs.filter((x) => x.side === side).map((x) => ({ civ: x.civ, player: x.player ?? null, position: x.position ?? null })),
      minutes: c ? (Date.parse(c.ended_at!) - Date.parse(c.started_at)) / 60_000 : null,
    });
  }
  return out.sort((x, y) => x.series.position - y.series.position || x.game - y.game);
}

type Rec = { name: string; games: number; wins: number };
const tallyBy = (list: TeamGame[], key: (g: TeamGame) => string[]) => {
  const m = new Map<string, Rec>();
  for (const g of list) for (const k of key(g)) {
    const r = m.get(k) ?? { name: k, games: 0, wins: 0 };
    r.games++; if (g.won) r.wins++;
    m.set(k, r);
  }
  return [...m.values()];
};

export type Profile = {
  team: number;
  rank: number | null;
  points: number;
  sets: { w: number; l: number };
  maps: { w: number; l: number };
  /** set results, oldest first */
  form: ("W" | "L")[];
  /** most played civs */
  civs: Rec[];
  /** best civ (2+ games), by win rate */
  bestCiv: Rec | null;
  /** maps they've played, most first */
  mapRecs: Rec[];
  avgMinutes: number | null;
  /** each player: games, wins, most played civ */
  players: { name: string; games: number; wins: number; civ: string | null }[];
  /** chance of the Grand Final and what they need (from the road) */
  chance: number | null;
  needs: string | null;
};

export type Meeting = { series: Series; score: [number, number]; winner: number | null; maps: { map: string | null; winner: number | null }[] };

export type Matchup = { a: Profile; b: Profile; meetings: Meeting[]; /** a map both have played: their records on it */ sharedMaps: { map: string; a: Rec; b: Rec }[] };

/** Head to head for two teams (the set being played now left out of "earlier meetings"). */
export function matchup(x: { a: number; b: number; series: Series[]; games: SeriesGame[]; clock: ClockRow[]; teams: PublishedTeam[]; road?: Road | null; except?: string | null }): Matchup {
  const n = x.teams.length;
  const rows = standings(x.series, n);
  const name = (t: number) => x.teams[t]?.name ?? `Team ${t + 1}`;
  const profile = (t: number): Profile => {
    const list = teamGames(t, x.series, x.games, x.clock, n).filter((g) => g.series.id !== x.except);
    const at = rows.findIndex((r) => r.team === t);
    const r = rows[at];
    const sets = x.series.filter((s) => s.status === "done" && s.id !== x.except && (sideTeam(s, "a", x.series, n) === t || sideTeam(s, "b", x.series, n) === t))
      .sort((p, q) => p.position - q.position)
      .map((s) => (winnerOf({ ...s, team_a: sideTeam(s, "a", x.series, n), team_b: sideTeam(s, "b", x.series, n) }) === t ? "W" : "L") as "W" | "L");
    const civs = tallyBy(list, (g) => g.civs.map((c) => c.civ)).sort((p, q) => q.games - p.games || q.wins - p.wins);
    const best = civs.filter((c) => c.games >= 2).sort((p, q) => q.wins / q.games - p.wins / p.games || q.games - p.games)[0] ?? null;
    const timed = list.filter((g) => g.minutes !== null);
    const rt = x.road?.teams.find((y) => y.team === t) ?? null;
    return {
      team: t, rank: r && t < n ? at + 1 : null, points: r?.points ?? 0,
      sets: { w: sets.filter((s) => s === "W").length, l: sets.filter((s) => s === "L").length },
      maps: { w: list.filter((g) => g.won).length, l: list.filter((g) => !g.won).length },
      form: sets.slice(-5), civs: civs.slice(0, 4), bestCiv: best,
      mapRecs: tallyBy(list, (g) => (g.map ? [g.map] : [])).sort((p, q) => q.games - p.games || q.wins - p.wins),
      avgMinutes: timed.length ? timed.reduce((s, g) => s + g.minutes!, 0) / timed.length : null,
      players: (x.teams[t]?.players ?? []).map((pl) => {
        const same = (c: { player: string | null }) => !!c.player && c.player.trim().toLowerCase() === pl.name.trim().toLowerCase();
        const mine = list.filter((g) => g.civs.some(same));
        const civ = tallyBy(mine, (g) => g.civs.filter(same).map((c) => c.civ)).sort((p, q) => q.games - p.games)[0]?.name ?? null;
        return { name: pl.name, games: mine.length, wins: mine.filter((g) => g.won).length, civ };
      }),
      chance: rt ? rt.chance : null, needs: rt && x.road && !x.road.done ? needsText(rt, x.road, name) : null,
    };
  };
  const meetings: Meeting[] = x.series
    .filter((s) => s.status === "done" && s.id !== x.except)
    .map((s) => ({ s, ta: sideTeam(s, "a", x.series, n), tb: sideTeam(s, "b", x.series, n) }))
    .filter(({ ta, tb }) => (ta === x.a && tb === x.b) || (ta === x.b && tb === x.a))
    .sort((p, q) => p.s.position - q.s.position)
    .map(({ s, ta, tb }) => {
      const flip = ta !== x.a;
      return {
        series: s, score: (flip ? [s.score_b, s.score_a] : [s.score_a, s.score_b]) as [number, number],
        winner: winnerOf({ ...s, team_a: ta, team_b: tb }),
        maps: x.games.filter((g) => g.series_id === s.id && g.winner).sort((p, q) => p.game - q.game).map((g) => ({ map: g.map, winner: g.winner === "a" ? ta : tb })),
      };
    });
  const A = profile(x.a), B = profile(x.b);
  const sharedMaps = A.mapRecs.flatMap((m) => { const o = B.mapRecs.find((k) => k.name === m.name); return o ? [{ map: m.name, a: m, b: o }] : []; });
  return { a: A, b: B, meetings, sharedMaps };
}

export const recText = (r: { wins: number; games: number }) => `${r.wins}–${r.games - r.wins}`;

/**
 * Talking points for the casters about the set on air (or next): short lines, most useful first.
 * `map` is the map of the game being set up, if known.
 */
export function talkingPoints(x: {
  s: Series; series: Series[]; games: SeriesGame[]; clock: ClockRow[]; teams: PublishedTeam[]; road: Road | null; map?: string | null; running?: { game: number; minutes: number } | null;
}): string[] {
  const n = x.teams.length;
  const a = sideTeam(x.s, "a", x.series, n), b = sideTeam(x.s, "b", x.series, n);
  if (a === null || b === null || a >= n || b >= n) return [];
  const name = (t: number) => x.teams[t]?.name ?? `Team ${t + 1}`;
  const m = matchup({ a, b, series: x.series, games: x.games, clock: x.clock, teams: x.teams, road: x.road, except: x.s.id });
  const out: string[] = [];
  // what's at stake (the road)
  for (const p of [m.a, m.b]) if (p.needs && x.s.stage === "group" && x.road && !x.road.done) {
    const rt = x.road.teams.find((t) => t.team === p.team);
    if (rt?.status === "race" && rt.next?.series.id === x.s.id && p.needs.includes("%"))
      out.push(`${name(p.team)}: ${chanceText(rt.chance)} chance of the Grand Final now; ${chanceText(rt.next.ifWin)} with a win here, ${chanceText(rt.next.ifLose)} with a loss.`);
    else if (rt?.status === "race") out.push(`${name(p.team)}: ${p.needs}${p.needs.includes("%") ? "" : ` (${chanceText(rt.chance)} chance now)`}.`);
    else if (rt?.status === "in") out.push(`${name(p.team)} are already into the Grand Final${rt.best !== rt.worst ? `: this set is about finishing 1st` : ""}.`);
    else if (rt?.status === "out") out.push(`${name(p.team)} can't reach the Grand Final any more: playing for pride${p.rank ? ` and ${ordinal(p.rank)} place` : ""}.`);
  }
  // earlier meetings
  const last = m.meetings[m.meetings.length - 1];
  if (last) out.push(`Last time (${last.series.code}) ${last.winner !== null ? `${name(last.winner)} won ${Math.max(...last.score)}–${Math.min(...last.score)}` : `it ended ${last.score.join("–")}`}${last.maps.length ? `: ${last.maps.map((g) => `${g.map ?? "?"} to ${g.winner !== null ? name(g.winner) : "?"}`).join(", ")}` : ""}.`);
  else out.push(`First meeting of ${name(a)} and ${name(b)} at LOS6.`);
  // the map being played
  if (x.map) for (const p of [m.a, m.b]) {
    const r = p.mapRecs.find((k) => k.name === x.map);
    if (r && r.games >= 1) out.push(`${name(p.team)} are ${recText(r)} on ${x.map}.`);
  }
  // form
  for (const p of [m.a, m.b]) {
    const f = p.form;
    let streak = 0;
    for (let i = f.length - 1; i >= 0 && f[i] === f[f.length - 1]; i--) streak++;
    if (streak >= 2) out.push(`${name(p.team)} have ${f[f.length - 1] === "W" ? "won" : "lost"} their last ${streak} sets.`);
  }
  // civs
  for (const p of [m.a, m.b]) {
    if (p.bestCiv && p.bestCiv.wins >= 2) out.push(`${name(p.team)} are ${recText(p.bestCiv)} with ${p.bestCiv.name}.`);
    else if (p.civs[0] && p.civs[0].games >= 2) out.push(`${name(p.team)}'s most played civ: ${p.civs[0].name} (${p.civs[0].games} games).`);
  }
  // players on a run
  for (const t of [a, b]) {
    const list = teamGames(t, x.series, x.games, x.clock, n);
    for (const pl of x.teams[t]?.players ?? []) {
      const mine = list.filter((g) => g.civs.some((c) => c.player && c.player.trim().toLowerCase() === pl.name.trim().toLowerCase()));
      let run = 0;
      for (let i = mine.length - 1; i >= 0 && mine[i].won; i--) run++;
      if (run >= 3) out.push(`${pl.name} has won their last ${run} games.`);
    }
  }
  // game length
  const all = x.clock.filter((r) => r.game > 0 && r.ended_at).map((r) => (Date.parse(r.ended_at!) - Date.parse(r.started_at)) / 60_000).filter((d) => d >= 5 && d <= 150);
  if (x.running && all.length >= 2) {
    const avg = all.reduce((s, d) => s + d, 0) / all.length, longest = Math.max(...all);
    if (x.running.minutes > longest) out.push(`Game ${x.running.game} is now the longest game of LOS6 (past ${Math.round(longest)} min).`);
    else if (x.running.minutes > avg) out.push(`Game ${x.running.game} is past the average game (${Math.round(avg)} min); the longest was ${Math.round(longest)} min.`);
  }
  if (m.a.avgMinutes && m.b.avgMinutes && Math.abs(m.a.avgMinutes - m.b.avgMinutes) >= 6) {
    const fast = m.a.avgMinutes < m.b.avgMinutes ? m.a : m.b, slow = fast === m.a ? m.b : m.a;
    out.push(`${name(fast.team)} play faster games (${Math.round(fast.avgMinutes!)} min on average) than ${name(slow.team)} (${Math.round(slow.avgMinutes!)} min).`);
  }
  return out;
}

const ordinal = (k: number) => `${k}${k === 1 ? "st" : k === 2 ? "nd" : k === 3 ? "rd" : "th"}`;

/** One team's profile (Standings → Team profile): the same numbers as one side of the Head to head. */
export function teamProfile(team: number, x: Omit<Parameters<typeof matchup>[0], "a" | "b">): Profile {
  return matchup({ ...x, a: team, b: team }).a;
}
