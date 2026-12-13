// The broadcast crew's notes on a game (table game_notes, migration 0098): the unique strategy that changed the game, or anything
// exceptional, in up to 4 short lines with a few tags. The crew and admins write them in the Game log or through Copilot.
// Public once the game has a result; the AI scouting briefs (server/intel.ts) use them from then on.

import { useEffect, useState } from "react";
import { supabase } from "./auth";
import { readFailed } from "./net";
import { offerUndo } from "./undo";

export type GameNote = { id: string; series_id: string; game: number; body: string; tags: string[]; author: string | null; author_name: string | null; created_at: string; updated_at?: string };

export const NOTE_LINES = 4, NOTE_CHARS = 320;
/** quick tags: what made the game */
export const NOTE_TAGS = ["Unique strat", "Turning point", "Comeback", "Stand-out play", "Big mistake", "Surprise civ use"];
/** what to write, for the box's placeholder and Copilot */
export const NOTE_HINT = "The unique strat that changed the game, or anything exceptional. Names and when it happened.";

/** The note as it'll be saved, or why it can't be. */
export function checkNote(body: string): { ok: true; body: string } | { ok: false; why: string } {
  const b = body.replace(/\r/g, "").split("\n").map((l) => l.trimEnd()).join("\n").trim();
  if (b.length < 3) return { ok: false, why: "Write a line first." };
  if (b.split("\n").length > NOTE_LINES) return { ok: false, why: `${NOTE_LINES} lines at most.` };
  if (b.length > NOTE_CHARS) return { ok: false, why: `${NOTE_CHARS} characters at most (${b.length} now).` };
  return { ok: true, body: b };
}

