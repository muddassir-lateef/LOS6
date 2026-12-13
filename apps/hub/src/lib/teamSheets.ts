// What a team needs in front of it in the player area: the cabin screens (/cabin?team=A, pages/Cabin.tsx) and
// the competitive intelligence (lib/intel.ts) and the team books (pages/TeamBook.tsx). Only what's public by then: the finished (or running)
// drafts, games with a result, and the scouting from past sets. A line-up saved for a game not played yet is
// never shown (it'd tell the other cabin who plays what).
//
//   seriesSheet()   one set from one side: our civs and theirs (played or not), bans, the maps in order, the next game
//   scouting()      a team's record: sets, civs drafted / banned / played, maps, each player's civs and positions
//   civInfo()       a civ's bonuses, unique units / techs, team bonus and what it lacks (lib/civRef.json)

import REF from "./civRef.json";
import { adminMap } from "./cmPresets";
import { game1Map, type LiveDraft } from "./draft";
import { draftPicks } from "./seriesDrafts";
import type { SeriesDraft } from "./seriesDrafts";
import { played, type SeriesGame, type Side } from "./seriesGames";
import { teamSize, type Series } from "./series";

export type CivInfo = { type: string; bonuses: string[]; units: string; techs: string[]; team: string; lacks: string[] };
const CIVS = (REF as { civs: Record<string, CivInfo> }).civs;
/** A civ's sheet (null for one the data doesn't know). */
export const civInfo = (civ: string): CivInfo | null => CIVS[civ] ?? CIVS[Object.keys(CIVS).find((k) => k.toLowerCase() === civ.trim().toLowerCase()) ?? ""] ?? null;
export const CIV_REF_SOURCE = `${(REF as { source: string }).source}, ${(REF as { built: string }).built}`;

export const other = (s: Side): Side => (s === "a" ? "b" : "a");
const hostSide = (e: { side: "host" | "guest" }): Side => (e.side === "host" ? "a" : "b");

export type SheetCiv = { civ: string; game: number | null; player: string | null; position: string | null; won: boolean | null };
/** by: the team that picked it, "admin" (the show match's Arabia) or "random" (the tournament's game 1, the draft's random pick) */
export type SheetMap = { game: number | null; map: string; by: Side | "admin" | "random"; winner: Side | null };

/** One set from one side's point of view. */
export function seriesSheet(s: Series, side: Side, maps: LiveDraft | null, civs: LiveDraft | null, games: SeriesGame[]) {
  const mine = games.filter((g) => g.series_id === s.id);
  const p = played(mine);
  const civRow = (civ: string): SheetCiv => {
    const used = p.civ(civ)[0];
    return { civ, game: used?.game ?? null, player: used?.player ?? null, position: used?.position ?? null, won: used?.won ?? null };
  };
  const done = mine.filter((g) => g.winner);
  const score = { a: done.filter((g) => g.winner === "a").length, b: done.filter((g) => g.winner === "b").length };
  const need = Math.floor(s.best_of / 2) + 1;
  const over = score.a >= need || score.b >= need;
  const nextGame = over ? null : Math.min(s.best_of, done.length + 1);
  // the maps: game 1 (the draft's random pick; the show match's admin Arabia), then the picks in order, each marked with
  // its game once played
  const mapPicks = (maps?.entries ?? []).filter((e) => e.action === "pick" || e.action === "steal");
  const playedMap = (name: string) => p.map(name)[0] ?? null;
  // after each game the team that lost picks the next map from the drafted ones left (migration 0093); the last one
  // left needs no pick
  const setMaps = new Set(mine.map((g) => (g.map ?? "").toLowerCase()).filter(Boolean));
  const left = mapPicks.map((e) => e.name).filter((m) => !setMaps.has(m.toLowerCase()));
  const nextRow = nextGame ? mine.find((g) => g.game === nextGame) : undefined;
  const admin = adminMap(teamSize(s));
  const first = game1Map(maps, admin);
  const nextMap = nextGame ? nextRow?.map ?? (nextGame === 1 ? first : left.length === 1 ? left[0] : null) : null;
  const prev = nextGame && nextGame > 1 ? done.find((g) => g.game === nextGame - 1) : undefined;
  const pick = nextGame && nextGame > 1 && prev && !nextRow?.map && left.length > 1
    ? { game: nextGame, side: (prev.winner === "a" ? "b" : "a") as Side, since: prev.updated_at, options: left }
    : null;
  const mapList: SheetMap[] = [
    ...(first ? [{ game: 1, map: first, by: admin ? "admin" as const : "random" as const, winner: playedMap(first)?.winner ?? null }] : []),
    ...mapPicks.map((e) => ({ game: playedMap(e.name)?.game ?? null, map: e.name, by: hostSide(e), winner: playedMap(e.name)?.winner ?? null })),
  ];
  const bans = (d: LiveDraft | null, who: Side) => (d?.entries ?? []).filter((e) => (e.action === "ban" || e.action === "snipe") && hostSide(e) === who).map((e) => e.name);
  return {
    /** the show match or the tournament: their intel never mixes */
    show: s.stage === "show",
    side,
    ours: draftPicks(civs, side).map(civRow),
    theirs: draftPicks(civs, other(side)).map(civRow),
    bans: { ours: bans(civs, side), theirs: bans(civs, other(side)) },
    mapBans: { ours: bans(maps, side), theirs: bans(maps, other(side)) },
    maps: mapList,
    score, over, nextGame, nextMap, pick,
    civDraft: civs ? (civs.done ? "done" : "running") : "none",
    mapDraft: maps ? (maps.done ? "done" : "running") : "none",
    games: done.sort((x, y) => x.game - y.game).map((g) => ({ game: g.game, map: g.map, won: g.winner === side })),
  } as const;
}
export type SeriesSheet = ReturnType<typeof seriesSheet>;

