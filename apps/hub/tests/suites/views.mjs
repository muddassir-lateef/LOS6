// LOS6 test suite "views": the Standings scene's views (lib/standingsViews.ts, lib/road.ts,
// lib/eventStats.ts, pages/overlays/StandingsBoards.tsx). Run with: npm run test:ui -- views
// Pure checks on a made-up round robin (clinch numbers proved by playing them out, what's at stake in
// words, the results grid, records, the rotation clock, Copilot's standings.view), then every view
// opened in a browser on the real data with no page errors. Changes nothing in the database.
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { at as page } from "../lib/site.mjs";
const { createServer } = await import("file:///" + process.env.LOS6_ROOT + "/node_modules/vite/dist/node/index.js");
const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "error" });
const load = (p) => vite.ssrLoadModule(p);
const R = await load("/src/lib/road.ts");
const E = await load("/src/lib/eventStats.ts");
const V = await load("/src/lib/standingsViews.ts");
const A = await load("/src/lib/actions.ts");
const OUT = process.env.LOS6_TEST_OUT;
mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (n, c, x = "") => { c ? pass++ : fail++; console.log(`${c ? "PASS" : "FAIL"}  ${n}${x ? "  — " + String(x).slice(0, 300) : ""}`); };

// ---------------- a made-up round robin: 6 teams, 15 sets
const N = 6;
const pairs = [];
for (let a = 0; a < N; a++) for (let b = a + 1; b < N; b++) pairs.push([a, b]);
const mk = (i, [a, b], score, status) => ({ id: `s${i}`, code: `M${i + 1}`, label: "", stage: "group", team_a: a, team_b: b, seed_a: null, seed_b: null, best_of: 3, score_a: score[0], score_b: score[1], status, starts_at: null, position: i + 1 });
// the first 9 played (team 0 strong, team 5 weak), 6 left: every way is counted
const results = [[2, 0], [2, 1], [2, 0], [1, 2], [2, 1], [0, 2], [2, 1], [1, 2], [2, 0]];
const series = pairs.map((p, i) => mk(i, p, results[i] ?? [0, 0], i < results.length ? "done" : "upcoming"));
const r = R.road(series, N);
ok("road: 6 sets left are counted exactly, with a history entry per finished set", r.exact && r.left === 6 && r.historyCodes.length === 9 && r.teams.every((t) => t.history.length === 10), JSON.stringify({ exact: r.exact, left: r.left, codes: r.historyCodes.length }));
ok("road: what's at stake for the next four sets", r.stakes.length === 4 && r.stake === r.stakes[0], r.stakes.map((s) => s.series.code).join());

