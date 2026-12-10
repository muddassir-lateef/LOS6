// Which captains' draft counts for each series (table series_drafts, migration 0029).
// Admin actions, agent-ready: starting a draft and practice drafts are safe; redraft is
// sensitive (it throws away a finished or running draft), so callers confirm first.

import { useEffect, useState } from "react";
import { supabase } from "./auth";
import { readFailed } from "./net";
import { createDraft } from "./cm";
import { CIVS, cmPreset, draftMaps, mapId, type CmKind } from "./cmPresets";
import { parse, type DraftEntry, type LiveDraft } from "./draft";

export type SeriesDraft = {
  id: string; series_id: string; kind: CmKind; game: number; draft_id: string; host: string; guest: string;
  practice: boolean; voided_at: string | null; replaced_by: string | null; created_at: string;
  /** A map draft's civ draft (aoe2cm id): the same captain link carries on into it (migration 0099). */
  next_draft?: string | null;
  /** The finished draft's picks and bans (lib/draft.ts LiveDraft), saved by the dashboard. */
  result?: unknown | null;
  /** The coin toss at Start draft: the team that won it (the host, Team A). Null: no toss (older drafts). */
  coin_toss?: string | null;
};

/** Live list of drafts, newest first. */
export function useSeriesDrafts() {
  const [rows, setRows] = useState<SeriesDraft[] | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => supabase.from("series_drafts").select("*").order("created_at", { ascending: false }).limit(200)
      .then(({ data, error }) => { if (readFailed(error, load)) return; if (alive && data) setRows(data as SeriesDraft[]); });
    load();
    const ch = supabase.channel("series_drafts-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "*", schema: "public", table: "series_drafts" }, load)
      .subscribe((s) => s === "SUBSCRIBED" && load());
    return () => { alive = false; supabase.removeChannel(ch); };
  }, []);
  return rows;
}

/** The record for one aoe2cm draft (null while loading or for drafts started elsewhere). */
export function useDraftRecord(draftId: string) {
  const [row, setRow] = useState<SeriesDraft | null>(null);
  useEffect(() => {
    if (!draftId) return;
    let alive = true;
    const load = () => supabase.from("series_drafts").select("*").eq("draft_id", draftId).maybeSingle()
      .then(({ data, error }) => { if (alive && !readFailed(error, load)) setRow((data as SeriesDraft) ?? null); });
    load();
    const ch = supabase.channel("series_draft-" + draftId + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "series_drafts", filter: `draft_id=eq.${draftId}` }, load)
      .subscribe((s) => s === "SUBSCRIBED" && load()); // and after a dropped connection: catch up
    return () => { alive = false; supabase.removeChannel(ch); };
  }, [draftId]);
  return row;
}

/** The draft that counts for a set: one map draft and one civ draft per set. */
export const officialDraft = (rows: SeriesDraft[] | null, seriesId: string, kind: CmKind) =>
  rows?.find((r) => r.series_id === seriesId && r.kind === kind && !r.practice && !r.voided_at) ?? null;

/** size: players per team (3; 4 in the show match). */
type Start = { seriesId: string; code: string; kind: CmKind; bestOf: number; size?: number; host: string; guest: string; practice: boolean; by: string | null; toss?: string | null };

const title = (s: Start) =>
  `LOS6 ${s.code} · ${s.kind === "maps" ? "Map draft" : "Civ draft"}${s.practice ? " (practice)" : ""} · ${s.host} vs ${s.guest}`;

/** Starts a draft on aoe2cm and records it. Admins only (enforced by the database). Safe. */
export async function startSeriesDraft(s: Start & { next?: string | null }): Promise<SeriesDraft> {
  const draftId = await createDraft(s.kind, s.host, s.guest, title(s), s.bestOf, s.size ?? 3);
  const { data, error } = await supabase.from("series_drafts").insert({
    series_id: s.seriesId, kind: s.kind, game: 0, draft_id: draftId,
    host: s.host, guest: s.guest, practice: s.practice, created_by: s.by, next_draft: s.next ?? null, coin_toss: s.toss ?? null,
  }).select().single();
  if (error) throw new Error(/series_drafts_official/.test(error.message) ? "This one is already drafted. Use Redraft to replace it." : error.message);
  return data as SeriesDraft;
}

/**
 * Starts a set's draft: the map draft, then the civ draft on the same captain links (the map draft points at
 * the civ draft). For the official one, whichever of the two the set doesn't have yet is made, and kept linked.
 * Returns the map draft (whose links the captains get). Safe.
 */
