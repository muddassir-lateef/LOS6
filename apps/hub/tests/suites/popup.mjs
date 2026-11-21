// LOS6 test suite "popup": The vote popup on a phone and a PC, and the public page bar.
// Run with: npm run test:ui -- popup   (see tests/README.md). Never touches the real OBS; test rows are named FN… and removed.
// The vote popup with real browsers: Asad on a phone, Bushra on a PC (separate browsers, separate
// sign-ins). The organiser opens a poll, then a prediction; both screens should pop up within seconds.
import { at, bare } from "../lib/site.mjs";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const P = JSON.parse(process.env.PEOPLE);
const OUT = (process.env.LOS6_TEST_OUT);
mkdirSync(OUT, { recursive: true });
const env = Object.fromEntries(readFileSync((process.env.LOS6_ROOT + "/.env"), "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")]));
const KEY = `sb-${new URL(env.SUPABASE_URL).hostname.split(".")[0]}-auth-token`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, note = "") => { c ? pass++ : fail++; console.log(`${c ? "PASS" : "FAIL"}  ${n}${note ? "  — " + note : ""}`); };
const sess = {};
for (const k of ["org", "a", "b"]) sess[k] = await (await fetch(`${env.SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ email: P[k].email, password: P[k].password }) })).json();
const org = async (path, method, body) => { const r = await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, { method, headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${sess.org.access_token}`, "Content-Type": "application/json", Prefer: "return=representation" }, body: JSON.stringify(body) }); return r.json(); };

