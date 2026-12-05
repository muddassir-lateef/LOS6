// LOS6 test suite "tvs": the venue TVs, each set up on its own (lib/tvScreens.ts, pages/overlays/Tv.tsx,
// components/VenueTvs.tsx). Run with: npm run test:ui -- tvs
// Pure checks (slides from words, which TV a link is, takeovers, mirror, the tv.control tool on a
// made-up hub), then the TV page in a browser with ?slide= (an overlay scene in a frame, big text, a QR
// code) and ?screen=2. Changes nothing in the database.
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { at as page } from "../lib/site.mjs";
const { createServer } = await import("file:///" + process.env.LOS6_ROOT + "/node_modules/vite/dist/node/index.js");
const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "error" });
const load = (p) => vite.ssrLoadModule(p);
const T = await load("/src/lib/tvScreens.ts");
const A = await load("/src/lib/actions.ts");
const OUT = process.env.LOS6_TEST_OUT;
mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (n, c, x = "") => { c ? pass++ : fail++; console.log(`${c ? "PASS" : "FAIL"}  ${n}${x ? "  — " + String(x).slice(0, 300) : ""}`); };

// ---------------- slides from words
const p = (s) => T.parseSlide(s);
ok("slides: a panel, a Standings view, a scene, big text, a QR code", p("food")?.panel === "food" && p("standings:grid")?.overlay === "standings:grid" && p("break")?.overlay === "break" && p("text:Food is served|Upstairs")?.sub === "Upstairs" && p("qr:Vote|https://x.org")?.url === "https://x.org");
ok("slides: nonsense and a QR without a link are refused; 'standings' alone is the TV panel", p("standings")?.kind === "panel" && !p("nope") && !p("standings:nope") && !p("qr:Vote|not a link") && !p("text:"));
ok("slides: the victory showcase of a set", p("victory:m7")?.kind === "victory" && p("victory:m7").series === "M7" && T.slideLabel(p("victory:M7")) === "Victory showcase: M7" && !p("victory:"));
ok("every overlay slide has a page", T.TV_OVERLAYS.every((o) => o.path.startsWith("/overlay/") || o.path.startsWith("/cabin?")) /* the cabins' own screens too */ && T.TV_OVERLAYS.filter((o) => o.group === "Standings").length === 10 && T.TV_OVERLAYS.filter((o) => o.group === "Teams" && o.path.startsWith("/overlay/teams?view=")).length === 3
  && T.TV_OVERLAYS.filter((o) => o.group === "Coins" && o.path.startsWith("/overlay/coins?view=")).length === 4 && T.TV_OVERLAYS.filter((o) => o.group === "Scouting" && o.path.startsWith("/overlay/scouting?view=")).length === 5
  && T.TV_OVERLAYS.filter((o) => o.group === "Fantasy" && o.path.startsWith("/overlay/fantasy?view=")).length === 5);
ok("mirror: the Teams scene shows its view", T.mirrorSlide("Teams", "table", "players").overlay === "standings:players");

// ---------------- which TV, takeovers, mirror
const screens = T.DEFAULT_SCREENS;
ok("which TV: ?screen=2, its id, its name, anything else = the first", T.pickScreen(screens, "2").id === "tv2" && T.pickScreen(screens, "tv2").id === "tv2" && T.pickScreen(screens, "players").id === "tv2" && T.pickScreen(screens, "9").id === "tv1" && T.pickScreen(screens, null).id === "tv1");
ok("the two default TVs until the crew changes anything", T.screensOf({ screens: [] }).length === 2 && T.presetsOf({ presets: null }).map((x) => x.name).join() === "Match on,Break,Lunch,Day end");
const tk = { slide: p("food"), at: 0, until: 10_000, screens: ["tv2"] };
ok("takeover: only its TVs, only until it ends", T.takeoverOn(tk, "tv2", 5_000) && !T.takeoverOn(tk, "tv1", 5_000) && !T.takeoverOn(tk, "tv2", 11_000) && T.takeoverOn({ ...tk, until: null, screens: "all" }, "tv1", 9e12));
// takeovers from automations: a victory showcase is never cut short; the next waits for it
{
  const t0 = 1_000_000;
  const vic = { slide: T.parseSlide("victory:M7"), at: t0, until: t0 + 30_000, screens: "all" };
  const chg = { slide: T.parseSlide("standings:changed"), at: t0 + 8_000, until: t0 + 98_000, screens: "all" };
  const q = T.queueTakeover(vic, chg, t0 + 8_000);
  ok("takeover: What changed arriving 8 s into a victory waits for it (starts at 30 s, still 90 s long)", q.slide.kind === "victory" && q.then?.at === t0 + 30_000 && q.then.until === t0 + 120_000);
  ok("…the TVs show the victory until 30 s, then What changed", T.currentTakeover(q, t0 + 20_000)?.slide.kind === "victory" && T.currentTakeover(q, t0 + 31_000)?.slide.overlay === "standings:changed" && T.currentTakeover(q, t0 + 121_000) === null);
  const q2 = T.queueTakeover(chg, vic, t0 + 9_000);
  ok("…a new victory replaces anything at once", q2.slide.kind === "victory" && !q2.then);
  const q3 = T.queueTakeover({ ...vic, until: t0 + 1 }, chg, t0 + 8_000);
  ok("…and after the victory is over, the next starts straight away", q3.slide.overlay === "standings:changed" && !q3.then);
}
ok("mirror: Standings shows its view, Break the break, the game the score", T.mirrorSlide("Standings", "grid").overlay === "standings:grid" && T.mirrorSlide("Break", "table").overlay === "break" && T.mirrorSlide("Game", "table").panel === "live" && T.mirrorSlide(null, "table").panel === "live");

