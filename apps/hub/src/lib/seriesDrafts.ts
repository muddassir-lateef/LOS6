// Which captains' draft counts for each series (table series_drafts, migration 0029).
// Admin actions, agent-ready: starting a draft and practice drafts are safe; redraft is
// sensitive (it throws away a finished or running draft), so callers confirm first.

import { useEffect, useState } from "react";
import { supabase } from "./auth";
import { readFailed } from "./net";
import { createDraft } from "./cm";
import type { CmKind } from "./cmPresets";

export type SeriesDraft = {
  id: string; series_id: string; kind: CmKind; game: number; draft_id: string; host: string; guest: string;
  practice: boolean; voided_at: string | null; replaced_by: string | null; created_at: string;
  /** The finished draft's picks and bans (lib/draft.ts LiveDraft), saved by the dashboard. */
  result?: unknown | null;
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
type Start = { seriesId: string; code: string; kind: CmKind; bestOf: number; size?: number; host: string; guest: string; practice: boolean; by: string | null };

const title = (s: Start) =>
  `LOS6 ${s.code} · ${s.kind === "maps" ? "Map draft" : "Civ draft"}${s.practice ? " (practice)" : ""} · ${s.host} vs ${s.guest}`;

/** Starts a draft on aoe2cm and records it. Admins only (enforced by the database). Safe. */
export async function startSeriesDraft(s: Start): Promise<SeriesDraft> {
  const draftId = await createDraft(s.kind, s.host, s.guest, title(s), s.bestOf, s.size ?? 3);
  const { data, error } = await supabase.from("series_drafts").insert({
    series_id: s.seriesId, kind: s.kind, game: 0, draft_id: draftId,
    host: s.host, guest: s.guest, practice: s.practice, created_by: s.by,
  }).select().single();
  if (error) throw new Error(/series_drafts_official/.test(error.message) ? "This one is already drafted. Use Redraft to replace it." : error.message);
  return data as SeriesDraft;
}

/** Voids the official draft and starts a fresh one in its place. Sensitive: confirm first. */
export async function redraft(old: SeriesDraft, s: Omit<Start, "practice">): Promise<SeriesDraft> {
  const draftId = await createDraft(s.kind, s.host, s.guest, title({ ...s, practice: false }), s.bestOf, s.size ?? 3);
  const voided = await supabase.from("series_drafts").update({ voided_at: new Date().toISOString(), replaced_by: draftId }).eq("id", old.id);
  if (voided.error) throw new Error(voided.error.message);
  const { data, error } = await supabase.from("series_drafts").insert({
    series_id: s.seriesId, kind: s.kind, game: 0, draft_id: draftId,
    host: s.host, guest: s.guest, practice: false, created_by: s.by,
  }).select().single();
  if (error) throw new Error(error.message);
  return data as SeriesDraft;
}