export async function startSetDraft(s: Omit<Start, "kind">, rows: SeriesDraft[] | null): Promise<SeriesDraft> {
  const have = (kind: CmKind) => (s.practice ? null : officialDraft(rows, s.seriesId, kind));
  const oldCivs = have("civs"), oldMaps = have("maps");
  const civs = oldCivs ?? await startSeriesDraft({ ...s, kind: "civs" });
  if (oldMaps) {
    if (oldMaps.next_draft !== civs.draft_id) {
      const { error } = await supabase.from("series_drafts").update({ next_draft: civs.draft_id }).eq("id", oldMaps.id);
      if (error) throw new Error(error.message);
    }
    return { ...oldMaps, next_draft: civs.draft_id };
  }
  return startSeriesDraft({ ...s, kind: "maps", next: civs.draft_id });
}

/** Voids the official draft and starts a fresh one in its place. Sensitive: confirm first. */
export async function redraft(old: SeriesDraft, s: Omit<Start, "practice">): Promise<SeriesDraft> {
  const draftId = await createDraft(s.kind, s.host, s.guest, title({ ...s, practice: false }), s.bestOf, s.size ?? 3);
  const voided = await supabase.from("series_drafts").update({ voided_at: new Date().toISOString(), replaced_by: draftId }).eq("id", old.id);
  if (voided.error) throw new Error(voided.error.message);
  const { data, error } = await supabase.from("series_drafts").insert({
    series_id: s.seriesId, kind: s.kind, game: 0, draft_id: draftId,
    host: s.host, guest: s.guest, practice: false, created_by: s.by, next_draft: s.kind === "maps" ? old.next_draft ?? null : null, coin_toss: old.coin_toss ?? null,
  }).select().single();
  if (error) throw new Error(error.message);
  // a fresh civ draft: the set's map draft now leads into it
  if (s.kind === "civs") await supabase.from("series_drafts").update({ next_draft: draftId }).eq("series_id", s.seriesId).eq("kind", "maps").eq("practice", false).is("voided_at", null);
  return data as SeriesDraft;
}

// ---------------------------------------------------------------- the coin toss

/** A fair coin: true = Team B wins the toss (so the set's sides are swapped: the winner is the host, Team A). */
export const tossFlips = () => crypto.getRandomValues(new Uint8Array(1))[0] < 128;

/** What the toss means, in one line (the presets' turn order, lib/cmPresets.ts). */
export const tossLine = (host: string, guest: string, isMaps: boolean) =>
  isMaps
    ? `${host} won the coin toss and is the host: ${host} bans first in both drafts and picks the first civ; ${guest} picks the first map.`
    : `${host} won the coin toss and is the host: ${host} bans first and picks the first civ.`;

// ---------------------------------------------------------------- random drafts (testing)

/** A finished draft with random bans and picks, following the real preset's turn order. */
export function randomDraft(kind: CmKind, host: string, guest: string, code: string, bestOf = 3, size = 3): LiveDraft {
  const preset = cmPreset(kind, bestOf, size);
  const pool = [...(kind === "maps" ? draftMaps(size) : CIVS)];
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  // the teams' turns, then (the tournament's map draft) the draft's own random pick of game 1
  const turns = preset.turns.filter((t) => t.player !== "NONE").map((t) => ({ side: (t.player === "HOST" ? "host" : "guest") as "host" | "guest", action: t.action.toLowerCase() as DraftEntry["action"], hidden: false }));
  const entries: DraftEntry[] = turns.map((t, i) => ({
    side: t.side as "host" | "guest", action: t.action, option: pool[i], name: pool[i], random: true,
    image: kind === "maps" ? `https://aoe2cm.net/images/maps/${mapId(pool[i])}.png` : `https://aoe2cm.net/images/civemblems/${pool[i].toLowerCase()}.png`,
  }));
  const g1 = preset.turns.some((t) => t.player === "NONE") ? pool[turns.length] : null;
  const game1 = g1 ? { option: mapId(g1), name: g1, image: `https://aoe2cm.net/images/maps/${mapId(g1)}.png` } : null;
  return { title: `LOS6 ${code} · ${kind === "maps" ? "Map" : "Civ"} draft · random (test)`, host, guest, entries, turns, next: turns.length, done: true, isMaps: kind === "maps", game1 };
}

/**
 * For testing: fills a set's unfinished official drafts (map and civ) with finished random ones,
 * saved straight to the set (no aoe2cm). A finished official draft is kept. Returns the Undo:
 * it removes the random drafts and puts back the unfinished ones they replaced.
 */
