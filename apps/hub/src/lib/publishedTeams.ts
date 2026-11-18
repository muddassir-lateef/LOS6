import { useEffect, useState } from "react";
import { supabase } from "./auth";
import { readFailed } from "./net";
import { useShowTeams } from "./showTeams";

/** photo: their cut-out (lib/people.ts); avatar: the Discord picture. name = Known as. */
export type PublishedTeam = { name: string; color: string; players: { user_id: string; name: string; avatar: string | null; photo?: string | null }[] };

/** The teams an admin published from the team builder (live), or null if none. */
export function usePublishedTeams() {
  useShowTeams(); // the show match's teams (100, 101) are looked up alongside: re-render when they change
  const [teams, setTeams] = useState<PublishedTeam[] | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      supabase.from("published_teams").select("data").eq("id", 1).maybeSingle().then(({ data, error }) => {
        if (readFailed(error, load)) return;
        if (alive) setTeams(((data?.data as { teams?: PublishedTeam[] } | null)?.teams) ?? null);
      });
    load();
    const ch = supabase.channel("published_teams-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "published_teams" }, load)
      .subscribe((s) => s === "SUBSCRIBED" && load()); // and after a dropped connection: catch up
    return () => { alive = false; supabase.removeChannel(ch); };
  }, []);
  return teams;
}

// ---- Team lock (admin actions; the database enforces it, see migration 0028) ----
// Agent-ready: named actions. Locking is safe; unlocking is sensitive (confirm first).

/** Locks the published teams as official: no edits, republishing or unpublishing until unlocked. */
export async function lockTeams(by: string | null) {
  const { error } = await supabase.from("published_teams").update({ locked_at: new Date().toISOString(), locked_by: by }).eq("id", 1);
  if (error) throw new Error(error.message);
}
/** Unlocks the teams so admins can change and republish them. Sensitive. */
export async function unlockTeams() {
  const { error } = await supabase.from("published_teams").update({ locked_at: null, locked_by: null }).eq("id", 1);
  if (error) throw new Error(error.message);
}
