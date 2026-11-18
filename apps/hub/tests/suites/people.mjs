// LOS6 test suite "people": Known as names and cut-out photos, on the app and the Versus/Line-up scenes.
// Run with: npm run test:ui -- people   (see tests/README.md). Never touches the real OBS; test rows are named FN… and removed.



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

// Teams → People: Known as and cut-out photos. Run through people_run.py, which puts the published
// teams and the real player it lends (PEOPLE_TARGET) back exactly, and deletes the uploaded pictures.
import { appendFileSync } from "node:fs";
const TARGET = JSON.parse(process.env.PEOPLE_TARGET);
const UPLOADS = process.env.PEOPLE_UPLOADS;
const HD = { apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${sess.access_token}`, "Content-Type": "application/json" };
const api = async (path, method, body) => { const r = await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, { method, headers: { ...HD, Prefer: "return=representation" }, body: body && JSON.stringify(body) }); const t = await r.text(); if (!r.ok) throw new Error(`${path}: ${t}`); return t ? JSON.parse(t) : null; };
const me = sess.user.id;
const prof = async (id = me) => (await rest(`profiles?id=eq.${id}&select=nickname,photo_url`))[0];
const note = (url) => { const m = url?.match(/\/object\/public\/faces\/(.+)$/); if (m) appendFileSync(UPLOADS, decodeURIComponent(m[1]) + "\n"); };
await api("registrations", "POST", { user_id: me, attend_as: "player" });

await send("Page.enable"); await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
await send("Page.navigate", { url: "http://localhost:5173/__blank" }); await sleep(500);
await ev(`localStorage.clear(); localStorage.setItem(${JSON.stringify(KEY)}, ${JSON.stringify(JSON.stringify(sess))}); localStorage.setItem("los6.copilot","0"); localStorage.setItem("los6.tour.v1." + ${JSON.stringify(me)}, "done"); true`);
await send("Page.navigate", { url: "http://localhost:5173/los6/#teams" }); await sleep(7000);
const row = `[...document.querySelectorAll('.ppl-row')].find(r => r.textContent.includes('Discord: FN Admin'))`;
ok("Teams → People lists the players, with Known as and Photo", await ev(`!!document.querySelector('.ppl') && !!${row}?.querySelector('input.input') && /Photo/.test(${row}?.textContent ?? '')`));

// Known as
await send("Page.bringToFront");
const box = await ev(`(() => { const i = ${row}.querySelector('input.input'); i.scrollIntoView({ block: 'center' }); const r = i.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
await sleep(300);
for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x: box.x, y: box.y, button: "left", clickCount: 1 });
await send("Input.insertText", { text: "FN Known" });
await send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
await sleep(2500);
ok("Known as: saved", (await prof()).nickname === "FN Known", JSON.stringify(await prof()) + " | " + await ev(`JSON.stringify({ err: document.querySelector('.ppl .error-text')?.textContent ?? null, val: ${row}?.querySelector('input.input')?.value, small: ${row}?.querySelector('small')?.textContent, active: document.activeElement?.tagName })`));
await send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "z", code: "KeyZ", windowsVirtualKeyCode: 90, modifiers: 2 });
await send("Input.dispatchKeyEvent", { type: "keyUp", key: "z", code: "KeyZ", windowsVirtualKeyCode: 90, modifiers: 2 }); await sleep(2500);
ok("…Undo puts the Discord name back", (await prof()).nickname === null);

