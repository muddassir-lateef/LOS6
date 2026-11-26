// LOS6 test suite "qrlogin": QR sign-in (migration 0087, server/loginPass.ts) with throwaway accounts, against
// the dev server's /api/login-pass. Run with: npm run test:ui -- qrlogin   (with `npm run dev` running).
// Checks: only admins make QRs, only for spectators; a QR signs its person in on a "phone" (the session is
// theirs), once; a used, cancelled, run-out or unknown QR, or any QR while QR sign-in is off, signs nobody in;
// one open QR per person; sign out everywhere ends the phone's session. The master switch is put back.
import { readFileSync } from "node:fs";
const P = JSON.parse(process.env.PEOPLE);
const env = Object.fromEntries(readFileSync((process.env.LOS6_ROOT + "/.env"), "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")]));
const SITE = process.env.LOS6_SITE ?? "http://localhost:5173";
let pass = 0, fail = 0;
const ok = (n, c, note = "") => { c ? pass++ : fail++; console.log(`${c ? "PASS" : "FAIL"}  ${n}${note ? "  — " + String(note).slice(0, 300) : ""}`); };
const tok = {};
for (const k of Object.keys(P)) tok[k] = (await (await fetch(`${env.SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ email: P[k].email, password: P[k].password }) })).json()).access_token;
const call = async (who, path, method = "GET", body) => {
  const key = who === "service" ? env.SUPABASE_SECRET_KEY : env.SUPABASE_PUBLISHABLE_KEY;
  const auth = who === "service" ? env.SUPABASE_SECRET_KEY : who ? (tok[who] ?? who) : null;
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, { method, headers: { apikey: key, ...(auth ? { Authorization: `Bearer ${auth}` } : {}), "Content-Type": "application/json", Prefer: "return=representation" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null; } catch { j = t; }
  return { ok: r.ok, status: r.status, data: j, msg: j?.message ?? (r.ok ? "" : t) };
};
const rpc = (who, fn, args = {}) => call(who, `rpc/${fn}`, "POST", args);
/** A phone scans the QR: the server checks it, then the phone turns the answer into a session. */
const scan = async (token) => {
  const r = await fetch(`${SITE}/api/login-pass`, { method: "POST", headers: { "Content-Type": "application/json", "User-Agent": "Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile" }, body: JSON.stringify({ token }) });
  const b = await r.json().catch(() => ({}));
  if (!r.ok || !b.token_hash) return { ok: false, error: b.error ?? r.status };
  const v = await fetch(`${env.SUPABASE_URL}/auth/v1/verify`, { method: "POST", headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ type: "email", token_hash: b.token_hash }) });
  const s = await v.json().catch(() => ({}));
  return { ok: v.ok && !!s.access_token, session: s, error: s.msg ?? s.error_description };
};
const tokenOf = (made) => made.data?.token;

const was = (await call("service", "login_pass_state?id=eq.1")).data[0].enabled;
try {
  if (!was) await call("service", "login_pass_state?id=eq.1", "PATCH", { enabled: true });
  // who may make one
  const deny = await rpc("a", "login_pass_create", { p_user: P.b.id });
  ok("a spectator can't make a QR", !deny.ok && /admin/i.test(deny.msg), deny.msg);
  const staff = await rpc("org", "login_pass_create", { p_user: P.org.id });
  ok("…and nobody makes one for an admin (crew, casting managers and admins use Discord)", !staff.ok && /only for spectators/i.test(staff.msg), staff.msg);
  const peek = await call("a", "login_passes?select=id");
  ok("a spectator sees no QRs", peek.ok && Array.isArray(peek.data) && peek.data.length === 0, JSON.stringify(peek.data));

  // a good one
  const m1 = await rpc("org", "login_pass_create", { p_user: P.a.id, p_minutes: 5 });
  ok("the admin makes a QR for a spectator: a secret, for 5 minutes", m1.ok && /^[0-9a-f]{48}$/.test(tokenOf(m1) ?? "") && Math.abs(Date.parse(m1.data.expires_at) - Date.now() - 5 * 60_000) < 30_000, JSON.stringify(m1.data ?? m1.msg).slice(0, 120));
  const row = (await call("org", `login_passes?id=eq.${m1.data.id}&select=id,user_id,expires_at,used_at,revoked_at`)).data?.[0];
  const hash = await call("org", `login_passes?id=eq.${m1.data.id}&select=token_hash`);
  ok("…the admin sees it (whose, until when), but not the secret or its hash", row?.user_id === P.a.id && !hash.ok, `${JSON.stringify(row ?? {}).slice(0, 100)} · hash: ${hash.status}`);
  const s1 = await scan(tokenOf(m1));
  ok("the phone scans it: signed in", s1.ok, s1.error);
  ok("…as that person, not anyone else", s1.session?.user?.id === P.a.id, s1.session?.user?.id);
  const me = await rpc(s1.session?.access_token, "my_coins");
  ok("…and the session works like any other (reads their own coins)", me.ok, me.msg);
  const used = (await call("org", `login_passes?id=eq.${m1.data.id}&select=used_at,used_info`)).data?.[0];
  ok("the admin sees it used, with the phone", !!used?.used_at && /Android/.test(used.used_info ?? ""), JSON.stringify(used));
  const again = await scan(tokenOf(m1));
  ok("the same QR a second time: refused", !again.ok && /already been used/i.test(String(again.error)), String(again.error));

  // nonsense, cancelled, one at a time
  const junk = await scan("ab".repeat(24));
  ok("a made-up QR: refused", !junk.ok && /isn't one of ours/i.test(String(junk.error)), String(junk.error));
  const m2 = await rpc("org", "login_pass_create", { p_user: P.b.id });
  const m3 = await rpc("org", "login_pass_create", { p_user: P.b.id });
  const s2 = await scan(tokenOf(m2));
  ok("a newer QR for the same person cancels the older one", !s2.ok && /cancelled/i.test(String(s2.error)), String(s2.error));
  await rpc("org", "login_pass_revoke", { p_id: m3.data.id });
  const s3 = await scan(tokenOf(m3));
  ok("a QR the admin cancelled: refused", !s3.ok && /cancelled/i.test(String(s3.error)), String(s3.error));

  // run out
  const m4 = await rpc("org", "login_pass_create", { p_user: P.c.id });
  const pt = await call("service", `login_passes?id=eq.${m4.data?.id}`, "PATCH", { expires_at: new Date(Date.now() - 5 * 60_000).toISOString() });
  const s4 = await scan(tokenOf(m4));
  ok("a QR past its time: refused", !s4.ok && /run out/i.test(String(s4.error)), `${s4.ok ? "SIGNED IN" : s4.error} · made ${JSON.stringify(m4.data ?? m4.msg).slice(0, 80)} · patch ${pt.status} ${JSON.stringify(pt.data).slice(0, 80)}`);

  // the master switch
  const m5 = await rpc("org", "login_pass_create", { p_user: P.d.id });
  const offDeny = await rpc("a", "login_pass_set_enabled", { p_on: false });
  ok("a spectator can't switch it", !offDeny.ok, offDeny.msg);
  await rpc("org", "login_pass_set_enabled", { p_on: false });
  const s5 = await scan(tokenOf(m5));
  ok("switched off: a QR already shown signs nobody in", !s5.ok && /switched off/i.test(String(s5.error)), String(s5.error));
  const m6 = await rpc("org", "login_pass_create", { p_user: P.d.id });
  ok("…and no new QR can be made", !m6.ok && /switched off/i.test(m6.msg), m6.msg);
  await rpc("org", "login_pass_set_enabled", { p_on: true });
  const s5b = await scan(tokenOf(m5));
  ok("switched on again: that QR works (it hadn't run out)", s5b.ok && s5b.session?.user?.id === P.d.id, String(s5b.error));

  // a spectator made crew after the QR: refused
  const m7 = await rpc("org", "login_pass_create", { p_user: P.e.id });
  await call("service", `profiles?id=eq.${P.e.id}`, "PATCH", { role: "crew" });
  const s7 = await scan(tokenOf(m7));
  ok("someone made crew after their QR: it no longer signs them in", !s7.ok && /Discord/i.test(String(s7.error)), String(s7.error));
  await call("service", `profiles?id=eq.${P.e.id}`, "PATCH", { role: "spectator" });

  // sign out everywhere
  const n = await rpc("org", "admin_sessions", { p_user: P.a.id });
  ok("the admin sees how many devices someone is on", n.ok && n.data >= 1, JSON.stringify(n.data));
  const so = await rpc("org", "admin_sign_out", { p_user: P.a.id });
  ok("sign out everywhere: their sessions end", so.ok && so.data.sessions >= 1, JSON.stringify(so.data ?? so.msg));
  const refresh = await fetch(`${env.SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, { method: "POST", headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ refresh_token: s1.session.refresh_token }) });
  ok("…the phone can't stay signed in (its refresh is refused)", !refresh.ok, refresh.status);
  const soDeny = await rpc("a", "admin_sign_out", { p_user: P.b.id });
  ok("a spectator can't sign anyone out", !soDeny.ok, soDeny.msg);
  const redeemDeny = await rpc("a", "login_pass_redeem", { p_token: "x" });
  ok("nobody but the server can check a QR directly", !redeemDeny.ok, redeemDeny.msg);
} finally {
  await call("service", "login_pass_state?id=eq.1", "PATCH", { enabled: was });
  await call("service", `login_passes?user_id=in.(${Object.values(P).map((p) => p.id).join(",")})`, "DELETE");
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