// the clinch number, proved: for every team that has one, every way of winning that many of its sets
// (the fewest points a win gives, any scores elsewhere) puts it in the Grand Final. A season in round
// order (each team 3 played, 2 left) where the leader can make sure on its own.
const ROUNDS = [[[0, 5], [1, 4], [2, 3]], [[0, 4], [5, 3], [1, 2]], [[0, 3], [4, 2], [5, 1]], [[0, 2], [3, 1], [4, 5]], [[0, 1], [2, 5], [3, 4]]];
const rr = ROUNDS.flat();
const res2 = [[2, 0], [2, 1], [1, 2], [2, 0], [0, 2], [2, 1], [2, 0], [2, 1], [1, 2]];
const season = rr.map((p, i) => mk(i, p, res2[i] ?? [0, 0], i < res2.length ? "done" : "upcoming"));
const r2 = R.road(season, N);
const withClinch = [...r.teams.map((t) => ({ t, ss: series })), ...r2.teams.map((t) => ({ t, ss: season }))].filter(({ t }) => t.clinch !== null);
let proved = true, why = "";
for (const { t, ss } of withClinch) {
  const mine = ss.filter((s) => s.status !== "done" && (s.team_a === t.team || s.team_b === t.team));
  for (let mask = 0; mask < 1 << mine.length; mask++) {
    const wins = mine.filter((_, k) => mask & (1 << k));
    if (wins.length < t.clinch) continue;
    const played = ss.map((s) => {
      const k = mine.indexOf(s);
      if (k < 0) return s;
      const won = !!(mask & (1 << k));
      const sc = won ? [2, 1] : [0, 2];
      return { ...s, status: "done", score_a: s.team_a === t.team ? sc[0] : sc[1], score_b: s.team_a === t.team ? sc[1] : sc[0] };
    });
    const after = R.road(played, N).teams.find((x) => x.team === t.team);
    if (after.status !== "in") { proved = false; why = `team ${t.team} clinch ${t.clinch}, mask ${mask}: ${after.status} ${after.chance}`; }
  }
}
ok(`clinch numbers hold: ${withClinch.length} team(s) with one, every way of winning that many sets puts them in`, withClinch.length > 0 && proved, why || withClinch.map(({ t }) => `${t.team}:${t.clinch}/${t.left}`).join(" "));
// and the number is the smallest: one win fewer can still leave it out
let least = true, leastWhy = "";
for (const { t, ss } of withClinch) {
  if (t.clinch < 1) continue;
  const mine = ss.filter((s) => s.status !== "done" && (s.team_a === t.team || s.team_b === t.team));
  const fewer = t.clinch - 1;
  const ways = R.road(ss, N);
  // with exactly `fewer` wins some way leaves it out: check through the road of each choice of wins
  let canMiss = false;
  for (let mask = 0; mask < 1 << mine.length && !canMiss; mask++) {
    if (mine.filter((_, k) => mask & (1 << k)).length !== fewer) continue;
    const played = ss.map((s) => { const k = mine.indexOf(s); if (k < 0) return s; const won = !!(mask & (1 << k)); const sc = won ? [2, 1] : [0, 2]; return { ...s, status: "done", score_a: s.team_a === t.team ? sc[0] : sc[1], score_b: s.team_a === t.team ? sc[1] : sc[0] }; });
    if (R.road(played, N).teams.find((x) => x.team === t.team).status !== "in") canMiss = true;
  }
  if (!canMiss && ways.exact) { least = false; leastWhy = `team ${t.team}: ${fewer} wins already always in`; }
}
ok("clinch numbers are the smallest (one win fewer can still miss)", least, leastWhy);
ok("clinch: in/out teams have none; the text reads as a sentence", [...r.teams, ...r2.teams].filter((t) => t.status !== "race").every((t) => t.clinch === null) && withClinch.every(({ t }) => /in for sure$/.test(R.clinchText(t)) && /^In /.test(R.clinchShort(t))), withClinch.map(({ t }) => `${R.clinchText(t)} / ${R.clinchShort(t)}`).join(" | "));

// what's at stake, in words
const name = (t) => ["Lahore", "Quetta", "Multan", "Islamabad", "Karachi", "Peshawar"][t];
const lines = r.stakes.flatMap((s) => R.stakeLines(s, r, name));
ok("scenarios: every line is a sentence naming a team", lines.length > 0 && lines.every((l) => /^(If |A win |[A-Z][a-z]+ want )/.test(l.text) && l.text.endsWith(".")), lines.slice(0, 4).map((l) => l.text).join(" | "));
// a certain line must be true: play that set that way and the team is in (or out)
let sure = true, sureWhy = "";
for (const s of r.stakes) for (const o of s.outcomes) for (const t of [...o.clinch, ...o.out]) {
  const after = R.road(series.map((x) => (x.id === s.series.id ? { ...x, status: "done", score_a: o.score[0], score_b: o.score[1] } : x)), N).teams.find((x) => x.team === t);
  if (after.status !== (o.clinch.includes(t) ? "in" : "out")) { sure = false; sureWhy = `${s.series.code} ${o.score} team ${t}: ${after.status}`; }
}
ok("scenarios: every 'into the Grand Final' / 'out' result is true when played", sure, sureWhy || `${lines.filter((l) => l.kind === "in" || l.kind === "out").length} certain lines`);

// ---------------- results grid
const grid = E.resultsGrid(series, N);
ok("results grid: each pairing twice, mirrored, nothing on the diagonal", grid.every((row, i) => row.every((c, j) => (i === j ? c === null : c && grid[j][i].mine === c.theirs && grid[j][i].series.id === c.series.id))));
ok("results grid: a win from one side is a loss from the other", grid[0][1].won === true && grid[1][0].won === false && grid[0][1].mine === 2 && grid[0][1].theirs === 0);

