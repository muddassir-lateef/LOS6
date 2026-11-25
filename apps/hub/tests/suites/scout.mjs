// LOS6 test suite "scout": the Crowd Scouting Report (migrations 0071, 0073) with five spectators.
// Run with: npm run test:ui -- scout   (see tests/README.md). Never touches the real OBS; the test accounts
// (and with them their answers and coins) are removed afterwards, and the form's settings are put back.
// Locked: nobody can send. Open: each places players on the four skill lines through their own account
// (ratings 1-10 with one decimal); coins once, from 3 players; nobody rates themselves; nobody reads anyone
// else's answers; the totals and the crowd's team order (each team's average) add up; the phone form
// (pick who you know, drag faces onto the line) sends and pays. Real answers already in are left alone:
// the exact checks use players nobody had rated. SCOUT_SHOTS=1 (with SCOUT_SHOTS_SCRIPT) also screenshots
// the two stream boards.
import { readFileSync, mkdtempSync, writeFileSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { at as page } from "../lib/site.mjs";
const P = JSON.parse(process.env.PEOPLE);
const env = Object.fromEntries(readFileSync((process.env.LOS6_ROOT + "/.env"), "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")]));
let pass = 0, fail = 0;
const ok = (n, c, note = "") => { c ? pass++ : fail++; console.log(`${c ? "PASS" : "FAIL"}  ${n}${note ? "  — " + String(note).slice(0, 300) : ""}`); };
const tok = {};
for (const k of Object.keys(P)) tok[k] = (await (await fetch(`${env.SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ email: P[k].email, password: P[k].password }) })).json()).access_token;
const call = async (who, path, method = "GET", body) => {
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, { method, headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, ...(who ? { Authorization: `Bearer ${tok[who]}` } : {}), "Content-Type": "application/json", Prefer: "return=representation" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null; } catch { j = t; }
  return { ok: r.ok, status: r.status, data: j, msg: j?.message ?? (r.ok ? "" : t) };
};
const submit = (who, ratings) => call(who, "rpc/scout_submit", "POST", { p_team_order: [], p_tiers: {}, p_ratings: ratings });
const results = async (who = null) => (await call(who, "rpc/scout_results", "POST", {})).data;
const scoutCoins = async (who) => ((await call(who, `coin_ledger?select=delta&reason=eq.scout&user_id=eq.${P[who].id}`)).data ?? []).reduce((a, x) => a + x.delta, 0);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const before = (await call("org", "scout_state?id=eq.1")).data[0];
const setState = (p) => call("org", "scout_state?id=eq.1", "PATCH", { ...p, updated_at: new Date().toISOString() });
try {
  const r0 = await results();
  const all = r0.players;
  const nTeams = new Set(all.map((p) => p.team)).size;
  ok("results readable signed out (overlays): every published player listed", all.length >= 6 && nTeams >= 2, `${all.length} players, ${nTeams} teams`);
  // the exact checks use players nobody had rated yet (real answers may already be in)
  const fresh = all.filter((p) => p.n === 0);
  ok("enough unrated players to test with", fresh.length >= 4, `${fresh.length}`);
  const [p0, p1, p2, p3] = fresh;
  const line = (id, s, m, mi, t) => ({ player: id, strategy: s, macro: m, micro: mi, teamwork: t });

  await setState({ open: false, min_ratings: 2 });
  const locked = await submit("a", [line(p0.id, 7, 7, 7, 7)]);
  ok("locked: nobody can send", !locked.ok && /locked/i.test(locked.msg), locked.msg);
  const r1 = await setState({ open: true });
  ok("the organiser opens it", r1.ok && r1.data?.[0]?.open === true, r1.msg);
  const sp = await call("a", "scout_state?id=eq.1", "PATCH", { open: false });
  ok("a spectator can't flip the switch", !sp.ok || !sp.data?.length || (await call("org", "scout_state?id=eq.1")).data[0].open === true);

  const two = await submit("a", [line(p0.id, 7.4, 6, 8, 7), line(p1.id, 5, 5, 5, 5)]);
  ok("2 players placed: saved, no coins yet, needs players", two.ok && two.data.coins === 0 && two.data.needs === "players" && two.data.rated === 2, JSON.stringify(two.data ?? two.msg));
  const self = await submit("a", [line(p0.id, 7.4, 6, 8, 7), line(p1.id, 5, 5, 5, 5), line(P.a.id, 10, 10, 10, 10)]);
  ok("rating yourself doesn't count (still 2 rated, no coins)", self.ok && self.data.rated === 2 && self.data.coins === 0, JSON.stringify(self.data));

  // five people: p0 around 8, p1 5, p2 split (2 / 9), out-of-range and odd decimals clamped and rounded
  const who = ["a", "b", "c", "d", "e"];
  const spread = [2, 9, 2.5, 9.5, 3];
  for (const [i, w] of who.entries()) {
    const r = await submit(w, [line(p0.id, i === 0 ? 7.4 : 8, 6, 8, 7), line(p1.id, 5, 5, 5, 5), line(p2.id, spread[i], spread[i], spread[i], spread[i])]);
    ok(`${w}: 3 players placed, +100 coins`, r.ok && r.data.coins === 100 && r.data.rated === 3, JSON.stringify(r.data ?? r.msg));
  }
  const again = await submit("a", [line(p0.id, 7.44, 6, 8, 7), line(p1.id, 5, 5, 5, 5), line(p2.id, 2, 2, 2, 2), line(p3.id, 0, 14, 3.33, 9.99)]);
  ok("changing your answers: saved, no second payment", again.ok && again.data.coins === 0 && again.data.paid === true && again.data.rated === 4, JSON.stringify(again.data));
  ok("…100 coins in all for a", (await scoutCoins("a")) === 100);
  const mine = await call("a", `scout_ratings?select=player_id,strategy,macro,micro,teamwork&player_id=eq.${p3.id}`);
  const m3 = mine.data?.[0];
  ok("ratings kept to 1-10, one decimal (0 → 1, 14 → 10, 3.33 → 3.3, 9.99 → 10)", m3 && Number(m3.strategy) === 1 && Number(m3.macro) === 10 && Number(m3.micro) === 3.3 && Number(m3.teamwork) === 10, JSON.stringify(m3));

  const mineAll = await call("b", "scout_ratings?select=user_id");
  ok("you read only your own ratings", mineAll.ok && mineAll.data.length === 3 && mineAll.data.every((x) => x.user_id === P.b.id), `${mineAll.data?.length}`);
  const theirs = await call("b", `scout_responses?user_id=eq.${P.a.id}`);
  ok("…and not someone else's answers", theirs.ok && theirs.data.length === 0);
  const anonRows = await call(null, "scout_ratings?select=user_id");
  ok("signed out: no answers at all", !anonRows.ok || anonRows.data.length === 0);

  const r = await results();
  const g = (p) => r.players.find((x) => x.id === p.id);
  ok("totals: at least 5 answered", r.respondents >= 5, r.respondents);
  ok("player p0: averages from 5 (a's 7.4 → strategy 7.9)", g(p0).n === 5 && Number(g(p0).strategy) === 7.9 && Number(g(p0).macro) === 6, JSON.stringify(g(p0)));
  ok("…overall is the average of the four skills", Math.abs(Number(g(p1).overall) - 5) < 0.01, g(p1).overall);
  ok("the split player has the widest spread", Number(g(p2).split) > Number(g(p0).split) && Number(g(p2).split) > 2, `${g(p2).split} vs ${g(p0).split}`);
  ok("min ratings 2: a player rated once shows no numbers", g(p3).n === 1 && g(p3).overall === null && !g(p3).shown, JSON.stringify(g(p3)));
  await setState({ min_ratings: 1 });
  ok("…min 1: shown from the first rating", (await results()).players.find((x) => x.id === p3.id).shown === true);
  const t = r.teams.find((x) => x.team === p0.team);
  ok("the crowd's team order: each team's average rating, best first", Array.isArray(r.teams) && r.teams.every((x, i, a) => i === 0 || Number(a[i - 1].rating) >= Number(x.rating)) && t && t.n >= 1, JSON.stringify(r.teams.slice(0, 3)));

  if (process.env.SCOUT_SHOTS) {
    const s = spawnSync("node", [process.env.SCOUT_SHOTS_SCRIPT, process.env.LOS6_TEST_OUT, "scout-expect=/overlay/standings?view=expect", "scout-crowd=/overlay/teams?view=crowd"], { stdio: "inherit", env: { ...process.env, MSYS_NO_PATHCONV: "1", WAIT: "5000" } });
    ok("screenshots of the two boards", s.status === 0);
  }

  // ---- the form in a phone browser, as the organiser (nothing sent before): pick, drag onto the line, send
  {
    const OUT = process.env.LOS6_TEST_OUT;
    const KEY = `sb-${new URL(env.SUPABASE_URL).hostname.split(".")[0]}-auth-token`;
    const sess = await (await fetch(`${env.SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ email: P.org.email, password: P.org.password }) })).json();
    const PORT = 9347;
    const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "los6sc-"))}`, "about:blank"], { stdio: "ignore" });
    try {
      for (let i = 0; i < 40; i++) { try { await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); break; } catch { await sleep(250); } }
      const tb = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" })).json();
      const ws = new WebSocket(tb.webSocketDebuggerUrl);
      await new Promise((res) => (ws.onopen = res));
      let id = 0; const pending = new Map(); const errors = [];
      ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } if (d.method === "Runtime.exceptionThrown") errors.push((d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text).split("\n")[0]); };
      const send = (method, params = {}) => new Promise((res) => { const my = ++id; pending.set(my, res); ws.send(JSON.stringify({ id: my, method, params })); setTimeout(() => { if (pending.has(my)) { pending.delete(my); res({}); } }, 20000); });
      const ev = async (expr) => (await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;
      const shot = async (name) => { const m = await send("Page.getLayoutMetrics"); const h = Math.min(Math.ceil(m.result?.cssContentSize?.height ?? 900), 5000); const s = await send("Page.captureScreenshot", { format: "jpeg", quality: 72, captureBeyondViewport: true, clip: { x: 0, y: 0, width: 412, height: h, scale: 1 } }); writeFileSync(join(OUT, name + ".jpg"), Buffer.from(s.result.data, "base64")); };
      const click = (sel, text) => ev(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => !e.disabled && ${text ? `e.textContent.includes(${JSON.stringify(text)})` : "true"}); if (!el) return false; el.click(); return true; })()`);
      const box = (sel, i = 0) => ev(`(() => { const el = document.querySelectorAll(${JSON.stringify(sel)})[${i}]; if (!el) return null; el.scrollIntoView({ block: "center" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, l: r.left, w: r.width, t: r.top, h: r.height }; })()`);
      const mouse = (type, x, y) => send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1, pointerType: "mouse" });
      const dragTo = async (from, x, y) => { await mouse("mousePressed", from.x, from.y); for (let k = 1; k <= 8; k++) { await mouse("mouseMoved", from.x + ((x - from.x) * k) / 8, from.y + ((y - from.y) * k) / 8); await sleep(16); } await mouse("mouseReleased", x, y); await sleep(200); };
      await send("Page.enable"); await send("Runtime.enable");
      await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 900, deviceScaleFactor: 1, mobile: false });
      await send("Page.navigate", { url: page("/guide") });
      await sleep(1500);
      await ev(`localStorage.setItem(${JSON.stringify(KEY)}, ${JSON.stringify(JSON.stringify(sess))}); true`);
      await send("Page.navigate", { url: page("/scout") });
      await sleep(5000);
      ok("phone: the form opens on Who you know, five steps", (await ev(`document.querySelectorAll(".sc-dots button").length`)) === 5 && (await ev(`document.querySelectorAll(".sc-pick").length`)) >= 6);
      for (let i = 0; i < 4; i++) await click(".sc-pick:not(.is-on)");
      await sleep(200);
      ok("tap faces: 4 picked", (await ev(`document.querySelectorAll(".sc-pick.is-on").length`)) === 4);
      await shot("scout-form-1");
      await click(".sc-foot .btn", "Next"); await sleep(500);
      ok("Strategy: the four in the tray, the line empty", (await ev(`document.querySelectorAll(".sc-tok.in-tray").length`)) === 4 && (await ev(`document.querySelectorAll(".sc-lane .sc-tok").length`)) === 0);
      const lane = await box(".sc-lane");
      // drag three faces onto the line: far right, middle, far left
      for (const frac of [0.95, 0.5, 0.05]) { const t0 = await box(".sc-tok.in-tray"); await dragTo(t0, lane.l + lane.w * frac, lane.y); }
      ok("drag: three faces on the line", (await ev(`document.querySelectorAll(".sc-lane .sc-tok").length`)) === 3, await ev(`document.querySelectorAll(".sc-lane .sc-tok").length`));
      // tap a face, then tap the line
      { const t1 = await box(".sc-tok.in-tray"); await mouse("mousePressed", t1.x, t1.y); await mouse("mouseReleased", t1.x, t1.y); await sleep(200); }
      await mouse("mousePressed", lane.l + lane.w * 0.7, lane.t + 10); await mouse("mouseReleased", lane.l + lane.w * 0.7, lane.t + 10); await sleep(300);
      ok("tap a face, then the line: all four placed", (await ev(`document.querySelectorAll(".sc-lane .sc-tok").length`)) === 4 && (await ev(`document.querySelectorAll(".sc-tok.in-tray").length`)) === 0);
      const xs = await ev(`[...document.querySelectorAll(".sc-lane .sc-tok")].map((e) => parseFloat(e.style.left)).sort((a, b) => a - b)`);
      ok("…spread out along the line, left to right", xs?.length === 4 && xs[3] - xs[0] > 200, JSON.stringify(xs));
      await shot("scout-form-2");
      await click(".sc-foot .btn", "Next"); await sleep(500);
      const xs2 = await ev(`[...document.querySelectorAll(".sc-lane .sc-tok")].map((e) => parseFloat(e.style.left)).sort((a, b) => a - b)`);
      ok("Macro starts where Strategy left everyone", JSON.stringify(xs2) === JSON.stringify(xs), JSON.stringify(xs2));
      const right = await box(".sc-lane .sc-tok", 3);
      await dragTo(right, lane.l + 30, right.y);
      await shot("scout-form-3");
      await click(".sc-foot .btn", "Next"); await sleep(300); await click(".sc-foot .btn", "Next"); await sleep(300);
      ok("on to Teamwork", (await ev(`document.querySelector(".sc-skill h2")?.textContent`)) === "Teamwork");
      await click(".sc-foot .btn-primary"); await sleep(2500);
      const foot = await ev(`document.querySelector(".sc-foot").textContent`);
      ok("Send: +100 Indy Coins", /\+100 Indy Coins/.test(foot ?? ""), foot);
      ok("…in the ledger", (await scoutCoins("org")) === 100);
      const orgR = await call("org", "scout_ratings?select=strategy,macro,micro,teamwork");
      ok("…four players, all four skills, Macro different from Strategy for one", orgR.data?.length === 4 && orgR.data.some((x) => Number(x.macro) !== Number(x.strategy)) && orgR.data.every((x) => x.teamwork !== null), JSON.stringify(orgR.data));
      ok("no page errors", !errors.length, errors.join(" | "));
    } finally { chrome.kill(); }
  }

  const frozen = (await results()).players.find((p) => p.id === p0.id).strategy;
  await setState({ open: false });
  const late = await submit("c", [line(p0.id, 1, 1, 1, 1)]);
  ok("locked again: answers frozen", !late.ok && (await results()).players.find((p) => p.id === p0.id).strategy === frozen, `${frozen}`);
} finally {
  await call("org", "scout_state?id=eq.1", "PATCH", { open: before.open, coins: before.coins, min_ratings: before.min_ratings });
  console.log(`(the form's settings put back: ${before.open ? "open" : "locked"}, numbers from ${before.min_ratings} rating${before.min_ratings === 1 ? "" : "s"})`);
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
