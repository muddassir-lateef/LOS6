// A day's recap (the public /recap page, and Copilot's recap.read): the results of every series
// played that event day with its games and MVP, the clip of the day, the predictor of the day,
// the longest game, and the crowd's approved photos. Built from data that's already public
// (series, the game log, the series timer, polls, approved photos, day_predictors).

import type { Photo } from "./photos";
import type { DayPredictor } from "./predictors";
import { sideName, type Poll, type Series } from "./series";
import type { ClockRow } from "./seriesClock";
import type { SeriesGame } from "./seriesGames";
import type { PublishedTeam } from "./publishedTeams";
import { eventDay } from "./event";
import { minutes } from "./stats";
import { topOption } from "./votes";

export type RecapGame = { game: number; map: string | null; winner: string | null; secs: number | null };
export type RecapSeries = { s: Series; a: string; b: string; winner: string | null; games: RecapGame[]; mvp: { player: string; pct: number } | null };
export type Recap = {
  day: string;
  series: RecapSeries[];
  clip: { label: string; votes: number; total: number } | null;
  predictor: DayPredictor | null;
  longest: { secs: number; label: string } | null;
  photos: Photo[];
};

export function buildRecap(day: string, d: { series: Series[]; teams: PublishedTeam[]; games: SeriesGame[]; clock: ClockRow[]; polls: Poll[]; photos: Photo[]; predictors: DayPredictor[] }): Recap {
  // a series belongs to the day its games were played (timer), or recorded (game log) if untimed
  const played = new Set<string>();
  for (const c of d.clock) if (c.game > 0 && eventDay(c.started_at) === day) played.add(c.series_id);
  for (const g of d.games) if (g.winner && eventDay(g.updated_at) === day && !d.clock.some((c) => c.series_id === g.series_id && c.game > 0)) played.add(g.series_id);
  const series = d.series.filter((s) => played.has(s.id)).sort((x, y) => x.position - y.position).map((s) => recapSeries(s, d));
  const clipPoll = d.polls.filter((p) => p.purpose === "clip" && eventDay(p.created_at) === day).sort((x, y) => y.created_at.localeCompare(x.created_at))[0];
  const ct = clipPoll ? topOption(clipPoll) : null;
  const allGames = series.flatMap((r) => r.games.map((g) => ({ ...g, code: r.s.code })));
  const long = allGames.filter((g) => g.secs).sort((x, y) => (y.secs ?? 0) - (x.secs ?? 0))[0];
  return {
    day, series,
    clip: clipPoll && ct ? { label: clipPoll.options[ct.i], votes: ct.votes, total: ct.total } : null,
    predictor: d.predictors.find((p) => p.crowned) ?? d.predictors[0] ?? null,
    longest: long ? { secs: long.secs!, label: `${long.code} game ${long.game}${long.map ? ` on ${long.map}` : ""}` } : null,
    photos: d.photos.filter((p) => eventDay(p.created_at) === day),
  };
}

/** One series' result: teams, winner, each game (map, winner, length) and its MVP. Also the results card's data. */
export function recapSeries(s: Series, d: { series: Series[]; teams: PublishedTeam[]; games: SeriesGame[]; clock: ClockRow[]; polls: Poll[] }): RecapSeries {
  const a = sideName(s, "a", d.series, d.teams), b = sideName(s, "b", d.series, d.teams);
  const games = d.games.filter((g) => g.series_id === s.id && g.winner).sort((x, y) => x.game - y.game).map((g) => {
    const c = d.clock.find((r) => r.series_id === s.id && r.game === g.game);
    return { game: g.game, map: g.map, winner: g.winner === "a" ? a : b, secs: c?.ended_at ? Math.round((Date.parse(c.ended_at) - Date.parse(c.started_at)) / 1000) : null };
  });
  const wins = Math.ceil(s.best_of / 2);
  const winner = s.score_a >= wins ? a : s.score_b >= wins ? b : s.status === "done" && s.score_a !== s.score_b ? (s.score_a > s.score_b ? a : b) : null;
  const poll = d.polls.find((p) => p.purpose === "mvp" && p.series_id === s.id);
  const top = poll ? topOption(poll) : null;
  return { s, a, b, winner, games, mvp: poll && top ? { player: poll.options[top.i], pct: Math.round((top.votes / top.total) * 100) } : null };
}

