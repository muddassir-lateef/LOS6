// POST /api/login-pass {token}: a phone scanned an admin's sign-in QR (migration 0087). The database checks the
// QR (one use, not expired, not cancelled, QR sign-in on, still a spectator) and marks it used; then the
// login provider makes a one-time sign-in link for that account (nothing is emailed), whose hash goes back to
// the phone, which turns it into a session (supabase.auth.verifyOtp). The phone never sees the email, and
// without the secret key none of this can be done from outside.
// Needs SUPABASE_URL (or VITE_SUPABASE_URL) and SUPABASE_SECRET_KEY in the server's environment.
import { createClient } from "@supabase/supabase-js";

type Env = Record<string, string | undefined>;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

const WHY: Record<string, string> = {
  unknown: "This QR code isn't one of ours. Ask the admin for a new one.",
  used: "This QR code has already been used. Ask the admin for a new one.",
  expired: "This QR code has run out. Ask the admin for a new one.",
  cancelled: "This QR code was cancelled. Ask the admin for a new one.",
  off: "QR sign-in is switched off right now. Sign in with Discord, or ask the admin.",
  role: "This account signs in with Discord.",
  "no-email": "This account can't use QR sign-in. Sign in with Discord.",
};

export async function handleLoginPass(req: Request, env: Env): Promise<Response> {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const url = env.SUPABASE_URL ?? env.VITE_SUPABASE_URL, key = env.SUPABASE_SECRET_KEY;
  if (!url || !key) return json({ error: "QR sign-in isn't set up on the server (SUPABASE_SECRET_KEY missing)." }, 500);
  let token = "";
  try { token = String(((await req.json()) as { token?: unknown }).token ?? ""); } catch { /* empty */ }
  if (!/^[0-9a-f]{48}$/.test(token)) return json({ error: WHY.unknown }, 400);

  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const info = (req.headers.get("user-agent") ?? "").slice(0, 200);
  const { data, error } = await admin.rpc("login_pass_redeem", { p_token: token, p_info: info });
  if (error) return json({ error: "Couldn't check the QR code: " + error.message }, 500);
  const r = data as { ok: boolean; why?: string; email?: string };
  if (!r.ok || !r.email) return json({ error: WHY[r.why ?? "unknown"] ?? WHY.unknown }, 403);

  const link = await admin.auth.admin.generateLink({ type: "magiclink", email: r.email });
  const hash = link.data?.properties?.hashed_token;
  if (link.error || !hash) return json({ error: "Couldn't sign you in: " + (link.error?.message ?? "no link") }, 500);
  return json({ token_hash: hash });
}
