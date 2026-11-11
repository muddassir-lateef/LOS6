import { useEffect, useState } from "react";
import { supabase } from "./auth";

export type PublishedTeam = { name: string; color: string; players: { user_id: string; name: string; avatar: string | null }[] };

/** The teams an admin published from the team builder (live), or null if none. */
export function usePublishedTeams() {
  const [teams, setTeams] = useState<PublishedTeam[] | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      supabase.from("published_teams").select("data").eq("id", 1).maybeSingle().then(({ data }) => {
        if (alive) setTeams(((data?.data as { teams?: PublishedTeam[] } | null)?.teams) ?? null);
      });
    load();
    const ch = supabase.channel("published_teams-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "published_teams" }, load)
      .subscribe();
    return () => { alive = false; supabase.removeChannel(ch); };
  }, []);
  return teams;
}
