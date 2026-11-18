// LOS6 test suite "e2e": End to end with OBS: stream health, mic warning, phone remote, line-up (needs --obs).
// Run with: npm run test:ui -- e2e   (see tests/README.md). Never touches the real OBS; test rows are named FN… and removed.
// End to end against the throwaway portable OBS on :4466 (never the real one): the dashboard
// connected to it (stream health, mic meters and the muted/silent warning, next step), and the
// phone remote in a second tab (save a clip + undo, slow-motion replay, stop). Automation claims
// are blocked in this browser so it can never take one of the real automations. The live
// hub_state.replay the replay touches is put back at the end.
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
const cfg = { cameras: cams.LOS6_CAMERAS.map((c) => ({ ...c, kind: "test" })), comms: cams.DEFAULT_COMMS, monitor: { enabled: false, streamId: "x" }, vdoPassword: "fntest", overlayBase: "http://localhost:5173", obs: { host: "127.0.0.1", port: 4466, password: "" } };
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
const restore = () => rpc("hub_patch", { patch: { replay: { out: false, ...replayBefore } } });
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

const D = await tab();
await D.send("Page.addScriptToEvaluateOnNewDocument", { source: blockAutomations });
await D.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
await D.send("Page.navigate", { url: "http://localhost:5173/__blank" }); await sleep(600);
await D.ev(signIn(`localStorage.setItem("los6.livePart","air"); localStorage.setItem("los6.config", JSON.stringify({ obs: { host: "127.0.0.1", port: 4466, password: "" } }))`));
await D.send("Page.navigate", { url: "http://localhost:5173/los6/#live" }); await sleep(8000);
const top = () => D.ev(`document.querySelector('.dash-status')?.textContent ?? ''`);
let tb = await top();
await D.ev(`document.querySelector('.status-pill').click(); true`); await sleep(600);
const st = await D.ev(`document.querySelector('.status-pop')?.textContent ?? ''`);
await D.ev(`document.querySelector('.status-pill').click(); true`);
ok("dashboard connected to the throwaway OBS", /OBSConnected/.test(st.replace(/\s/g, "")), st.slice(0, 120));
ok("stream health in the status pill (not streaming)", /Stream health/.test(st) && /PC keeping up/.test(st), tb);
ok("no mic warning while the test mic is heard", !/silent|muted/i.test(tb), tb);
// the test tone is a browser source, so it's under "Show all" in the Audio card
await D.ev(`[...document.querySelectorAll('button')].find(b => /^Show all/.test(b.textContent))?.click(); true`); await sleep(400);
const lvl = await D.ev(`(() => { const ch = [...document.querySelectorAll('.ch')].find(c => c.textContent.includes('Test Mic')); const s = ch?.querySelector('.ch-meter > span'); return s ? parseFloat(s.style.width) : -1; })()`);
ok("Audio card: the test mic's level bar moves", lvl > 20, `${lvl}%`);
const nxt = await D.ev(`document.querySelector('.next-step')?.textContent ?? ''`);
ok("Next step bar on Live", /Next step/.test(nxt) && nxt.length > 20, nxt.slice(0, 140));
await D.ev(`document.querySelector('.next-step')?.scrollIntoView({block:'start'}); true`);
await D.shot("e2e-dashboard");
await obs.call("SetInputMute", { inputName: "Test Mic", inputMuted: true }); await sleep(2500);
tb = await top();
ok("mute the caster mic on Casters → blinking “Caster mics muted”", /Caster mics muted/.test(tb), tb);
await D.ev(`document.querySelector('.dash-top')?.scrollIntoView(); true`);
await D.shot("e2e-mic-muted");
await obs.call("SetInputMute", { inputName: "Test Mic", inputMuted: false }); await sleep(2500);
ok("unmute → warning gone", !/muted|silent/i.test(await top()));
await D.ev(`document.querySelector('.status-pill').click(); true`); await sleep(500);
ok("stream health lines: PC, encoder, CPU, network, disk", await D.ev(`['PC keeping up','Encoder keeping up','CPU','Network','Disk'].every(x => document.querySelector('.status-pop').textContent.includes(x))`));
await D.shot("e2e-health");

