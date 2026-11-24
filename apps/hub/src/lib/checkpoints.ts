// Checkpoints (Live → Simulator → Checkpoints, migration 0066): the whole event saved under a name
// ("End of day 1") and loaded back later. Loading as a rehearsal starts a simulation first, so End
// simulation puts today's event back; loading for real (admins) replaces the event and saves the event
// as it was as a checkpoint first, so loading that one undoes it. Saved: series results, the game log,
// drafts, the series timers, polls with their votes and coins, predictor crowns, the coin race, the run
// sheet's times and the broadcast state (the same copy the simulator takes).

import { useEffect, useState } from "react";
import { supabase } from "./auth";
import { offerUndo } from "./undo";

export type CheckpointSummary = { sets_done: number; sets: number; live: string | null; last_done: string | null; games: number; polls: number; votes: number };
export type Checkpoint = { id: string; name: string; note: string | null; created_at: string; created_by: string | null; during_sim: boolean; auto: boolean; summary: CheckpointSummary };

const COLS = "id, name, note, created_at, created_by, during_sim, auto, summary";

/** Saved checkpoints, newest first (without their copies). */
export function useCheckpoints() {
  const [rows, setRows] = useState<Checkpoint[] | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => supabase.from("checkpoints").select(COLS).order("created_at", { ascending: false }).limit(100)
      .then(({ data }) => { if (alive) setRows((data as Checkpoint[] | null) ?? []); });
    load();
    const ch = supabase.channel("checkpoints-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "*", schema: "public", table: "checkpoints" }, load)
      .subscribe((s) => s === "SUBSCRIBED" && load());
    return () => { alive = false; supabase.removeChannel(ch); };
  }, []);
  return rows;
}

const rpc = async <T,>(fn: string, args?: Record<string, unknown>) => {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
};

export async function saveCheckpoint(name: string, note?: string | null) {
  const r = await rpc<{ id: string; name: string }>("checkpoint_save", { p_name: name, p_note: note ?? null });
  offerUndo(`Checkpoint “${r.name}” saved`, () => deleteCheckpoint(r.id));
  return r;
}

export type LoadResult = { mode: "sim" | "real"; name: string; started_sim: boolean; backup: string | null };

/** sim: as a rehearsal (End simulation puts today back). real: replaces the event (admins); Undo loads the backup. */
export async function loadCheckpoint(id: string, mode: "sim" | "real") {
  const r = await rpc<LoadResult>("checkpoint_load", { p_id: id, p_mode: mode });
  if (r.mode === "real" && r.backup) offerUndo(`Loaded “${r.name}”`, () => rpc("checkpoint_load", { p_id: r.backup, p_mode: "real" }));
  return r;
}

export const deleteCheckpoint = (id: string) => rpc<null>("checkpoint_delete", { p_id: id });

/** "6 of 16 sets · M7 on air · 14 games" */
export function summaryText(s: CheckpointSummary | null | undefined) {
  if (!s) return "";
  return [`${s.sets_done} of ${s.sets} sets played`, s.live ? `${s.live} on air` : s.last_done ? `last: ${s.last_done}` : "", `${s.games} game${s.games === 1 ? "" : "s"}`, s.polls ? `${s.polls} poll${s.polls === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ");
}

/** A name to start from: "After M6 · Fri 18 Dec, 4:10 pm" (Pakistan time). */
export function suggestName(lastDone: string | null, live: string | null) {
  const when = new Date().toLocaleString("en-GB", { timeZone: "Asia/Karachi", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });
  return (live ? `During ${live}` : lastDone ? `After ${lastDone}` : "Before the event") + ` · ${when}`;
}

/** Copilot: list, save, load (as a rehearsal or for real), delete. */
export function checkpointActions(ctx: { rows: Checkpoint[]; simOn: boolean; fullAdmin: boolean }): import("./actions").BroadcastAction[] {
  const find = (q: unknown) => {
    const k = String(q ?? "").trim().toLowerCase();
    if (!k) throw new Error("Say which checkpoint (its name).");
    const hit = ctx.rows.find((r) => r.id === k || r.name.toLowerCase() === k) ?? ctx.rows.find((r) => r.name.toLowerCase().includes(k));
    if (!hit) throw new Error(`No checkpoint “${q}”. Saved: ${ctx.rows.map((r) => r.name).join("; ") || "none"}.`);
    return hit;
  };
  return [{
    id: "checkpoint.run", label: "Checkpoints", risk: "sensitive",
    description: `Checkpoints: the whole event (results, game log, drafts, timers, polls and coins, crowns, schedule times, broadcast state) saved under a name and loaded later. do=list reads them; save (name, note); load (name, as: sim = a rehearsal inside a simulation, End simulation puts today back; real = replaces the event, admins only, undoable); delete (name). A simulation is ${ctx.simOn ? "running: a load goes into it" : "not running"}. Saved: ${ctx.rows.slice(0, 12).map((r) => `“${r.name}” (${summaryText(r.summary)})`).join("; ") || "none"}.`,
    params: [
      { name: "do", type: "string", description: "What to do", enum: ["list", "save", "load", "delete"] },
      { name: "name", type: "string", description: "save: the new name; load/delete: which checkpoint", optional: true },
      { name: "note", type: "string", description: "save: a note", optional: true },
      { name: "as", type: "string", description: "load: sim (rehearsal, default) or real", enum: ["sim", "real"], optional: true },
    ],
    preview: (a) => (a?.do === "load" ? `Load checkpoint “${a?.name}” ${a?.as === "real" ? "for real (replaces the event)" : "as a rehearsal"}` : a?.do === "delete" ? `Delete checkpoint “${a?.name}”` : a?.do === "save" ? `Save checkpoint “${a?.name}”` : "List checkpoints"),
    run: async (a) => {
      const what = String(a?.do ?? "list");
      if (what === "list") return ctx.rows.length ? ctx.rows.map((r) => `${r.name}: ${summaryText(r.summary)}${r.during_sim ? " (simulated)" : ""}, saved ${new Date(r.created_at).toLocaleString("en-GB", { timeZone: "Asia/Karachi" })}`).join("\n") : "No checkpoints saved.";
      if (what === "save") { const r = await saveCheckpoint(String(a?.name ?? "").trim() || suggestName(null, null), a?.note ? String(a.note) : null); return `Checkpoint “${r.name}” saved.`; }
      if (what === "delete") { const c = find(a?.name); await deleteCheckpoint(c.id); return `Checkpoint “${c.name}” deleted.`; }
      if (what === "load") {
        const c = find(a?.name);
        const mode = a?.as === "real" ? "real" : "sim";
        if (mode === "real" && !ctx.fullAdmin) throw new Error("Only admins can load a checkpoint for real; load it as a rehearsal (as=sim).");
        const r = await loadCheckpoint(c.id, mode);
        return mode === "real" ? `Loaded “${c.name}” for real. The event as it was is saved as “Before loading ${c.name}” (Undo loads it).` : `Loaded “${c.name}” into ${r.started_sim ? "a new simulation" : "the simulation"}: End simulation puts today's event back.`;
      }
      throw new Error(`Unknown: ${what}`);
    },
  }];
}
