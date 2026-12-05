import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
const PORT = 9452, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", "--allow-file-access-from-files", `--remote-debugging-port=${PORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "promo-"))}`, "about:blank"], { stdio: "ignore" });
for (let i = 0; i < 40; i++) { try { await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); break; } catch { await sleep(250); } }
const t = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" })).json();
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map();
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } };
const send = (method, params = {}) => new Promise((r) => { const my = ++id; pending.set(my, r); ws.send(JSON.stringify({ id: my, method, params })); });
await send("Emulation.setDeviceMetricsOverride", { width: 1300, height: 2100, deviceScaleFactor: 1, mobile: false });
await send("Page.navigate", { url: pathToFileURL(resolve("promo.html")).href }); await sleep(3000);
const ev = async (e) => (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result?.result?.value;
console.log("fonts ok:", await ev(`document.fonts.ready.then(() => [...document.fonts].filter(f => f.status === "loaded").map(f => f.family + f.weight).join(","))`), "broken images:", await ev(`[...document.images].filter(i => !i.naturalWidth).map(i => i.src.split('/').pop())`));
for (const [sel, name] of [["#compare", "LOS6-map-pool-before-after.png"], ["#poster", "LOS6-map-pool-poster.png"], ["#info", "LOS6-map-pool-infographic.png"], ["#thumb", "thumbnail.png"]]) {
  const r = await ev(`(() => { const b = document.querySelector("${sel}").getBoundingClientRect(); return { x: b.x, y: b.y + scrollY, width: b.width, height: b.height }; })()`);
  const s = await send("Page.captureScreenshot", { format: "png", clip: { ...r, scale: 1 }, captureBeyondViewport: true });
  if (!s.result) { console.log(name, JSON.stringify(r), JSON.stringify(s.error)); continue; }
  writeFileSync(name, Buffer.from(s.result.data, "base64"));
  console.log(name, r.width + "x" + r.height);
}
chrome.kill(); process.exit(0);