// ---------------- the tv.control tool on a made-up hub
const state = { tv: { message: "", pin: null, off: [], screens: [], presets: null, takeover: null }, show: { standingsView: "table", standingsTeam: null, standingsCycle: { on: false, views: ["table", "grid"], secs: 20 }, teamsView: "h2h", teamsCycle: { on: false, views: ["h2h", "team"], secs: 20 } } };
const hub = { get state() { return state; }, patch: (x) => { state.tv = { ...state.tv, ...x.tv }; } };
const tool = () => A.showActions({ hub, series: [], teams: [], polls: [] }).find((a) => a.id === "tv.control");
const run = async (args) => { try { return await tool().run(args); } catch (e) { return "ERR " + e.message; } };
await run({ do: "hold", slide: "standings:grid", screen: "2" });
const s2 = () => T.screensOf(state.tv)[1];
ok("tool: TV 2 holds the results grid (a permanent page), TV 1 untouched", s2().mode === "hold" && s2().slides.find((x) => x.id === s2().hold)?.overlay === "standings:grid" && T.screensOf(state.tv)[0].mode === "rotate");
await run({ do: "list", slides: "live, standings:bracket, text:Lunch at 2|Upstairs", screen: "Main hall" });
ok("tool: a new list for the main hall", T.screensOf(state.tv)[0].slides.map(T.slideLabel).join(" | ") === "Score & up next | Road to the final | Text: Lunch at 2", T.screensOf(state.tv)[0].slides.map(T.slideLabel).join(" | "));
const bad = await run({ do: "list", slides: "live, nonsense" });
ok("tool: an unknown slide is refused with the choices", /^ERR Unknown slide: nonsense/.test(bad), bad);
await run({ do: "preset", preset: "break", screen: "all" });
ok("tool: a saved list on every TV", T.screensOf(state.tv).every((x) => x.mode === "rotate" && x.slides[0].overlay === "standings:changed"));
await run({ do: "takeover", slide: "text:Food is served", seconds: 60 });
ok("tool: takeover on every TV for 60 s", state.tv.takeover?.screens === "all" && state.tv.takeover.until - Date.now() > 55_000 && state.tv.takeover.slide.title === "Food is served");
await run({ do: "end_takeover" });
await run({ do: "ticker", screen: "2", message: "Players: lobby opens at 4" });
ok("tool: TV 2's own ticker; takeover ended", state.tv.takeover === null && s2().ticker === "own" && s2().message === "Players: lobby opens at 4");
await run({ do: "mode", mode: "mirror", screen: "1" });
ok("tool: TV 1 mirrors the stream", T.screensOf(state.tv)[0].mode === "mirror");
ok("tool: tv.announce and tv.pin still there for old automations", ["tv.announce", "tv.pin"].every((id) => A.showActions({ hub, series: [], teams: [], polls: [] }).some((a) => a.id === id)));