// ---------------- records: a comeback, a longest game, a player's run
const teams = Array.from({ length: N }, (_, i) => ({ name: name(i), color: "#888", players: [{ user_id: `u${i}`, name: `P${i}`, avatar: null }] }));
const games = [], clock = [];
const t0 = Date.parse("2026-12-18T10:00:00Z");
series.filter((s) => s.status === "done").forEach((s, k) => {
  const w = s.score_a > s.score_b ? "a" : "b", l = w === "a" ? "b" : "a";
  const order = Math.min(s.score_a, s.score_b) ? [l, w, w] : [w, w]; // a 2–1 here is always a comeback
  order.forEach((g, i) => {
    games.push({ series_id: s.id, game: i + 1, map: i ? "Arena" : "Arabia", winner: g, civs: [{ side: "a", civ: "Franks", player: `P${s.team_a}` }, { side: "b", civ: "Huns", player: `P${s.team_b}` }], updated_at: "" });
    const start = t0 + (k * 3 + i) * 3600_000;
    clock.push({ series_id: s.id, game: i + 1, started_at: new Date(start).toISOString(), ended_at: new Date(start + (30 + k + i) * 60_000).toISOString(), stream_tc: null, updated_at: "" });
  });
});
const rec = E.records(series, games, clock, teams);
const byId = Object.fromEntries(rec.map((x) => [x.id, x]));
ok("records: longest game, fastest win, comebacks, went the distance, longest set", ["longest", "fastest", "comebacks", "distance", "longset"].every((k) => byId[k]), rec.map((x) => `${x.id}=${x.value}`).join(" "));
const longestMin = Math.max(...clock.map((c) => Math.round((Date.parse(c.ended_at) - Date.parse(c.started_at)) / 60_000)));
ok("records: the longest game is the longest timed", byId.longest?.value === `${longestMin} min`, `${byId.longest?.value} vs ${longestMin}`);
ok("records: comebacks counted (every 2–1 here)", byId.comebacks?.value === String(results.filter((x) => Math.min(...x) > 0).length), byId.comebacks?.value);
ok("records: a civ specialist from the game log", !!byId.specialist && /Franks|Huns/.test(byId.specialist.value), byId.specialist?.value);

// ---------------- today
const timed = series.map((s, i) => ({ ...s, starts_at: new Date(t0 + i * 3 * 3600_000).toISOString() }));
const td = E.todaySets(timed);
ok("today: the day of the last finished set, its sets in order", !!td.day && td.sets.length > 0 && td.sets.every((s, i, l) => !i || l[i - 1].position < s.position) && td.sets.some((s) => s.id === "s8"), `${td.day}: ${td.sets.map((s) => s.code).join(" ")}`);

// ---------------- the rotation clock
const cyc = { on: true, views: ["table", "bracket", "grid"], secs: 20 };
ok("rotation: each view in turn, the same for the same moment", V.cycleView(cyc, "h2h", 0) === "table" && V.cycleView(cyc, "h2h", 20_000) === "bracket" && V.cycleView(cyc, "h2h", 45_000) === "grid" && V.cycleView(cyc, "h2h", 60_000) === "table");
ok("rotation: off, or one view, or unknown ids", V.cycleView({ ...cyc, on: false }, "h2h", 20_000) === "h2h" && V.cycleView({ ...cyc, views: ["race"] }, "h2h", 0) === "race" && V.cycleView({ ...cyc, views: ["nope", "grid"] }, "h2h", 0) === "grid");
ok("views: 27, every id unique, every group known", V.STANDINGS_VIEWS.length === 27 && new Set(V.STANDINGS_VIEW_IDS).size === 27 && V.STANDINGS_VIEWS.every((v) => V.STANDINGS_GROUPS.some((g) => g.id === v.group)));