/** One set's notes (every game), live. The crew see them all; others once that game has a result. */
export function useGameNotes(seriesId: string | null) {
  const [rows, setRows] = useState<GameNote[] | null>(null);
  useEffect(() => {
    if (!seriesId) { setRows(null); return; }
    let alive = true;
    const load = () => supabase.from("game_notes").select("*").eq("series_id", seriesId).order("game").order("created_at")
      .then(({ data, error }) => { if (readFailed(error, load)) return; if (alive) setRows((data ?? []) as GameNote[]); });
    load();
    const ch = supabase.channel(`notes-${seriesId}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "game_notes", filter: `series_id=eq.${seriesId}` }, load)
      .subscribe((s) => s === "SUBSCRIBED" && load());
    return () => { alive = false; supabase.removeChannel(ch); };
  }, [seriesId]);
  return rows;
}

const tagsOf = (t: unknown) => (Array.isArray(t) ? t.map(String).filter((x) => NOTE_TAGS.includes(x)).slice(0, 4) : []);

/** Add a note (Undo removes it). */
export async function addNote(seriesId: string, game: number, body: string, tags: string[], label: string) {
  const c = checkNote(body);
  if (!c.ok) throw new Error(c.why);
  const { data, error } = await supabase.from("game_notes").insert({ series_id: seriesId, game, body: c.body, tags: tagsOf(tags) }).select("id").single();
  if (error) throw new Error(error.message);
  offerUndo(`Note on ${label} G${game}`, async () => { await supabase.from("game_notes").delete().eq("id", data.id); });
  return data.id as string;
}

/** Change a note (Undo puts the old words back). */
export async function editNote(n: GameNote, body: string, tags: string[], label: string) {
  const c = checkNote(body);
  if (!c.ok) throw new Error(c.why);
  const { error } = await supabase.from("game_notes").update({ body: c.body, tags: tagsOf(tags) }).eq("id", n.id);
  if (error) throw new Error(error.message);
  offerUndo(`Edited note on ${label} G${n.game}`, async () => { await supabase.from("game_notes").update({ body: n.body, tags: n.tags }).eq("id", n.id); });
}

/** Remove a note (Undo writes it again). */
export async function removeNote(n: GameNote, label: string) {
  const { error } = await supabase.from("game_notes").delete().eq("id", n.id);
  if (error) throw new Error(error.message);
  offerUndo(`Removed note on ${label} G${n.game}`, async () => { await supabase.from("game_notes").insert({ series_id: n.series_id, game: n.game, body: n.body, tags: n.tags }); });
}

// ---------------------------------------------------------------- Copilot

async function setByCode(code: unknown) {
  const c = String(code ?? "").trim().toUpperCase();
  const { data } = await supabase.from("series").select("id, code").eq("code", c).maybeSingle();
  if (!data) throw new Error(`No set ${c || "given"}.`);
  return data as { id: string; code: string };
}

/** Copilot: read a set's crew notes (safe), add one (asks Allow first). */
export function noteActions(): import("./actions").BroadcastAction[] {
  return [
    {
      id: "notes.read", label: "Crew game notes", risk: "safe",
      description: "The broadcast crew's notes on a set's games (series = M1…M15, GF, SHOW): the unique strat that changed each game or anything exceptional, up to 4 lines each, with tags and who wrote them. Public, and used by the AI scouting briefs, once the game has a result.",
      params: [{ name: "series", type: "string", description: "Set code" }],
      run: async (a) => {
        const s = await setByCode(a?.series);
        const { data } = await supabase.from("game_notes").select("game, body, tags, author_name").eq("series_id", s.id).order("game").order("created_at");
        const rows = (data ?? []) as Pick<GameNote, "game" | "body" | "tags" | "author_name">[];
        return rows.length ? rows.map((n) => `G${n.game} (${n.author_name ?? "?"}${n.tags.length ? `; ${n.tags.join(", ")}` : ""}): ${n.body.replace(/\n/g, " / ")}`).join("\n") : `No notes on ${s.code} yet.`;
      },
    },
    {
      id: "notes.add", label: "Add a crew note to a game", risk: "sensitive",
      description: `Write the crew's note on one game: the unique strat that changed it or anything exceptional, in up to ${NOTE_LINES} short lines (${NOTE_CHARS} characters). Keep the person's words; fix only spelling. Tags (optional, up to 4): ${NOTE_TAGS.join(", ")}. It's saved under the person's name and can be undone.`,
      params: [
        { name: "series", type: "string", description: "Set code (M1…M15, GF, SHOW)" },
        { name: "game", type: "number", description: "Game number", min: 1, max: 7 },
        { name: "note", type: "string", description: `The note, up to ${NOTE_LINES} lines` },
        { name: "tags", type: "string", description: "Comma-separated tags from the list", optional: true },
      ],
      preview: (a) => `${String(a.series ?? "").toUpperCase()} G${a.game}: "${String(a.note ?? "")}"${a.tags ? ` [${a.tags}]` : ""}`,
      run: async (a) => {
        const s = await setByCode(a?.series);
        const tags = String(a?.tags ?? "").split(",").map((t) => t.trim()).map((t) => NOTE_TAGS.find((x) => x.toLowerCase() === t.toLowerCase()) ?? "").filter(Boolean);
        await addNote(s.id, Number(a?.game), String(a?.note ?? ""), tags, s.code);
        return `Saved the note on ${s.code} G${a?.game}.`;
      },
    },
  ];
}

/** Every note the viewer may read (the cabin screens: only games with a result), live. */
export function useAllGameNotes() {
  const [rows, setRows] = useState<GameNote[]>([]);
  useEffect(() => {
    let alive = true;
    const load = () => supabase.from("game_notes").select("*").order("created_at")
      .then(({ data, error }) => { if (readFailed(error, load)) return; if (alive) setRows((data ?? []) as GameNote[]); });
    load();
    const ch = supabase.channel(`notes-all-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "game_notes" }, load)
      .subscribe((s) => s === "SUBSCRIBED" && load());
    return () => { alive = false; supabase.removeChannel(ch); };
  }, []);
  return rows;
}