async function browser(port, device) {
  const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "los6pop-"))}`, "about:blank"], { stdio: "ignore" });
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
  if (device.mobile) await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  const shot = async (name) => { const s = await send("Page.captureScreenshot", { format: "jpeg", quality: 70 }); if (s.result?.data) writeFileSync(join(OUT, name + ".jpg"), Buffer.from(s.result.data, "base64")); };
  const go = async (url) => { await send("Page.navigate", { url: at(url) }); };
  return { chrome, send, ev, shot, go, errors };
}
const until = async (b, expr, ms = 12000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await b.ev(`!!(${expr})`)) return Date.now() - t0; await sleep(200); } return null; };

const A = await browser(9361, { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
const B = await browser(9362, { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
for (const [b, k] of [[A, "a"], [B, "b"]]) {
  await b.go("/__blank"); await sleep(400);
  await b.ev(`localStorage.clear(); localStorage.setItem(${JSON.stringify(KEY)}, ${JSON.stringify(JSON.stringify(sess[k]))}); true`);
  await b.go("/los6/");
}
await until(A, "document.querySelector('.sp-nav')"); await until(B, "document.querySelector('.sp-nav')");
await sleep(1500);
ok("no popup while nothing is open", await A.ev(`!document.querySelector('.sp-pop')`) && await B.ev(`!document.querySelector('.sp-pop')`));

// ---------- a poll opens
const [poll] = await org("polls", "POST", { kind: "poll", question: "FN Best castle drop today?", options: ["Lions", "Falcons", "Neither"], status: "open", vote_secs: 300 });
const tA = await until(A, "document.querySelector('.sp-pop')"), tB = await until(B, "document.querySelector('.sp-pop')");
ok("the poll pops up on the phone", tA !== null, `${tA} ms`);
ok("…and on the PC", tB !== null, `${tB} ms`);
ok("it shows the question, the options and the countdown", await A.ev(`(() => { const t = document.querySelector('.sp-pop').textContent; return /New poll/.test(t) && /Best castle drop today/.test(t) && /Lions/.test(t) && /Open · \\d:\\d\\d/.test(t); })()`), await A.ev(`document.querySelector('.sp-pop')?.textContent.slice(0, 140)`));
await A.shot("pop-phone-poll"); await B.shot("pop-pc-poll");
const before = (await A.ev(`document.querySelector('.sp-wallet b')?.textContent`)) ?? "";
await A.ev(`[...document.querySelectorAll('.sp-pop .sp-poll-opt')].find(b => /Falcons/.test(b.textContent)).click(); true`);
await sleep(1200);
ok("Asad votes in the popup: it says he got 10 coins", /\+10 coins/.test(await A.ev(`document.querySelector('.sp-pop')?.textContent ?? ''`)), await A.ev(`document.querySelector('.sp-pop')?.textContent.slice(-120)`));
await A.shot("pop-phone-voted");
ok("…and closes by itself", (await until(A, "!document.querySelector('.sp-pop')", 5000)) !== null);
ok("his coins went up by 10", Number((await A.ev(`document.querySelector('.sp-wallet b')?.textContent`)).replace(/,/g, "")) === Number(before.replace(/,/g, "")) + 10, `${before} → ${await A.ev(`document.querySelector('.sp-wallet b')?.textContent`)}`);
await B.ev(`[...document.querySelectorAll('.sp-pop button')].find(b => /Not now/.test(b.textContent)).click(); true`); await sleep(500);
ok("Bushra taps Not now: it goes away", await B.ev(`!document.querySelector('.sp-pop')`));
await B.go("/los6/"); await until(B, "document.querySelector('.sp-nav')"); await sleep(3000);
ok("…and doesn't come back after a reload", await B.ev(`!document.querySelector('.sp-pop')`));
await A.go("/los6/"); await until(A, "document.querySelector('.sp-nav')"); await sleep(3000);
ok("Asad (already voted) isn't asked again after a reload", await A.ev(`!document.querySelector('.sp-pop')`));

// ---------- a prediction opens while Bushra is on the Predict tab and Asad on Polls
await B.ev(`[...document.querySelectorAll('.sp-nav-item')].find(b => /Predict/.test(b.textContent)).click(); true`);
await A.ev(`[...document.querySelectorAll('.sp-nav-item')].find(b => /Polls/.test(b.textContent)).click(); true`);
await sleep(800);
const [pred] = await org("polls", "POST", { kind: "predict", question: "FN Who wins game 1?", options: ["Lions", "Falcons"], status: "open", vote_secs: 300 });
ok("a prediction pops up on Asad's phone (he's on the Polls tab)", (await until(A, "/New prediction/.test(document.querySelector('.sp-pop')?.textContent ?? '')")) !== null);
await sleep(2500);
ok("…but not over Bushra's Predict tab, where it's already in the list", await B.ev(`!document.querySelector('.sp-pop') && /Who wins game 1/.test(document.body.textContent)`));
const wallet0 = Number((await A.ev(`document.querySelector('.sp-wallet b')?.textContent`)).replace(/,/g, ""));
await A.ev(`[...document.querySelectorAll('.sp-pop .chip')].find(c => c.textContent.trim() === '100').click(); true`); await sleep(300);
await A.ev(`[...document.querySelectorAll('.sp-pop .sp-poll-opt')].find(b => /Lions/.test(b.textContent)).click(); true`); await sleep(1500);
await A.shot("pop-phone-predict");
ok("Asad stakes 100 on Lions from the popup: it confirms the stake", /100 coins on “Lions”/.test(await A.ev(`document.querySelector('.sp-pop')?.textContent ?? ''`)));
ok("…and 100 is taken from his coins", Number((await A.ev(`document.querySelector('.sp-wallet b')?.textContent`)).replace(/,/g, "")) === wallet0 - 100);

// ---------- people without the app: the public page shows a bar while something is open
const C = await browser(9363, { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await C.go("/public"); await sleep(3000);
// a fresh browser downloads the whole page first (slower on the live site): wait for the bar, up to 20 s
for (let i = 0; i < 40 && !(await C.ev(`!!document.querySelector('.poll-nudge a')`)); i++) await sleep(500);
ok("the public schedule page shows “Prediction open … Vote in the app”", /open/.test(await C.ev(`document.querySelector('.poll-nudge')?.textContent ?? ''`)) && bare(await C.ev(`document.querySelector('.poll-nudge a')?.getAttribute('href')`)) === "/");
await C.shot("pop-public-bar");
await org(`polls?id=eq.${poll.id}`, "PATCH", { status: "locked" });
await org(`polls?id=eq.${pred.id}`, "PATCH", { status: "locked" });
ok("…and it goes away once voting is locked", (await until(C, "!document.querySelector('.poll-nudge')", 9000)) !== null);

const errs = [...A.errors, ...B.errors, ...C.errors];
ok("no page errors", !errs.length, errs.join(" | "));
for (const b of [A, B, C]) b.chrome.kill();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
