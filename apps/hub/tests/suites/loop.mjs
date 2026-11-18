// LOS6 test suite "loop": Replays: no black frames between looped clips (needs --obs).
// Run with: npm run test:ui -- loop   (see tests/README.md). Never touches the real OBS; test rows are named FN… and removed.
// Loop: no black flash between clips. Against the throwaway portable OBS on :4466 (never the real
// one). Three clips of solid colour are recorded from the replay buffer, looped from the dashboard,
// and the Replay scene's picture is sampled as fast as OBS allows through every switch. Then the
// same with the second player broken (the old one-player way) as a control, to show the check can
// see a flash at all. hub_state.replay is put back; FN rows are removed by run_clock.py.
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
const api = async (path, method, body) => { const r = await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, { method, headers: { ...HD, Prefer: "return=representation" }, body: JSON.stringify(body) }); const t = await r.text(); if (!r.ok) throw new Error(t); return t ? JSON.parse(t) : null; };
const rpc = (fn, body) => api(`rpc/${fn}`, "POST", body);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, note = "") => { c ? pass++ : fail++; console.log(`${c ? "PASS" : "FAIL"}  ${n}${note ? "  — " + String(note).slice(0, 300) : ""}`); };

// ---------- OBS (throwaway)
const { createServer } = await import("file:///" + process.env.LOS6_ROOT + "/node_modules/vite/dist/node/index.js");
const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "error" });
const { default: OBSWebSocket, EventSubscription } = await vite.ssrLoadModule("obs-websocket-js");
const setup = await vite.ssrLoadModule("/src/lib/setup.ts");
const cams = await vite.ssrLoadModule("/src/lib/cameras.ts");
const obs = new OBSWebSocket();
await obs.connect("ws://127.0.0.1:4466", undefined, { eventSubscriptions: EventSubscription.All });
const cfg = { cameras: cams.LOS6_CAMERAS.map((c) => ({ ...c, kind: "test" })), comms: cams.DEFAULT_COMMS, monitor: { enabled: false, streamId: "x" }, vdoPassword: "fntest", overlayBase: "http://localhost:5173", obs: { host: "127.0.0.1", port: 4466, password: "" } };
await setup.setupObs(obs, cfg, () => {});
const items = (await obs.call("GetSceneItemList", { sceneName: "LOS6 · Replay" })).sceneItems.map((i) => i.sourceName);
ok("Rebuild makes the second replay player, just above the first", items.indexOf(setup.REPLAY_PLAYER_B) === items.indexOf(setup.REPLAY_PLAYER) + 1, items.join(" | "));
await obs.call("StartReplayBuffer").catch(() => {});
const replayBefore = (await rest("hub_state?id=eq.1&select=state"))[0]?.state?.replay ?? { label: "", sub: "" };
const restore = () => rpc("hub_patch", { patch: { replay: { out: false, ...replayBefore } } });
process.on("uncaughtException", async (e) => { console.log("CRASH", e.stack); await restore(); process.exit(1); });

// three clips: the last 3 s of each is one solid colour
const color = (c) => `data:text/html,<body style="margin:0;background:${encodeURIComponent(c)}"></body>`;
await obs.call("CreateInput", { sceneName: "LOS6 · Casters", inputName: "FN Colour", inputKind: "browser_source", inputSettings: { url: color("#ff3030"), width: 1920, height: 1080 }, sceneItemEnabled: true });
await obs.call("SetCurrentProgramScene", { sceneName: "LOS6 · Casters" });
const files = [];
for (const c of ["#ff3030", "#30e060", "#3080ff"]) {
  await obs.call("SetInputSettings", { inputName: "FN Colour", inputSettings: { url: color(c) } });
  await sleep(4500);
  const saved = new Promise((r) => obs.once("ReplayBufferSaved", (d) => r(d.savedReplayPath)));
  await obs.call("SaveReplayBuffer");
  files.push(await Promise.race([saved, sleep(8000).then(() => null)]));
}
ok("three colour clips saved from the replay buffer", files.every(Boolean), files.join(" | "));
await obs.call("SetCurrentProgramScene", { sceneName: "LOS6 · Game" });
const [fn1] = await api("series", "POST", { code: "FN1", label: "FN Match 1", stage: "group", best_of: 3, position: 98, status: "upcoming", team_a: 0, team_b: 1 });
await api("highlights", "POST", files.map((f, i) => ({ file_path: f, label: `FN clip ${i + 1}`, seconds: 3, series_id: fn1.id, game: 1, match_label: "FN Match 1", game_number: 1, starred: false, created_at: new Date(Date.now() - (3 - i) * 1000).toISOString() })));

