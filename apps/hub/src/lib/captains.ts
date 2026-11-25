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

export async function setCaptain(team: number, userId: string | null, me: string | null) {
  const { error } = userId
    ? await supabase.from("team_captains").upsert({ team, user_id: userId, updated_at: new Date().toISOString(), updated_by: me })
    : await supabase.from("team_captains").delete().eq("team", team);
  if (error) throw new Error(error.message);
}

/** Copilot: who captains each team, and change one (Allow first; Undo puts it back). */
export function captainActions(teams: PublishedTeam[], captains: Captains | null, me: string | null): BroadcastAction[] {
  const nameOf = (t: number, id?: string) => teams[t]?.players.find((p) => p.user_id === id)?.name ?? null;
  return [
    { id: "captains.read", label: "Team captains", risk: "safe",
      description: "Each team's captain (Crowd scouting uses them for its team pages and banter). Read-only.",
      run: async () => teams.map((t, i) => `${i}. ${t.name}: ${nameOf(i, captains?.get(i)) ?? "no captain set"}`).join("\n") || "No published teams." } as BroadcastAction,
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
