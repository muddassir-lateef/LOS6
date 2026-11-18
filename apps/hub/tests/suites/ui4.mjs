// LOS6 test suite "ui4": Dashboard flows: record form prefill, undo, palette.
// Run with: npm run test:ui -- ui4   (see tests/README.md). Never touches the real OBS; test rows are named FN… and removed.
// Event fund → Money in / Money out in headless Chrome as a temp admin: screenshots, then types a
// one-off purchase and a deal with a first payment through the real UI (Tab / Enter), and checks
// they landed. Only touches rows named "FN …" (the runner deletes those afterwards).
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


const H = { apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${sess.access_token}`, "Content-Type": "application/json", Prefer: "return=representation" };
const post = async (path, body, method = "POST") => (await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, { method, headers: H, body: JSON.stringify(body) })).json();
const pub = (await rest("published_teams?id=eq.1&select=data"))[0]?.data?.teams ?? [];
const rosterA = (pub[0]?.players ?? []).map((p) => p.name), rosterB = (pub[1]?.players ?? []).map((p) => p.name);
const [fx] = await post("series", { code: "FNX", label: "FN test series", stage: "show", best_of: 3, position: 999, team_a: 0, team_b: 1 });
const civ = (side, civs, r) => civs.map((c, i) => ({ side, civ: c, player: r[i] ?? `P${i}`, position: i === 1 ? "pocket" : "flank" }));
await post("series_games", { series_id: fx.id, game: 1, map: "Arabia", winner: "a", civs: [...civ("a", ["Franks", "Britons", "Mongols"], rosterA), ...civ("b", ["Huns", "Aztecs", "Mayans"], rosterB)] });
const uid = sess.user.id;
const img = await (await fetch("http://localhost:5173/brand/logo-icon-192.webp")).arrayBuffer();
const ppath = `${uid}/FN-ui.webp`;
await fetch(`${env.SUPABASE_URL}/storage/v1/object/crowd/${ppath}`, { method: "POST", headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${sess.access_token}`, "Content-Type": "image/webp" }, body: img });
const [ph] = await post("crowd_photos", { path: ppath, caption: "FN test photo" });
await post(`crowd_photos?id=eq.${ph.id}`, { status: "approved" }, "PATCH");

await send("Page.enable"); await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
await send("Page.navigate", { url: "http://localhost:5173/__blank" }); await sleep(600);
await ev(`localStorage.clear(); localStorage.setItem(${JSON.stringify(KEY)}, ${JSON.stringify(JSON.stringify(sess))}); localStorage.setItem("los6.copilot","0"); localStorage.setItem("los6.tour.v1." + ${JSON.stringify(sess.user.id)}, "done"); localStorage.setItem("los6.livePart","match"); true`);
await send("Page.navigate", { url: "http://localhost:5173/los6/" }); await sleep(4500);

ok("status pill in the top bar", await ev(`/All good|to check|problem/.test(document.querySelector('.status-pill')?.textContent ?? '')`), await ev(`document.querySelector('.status-pill')?.textContent`));
await ev(`document.querySelector('.status-pill').click(); true`); await sleep(1500);
ok("Ready for show list (inside the status pill) shows its checks with notes", await ev(`document.querySelectorAll('.status-pop .ready-list li').length >= 10`), await ev(`[...document.querySelectorAll('.status-pop .ready-list li')].map(l=>l.className+':'+l.textContent.slice(0,30)).join(' | ')`));
await shot("ready", false);
await ev(`document.querySelector('.status-pill').click(); true`);

