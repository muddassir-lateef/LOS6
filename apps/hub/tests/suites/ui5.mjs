// LOS6 test suite "ui5": Series timer buttons on the dashboard.
// Run with: npm run test:ui -- ui5   (see tests/README.md). Never touches the real OBS; test rows are named FN… and removed.



import { at } from "../lib/site.mjs";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [email, password] = process.argv.slice(2);
const OUT = (process.env.LOS6_TEST_OUT);
mkdirSync(OUT, { recursive: true });
const env = Object.fromEntries(readFileSync((process.env.LOS6_ROOT + "/.env"), "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")]));
const KEY = `sb-${new URL(env.SUPABASE_URL).hostname.split(".")[0]}-auth-token`;
const sess = await (await fetch(`${env.SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) })).json();
const rest = async (path) => (await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, { headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${sess.access_token}` } })).json();

const PORT = 9343;
const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "los6ui-"))}`, "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 40; i++) { try { await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); break; } catch { await sleep(250); } }
const t = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" })).json();
const ws = new WebSocket(t.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map(); const errors = [];
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); }
  if (d.method === "Page.javascriptDialogOpening") ws.send(JSON.stringify({ id: 999999, method: "Page.handleJavaScriptDialog", params: { accept: false } }));
  if (d.method === "Runtime.exceptionThrown") errors.push("EXCEPTION " + (d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text).split("\n")[0]);
  if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") errors.push("console.error " + d.params.args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 200));
};
const send = (method, params = {}) => new Promise((r) => { const my = ++id; pending.set(my, r); ws.send(JSON.stringify({ id: my, method, params })); setTimeout(() => { if (pending.has(my)) { pending.delete(my); errors.push("TIMEOUT " + method); r({}); } }, 15000); });
const ev = async (expr) => (await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;
const shot = async (name, full = true) => {
  const m = await send("Page.getLayoutMetrics");
  const h = Math.min(Math.ceil(m.result?.cssContentSize?.height ?? 1000), 6000);
  const s = await send("Page.captureScreenshot", { format: "jpeg", quality: 70, ...(full ? { captureBeyondViewport: true, clip: { x: 0, y: 0, width: 1440, height: h, scale: 1 } } : {}) });
  writeFileSync(join(OUT, name + ".jpg"), Buffer.from(s.result.data, "base64"));
};
const type = async (text) => { for (const ch of text) await send("Input.dispatchKeyEvent", { type: "char", text: ch }); };
const key = async (k, code) => { await send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: k, code, windowsVirtualKeyCode: code === "Tab" ? 9 : 13 }); await send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: code === "Tab" ? 9 : 13 }); await sleep(150); };
let pass = 0, fail = 0;
const ok = (n, c, note = "") => { c ? pass++ : fail++; console.log(`${c ? "PASS" : "FAIL"}  ${n}${note ? "  — " + note : ""}`); };
// Timer ↔ game log in the real dashboard, on a throwaway series FNU that only THIS headless browser
// sees as "on air" (its fetches are rewritten; the database row stays upcoming for everyone else).
const H = { apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${sess.access_token}`, "Content-Type": "application/json", Prefer: "return=representation" };
const post = async (path, body, method = "POST") => (await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, { method, headers: H, body: JSON.stringify(body) })).json();
const pub = (await rest("published_teams?id=eq.1&select=data"))[0]?.data?.teams ?? [];
const ra = (pub[0]?.players ?? []).map((p) => p.name), rb = (pub[1]?.players ?? []).map((p) => p.name);
const [fx] = await post("series", { code: "FNU", label: "FN ui series", stage: "show", best_of: 3, position: 997, team_a: 0, team_b: 1 });
const now = new Date().toISOString();
await post("series_clock", [{ series_id: fx.id, game: 0, started_at: now, ended_at: null }, { series_id: fx.id, game: 1, started_at: now, ended_at: now }]);

await send("Page.enable"); await send("Runtime.enable");
await send("Page.addScriptToEvaluateOnNewDocument", { source: `(() => { const f = window.fetch; window.fetch = async (...a) => { const r = await f(...a); const u = String(a[0]?.url ?? a[0]);
  if (!u.includes("/rest/v1/series?")) return r; try { const j = await r.clone().json(); if (!Array.isArray(j)) return r;
  const m = j.map((s) => s.code === "FNU" ? { ...s, status: "live" } : s.status === "live" ? { ...s, status: "upcoming" } : s);
  return new Response(JSON.stringify(m), { status: r.status, headers: r.headers }); } catch { return r; } }; })();` });
