// PC setup: which player has their own setup (account logged in, hotkeys, settings) on which cabin PC (migration 0104).
// Everyone needs at least one PC in Cabin A and one in Cabin B, so they can play in either cabin. The dashboard's
// "PC setup" tab (pages/PcSetup.tsx) shows the grid and who still has to set up; Copilot can read and change it.
import { useEffect, useState } from "react";
import { supabase } from "./auth";
import { readFailed } from "./net";
import type { Layout } from "./venue";

export type PcStatus = "done" | "problem";
export type PcSetup = { user_id: string; pc: string; status: PcStatus; note: string | null; updated_at: string };
export type Cabin = "A" | "B";

/** The cabin PCs, from the venue plan (labels A1…, B1…), else A1–A5 and B1–B5. */
export function cabinPcs(layout: Layout | null | undefined): Record<Cabin, string[]> {
  const labels = (layout?.items ?? []).filter((i) => i.type === "pc" && /^[AB]\d+$/.test(i.label ?? "")).map((i) => i.label!);
  const sort = (c: Cabin) => [...new Set(labels.filter((l) => l[0] === c))].sort((x, y) => Number(x.slice(1)) - Number(y.slice(1)));
  const a = sort("A"), b = sort("B");
  return { A: a.length ? a : ["A1", "A2", "A3", "A4", "A5"], B: b.length ? b : ["B1", "B2", "B3", "B4", "B5"] };
}
export const cabinOf = (pc: string): Cabin | null => (pc[0] === "A" || pc[0] === "B" ? (pc[0] as Cabin) : null);

/** Every setup, live. */
export function usePcSetups() {
  const [rows, setRows] = useState<PcSetup[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => supabase.from("pc_setups").select("user_id, pc, status, note, updated_at").then(({ data, error: e }) => {
      if (readFailed(e, load)) return;
      if (!alive) return;
      if (e) setError(e.message); else { setError(null); setRows(data as PcSetup[]); }
    });
    load();
    const ch = supabase.channel("pc_setups-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "*", schema: "public", table: "pc_setups" }, load)
      .subscribe((s) => s === "SUBSCRIBED" && load());
    return () => { alive = false; supabase.removeChannel(ch); };
  }, []);
  return { rows, error };
}

/** Set one player's setup on one PC: done, a problem (with a note), or null to clear it. Returns what was there. */
export async function setPcSetup(userId: string, pc: string, status: PcStatus | null, note?: string | null): Promise<PcSetup | null> {
  const { data: old } = await supabase.from("pc_setups").select("user_id, pc, status, note, updated_at").eq("user_id", userId).eq("pc", pc).maybeSingle();
  if (status === null) {
    const { error } = await supabase.from("pc_setups").delete().eq("user_id", userId).eq("pc", pc);
    if (error) throw new Error(error.message);
  } else {
    const { data: u } = await supabase.auth.getUser();
    const { error } = await supabase.from("pc_setups").upsert({ user_id: userId, pc, status, note: note ?? null, updated_at: new Date().toISOString(), updated_by: u.user?.id ?? null });
    if (error) throw new Error(error.message);
  }
  return (old as PcSetup | null) ?? null;
}
/** Put back what setPcSetup returned (for Undo). */
export const restorePcSetup = (userId: string, pc: string, old: PcSetup | null) => setPcSetup(userId, pc, old?.status ?? null, old?.note ?? null);

/** Where a player stands: the PCs they're set up on in each cabin, and what's missing. */
export function playerStatus(rows: PcSetup[], userId: string) {
  const mine = rows.filter((r) => r.user_id === userId);
  const ok = (c: Cabin) => mine.filter((r) => r.status === "done" && cabinOf(r.pc) === c).map((r) => r.pc);
  const a = ok("A"), b = ok("B");
  const missing: Cabin[] = [...(a.length ? [] : ["A" as Cabin]), ...(b.length ? [] : ["B" as Cabin])];
  return { a, b, missing, problems: mine.filter((r) => r.status === "problem") };
}
