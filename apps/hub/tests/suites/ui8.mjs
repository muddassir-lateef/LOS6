// LOS6 test suite "ui8": Run of show, resume after reload, offline, shortcuts, export, results card.
// Run with: npm run test:ui -- ui8   (see tests/README.md). Never touches the real OBS; test rows are named FN… and removed.



import { at as page } from "../lib/site.mjs";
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

// Run of show, resume after a reload, connection lost, your own shortcuts, export everything,
// results card. Test rows are named FN… (run_clock.py deletes them); the one shared setting touched
// (the clock corner) is put back even if something fails.
import { readdirSync, existsSync, copyFileSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
const HD = { apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${sess.access_token}`, "Content-Type": "application/json" };
const api = async (path, method, body, prefer = "return=representation") => {
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, { method, headers: { ...HD, Prefer: prefer }, body: body && JSON.stringify(body) });
  const t = await r.text();
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${t}`);
  return t ? JSON.parse(t) : null;
};
const rpc = (fn, body) => api(`rpc/${fn}`, "POST", body);
const before = (await rest("hub_state?id=eq.1&select=state"))[0]?.state ?? {};
const clockBefore = before.show?.clock ?? "bl";
const restore = () => rpc("hub_patch", { patch: { show: { clock: clockBefore } } });
process.on("uncaughtException", async (e) => { console.log("CRASH", e.stack); await restore(); process.exit(1); });

// ---- test data: an upcoming set FN1 with a break before it, a finished set FN2 with two games
const pk = (ms) => { const d = new Date(ms + 5 * 3600_000); return { day: d.toISOString().slice(0, 10), hm: d.toISOString().slice(11, 16), h: d.getUTCHours() }; };
const now = Date.now();
const dayOf = (ms) => { const p = pk(ms); return p.h < 6 ? pk(ms - 24 * 3600_000).day : p.day; };
const DAY = dayOf(now);
const [fn1] = await api("series", "POST", { code: "FN1", label: "FN Match 1", stage: "group", best_of: 3, position: 98, status: "upcoming", team_a: 0, team_b: 1 });
const [fn2] = await api("series", "POST", { code: "FN2", label: "FN Match 2", stage: "show", best_of: 3, position: 99, status: "done", team_a: 2, team_b: 3 });
await api("series_games", "POST", [1, 2].map((g) => ({ series_id: fn2.id, game: g, map: g === 1 ? "Arabia" : "Arena", winner: "a", civs: [
  ...["Franks", "Britons", "Huns"].map((civ, i) => ({ side: "a", civ, player: `FN A${i + 1}`, position: i === 1 ? "pocket" : "flank" })),
  ...["Mayans", "Aztecs", "Goths"].map((civ, i) => ({ side: "b", civ, player: `FN B${i + 1}`, position: i === 1 ? "pocket" : "flank" })),
] })));
// each item on the schedule day of its own start (times before 06:00 belong to the day before, lib/runOfShow.ts
// planAt), so a run near 6 am doesn't put the break on the wrong day
const at = (a, b) => ({ day: dayOf(now + a * 60_000), starts: pk(now + a * 60_000).hm, ends: pk(now + b * 60_000).hm });
const item = (title, kind, a, b) => ({ ...at(a, b), title, kind });
const [brk, mt] = await api("schedule_items", "POST", [item("FN Buffer: next teams set up", "break", -25, 3), item("FN Match 1 — Test A vs Test B", "match", 3, 120)]);

