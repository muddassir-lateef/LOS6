// LOS6 test suite "invite": getting people in. Invite links (make, open, used, expired, never lower a
// role), a role change reaching an open app without a reload, the role cards on Home, the shorter
// sign-up form, and the help wiki's front door ("I'm a…", Start here, search, Ask Shaheen).
// Run with: npm run test:ui -- invite   (see tests/README.md). Never touches the real OBS; test rows are
// named FN… (invite notes, the series) and removed with the temporary accounts.
//
// Personas (tests/lib/runners.py): Sana (spectator, not signed up), Bilal (spectator, signed up),
// Hamza (player), Usman (crew), Org (admin).
import { at } from "../lib/site.mjs";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const P = JSON.parse(process.env.PERSONAS);
const OUT = process.env.LOS6_TEST_OUT + "/invite";
mkdirSync(OUT, { recursive: true });
const env = Object.fromEntries(readFileSync(process.env.LOS6_ROOT + "/.env", "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")]));
const KEY = `sb-${new URL(env.SUPABASE_URL).hostname.split(".")[0]}-auth-token`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, note = "") => { c ? pass++ : fail++; console.log(`${c ? "PASS" : "FAIL"}  ${n}${note ? "  — " + note : ""}`); };

const sess = {};
for (const k of ["sana", "bilal", "hamza", "org"]) sess[k] = await (await fetch(`${env.SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ email: P[k].email, password: P[k].password }) })).json();
/** A REST call as someone (or anon with who = null). */
const rest = async (who, path, method = "GET", body) => {
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, { method, headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, ...(who ? { Authorization: `Bearer ${sess[who].access_token}` } : {}), "Content-Type": "application/json", Prefer: "return=representation" }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text();
  return { status: r.status, data: t ? JSON.parse(t) : null };
};
const roleOf = async (k) => (await rest("org", `profiles?id=eq.${P[k].id}&select=role`)).data?.[0]?.role;
const code = () => "FNtest" + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2, 8);

async function browser(port, device) {
  const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "los6inv-"))}`, "about:blank"], { stdio: "ignore" });
  for (let i = 0; i < 40; i++) { try { await (await fetch(`http://127.0.0.1:${port}/json`)).json(); break; } catch { await sleep(250); } }
  const t = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })).json();
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0; const pending = new Map(); const errors = [];
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } if (d.method === "Runtime.exceptionThrown") errors.push(d.params.exceptionDetails.exception?.description?.split("\n")[0] ?? d.params.exceptionDetails.text); };
  const send = (method, params = {}) => new Promise((r) => { const my = ++id; pending.set(my, r); ws.send(JSON.stringify({ id: my, method, params })); setTimeout(() => { if (pending.has(my)) { pending.delete(my); r({}); } }, 15000); });
  const ev = async (expr) => (await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", device);
  const shot = async (name) => { const s = await send("Page.captureScreenshot", { format: "jpeg", quality: 70 }); if (s.result?.data) writeFileSync(join(OUT, name + ".jpg"), Buffer.from(s.result.data, "base64")); };
  const go = (url) => send("Page.navigate", { url: at(url) });
  /** Signs in as k (or signs out with null), then opens url. */
  const as = async (k, url) => {
    await go("/__blank"); await sleep(400);
    await ev(`localStorage.clear(); sessionStorage.clear(); ${k ? `localStorage.setItem(${JSON.stringify(KEY)}, ${JSON.stringify(JSON.stringify(sess[k]))});` : ""} true`);
    await go(url);
  };
  return { chrome, send, ev, shot, go, as, errors };
}
const until = async (b, expr, ms = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await b.ev(`!!(${expr})`)) return Date.now() - t0; await sleep(250); } return null; };
const text = (b) => b.ev(`document.body.innerText`);

const PHONE = { width: 390, height: 844, deviceScaleFactor: 2, mobile: true };
const PC = { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false };
const A = await browser(9371, PHONE);
const B = await browser(9372, PC);

