// QR sign-in (migration 0087, server/loginPass.ts). An admin makes a one-use QR for a spectator (Users →
// Sign-in QR); the spectator scans it and is signed in to their own account on that phone, no Discord.
//   makeLoginPass()     admin: a new QR (their older unused one is cancelled); the link is shown once
//   useLoginPasses()    admin: the recent QRs, live (open / used / ran out / cancelled)
//   useLoginPassOn()    admin: the master switch
//   revokeLoginPass(), revokeAllLoginPasses(), setLoginPassOn(), signOutEverywhere(), sessionsOf()
//   redeemLoginPass()   the phone: the QR's secret → a session

import { useEffect, useState } from "react";
import { supabase } from "./auth";
import { SITE_URL } from "./site";

export type LoginPass = { id: string; user_id: string; created_by: string | null; created_at: string; expires_at: string; used_at: string | null; used_info: string | null; revoked_at: string | null };
export type PassState = "open" | "used" | "expired" | "cancelled";
export const passState = (p: LoginPass, now = Date.now()): PassState =>
  p.used_at ? "used" : p.revoked_at ? "cancelled" : Date.parse(p.expires_at) <= now ? "expired" : "open";

const rpc = async <T,>(fn: string, args?: Record<string, unknown>) => {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
};

/** The address in the QR: the secret goes after #, so it never reaches a server log. */
export const loginPassUrl = (token: string) => `${SITE_URL}/qr#${token}`;

export const makeLoginPass = (userId: string, minutes = 10) => rpc<{ id: string; token: string; expires_at: string }>("login_pass_create", { p_user: userId, p_minutes: minutes });
export const revokeLoginPass = (id: string) => rpc<void>("login_pass_revoke", { p_id: id });
export const revokeAllLoginPasses = () => rpc<number>("login_pass_revoke_all");
export const setLoginPassOn = (on: boolean) => rpc<void>("login_pass_set_enabled", { p_on: on });
export const signOutEverywhere = (userId: string) => rpc<{ sessions: number }>("admin_sign_out", { p_user: userId });
export const sessionsOf = (userId: string) => rpc<number | null>("admin_sessions", { p_user: userId });

/** The last 2 days of QRs, newest first, live. */
export function useLoginPasses() {
  const [rows, setRows] = useState<LoginPass[] | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => supabase.from("login_passes").select("id, user_id, created_by, created_at, expires_at, used_at, used_info, revoked_at")
      .gte("created_at", new Date(Date.now() - 2 * 86400_000).toISOString()).order("created_at", { ascending: false }).limit(100)
      .then(({ data }) => { if (alive) setRows((data as LoginPass[]) ?? []); });
    const ch = supabase.channel("login-passes-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "*", schema: "public", table: "login_passes" }, load)
      .subscribe((s) => s === "SUBSCRIBED" && load());
    return () => { alive = false; supabase.removeChannel(ch); };
  }, []);
  return rows;
}

/** The master switch (null while loading). */
export function useLoginPassOn() {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => supabase.from("login_pass_state").select("enabled").eq("id", 1).maybeSingle().then(({ data }) => { if (alive) setOn(!!(data as { enabled: boolean } | null)?.enabled); });
    const ch = supabase.channel("login-pass-state-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "*", schema: "public", table: "login_pass_state" }, load)
      .subscribe((s) => s === "SUBSCRIBED" && load());
    return () => { alive = false; supabase.removeChannel(ch); };
  }, []);
  return on;
}

