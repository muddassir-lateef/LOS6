// The Team room's private side (migration 0092, table team_notes): only the team's own players can read or write
// it (the database checks; the crew and Copilot can't). Live, so teammates see each other's edits.
//   myTeamIndex()      which published team a user is in (0-5), or null
//   useTeamNotes()     every note of a team, live, and save(kind, key, body)
// Bodies:
//   opponent (key = their team index): { tags: string[]; danger: string | null; text: string }
//   plan     (key = series id):        { games: { [game]: { map?: string; civs: { [player]: { civ?: string; pos?: "flank" | "pocket" } } } }; text: string }

import { useCallback, useEffect, useState } from "react";
import { supabase } from "./auth";
import { readFailed } from "./net";
import type { PublishedTeam } from "./publishedTeams";

export type OpponentNote = { tags?: string[]; danger?: string | null; text?: string };
export type PlanGame = { map?: string; civs?: Record<string, { civ?: string; pos?: "flank" | "pocket" }> };
export type PlanNote = { games?: Record<string, PlanGame>; text?: string };
type Kind = "opponent" | "plan" | "general";
type Row = { team: number; kind: Kind; key: string; body: Record<string, unknown>; updated_at: string; updated_by: string | null };

/** Quick tags for an opponent's style: tap instead of typing. */
export const STYLE_TAGS = ["Early rush", "Tower rush", "Fast Castle", "Boom", "Archers", "Cavalry", "Cav archers", "Infantry", "Monks", "Siege push", "Walls up", "Strong late game", "Weak late game", "Slow in fights"];

export const myTeamIndex = (teams: PublishedTeam[] | null, userId: string | null | undefined) =>
  !teams || !userId ? null : (() => { const i = teams.findIndex((t) => t.players.some((p) => p.user_id === userId)); return i >= 0 ? i : null; })();

export function useTeamNotes(team: number | null) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const load = useCallback(() => {
    if (team === null) return;
    supabase.from("team_notes").select("*").eq("team", team).then(({ data, error }) => { if (readFailed(error, load)) return; setRows((data ?? []) as Row[]); });
  }, [team]);
  useEffect(() => {
    if (team === null) { setRows(null); return; }
    load();
    const ch = supabase.channel("team-notes-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "*", schema: "public", table: "team_notes", filter: `team=eq.${team}` }, load)
      .subscribe((s) => s === "SUBSCRIBED" && load());
    return () => { supabase.removeChannel(ch); };
  }, [team, load]);
  const get = <T,>(kind: Kind, key: string) => (rows?.find((r) => r.kind === kind && r.key === key)?.body ?? {}) as T;
  /** Saves a note (whole body). Throws with the database's words if it's refused. */
  const save = async (kind: Kind, key: string, body: object) => {
    if (team === null) return;
    const { data: { user } } = await supabase.auth.getUser();
    setRows((rs) => [...(rs ?? []).filter((r) => !(r.kind === kind && r.key === key)), { team, kind, key, body: body as Record<string, unknown>, updated_at: new Date().toISOString(), updated_by: user?.id ?? null }]);
    const { error } = await supabase.from("team_notes").upsert({ team, kind, key, body, updated_at: new Date().toISOString(), updated_by: user?.id });
    if (error) { load(); throw new Error(error.message); }
  };
  return { rows, get, save, loaded: rows !== null };
}
