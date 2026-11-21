// LOS6 test suite "help": the help wiki at /help (phone and PC), the dashboard's "?" side panel, the Crew guide tab, links from /draft and the app.
// Run with: npm run test:ui -- help   (see tests/README.md).



import { at, bare } from "../lib/site.mjs";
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

// ---------- the help wiki
// how many pages the wiki has (all, and the organisers' section), counted from its source
const helpSrc = (f) => readFileSync(join(process.env.LOS6_ROOT, "apps/hub/src/help", f), "utf8");
const pagesIn = (f) => (helpSrc(f).match(/\bslug: "/g) ?? []).length;
const PAGES = ["everyone.ts", "crew.ts", "organisers.ts"].reduce((n, f) => n + pagesIn(f), 0);
const ORG_PAGES = pagesIn("organisers.ts");
await send("Page.enable"); await send("Runtime.enable");
const phone = { width: 390, height: 844, deviceScaleFactor: 2, mobile: true };
const desk = { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false };
await send("Emulation.setDeviceMetricsOverride", phone);
await send("Page.navigate", { url: at("/__blank") }); await sleep(400);
await ev(`localStorage.clear(); true`);
await send("Page.navigate", { url: at("/help") }); await sleep(4000);
ok("/help opens without signing in, with the three sections", await ev(`['Spectators & players', 'Broadcast crew', 'Organisers'].every(t => [...document.querySelectorAll('.help-sec h2')].some(h => h.textContent === t))`));
ok(`…and every page listed (${PAGES})`, await ev(`document.querySelectorAll('.help-cards a').length`) === PAGES, await ev(`document.querySelectorAll('.help-cards a').length`));
ok("phone: no sideways scrolling on the index", await ev(`document.documentElement.scrollWidth <= innerWidth + 1`));
await shot("help-index-phone", false);
await ev(`(() => { const i = document.querySelector('.help-search input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'how many coins do I start with'); i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
await sleep(600);
ok("search: “how many coins do I start with” → Predictions & Indy Coins first", /Predictions & Indy Coins/.test(await ev(`document.querySelector('.help-list a b')?.textContent ?? ''`)));
await ev(`document.querySelector('.help-list a').click(); true`); await sleep(800);
ok("…opens the page, with its own address", bare(await ev(`location.pathname`)) === "/help/predictions" && /Everyone starts with/.test(await ev(`document.querySelector('.help-article').textContent`)));
await shot("help-article-phone", false);
ok("phone: the article fits the screen", await ev(`document.documentElement.scrollWidth <= innerWidth + 1`));
ok("the numbers come from the coin rules (1,000 start, the house's 100 top-up)", await ev(`/1,000/.test(document.querySelector('.help-article').textContent) && /plus 100 coins from the house/.test(document.querySelector('.help-article').textContent)`));
await ev(`[...document.querySelectorAll('.help-article a')].find(a => /\\/help\\/polls/.test(a.getAttribute('href') ?? ''))?.click() ?? [...document.querySelectorAll('.help-pager a')].pop().click(); true`); await sleep(600);
ok("links inside move to the other page", (bare(await ev(`location.pathname`))).startsWith("/help/") && (bare(await ev(`location.pathname`))) !== "/help/predictions", bare(await ev(`location.pathname`)));
await send("Page.navigate", { url: at("/help/trouble") }); await sleep(3500);
ok("a shared link opens straight on its page (the When it goes wrong card, as a table)", await ev(`document.querySelectorAll('.help-table tbody tr').length`) >= 12);
await send("Page.navigate", { url: at("/help/nope") }); await sleep(3000);
ok("an unknown page says so and shows everything", /no help page called/.test(await ev(`document.body.textContent`)) && await ev(`document.querySelectorAll('.help-cards a').length`) === PAGES);
await send("Emulation.setDeviceMetricsOverride", desk);
await send("Page.navigate", { url: at("/help/org-test-day") }); await sleep(3500);
ok("PC: the section's pages on the side, and checklists you can tick", await ev(`document.querySelectorAll('.help-side li').length`) === ORG_PAGES && await ev(`document.querySelectorAll('.help-tasks input').length`) > 10);
await ev(`document.querySelector('.help-tasks input').click(); true`); await sleep(300);
await send("Page.navigate", { url: at("/help/org-test-day") }); await sleep(3000);
ok("…a tick stays for the day on this device", await ev(`document.querySelector('.help-tasks input').checked`));
await shot("help-article-pc", false);

// ---------- the draft page links captains to their guide
await send("Page.navigate", { url: at("/draft") }); await sleep(4000);
ok("/draft: “How the draft works” → the captain's guide", bare(await ev(`document.querySelector('.cm-help')?.getAttribute('href')`)) === "/help/captains");

// ---------- the dashboard: "?" buttons, the side panel, the Crew guide tab
await send("Page.navigate", { url: at("/__blank") }); await sleep(400);
await ev(`localStorage.clear(); localStorage.setItem(${JSON.stringify(KEY)}, ${JSON.stringify(JSON.stringify(sess))}); localStorage.setItem("los6.copilot","0"); localStorage.setItem("los6.livePart","match"); localStorage.setItem("los6.tour.v1." + ${JSON.stringify(sess.user.id)}, "done"); true`);
await send("Page.navigate", { url: at("/los6/#live") }); await sleep(5000);
// the cards load one by one (slower on the live site): wait for the game log's "?" too, up to 20 s
for (let i = 0; i < 30 && (await ev(`document.querySelectorAll('.help-link').length`)) < 4; i++) await sleep(500);
const helps = await ev(`[...document.querySelectorAll('.help-link')].map(b => b.getAttribute('aria-label'))`);
ok("dashboard cards have a “?” (Next step, Match, Game log, Polls…)", helps.length >= 4, helps.join(" | "));
await ev(`[...document.querySelectorAll('.help-link')].find(b => /Running a match/.test(b.getAttribute('aria-label'))).click(); true`); await sleep(800);
ok("“?” opens the page in a side panel, without leaving the dashboard", /Running a match/.test(await ev(`document.querySelector('.help-drawer')?.textContent ?? ''`)) && bare(await ev(`location.pathname`)) === "/");
await shot("help-drawer", false);
await ev(`[...document.querySelectorAll('.help-drawer a')].find(a => /^(\\/los6)?\\/help\\/captains$/.test(a.getAttribute('href')))?.click(); true`); await sleep(500);
ok("…links inside change the panel's page", /Captain's guide/.test(await ev(`document.querySelector('.help-drawer-head b')?.textContent ?? ''`)));
await ev(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true`); await sleep(300);
ok("…Esc closes it", await ev(`!document.querySelector('.help-drawer')`));
await ev(`[...document.querySelectorAll('.live-part')].find(b => /Graphics/.test(b.textContent)).click(); true`); await sleep(1200);
const open0 = await ev(`[...document.querySelectorAll('details.gfx-group')].map(d => d.open).join(',')`);
await ev(`document.querySelector('details.gfx-group .help-link').click(); true`); await sleep(600);
ok("“?” in a Graphics group header opens help without folding the group", /Graphics/.test(await ev(`document.querySelector('.help-drawer')?.textContent ?? ''`)) && await ev(`[...document.querySelectorAll('details.gfx-group')].map(d => d.open).join(',')`) === open0);
await ev(`document.querySelector('.help-drawer button[aria-label=Close]').click(); true`); await sleep(300);
ok("sidebar: Help & wiki opens /help", /^(\/los6)?\/help$/.test(await ev(`[...document.querySelectorAll('.dash-nav-item')].find(a => /Help/.test(a.textContent))?.getAttribute('href')`)));
await ev(`[...document.querySelectorAll('.dash-nav-item')].find(b => /Crew guide/.test(b.textContent)).click(); true`); await sleep(1500);
const crew = await ev(`({ secs: document.querySelectorAll('.crew-sec').length, ticks: document.querySelectorAll('#crew-crew-morning .help-tasks input').length, toc: document.querySelectorAll('.crew-toc a').length })`);
ok("the Crew guide tab is the wiki's crew pages, with the morning checklist", crew.secs >= 12 && crew.ticks >= 15 && crew.toc >= 12, JSON.stringify(crew));
await shot("help-crewguide", false);

// ---------- the spectator app links to it
await send("Emulation.setDeviceMetricsOverride", phone);
await send("Page.navigate", { url: at("/spectator#me") }); await sleep(5000);
ok("app → Me → Help & FAQ", await ev(`[...document.querySelectorAll('a.sp-list-row')].some(a => /^(\\/los6)?\\/help$/.test(a.getAttribute('href')) && /Help/.test(a.textContent))`));

const real = errors.filter((e) => !/4455|obs|ws:\/\/|ERR_CONNECTION_REFUSED|favicon/i.test(e));
ok("no page errors", !real.length, real.join(" | "));
console.log(`\n${pass} passed, ${fail} failed`);
chrome.kill();
process.exit(fail ? 1 : 0);