await send("Page.enable"); await send("Runtime.enable"); await send("Network.enable");
const DL = join(OUT, "dl"); rmSync(DL, { recursive: true, force: true }); mkdirSync(DL, { recursive: true });
await send("Page.setDownloadBehavior", { behavior: "allow", downloadPath: DL.replace(/\//g, "\\") });
await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
await send("Page.navigate", { url: page("/__blank") }); await sleep(500);
await ev(`localStorage.clear(); localStorage.setItem(${JSON.stringify(KEY)}, ${JSON.stringify(JSON.stringify(sess))}); localStorage.setItem("los6.copilot","0"); localStorage.setItem("los6.livePart","air"); localStorage.setItem("los6.tour.v1." + ${JSON.stringify(sess.user.id)}, "done"); true`);
await send("Page.navigate", { url: page("/los6/#live") }); await sleep(7000);
const txt = (sel) => ev(`document.querySelector(${JSON.stringify(sel)})?.textContent ?? ''`);

// ---- Activity (froze the page before: it re-rendered forever)
await ev(`[...document.querySelectorAll('.dash-top button')].find(b => /Activity/.test(b.textContent)).click(); true`); await sleep(2500);
const t0 = Date.now();
const act = await ev(`({ open: !!document.querySelector('.act-feed'), rows: document.querySelectorAll('.act-list li').length })`);
ok("Activity opens and the page stays responsive", act?.open && act.rows > 0 && Date.now() - t0 < 1000, JSON.stringify(act) + ` ${Date.now() - t0} ms`);
const renders = await ev(`new Promise(r => { let n = 0; const o = new MutationObserver(() => n++); o.observe(document.querySelector('.act-feed'), { subtree: true, childList: true, attributes: true, characterData: true }); setTimeout(() => { o.disconnect(); r(n); }, 1500); })`);
ok("…and it's quiet when nothing changes", renders < 5, `${renders} changes in 1.5 s`);
await ev(`document.querySelector('.act-feed button[aria-label=Close]').click(); true`); await sleep(300);

// ---- 2. run of show
let ros = await txt(".ros");
ok("run of show: now = the break, next = FN Match 1, on time", /Now.*FN Buffer/.test(ros) && /Next.*FN Match 1/.test(ros) && /On time/.test(ros), ros.slice(0, 160));
ok("…and a heads-up before the break runs over", /Break ends in \d+ min: FN1/.test(ros), ros.match(/Break ends[^·]*/)?.[0]);
await shot("u8-ros-ontime", false);
// the break ran over: FN1 should have started 12 min ago
await api(`schedule_items?id=eq.${brk.id}`, "PATCH", at(-40, -12));
await api(`schedule_items?id=eq.${mt.id}`, "PATCH", at(-12, 100));
const mtStart = pk(now - 12 * 60_000).hm;
await ev(`dispatchEvent(new Event('los6:plan')); true`); await sleep(2500);
ros = await txt(".ros");
const late = Number(ros.match(/(\d+) min behind/)?.[1]);
ok("12 min late: says how far behind", late >= 12 && late <= 13, ros.slice(0, 120));
ok("…the heads-up says FN1 was due", /FN1 was due \d+ min ago/.test(ros));
await ev(`[...document.querySelectorAll('.dash-top button')].find(b => /Waiting for you/.test(b.getAttribute('aria-label') ?? '')).click(); true`); await sleep(500);
ok("…and so does Waiting for you", /FN1 was due/.test(await txt(".wait-list")));
await shot("u8-ros-late", false);
await ev(`document.body.click(); [...document.querySelectorAll('.dash-top button')].find(b => /Waiting for you/.test(b.getAttribute('aria-label') ?? '')).click(); true`); await sleep(300);
await ev(`[...document.querySelectorAll('.ros button')].find(b => /Push back/.test(b.textContent)).click(); true`); await sleep(700);
ok("Push back asks first", /Push back \d+ min/.test(await txt(".cfm-actions")));
await ev(`document.querySelector('.cfm-btn.is-ok').click(); true`); await sleep(3000);
const moved = (await rest(`schedule_items?id=eq.${mt.id}&select=starts`))[0]?.starts?.slice(0, 5);
const later = (await rest(`schedule_items?id=eq.${brk.id}&select=starts`))[0]?.starts?.slice(0, 5);
const plus = (hm, n) => { const [h, m] = hm.split(":").map(Number); const t = (h * 60 + m + n + 1440) % 1440; return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`; };
ok("…moves FN1 (and what's after it) later on the Schedule", moved === plus(mtStart, late), `${mtStart} → ${moved}`);
ok("…but not the break before it", later === pk(now - 40 * 60_000).hm, later);
await sleep(1500);
ros = await txt(".ros");
ok("…then the bar says on time", /On time/.test(ros), ros.slice(0, 100));
await send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "z", code: "KeyZ", windowsVirtualKeyCode: 90, modifiers: 2 });
await send("Input.dispatchKeyEvent", { type: "keyUp", key: "z", code: "KeyZ", windowsVirtualKeyCode: 90, modifiers: 2 }); await sleep(3000);
ok("Undo puts the times back", (await rest(`schedule_items?id=eq.${mt.id}&select=starts`))[0]?.starts?.slice(0, 5) === mtStart);

// ---- 3. resume after a reload: an unsaved Record form
await ev(`dispatchEvent(new CustomEvent('los6:go', { detail: { part: 'match', record: { series: ${JSON.stringify(fn1.id)}, game: 1 } } })); true`); await sleep(2500);
const pickMap = await ev(`(() => { const s = document.querySelector('.gl-edit .gl-top select'); if (!s) return null; const v = [...s.options].map(o => o.value).filter(Boolean)[3]; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, v); s.dispatchEvent(new Event('change', { bubbles: true })); return v; })()`);
await sleep(500);
ok("Record form: an unsaved change is kept in this browser", !!pickMap && await ev(`!!localStorage.getItem('los6.resume.record.' + ${JSON.stringify(fn1.id)} + '.1')`), pickMap);
await send("Page.navigate", { url: page("/__blank") }); await sleep(300);
await send("Page.navigate", { url: page("/los6/#live") }); await sleep(6000);
const res = await txt(".resume");
ok("after a reload: “You were recording FN1 game 1”", /recording FN1 game 1/.test(res), res.slice(0, 100));
await shot("u8-resume", false);
await ev(`[...document.querySelectorAll('.resume button')].find(b => /Continue/.test(b.textContent)).click(); true`); await sleep(2500);
const back = await ev(`({ note: document.querySelector('.gl-restored')?.textContent ?? '', map: document.querySelector('.gl-edit .gl-top select')?.value })`);
ok("Continue reopens the form with it, marked not saved yet", back.map === pickMap && /not saved yet/.test(back.note), JSON.stringify(back).slice(0, 120));
await ev(`[...document.querySelectorAll('.gl-restored button')].find(b => /Start over/.test(b.textContent)).click(); true`); await sleep(500);
ok("Start over empties it again", await ev(`document.querySelector('.gl-edit .gl-top select')?.value`) !== pickMap);
await ev(`[...document.querySelectorAll('.gl-row')].find(r => r.getAttribute('aria-expanded') === 'true').click(); true`); await sleep(500);
ok("closing the form forgets it", await ev(`!localStorage.getItem('los6.resume.record.' + ${JSON.stringify(fn1.id)} + '.1')`));

// ---- 6. connection lost: a change made offline is held, then sent
await ev(`localStorage.setItem("los6.livePart","air"); true`);
await ev(`document.querySelector('.dash-settings-btn').click(); true`); await sleep(600);
await send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }); await sleep(1500);
ok("offline: the red bar says so", /Offline/.test(await txt(".net")), await txt(".net"));
const target = clockBefore === "tr" ? "tl" : "tr";
await ev(`[...document.querySelectorAll('[aria-label="Clock corner"] button')].find(b => b.textContent === ${JSON.stringify(target === "tr" ? "Top right" : "Top left")}).click(); true`); await sleep(1500);
const netTxt = await txt(".net");
ok("…a change made now is held (1 waiting)", /1 waiting/.test(netTxt), netTxt);
await shot("u8-offline", false);
ok("…and hasn't reached the server yet", (await rest("hub_state?id=eq.1&select=state"))[0]?.state?.show?.clock === clockBefore);
await send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }); await sleep(5000);
ok("back online: “1 held change sent”", /Back online: 1 held change sent/.test(await txt(".net")), await txt(".net"));
ok("…and the change is saved for everyone", (await rest("hub_state?id=eq.1&select=state"))[0]?.state?.show?.clock === target);
await restore(); await sleep(800);

// ---- 9/10. export everything, results card (Settings → Event data)
await ev(`[...document.querySelectorAll('.set-row')].find(r => /Export everything/.test(r.textContent)).querySelector('button').click(); true`);
let zipName = null;
for (let i = 0; i < 40 && !zipName; i++) { await sleep(500); zipName = readdirSync(DL).find((f) => /^los6-export-.*\.zip$/.test(f)); }
ok("Export everything downloads a .zip", !!zipName, zipName ?? readdirSync(DL).join(","));
if (zipName) {
  const py = spawnSync((process.env.LOS6_PYTHON), ["-c", `
import zipfile, sys, json
z = zipfile.ZipFile(sys.argv[1]); bad = z.testzip()
names = z.namelist()
print(json.dumps({"bad": bad, "names": names, "results": z.read("results.csv").decode("utf-8-sig"), "games": z.read("games.csv").decode("utf-8-sig"), "readme": z.read("README.txt").decode()}))`, join(DL, zipName)], { encoding: "utf8" });
  const z = JSON.parse(py.stdout || "{}");
  const want = ["results.csv", "games.csv", "standings.csv", "teams.csv", "players.csv", "civs.csv", "maps.csv", "mvps.csv", "clips.csv", "predictors.csv", "indy-coins.csv", "recap.txt", "README.txt"];
  ok("…a valid zip with all 13 files", z.bad === null && want.every((w) => z.names?.includes(w)), py.stderr || JSON.stringify(z.names));
  const row = z.results?.split(/\r?\n/).find((l) => l.startsWith("FN2,"));
  ok("…results.csv has FN2 at 2–0 with its winner", !!row && /,2,0,/.test(row) && row.split(",")[7] === row.split(",")[3], row);
  ok("…games.csv has FN2's two games with maps", /FN2,1,Arabia/.test(z.games) && /FN2,2,Arena/.test(z.games));
}
await ev(`[...document.querySelectorAll('.set-row')].find(r => /Results card/.test(r.textContent)).querySelector('button').click(); true`);
let png = null;
for (let i = 0; i < 40 && !png; i++) { await sleep(500); png = readdirSync(DL).find((f) => /^los6-fn2-result.*\.png$/.test(f)); }
ok("Results card: the last finished set (FN2) as a .png", !!png, readdirSync(DL).join(","));
if (png) {
  await sleep(500);
  const b = readFileSync(join(DL, png));
  ok("…1080 × 1350", b.readUInt32BE(16) === 1080 && b.readUInt32BE(20) === 1350, `${b.readUInt32BE(16)}×${b.readUInt32BE(20)}`);
  copyFileSync(join(DL, png), join(OUT, "u8-card.png"));
}
ok("Settings says what was saved", /Downloaded the results card for FN2/.test(await txt(".set-note")), await txt(".set-note"));
await ev(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true`); await sleep(300);

// ---- 8. your own shortcuts
const press = async (k, code, vk, modifiers = 0) => { await send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: k, code, windowsVirtualKeyCode: vk, modifiers }); await send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: vk, modifiers }); await sleep(250); };
await ev(`dispatchEvent(new CustomEvent('los6:shortcuts', { detail: { edit: true } })); true`); await sleep(500);
ok("? sheet → Change keys lists every shortcut with a key button", await ev(`document.querySelectorAll('.kb-sheet .kb-bind').length`) === 15);
const bindBtn = (label) => ev(`[...document.querySelectorAll('.kb-sheet li')].find(l => l.textContent.includes(${JSON.stringify(label)})).querySelector('.kb-bind').click(); true`);
await bindBtn("Do the next step"); await sleep(200);
ok("…click one: “Press a key…”", /Press a key/.test(await txt(".kb-sheet li.is-waiting")));
await press("F13", "F13", 124);
const kb = async () => JSON.parse(await ev(`localStorage.getItem('los6.keys.v1') ?? '{}'`));
ok("…F13 (a Stream Deck key) now does the next step", (await kb()).nextStep === "F13");
await bindBtn("Save a clip"); await sleep(200);
await press("r", "KeyR", 82);
const k2 = await kb();
ok("…giving R to Save a clip takes it off instant replay, and says so", k2.clip === "R" && k2.replay === null && /has no key now/.test(await txt(".kb-note")), JSON.stringify({ clip: k2.clip, replay: k2.replay }));
await shot("u8-keys", false);
await ev(`[...document.querySelectorAll('.kb-foot button')].find(b => /Usual keys/.test(b.textContent)).click(); true`); await sleep(300);
const k3 = await kb();
ok("Usual keys puts them back (next step = Space)", k3.clip === "H" && k3.replay === "R" && k3.nextStep === "Space");
await bindBtn("Do the next step"); await sleep(200); await press("F13", "F13", 124);
await ev(`[...document.querySelectorAll('.kb-foot button')].find(b => /Done/.test(b.textContent)).click(); true`);
await press("Escape", "Escape", 27);
// (on another tab, so the real Next step button isn't pressed: M1 is live data)
await ev(`[...document.querySelectorAll('.dash-nav-item')].find(b => /Help/.test(b.textContent)).click(); true`); await sleep(800);
await ev(`window.__ns = 0; addEventListener('los6:nextstep', () => window.__ns++); true`);
await press("F13", "F13", 124);
ok("pressing F13 presses the Next step button", await ev(`window.__ns`) === 1);

