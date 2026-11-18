// Casting: who casts each series (table series_casters, migration 0053). Casters set it up at
// /casting (pages/Casting.tsx); crew and admins can too. Names are public through the view
// series_casters_named (the schedule, the caster names overlay when a series goes on air).
//
// Conflicts, worked out here from the published teams: a caster who plays in that series can't
// cast it; one who plays the series right before or after is warned (no time to get to the desk).

import { useEffect, useState } from "react";
import { supabase } from "./auth";
import { readFailed } from "./net";
import { sideTeam, type Series } from "./series";
import type { PublishedTeam } from "./publishedTeams";
import { offerUndo } from "./undo";

export type CasterRow = { series_id: string; user_id: string; position: number; name: string; avatar_url: string | null };
export type Person = { id: string; name: string; avatar_url: string | null };

/** Every series' casters, live (public). */
export function useSeriesCasters() {
  const [rows, setRows] = useState<CasterRow[] | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => supabase.from("series_casters_named").select("*").order("position").then(({ data }) => { if (alive && data) setRows(data as CasterRow[]); });
    load();
    const ch = supabase.channel("series_casters-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "*", schema: "public", table: "series_casters" }, load)
      .subscribe((s) => s === "SUBSCRIBED" && load());
    return () => { alive = false; supabase.removeChannel(ch); };
  }, []);
  return rows;
}

/** Whether this person is put on at least one series as a caster (they get the phone remote). */
export function useOnCastingDesk(userId: string | undefined) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!userId) return;
    const load = () => supabase.from("series_casters").select("series_id").eq("user_id", userId).limit(1).then(({ data, error }) => { if (!readFailed(error, load)) setOn(!!data?.length); });
    load();
  }, [userId]);
  return on;
}

/** Everyone who has signed in, to pick casters from (casting manager, crew and admins only). */
export function useCasterPeople() {
  const [people, setPeople] = useState<Person[] | null>(null);
  useEffect(() => {
    const load = () => supabase.rpc("caster_people").then(({ data, error }) => { if (!readFailed(error, load)) setPeople((data as Person[] | null) ?? []); });
    load();
  }, []);
  return people;
}

/** The casters of one series, in order. */
export const castersOf = (rows: CasterRow[] | null | undefined, seriesId: string) =>
  (rows ?? []).filter((r) => r.series_id === seriesId).sort((a, b) => a.position - b.position);

export async function addCaster(series: Series, person: Person, rows: CasterRow[]) {
  const position = Math.max(-1, ...castersOf(rows, series.id).map((r) => r.position)) + 1;
  const { error } = await supabase.from("series_casters").insert({ series_id: series.id, user_id: person.id, position });
  if (error) throw new Error(error.message);
  offerUndo(`${person.name} casts ${series.code}`, () => supabase.from("series_casters").delete().eq("series_id", series.id).eq("user_id", person.id));
}

export async function removeCaster(series: Series, row: CasterRow) {
  const { error } = await supabase.from("series_casters").delete().eq("series_id", series.id).eq("user_id", row.user_id);
  if (error) throw new Error(error.message);
  offerUndo(`${row.name} off ${series.code}`, () => supabase.from("series_casters").insert({ series_id: series.id, user_id: row.user_id, position: row.position }));
}

/** The teams playing a series (a seed counts once it has resolved to a team). */
function playersOf(s: Series, all: Series[], teams: PublishedTeam[]) {
  const ids = new Set<string>();
  for (const side of ["a", "b"] as const) {
    const t = sideTeam(s, side, all, teams.length);
    if (t !== null) for (const p of teams[t]?.players ?? []) ids.add(p.user_id);
  }
  return ids;
}

/** Series in running order (start time, then their order in the list). */
export const runOrder = (all: Series[]) =>
  [...all].sort((a, b) => (a.starts_at && b.starts_at ? Date.parse(a.starts_at) - Date.parse(b.starts_at) : 0) || a.position - b.position);

/** Two series count as back to back when the second starts within this long of the first (or times aren't set). */
const ADJACENT_MS = 4 * 60 * 60_000;

export type Conflict = { level: "plays" | "near"; text: string };

/** Why a person shouldn't (plays in it) or might not want to (plays right before or after) cast a series. */
export function conflictFor(userId: string, s: Series, all: Series[], teams: PublishedTeam[]): Conflict | null {
  if (playersOf(s, all, teams).has(userId)) return { level: "plays", text: `Plays in ${s.code}` };
  const order = runOrder(all);
  const i = order.findIndex((x) => x.id === s.id);
  const near = (o: Series | undefined) => {
    if (!o) return false;
    if (o.starts_at && s.starts_at && Math.abs(Date.parse(o.starts_at) - Date.parse(s.starts_at)) > ADJACENT_MS) return false;
    return playersOf(o, all, teams).has(userId);
  };
  const before = order[i - 1], after = order[i + 1];
  if (near(before)) return { level: "near", text: `Plays ${before!.code} right before` };
  if (near(after)) return { level: "near", text: `Plays ${after!.code} right after` };
  return null;
}
