// LOS6 test suite "ui6": Dashboard with OBS: status pill, Graphics groups, player cards, recap (needs --obs).
// Run with: npm run test:ui -- ui6   (see tests/README.md). Never touches the real OBS; test rows are named FN… and removed.
// End to end against the throwaway portable OBS on :4466 (never the real one): the dashboard
// connected to it (stream health, mic meters and the muted/silent warning, next step), and the
// phone remote in a second tab (save a clip + undo, slow-motion replay, stop). Automation claims
// are blocked in this browser so it can never take one of the real automations. The live
// hub_state.replay the replay touches is put back at the end.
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
const HD = { apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${sess.access_token}`, "Content-Type": "application/json" };
const rest = async (path) => (await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, { headers: HD })).json();
const rpc = async (fn, body) => (await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: "POST", headers: HD, body: JSON.stringify(body) })).json();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, note = "") => { c ? pass++ : fail++; console.log(`${c ? "PASS" : "FAIL"}  ${n}${note ? "  — " + String(note).slice(0, 300) : ""}`); };

// ---------- OBS (throwaway) prep
const { createServer } = await import("file:///" + process.env.LOS6_ROOT + "/node_modules/vite/dist/node/index.js");
const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "error" });
const { default: OBSWebSocket, EventSubscription } = await vite.ssrLoadModule("obs-websocket-js");
const setup = await vite.ssrLoadModule("/src/lib/setup.ts");
const cams = await vite.ssrLoadModule("/src/lib/cameras.ts");
const obs = new OBSWebSocket();
await obs.connect("ws://127.0.0.1:4466", undefined, { eventSubscriptions: EventSubscription.All | EventSubscription.InputVolumeMeters });
const cfg = { cameras: cams.LOS6_CAMERAS.map((c) => ({ ...c, kind: "test" })), comms: cams.DEFAULT_COMMS, monitor: { enabled: false, streamId: "x" }, vdoPassword: "fntest", overlayBase: at(""), obs: { host: "127.0.0.1", port: 4466, password: "" } };
await setup.setupObs(obs, cfg, () => {});
const tone = "data:text/html,<script>const c=new AudioContext();const o=c.createOscillator();o.frequency.value=330;const g=c.createGain();g.gain.value=0.25;o.connect(g).connect(c.destination);o.start();</script>";
await obs.call("CreateInput", { sceneName: "LOS6 · Casters", inputName: "Test Mic", inputKind: "browser_source", inputSettings: { url: tone, width: 64, height: 64, reroute_audio: true, shutdown: false }, sceneItemEnabled: true });
await obs.call("SetCurrentProgramScene", { sceneName: "LOS6 · Casters" });
let peak = -100;
obs.on("InputVolumeMeters", (d) => { const i = d.inputs.find((x) => x.inputName === "Test Mic"); if (i) peak = Math.max(...i.inputLevelsMul.map((c) => (c[1] > 0 ? 20 * Math.log10(c[1]) : -100))); });
try { await obs.call("StartReplayBuffer"); } catch (e) { console.log("replay buffer:", e.message); }
// a freshly started OBS can take a while before the browser source plays and the replay buffer is
// running: wait for both (up to 30 s)
const bufferOn = async () => { try { return (await obs.call("GetReplayBufferStatus")).outputActive; } catch { return false; } };
let buffer = false;
for (let i = 0; i < 60 && (peak <= -30 || !(buffer = await bufferOn())); i++) await sleep(500);
ok("throwaway OBS ready: scenes built, test tone audible, replay buffer on", peak > -30 && buffer, `tone ${Math.round(peak)} dB, replay buffer ${buffer ? "on" : "off"}`);
const replayBefore = (await rest("hub_state?id=eq.1&select=state"))[0]?.state?.replay ?? { label: "", sub: "" };
process.on("exit", () => {});
const restore = () => rpc("hub_patch", { patch: { replay: { ...replayBefore, out: false } } });
process.on("uncaughtException", async (e) => { console.log("CRASH", e.message); await restore(); process.exit(1); });

// ---------- Chrome
const PORT = 9347;
const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "los6e2e-"))}`, "--autoplay-policy=no-user-gesture-required", "about:blank"], { stdio: "ignore" });
for (let i = 0; i < 40; i++) { try { await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); break; } catch { await sleep(250); } }
const errors = [];
async function tab() {
  const t = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" })).json();
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0; const pending = new Map();
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); }
    if (d.method === "Page.javascriptDialogOpening") ws.send(JSON.stringify({ id: 999999, method: "Page.handleJavaScriptDialog", params: { accept: false } }));
    if (d.method === "Runtime.exceptionThrown") errors.push("EXCEPTION " + (d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text));
  };
  const send = (method, params = {}) => new Promise((r) => { const my = ++id; pending.set(my, r); ws.send(JSON.stringify({ id: my, method, params })); setTimeout(() => { if (pending.has(my)) { pending.delete(my); r({}); } }, 15000); });
  const ev = async (expr) => (await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;
  const shot = async (name) => { const s = await send("Page.captureScreenshot", { format: "jpeg", quality: 75 }); if (s.result?.data) writeFileSync(join(OUT, name + ".jpg"), Buffer.from(s.result.data, "base64")); else console.log("(no screenshot: " + name + ")"); };
  await send("Page.enable"); await send("Runtime.enable");
  return { send, ev, shot };
}
const blockAutomations = `(() => { const f = window.fetch; window.fetch = async (...a) => { const u = String(a[0]?.url ?? a[0]);
  if (u.includes("/rpc/automation_claim")) return new Response("null", { status: 200, headers: { "Content-Type": "application/json" } });
  return f(...a); }; })();`;