// ---- recap page: a Picture button on each result
// ---- Live → Show flow: hidden until Settings → Show flow tab turns it on; a new browser opens Live on On air
await ev(`localStorage.removeItem("los6.livePart"); localStorage.removeItem("los6.flowTab"); true`);
await send("Page.navigate", { url: page("/__blank") }); await sleep(400);
await send("Page.navigate", { url: page("/los6/#live") }); await sleep(6000);
const off = await ev(`({ part: document.querySelector('.live-part[aria-current=page]')?.textContent ?? '', flow: [...document.querySelectorAll('.live-part')].some(b => /Show flow/.test(b.textContent)) })`);
ok("Show flow tab is off by default: Live opens on On air, no Show flow tab", /On air/.test(off?.part) && !off.flow, JSON.stringify(off));
await ev(`localStorage.setItem("los6.flowTab", "on"); localStorage.setItem("los6.livePart", "flow"); true`);
await send("Page.navigate", { url: page("/__blank") }); await sleep(400);
await send("Page.navigate", { url: page("/los6/#live") }); await sleep(6000);
const fl = await ev(`({ part: document.querySelector('.live-part[aria-current=page]')?.textContent ?? '', rail: document.querySelectorAll('.flow-rail li').length, now: document.querySelector('.flow-rail li.is-now')?.textContent ?? '', title: document.querySelector('.flow-title')?.textContent ?? '', go: document.querySelector('.flow-go b')?.textContent ?? '' })`);
ok("with the tab on, Show flow: a rail, a title and one next step", /Show flow/.test(fl?.part) && fl.rail >= 4 && !!fl.title, JSON.stringify(fl));
await shot("u8-flow", false);
const keys = await ev(`({ go: document.querySelector('.flow-go .flow-key')?.textContent ?? '', opts: [...document.querySelectorAll('.flow-opt .flow-key')].map(k => k.textContent), pre: !!document.querySelector('.flow-pre'), preHead: document.querySelector('.flow-pre-head')?.textContent ?? '' })`);
ok("…the big button and the other choices show their keys (Space / 1-4 unless rebound)", !!keys.go && keys.opts.length >= 1, JSON.stringify(keys));
ok("…Before a set: the Pre-show check lists what's ready", !/Before/.test(fl.now) || (keys.pre && /ready|All set/.test(keys.preHead)), JSON.stringify({ now: fl.now, pre: keys.preHead }));
await ev(`[...document.querySelectorAll('.flow-more button')][0]?.click(); true`); await sleep(500);
ok("…Full controls goes to On air", /On air/.test(await ev(`document.querySelector('.live-part[aria-current=page]')?.textContent ?? ''`)));
// the simulator: the button opens its bar (not started here: the sim suite runs one end to end)
await ev(`document.querySelector('.live-sim')?.click(); true`); await sleep(800);
const simBar = await ev(`({ bar: !!document.querySelector('.sim'), start: [...document.querySelectorAll('.sim button')].some(b => /Start simulation/.test(b.textContent)) || [...document.querySelectorAll('.sim button')].some(b => /End and put/.test(b.textContent)) })`);
ok("Simulator: the button opens the bar with Start (or End, if one is running)", simBar.bar && simBar.start, JSON.stringify(simBar));
await shot("u8-sim", false);
await ev(`localStorage.setItem("los6.simOpen","0"); true`);
// Graphics → Standings scene (twelve views in two groups) and Teams scene (three), one line each, a rotation
// switch on each (not switched on here: it would change what the real scenes show)
await ev(`[...document.querySelectorAll('.live-part')].find(b => b.textContent.includes('Graphics'))?.click(); true`); await sleep(1200);
const stv = await ev(`(() => { const gs = [...document.querySelectorAll('[aria-label^="Standings view"]')]; const ts = [...document.querySelectorAll('[aria-label^="Teams view"]')]; if (!gs.length) return null; gs[0].scrollIntoView({ block: "center" }); const b = gs.flatMap(g => [...g.querySelectorAll('button')]); const t = ts.flatMap(g => [...g.querySelectorAll('button')]); return { groups: gs.length, n: b.length, teams: t.map(x => x.textContent).join(), tallest: Math.max(...b.concat(t).map(x => x.getBoundingClientRect().height)), spill: gs.concat(ts).some(g => g.scrollWidth > g.clientWidth + 1), rotate: document.querySelectorAll('.st-switch input[type=checkbox]').length, hints: b.concat(t).every(x => x.title) }; })()`);
ok("Standings scene: 12 views in 2 groups; Teams scene: Head to head, Team profile, Player leaders, Crowd ratings; one-line buttons, hints, a Rotate switch each", stv && stv.groups === 2 && stv.n === 12 && stv.teams === "Head to head,Team profile,Player leaders,Crowd ratings" && stv.tallest <= 44 && !stv.spill && stv.rotate === 2 && stv.hints, JSON.stringify(stv));
await shot("u8-standings-views", false);
// Graphics → Venue TVs: a tab per TV, the three modes, the slide picker with overlay scenes, takeover, saved lists
const tvc = await ev(`(() => { const c = document.querySelector('.tvs'); if (!c) return null; c.scrollIntoView({ block: "start" }); const opts = [...c.querySelectorAll('.tvs-pick select option')].map(o => o.value); return { tabs: c.querySelectorAll('.tvs-tabs [role=tab]').length, modes: c.querySelectorAll('.tvs-modes button').length, overlays: opts.filter(v => v.startsWith('ovl:')).length, custom: opts.includes('text:') && opts.includes('qr:'), take: !!c.querySelector('.tvs-take'), presets: c.querySelectorAll('.tvs-preset').length }; })()`);
ok("Venue TVs: a tab per TV (2), 3 modes, overlay scenes and custom slides to add, takeover, saved lists", tvc && tvc.tabs >= 2 && tvc.modes === 3 && tvc.overlays >= 25 && tvc.custom && tvc.take && tvc.presets >= 4, JSON.stringify(tvc));
await shot("u8-venue-tvs", false);
// Live → Automations: every ready-made one listed (marked Ready-made, no Delete, Copy to change), apart from your own
await ev(`[...document.querySelectorAll('.dash-nav-item')].find(b => /Automations/.test(b.textContent)).click(); true`); await sleep(2500);
const au = await ev(`({ ready: document.querySelectorAll('.auto-item.is-ready').length, readyTags: document.querySelectorAll('.auto-kind.ready').length, readyDelete: document.querySelectorAll('.auto-item.is-ready button[aria-label^=Delete]').length, copy: [...document.querySelectorAll('.auto-item.is-ready button')].filter(b => /Copy to change/.test(b.textContent)).length, secs: [...document.querySelectorAll('.auto-sec')].map(h => h.textContent.trim()).join('|'), victory: [...document.querySelectorAll('.auto-item.is-ready .auto-name')].some(n => /victory takeover/.test(n.textContent)) })`);
ok("Automations: all 18 ready-made ones, marked, no Delete, Copy to change; Your own apart; the victory takeover among them", au.ready >= 18 && au.readyTags === au.ready && au.readyDelete === 0 && au.copy === au.ready && /Ready-made/.test(au.secs) && /Your/.test(au.secs) && au.victory, JSON.stringify(au));
await shot("u8-automations", false);
// the sidebar's Pages: the app's other pages, each opening in a new tab
const pg = await ev(`(() => { const a = [...document.querySelectorAll('.dash-pages a.dash-page')]; a[0]?.scrollIntoView({ block: "center" }); return { n: a.length, newTab: a.every((x) => x.target === "_blank"), hrefs: a.map((x) => x.getAttribute('href')).join(' ') }; })()`);
ok("sidebar → Pages: screens, public pages and printouts (posters, recap, TVs, handbook, day sheets…), each in a new tab", pg.n >= 15 && pg.newTab && ["/posters", "/recap", "/tv?screen=1", "/handbook", "/daysheets", "/showmatch-guide", "/overlays", "/draft"].every((h) => pg.hrefs.includes(h)), pg.hrefs);
await shot("u8-pages", false);
const sc = await ev(`(() => { const n = document.querySelector('.dash-nav'); const before = n.scrollTop; n.scrollTop = 10000; const r = { over: n.scrollHeight > n.clientHeight, moved: n.scrollTop > before, foot: document.querySelector('.dash-side-foot').getBoundingClientRect().bottom <= innerHeight + 1, last: (() => { const l = [...n.querySelectorAll('a, button')].pop().getBoundingClientRect(); return l.bottom <= n.getBoundingClientRect().bottom + 1; })() }; n.scrollTop = 0; return r; })()`);
ok("sidebar scrolls when it's taller than the window; Settings stays on screen; the last page link can be reached", (!sc.over || (sc.moved && sc.last)) && sc.foot, JSON.stringify(sc));
// Live → Show flow before anything is played today: Doors open with the Ready list; the status chips in the Live row
await ev(`[...document.querySelectorAll('.dash-nav-item')].find(b => /Live/.test(b.textContent)).click(); true`); await sleep(800);
await ev(`[...document.querySelectorAll('.live-part')].find(b => /Show flow/.test(b.textContent))?.click(); true`); await sleep(2500);
const doors = await ev(`({ title: document.querySelector('.flow-title')?.textContent ?? '', ready: document.querySelectorAll('.flow-ready .ready-list li').length, tvs: !!document.querySelector('.flow-ready li') && [...document.querySelectorAll('.flow-ready li b')].some(b => /Venue TVs/.test(b.textContent)), chips: [...document.querySelectorAll('.live-status .ls-chip')].map(c => c.textContent).join('|') })`);
ok("Live: status chips OBS / stream / TVs in the row with the parts", /OBS (on|off)/.test(doors.chips) && /live/i.test(doors.chips) && /TVs \d+\/\d+/.test(doors.chips), doors.chips);
// (this suite has a finished test set, FN2, so the flow is on its MVP step; Doors open itself is checked in feat2)
if (/Doors open/.test(doors.title)) ok("Show flow: Doors open shows the Ready list, with the venue TVs", doors.ready >= 10 && doors.tvs, JSON.stringify(doors));
await shot("u8-doors", false);
// event-day mode: the day's tabs, the rest under More
await ev(`localStorage.setItem("los6.eventDay", "1"); location.reload(); true`); await sleep(6000);
const ed = await ev(`({ items: [...document.querySelectorAll('.dash-nav button.dash-nav-item')].map(b => b.textContent.trim()), more: !!document.querySelector('.dash-more') })`);
ok("event-day mode: Live, Automations, Schedule, Casting, Show match, Checklist, Help, and More", ed.more && ["Live", "Automations", "Schedule", "Casting", "Show match", "Checklist", "Help"].every((x) => ed.items.some((i) => i.startsWith(x))) && !ed.items.some((i) => /^Users|^Prizes|^Food/.test(i)), JSON.stringify(ed.items));
await shot("u8-eventday", false);
await ev(`document.querySelector('.dash-more')?.click(); true`); await sleep(400);
ok("…More shows the rest", await ev(`[...document.querySelectorAll('.dash-nav button.dash-nav-item')].some(b => /Users|Prizes|Food/.test(b.textContent))`));
await ev(`localStorage.setItem("los6.eventDay", "0"); location.reload(); true`); await sleep(6000);