try {
  // ---------- the database rules
  console.log("\n— Invite links: the rules");
  const c1 = code();
  const made = await rest("org", "invites", "POST", { code: c1, role: "caster", note: "FN Sana, casting" });
  ok("an admin makes an invite link", made.status === 201 && made.data?.[0]?.role === "caster", JSON.stringify(made.data).slice(0, 120));
  const crewTry = await rest("bilal", "invites", "POST", { code: code(), role: "admin", note: "FN sneaky" });
  ok("…a spectator can't make one", crewTry.status >= 400, String(crewTry.status));
  ok("…or list them", ((await rest("bilal", "invites?select=code")).data ?? []).length === 0);
  const info = await rest(null, "rpc/invite_info", "POST", { p_code: c1 });
  ok("before sign-in, the link says which role and that it works", info.data?.[0]?.role === "caster" && info.data?.[0]?.status === "ok", JSON.stringify(info.data));
  ok("…an unknown link says so", (await rest(null, "rpc/invite_info", "POST", { p_code: "FNnothinglikethis123" })).data?.[0]?.status === "unknown");

  // ---------- Sana: not signed up, opens the casting manager link
  console.log("\n— Sana opens her casting manager link");
  await A.as(null, `/los6/?invite=${c1}`);
  await until(A, "document.querySelector('.login-invite')");
  ok("signed out: the login page says what the invite is for", /invited as casting manager/i.test(await A.ev(`document.querySelector('.login-invite')?.textContent ?? ''`)), await A.ev(`document.querySelector('.login-invite')?.textContent ?? ''`));
  ok("…and the code left the address bar", !/invite=/.test(await A.ev(`location.href`)));
  await A.shot("login-invite");
  // "signs in with Discord": the session arrives with the code still waiting on this browser
  await A.ev(`localStorage.setItem(${JSON.stringify(KEY)}, ${JSON.stringify(JSON.stringify(sess.sana))}); true`);
  await A.go("/los6/");
  const tCast = await until(A, "[...document.querySelectorAll('.sp-bar a')].some(a => /Casting/.test(a.textContent))", 20000);
  ok("after sign-in she lands on the app as casting manager, with the Casting button", tCast !== null, `${tCast} ms`);
  ok("…without the sign-up form (optional for her)", await A.ev(`!document.querySelector('.reg-main')`));
  ok("…the welcome note says so", /in as casting manager/i.test(await A.ev(`document.querySelector('.invite-note')?.textContent ?? ''`)), await A.ev(`document.querySelector('.invite-note')?.textContent ?? ''`));
  ok("…and Home explains the role, with the casting desk", await until(A, "[...document.querySelectorAll('.rw')].some(c => /casting manager/i.test(c.textContent) && c.querySelector('a[href$=\"/casting\"]'))", 8000) !== null);
  ok("her role is casting manager in the database", await roleOf("sana") === "caster");
  await A.shot("casting-welcome");
  const used = (await rest("org", `invites?code=eq.${c1}&select=used_by,used_at`)).data?.[0];
  ok("the link is marked used, by her", used?.used_by === P.sana.id && !!used?.used_at);
  ok("…and the activity log says she joined", ((await rest("org", `activity_log?by=eq.${P.sana.id}&select=text`)).data ?? []).some((r) => /invite link as casting manager/.test(r.text)));

  // ---------- the same link again, an expired one, and one that would lower a role
  console.log("\n— Used, expired, and never lower a role");
  const again = await rest("bilal", "rpc/redeem_invite", "POST", { p_code: c1 });
  ok("someone else opening a used link is told it's used", again.status >= 400 && /already been used/.test(JSON.stringify(again.data)), JSON.stringify(again.data).slice(0, 120));
  ok("…and keeps their role", await roleOf("bilal") === "spectator");
  ok("the same person opening it again is fine", (await rest("sana", "rpc/redeem_invite", "POST", { p_code: c1 })).data === "caster");
  const c2 = code();
  await rest("org", "invites", "POST", { code: c2, role: "crew", note: "FN late", expires_at: new Date(Date.now() - 60_000).toISOString() });
  ok("an expired link says so before sign-in", (await rest(null, "rpc/invite_info", "POST", { p_code: c2 })).data?.[0]?.status === "expired");
  const late = await rest("bilal", "rpc/redeem_invite", "POST", { p_code: c2 });
  ok("…and can't be used", late.status >= 400 && /expired/.test(JSON.stringify(late.data)) && await roleOf("bilal") === "spectator");
  const c3 = code();
  await rest("org", "invites", "POST", { code: c3, role: "caster", note: "FN lower" });
  const lower = await rest("org", "rpc/redeem_invite", "POST", { p_code: c3 });
  ok("an admin opening a casting manager link stays admin", lower.data === "admin" && await roleOf("org") === "admin", JSON.stringify(lower.data));

  // ---------- a role change reaches the open app, no reload
  console.log("\n— Bilal's app follows a role change live");
  await A.as("bilal", "/los6/");
  await until(A, "document.querySelector('.sp-nav')");
  await sleep(2500);
  ok("Bilal starts as a spectator (no Casting button)", await A.ev(`![...document.querySelectorAll('.sp-bar a')].some(a => /Casting/.test(a.textContent))`));
  await rest("org", `profiles?id=eq.${P.bilal.id}`, "PATCH", { role: "caster" });
  const tLive = await until(A, "[...document.querySelectorAll('.sp-bar a')].some(a => /Casting/.test(a.textContent))", 15000);
  ok("the organiser makes him casting manager: his open app shows Casting, no reload", tLive !== null, `${tLive} ms`);
  await rest("org", `profiles?id=eq.${P.bilal.id}`, "PATCH", { role: "spectator" });
  ok("…and back to spectator: it goes away again", await until(A, "![...document.querySelectorAll('.sp-bar a')].some(a => /Casting/.test(a.textContent))", 15000) !== null);

  // ---------- on the casting desk: "You're casting"
  console.log("\n— Bilal is put on a match");
  const s = (await rest("org", "series", "POST", { code: "FNC", label: "FN Casting test", stage: "show", best_of: 3, position: 97, status: "upcoming", team_a: 0, team_b: 1 })).data?.[0];
  await rest("org", "series_casters", "POST", { series_id: s.id, user_id: P.bilal.id, position: 0 });
  await rest("org", "series_casters", "POST", { series_id: s.id, user_id: P.sana.id, position: 1 });
  const tDesk = await until(A, "[...document.querySelectorAll('.rw')].some(c => /You’re casting/.test(c.textContent) && /FN Casting test/.test(c.textContent))", 15000);
  ok("Home shows You're casting, with the match (live, no reload)", tDesk !== null, `${tDesk} ms`);
  ok("…who he casts with, the remote and the casters' tablet", await A.ev(`(() => { const c = [...document.querySelectorAll('.rw')].find(c => /You’re casting/.test(c.textContent)); return /with FN Sana/.test(c.textContent) && !!c.querySelector('a[href$="/remote"]') && !!c.querySelector('a[href$="/casters"]'); })()`));
  await A.shot("youre-casting");

  // ---------- Me: one door to the help
  await A.go("/los6/#me"); await sleep(2500);
  ok("Me has one Help, event info & FAQ row", await A.ev(`[...document.querySelectorAll('.sp-list-row')].filter(r => /Help|Event info/.test(r.textContent)).length`) === 1);

  // ---------- the shorter sign-up form (Sana, back to spectator, has no sign-up)
  console.log("\n— The sign-up form");
  await rest("org", `profiles?id=eq.${P.sana.id}`, "PATCH", { role: "spectator" });
  await A.as("sana", "/los6/");
  await until(A, "document.querySelector('.reg-main')");
  ok("a spectator without a sign-up gets the form", await A.ev(`!!document.querySelector('.reg-main')`));
  ok("…only “coming as” and the days, the rest under More (optional)", await A.ev(`!!document.getElementById('reg-s1') && !!document.getElementById('reg-s2') && !document.getElementById('reg-s3') && /More \\(optional\\)/.test(document.querySelector('.reg-more')?.textContent ?? '')`));
  await A.shot("signup-short");
  await A.ev(`document.querySelector('.reg-more').click(); true`); await sleep(400);
  ok("…which opens casting, travel & stay and contact", await A.ev(`!!document.getElementById('reg-s3') && !!document.getElementById('reg-s4') && !!document.getElementById('reg-s5')`));

  // ---------- the organiser's Users page: make a link in the UI
  console.log("\n— Users → Invite someone");
  await B.as("org", "/los6/#users");
  await until(B, "[...document.querySelectorAll('.card-title')].some(t => /Invite someone/.test(t.textContent))", 20000);
  ok("Users has Invite someone", await B.ev(`[...document.querySelectorAll('.card-title')].some(t => /Invite someone/.test(t.textContent))`));
  await B.ev(`(() => { const i = [...document.querySelectorAll('.inv-make input')][0]; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'FN Ali, observer'); i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await B.ev(`[...document.querySelectorAll('.inv-make button')].find(b => /Make invite link/.test(b.textContent)).click(); true`);
  await until(B, "document.querySelector('.inv-new code')");
  const link = await B.ev(`document.querySelector('.inv-new code')?.textContent ?? ''`);
  ok("Make invite link shows the link to send, with Copy and WhatsApp", /\?invite=[\w-]{16,}/.test(link) && await B.ev(`!!document.querySelector('.inv-new a[href^="https://wa.me/"]')`), link);
  const row = (await rest("org", "invites?note=eq.FN%20Ali,%20observer&select=role,expires_at")).data?.[0];
  ok("…a crew link, for 48 hours", row?.role === "crew" && Math.abs(new Date(row.expires_at) - Date.now() - 48 * 3600_000) < 120_000, JSON.stringify(row));
  await B.shot("users-invite");

  // ---------- the help wiki's front door
  console.log("\n— The help wiki");
  await B.as(null, "/help"); await until(B, "document.querySelector('.help-roles')");
  ok("/help asks “I'm a…” with five roles", await B.ev(`document.querySelectorAll('.help-roles button').length`) === 5);
  await B.ev(`[...document.querySelectorAll('.help-roles button')].find(b => /Organiser/.test(b.textContent)).click(); true`); await sleep(300);
  ok("Organiser → Start here: Getting people in, then the runbook", /Getting people in/.test(await B.ev(`document.querySelector('.help-start')?.textContent ?? ''`)) && await B.ev(`document.querySelectorAll('.help-then a').length`) >= 5);
  ok("…event info and both printed versions are on the front page", await B.ev(`['/guide', 'LOS6-Handbook.pdf', 'LOS6-Guides.pdf'].every(h => [...document.querySelectorAll('.help-extra a')].some(a => a.getAttribute('href').endsWith(h)))`));
  await B.shot("help-front");
  await B.ev(`document.querySelector('.help-start').click(); true`); await sleep(500);
  ok("…which opens the invite links page", /Invite links/.test(await B.ev(`document.querySelector('.help-article')?.textContent ?? ''`)));
  await B.as("org", "/los6/"); await sleep(4000);
  await B.go("/help"); await until(B, "document.querySelector('.help-roles')");
  ok("signed in as an organiser on this browser, /help opens on Organiser", await B.ev(`document.querySelector('.help-roles button.is-on')?.textContent ?? ''`).then((t) => /Organiser/.test(t)));
  const search = async (q) => {
    await B.ev(`(() => { const i = document.querySelector('.help-search input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, ${JSON.stringify(q)}); i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    await sleep(1500);
    return B.ev(`[...document.querySelectorAll('.help-list a b')].map(b => b.textContent)`);
  };
  let hits = await search("invite someone as crew");
  ok("search: “invite someone as crew” → Getting people in first", /Getting people in/.test(hits?.[0] ?? ""), hits?.slice(0, 3).join(" | "));
  hits = await search("commentator mic");
  ok("search knows everyday words: “commentator” → Casting manager and casters", hits?.slice(0, 3).some((h) => /Casting manager and casters/.test(h)), hits?.slice(0, 3).join(" | "));
  hits = await search("rules");
  ok("search includes the event info pages (rules)", await B.ev(`[...document.querySelectorAll('.help-list a')].some(a => /\\/guide#/.test(a.getAttribute('href')))`), hits?.slice(0, 5).join(" | "));
  ok("…and offers Ask Shaheen with the question", /ask=rules/.test(await B.ev(`document.querySelector('.help-ask')?.getAttribute('href') ?? ''`)));
  await B.as("bilal", "/spectator?ask=where%20is%20the%20venue");
  ok("Ask Shaheen opens with the question typed in", await until(B, "document.querySelector('.ask textarea, .ask input')?.value === 'where is the venue'", 15000) !== null);

  // ---------- the crew guide in two parts (Usman is crew)
  const usman = await (await fetch(`${env.SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ email: P.usman.email, password: P.usman.password }) })).json();
  sess.usman = usman;
  await B.as("usman", "/los6/#crew"); await until(B, "document.querySelector('.crew-part-h')", 20000);
  ok("Crew guide: part 1 to read once, part 2 for the day", await B.ev(`[...document.querySelectorAll('.crew-part-h')].map(h => h.textContent).join('|')`).then((t) => /Read once/.test(t) && /On the day/.test(t)));
  ok("…every crew page still in it", await B.ev(`document.querySelectorAll('.crew-sec').length`) >= 13);
} finally {
  const errs = [...A.errors, ...B.errors].filter((e) => !/4455|obs|ws:\/\/|ERR_CONNECTION_REFUSED|favicon/i.test(e));
  ok("no page errors", !errs.length, errs.join(" | "));
  console.log(`\n${pass} passed, ${fail} failed`);
  A.chrome.kill(); B.chrome.kill();
  process.exit(fail ? 1 : 0);
}
