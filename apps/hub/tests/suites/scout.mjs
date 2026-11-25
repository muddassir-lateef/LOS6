// LOS6 test suite "scout": the Crowd Scouting Report (migration 0071) with five spectators.
// Run with: npm run test:ui -- scout   (see tests/README.md). Never touches the real OBS; the test accounts
// (and with them their answers and coins) are removed afterwards, and the form's switch is put back.
// Locked: nobody can send. Open: each sends ratings, tiers and a team order through their own account;
// coins once, only for a complete form; nobody rates themselves; a player's numbers only from 5 ratings;
// nobody reads anyone else's answers; the totals add up. Set SCOUT_SHOTS=1 to screenshot the two boards
// while the answers are in.
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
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
const submit = (who, teamOrder, tiers, ratings) => call(who, "rpc/scout_submit", "POST", { p_team_order: teamOrder, p_tiers: tiers, p_ratings: ratings });
const results = async (who = null) => (await call(who, "rpc/scout_results", "POST", {})).data;
const scoutCoins = async (who) => ((await call(who, `coin_ledger?select=delta&reason=eq.scout&user_id=eq.${P[who].id}`)).data ?? []).reduce((a, x) => a + x.delta, 0);

const before = (await call("org", "scout_state?id=eq.1")).data[0];
const setOpen = (open) => call("org", "scout_state?id=eq.1", "PATCH", { open, updated_at: new Date().toISOString() });
try {
  const r0 = await results();
  const players = r0.players;
  const nTeams = new Set(players.map((p) => p.team)).size;
  ok("results readable signed out (overlays): every published player listed", players.length >= 6 && nTeams >= 2, `${players.length} players, ${nTeams} teams`);
  const order = [...Array(nTeams).keys()];
  const rate = (id, v) => ({ player: id, strategy: v, macro: v - 1, micro: v + 1 > 10 ? 10 : v + 1, teamwork: v });

  await setOpen(false);
  const locked = await submit("a", order, {}, [rate(players[0].id, 7)]);
  ok("locked: nobody can send", !locked.ok && /locked/i.test(locked.msg), locked.msg);
  const r1 = await setOpen(true);
  ok("the organiser opens it", r1.ok && r1.data?.[0]?.open === true, r1.msg);
  const sp = await call("a", "scout_state?id=eq.1", "PATCH", { open: false });
  ok("a spectator can't flip the switch", !sp.ok || !sp.data?.length || (await call("org", "scout_state?id=eq.1")).data[0].open === true);

  // an incomplete form: saved, no coins
  const half = await submit("a", [], {}, [rate(players[0].id, 7)]);
  ok("half-done (no team order): saved, no coins, says what's missing", half.ok && half.data.coins === 0 && half.data.needs === "teams", JSON.stringify(half.data));
  ok("…the ledger agrees", (await scoutCoins("a")) === 0);
  const badOrder = await submit("a", [0, 0, 1], {}, []);
  ok("a team order with a team twice is refused", !badOrder.ok, badOrder.msg);

  // five complete forms: the first 3 players rated 8/6/4-ish by everyone (spread on player 2), tiers, orders
  const who = ["a", "b", "c", "d", "e"];
  const spread = [2, 9, 3, 10, 4]; // player 2: the crowd is split
  for (const [i, w] of who.entries()) {
    const ratings = [rate(players[0].id, 8), rate(players[1].id, 6), rate(players[2].id, spread[i]), rate(P[w].id, 10)]; // the last: themselves (dropped)
    const tiers = { [players[0].id]: "S", [players[1].id]: "B", [players[2].id]: i % 2 ? "A" : "D", [players[3].id]: "C" };
    const ord = i < 3 ? order : [...order].reverse();
    const r = await submit(w, ord, tiers, ratings);
    ok(`${w}: complete form sent, +100 coins`, r.ok && r.data.coins === 100 && r.data.rated === 3, JSON.stringify(r.data ?? r.msg));
  }
  const again = await submit("a", order, { [players[0].id]: "A" }, [rate(players[0].id, 9), rate(players[1].id, 6), rate(players[2].id, 2)]);
  ok("changing your answers: saved, no second payment", again.ok && again.data.coins === 0 && again.data.paid === true, JSON.stringify(again.data));
  ok("…100 coins in all for a", (await scoutCoins("a")) === 100);

  const mine = await call("b", "scout_ratings?select=user_id");
  ok("you read only your own ratings", mine.ok && mine.data.length === 3 && mine.data.every((x) => x.user_id === P.b.id), `${mine.data?.length}`);
  const theirs = await call("b", `scout_responses?user_id=eq.${P.a.id}`);
  ok("…and not someone else's answers", theirs.ok && theirs.data.length === 0);
  const anonRows = await call(null, "scout_ratings?select=user_id");
  ok("signed out: no answers at all", !anonRows.ok || anonRows.data.length === 0);

  const r = await results();
  const p0 = r.players.find((p) => p.id === players[0].id), p1 = r.players.find((p) => p.id === players[1].id), p2 = r.players.find((p) => p.id === players[2].id), p3 = r.players.find((p) => p.id === players[3].id);
  ok("totals: 5 answers", r.respondents >= 5, r.respondents);
  ok("player 1: averages from 5 ratings (a changed to 9: strategy 8.2)", p0.shown && p0.n === 5 && Number(p0.strategy) === 8.2 && Number(p0.macro) === 7.2, JSON.stringify(p0));
  ok("…overall is the average of the four skills", Math.abs(Number(p1.overall) - (6 + 5 + 7 + 6) / 4) < 0.01, p1.overall);
  ok("the split player has the widest spread", Number(p2.split) > Number(p0.split) && Number(p2.split) > 2, `${p2.split} vs ${p0.split}`);
  ok("tiers: S/S/S/S/A → 4.8 (shown from 5)", Number(p0.tier) === 4.8 && p0.tier_n === 5, p0.tier);
  ok("fewer than 5 ratings or tiers: no numbers (a took their tier back: 4 left)", p3.n === 0 && p3.overall === null && p3.tier === null && p3.tier_n === 4, JSON.stringify(p3));
  ok("nobody's self-rating counted (FN players aren't in a team, the drop only shows as 3 rated)", r.players.every((p) => p.n <= 5));
  const t0 = r.teams.find((t) => t.team === 0), tl = r.teams.find((t) => t.team === nTeams - 1);
  ok("team order: 3 put team 1 first, 2 put it last: average place", t0 && Number(t0.avg_place) === (3 * 1 + 2 * nTeams) / 5 && t0.firsts === 3 && tl.firsts === 2, JSON.stringify(t0));

  if (process.env.SCOUT_SHOTS) {
    const out = process.env.LOS6_TEST_OUT;
    const shots = process.env.SCOUT_SHOTS_SCRIPT;
    const s = spawnSync("node", [shots, out, "scout-expect=/overlay/standings?view=expect", "scout-crowd=/overlay/teams?view=crowd"], { stdio: "inherit", env: { ...process.env, MSYS_NO_PATHCONV: "1", WAIT: "5000" } });
    ok("screenshots of the two boards", s.status === 0);
  }

  // ---- the form in a phone browser, as the organiser (nothing sent before): rate, tier, rank, send
  {
    const { at: page } = await import("../lib/site.mjs");
    const { spawn } = await import("node:child_process");
    const { mkdtempSync, writeFileSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const OUT = process.env.LOS6_TEST_OUT;
    const KEY = `sb-${new URL(env.SUPABASE_URL).hostname.split(".")[0]}-auth-token`;
    const sess = await (await fetch(`${env.SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ email: P.org.email, password: P.org.password }) })).json();
    const PORT = 9347;
    const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "los6sc-"))}`, "about:blank"], { stdio: "ignore" });
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    try {
      for (let i = 0; i < 40; i++) { try { await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); break; } catch { await sleep(250); } }
      const t = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" })).json();
      const ws = new WebSocket(t.webSocketDebuggerUrl);
      await new Promise((r) => (ws.onopen = r));
      let id = 0; const pending = new Map(); const errors = [];
      ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } if (d.method === "Runtime.exceptionThrown") errors.push((d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text).split("\n")[0]); };
      const send = (method, params = {}) => new Promise((r) => { const my = ++id; pending.set(my, r); ws.send(JSON.stringify({ id: my, method, params })); setTimeout(() => { if (pending.has(my)) { pending.delete(my); r({}); } }, 20000); });
      const ev = async (expr) => (await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;
      const shot = async (name) => { const m = await send("Page.getLayoutMetrics"); const h = Math.min(Math.ceil(m.result?.cssContentSize?.height ?? 900), 5000); const s = await send("Page.captureScreenshot", { format: "jpeg", quality: 72, captureBeyondViewport: true, clip: { x: 0, y: 0, width: 412, height: h, scale: 1 } }); writeFileSync(join(OUT, name + ".jpg"), Buffer.from(s.result.data, "base64")); };
      const click = (sel, text) => ev(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => ${text ? `e.textContent.includes(${JSON.stringify(text)})` : "true"}); if (!el) return false; el.click(); return true; })()`);
      await send("Page.enable"); await send("Runtime.enable");
      await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 900, deviceScaleFactor: 1, mobile: true });
      await send("Page.navigate", { url: page("/guide") });
      await sleep(1500);
      await ev(`localStorage.setItem(${JSON.stringify(KEY)}, ${JSON.stringify(JSON.stringify(sess))}); true`);
      await send("Page.navigate", { url: page("/scout") });
      await sleep(5000);
      ok("phone: the form opens with the three steps", await ev(`!!document.querySelector(".sc-steps") && document.querySelectorAll(".sc-card").length >= 6`));
      ok("…says what the coins need", /100 Indy Coins/.test(await ev(`document.querySelector(".sc-hero").textContent`) ?? ""));
      await click(".sc-card .btn", "I know them"); await sleep(300);
      await click(".sc-card .btn", "I know them"); await sleep(300);
      await click(".sc-card .btn", "I know them"); await sleep(300);
      ok("tap I know them: four sliders appear", (await ev(`document.querySelectorAll(".sc-slider").length`)) === 12);
      await ev(`(() => { const r = document.querySelector(".sc-slider input"); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(r, "9"); r.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`);
      await sleep(200);
      ok("…a slider moves its number", (await ev(`document.querySelector(".sc-slider output").textContent`)) === "9");
      await shot("scout-form-1");
      await click(".sc-steps button", "Tiers"); await sleep(400);
      await click(".sc-pool .sc-chip"); await sleep(150);
      await click(".sc-tier.t-S"); await sleep(300);
      ok("tiers: tap a player, then S: they move into S", (await ev(`document.querySelectorAll(".sc-tier.t-S .sc-chip").length`)) === 1);
      await shot("scout-form-2");
      await click(".sc-steps button", "Teams"); await sleep(400);
      for (let i = 0; i < 8; i++) { if (!(await click(".sc-team-pick"))) break; await sleep(150); }
      ok("teams: tapped in order, all ranked", (await ev(`document.querySelectorAll(".sc-ranked li").length`)) === nTeams);
      await shot("scout-form-3");
      await click(".sc-foot .btn-primary"); await sleep(2500);
      const foot = await ev(`document.querySelector(".sc-foot").textContent`);
      ok("Send: +100 Indy Coins", /\+100 Indy Coins/.test(foot ?? ""), foot);
      ok("…in the ledger", (await scoutCoins("org")) === 100);
      ok("no page errors", !errors.length, errors.join(" | "));
    } finally { chrome.kill(); }
  }

  const frozen = (await results()).players.find((p) => p.id === players[0].id).strategy;
  await setOpen(false);
  const late = await submit("c", order, {}, [rate(players[0].id, 1)]);
  ok("locked again: answers frozen", !late.ok && (await results()).players.find((p) => p.id === players[0].id).strategy === frozen, `${frozen}`);
} finally {
  await call("org", "scout_state?id=eq.1", "PATCH", { open: before.open, coins: before.coins, min_ratings: before.min_ratings });
  console.log(`(the form's switch put back: ${before.open ? "open" : "locked"})`);
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
