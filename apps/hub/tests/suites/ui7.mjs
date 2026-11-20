// LOS6 test suite "ui7": First-time tour, feature switches, phone layout.
// Run with: npm run test:ui -- ui7   (see tests/README.md). Never touches the real OBS; test rows are named FN… and removed.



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

// Feature switches, the first-time tour, the phone pass. The one shared switch touched (the phone
// remote) is always switched back on, even if something fails.
const HD = { apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${sess.access_token}`, "Content-Type": "application/json" };
const rpc = async (fn, body) => (await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: "POST", headers: HD, body: JSON.stringify(body) })).json();
const featuresBefore = (await rest("hub_state?id=eq.1&select=state"))[0]?.state?.features ?? {};
const restore = () => rpc("hub_patch", { patch: { features: { ...featuresBefore, remote: featuresBefore.remote ?? true } } });
process.on("uncaughtException", async (e) => { console.log("CRASH", e.message); await restore(); process.exit(1); });

await send("Page.enable"); await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
await send("Page.navigate", { url: "http://localhost:5173/__blank" }); await sleep(500);
// no tour key: a first-time visit
await ev(`localStorage.clear(); localStorage.setItem(${JSON.stringify(KEY)}, ${JSON.stringify(JSON.stringify(sess))}); localStorage.setItem("los6.copilot","0"); localStorage.setItem("los6.livePart","air"); true`);
await send("Page.navigate", { url: "http://localhost:5173/los6/#live" }); await sleep(7000);
const t1 = await ev(`document.querySelector('.tour-card')?.textContent ?? ''`);
ok("first visit: the tour starts by itself on the status pill", /How things are/.test(t1) && /1 of 9/.test(t1), t1.slice(0, 80));
await shot("u7-tour-1", false);
await ev(`[...document.querySelectorAll('.tour-card button')].find(b => /Next/.test(b.textContent)).click(); true`); await sleep(1200);
const t2 = await ev(`document.querySelector('.tour-card')?.textContent ?? ''`);
ok("Next → Waiting for you", /Waiting for you/.test(t2), t2.slice(0, 60));
await ev(`[...document.querySelectorAll('.tour-card button')].find(b => /Next/.test(b.textContent)).click(); true`); await sleep(1500);
const t3 = await ev(`document.querySelector('.tour-card')?.textContent ?? ''`);
ok("Next → Run of show or Next step", /Run of show|Next step/.test(t3), t3.slice(0, 60));
await shot("u7-tour-3", false);
await ev(`[...document.querySelectorAll('.tour-card button')].find(b => /Skip/.test(b.textContent)).click(); true`); await sleep(500);
ok("Skip ends it", await ev(`!document.querySelector('.tour-card')`));
await send("Page.navigate", { url: "http://localhost:5173/__blank" }); await sleep(300);
await send("Page.navigate", { url: "http://localhost:5173/los6/#live" }); await sleep(5000);
ok("…and it doesn't come back on the next visit", await ev(`!document.querySelector('.tour-card')`));
await ev(`dispatchEvent(new Event('los6:tour')); true`); await sleep(1500);
ok("Settings / ? can start it again", await ev(`/How things are/.test(document.querySelector('.tour-card')?.textContent ?? '')`));
await ev(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true`); await sleep(300);
ok("Esc ends it", await ev(`!document.querySelector('.tour-card')`));