await send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "k", code: "KeyK", windowsVirtualKeyCode: 75, modifiers: 2 });
await send("Input.dispatchKeyEvent", { type: "keyUp", key: "k", code: "KeyK", windowsVirtualKeyCode: 75, modifiers: 2 });
await sleep(800);
ok("Ctrl+K opens the command box", await ev(`!!document.querySelector('.cmdk input') && document.activeElement === document.querySelector('.cmdk input')`));
await type("loop 2"); await sleep(600);
const firstRows = await ev(`[...document.querySelectorAll('.cmdk-list li')].slice(0,3).map(l=>l.textContent).join(' | ')`);
ok("“loop 2” → top line is Loop a game's highlights · game 2 (when OBS is connected), else nothing that runs blindly", /Loop a game's highlights · game 2/.test(firstRows) || !/Loop/.test(firstRows), firstRows);
await shot("cmdk", false);
await ev(`(() => { const i = document.querySelector('.cmdk input'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, ''); i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
await type("start game"); await sleep(500);
ok("“start game” → Start the next game (timer) first", await ev(`document.querySelector('.cmdk-list li')?.textContent.includes('Start the next game')`), await ev(`[...document.querySelectorAll('.cmdk-list li')].slice(0,3).map(l=>l.textContent).join(' | ')`));
await ev(`(() => { const i = document.querySelector('.cmdk input'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, ''); i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
await type("checklist"); await sleep(500);
await key("Enter", "Enter"); await sleep(1500);
ok("“checklist” + Enter goes to the Checklist tab", await ev(`location.hash === '#checklist' && !document.querySelector('.cmdk')`), await ev(`location.hash`));

await ev(`[...document.querySelectorAll('.dash-top button')].find(b => b.textContent.includes('Activity')).click(); true`); await sleep(1500);
ok("Activity drawer opens (live feed)", await ev(`!!document.querySelector('.act-feed')`));
await shot("activity", false);
await ev(`[...document.querySelectorAll('.dash-top button')].find(b => b.textContent.includes('Activity')).click(); true`);

await ev(`document.querySelector('.dash-settings-btn').click(); true`); await sleep(400);
await ev(`[...document.querySelectorAll('.set-row')].find(r => r.textContent.includes('Event-day mode')).querySelector('input').click(); true`); await sleep(600);
const navTxt = await ev(`[...document.querySelectorAll('.dash-nav-item')].map(b=>b.textContent.trim()).join(',')`);
ok("Event-day mode hides Setup, Sign-ups, Teams, Venue plan, Event info", !/Setup|Sign-ups|Teams|Venue plan|Event info/.test(navTxt) && /Live/.test(navTxt) && /Checklist/.test(navTxt), navTxt);
await ev(`[...document.querySelectorAll('.set-row')].find(r => r.textContent.includes('Event-day mode')).querySelector('input').click(); true`); await sleep(400);
await ev(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true`); await sleep(300);
ok("…and switching it off brings them back", await ev(`[...document.querySelectorAll('.dash-nav-item')].some(b=>b.textContent.includes('Setup'))`));

await send("Page.navigate", { url: "http://localhost:5173/__blank" }); await sleep(300);
await send("Page.navigate", { url: "http://localhost:5173/los6/" }); await sleep(4500);
await ev(`(() => { const s = document.querySelector('#gl-series'); const o = [...s.options].find(o => o.textContent.startsWith('FN test series')); s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`); await sleep(1500);
console.log("DEBUG series opts:", await ev(`[...(document.querySelector('#gl-series')?.options ?? [])].map(o => o.textContent).slice(-4).join(' | ')`), "rows:", await ev(`[...document.querySelectorAll('.gl-row')].map(r => r.textContent.slice(0,40)).join(' || ')`));
await ev(`[...document.querySelectorAll('.gl-row')][1].click(); true`); await sleep(1000);
console.log("DEBUG after click:", await ev(`document.querySelector('.gl-edit') ? 'open' : 'closed'`), await ev(`document.querySelector('.gl-game.is-open')?.textContent.slice(0,80)`));
const pre = await ev(`(() => { const sel = [...document.querySelectorAll('.gl-edit select')].map(s => s.value); return { note: document.querySelector('.gl-prefill')?.textContent ?? '', sel }; })()`);
ok("game 2 form is filled in from game 1 (players + positions), with a note", /Filled in from game 1/.test(pre.note) && pre.sel.includes(rosterA[0] ?? "P0") && pre.sel.filter((v) => v === "pocket").length === 2, JSON.stringify(pre));
await ev(`(() => { const s = document.querySelector('#gl-a-0-p'); s.value = ${JSON.stringify(rosterA[2] ?? "P2")}; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`); await sleep(300);
ok("…and a filled-in field can still be changed", await ev(`document.querySelector('#gl-a-0-p').value === ${JSON.stringify(rosterA[2] ?? "P2")}`));
await ev(`document.querySelector('.gl-prefill')?.scrollIntoView({block:'center'}); true`); await sleep(300);
await shot("prefill", false);
await ev(`[...document.querySelectorAll('.gl-prefill button')][0].click(); true`); await sleep(300);
ok("“Clear players & positions” empties them", await ev(`[...document.querySelectorAll('.gl-edit select')].filter(s => /-p$|-pos$/.test(s.id)).every(s => !s.value)`));
ok("Match shows MVP votes and YouTube chapters cards", await ev(`document.body.textContent.includes('MVP votes') && document.body.textContent.includes('YouTube chapters')`));

await send("Page.navigate", { url: "http://localhost:5173/casters" }); await sleep(4000);
ok("/casters renders", await ev(`!!document.querySelector('.cst-top') && !!document.querySelector('.cst-grid')`));
await shot("casters", false);
await send("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
await send("Page.navigate", { url: "http://localhost:5173/tv?panels=photos&stinger=0" }); await sleep(5000);
ok("/tv photos panel shows the approved photo", await ev(`!!document.querySelector('.tv-photo-grid img') && document.body.textContent.includes('FN test photo')`));
await shot("tv-photos", false);
await send("Page.navigate", { url: "http://localhost:5173/overlay/break" }); await sleep(4000);
ok("break screen corner renders", await ev(`!!document.querySelector('.bc-corner')`));
await sleep(12500);
ok("…and takes turns (crowd photo after 12 s)", await ev(`!!document.querySelector('.bc-crowd img')`), await ev(`document.querySelector('.bc-corner')?.textContent.slice(0,60)`));
await shot("break-photo", false);

await fetch(`${env.SUPABASE_URL}/storage/v1/object/crowd/${ppath}`, { method: "DELETE", headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${sess.access_token}` } });
const real = errors.filter((e) => !/4455|obs|ws:\/\/|ERR_CONNECTION_REFUSED|favicon/i.test(e));
ok("no page errors", !real.length, real.join(" | "));
console.log(`\n${pass} passed, ${fail} failed`);
chrome.kill();
process.exit(fail ? 1 : 0);
