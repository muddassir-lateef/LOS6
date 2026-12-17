// Each main team's captain (migration 0074, table team_captains): the team's index in the published
// teams → the captain's user id. Anyone can read it (Crowd scouting, overlays); the crew sets it (Copilot).

import { useEffect, useState } from "react";
import type { BroadcastAction } from "./actions";
import { supabase } from "./auth";
import { readFailed } from "./net";
import type { PublishedTeam } from "./publishedTeams";
import { offerUndo } from "./undo";

export type Captains = Map<number, string>;

/** team index → captain's user id, live. */
export function useCaptains(): Captains | null {
  const [m, setM] = useState<Captains | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => supabase.from("team_captains").select("team, user_id").then(({ data, error }) => {
      if (readFailed(error, load) || !alive) return;
      setM(new Map((data ?? []).map((r: { team: number; user_id: string }) => [r.team, r.user_id])));
    });
    const ch = supabase.channel("team-captains-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "*", schema: "public", table: "team_captains" }, load)
      .subscribe((s) => s === "SUBSCRIBED" && load());
    return () => { alive = false; supabase.removeChannel(ch); };
  }, []);
  return m;
}

/** team index → { captain, second best } user ids, live: the seat order in the cabins (lib/seats.ts). */
export type TeamLeads = Map<number, { captain: string; second: string | null }>;
export function useTeamLeads(): TeamLeads | null {
  const [m, setM] = useState<TeamLeads | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => supabase.from("team_captains").select("team, user_id, second_id").then(({ data, error }) => {
      if (readFailed(error, load) || !alive) return;
      setM(new Map((data ?? []).map((r: { team: number; user_id: string; second_id: string | null }) => [r.team, { captain: r.user_id, second: r.second_id }])));
    });
    const ch = supabase.channel("team-leads-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "*", schema: "public", table: "team_captains" }, load)
      .subscribe((s) => s === "SUBSCRIBED" && load());
    return () => { alive = false; supabase.removeChannel(ch); };
  }, []);
  return m;
}

/** The team's second best player (the wall-cam side seat); the team needs a captain first. */
export async function setSecond(team: number, userId: string | null) {
  const { data, error } = await supabase.from("team_captains").update({ second_id: userId, updated_at: new Date().toISOString() }).eq("team", team).select("team");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Set the team's captain first.");
}

export async function setCaptain(team: number, userId: string | null, me: string | null) {
  const { error } = userId
    ? await supabase.from("team_captains").upsert({ team, user_id: userId, updated_at: new Date().toISOString(), updated_by: me })
    : await supabase.from("team_captains").delete().eq("team", team);
  if (error) throw new Error(error.message);
}

/** Copilot: who captains each team, and change one (Allow first; Undo puts it back). */
export function captainActions(teams: PublishedTeam[], captains: Captains | null, me: string | null, leads: TeamLeads | null = null): BroadcastAction[] {
  const nameOf = (t: number, id?: string | null) => teams[t]?.players.find((p) => p.user_id === id)?.name ?? null;
  return [
    { id: "captains.read", label: "Team captains", risk: "safe",
      description: "Each team's captain (its best player: the middle seat in the cabin; Crowd scouting uses them for its team pages and banter) and second best (the seat on the wall-cam side). Read-only.",
      run: async () => teams.map((t, i) => `${i}. ${t.name}: captain ${nameOf(i, captains?.get(i)) ?? "not set"}, second best ${nameOf(i, leads?.get(i)?.second) ?? "not set"}`).join("\n") || "No published teams." } as BroadcastAction,
    { id: "captains.second", label: "Set a team's second best player", risk: "sensitive",
      description: "The team's second best player sits on the wall-cam side of the cabin (the captain in the middle, the third on the far side); the seat names on stream follow it. team: the team's number from captains.read. player: their name as in the team.",
      params: [{ name: "team", type: "number", description: "The team's number (0-based)" }, { name: "player", type: "string", description: "The player's name, one of that team's players (not the captain)" }],
      preview: (a) => `${teams[Number(a?.team)]?.name ?? "That team"}'s second best becomes ${a?.player}.`,
      run: async (a) => {
        const t = Number(a?.team);
        const p = teams[t]?.players.find((x) => x.name.toLowerCase() === String(a?.player ?? "").trim().toLowerCase());
        if (!teams[t]) throw new Error("No such team.");
        if (!p) throw new Error(`${a?.player} isn't in ${teams[t].name}: ${teams[t].players.map((x) => x.name).join(", ")}.`);
        if (p.user_id === captains?.get(t)) throw new Error(`${p.name} is the captain.`);
        const before = leads?.get(t)?.second ?? null;
        await setSecond(t, p.user_id);
        offerUndo(`${teams[t].name}'s second best: ${p.name}`, () => { void setSecond(t, before); });
        return `${teams[t].name}'s second best is now ${p.name}.`;
      } } as BroadcastAction,
    { id: "captains.set", label: "Set a team's captain", risk: "sensitive",
      description: "Make one of a team's own players its captain. team: the team's number from captains.read (0 = the first). player: their name as in the team.",
      params: [{ name: "team", type: "number", description: "The team's number (0-based)" }, { name: "player", type: "string", description: "The player's name, one of that team's players" }],
      preview: (a) => `${teams[Number(a?.team)]?.name ?? "That team"}'s captain becomes ${a?.player}.`,
      run: async (a) => {
        const t = Number(a?.team);
        const p = teams[t]?.players.find((x) => x.name.toLowerCase() === String(a?.player ?? "").trim().toLowerCase());
        if (!teams[t]) throw new Error("No such team.");
        if (!p) throw new Error(`${a?.player} isn't in ${teams[t].name}: ${teams[t].players.map((x) => x.name).join(", ")}.`);
        const before = captains?.get(t) ?? null;
        await setCaptain(t, p.user_id, me);
        offerUndo(`${teams[t].name}'s captain: ${p.name}`, () => { void setCaptain(t, before, me); });
        return `${teams[t].name}'s captain is now ${p.name}.`;
      } } as BroadcastAction,
  ];
}