// ---------- the Replay scene's picture: mean brightness of a tiny screenshot
const mean = async () => {
  const r = await obs.call("GetSourceScreenshot", { sourceName: "LOS6 · Replay", imageFormat: "bmp", imageWidth: 32, imageHeight: 18 }).catch(() => null);
  if (!r) return null;
  const b = Buffer.from(r.imageData.split(",")[1], "base64");
  const off = b.readUInt32LE(10), bpp = b.readUInt16LE(28) / 8, w = b.readInt32LE(18), h = Math.abs(b.readInt32LE(22));
  const row = Math.ceil((w * bpp) / 4) * 4;
  let s = 0;
  // the middle of the frame (left of the live-game corner, below the badge)
  for (let y = 4; y < h - 2; y++) for (let x = 2; x < w * 0.6; x++) { const p = off + y * row + x * bpp; s += (b[p] + b[p + 1] + b[p + 2]) / 3; }
  return s / ((h - 6) * (Math.floor(w * 0.6) - 2));
};

const meanOf = async (src) => {
  const r = await obs.call("GetSourceScreenshot", { sourceName: src, imageFormat: "bmp", imageWidth: 16, imageHeight: 9 }).catch(() => null);
  if (!r) return -1;
  const b = Buffer.from(r.imageData.split(",")[1], "base64");
  const off = b.readUInt32LE(10), bpp = b.readUInt16LE(28) / 8, w = b.readInt32LE(18), h = Math.abs(b.readInt32LE(22));
  const row = Math.ceil((w * bpp) / 4) * 4; let s = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = off + y * row + x * bpp; s += (b[p] + b[p + 1] + b[p + 2]) / 3; }
  return Math.round(s / (w * h));
};
const posOf = async (n) => { try { const sid = (await obs.call("GetSceneItemId", { sceneName: "LOS6 · Replay", sourceName: n })).sceneItemId; return (await obs.call("GetSceneItemTransform", { sceneName: "LOS6 · Replay", sceneItemId: sid })).sceneItemTransform.positionX; } catch { return null; } };
const logs = [];
// ---------- Chrome + dashboard
const PORT = 9348;
const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "los6loop-"))}`, "about:blank"], { stdio: "ignore" });
for (let i = 0; i < 40; i++) { try { await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); break; } catch { await sleep(250); } }
const t = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" })).json();
const ws = new WebSocket(t.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map(); const errors = [];
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } if (d.method === "Runtime.consoleAPICalled") logs.push(d.params.args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 200)); if (d.method === "Runtime.exceptionThrown") errors.push(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text); };
const send = (method, params = {}) => new Promise((r) => { const my = ++id; pending.set(my, r); ws.send(JSON.stringify({ id: my, method, params })); setTimeout(() => { if (pending.has(my)) { pending.delete(my); r({}); } }, 15000); });
const ev = async (expr) => (await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;
await send("Page.enable"); await send("Runtime.enable");
await send("Page.addScriptToEvaluateOnNewDocument", { source: `(() => { const f = window.fetch; window.fetch = async (...a) => { const u = String(a[0]?.url ?? a[0]); if (u.includes("/rpc/automation_claim")) return new Response("null", { status: 200, headers: { "Content-Type": "application/json" } }); return f(...a); }; })();` });
await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
await send("Page.navigate", { url: "http://localhost:5173/__blank" }); await sleep(600);
await ev(`localStorage.clear(); localStorage.setItem("los6.debugReplay","1"); localStorage.setItem(${JSON.stringify(KEY)}, ${JSON.stringify(JSON.stringify(sess))}); localStorage.setItem("los6.copilot","0"); localStorage.setItem("los6.tour.v1." + ${JSON.stringify(sess.user.id)}, "done"); localStorage.setItem("los6.livePart","air"); localStorage.setItem("los6.config", JSON.stringify({ obs: { host: "127.0.0.1", port: 4466, password: "" } })); true`);

async function loopOnce(name, ms = 16000) {
  await send("Page.navigate", { url: "http://localhost:5173/los6/#live" }); await sleep(8000);
  await ev(`[...document.querySelectorAll('.seg button')].find(b => /^All/.test(b.textContent))?.click(); true`); await sleep(800);
  const clicked = await ev(`(() => { const g = [...document.querySelectorAll('.hl-group')].find(x => x.textContent.includes('FN1 · Game 1')); const b = g && [...g.querySelectorAll('button')].find(b => /Loop/.test(b.textContent)); b?.click(); return !!b; })()`);
  // what the dashboard showed when Loop was clicked (or wasn't found)
  const shot = (await send("Page.captureScreenshot", { format: "png" })).result?.data;
  if (shot) writeFileSync(join(OUT, `loop-${name}.png`), Buffer.from(shot, "base64"));
  const samples = [];
  const t0 = Date.now();
  let onAir = false;
  while (Date.now() - t0 < ms) {
    const prog = (await obs.call("GetCurrentProgramScene")).currentProgramSceneName;
    if (prog === "LOS6 · Replay") onAir = true;
    const m = await mean();
    const pa = await meanOf(setup.REPLAY_PLAYER), pb = await meanOf(setup.REPLAY_PLAYER_B);
    const xb = await posOf(setup.REPLAY_PLAYER_B), xa = await posOf(setup.REPLAY_PLAYER);
    if (onAir && m !== null) samples.push({ t: Date.now() - t0, m: Math.round(m), a: pa, b: pb, xa, xb });
  }
  await ev(`[...document.querySelectorAll('button')].find(b => /^\\s*Stop/.test(b.textContent))?.click(); true`); await sleep(3000);
  const prog = (await obs.call("GetCurrentProgramScene")).currentProgramSceneName;
  // from the first lit frame on (the cut and the corner move come first)
  const lit = samples.findIndex((s) => s.m > 60);
  const run = lit < 0 ? [] : samples.slice(lit);
  const dark = run.filter((s) => s.m < 25);
  writeFileSync(join(OUT, `loop-${name}.json`), JSON.stringify(samples));
  writeFileSync(join(OUT, `loop-${name}-log.txt`), logs.splice(0).join("\n") + "\nERR: " +(await ev(`document.querySelector('.hl-card .error-text, .card .error-text')?.textContent ?? ''`)));
  return { clicked, n: run.length, dark: dark.length, darkAt: dark.map((s) => s.t), prog, gap: run.slice(1).reduce((g, s, i) => Math.max(g, s.t - run[i].t), 0) };
}

const two = await loopOnce("two-players");
console.log("two players:", JSON.stringify(two));
ok("Loop started from the dashboard (FN1 · Game 1 → Loop)", two.clicked && two.n > 40, `${two.n} samples, longest gap between samples ${two.gap} ms`);
ok("two players: no black frame through the switches", two.dark === 0, `dark samples at ${two.darkAt.join(", ")} ms`);
ok("Stop cuts back to Game", two.prog === "LOS6 · Game", two.prog);
const pos = async (n) => { const sid = (await obs.call("GetSceneItemId", { sceneName: "LOS6 · Replay", sourceName: n })).sceneItemId; return (await obs.call("GetSceneItemTransform", { sceneName: "LOS6 · Replay", sceneItemId: sid })).sceneItemTransform.positionX; };
ok("afterwards: player 1 back in place, player 2 off screen", (await pos(setup.REPLAY_PLAYER)) === 0 && (await pos(setup.REPLAY_PLAYER_B)) > 1920, `${await pos(setup.REPLAY_PLAYER)} / ${await pos(setup.REPLAY_PLAYER_B)}`);

// control: break the second player so it falls back to loading each clip into one player
// (a scene with the second player's name: it can't be found as an input or made again)
await obs.call("RemoveInput", { inputName: setup.REPLAY_PLAYER_B });
for (let i = 0; i < 20; i++) { if (!(await obs.call("GetInputSettings", { inputName: setup.REPLAY_PLAYER_B }).then(() => true, () => false))) break; await sleep(250); }
await obs.call("CreateScene", { sceneName: setup.REPLAY_PLAYER_B });
const one = await loopOnce("one-player", 32000) /* the fallback to one player takes a few seconds to kick in */;
console.log("one player (control):", JSON.stringify(one));
ok("control (the old one-player way): the check does see black frames there", one.dark > 0, `${one.dark} dark samples`);

await restore();
const real = errors.filter((e) => !/4455|ws:\/\/|ERR_CONNECTION_REFUSED|favicon/i.test(e));
ok("no page errors", !real.length, real.join(" | "));
console.log(`\n${pass} passed, ${fail} failed`);
chrome.kill();
await obs.call("StopReplayBuffer").catch(() => {});
await obs.disconnect();
await vite.close();
process.exit(fail ? 1 : 0);