await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
await send("Page.navigate", { url: at("/__blank") }); await sleep(600);
await ev(`localStorage.clear(); localStorage.setItem(${JSON.stringify(KEY)}, ${JSON.stringify(JSON.stringify(sess))}); localStorage.setItem("los6.copilot","0"); localStorage.setItem("los6.tour.v1." + ${JSON.stringify(sess.user.id)}, "done"); localStorage.setItem("los6.livePart","match"); true`);
await send("Page.navigate", { url: at("/los6/#live") }); await sleep(5000);

const scText = () => ev(`[...document.querySelectorAll('.sc')].map(e => e.textContent).join(' || ')`);
let t1 = await scText();
// safety: only go on if the timer shown is the throwaway FNU (never click on a real series)
if (!/FNU/.test(t1)) { console.log("ABORT: the timer isn't showing FNU: " + t1); chrome.kill(); process.exit(1); }
ok("game 1 ended, not recorded: “Record game 1 first”, no “Start game 2”", /Record game 1 first/.test(t1) && !/Start game 2/.test(t1), t1);
ok("“End series” is there once the set has started", /End series/.test(t1));
await ev(`document.querySelector('.sc')?.scrollIntoView({block:'center'}); true`); await sleep(300);
await shot("timer-record-first", false);
await ev(`[...document.querySelectorAll('.sc button')].find(b => b.textContent.includes('Record game 1 first')).click(); true`); await sleep(1200);
const form = await ev(`!!document.querySelector('.gl-edit') && (document.querySelector('.gl-edit')?.textContent ?? '').length > 0`);
ok("clicking it opens game 1's record form", form, await ev(`document.querySelector('.gl-edit')?.textContent.slice(0,80)`));
await ev(`[...document.querySelectorAll('.sc button')].find(b => b.textContent.includes('End series')).click(); true`); await sleep(800);
ok("End series at 0-0 asks in the app's own dialog", await ev(`!!document.querySelector('.cfm') && /Nobody has won/.test(document.querySelector('.cfm').textContent)`));
await ev(`[...document.querySelectorAll('.cfm-btn')].find(b => b.textContent === 'Cancel').click(); true`); await sleep(800);
const cl = await rest(`series_clock?series_id=eq.${fx.id}&game=eq.0&select=ended_at`);
ok("End series at 0-0 asks first (declined here: nothing changed)", cl[0] && !cl[0].ended_at, JSON.stringify(cl));

const civ = (side, civs, r) => civs.map((c, i) => ({ side, civ: c, player: r[i] ?? `P${i}`, position: i === 1 ? "pocket" : "flank" }));
await post("series_games", { series_id: fx.id, game: 1, map: "Arabia", winner: "a", civs: [...civ("a", ["Franks", "Britons", "Mongols"], ra), ...civ("b", ["Huns", "Aztecs", "Mayans"], rb)] });
await sleep(3000);
t1 = await scText();
ok("as soon as game 1 is recorded, “Start game 2” appears (live)", /Start game 2/.test(t1) && !/Record game 1 first/.test(t1), t1);
await shot("timer-start-2", false);

await send("Page.navigate", { url: at("/__blank") }); await sleep(300);
await send("Page.navigate", { url: at("/los6/#setup") }); await sleep(4500);
const setupTxt = await ev(`document.body.textContent`);
ok("Setup has the Caster mic & game sound card (plugged-in mic selected by default)", /Caster mic & game sound/.test(setupTxt) && await ev(`[...document.querySelectorAll('button[aria-pressed=true]')].some(b => b.textContent.includes('Plugged into the OBS PC'))`) && /LOS6 Game Sound/.test(setupTxt));
await ev(`[...document.querySelectorAll('.card-title')].find(e => e.textContent.includes('Caster mic'))?.scrollIntoView({block:'start'}); true`); await sleep(300);
await shot("setup-mic", false);

await send("Page.navigate", { url: at("/overlay/replay?pip=1") });
let rpOk = false; // the overlay loads the state first: up to 15 s (the live site is slower than dev)
for (let i = 0; i < 30 && !(rpOk = await ev(`!!document.querySelector('.rp.is-left') && !!document.querySelector('.rp-pip-tag')`)); i++) await sleep(500);
ok("replay overlay with the corner: badge on the left, LIVE tag over the corner", rpOk);

const real = errors.filter((e) => !/4455|4466|obs|ws:\/\/|ERR_CONNECTION_REFUSED|favicon/i.test(e));
ok("no page errors", !real.length, real.join(" | "));
console.log(`\n${pass} passed, ${fail} failed`);
chrome.kill();
process.exit(fail ? 1 : 0);