type Count = { name: string; n: number };
const tallyOf = (names: string[]): Count[] => {
  const m = new Map<string, number>();
  for (const n of names) m.set(n, (m.get(n) ?? 0) + 1);
  return [...m].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
};

/**
 * A team's record so far, for the cabin screens' intel on an opponent: its sets, what it drafts and bans, what it plays
 * and wins with, and each player's civs and positions. sideOf(s) says which side the team was in each set.
 */
export function scouting(team: number, series: Series[], drafts: SeriesDraft[], games: SeriesGame[], sideOf: (s: Series) => Side | null, leaveOut?: string | null) {
  // the show match and the tournament are separate: only sets of the same competition as the current one
  const cur = leaveOut ? series.find((x) => x.id === leaveOut) : undefined;
  const show = cur ? cur.stage === "show" : team >= 100;
  const sets = series.filter((s) => sideOf(s) && s.status !== "upcoming" && s.id !== leaveOut && (s.stage === "show") === show);
  const official = (s: Series, kind: "maps" | "civs") =>
    (drafts.find((d) => d.series_id === s.id && d.kind === kind && !d.practice && !d.voided_at)?.result ?? null) as LiveDraft | null;
  const picks: string[] = [], bans: string[] = [], mapPicks: string[] = [], mapBans: string[] = [];
  const playedCivs: { civ: string; won: boolean }[] = [];
  const byPlayer = new Map<string, { civs: { civ: string; won: boolean }[]; pocket: number; flank: number }>();
  const results: { code: string; label: string; vs: Side; won: boolean | null; score: string; maps: { map: string | null; won: boolean }[] }[] = [];
  for (const s of sets) {
    const side = sideOf(s)!;
    const civs = official(s, "civs"), maps = official(s, "maps");
    if (civs?.done) {
      picks.push(...draftPicks(civs, side));
      bans.push(...civs.entries.filter((e) => (e.action === "ban" || e.action === "snipe") && hostSide(e) === side).map((e) => e.name));
    }
    if (maps?.done) {
      mapPicks.push(...draftPicks(maps, side));
      mapBans.push(...maps.entries.filter((e) => (e.action === "ban" || e.action === "snipe") && hostSide(e) === side).map((e) => e.name));
    }
    const mine = games.filter((g) => g.series_id === s.id && g.winner).sort((x, y) => x.game - y.game);
    for (const g of mine) for (const c of g.civs.filter((c) => c.side === side)) {
      const won = g.winner === side;
      playedCivs.push({ civ: c.civ, won });
      if (c.player) {
        const p = byPlayer.get(c.player) ?? { civs: [], pocket: 0, flank: 0 };
        p.civs.push({ civ: c.civ, won });
        if (c.position === "pocket") p.pocket++; else if (c.position === "flank") p.flank++;
        byPlayer.set(c.player, p);
      }
    }
    const a = side === "a" ? s.score_a : s.score_b, b = side === "a" ? s.score_b : s.score_a;
    results.push({ code: s.code, label: s.label, vs: other(side), won: s.status === "done" ? a > b : null, score: `${a}–${b}`, maps: mine.map((g) => ({ map: g.map, won: g.winner === side })) });
  }
  const civWins = new Map<string, { n: number; w: number }>();
  for (const c of playedCivs) { const x = civWins.get(c.civ) ?? { n: 0, w: 0 }; x.n++; if (c.won) x.w++; civWins.set(c.civ, x); }
  return {
    team, sets: results,
    picks: tallyOf(picks), bans: tallyOf(bans), mapPicks: tallyOf(mapPicks), mapBans: tallyOf(mapBans),
    played: [...civWins].map(([civ, x]) => ({ civ, games: x.n, wins: x.w })).sort((a, b) => b.games - a.games || b.wins - a.wins),
    players: [...byPlayer].map(([name, p]) => ({ name, ...p, top: tallyOf(p.civs.map((c) => c.civ)).slice(0, 4) })).sort((a, b) => b.civs.length - a.civs.length),
  };
}
export type Scouting = ReturnType<typeof scouting>;