// ---------------- Copilot: standings.view
const patches = [];
const hubState = { tv: { message: "", pin: null, off: [], screens: [], presets: null, takeover: null }, show: { standingsView: "table", standingsTeam: null, standingsCycle: { on: true, views: ["table", "grid"], secs: 20 }, teamsView: "h2h", teamsCycle: { on: false, views: ["h2h", "team", "players"], secs: 20 } } };
const hub = { state: hubState, patch: (p) => patches.push(p) };
const act = A.showActions({ hub, series, teams, polls: [] }).find((a) => a.id === "standings.view");
const run = async (args) => { patches.length = 0; try { return { msg: await act.run(args), p: patches[0]?.show }; } catch (e) { return { err: e.message }; } };
const x1 = await run({ view: "race" });
ok("Copilot: choosing a view shows it and stops the rotation", x1.p?.standingsView === "race" && x1.p?.standingsCycle?.on === false, JSON.stringify(x1));
const x2 = await run({ rotate: "on", views: "table, bracket ,today", secs: 30 });
ok("Copilot: rotate on with a list and seconds", x2.p?.standingsCycle?.on === true && x2.p.standingsCycle.views.join() === "table,bracket,today" && x2.p.standingsCycle.secs === 30, JSON.stringify(x2));
const x3 = await run({ rotate: "on", views: "table" });
ok("Copilot: a rotation of one view is refused", !!x3.err, x3.err);
const x4 = await run({ view: "team", team: "multan" });
ok("Copilot: a team profile goes to the Teams scene, by (part of) the team's name", x4.p?.teamsView === "team" && x4.p?.standingsView === undefined && x4.p?.standingsTeam === 2, JSON.stringify(x4));
const x6 = await run({ rotate: "on", views: "h2h,players", secs: 15 });
ok("Copilot: the Teams scene's own rotation", x6.p?.teamsCycle?.on === true && x6.p.teamsCycle.views.join() === "h2h,players" && x6.p.standingsCycle === undefined, JSON.stringify(x6));
const x7 = await run({ rotate: "on", views: "table,h2h" });
ok("Copilot: a rotation mixing the two scenes is refused", !!x7.err && /one scene/.test(x7.err), x7.err);
ok("views: 10 on Standings, 3 on Teams, and Coins, Scouting and Fantasy their own (the coin and crowd views moved there)",
  V.viewsOfScene("standings").length === 10 && V.viewsOfScene("teams").map((v) => v.id).join() === "h2h,team,players"
  && V.viewsOfScene("coins").map((v) => v.id).join() === "coins,co_pot,co_calls,co_how" && V.viewsOfScene("scout").map((v) => v.id).join() === "crowd,expect,sc_teams,sc_skills,sc_how"
  && V.viewsOfScene("fantasy").length === 5, V.VIEW_SCENES.map((sc) => `${sc}: ${V.viewsOfScene(sc).map((v) => v.id).join(",")}`).join(" | "));
const x8 = await run({ rotate: "on", views: "coins,co_pot,co_how", secs: 12 });
ok("Copilot: the Coins scene's own rotation", x8.p?.coinsCycle?.on === true && x8.p.coinsCycle.views.join() === "coins,co_pot,co_how" && x8.p.standingsCycle === undefined, JSON.stringify(x8));
const x9 = await run({ view: "sc_teams" });
ok("Copilot: a Scouting view goes to the Scouting scene", x9.p?.scoutView === "sc_teams" && x9.p?.standingsView === undefined, JSON.stringify(x9));
const x5 = await run({ view: "nope" });
ok("Copilot: an unknown view is refused with the list", !!x5.err && /bracket/.test(x5.err), x5.err);

