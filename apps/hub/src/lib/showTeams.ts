// The show match's two teams (table show_teams, migration 0063): four signed-up spectators each,
// picked in Dashboard → Show match. Same shape as a published team, plus the captain (who opens the
// captains' draft). In a series they are teams 100 and 101 (SHOW_BASE), next to the tournament's 0-5,
// so standings and team lists never see them; teamAt() (lib/series.ts) looks either kind up.
//
// One shared copy for the whole page (a store), kept live by realtime: every hook and teamAt() read it.

import { useSyncExternalStore } from "react";
import { supabase } from "./auth";
import { readFailed } from "./net";
import type { PublishedTeam } from "./publishedTeams";
import { offerUndo } from "./undo";

export const SHOW_BASE = 100;
/** Players per show team (a 4v4). */
export const SHOW_SIZE = 4;
export type ShowTeam = PublishedTeam & { captain?: string | null };

export const SHOW_DEFAULT: ShowTeam[] = [
  { name: "Show team 1", color: "#0ea5e9", captain: null, players: [] },
  { name: "Show team 2", color: "#f59e0b", captain: null, players: [] },
];

let current: ShowTeam[] = SHOW_DEFAULT;
let started = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function start() {
  if (started || typeof window === "undefined") return;
  started = true;
  const load = () => supabase.from("show_teams").select("data").eq("id", 1).maybeSingle().then(({ data, error }) => {
    if (readFailed(error, load)) return;
    const t = (data?.data as { teams?: ShowTeam[] } | null)?.teams;
    current = t?.length === 2 ? t : SHOW_DEFAULT;
    emit();
  });
  load();
  supabase.channel("show_teams-" + Math.random().toString(36).slice(2))
    .on("postgres_changes", { event: "*", schema: "public", table: "show_teams" }, load)
    .subscribe((s) => s === "SUBSCRIBED" && load());
}

const subscribe = (l: () => void) => { start(); listeners.add(l); return () => { listeners.delete(l); }; };

/** The two show teams, live. */
export function useShowTeams(): ShowTeam[] {
  return useSyncExternalStore(subscribe, () => current, () => current);
}

/** Show team 100 or 101 (null for any other number). */
export const showTeam = (i: number): ShowTeam | null => (i >= SHOW_BASE ? current[i - SHOW_BASE] ?? null : null);
/** The latest copy, outside React (actions, Copilot). */
export const showTeamsNow = () => current;

/** Saves both show teams (crew and admins). Undo puts the previous ones back. */
export async function saveShowTeams(next: ShowTeam[], what = "Show teams changed") {
  const was = current;
  const clean = next.map((t) => ({
    name: t.name.trim().slice(0, 40) || "Show team",
    color: t.color,
    captain: t.players.some((p) => p.user_id === t.captain) ? t.captain : t.players[0]?.user_id ?? null,
    players: t.players.slice(0, SHOW_SIZE),
  }));
  const { error } = await supabase.from("show_teams").update({ data: { teams: clean }, updated_at: new Date().toISOString() }).eq("id", 1);
  if (error) throw new Error(error.message);
  current = clean; emit();
  offerUndo(what, async () => {
    await supabase.from("show_teams").update({ data: { teams: was }, updated_at: new Date().toISOString() }).eq("id", 1);
    current = was; emit();
  });
}