/** Plain text for WhatsApp (and Copilot). */
export function recapText(r: Recap, title: string, url?: string) {
  const lines = [`*${title}*`];
  if (!r.series.length) lines.push("No games recorded on this day yet.");
  for (const x of r.series) {
    lines.push(`${x.s.code}: ${x.a} ${x.s.score_a}–${x.s.score_b} ${x.b}${x.winner ? ` (${x.winner} win)` : ""}${x.mvp ? ` · MVP ${x.mvp.player}` : ""}`);
  }
  if (r.longest) lines.push(`Longest game: ${r.longest.label}, ${minutes(r.longest.secs)}`);
  if (r.clip) lines.push(`Clip of the day: ${r.clip.label}`);
  if (r.predictor) lines.push(`Predictor of the day: ${r.predictor.name} (${r.predictor.right_calls} right calls)${r.predictor.crowned ? "" : " so far"}`);
  if (url) lines.push("", url);
  return lines.join("\n");
}

// ---------------------------------------------------------------- the whole event

export type EventRecap = {
  champion: { team: string; final: RecapSeries } | null;
  table: { team: string; points: number; wins: number; losses: number; gw: number; gl: number }[];
  mvp: { player: string; titles: number; votes: number; series: string[] } | null;
  coins: { name: string; coins: number; right_calls: number }[];
  days: { day: string; recap: Recap }[];
  dayPredictors: { day: string; name: string; right_calls: number }[];
  clips: { day: string; label: string }[];
  photos: Photo[];
};

/** The tournament as a whole: champions, final table, MVP, Indie Coins, every day's results and picks. */
export function buildEventRecap(days: string[], d: Parameters<typeof buildRecap>[1] & { coins: { name: string; coins: number; right_calls: number }[]; perDay: Record<string, DayPredictor[]> }, tally: { player: string; titles: number; votes: number; series: string[] }[], table: { team: number; points: number; wins: number; losses: number; gw: number; gl: number }[]): EventRecap {
  const byDay = days.map((day) => ({ day, recap: buildRecap(day, { ...d, predictors: d.perDay[day] ?? [] }) })).filter((x) => x.recap.series.length || x.recap.clip || x.recap.predictor);
  const finals = byDay.flatMap((x) => x.recap.series).filter((r) => r.s.stage === "final" && r.winner);
  const final = finals[finals.length - 1] ?? null;
  return {
    champion: final ? { team: final.winner!, final } : null,
    table: table.map((r) => ({ ...r, team: d.teams[r.team]?.name ?? `Team ${r.team + 1}` })),
    mvp: tally[0] ?? null,
    coins: d.coins.slice(0, 5),
    days: byDay,
    dayPredictors: byDay.filter((x) => x.recap.predictor?.crowned).map((x) => ({ day: x.day, name: x.recap.predictor!.name, right_calls: x.recap.predictor!.right_calls })),
    clips: byDay.filter((x) => x.recap.clip).map((x) => ({ day: x.day, label: x.recap.clip!.label })),
    photos: d.photos.slice(0, 36),
  };
}

export function eventRecapText(r: EventRecap, title: string, dayName: (d: string) => string, url?: string) {
  const L = [`*${title}*`];
  if (r.champion) L.push(`🏆 Champions: ${r.champion.team} (${r.champion.final.a} ${r.champion.final.s.score_a}–${r.champion.final.s.score_b} ${r.champion.final.b})`);
  if (r.table.length) L.push(`Group stage: ${r.table.slice(0, 6).map((t, i) => `${i + 1}. ${t.team} ${t.points} pts`).join(" · ")}`);
  if (r.mvp) L.push(`Tournament MVP: ${r.mvp.player} (${r.mvp.titles} series MVP${r.mvp.titles === 1 ? "" : "s"})`);
  if (r.coins[0]) L.push(`Indie Coin champion: ${r.coins[0].name} (${r.coins[0].coins.toLocaleString("en-US")} coins)`);
  for (const p of r.dayPredictors) L.push(`${dayName(p.day)} predictor of the day: ${p.name}`);
  for (const c of r.clips) L.push(`${dayName(c.day)} clip of the day: ${c.label}`);
  if (url) L.push("", url);
  return L.join("\n");
}
