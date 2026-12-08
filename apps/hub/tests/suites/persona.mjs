// LOS6 test suite "persona": Seven personas walk through the app on their own devices (screenshots + checks).
// Run with: npm run test:ui -- persona   (see tests/README.md). Never touches the real OBS; test rows are named FN… and removed.
// Persona walk-throughs: each persona uses the real app on their own device size, step by step.
// Every screen gets a screenshot and an automatic check (sideways scroll, small tap targets, layers
// covering the screen or each other, tiny or cut-off text, broken images, load time, page errors).
// Nothing shared is changed: no votes, no predictions, no photos sent, no games recorded.
import { at } from "../lib/site.mjs";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const P = JSON.parse(process.env.PERSONAS);
const OUT = (process.env.LOS6_TEST_OUT + "/personas");
rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true });
const env = Object.fromEntries(readFileSync((process.env.LOS6_ROOT + "/.env"), "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")]));
const KEY = `sb-${new URL(env.SUPABASE_URL).hostname.split(".")[0]}-auth-token`;
const signIn = async (who) => (await fetch(`${env.SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ email: P[who].email, password: P[who].password }) })).json();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PORT = 9351;
const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "los6persona-"))}`, "about:blank"], { stdio: "ignore" });
for (let i = 0; i < 40; i++) { try { await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); break; } catch { await sleep(250); } }
const t = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" })).json();
const ws = new WebSocket(t.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map(); let errors = [];
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); }
  if (d.method === "Page.javascriptDialogOpening") { errors.push("BROWSER POPUP: " + d.params.message); ws.send(JSON.stringify({ id: 999999, method: "Page.handleJavaScriptDialog", params: { accept: false } })); }
  if (d.method === "Runtime.exceptionThrown") errors.push("EXCEPTION " + (d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text).split("\n")[0]);
  if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") errors.push("console.error " + d.params.args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 160));
};
const send = (method, params = {}) => new Promise((r) => { const my = ++id; pending.set(my, r); ws.send(JSON.stringify({ id: my, method, params })); setTimeout(() => { if (pending.has(my)) { pending.delete(my); r({}); } }, 20000); });
const ev = async (expr) => (await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;
await send("Page.enable"); await send("Runtime.enable"); await send("Network.enable");

const DEVICES = {
  android: { width: 360, height: 780, deviceScaleFactor: 3, mobile: true, ua: "Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36" },
  iphone: { width: 390, height: 844, deviceScaleFactor: 3, mobile: true, ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1" },
  pixel: { width: 412, height: 915, deviceScaleFactor: 2.6, mobile: true, ua: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36" },
  tablet: { width: 1024, height: 768, deviceScaleFactor: 2, mobile: true, ua: "Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1" },
  laptop: { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false },
  desktop: { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false },
};
let device = null;
async function use(name) {
  device = DEVICES[name];
  await send("Emulation.setDeviceMetricsOverride", { width: device.width, height: device.height, deviceScaleFactor: device.deviceScaleFactor, mobile: device.mobile });
  await send("Emulation.setTouchEmulationEnabled", { enabled: device.mobile, maxTouchPoints: device.mobile ? 5 : 0 });
  await send("Emulation.setUserAgentOverride", { userAgent: device.ua ?? "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36" });
}
async function as(who, extra = "") {
  const sess = who ? await signIn(who) : null;
  await send("Page.navigate", { url: at("/__blank") }); await sleep(400);
  await ev(`localStorage.clear(); sessionStorage.clear(); ${sess ? `localStorage.setItem(${JSON.stringify(KEY)}, ${JSON.stringify(JSON.stringify(sess))});` : ""} ${extra}; true`);
  return sess;
}

const AUDIT = `(() => {
  const vw = innerWidth, vh = innerHeight, mobile = vw < 1100 && matchMedia('(pointer: coarse)').matches;
  const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.05 && r.bottom > 0 && r.top < vh * 3; };
  const label = (e) => (e.getAttribute('aria-label') || e.title || e.textContent || e.placeholder || e.name || e.tagName).trim().replace(/\\s+/g, ' ').slice(0, 34);
  const out = [];
  const sw = document.documentElement.scrollWidth;
  if (sw > vw + 2) {
    const off = [...document.querySelectorAll('body *')].filter((e) => { const r = e.getBoundingClientRect(); return r.right > vw + 2 && r.width > 0 && r.width < sw; }).map((e) => (typeof e.className === 'string' && e.className.split(' ')[0]) || e.tagName).slice(-4);
    out.push('SIDEWAYS SCROLL: page ' + sw + 'px wide on a ' + vw + 'px screen (' + off.join(', ') + ')');
  }
  if (mobile) {
    const small = [...document.querySelectorAll('button, a[href], input:not([type=hidden]):not([type=file]), select, textarea, [role=button], [role=tab]')].filter(vis)
      .filter((e) => { const r = e.getBoundingClientRect(); return (r.height < 36 || r.width < 36) && !['checkbox', 'radio'].includes(e.type); });
    if (small.length) out.push('SMALL TAP TARGETS (' + small.length + ', under 36px): ' + [...new Set(small.map(label))].slice(0, 7).join(' | '));
  }
  const layers = [...document.querySelectorAll('body *')].filter((e) => { const p = getComputedStyle(e).position; return (p === 'fixed' || p === 'sticky') && vis(e); })
    .filter((e) => !e.parentElement?.closest('*') || ![...document.querySelectorAll('body *')].some((o) => o !== e && o.contains(e) && ['fixed', 'sticky'].includes(getComputedStyle(o).position)));
  const big = [];
  for (const f of layers) {
    const r = f.getBoundingClientRect();
    const area = Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
    if (area > vw * vh * 0.35 && getComputedStyle(f).pointerEvents !== 'none' && !/paper|backdrop-bg|bg/i.test(String(f.className))) big.push((typeof f.className === 'string' ? f.className.split(' ')[0] : f.tagName) + ' ' + Math.round(area / (vw * vh) * 100) + '%: "' + label(f) + '"');
  }
  if (big.length) out.push('LAYER OVER THE SCREEN: ' + big.join(' ; '));
  const pairs = [];
  for (let i = 0; i < layers.length; i++) for (let j = i + 1; j < layers.length; j++) {
    const a = layers[i].getBoundingClientRect(), b = layers[j].getBoundingClientRect();
    if (getComputedStyle(layers[i]).pointerEvents === 'none' || getComputedStyle(layers[j]).pointerEvents === 'none') continue;
    const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    if (w > 8 && h > 8 && a.top < vh && b.top < vh) pairs.push(label(layers[i]) + ' ⟷ ' + label(layers[j]));
  }
  if (pairs.length) out.push('FLOATING THINGS OVERLAP: ' + pairs.slice(0, 4).join(' ; '));
  const tiny = [...document.querySelectorAll('body *')].filter((e) => vis(e) && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 2) && parseFloat(getComputedStyle(e).fontSize) < (mobile ? 12 : 11));
  if (tiny.length) out.push('TINY TEXT (' + tiny.length + '): ' + [...new Set(tiny.map((e) => e.textContent.trim().replace(/\\s+/g, ' ').slice(0, 26)))].slice(0, 5).join(' | '));
  const clipped = [...document.querySelectorAll('body *')].filter((e) => vis(e) && e.children.length === 0 && e.textContent.trim() && e.scrollWidth > e.clientWidth + 2 && /hidden|clip/.test(getComputedStyle(e).overflowX));
  if (clipped.length) out.push('CUT-OFF TEXT (' + clipped.length + '): ' + clipped.slice(0, 5).map((e) => '"' + e.textContent.trim().slice(0, 28) + '"').join(' | '));
  const broken = [...document.images].filter((i) => i.complete && i.naturalWidth === 0 && i.src && vis(i));
  if (broken.length) out.push('BROKEN IMAGES: ' + broken.slice(0, 3).map((i) => i.src.slice(-40)).join(' | '));
  const dialogs = [...document.querySelectorAll('[role=dialog], [role=alertdialog]')].filter(vis).map(label);
  if (dialogs.length) out.push('OPEN DIALOGS: ' + dialogs.join(' | '));
  return out;
})()`;

const steps = [];
let who = "";
async function step(name, { url, wait = 4000, ready, full = false, act } = {}) {
  const t0 = Date.now();
  if (url) await send("Page.navigate", { url: at(url) });
  if (act) await act();
  let ms = null;
  if (ready) { for (let i = 0; i < wait / 100; i++) { if (await ev(`!!(${ready})`)) { ms = Date.now() - t0; break; } await sleep(100); } }
  else await sleep(wait);
  await sleep(600);
  const audit = (await ev(AUDIT)) ?? ["(audit failed)"];
  const file = `${who}-${String(steps.filter((s) => s.who === who).length + 1).padStart(2, "0")}-${name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`;
  const m = await send("Page.getLayoutMetrics");
  const h = Math.min(Math.ceil(m.result?.cssContentSize?.height ?? device.height), 5000);
  const s = await send("Page.captureScreenshot", { format: "jpeg", quality: 60, ...(full ? { captureBeyondViewport: true, clip: { x: 0, y: 0, width: device.width, height: h, scale: device.mobile ? 0.5 : 0.6 } } : {}) });
  if (s.result?.data) writeFileSync(join(OUT, file + ".jpg"), Buffer.from(s.result.data, "base64"));
  const errs = errors.filter((e) => !/4455|ws:\/\/|ERR_CONNECTION_REFUSED|favicon|127\.0\.0\.1/i.test(e)); errors = [];
  const rec = { who, step: name, file, ms: ready ? ms ?? `not ready in ${wait} ms` : null, audit, errors: errs, text: (await ev(`document.body.innerText.slice(0, 600)`))?.replace(/\s+/g, " ") };
  steps.push(rec);
  console.log(`\n[${who}] ${name}${rec.ms !== null ? `  (${rec.ms}${typeof rec.ms === "number" ? " ms" : ""})` : ""}`);
  for (const a of audit) console.log("   · " + a);
  for (const e of errs) console.log("   ! " + e);
  return rec;
}
const click = (js) => ev(`(() => { const e = ${js}; if (!e) return false; e.scrollIntoView({ block: 'center' }); e.click(); return true; })()`);
const byText = (sel, re) => `[...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => ${re}.test(e.textContent))`;

// ================= Sana: first time, budget Android, opened the WhatsApp link =================
who = "sana"; await use("android");
await as(null);
await step("landing, signed out", { url: "/los6/", ready: "document.body.innerText.length > 50" });
await as("sana");
await step("sign-up form (first time)", { url: "/los6/", ready: "document.querySelector('.reg-card')", wait: 8000, full: true });
await click(byText(".reg-card", "/Spectator/"));
await step("chose spectator", { wait: 800, full: true });
await click(`document.querySelector('button.btn-primary.btn-lg')`);
await step("pressed Sign up straight away", { wait: 2500 });
console.log("   → calendar in view with the reason:", await ev(`(() => { const r = document.getElementById('reg-s2')?.getBoundingClientRect(); return { top: Math.round(r?.top ?? -1), hint: !!document.querySelector('.reg-section .error-text') }; })()`));
await click(`document.querySelector('.cal-d.is-play')`);
await sleep(500);
await click(`document.querySelector('button.btn-primary.btn-lg')`);
await step("signed up → spectator home", { wait: 9000, ready: "document.querySelector('.sp-nav')", full: true });
for (const tab of ["Predict", "Polls", "Ranks", "Food", "Me"]) {
  await click(byText(".sp-nav-item", `/^\\s*${tab}/`));
  await step(`tab ${tab}`, { wait: 2500, full: true });
}
await click(byText(".sp-nav-item", "/Home/"));
await sleep(800);
await click(`document.querySelector('.ask-fab')`);
await step("Ask Shaheen opened", { wait: 1500 });
await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true`);

// ================= Bilal: returning spectator at the venue, iPhone =================
who = "bilal"; await use("iphone");
await as("bilal");
await step("home at the venue", { url: "/los6/", ready: "document.querySelector('.sp-nav')", wait: 9000, full: true });
await click(`document.querySelector('.pc-open')`);
await step("tapped a player → card", { wait: 1500 });
await ev(`document.querySelector('.pc-close')?.click(); true`);
await click(`[...document.querySelectorAll('.sp-quick a, .sp-quick button')][0]`);
await step("first quick link", { wait: 3500, full: true });
await send("Page.navigate", { url: at("/los6/") }); await sleep(4000);
await click(`document.querySelector('.sp-photo-file')?.closest('section')?.querySelector('button, label')`);
await step("share a photo card", { wait: 1200 });
await step("recap page", { url: "/recap", ready: "document.querySelector('.rc-head')", wait: 8000, full: true });
await step("whole-event recap", { url: "/recap?day=all", ready: "document.querySelector('.rc-head')", wait: 8000, full: true });
await step("public info page", { url: "/public", wait: 5000, full: true });

// ================= Hamza: player, Pixel =================
who = "hamza"; await use("pixel");
await as("hamza");
await step("player home", { url: "/los6/", ready: "document.querySelector('.sp-nav')", wait: 9000, full: true });
await click(byText(".sp-nav-item", "/Me/"));
await step("Me tab", { wait: 2500, full: true });
await click(byText("button, a", "/sign-up|Edit/i"));
await step("edit my sign-up", { wait: 2500, full: true });
await step("handbook", { url: "/handbook", wait: 5000, full: true });
await step("draft page without a link", { url: "/draft", wait: 5000 });
await step("draft demo (captain view)", { url: "/overlay/draft?demo", wait: 5000 });
await step("event guide", { url: "/guide", wait: 4000, full: true });

// ================= Ayesha: caster on a tablet =================
who = "ayesha"; await use("tablet");
await as(null);
await step("casters page (no sign-in)", { url: "/casters", wait: 6000, full: true });

// ================= Usman: crew volunteer, first day, 1366×768 laptop =================
who = "usman"; await use("laptop");
await as("usman");
await step("dashboard, first visit", { url: "/los6/", ready: "document.querySelector('.dash-top')", wait: 10000 });
await sleep(2500);
await step("the tour starts", { wait: 500 });
for (let i = 0; i < 9; i++) { await click(byText(".tour-card button", "/Next|Done/")); await sleep(1300); }
await step("after the tour", { wait: 800 });
await click(`document.querySelector('.status-pill')`);
await step("status pill opened", { wait: 900 });
await click(`document.querySelector('.status-pill')`);
await click(`[...document.querySelectorAll('.dash-top button')].find((b) => /Waiting for you/.test(b.getAttribute('aria-label') ?? ''))`);
await step("bell opened", { wait: 900 });
await send("Input.dispatchMouseEvent", { type: "mousePressed", x: 900, y: 600, button: "left", clickCount: 1 });
await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: 900, y: 600, button: "left", clickCount: 1 });
await sleep(300);
console.log("   → bell closes on a click elsewhere:", await ev(`!document.querySelector('.wait-pop')`));
for (const part of ["Match", "Graphics"]) {
  await click(byText(".live-part", `/${part}/`));
  await step(`Live → ${part}`, { wait: 2500, full: true });
}
await click(`document.querySelector('.gl-row')`);
await step("record form open", { wait: 1200 });
await click(`document.querySelector('.dash-settings-btn')`);
await step("settings", { wait: 900 });
await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); true`);
await sleep(400);
await click(`[...document.querySelectorAll('.dash-top button')].find((b) => /Copilot/.test(b.textContent))`);
await step("Copilot open", { wait: 1500 });
await click(`[...document.querySelectorAll('.dash-top button')].find((b) => /Copilot/.test(b.textContent))`);
await click(byText(".dash-nav-item", "/^\\s*Help\\s*$/"));
await step("crew guide", { wait: 2000 });
await step("phone remote on the crew's phone", { url: "/remote", wait: 5000, act: async () => {} });

// ================= Org: organiser on a big screen =================
who = "org"; await use("desktop");
await as("org", `localStorage.setItem("los6.tour.v1." + ${JSON.stringify(P.org.id)}, "done")`);
await step("dashboard", { url: "/los6/", ready: "document.querySelector('.dash-top')", wait: 10000 });
for (const tab of ["Sign-ups", "Teams", "Schedule", "Checklist", "Users"]) {
  await click(byText(".dash-nav-item", `/^\\s*${tab}/`));
  await step(`tab ${tab}`, { wait: 3000 });
}
// the Event fund tab is only for its two keepers (lib/auth FUND_KEEPERS): this test admin is not one
if (await ev(`!!${byText(".dash-nav-item", "/^\\s*Event fund/")}`)) errors.push("Event fund tab shown to an admin who is not a fund keeper");

// ================= the venue TV =================
who = "tv"; await use("desktop");
await as(null);
await step("venue TV", { url: "/tv", wait: 8000 });
await sleep(9000);
await step("venue TV, next panel", { wait: 500 });

writeFileSync(join(OUT, "steps.json"), JSON.stringify(steps, null, 1));
chrome.kill();
process.exit(0);
