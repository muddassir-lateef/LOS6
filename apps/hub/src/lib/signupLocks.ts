// Sign-up locks (migration 0056): admins close player sign-ups and spectator sign-ups separately.
// The database refuses a new sign-up (or a switch) of a locked kind; the form explains it and lists
// the admins to ask to reopen.

import { useEffect, useState } from "react";
import { supabase } from "./auth";
import { readFailed } from "./net";
import { offerUndo } from "./undo";

export type SignupLocks = { players: boolean; spectators: boolean };

export function useSignupLocks() {
  const [locks, setLocks] = useState<SignupLocks | null>(null);
  useEffect(() => {
    const load = () => supabase.from("signup_locks").select("players, spectators").eq("id", 1).maybeSingle()
      .then(({ data, error }) => { if (!readFailed(error, load)) setLocks((data as SignupLocks | null) ?? { players: false, spectators: false }); });
    load();
    const ch = supabase.channel("signup_locks-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "*", schema: "public", table: "signup_locks" }, load)
      .subscribe((s) => s === "SUBSCRIBED" && load());
    return () => { supabase.removeChannel(ch); };
  }, []);
  return locks;
}

/** The admins' names, for "ask them to reopen". */
export function useSignupAdmins(on: boolean) {
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => {
    if (!on) return;
    supabase.rpc("signup_admins").then(({ data }) => setNames(((data as { name: string }[] | null) ?? []).map((r) => r.name)));
  }, [on]);
  return names;
}

const KIND = { players: "Player", spectators: "Spectator" } as const;
/** Admins: lock or unlock one kind of sign-up (with undo). */
export async function setSignupLock(kind: keyof SignupLocks, on: boolean, me: string | null) {
  const { error } = await supabase.from("signup_locks").update({ [kind]: on, updated_at: new Date().toISOString(), updated_by: me }).eq("id", 1);
  if (error) throw new Error(error.message);
  offerUndo(`${KIND[kind]} sign-ups ${on ? "closed" : "reopened"}`, () => supabase.from("signup_locks").update({ [kind]: !on }).eq("id", 1));
}

/** A friendly message for the database's "SIGNUPS_CLOSED:player" refusal (null if it's something else). */
export function closedMessage(err: string, admins: string[]) {
  const m = err.match(/SIGNUPS_CLOSED:(player|spectator)/);
  if (!m) return null;
  const who = admins.length ? admins.join(", ") : "an admin";
  return `${m[1] === "player" ? "Player" : "Spectator"} sign-ups are closed right now. Ask ${who} to reopen them.`;
}