// feature switches
await ev(`document.querySelector('.dash-settings-btn').click(); true`); await sleep(500);
const feats = await ev(`(() => { const t = document.querySelector('.set-sheet')?.textContent ?? ''; return ['Clip of the day','MVP votes','Crowd photos','Predictor of the day','Phone replay remote'].filter(x => t.includes(x)).length; })()`);
ok("Settings → Features: the five optional features", feats === 5, feats);
await ev(`[...document.querySelectorAll('.set-sheet h3')].find(h => h.textContent === 'Features')?.scrollIntoView(); true`); await sleep(300);
await shot("u7-features", false);
await ev(`[...document.querySelectorAll('.set-row')].find(r => r.textContent.includes('Phone replay remote')).querySelector('input').click(); true`); await sleep(1500);
const st = (await rest("hub_state?id=eq.1&select=state"))[0]?.state?.features;
ok("switching the phone remote off saves it for everyone", st?.remote === false, JSON.stringify(st));
await ev(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true`); await sleep(300);
await send("Page.navigate", { url: "http://localhost:5173/remote" }); await sleep(4500);
ok("/remote then says it's switched off", await ev(`/switched off/.test(document.body.textContent)`));
await send("Page.navigate", { url: "http://localhost:5173/__blank" }); await sleep(300);
await send("Page.navigate", { url: "http://localhost:5173/los6/#live" }); await sleep(5000);
await ev(`document.querySelector('.dash-settings-btn').click(); true`); await sleep(500);
await ev(`[...document.querySelectorAll('.set-row')].find(r => r.textContent.includes('Phone replay remote')).querySelector('input').click(); true`); await sleep(1500);
ok("switched back on", (await rest("hub_state?id=eq.1&select=state"))[0]?.state?.features?.remote !== false);
await restore();

// a mid-sized window (a laptop with the browser not maximised): every tab can be reached
await send("Emulation.setDeviceMetricsOverride", { width: 854, height: 600, deviceScaleFactor: 1, mobile: false });
await ev(`localStorage.setItem("los6.tour.v1." + ${JSON.stringify(sess.user.id)}, "done"); true`);
await send("Page.navigate", { url: "http://localhost:5173/__blank" }); await sleep(300);
await send("Page.navigate", { url: "http://localhost:5173/los6/#live" }); await sleep(6000);
await shot("ui7-854", false);
const mid = await ev(`(() => { const W = document.documentElement.clientWidth; const items = [...document.querySelectorAll('.dash-nav .dash-nav-item')]; const cut = items.filter(e => { const r = e.getBoundingClientRect(); return r.right > W + 1 || r.left < -1; }).map(e => e.textContent.trim()); const out = [...document.querySelectorAll('.dash-side-foot button, .dash-side-foot .user-name')].filter(e => e.getBoundingClientRect().right > W + 1).length; const nm = document.querySelector('.dash-side-foot .user-name'); const small = nm?.querySelector('small'); const nameOk = !!nm && !!small && nm.getBoundingClientRect().width >= 48 && small.getBoundingClientRect().top >= nm.getBoundingClientRect().top + 10; return { items: items.length, cut, out, nameOk, sideways: document.documentElement.scrollWidth > W + 1, W }; })()`);
ok("854 px window: every dashboard tab is on screen (none hidden off the edge)", mid && mid.items > 8 && !mid.cut.length, JSON.stringify(mid));
ok("854 px window: settings, theme, account name and sign-out fit, no sideways scrolling", mid && !mid.out && mid.nameOk && !mid.sideways, JSON.stringify(mid));

// phone pass
await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await ev(`localStorage.setItem("los6.livePart","match"); localStorage.setItem("los6.tour.v1." + ${JSON.stringify(sess.user.id)}, "done"); true`);
await send("Page.navigate", { url: "http://localhost:5173/__blank" }); await sleep(300);
await send("Page.navigate", { url: "http://localhost:5173/los6/#live" }); await sleep(6000);
const taps = await ev(`(() => { const all = [...document.querySelectorAll('.dash-main .btn, .dash-main select, .dash-main .input')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; }); return { all: all.length, small: all.filter(e => e.getBoundingClientRect().height < 40).length }; })()`);
ok("phone: buttons, menus and boxes are thumb-sized (40 px+)", taps.all > 20 && taps.small === 0, JSON.stringify(taps));
const rows = await ev(`(() => { const r = document.querySelector('.bcx-srow'); const t = r?.querySelector('.bcx-teams'); return r && t ? Math.round(t.getBoundingClientRect().width / r.getBoundingClientRect().width * 100) : 0; })()`);
ok("phone: series list teams get the full width", rows > 85, `${rows}%`);
await ev(`[...document.querySelectorAll('.gl-row')][0]?.click(); true`); await sleep(1000);
const civ = await ev(`(() => { const row = document.querySelector('.gl-edit .gl-civ:not(.gl-civ-head)'); if (!row) return null; const s = row.querySelectorAll('select'); return { civ: Math.round(s[0].getBoundingClientRect().width), player: Math.round(s[1].getBoundingClientRect().width), sameRow: Math.abs(s[1].getBoundingClientRect().top - s[2].getBoundingClientRect().top) < 4 }; })()`);
ok("phone: record form = civ full width, then player and position side by side", civ && civ.civ > civ.player * 1.7 && civ.sameRow, JSON.stringify(civ));
const strip = await ev(`(async () => { const n = document.querySelector('.dash-nav'); const before = n.scrollLeft; n.dispatchEvent(new WheelEvent('wheel', { deltaY: 200, bubbles: true, cancelable: true })); await new Promise(r => setTimeout(r, 300)); return { scrolls: n.scrollWidth > n.clientWidth, moved: n.scrollLeft > before, fade: n.classList.contains('more-right') || n.classList.contains('more-left') }; })()`);
ok("phone: the tab row swipes, a mouse wheel scrolls it, and the edge fades where there are more tabs", strip && strip.scrolls && strip.moved && strip.fade, JSON.stringify(strip));
const overflow = await ev(`(() => { const y = scrollY; scrollTo(500, y); const moved = scrollX > 0; scrollTo(0, y); return !moved; })()`);
ok("phone: no sideways scrolling", overflow);

const real = errors.filter((e) => !/4455|obs|ws:\/\/|ERR_CONNECTION_REFUSED|favicon/i.test(e));
ok("no page errors", !real.length, real.join(" | "));
console.log(`\n${pass} passed, ${fail} failed`);
chrome.kill();
process.exit(fail ? 1 : 0);