/** The phone: hand the QR's secret to the server, get a one-time sign-in back, and sign in with it. */
export async function redeemLoginPass(token: string) {
  const r = await fetch("/api/login-pass", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
  const body = (await r.json().catch(() => ({}))) as { token_hash?: string; error?: string };
  if (!r.ok || !body.token_hash) throw new Error(body.error ?? "Couldn't sign you in. Ask the admin for a new QR code.");
  const { error } = await supabase.auth.verifyOtp({ type: "email", token_hash: body.token_hash });
  if (error) throw new Error("Couldn't sign you in: " + error.message);
}

/**
 * Copilot (admins only): QR sign-in. status reads the switch and the last two days' QRs; on / off flips the
 * switch; cancel_all cancels every open QR; sign_out ends every session of one person (by name). Making a QR
 * isn't here: it has to be shown on a screen to the person.
 */
export function loginPassActions(fullAdmin: boolean): import("./actions").BroadcastAction[] {
  if (!fullAdmin) return [];
  return [{
    id: "signin.qr", label: "QR sign-in", risk: "sensitive",
    description: "QR sign-in (Users → QR sign-in): one-use QR codes an admin shows a spectator so their phone signs in to their own account without Discord. do=status: the switch and the last two days' QRs (open / used / ran out / cancelled); on / off: the master switch (off = no QR signs anyone in, even ones already shown); cancel_all: cancel every open QR; sign_out: end every session of one person (who = their name), so each device has to sign in again. Making a QR isn't possible here (it's shown on a screen).",
    params: [
      { name: "do", type: "string", description: "What to do", enum: ["status", "on", "off", "cancel_all", "sign_out"] },
      { name: "who", type: "string", description: "sign_out: the person's name or Discord name", optional: true },
    ],
    preview: (a) => (a?.do === "sign_out" ? `Sign ${a?.who ?? "?"} out on every device` : a?.do === "off" ? "Switch QR sign-in off" : a?.do === "on" ? "Switch QR sign-in on" : a?.do === "cancel_all" ? "Cancel every open sign-in QR" : "Read QR sign-in"),
    run: async (a) => {
      const what = String(a?.do ?? "status");
      if (what === "on" || what === "off") { await setLoginPassOn(what === "on"); return `QR sign-in is ${what}.`; }
      if (what === "cancel_all") { const n = await revokeAllLoginPasses(); return `${n} open QR code${n === 1 ? "" : "s"} cancelled.`; }
      if (what === "sign_out") {
        const q = String(a?.who ?? "").trim();
        if (!q) throw new Error("Say who to sign out.");
        const { data } = await supabase.from("profiles").select("id, display_name, nickname, username").or(`display_name.ilike.%${q}%,nickname.ilike.%${q}%,username.ilike.%${q}%`).limit(3);
        const l = (data ?? []) as { id: string; display_name: string | null; nickname: string | null; username: string | null }[];
        if (l.length !== 1) throw new Error(l.length ? `More than one person matches "${q}": ${l.map((p) => p.nickname ?? p.display_name ?? p.username).join(", ")}. Be more exact.` : `Nobody called "${q}".`);
        const r = await signOutEverywhere(l[0].id);
        return `${l[0].nickname ?? l[0].display_name ?? l[0].username} is signed out (${r.sessions} session${r.sessions === 1 ? "" : "s"} ended).`;
      }
      const [{ data: st }, { data: rows }, { data: ppl }] = await Promise.all([
        supabase.from("login_pass_state").select("enabled").eq("id", 1).maybeSingle(),
        supabase.from("login_passes").select("id, user_id, created_by, created_at, expires_at, used_at, used_info, revoked_at").gte("created_at", new Date(Date.now() - 2 * 86400_000).toISOString()).order("created_at", { ascending: false }).limit(30),
        supabase.from("profiles").select("id, display_name, nickname, username"),
      ]);
      const name = (id: string | null) => { const p = (ppl ?? []).find((x: { id: string }) => x.id === id) as { display_name: string | null; nickname: string | null; username: string | null } | undefined; return p ? p.nickname ?? p.display_name ?? p.username ?? "someone" : "someone"; };
      const list = ((rows ?? []) as LoginPass[]).map((p) => `${name(p.user_id)}: ${passState(p)} (made ${new Date(p.created_at).toLocaleTimeString("en-GB", { timeZone: "Asia/Karachi" })} by ${name(p.created_by)})`);
      return `QR sign-in is ${(st as { enabled: boolean } | null)?.enabled ? "ON" : "OFF"}.\n${list.length ? list.join("\n") : "No QR codes in the last two days."}`;
    },
  } as import("./actions").BroadcastAction];
}