export async function randomSeriesDrafts(s: { seriesId: string; code: string; host: string; guest: string; bestOf: number; size: number; by: string | null }) {
  const { data, error } = await supabase.from("series_drafts").select("*").eq("series_id", s.seriesId).eq("practice", false).is("voided_at", null);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as SeriesDraft[];
  const made: string[] = [], voided: string[] = [];
  for (const kind of ["maps", "civs"] as const) {
    const old = rows.find((r) => r.kind === kind);
    if ((old?.result as LiveDraft | null)?.done) continue;
    const draftId = `random-${kind}-${Math.random().toString(36).slice(2, 8)}`;
    if (old) {
      const v = await supabase.from("series_drafts").update({ voided_at: new Date().toISOString(), replaced_by: draftId }).eq("id", old.id);
      if (v.error) throw new Error(v.error.message);
      voided.push(old.id);
    }
    const ins = await supabase.from("series_drafts").insert({
      series_id: s.seriesId, kind, game: 0, draft_id: draftId, host: s.host, guest: s.guest, practice: false, created_by: s.by,
      result: randomDraft(kind, s.host, s.guest, s.code, s.bestOf, s.size),
    }).select("id").single();
    if (ins.error) throw new Error(ins.error.message);
    made.push(ins.data.id);
  }
  const undo = async () => {
    if (made.length) { const d = await supabase.from("series_drafts").delete().in("id", made); if (d.error) throw new Error(d.error.message); }
    if (voided.length) { const u = await supabase.from("series_drafts").update({ voided_at: null, replaced_by: null }).in("id", voided); if (u.error) throw new Error(u.error.message); }
  };
  return { made: made.length, undo };
}

// ---------------------------------------------------------------- drafts before game 1
// A set's game 1 only starts once both its official drafts (map and civ) are finished: the
// drafted maps and civs are what the games are played with. Every way a game starts checks this:
// the timer (lib/seriesClock cantStart), the game log's "Save line-up and start game 1" and
// Copilot's game.record / game.timer. Games 2+ need game 1 recorded, so they follow.

export type DraftStep = { kind: CmKind; state: "missing" | "loading" | "running" | "done"; at?: number; of?: number };
type PairLike = { maps: LiveDraft | null; civs: LiveDraft | null; rows: { maps: SeriesDraft | null; civs: SeriesDraft | null } };

/** Where each of the set's two drafts is, from useSeriesDraftPair (live). */
export function draftSteps(pair: PairLike): DraftStep[] {
  return (["maps", "civs"] as const).map((kind) => {
    const row = pair.rows[kind], d = pair[kind];
    if (!row && !d) return { kind, state: "missing" };
    if (!d) return { kind, state: "loading" };
    return d.done ? { kind, state: "done" } : { kind, state: "running", at: d.next, of: d.turns.length };
  });
}

const stepText = (s: DraftStep) => `the ${s.kind === "maps" ? "map" : "civ"} draft ${s.state === "missing" ? "hasn't been started" : s.state === "running" ? `is still running${s.of ? ` (${s.at} of ${s.of} turns)` : ""}` : "is still loading"}`;

/** Why game 1 can't start yet, in plain words (null = both drafts are done). */
export function draftsBlock(steps: DraftStep[]): string | null {
  const open = steps.filter((s) => s.state !== "done");
  if (!open.length) return null;
  const missing = open.some((s) => s.state === "missing");
  return `Game 1 starts once the map and civ drafts are done: ${open.map(stepText).join(" and ")}.${missing ? " Start it at /draft." : ""}`;
}

/** A draft's picks for one side (host = Team A). */
export const draftPicks = (d: LiveDraft | null | undefined, side: "a" | "b") =>
  (d?.entries ?? []).filter((e) => (e.side === "host" ? "a" : "b") === side && (e.action === "pick" || e.action === "steal")).map((e) => e.name);

/** The civs each team drafted for a set (its official civ draft, once saved as finished), or null. */
export async function draftedCivs(seriesId: string): Promise<Record<"a" | "b", string[]> | null> {
  const { data, error } = await supabase.from("series_drafts").select("result").eq("series_id", seriesId).eq("kind", "civs").eq("practice", false).is("voided_at", null);
  if (error) throw new Error(error.message);
  const d = (data ?? []).map((r) => r.result as LiveDraft | null).find((x) => x?.done);
  return d ? { a: draftPicks(d, "a"), b: draftPicks(d, "b") } : null;
}

/**
 * The same check straight from the database and aoe2cm, for actions (no hooks). A finished draft
 * whose result isn't saved yet is read from aoe2cm and saved (staff only; harmless if it fails).
 */
export async function draftsBlockGame1(seriesId: string): Promise<string | null> {
  const { data, error } = await supabase.from("series_drafts").select("*").eq("series_id", seriesId).eq("practice", false).is("voided_at", null);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as SeriesDraft[];
  const steps: DraftStep[] = [];
  for (const kind of ["maps", "civs"] as const) {
    const row = rows.find((r) => r.kind === kind);
    if (!row) { steps.push({ kind, state: "missing" }); continue; }
    const saved = row.result as LiveDraft | null;
    if (saved?.done) { steps.push({ kind, state: "done" }); continue; }
    // aoe2cm's REST API only answers for finished drafts (404 while one runs)
    const r = await fetch(`https://aoe2cm.net/api/draft/${row.draft_id}`, { cache: "no-store" }).catch(() => null);
    const d = r?.ok ? parse(await r.json()) : null;
    if (d?.done) {
      steps.push({ kind, state: "done" });
      await supabase.from("series_drafts").update({ result: d }).eq("id", row.id);
    } else steps.push({ kind, state: "running" });
  }
  return draftsBlock(steps);
}