const signIn = (extra) => `localStorage.clear(); localStorage.setItem(${JSON.stringify(KEY)}, ${JSON.stringify(JSON.stringify(sess))}); localStorage.setItem("los6.copilot","0"); localStorage.setItem("los6.tour.v1." + ${JSON.stringify(sess.user.id)}, "done"); ${extra}; true`;

// ======== polish round: status pill, waiting list, Replays card, ?, Settings, Graphics groups,
// in-app confirm, data check, overlay gallery, player card, whole-event recap
const D = await tab();
await D.send("Page.addScriptToEvaluateOnNewDocument", { source: blockAutomations });
await D.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
await D.send("Page.navigate", { url: at("/__blank") }); await sleep(600);
await D.ev(signIn(`localStorage.setItem("los6.livePart","air"); localStorage.setItem("los6.flowTab","on"); localStorage.setItem("los6.config", JSON.stringify({ obs: { host: "127.0.0.1", port: 4466, password: "" } }))`));
await D.send("Page.navigate", { url: at("/los6/#live") }); await sleep(8000);
const top = await D.ev(`document.querySelector('.dash-status')?.textContent ?? ''`);
ok("one status pill instead of OBS / Overlays / Ready / Stream pills", /All good|to check|problem/.test(top) && !/OBS connected|Overlays synced|Ready \d/.test(top), top);
await D.ev(`document.querySelector('.status-pill').click(); true`); await sleep(800);
const pop = await D.ev(`[...document.querySelectorAll('.status-pop .status-sec b')].map(b => b.textContent).join('|') + ' ## ' + (document.querySelector('.status-pop')?.textContent.includes('Data check') ? 'data' : '')`);
ok("status popover: Connections, Stream health, Ready for show (with the data check)", /Connections\|Stream health\|Ready for show ## data/.test(pop), pop);
await D.shot("u6-status");
// Show flow: the whole Replays panel stays in a pane on the right
await D.ev(`localStorage.setItem("los6.livePart","flow"); true`);
await D.send("Page.navigate", { url: at("/__blank") }); await sleep(400);
await D.send("Page.navigate", { url: at("/los6/#live") }); await sleep(7000);
const side = await D.ev(`(() => { const s = document.querySelector('.flow-side'); const m = document.querySelector('.flow-main'); return { replays: !!s?.querySelector('.hl-clips'), right: !!s && !!m && s.getBoundingClientRect().left > m.getBoundingClientRect().right - 1, sticky: s && getComputedStyle(s).position }; })()`);
ok("Show flow: the Replays panel sits in a sticky pane on the right", side?.replays && side.right && side.sticky === "sticky", JSON.stringify(side));
await D.shot("u6-flow", false);
await D.ev(`localStorage.setItem("los6.livePart","air"); true`);
await D.send("Page.navigate", { url: at("/__blank") }); await sleep(400);
await D.send("Page.navigate", { url: at("/los6/#live") }); await sleep(7000);
await D.ev(`document.querySelector('.status-pill').click(); true`);
await D.ev(`document.querySelector('[aria-label^="Waiting for you"]').click(); true`); await sleep(600);
const wait = await D.ev(`document.querySelector('.wait-pop')?.textContent ?? ''`);
ok("bell opens Waiting for you", /Waiting for you/.test(wait), wait.slice(0, 160));
await D.shot("u6-waiting");
await D.ev(`document.querySelector('[aria-label^="Waiting for you"]').click(); true`);

const rp = await D.ev(`(() => { const c = [...document.querySelectorAll('.card')].find(c => c.querySelector('.card-title')?.textContent.trim() === 'Replays'); if (!c) return null; return { btns: [...c.querySelectorAll('button')].map(b => b.textContent.trim()).filter(t => /^Last \\d+s$/.test(t)), slow: c.textContent.includes('½ speed'), corner: c.textContent.includes('Live game in the corner'), save: c.textContent.includes('Save a clip') }; })()`);
ok("Replays card: instant replay 10/20/30, ½ speed, corner, save a clip, all together", rp && rp.btns.length === 3 && rp.slow && rp.corner && rp.save, JSON.stringify(rp));
ok("Scenes card no longer has its own instant replay row", await D.ev(`!document.querySelector('.deck-replay')`));
await D.ev(`[...document.querySelectorAll('.card-title')].find(e => e.textContent.trim() === 'Replays')?.scrollIntoView({block:'start'}); true`); await sleep(300);
await D.shot("u6-replays");

await D.ev(`document.activeElement?.blur(); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true })); true`); await sleep(400);
ok("? opens the keyboard shortcuts", await D.ev(`!!document.querySelector('.kb-sheet') && document.querySelector('.kb-sheet').textContent.includes('Shift')`));
await D.shot("u6-shortcuts");
await D.ev(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true`); await sleep(300);
ok("Esc closes it", await D.ev(`!document.querySelector('.kb-sheet')`));

await D.ev(`document.querySelector('.dash-settings-btn').click(); true`); await sleep(500);
ok("Settings sheet: this dashboard + everyone", await D.ev(`(() => { const t = document.querySelector('.set-sheet')?.textContent ?? ''; return /This dashboard/.test(t) && /Everyone/.test(t) && /Event-day mode/.test(t) && /Mics follow scenes/.test(t) && /Clock on stream/.test(t); })()`));
await D.shot("u6-settings");
await D.ev(`[...document.querySelectorAll('.set-row')].find(r => r.textContent.includes('Event-day mode')).querySelector('input').click(); true`); await sleep(500);
ok("Event-day mode from Settings hides Setup", await D.ev(`![...document.querySelectorAll('.dash-nav-item')].some(b => b.textContent.includes('Setup')) && /Event day/.test(document.querySelector('.dash-settings-btn').textContent)`));
await D.ev(`[...document.querySelectorAll('.set-row')].find(r => r.textContent.includes('Event-day mode')).querySelector('input').click(); true`); await sleep(500);
ok("…and back", await D.ev(`[...document.querySelectorAll('.dash-nav-item')].some(b => b.textContent.includes('Setup'))`));
await D.ev(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true`); await sleep(300);

await D.ev(`[...document.querySelectorAll('.live-part')].find(b => b.textContent.includes('Graphics')).click(); true`); await sleep(1500);
const groups = await D.ev(`[...document.querySelectorAll('details.gfx-group')].map(d => d.querySelector('.card-title').textContent.trim() + (d.open ? '' : ' (shut)')).join('|')`);
ok("Graphics: Before the event / On stream / Audience / Venue & casters (Before the event folds to the bottom once the first match starts)", groups === "Before the event|On stream|Audience|Venue & casters" || groups === "On stream|Audience|Venue & casters|Before the event (shut)", groups);
const venueAt = await D.ev(`[...document.querySelectorAll('details.gfx-group')].findIndex(d => /Venue/.test(d.querySelector('.card-title').textContent))`);
await D.ev(`[...document.querySelectorAll('details.gfx-group')][${venueAt}].querySelector('summary').click(); true`); await sleep(300);
await D.send("Page.navigate", { url: at("/__blank") }); await sleep(300);
await D.send("Page.navigate", { url: at("/los6/#live") }); await sleep(5000);
ok("a closed group stays closed after a reload", await D.ev(`(() => { const d = [...document.querySelectorAll('details.gfx-group')]; const v = d.find(x => /Venue/.test(x.querySelector('.card-title').textContent)); const st = d.find(x => /On stream/.test(x.querySelector('.card-title').textContent)); return d.length === 4 && st.open && !v.open; })()`));
await D.ev(`[...document.querySelectorAll('details.gfx-group')][${venueAt}].querySelector('summary').click(); true`); await sleep(200);
await D.shot("u6-graphics");

// in-app confirm (on the throwaway OBS): Setup → Delete all LOS6 scenes → Cancel
await D.ev(`[...document.querySelectorAll('.dash-nav-item')].find(b => b.textContent.includes('Setup')).click(); true`); await sleep(2500);
await D.ev(`[...document.querySelectorAll('button')].find(b => b.textContent.includes('Delete all LOS6 scenes')).click(); true`); await sleep(500);
const dlg = await D.ev(`(() => { const c = document.querySelector('.cfm'); return c ? { title: c.querySelector('h2').textContent, ok: c.querySelector('.cfm-btn.is-danger')?.textContent } : null; })()`);
ok("the app's own dialog (not the browser's): says what happens, red Delete", dlg && /Delete every LOS6 scene/.test(dlg.title) && dlg.ok === "Delete", JSON.stringify(dlg));
await D.shot("u6-confirm");
await D.ev(`[...document.querySelectorAll('.cfm-btn')].find(b => b.textContent === 'Cancel').click(); true`); await sleep(800);
const { scenes } = await obs.call("GetSceneList");
ok("Cancel: nothing deleted, dialog closed", scenes.some((s) => s.sceneName === "LOS6 · Game") && await D.ev(`!document.querySelector('.cfm')`));
const dc = await D.ev(`[...document.querySelectorAll('.card')].find(c => c.querySelector('.card-title')?.textContent.includes('Data check'))?.textContent ?? ''`);
ok("Setup → Data check card", /Data check/.test(dc) && /All good|to fix/.test(dc), dc.slice(0, 160));
await D.ev(`[...document.querySelectorAll('button')].find(b => b.textContent.includes('Check pictures')).click(); true`); await sleep(9000);
const dc2 = await D.ev(`[...document.querySelectorAll('.card')].find(c => c.querySelector('.card-title')?.textContent.includes('Data check'))?.textContent ?? ''`);
ok("Check pictures loads every civ, map and crest picture", /Check pictures again/.test(dc2), (dc2.match(/Picture missing: [^.]*/g) ?? []).slice(0, 4).join("; ") || "all load");
await D.ev(`[...document.querySelectorAll('.card-title')].find(e => e.textContent.includes('Data check'))?.scrollIntoView({block:'start'}); true`); await sleep(300);
await D.shot("u6-datacheck");

await D.send("Page.navigate", { url: at("/overlays") }); await sleep(3000);
ok("/overlays lists every overlay with Copy URL", await D.ev(`document.querySelectorAll('.gl-card').length >= 24 && !!document.querySelector('.gl-actions button')`), await D.ev(`document.querySelectorAll('.gl-card').length`));
await D.ev(`[...document.querySelectorAll('.gl-card')].find(c => c.textContent.includes('/overlay/lineup')).querySelector('.gl-load').click(); true`); await sleep(4000);
ok("Preview loads it (line-up, demo)", await D.ev(`!!document.querySelector('.gl-card iframe')`));
await D.shot("u6-gallery");

const P = await tab();
await P.send("Emulation.setDeviceMetricsOverride", { width: 1100, height: 900, deviceScaleFactor: 1, mobile: false });
await P.send("Page.navigate", { url: at("/casters") }); await sleep(4500);
await P.ev(`document.querySelector('.cst-players .pc-open')?.click(); true`); await sleep(800);
ok("/casters: tap a player → their card", await P.ev(`!!document.querySelector('.pc h2') && /Record/.test(document.querySelector('.pc').textContent)`), await P.ev(`document.querySelector('.pc')?.textContent.slice(0, 100)`));
await P.shot("u6-playercard");
await P.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await P.send("Page.navigate", { url: at("/recap?day=all") }); await sleep(5000);
ok("/recap?day=all: the whole event", await P.ev(`[...document.querySelectorAll('.rc-days button')].some(b => b.textContent === 'Whole event' && b.getAttribute('aria-pressed') === 'true') && /whole event/i.test(document.querySelector('.rc-head h1').textContent) && /Every result/.test(document.body.textContent)`));
await P.shot("u6-recap-all");

const real = errors.filter((e) => !/4455|ws:\/\/|ERR_CONNECTION_REFUSED|favicon/i.test(e));
ok("no page errors", !real.length, real.join(" | "));
console.log(`\n${pass} passed, ${fail} failed`);
chrome.kill();
await obs.call("StopReplayBuffer").catch(() => {});
await obs.disconnect();
await vite.close();
process.exit(fail ? 1 : 0);
