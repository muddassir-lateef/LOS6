// Renders a 3D overlay scene (src/pages/overlays/three) to a transparent WebM,
// frame by frame, so OBS can play it as a media source instead of running
// WebGL live on the streaming PC.
//
//   1. npm run dev            (the hub on http://localhost:5173)
//   2. npm run render:3d -- <scene> [seconds] [out file] [extra query]
//      e.g. npm run render:3d -- trophy 8 public/brand/los6-trophy.webm "color=%23ef4444"
//           npm run render:3d -- banners 6 public/brand/los6-banners.webm "a=%233b82f6&b=%23ef4444"
//
// Scenes: battlefield, banners, trophy, towers (see Preview3D.tsx).
// Needs Microsoft Edge or Chrome, and ffmpeg with libvpx-vp9 (set FFMPEG=path
// if it isn't on PATH). WebGL runs on SwiftShader in headless mode, so it's
// slow (a few frames a second) but the result is the same.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import WebSocket from "ws";

const [scene = "trophy", seconds = "8", outArg, extra = ""] = process.argv.slice(2);
const BASE = process.env.BASE ?? "http://localhost:5173";
const FPS = Number(process.env.FPS ?? 30); // OBS browser sources and the stream run at 30
const FFMPEG = process.env.FFMPEG ?? "ffmpeg";
const BROWSER = process.env.BROWSER ?? [
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
].find((p) => fs.existsSync(p));
const OUT = path.resolve(outArg ?? `public/brand/los6-${scene}.webm`);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), `los6-${scene}-`));
const port = 9556;

const browser = spawn(BROWSER, [
  "--headless=new", `--remote-debugging-port=${port}`, "--hide-scrollbars", `--user-data-dir=${dir}/profile`,
  "--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--ignore-gpu-blocklist", "about:blank",
], { stdio: "ignore" });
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
await send("Page.navigate", { url: `${BASE}/overlay/3d?scene=${scene}&t=0${extra ? "&" + extra : ""}` });
await sleep(4000);
await ev(`(window.__3dReady ? window.__3dReady() : Promise.resolve())`);
await sleep(500);
const probe = await ev(`JSON.stringify({ canvas: !!document.querySelector("canvas"), setter: typeof window.__set3dT })`);
if (process.env.DEBUG) console.log("probe", probe?.result?.value);

const frames = Math.round(Number(seconds) * FPS);
for (let f = 0; f < frames; f++) {
  const t = (f * 1000) / FPS;
  await ev(`new Promise(r => { window.__set3dT(${t}); requestAnimationFrame(() => requestAnimationFrame(r)); })`);
  const { data } = await send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(dir, `f${String(f).padStart(4, "0")}.png`), Buffer.from(data, "base64"));
  if (f % 15 === 0) process.stdout.write(`frame ${f}/${frames}\r`);
}
ws.close();
browser.kill();

const r = spawnSync(FFMPEG, ["-y", "-loglevel", "error", "-framerate", String(FPS), "-i", path.join(dir, "f%04d.png"),
  "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-b:v", "0", "-crf", "30", "-row-mt", "1", "-auto-alt-ref", "0", OUT], { stdio: "inherit" });
if (r.status !== 0) { console.error(`ffmpeg failed; frames kept in ${dir}`); process.exit(1); }
console.log(`\n${frames} frames → ${OUT} (${Math.round(fs.statSync(OUT).size / 1024)} KB)`);
console.log(`frames: ${dir}`);