// ---------- phone remote
const P = await tab();
await P.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await P.send("Page.navigate", { url: "http://localhost:5173/__blank" }); await sleep(500);
await P.ev(signIn(""));
await P.send("Page.navigate", { url: "http://localhost:5173/remote" }); await sleep(5000);
const status = await P.ev(`document.querySelector('.rmt-status')?.textContent ?? ''`);
// the remote names the OBS it will drive (its name, or "that OBS"), not "No dashboard with OBS" / "Pick an OBS"
ok("phone sees the dashboard with OBS", !!status.trim() && !/No dashboard|Pick an OBS/.test(status), status);
await P.shot("e2e-remote");
const result = async (re, ms = 15000) => { for (let i = 0; i < ms / 250; i++) { const t = await P.ev(`document.querySelector('.rmt-result')?.textContent ?? ''`); if (re.test(t)) return t; await sleep(250); } return await P.ev(`document.querySelector('.rmt-result')?.textContent ?? ''`); };
await P.ev(`[...document.querySelectorAll('.rmt-btn')].find(b => b.textContent.trim() === 'Last 10 s').click(); true`);
let rt = await result(/Saved the last 10 s|answered|couldn/);
const clips = await rest(`highlights?created_by=eq.${sess.user.id}&select=id,seconds,file_path`);
ok("“Last 10 s” → the dashboard saved a 10 s clip from OBS", /Saved the last 10 s/.test(rt) && clips.length === 1 && clips[0].seconds === 10, `${rt} | ${JSON.stringify(clips)}`);
await P.ev(`document.querySelector('.rmt-undo')?.click(); true`); await sleep(1500);
ok("Undo on the phone takes the clip off the list", (await rest(`highlights?created_by=eq.${sess.user.id}&select=id`)).length === 0);
await P.ev(`document.querySelector('.rmt-slow input').click(); true`); await sleep(200);
await P.ev(`[...document.querySelectorAll('.rmt-btn.rmt-primary')].find(b => b.textContent.trim().endsWith('10 s')).click(); true`);
rt = await result(/Replaying|answered|couldn/);
let prog = "";
for (let i = 0; i < 40; i++) { prog = (await obs.call("GetCurrentProgramScene")).currentProgramSceneName; if (prog === "LOS6 · Replay") break; await sleep(250); }
const speed = (await obs.call("GetInputSettings", { inputName: setup.REPLAY_PLAYER_B })).inputSettings.speed_percent;
ok("½ speed replay → Replay scene on air at 50% speed", /at half speed/.test(rt) && prog === "LOS6 · Replay" && speed === 50, `${rt} | ${prog} | speed ${speed}`);
const hs = (await rest("hub_state?id=eq.1&select=state"))[0]?.state?.replay;
ok("replay badge says Slow motion", /Slow motion/.test(hs?.sub ?? ""), JSON.stringify(hs));
await sleep(1500);
await P.ev(`document.querySelector('.rmt-stop').click(); true`);
rt = await result(/Stopped/);
for (let i = 0; i < 24; i++) { prog = (await obs.call("GetCurrentProgramScene")).currentProgramSceneName; if (prog !== "LOS6 · Replay") break; await sleep(250); }
ok("Stop → back to the Casters scene", /Stopped/.test(rt) && prog === "LOS6 · Casters", `${rt} | ${prog}`);
await P.shot("e2e-remote-after");
const acts = await rest(`activity_log?by=eq.${sess.user.id}&select=text&order=at.desc&limit=5`);
ok("phone commands show in the activity feed", acts.some((a) => /Phone remote/.test(a.text)), JSON.stringify(acts.map((a) => a.text)));

// ---------- line-up and recap pages
await D.send("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
await D.send("Page.navigate", { url: "http://localhost:5173/overlay/lineup?demo=1" }); await sleep(4500);
ok("line-up overlay: 2 teams × 3 civs with players and records", await D.ev(`document.querySelectorAll('.bc-lu-row').length === 6 && /Pocket/.test(document.body.textContent) && /First time on|on Franks/.test(document.body.textContent)`));
await D.shot("e2e-lineup");
await P.send("Page.navigate", { url: "http://localhost:5173/recap" }); await sleep(4500);
ok("recap page renders with day buttons and Share", await P.ev(`!!document.querySelector('.rc-head h1') && document.querySelectorAll('.rc-days button').length >= 4 && !!document.querySelector('.rc-share')`), await P.ev(`document.querySelector('.rc-head h1')?.textContent`));
await P.shot("e2e-recap");

// ---------- put things back
await rpc("hub_patch", { patch: { replay: { out: false, ...replayBefore } } });
const real = errors.filter((e) => !/4455|ws:\/\/|ERR_CONNECTION_REFUSED|favicon/i.test(e));
ok("no page errors", !real.length, real.join(" | "));
console.log(`\n${pass} passed, ${fail} failed`);
chrome.kill();
await obs.call("StopReplayBuffer").catch(() => {});
await obs.disconnect();
await vite.close();
process.exit(fail ? 1 : 0);
