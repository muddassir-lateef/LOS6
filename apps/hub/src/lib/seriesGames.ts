// The game log (table series_games, migration 0039): per game of a series, the map,
// the winner and the civs each team played, optionally who played each civ and where
// (flank or pocket). The crew fills it in as games end (Live → Game log); the Draft
// scene marks drafted maps and civs as played from it.
//
// Also: both drafts of a series (map + civ) for the Draft scene, from the saved result
// (series_drafts.result) or live from aoe2cm.net while running, and the dashboard hook
// that saves a finished draft's result so it survives aoe2cm dropping the draft.

import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "./auth";
import { readFailed } from "./net";
import { useAoeDraft, type LiveDraft } from "./draft";
import { officialDraft, useSeriesDrafts, type SeriesDraft } from "./seriesDrafts";

export type Side = "a" | "b";
export type Position = "flank" | "pocket";
export type GameCiv = { side: Side; civ: string; player?: string | null; position?: Position | null };
export type SeriesGame = { series_id: string; game: number; map: string | null; winner: Side | null; civs: GameCiv[]; updated_at: string };

/** Live game log, for one series (or every series when no id is given). */
export function useSeriesGames(seriesId?: string | null) {
  const [rows, setRows] = useState<SeriesGame[] | null>(null);
  useEffect(() => {
    let alive = true;
    setRows(null); // another series (or all): nothing until it loads, never the last one's rows
    const load = () => {
      let q = supabase.from("series_games").select("*").order("game");
      if (seriesId) q = q.eq("series_id", seriesId);
      q.then(({ data, error }) => { if (readFailed(error, load)) return; if (alive && data) setRows(data as SeriesGame[]); });
    };
    load();
    const ch = supabase.channel("series_games-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "*", schema: "public", table: "series_games" }, load)
      .subscribe((s) => s === "SUBSCRIBED" && load());
    return () => { alive = false; supabase.removeChannel(ch); };
  }, [seriesId]);
  return rows;
}

export async function saveGame(g: Omit<SeriesGame, "updated_at">) {
  const civs = g.civs.filter((c) => c.civ).map((c) => ({ side: c.side, civ: c.civ, ...(c.player ? { player: c.player } : {}), ...(c.position ? { position: c.position } : {}) }));
  const { error } = await supabase.from("series_games").upsert({ ...g, civs, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}

/** Clears one game's record (a person's button; Copilot has no delete). */
export async function clearGame(seriesId: string, game: number) {
  const { error } = await supabase.from("series_games").delete().eq("series_id", seriesId).eq("game", game);
  if (error) throw new Error(error.message);
}

/** Games won per side, from the log (games with a winner). */
export const tally = (games: SeriesGame[]) => ({
  a: games.filter((g) => g.winner === "a").length,
  b: games.filter((g) => g.winner === "b").length,
});

export type PlayedMap = { game: number; winner: Side | null };
export type PlayedCiv = { game: number; side: Side; won: boolean | null; player?: string | null; position?: Position | null };
const key = (s: string) => s.trim().toLowerCase();

/** What's been played so far (games with a result; a setup isn't played yet): maps and civs by name. */
export function played(games: SeriesGame[]) {
  const maps = new Map<string, PlayedMap[]>();
  const civs = new Map<string, PlayedCiv[]>();
  for (const g of [...games].filter((x) => x.winner).sort((x, y) => x.game - y.game)) {
    if (g.map) maps.set(key(g.map), [...(maps.get(key(g.map)) ?? []), { game: g.game, winner: g.winner }]);
    for (const c of g.civs) {
      civs.set(key(c.civ), [...(civs.get(key(c.civ)) ?? []), { game: g.game, side: c.side, won: g.winner ? g.winner === c.side : null, player: c.player, position: c.position }]);
    }
  }
  return { map: (name: string) => maps.get(key(name)) ?? [], civ: (name: string) => civs.get(key(name)) ?? [] };
}

// ---------------------------------------------------------------- both drafts of a series

/** One draft: its saved result if it has one, else live from aoe2cm (polled while it runs). */
function useOneDraft(row: SeriesDraft | null, fallbackId = "") {
  const saved = (row?.result ?? null) as LiveDraft | null;
  const id = saved ? "" : row?.draft_id ?? fallbackId;
  const live = useAoeDraft(id);
  return { draft: saved ?? live.draft, error: saved ? null : live.error, id: row?.draft_id ?? fallbackId, row };
}

/**
 * The map draft and the civ draft that count for a series. extraId: a draft link set by
 * hand (the hub's Draft field or ?draft=) for when the series has no official draft of that kind.
 */
export function useSeriesDraftPair(seriesId: string | null, extraId = "") {
  const rows = useSeriesDrafts();
  const mapsRow = seriesId ? officialDraft(rows, seriesId, "maps") : null;
  const civsRow = seriesId ? officialDraft(rows, seriesId, "civs") : null;
  // a hand-set link that isn't one of the official ones: show it in whichever slot is free
  const known = [mapsRow?.draft_id, civsRow?.draft_id];
  const extra = useAoeDraft(extraId && !known.includes(extraId) ? extraId : "");
  const maps = useOneDraft(mapsRow);
  const civs = useOneDraft(civsRow);
  const x = extra.draft;
  return {
    maps: maps.draft ?? (x?.isMaps ? x : null),
    civs: civs.draft ?? (x && !x.isMaps ? x : null),
    loading: (!!mapsRow && !maps.draft) || (!!civsRow && !civs.draft),
    error: maps.error ?? civs.error ?? extra.error,
    rows: { maps: mapsRow, civs: civsRow },
  };
}

/**
 * Dashboard only (staff can write): once a series' official draft is finished, save its
 * picks and bans to series_drafts.result. Runs for the series on air.
 */
export function useKeepDraftResults(seriesId: string | null, canEdit: boolean) {
  const pair = useSeriesDraftPair(seriesId);
  const saving = useRef(new Set<string>());
  const todo = useMemo(() => ([
    [pair.rows.maps, pair.maps], [pair.rows.civs, pair.civs],
  ] as const).filter(([row, d]) => row && !row.result && d?.done), [pair.rows.maps, pair.rows.civs, pair.maps, pair.civs]);
  useEffect(() => {
    if (!canEdit) return;
    for (const [row, d] of todo) {
      if (!row || saving.current.has(row.id)) continue;
      saving.current.add(row.id);
      supabase.from("series_drafts").update({ result: d }).eq("id", row.id).then(({ error }) => { if (error) { console.warn("[drafts]", error.message); saving.current.delete(row.id); } });
    }
  }, [todo, canEdit]);
}

// ---------------------------------------------------------------- the rules (same as the database's)

/**
 * Why a game can't be saved yet, in plain words (empty = fine). A game with a winner
 * changes the score, so it must be complete: the map, and each team's three civs, each
 * with who played it and flank/pocket (one pocket, two flanks). Without a winner (set up
 * before the game starts) anything goes, except the same civ twice or too many pockets / flanks.
 * Mirrors series_games_check (migration 0040), which has the final say.
 */
export function gameProblems(g: { map: string | null; winner: Side | null; civs: GameCiv[] }, names: Record<Side, string>, size = 3): string[] {
  const out: string[] = [];
  const civs = g.civs.filter((c) => c.civ);
  const dup = civs.find((c, i) => civs.findIndex((x) => x.civ === c.civ) !== i);
  if (dup) out.push(`${dup.civ} is in twice: a civ can only be played once per game.`);
  // even a line-up saved before the game: no more pockets (or flanks) than a team has
  for (const side of ["a", "b"] as const) {
    const mine = civs.filter((c) => c.side === side);
    if (mine.filter((c) => c.position === "pocket").length > size - 2) out.push(`${names[side]}: only ${size === 3 ? "one pocket" : `${size - 2} pockets`}; the others are flanks.`);
    else if (mine.filter((c) => c.position === "flank").length > 2) out.push(`${names[side]}: only two flanks.`);
  }
  if (!g.winner) return out;
  if (!g.map) out.push("Pick the map.");
  for (const side of ["a", "b"] as const) {
    const mine = civs.filter((c) => c.side === side);
    if (mine.length !== size) { out.push(`${names[side]}: pick all ${size} civs, each with who played it and flank or pocket.`); continue; }
    if (mine.some((c) => !c.player)) out.push(`${names[side]}: say who played each civ.`);
    if (mine.some((c) => !c.position)) out.push(`${names[side]}: set flank or pocket for each civ.`);
    else if (mine.filter((c) => c.position === "pocket").length !== size - 2) out.push(`${names[side]}: ${size === 3 ? "one pocket" : `${size - 2} pockets`} and two flanks.`);
    const players = mine.map((c) => c.player?.trim().toLowerCase()).filter(Boolean);
    if (new Set(players).size !== players.length) out.push(`${names[side]}: the same player is in twice.`);
  }
  return out;
}

// ---------------------------------------------------------------- paying out with the result

type PollLike = { id: string; kind: string; question: string; options: string[]; answer: number | null; created_at: string; status: string; series_id?: string | null; game?: number | null };

/**
 * The prediction a game's result settles. First the one tied to exactly this series and game
 * (polls.series_id + polls.game, set when it was opened for that game). Otherwise, for
 * predictions opened without a game: the newest unsettled "who wins" prediction of this series
 * whose options are the two teams, a "game" question first (not "who wins the series?", which
 * is settled by hand). A prediction tied to another game is never picked.
 * Returns it with the winner's option index (-1 = its options aren't the team names).
 */
export function payoutFor<P extends PollLike>(polls: P[], names: Record<Side, string>, winner: Side | null, seriesId?: string, game?: number) {
  if (!winner) return null;
  const norm = (s: string) => s.trim().toLowerCase();
  const answerOf = (p: P) => ({ poll: p, answer: p.options.findIndex((o) => norm(o) === norm(names[winner])) });
  const open = polls.filter((x) => x.kind === "predict" && x.answer === null);
  const exact = seriesId && game ? open.find((x) => x.series_id === seriesId && x.game === game) : null;
  if (exact) return answerOf(exact);
  const fits = [...open].sort((x, y) => y.created_at.localeCompare(x.created_at)).filter((x) =>
    x.options.length === 2 && x.game == null
    && (!seriesId || !x.series_id || x.series_id === seriesId)
    && x.options.some((o) => norm(o) === norm(names.a)) && x.options.some((o) => norm(o) === norm(names.b)));
  const p = fits.find((x) => /\bgame\b/i.test(x.question)) ?? fits.find((x) => !/series|tournament|final/i.test(x.question)) ?? null;
  return p ? answerOf(p) : null;
}

/** The unsettled prediction already tied to this game, if any (so a second one isn't opened). */
export const gamePrediction = <P extends PollLike>(polls: P[], seriesId: string, game: number) =>
  polls.find((x) => x.kind === "predict" && x.answer === null && x.series_id === seriesId && x.game === game) ?? null;

export async function settlePoll(pollId: string, answer: number) {
  const { error } = await supabase.from("polls").update({ answer, status: "closed", updated_at: new Date().toISOString() }).eq("id", pollId);
  if (error) throw new Error(error.message);
}

/**
 * The drafts of the series on air, and the one running right now (maps first, then civs),
 * for the spectator app, the map pool scene and Copilot. No series on air: nothing.
 */
export function useOnAirDrafts(seriesId: string | null) {
  const pair = useSeriesDraftPair(seriesId);
  const running = pair.maps && !pair.maps.done ? { draft: pair.maps, id: pair.rows.maps?.draft_id ?? "" }
    : pair.civs && !pair.civs.done ? { draft: pair.civs, id: pair.rows.civs?.draft_id ?? "" } : null;
  const latest = running ?? (pair.civs ? { draft: pair.civs, id: pair.rows.civs?.draft_id ?? "" } : pair.maps ? { draft: pair.maps, id: pair.rows.maps?.draft_id ?? "" } : null);
  return { ...pair, running, latest };
}
