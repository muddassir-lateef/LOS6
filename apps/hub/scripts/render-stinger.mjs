// Renders the stinger transition (src/pages/overlays/Stinger.tsx) to a
// transparent WebM for OBS: public/brand/los6-stinger.webm.
//
//   1. npm run dev            (the hub on http://localhost:5173)
//   2. node scripts/render-stinger.mjs
//
// Needs Microsoft Edge or Chrome, and ffmpeg with libvpx-vp9 (set FFMPEG=path
// if it isn't on PATH). Frames are captured at 60 fps with a transparent page.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import WebSocket from "ws";

const BASE = process.env.BASE ?? "http://localhost:5173";
const FPS = 60;
const MS = 1500; // keep in sync with STINGER_MS
const FFMPEG = process.env.FFMPEG ?? "ffmpeg";
const BROWSER = process.env.BROWSER ?? [
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
].find((p) => fs.existsSync(p));
const OUT = path.resolve("public/brand/los6-stinger.webm");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "los6-stinger-"));
const port = 9555;

const browser = spawn(BROWSER, ["--headless=new", `--remote-debugging-port=${port}`, "--hide-scrollbars", `--user-data-dir=${dir}/profile`, "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(2500);
const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page");
const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0;
const pending = new Map();
ws.on("message", (m) => { const d = JSON.parse(m); if (d.id && pending.has(d.id)) { pending.get(d.id)(d.result); pending.delete(d.id); } });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = (expression) => send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
await new Promise((r) => ws.on("open", r));

await send("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
await send("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } });
await send("Page.navigate", { url: `${BASE}/overlay/stinger?t=720` });
await sleep(3000);
// make sure every image is decoded before the first frame
await ev(`Promise.all(["/brand/logo-full.svg","/brand/falcon-wing.svg",1,2,3,4,5,6].map(u => { const i = new Image(); i.src = typeof u === "number" ? "/brand/feather-" + u + ".svg" : u; return i.decode().catch(() => {}); }))`);
await sleep(1000);
const probe = await ev(`JSON.stringify({ stg: !!document.querySelector(".stg"), setter: typeof window.__setStingerT, url: location.href, w: innerWidth })`);
if (process.env.DEBUG) console.log("probe", probe?.result?.value);

const frames = Math.round((MS / 1000) * FPS) + 1;
for (let f = 0; f < frames; f++) {
  const t = (f * 1000) / FPS;
  await ev(`new Promise(r => { window.__setStingerT(${t}); requestAnimationFrame(() => requestAnimationFrame(r)); })`);
  const { data } = await send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(dir, `f${String(f).padStart(4, "0")}.png`), Buffer.from(data, "base64"));
  if (f % 15 === 0) process.stdout.write(`frame ${f}/${frames}\r`);
}
ws.close();
browser.kill();

const r = spawnSync(FFMPEG, ["-y", "-loglevel", "error", "-framerate", String(FPS), "-i", path.join(dir, "f%04d.png"),
  "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-b:v", "0", "-crf", "28", "-row-mt", "1", "-auto-alt-ref", "0", OUT], { stdio: "inherit" });
if (r.status !== 0) { console.error(`ffmpeg failed; frames kept in ${dir}`); process.exit(1); }
console.log(`\n${frames} frames → ${OUT} (${Math.round(fs.statSync(OUT).size / 1024)} KB)`);
console.log(`frames: ${dir}`);
