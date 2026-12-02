// LOS6 test suite "showmatch": the spectators' 4v4 show match. Dashboard → Show match (pick players,
// name a team, make a captain, Undo), the player's Home card, the database rules (who may change the
// teams, four civs a team in the game log, show players may stake on it like anyone) and the 4v4 civ draft.
// Run with: npm run test:ui -- showmatch   (see tests/README.md). The show teams are one real row: the
// runner saves it first and puts it back afterwards. Test rows are named FN… and removed.
//
// Personas (tests/lib/runners.py): Sana (spectator, not signed up), Bilal (spectator, signed up for
// Thu and Fri), Hamza (player), Usman (crew), Org (admin).
import { at } from "../lib/site.mjs";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const P = JSON.parse(process.env.PERSONAS);
const OUT = process.env.LOS6_TEST_OUT + "/showmatch";
mkdirSync(OUT, { recursive: true });
const env = Object.fromEntries(readFileSync(process.env.LOS6_ROOT + "/.env", "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")]));
const KEY = `sb-${new URL(env.SUPABASE_URL).hostname.split(".")[0]}-auth-token`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, note = "") => { c ? pass++ : fail++; console.log(`${c ? "PASS" : "FAIL"}  ${n}${note ? "  — " + note : ""}`); };

const sess = {};
for (const k of ["bilal", "usman", "org"]) sess[k] = await (await fetch(`${env.SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ email: P[k].email, password: P[k].password }) })).json();
const rest = async (who, path, method = "GET", body) => {
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, { method, headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, ...(who ? { Authorization: `Bearer ${sess[who].access_token}` } : {}), "Content-Type": "application/json", Prefer: "return=representation" }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text();
  return { status: r.status, data: t ? JSON.parse(t) : null };
};
const showData = async () => (await rest(null, "show_teams?id=eq.1&select=data")).data?.[0]?.data;

async function browser(port, device) {
  const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "los6shm-"))}`, "about:blank"], { stdio: "ignore" });
  for (let i = 0; i < 40; i++) { try { await (await fetch(`http://127.0.0.1:${port}/json`)).json(); break; } catch { await sleep(250); } }
  const t = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })).json();
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0; const pending = new Map(); const errors = [];
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } if (d.method === "Runtime.exceptionThrown") errors.push(d.params.exceptionDetails.exception?.description?.split("\n")[0] ?? d.params.exceptionDetails.text); };
  const send = (method, params = {}) => new Promise((r) => { const my = ++id; pending.set(my, r); ws.send(JSON.stringify({ id: my, method, params })); setTimeout(() => { if (pending.has(my)) { pending.delete(my); r({}); } }, 15000); });
  const ev = async (expr) => (await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", device);
  const shot = async (name) => { const s = await send("Page.captureScreenshot", { format: "jpeg", quality: 70 }); if (s.result?.data) writeFileSync(join(OUT, name + ".jpg"), Buffer.from(s.result.data, "base64")); };
  const go = (url) => send("Page.navigate", { url: at(url) });
  const as = async (k, url) => {
    await go("/__blank"); await sleep(400);
    await ev(`localStorage.clear(); sessionStorage.clear(); localStorage.setItem(${JSON.stringify(KEY)}, ${JSON.stringify(JSON.stringify(sess[k]))}); localStorage.setItem("los6.tour.v1." + ${JSON.stringify(P[k].id)}, "done"); localStorage.setItem("los6.livePart", "match"); true`);
    await go(url);
  };
  return { chrome, send, ev, shot, go, as, errors };
}
const until = async (b, expr, ms = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await b.ev(`!!(${expr})`)) return Date.now() - t0; await sleep(250); } return null; };
const B = await browser(9381, { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
const A = await browser(9382, { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });

try {
  // ---------- the database rules
  console.log("\n— The show teams: who may change them");
  const start = await showData();
  ok("anyone can read the show teams (overlays, the app)", Array.isArray(start?.teams) && start.teams.length === 2, JSON.stringify(start).slice(0, 100));
  const spect = await rest("bilal", "show_teams?id=eq.1", "PATCH", { data: { teams: [] } });
  ok("a spectator can't change them", (spect.data ?? []).length === 0 && JSON.stringify(await showData()) === JSON.stringify(start));
  const crew = await rest("usman", "show_teams?id=eq.1", "PATCH", { data: start });
  ok("the crew can", crew.status === 200 && (crew.data ?? []).length === 1, String(crew.status));
  // the rest starts from empty teams (the runner saved the real ones and puts them back after)
  await rest("org", "show_teams?id=eq.1", "PATCH", { data: { teams: start.teams.map((t, i) => ({ ...t, name: `Show team ${i + 1}`, captain: null, players: [] })) } });

  // ---------- Dashboard → Show match
  console.log("\n— Dashboard → Show match");
  await B.as("org", "/los6/#showmatch");
  ok("the dashboard has a Show match tab", await until(B, "[...document.querySelectorAll('.card-title')].some(t => /Show match/.test(t.textContent))", 20000) !== null);
  const head = await B.ev(`[...document.querySelectorAll('.card-head')].find(h => /Show match/.test(h.textContent))?.textContent ?? ''`);
  ok("…the real show match: Friday 10:30 pm, best of 3, 4v4", /Fri/.test(head) && /10:30 ?pm/i.test(head) && /best of 3/.test(head) && /4v4/.test(head), head);
  ok("…with the checklist (players, captains, casters, drafts)", await B.ev(`document.querySelectorAll('.shm-steps li').length`) === 4);
  await until(B, "[...document.querySelectorAll('.shm-pool li')].some(l => /FN Bilal/.test(l.textContent))", 10000);
  const pool = await B.ev(`[...document.querySelectorAll('.shm-pool li')].map(l => l.querySelector('b')?.textContent)`);
  ok("signed-up spectators at the venue on Friday are listed (Bilal)", pool?.includes("FN Bilal"), `${pool?.length} listed`);
  ok("…not players, nor people who haven't signed up", !pool?.includes("FN Hamza") && !pool?.includes("FN Sana"));
  await B.ev(`[...document.querySelectorAll('.shm-pool li')].find(l => /FN Bilal/.test(l.textContent)).querySelectorAll('button')[0].click(); true`);
  const added = await until(B, "[...document.querySelectorAll('.shm-team')][0]?.textContent.includes('FN Bilal')", 8000);
  ok("+ Show team 1 puts him on the team", added !== null);
  ok("…saved for everyone", (await showData())?.teams?.[0]?.players?.some((p) => p.user_id === P.bilal.id));
  ok("…with Undo", /FN Bilal on/.test(await B.ev(`document.querySelector('.undo-bar')?.textContent ?? ''`)));
  ok("…and the first player becomes captain by default", (await showData())?.teams?.[0]?.captain === P.bilal.id);
  await B.ev(`(() => { const i = document.querySelector('.shm-name'); i.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'FN Falcons'); i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); return true; })()`);
  ok("renaming a team saves it", await until(B, "true", 1500) !== null && (await (async () => { for (let i = 0; i < 20; i++) { if ((await showData())?.teams?.[0]?.name === "FN Falcons") return true; await sleep(300); } return false; })()));
  ok("the WhatsApp message lists the team and the captain", await until(B, "(document.querySelector('.shm-msg')?.textContent ?? '').includes('FN Falcons: FN Bilal (captain)')", 8000) !== null, await B.ev(`document.querySelector('.shm-msg')?.textContent.slice(0, 120) ?? ''`));
  await B.shot("showmatch-tab");

  // ---------- Bilal's app
  console.log("\n— Bilal's Home");
  await A.as("bilal", "/los6/");
  const card = await until(A, "[...document.querySelectorAll('.rw')].some(c => /You’re in the show match/.test(c.textContent))", 15000);
  ok("Home says he's in the show match", card !== null);
  ok("…his team, that he's captain, and when", await A.ev(`(() => { const c = [...document.querySelectorAll('.rw')].find(c => /You’re in the show match/.test(c.textContent)); return /FN Falcons/.test(c.textContent) && /captain/.test(c.textContent) && /Fri/.test(c.textContent); })()`));
  await A.shot("show-home");

  // ---------- the rules of the match itself (a test show match, FNS)
  console.log("\n— A show match game is 4v4");
  const s = (await rest("org", "series", "POST", { code: "FNS", label: "FN Show test", stage: "show", best_of: 3, position: 99, status: "upcoming" })).data?.[0];
  const civs = (side, n, pockets, off = 0) => ["Franks", "Britons", "Mongols", "Huns", "Aztecs", "Mayans", "Goths", "Celts"].slice(off, off + n)
    .map((civ, i) => ({ side, civ, player: `FN p${side}${i}`, position: i < pockets ? "pocket" : "flank" }));
  const three = await rest("org", "series_games", "POST", { series_id: s.id, game: 1, map: "Arabia", winner: "a", civs: [...civs("a", 3, 1), ...civs("b", 3, 1, 4)] });
  ok("a 3v3 result is refused in the show match", three.status >= 400 && /needs exactly 4 civs/.test(JSON.stringify(three.data)), JSON.stringify(three.data).slice(0, 120));
  const onePocket = await rest("org", "series_games", "POST", { series_id: s.id, game: 1, map: "Arabia", winner: "a", civs: [...civs("a", 4, 1), ...civs("b", 4, 2, 4)] });
  ok("…so is a 4v4 with one pocket (needs two)", onePocket.status >= 400 && /2 pocket/.test(JSON.stringify(onePocket.data)), JSON.stringify(onePocket.data).slice(0, 120));
  const four = await rest("org", "series_games", "POST", { series_id: s.id, game: 1, map: "Arabia", winner: "a", civs: [...civs("a", 4, 2), ...civs("b", 4, 2, 4)] });
  ok("a 4v4 with two pockets and two flanks a team is recorded", four.status === 201, JSON.stringify(four.data).slice(0, 120));
  ok("…and counts in its score", (await rest("org", `series?id=eq.${s.id}&select=score_a`)).data?.[0]?.score_a === 1);

  // ---------- players may stake on their own series (0090), the show match too
  console.log("\n— Indy Coins");
  const [poll] = (await rest("org", "polls", "POST", { kind: "predict", question: "FN Who wins the show match?", options: ["FN Falcons", "Show team 2"], status: "open", series_id: s.id, house_bonus: 100 })).data ?? [];
  const stake = await rest("bilal", "poll_votes", "POST", { poll_id: poll.id, user_id: P.bilal.id, choice: 0, stake: 100 });
  ok("a show player can stake on the show match", stake.status === 201, JSON.stringify(stake.data).slice(0, 140));
  await rest("bilal", `poll_votes?poll_id=eq.${poll.id}&user_id=eq.${P.bilal.id}`, "DELETE"); // the stake goes back

  // ---------- the game log form and the draft lobby (dashboard)
  console.log("\n— The dashboard's game log and draft");
  await B.as("org", "/los6/#live");
  await until(B, "document.querySelector('#gl-series')", 20000);
  await B.ev(`(() => { const s = document.querySelector('#gl-series'); const o = [...s.options].find(o => /FN Show test/.test(o.textContent)); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, o.value); s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await sleep(800);
  ok("the game log text says four civs for the show match", /four civs/.test(await B.ev(`document.querySelector('#gl-title')?.closest('.card')?.textContent ?? ''`)));
  await B.ev(`[...document.querySelectorAll('.gl-row')][1]?.click(); true`); await sleep(800);
  const rows = await B.ev(`document.querySelectorAll('.gl-edit .gl-civ:not(.gl-civ-head)').length`);
  ok("…and its line-up form has four civs a team", rows === 8, `${rows} rows`);
  await B.shot("showmatch-gamelog");
  await B.go("/draft"); await until(B, "document.querySelector('.cm-series')", 20000);
  ok("/draft doesn't offer the show match until both teams have four players", !(await B.ev(`[...document.querySelectorAll('.cm-ser-code')].some(c => /^SHOW/.test(c.textContent))`)));
  // fill both teams (four each) for a moment, straight in the database
  const four4 = (n) => Array.from({ length: 4 }, (_, i) => ({ user_id: i === 0 && n === 0 ? P.bilal.id : `00000000-0000-0000-0000-00000000000${n * 4 + i}`, name: `FN T${n}P${i}`, avatar: null }));
  await rest("org", "show_teams?id=eq.1", "PATCH", { data: { teams: [{ name: "FN Falcons", color: "#0ea5e9", captain: P.bilal.id, players: four4(0) }, { name: "FN Lions", color: "#f59e0b", captain: null, players: four4(1) }] } });
  await B.go("/draft"); await until(B, "[...document.querySelectorAll('.cm-ser-code')].some(c => /^SHOW/.test(c.textContent))", 15000);
  ok("…then it does, with both show teams", await B.ev(`(() => { const b = [...document.querySelectorAll('.cm-ser')].find(b => /^SHOW/.test(b.querySelector('.cm-ser-code').textContent)); return !!b && /FN Falcons/.test(b.textContent) && /FN Lions/.test(b.textContent); })()`));
  await B.ev(`[...document.querySelectorAll('.cm-kind')][1].click(); [...document.querySelectorAll('.cm-ser')].find(b => /^SHOW/.test(b.querySelector('.cm-ser-code').textContent)).click(); true`); await sleep(400);
  ok("…and its civ draft has twelve picks a team (4 players x 3 games)", /12 picks each/.test(await B.ev(`[...document.querySelectorAll('.cm-kind')][1].textContent`)));
  await B.shot("showmatch-draft");
  ok("the casting desk lists the show match", await (async () => { await B.as("org", "/los6/#casting"); return (await until(B, "/Show match/.test(document.querySelector('.cst-desk')?.textContent ?? '')", 15000)) !== null; })());
} finally {
  const errs = [...A.errors, ...B.errors].filter((e) => !/4455|obs|ws:\/\/|ERR_CONNECTION_REFUSED|favicon/i.test(e));
  ok("no page errors", !errs.length, errs.join(" | "));
  console.log(`\n${pass} passed, ${fail} failed`);
  A.chrome.kill(); B.chrome.kill();
  process.exit(fail ? 1 : 0);
}