// ---------------- every view in a browser, real data, no page errors
const PORT = 9347;
const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "los6views-"))}`, "about:blank"], { stdio: "ignore" });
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
  if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") errors.push("console.error " + d.params.args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 200));
};
const send = (method, params = {}) => new Promise((res) => { const my = ++id; pending.set(my, res); ws.send(JSON.stringify({ id: my, method, params })); setTimeout(() => { if (pending.has(my)) { pending.delete(my); res({}); } }, 15000); });
const ev = async (expr) => (await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;
await send("Page.enable"); await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
// the Teams scene: its own page; a view on it, and its default (head to head)
for (const [path, sel] of [["/overlay/teams?view=players&look=v2", ".bd-pl, .bd-empty"], ["/overlay/teams?look=v2", ".bc-h2h, .bc-h2h-empty"]]) {
  errors.length = 0;
  await send("Page.navigate", { url: page(path) });
  await sleep(3500);
  const st = await ev(`({ el: !!document.querySelector(${JSON.stringify(sel)}), still: !!document.querySelector('.bc-still') })`);
  ok(`Teams scene ${path}: renders on the still background, no page errors`, st?.el && st?.still && !errors.length, JSON.stringify({ ...st, errors: errors.slice(0, 2) }));
}
const KEY = { scenarios: ".bd-sc, .bd-empty", changed: ".bd-ch, .bd-empty", race: ".bd-race, .bd-empty", grid: ".bd-grid", team: ".bd-tp, .bd-empty", players: ".bd-pl, .bd-empty", draft: ".bd-dm, .bd-empty", records: ".bd-rec, .bd-empty", today: ".bd-td, .bd-empty", bracket: ".bc-rd", table: ".bc-table" };
for (const [view, sel] of Object.entries(KEY)) {
  errors.length = 0;
  await send("Page.navigate", { url: page(`/overlay/standings?view=${view}&look=v2`) });
  await sleep(3500);
  const st = await ev(`({ el: !!document.querySelector(${JSON.stringify(sel)}), still: !!document.querySelector('.bc-still'), title: document.querySelector('.bc-st-title')?.textContent ?? '', over: [...document.querySelectorAll('.bc-st *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > 1925 || r.bottom > 1085); }).length })`);
  ok(`${view}: renders on the still background, nothing off the 1920×1080 stage, no page errors`, st?.el && st?.still && st.over === 0 && !errors.length, JSON.stringify({ ...st, errors: errors.slice(0, 2) }));
  const s = await send("Page.captureScreenshot", { format: "jpeg", quality: 70 });
  if (s.result) writeFileSync(join(OUT, `views-${view}.jpg`), Buffer.from(s.result.data, "base64"));
}
// the Coins, Scouting and Fantasy scenes: every view on its own overlay page
const KEY2 = { coins: ["coins", ".bc-coins-wrap, .bc-coins-empty"], co_pot: ["coins", ".co-ov, .bd-empty"], co_calls: ["coins", ".co-ov, .bd-empty"], co_how: ["coins", ".co-how"],
  crowd: ["scouting", ".bd-cr, .bd-empty"], expect: ["scouting", ".bd-ex, .bd-empty"], sc_teams: ["scouting", ".sv-teams, .bd-empty"], sc_skills: ["scouting", ".sv-skills, .bd-empty"], sc_how: ["scouting", ".sv-how"],
  fl_board: ["fantasy", ".fl-ov, .bd-empty"], fl_picked: ["fantasy", ".fl-ov, .bd-empty"], fl_scorers: ["fantasy", ".fl-ov, .bd-empty"], fl_prices: ["fantasy", ".fl-ov, .bd-empty"], fl_join: ["fantasy", ".fl-ov-join"] };
for (const [view, [path, sel]] of Object.entries(KEY2)) {
  errors.length = 0;
  await send("Page.navigate", { url: page(`/overlay/${path}?view=${view}&look=v2`) });
  await sleep(3500);
  const st = await ev(`({ el: !!document.querySelector(${JSON.stringify(sel)}), title: document.querySelector('.bc-st-title')?.textContent ?? '', over: [...document.querySelectorAll('.bc-st *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > 1925 || r.bottom > 1085 || r.left < -5); }).length })`);
  ok(`/overlay/${path} ${view}: renders, nothing off the 1920×1080 stage, no page errors`, st?.el && st.over === 0 && !errors.length, JSON.stringify({ ...st, errors: errors.slice(0, 2) }));
}
// the towers keep the moving background
await send("Page.navigate", { url: page(`/overlay/standings?view=towers&look=v2`) }); await sleep(2500);
ok("towers: keeps the moving background (no still)", await ev(`!document.querySelector('.bc-still')`));

chrome.kill();
await vite.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