// a photo: a made-up person on a green screen
const upload = (draw) => ev(`(async () => {
  const c = document.createElement('canvas'); c.width = 800; c.height = 800; const x = c.getContext('2d');
  ${draw}
  const f = new File([await new Promise(r => c.toBlob(r, 'image/png'))], 'me.png', { type: 'image/png' });
  const input = ${row}.querySelector('input[type=file]'); const dt = new DataTransfer(); dt.items.add(f); input.files = dt.files;
  input.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
await upload(`x.fillStyle = '#00ff00'; x.fillRect(0, 0, 800, 800); x.fillStyle = '#e0a070'; x.beginPath(); x.arc(400, 300, 130, 0, 7); x.fill(); x.fillStyle = '#2050c0'; x.fillRect(220, 470, 360, 330);`);
let url = null;
for (let i = 0; i < 30 && !url; i++) { await sleep(500); url = (await prof()).photo_url; }
note(url);
ok("Photo: cut out, uploaded and saved", !!url && /\/faces\//.test(url), url);
const img = await ev(`(async () => { const i = new Image(); i.crossOrigin = 'anonymous'; i.src = ${JSON.stringify(url)}; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0);
  const a = (px, py) => x.getImageData(px, py, 1, 1).data; let green = 0; const d = x.getImageData(0, 0, i.width, i.height).data;
  for (let k = 0; k < d.length; k += 4) if (d[k + 3] > 200 && d[k + 1] > d[k] + 40 && d[k + 1] > d[k + 2] + 40) green++;
  return { w: i.width, h: i.height, corner: a(1, 1)[3], head: a(i.width / 2, Math.round(i.height * 0.25))[3], green, type: (await fetch(${JSON.stringify(url)})).headers.get('content-type') }; })()`);
ok("…the green is gone (clear corners, solid person, no green left), trimmed, small WebP", img && img.corner === 0 && img.head === 255 && img.green === 0 && img.h <= 640 && img.w < img.h * 1.1 && /webp|png/.test(img.type), JSON.stringify(img));
await sleep(1500);
await shot("p-people", false);
ok("…shows in the list", await ev(`${row}.querySelector('.ppl-face img')?.src === ${JSON.stringify(url)}`));

// a normal photo is refused with plain words
await upload(`const g = x.createLinearGradient(0, 0, 800, 800); g.addColorStop(0, '#888'); g.addColorStop(1, '#333'); x.fillStyle = g; x.fillRect(0, 0, 800, 800); x.fillStyle = '#e0a070'; x.beginPath(); x.arc(400, 300, 130, 0, 7); x.fill();`);
await sleep(2000);
ok("a photo with a normal background is refused, saying how to make the cut-out", /normal background/.test(await ev(`document.querySelector('.ppl .error-text')?.textContent ?? ''`)) && (await prof()).photo_url === url);

// remove and undo
await ev(`${row}.querySelector('button[aria-label^="Remove"]').click(); true`); await sleep(2000);
ok("Remove takes the photo off", (await prof()).photo_url === null);
await send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "z", code: "KeyZ", windowsVirtualKeyCode: 90, modifiers: 2 });
await send("Input.dispatchKeyEvent", { type: "keyUp", key: "z", code: "KeyZ", windowsVirtualKeyCode: 90, modifiers: 2 }); await sleep(2500);
ok("…and Undo brings it back", (await prof()).photo_url === url);

// a real published player (put back exactly afterwards): new name + photo reach the published teams and the app
await api("rpc/admin_set_alias", "POST", { target: TARGET.user_id, alias: "FN Star" });
await api("rpc/admin_set_photo", "POST", { target: TARGET.user_id, url });
const pub = (await rest("published_teams?id=eq.1&select=data"))[0].data.teams.flatMap((t) => t.players).find((p) => p.user_id === TARGET.user_id);
ok("a published player: the teams carry the new name and photo (teams are locked)", pub?.name === "FN Star" && pub?.photo === url, JSON.stringify(pub));
await send("Page.navigate", { url: "http://localhost:5173/spectator" }); await sleep(6000);
await ev(`[...document.querySelectorAll('.pc-open')].find(b => b.textContent.includes('FN Star'))?.scrollIntoView({ block: 'center' }); true`);
const listed = await ev(`(() => { const b = [...document.querySelectorAll('.pc-open')].find(b => b.textContent.includes('FN Star')); return b ? b.querySelector('img')?.src ?? 'no img' : null; })()`);
ok("the app's team list shows the new name with the photo", listed === url, listed);
await ev(`[...document.querySelectorAll('.pc-open')].find(b => b.textContent.includes('FN Star')).click(); true`); await sleep(1200);
ok("…and their player card shows the cut-out", await ev(`document.querySelector('.pc .pc-cut')?.src === ${JSON.stringify(url)} && document.querySelector('.pc h2')?.textContent === 'FN Star'`));
await shot("p-card", false);

// the Versus and Line-up scenes with the photo (a test set on air for a minute; run_clock removes FN rows)
const live = (await rest("series?status=eq.live&select=id")).length;
if (!live) {
  const teams = (await rest("published_teams?id=eq.1&select=data"))[0].data.teams;
  const [fnv] = await api("series", "POST", { code: "FNV", label: "FN Versus", stage: "show", best_of: 3, position: 96, status: "live", team_a: 0, team_b: 1 });
  const side = (k, t) => t.players.slice(0, 3).map((p, j) => ({ side: k, civ: [["Franks", "Huns", "Goths"], ["Mayans", "Aztecs", "Celts"]][k === "a" ? 0 : 1][j], player: p.name, position: j === 1 ? "pocket" : "flank" }));
  await api("series_games", "POST", { series_id: fnv.id, game: 1, map: "Arabia", winner: null, civs: [...side("a", teams[0]), ...side("b", teams[1])] });
  await send("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  // the scene names its teams from the scoreboard (the dashboard sets it when a set goes on air): preview them instead
  await send("Page.navigate", { url: `http://localhost:5173/overlay/versus?a=${encodeURIComponent(teams[0].name)}&b=${encodeURIComponent(teams[1].name)}` }); await sleep(7000);
  // the scene builds up over a few seconds (and its 3D banners load first in dev): wait for the player
  // .bc-vs-player in the v1 look, .vx-player in v2 (the shared look setting, whichever the crew has on)
  const hasCut = `[...document.querySelectorAll('.bc-vs-player, .vx-player')].some(p => p.textContent.includes('FN Star') && p.querySelector('img.bc-cut')?.src === ${JSON.stringify(url)})`;
  for (let i = 0; i < 30 && !(await ev(hasCut)); i++) await sleep(500);
  ok("Versus scene: the player stands as a cut-out", await ev(hasCut));
  await shot("p-versus", false);
  await send("Page.navigate", { url: "http://localhost:5173/overlay/lineup" }); await sleep(6000);
  ok("Line-up scene: the photo in front of their civ", await ev(`[...document.querySelectorAll('.bc-lu-row')].some(r => r.textContent.includes('FN Star') && r.querySelector('img.bc-lu-face')?.src === ${JSON.stringify(url)})`));
  await shot("p-lineup", false);
  await api(`series?id=eq.${fnv.id}`, "DELETE");
} else console.log("(a real series is on air: Versus/Line-up check skipped)");

const real = errors.filter((e) => !/4455|obs|ws:\/\/|ERR_CONNECTION_REFUSED|favicon/i.test(e));
ok("no page errors", !real.length, real.join(" | "));
console.log(`\n${pass} passed, ${fail} failed`);
chrome.kill();
process.exit(fail ? 1 : 0);