await send("Page.navigate", { url: page(`/recap?day=${DAY}`) }); await sleep(5000);
ok("/recap: FN2 has a Picture button", await ev(`[...document.querySelectorAll('.rc-series')].some(a => a.textContent.includes('FN2') && a.querySelector('.rc-card-btn'))`));

// ---- phone: the run-of-show bar fits
await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await ev(`localStorage.setItem("los6.livePart","air"); true`);
await send("Page.navigate", { url: page("/los6/#live") }); await sleep(6000);
ok("phone: the run-of-show bar shows", /Run of show/.test(await txt(".ros")));
ok("phone: no sideways scrolling", await ev(`(() => { const y = scrollY; scrollTo(500, y); const moved = scrollX > 0; scrollTo(0, y); return !moved; })()`));
await shot("u8-phone", false);
await ev(`localStorage.setItem("los6.livePart","flow"); true`);
await send("Page.navigate", { url: page("/__blank") }); await sleep(400);
await send("Page.navigate", { url: page("/los6/#live") }); await sleep(6000);
ok("phone: Show flow fits (no sideways scrolling)", !!(await ev(`!!document.querySelector('.flow-title')`)) && await ev(`(() => { const y = scrollY; scrollTo(500, y); const moved = scrollX > 0; scrollTo(0, y); return !moved; })()`));
await shot("u8-flow-phone", false);

await restore();
const real = errors.filter((e) => !/4455|obs|ws:\/\/|ERR_CONNECTION_REFUSED|ERR_INTERNET_DISCONNECTED|Failed to fetch|favicon/i.test(e));
ok("no page errors", !real.length, real.join(" | "));
console.log(`\n${pass} passed, ${fail} failed`);
chrome.kill();
process.exit(fail ? 1 : 0);