// ---------------- the TV page in a browser
const PORT = 9349;
const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "los6tvs-"))}`, "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
for (let i = 0; i < 40; i++) { try { await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); break; } catch { await sleep(250); } }
const tab = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" })).json();
const ws = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((res) => (ws.onopen = res));
let id = 0; const pending = new Map(); const errors = [];
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); }
  if (d.method === "Runtime.exceptionThrown") errors.push("EXCEPTION " + (d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text).split("\n")[0]);
};
const send = (method, params = {}) => new Promise((res) => { const my = ++id; pending.set(my, res); ws.send(JSON.stringify({ id: my, method, params })); setTimeout(() => { if (pending.has(my)) { pending.delete(my); res({}); } }, 15000); });
const ev = async (expr) => (await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;
const shot = async (name) => { const s = await send("Page.captureScreenshot", { format: "jpeg", quality: 70 }); if (s.result) writeFileSync(join(OUT, name + ".jpg"), Buffer.from(s.result.data, "base64")); };
await send("Page.enable"); await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
const go = async (path, wait = 4500) => { errors.length = 0; await send("Page.navigate", { url: page(path) }); await sleep(wait); };

await go("/tv?slide=standings:grid&look=v2", 6500);
const f = await ev(`(() => { const o = document.querySelector('.tv-ovl.is-shown'); const fr = o && [...o.querySelectorAll('iframe')].find(x => !x.classList.contains('tv-ovl-bg')); const doc = fr?.contentDocument; return { shown: !!o, src: fr?.getAttribute('src') ?? '', bg: !!o?.querySelector('.tv-ovl-bg'), grid: !!doc?.querySelector('.bd-grid'), header: !!document.querySelector('.tv-head') }; })()`);
ok("TV: an overlay scene as a slide (results grid in a frame, with the moving background, no TV header over it)", f?.shown && /\/overlay\/standings\?view=grid/.test(f.src) && f.bg && f.grid && !f.header && !errors.length, JSON.stringify({ ...f, errors }));
await shot("tvs-grid");
await go("/tv?slide=" + encodeURIComponent("text:Food is served|Upstairs, by the stairs"));
const tx = await ev(`({ t: document.querySelector('.tv-text-title')?.textContent, s: document.querySelector('.tv-text-sub')?.textContent, head: !!document.querySelector('.tv-head') })`);
ok("TV: a big-text slide, with the header", tx?.t === "Food is served" && tx?.s === "Upstairs, by the stairs" && tx.head && !errors.length, JSON.stringify(tx));
await shot("tvs-text");
await go("/tv?slide=" + encodeURIComponent("qr:Vote for the best caster|https://www.aoepak.com/los6/vote"));
const qr = await ev(`({ img: !!document.querySelector('.tv-qr img'), title: document.querySelector('.tv-join .tv-h2')?.textContent })`);
ok("TV: a QR slide to any link", qr?.img && qr.title === "Vote for the best caster" && !errors.length, JSON.stringify(qr));
// the victory takeover: the last set won, in the browser
const won = await ev(`fetch(${JSON.stringify(page("/"))}).then(() => true)`);
await go("/tv?slide=victory:M1", 6500);
const vic = await ev(`({ show: !!document.querySelector('.tvv'), title: document.querySelector('.tvv-title')?.textContent, team: document.querySelector('.tvv-team')?.textContent, players: document.querySelectorAll('.tvv-players figure').length, flash: !!document.querySelector('.tvv-flash'), banner: document.querySelector('video.tvv-banner')?.getAttribute('src') ?? '', dust: !!document.querySelector('video.tvv-dust'), flare: !!document.querySelector('.tvv-flare'), embers: document.querySelectorAll('.tvv-embers i').length, header: !!document.querySelector('.tv-head'), over: [...document.querySelectorAll('.tvv-copy, .tvv-players')].filter((e) => e.getBoundingClientRect().bottom > 1081).length })`);
ok("TV: the victory showcase (the winner's banner film, gold dust, flash, lens flare, embers, VICTORY, its players), full screen, nothing off the bottom", won && vic?.show && /Victory|Champions/i.test(vic.title ?? "") && !!vic.team && vic.players >= 3 && vic.flash && /\/brand\/v2\/(team-|hall)/.test(vic.banner) && vic.dust && vic.flare && vic.embers > 20 && !vic.header && vic.over === 0 && !errors.length, JSON.stringify({ ...vic, errors }));
await shot("tvs-victory");
// transitions: the stinger between slides, but a quiet fade while a game is being played
const envT = Object.fromEntries((await import("node:fs")).readFileSync(process.env.LOS6_ROOT + "/.env", "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")]));
const rest = async (q) => (await fetch(`${envT.SUPABASE_URL}/rest/v1/${q}`, { headers: { apikey: envT.SUPABASE_PUBLISHABLE_KEY } })).json();
const live = (await rest("series?status=eq.live&select=id,code"))[0];
const running = live ? (await rest(`series_clock?series_id=eq.${live.id}&game=gt.0&ended_at=is.null&select=game`)).length > 0 : false;
await go("/tv?screen=1", 5000);
const tr = await ev(`document.querySelector('.tv-zoom')?.dataset.transition`);
ok(`TV: ${running ? "a game is being played: a quiet fade, no stinger" : "no game being played: the stinger between slides"}`, tr === (running ? "quiet" : "stinger"), `${tr} (live: ${live?.code ?? "none"}, game running: ${running})`);
await go("/tv?screen=2");
// the TV is counted on the dashboard (realtime presence): it says which TV it is and what it shows
const { createClient } = await import("file:///" + process.env.LOS6_ROOT + "/node_modules/@supabase/supabase-js/dist/index.mjs");
const watcher = createClient(envT.SUPABASE_URL, envT.SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
const pres = watcher.channel("los6-tvs");
pres.on("presence", { event: "sync" }, () => {}); // presence is only sent to a channel that listens for it
await new Promise((res) => pres.subscribe((st) => st === "SUBSCRIBED" && res()));
await sleep(2500);
const tvsHere = Object.values(pres.presenceState()).flat();
ok("TV 2 is counted as on, with what it shows", tvsHere.some((t) => t.screen === "tv2" && t.name && t.slide), JSON.stringify(tvsHere).slice(0, 200));
await watcher.removeChannel(pres);
ok("TV 2 opens on its own setup, no page errors", (await ev(`!!document.querySelector('.tv-panel, .tv-ovl.is-shown')`)) && !errors.length, errors.join(" | "));
await shot("tvs-screen2");

chrome.kill();
await vite.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
