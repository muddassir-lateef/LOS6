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
    const load = () => {
      let q = supabase.from("series_games").select("*").order("game");
      if (seriesId) q = q.eq("series_id", seriesId);
      q.then(({ data }) => { if (alive && data) setRows(data as SeriesGame[]); });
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

/** What's been played so far: maps by name, civs by name (a civ can only be on one team: drafts are global). */
export function played(games: SeriesGame[]) {
  const maps = new Map<string, PlayedMap[]>();
  const civs = new Map<string, PlayedCiv[]>();
  for (const g of [...games].sort((x, y) => x.game - y.game)) {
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
