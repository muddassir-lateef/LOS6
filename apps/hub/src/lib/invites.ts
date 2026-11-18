// Invite links (table invites, migration 0062). An admin makes a link for a role in Dashboard → Users
// and sends it; whoever opens it signs in with Discord and gets the role at once.
//
//   {site}/?invite=CODE   the link. The code is kept on this browser (localStorage) through the Discord
//                         sign-in, then redeemed (App.tsx useInvite) and forgotten.

import { useCallback, useEffect, useState } from "react";
import { supabase, type Role } from "./auth";
import { readFailed } from "./net";
import { SITE_URL } from "./site";
import { offerUndo } from "./undo";

export type InviteRole = Exclude<Role, "spectator">;
export type Invite = { code: string; role: InviteRole; note: string | null; created_at: string; expires_at: string; used_by: string | null; used_at: string | null; created_by: string | null };

export const INVITE_ROLE: Record<InviteRole, string> = { caster: "Casting manager", crew: "Broadcast crew", admin: "Admin" };
export const INVITE_HOURS = 48;

const KEY = "los6.invite";

/** The invite link for a code (this site's address, so a link made on a preview works there). */
export const inviteUrl = (code: string) => `${SITE_URL}/?invite=${code}`;

/** An invite code in the address (?invite=…) is kept until sign-in, and taken out of the address. */
export function takeInviteFromUrl() {
  try {
    const u = new URL(location.href);
    const code = u.searchParams.get("invite");
    if (!code) return;
    if (/^[\w-]{16,64}$/.test(code)) localStorage.setItem(KEY, code);
    u.searchParams.delete("invite");
    history.replaceState(null, "", u.pathname + u.search + u.hash);
  } catch {}
}
export const pendingInvite = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
export const forgetInvite = () => { try { localStorage.removeItem(KEY); } catch {} };

/** Before sign-in: which role the waiting invite is for, and whether it still works. */
export function useInviteInfo(code: string | null) {
  const [info, setInfo] = useState<{ role: InviteRole | null; status: "ok" | "used" | "expired" | "unknown" } | null>(null);
  useEffect(() => {
    if (!code) return;
    supabase.rpc("invite_info", { p_code: code }).then(({ data }) => {
      const r = (data as { role: string; status: string }[] | null)?.[0];
      if (r) setInfo({ role: (r.role || null) as InviteRole | null, status: r.status as "ok" });
    });
  }, [code]);
  return info;
}

/** Applies the waiting invite to the signed-in person. Resolves with their role, or throws the reason it can't. */
export async function redeemInvite(code: string): Promise<Role> {
  const { data, error } = await supabase.rpc("redeem_invite", { p_code: code });
  if (error) throw new Error(error.message);
  return data as Role;
}

/** A new random code: 20 characters, URL-safe. */
const newCode = () => {
  const b = crypto.getRandomValues(new Uint8Array(15));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_");
};

/** Makes an invite link (admins). Undo cancels it. */
export async function makeInvite(role: InviteRole, note: string | null, hours = INVITE_HOURS): Promise<Invite> {
  const code = newCode();
  const { data, error } = await supabase.from("invites")
    .insert({ code, role, note: note?.trim().slice(0, 80) || null, expires_at: new Date(Date.now() + hours * 3600_000).toISOString() })
    .select("*").single();
  if (error) throw new Error(error.message);
  offerUndo(`Invite link for ${note?.trim() || INVITE_ROLE[role].toLowerCase()} made`, () => supabase.from("invites").delete().eq("code", code));
  return data as Invite;
}

/** Cancels an unused invite link. Undo brings it back. */
export async function cancelInvite(inv: Invite) {
  const { error } = await supabase.from("invites").delete().eq("code", inv.code);
  if (error) throw new Error(error.message);
  const { code, role, note, created_at, expires_at } = inv;
  offerUndo(`Invite link for ${note || INVITE_ROLE[role].toLowerCase()} cancelled`, () => supabase.from("invites").insert({ code, role, note, created_at, expires_at }));
}

/** The invite links of the last two weeks, newest first (admins). */
export function useInvites() {
  const [rows, setRows] = useState<Invite[] | null>(null);
  const load = useCallback(() => {
    const since = new Date(Date.now() - 14 * 864e5).toISOString();
    supabase.from("invites").select("*").gte("created_at", since).order("created_at", { ascending: false })
      .then(({ data, error }) => { if (!readFailed(error, load)) setRows((data as Invite[]) ?? []); });
  }, []);
  useEffect(() => {
    load();
    const ch = supabase.channel("invites-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "*", schema: "public", table: "invites" }, load)
      .subscribe((s) => s === "SUBSCRIBED" && load());
    return () => { supabase.removeChannel(ch); };
  }, [load]);
  return { rows, reload: load };
}

export const inviteState = (i: Invite) => (i.used_by ? "used" : new Date(i.expires_at) < new Date() ? "expired" : "open");
