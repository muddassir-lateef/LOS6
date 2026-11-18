// LOS6 test suite "coins": Indy Coin: 84 scenario checks with five spectators.
// Run with: npm run test:ui -- coins   (see tests/README.md). Never touches the real OBS; test rows are named FN… and removed.
// Indy Coin, end to end, as the app does it: five spectators vote and stake through their own
// accounts; the organiser opens, locks, settles, corrects and reopens. After every step each
// balance is checked against a reference model of the rules (start 1,000; +10 per poll voted;
// stakes held; right callers split the pot by stake, plus the house's top-up shared the same way
// but never more than their own stake (migration 0054); changing the answer redoes payouts).
// Key numbers are also checked by hand. The test predictions set the usual house top-up of 100
// (a Grand Final being live would otherwise make it 2,000).
import { readFileSync } from "node:fs";
const P = JSON.parse(process.env.PEOPLE);
const env = Object.fromEntries(readFileSync((process.env.LOS6_ROOT + "/.env"), "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")]));
let pass = 0, fail = 0;
const ok = (n, c, note = "") => { c ? pass++ : fail++; console.log(`${c ? "PASS" : "FAIL"}  ${n}${note ? "  — " + note : ""}`); };
const tok = {};
for (const k of Object.keys(P)) tok[k] = (await (await fetch(`${env.SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ email: P[k].email, password: P[k].password }) })).json()).access_token;
const call = async (who, path, method = "GET", body, prefer = "return=representation") => {
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, { method, headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${tok[who]}`, "Content-Type": "application/json", Prefer: prefer }, body: body && JSON.stringify(body) });
  const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null; } catch { j = t; }
  return { ok: r.ok, status: r.status, data: j, msg: j?.message ?? (r.ok ? "" : t) };
};
const NAMES = { a: "Asad", b: "Bushra", c: "Kamran", d: "Dua", e: "Ehsan" };
const USERS = Object.keys(NAMES);

// ---------- the app's calls
const open = async (kind, question, options, extra = {}) => { const r = await call("org", "polls", "POST", { kind, question: "FN " + question, options, status: "open", ...(kind === "predict" ? { house_bonus: 100 } : {}), ...extra }); if (!r.ok) throw new Error(r.msg); return r.data[0]; };
const setPoll = (id, patch) => call("org", `polls?id=eq.${id}`, "PATCH", { ...patch, updated_at: new Date().toISOString() });
const vote = (who, poll, choice, stake = 0) => call(who, "poll_votes?on_conflict=poll_id,user_id", "POST", { poll_id: poll.id, user_id: P[who].id, choice, stake }, "resolution=merge-duplicates,return=minimal");
const wallet = async (who) => (await call(who, "rpc/my_coins", "POST", {})).data;

// ---------- reference model of the rules
const model = { polls: {}, votes: {} }; // votes[pollId][user] = { choice, stake }
const track = (p) => { model.polls[p.id] = { kind: p.kind, answer: null, house: p.house_bonus ?? 0 }; model.votes[p.id] = {}; };
const expected = (u) => {
  let bal = 1000;
  for (const [pid, vs] of Object.entries(model.votes)) {
    const v = vs[u]; if (!v) continue;
    const pl = model.polls[pid];
    if (pl.kind === "poll") { bal += 10; continue; }
    bal -= v.stake;
    if (pl.answer !== null) {
      const all = Object.values(vs), pot = all.reduce((s, x) => s + x.stake, 0), win = all.filter((x) => x.choice === pl.answer).reduce((s, x) => s + x.stake, 0);
      // the pot by stake, plus a share of the house top-up, at most the stake again
      if (v.choice === pl.answer && win > 0 && v.stake > 0) bal += Math.round(v.stake * pot / win + Math.min(v.stake, v.stake * pl.house / win));
    }
  }
  return bal;
};
const check = async (label) => {
  const got = {}, bad = [];
  for (const u of USERS) { got[u] = (await wallet(u))?.coins; if (got[u] !== expected(u)) bad.push(`${NAMES[u]} ${got[u]} (expected ${expected(u)})`); }
  ok(`balances after: ${label}`, !bad.length, bad.length ? bad.join(", ") : USERS.map((u) => `${NAMES[u]} ${got[u]}`).join(" · "));
  return got;
};
const mustVote = async (who, p, choice, stake, label) => { const r = await vote(who, p, choice, stake); ok(label, r.ok, r.msg); if (r.ok) model.votes[p.id][who] = { choice, stake: p.kind === "poll" ? 0 : stake }; return r; };
const mustFail = async (who, p, choice, stake, label, re) => { const r = await vote(who, p, choice, stake); ok(label, !r.ok && (!re || re.test(r.msg)), r.ok ? "it was accepted" : r.msg); };
const settle = async (p, answer, label) => { const r = await setPoll(p.id, { answer, status: answer === null ? "open" : "closed" }); if (r.ok) model.polls[p.id].answer = answer; ok(label, r.ok, r.msg); };

console.log("— 1. Starting out");
for (const u of USERS) { const w = await wallet(u); ok(`${NAMES[u]} starts with 1,000 coins and nothing staked`, w?.coins === 1000 && w?.staked === 0, JSON.stringify(w)); }

console.log("\n— 2. Polls: +10 for voting, once per poll");
const p1 = await open("poll", "Best moment so far?", ["Castle drop", "Wall break", "Monk convert"]); track(p1);
await mustVote("a", p1, 0, 0, "Asad votes");
await check("Asad voted (+10)");
await mustVote("a", p1, 1, 0, "Asad changes his vote");
await check("changing a vote pays nothing extra");
await mustVote("b", p1, 2, 0, "Bushra votes");
const p1r = (await call("org", `polls?id=eq.${p1.id}&select=counts`)).data[0];
ok("the poll's counts follow the votes (1 for option 2, 1 for option 3)", p1r.counts["1"] === 1 && p1r.counts["2"] === 1 && !p1r.counts["0"], JSON.stringify(p1r.counts));
await mustFail("e", p1, 7, 0, "a choice that doesn't exist is refused");
await setPoll(p1.id, { status: "locked" });
await mustFail("c", p1, 0, 0, "after Lock votes, nobody can vote");
await mustFail("a", p1, 2, 0, "…or change their vote");
// timed polls: the window runs on the server's clock (migration 0050)
const p2 = await open("poll", "Timed poll", ["Yes", "No"], { vote_secs: 1 }); track(p2);
await new Promise((r) => setTimeout(r, 2500));
await mustFail("d", p2, 0, 0, "a 1-second poll refuses votes once its time is up");
const slow = new Date(Date.now() - 10 * 60_000).toISOString(); // a crew PC 10 minutes slow would have sent this
const p2b = await open("poll", "Opened from a slow PC", ["Yes", "No"], { vote_secs: 120, closes_at: slow }); track(p2b);
const win2 = (Date.parse(p2b.closes_at) - Date.now()) / 1000;
ok("a 2-minute poll opened from a PC with a slow clock still gets 2 minutes (server clock)", win2 > 110 && win2 < 125, `${Math.round(win2)} s left`);
await mustVote("d", p2b, 1, 0, "…and people can vote in it");
await setPoll(p2b.id, { status: "locked" });
const re = await setPoll(p2b.id, { status: "open", vote_secs: 60, closes_at: null });
const rw = (Date.parse(re.data?.[0]?.closes_at) - Date.now()) / 1000;
ok("Reopen with a 60 s window starts a fresh 60 s", rw > 50 && rw < 65, `${Math.round(rw)} s`);
await check("refused votes cost and pay nothing");

console.log("\n— 3. Predictions: stakes, limits, settling, fixing a mistake, reopening");
const q1 = await open("predict", "Who wins game 1?", ["Lions", "Falcons"]); track(q1);
await mustFail("e", q1, 0, 5, "a stake under 10 is refused", /at least 10/);
await mustFail("e", q1, 0, 1001, "a stake above your coins is refused", /only have 1000/);
await mustVote("a", q1, 0, 100, "Asad stakes 100 on Lions");
await check("Asad's 100 is held");
await mustVote("a", q1, 0, 300, "Asad raises his stake to 300");
await check("raised to 300");
await mustVote("a", q1, 0, 50, "…and lowers it to 50");
await check("lowered to 50: the difference comes back");
await mustVote("a", q1, 0, 100, "…and settles on 100");
await mustVote("b", q1, 1, 300, "Bushra stakes 300 on Falcons");
await mustVote("c", q1, 1, 100, "Kamran stakes 100 on Falcons");
const aw = await wallet("a");
ok("the wallet shows 100 staked for Asad", aw.staked === 100, JSON.stringify(aw));
const q1r = (await call("org", `polls?id=eq.${q1.id}&select=pots`)).data[0];
ok("the pot: 100 on Lions, 400 on Falcons", q1r.pots["0"] === 100 && q1r.pots["1"] === 400, JSON.stringify(q1r.pots));
await setPoll(q1.id, { status: "locked" });
await mustFail("a", q1, 1, 100, "after the lock, Asad can't switch sides");
await settle(q1, 1, "the crew settles it: Falcons");
let g = await check("Falcons won (pot 500 ÷ 400 = 1.25×, plus the house's 100 shared by stake)");
ok("by hand: Bushra 1,010 − 300 + 375 + 75 = 1,160; Kamran 1,000 − 100 + 125 + 25 = 1,050; Asad 1,010 − 100 = 910", g.b === 1160 && g.c === 1050 && g.a === 910);
const win = (await call("a", "rpc/poll_winners", "POST", { p_poll: q1.id, n: 5 })).data;
ok("the winners list (shown on stream): Bushra +450, Kamran +150", win?.[0]?.payout === 450 && win?.[1]?.payout === 150, JSON.stringify(win?.map((w) => [w.name, w.payout])));
await settle(q1, 0, "oops, it was Lions: the crew corrects the answer");
g = await check("corrected to Lions (Asad alone: the whole pot of 500, and the house's 100)");
ok("by hand: Asad 910 + 500 + 100 = 1,510; Bushra and Kamran back to 710 and 900", g.a === 1510 && g.b === 710 && g.c === 900);
await settle(q1, null, "Reopen: the answer is cleared");
g = await check("reopened: payouts taken back, stakes still held");
ok("…and the stake shows as riding again", (await wallet("a")).staked === 100);
await settle(q1, 1, "settled again: Falcons");
await check("settled again");

console.log("\n— 4. A bigger split");
const q2 = await open("predict", "Game length over 40 min?", ["Over", "Under"]); track(q2);
await mustVote("a", q2, 0, 100, "Asad 100 on Over");
await mustVote("d", q2, 0, 300, "Dua 300 on Over");
await mustVote("e", q2, 1, 600, "Ehsan 600 on Under");
await settle(q2, 0, "Over it is");
g = await check("pot 1,000 ÷ 400 = 2.5×, plus the house's 100 by stake");
ok("by hand: Asad +250 + 25, Dua +750 + 75 (1,010 − 300 + 825 = 1,535, she also voted in a poll), Ehsan 1,000 − 600 = 400", g.d === 1535 && g.e === 400);

console.log("\n— 5. Nobody called it");
const q3 = await open("predict", "First castle by?", ["Lions", "Falcons", "Nobody"]); track(q3);
await mustVote("b", q3, 0, 100, "Bushra 100 on Lions");
await mustVote("c", q3, 1, 100, "Kamran 100 on Falcons");
await settle(q3, 2, "answer: Nobody");
await check("nobody right: the stakes are simply gone");

console.log("\n— 6. Rounding");
const q4 = await open("predict", "Who wins game 2?", ["Lions", "Falcons"]); track(q4);
await mustVote("a", q4, 0, 30, "Asad 30 on Lions");
await mustVote("d", q4, 0, 40, "Dua 40 on Lions");
await mustVote("b", q4, 1, 76, "Bushra 76 on Falcons");
const before4 = { a: (await wallet("a")).coins, d: (await wallet("d")).coins };
await settle(q4, 0, "Lions");
const after4 = { a: (await wallet("a")).coins, d: (await wallet("d")).coins };
ok("pot 146 ÷ 70 = 2.086×, and the house's 100 capped at each stake: Asad 30 → 62.57 + 30 = 93, Dua 40 → 83.43 + 40 = 123 (rounded)", after4.a - before4.a === 93 && after4.d - before4.d === 123, JSON.stringify({ asad: after4.a - before4.a, dua: after4.d - before4.d }));
await check("after rounding");

console.log("\n— 7. All in, never below zero");
const q5 = await open("predict", "MVP of the set from Lions?", ["Yes", "No"]); track(q5);
const eNow = (await wallet("e")).coins;
await mustVote("e", q5, 0, eNow, `Ehsan goes all in (${eNow})`);
ok("Ehsan is at 0", (await wallet("e")).coins === 0);
const q6 = await open("predict", "Wonder this game?", ["Yes", "No"]); track(q6);
await mustFail("e", q6, 0, 10, "with 0 coins a new stake is refused", /only have 0/);
const p3 = await open("poll", "Favourite civ today?", ["Franks", "Huns"]); track(p3);
await mustVote("e", p3, 0, 0, "…but he can still vote in a poll (+10)");
await mustVote("e", q6, 1, 10, "…and then stake those 10");
await check("all-in and back");

console.log("\n— 8. A plain poll with an answer pays nothing");
await setPoll(p3.id, { answer: 0, status: "closed" });
await check("answering a plain poll doesn't move coins");

console.log("\n— 9. A deleted prediction gives the stakes back");
const q7 = await open("predict", "Deleted prediction", ["A", "B"]); track(q7);
await mustVote("c", q7, 0, 50, "Kamran stakes 50");
const cBefore = (await wallet("c")).coins;
const del = await call("org", `polls?id=eq.${q7.id}`, "DELETE");
delete model.votes[q7.id]; delete model.polls[q7.id];
ok("the crew deletes it; Kamran gets his 50 back", del.ok && (await wallet("c")).coins === cBefore + 50, del.msg);

console.log("\n— 10. Leaderboard and ranks");
const lb = (await call("a", "rpc/coin_leaderboard", "POST", { n: 200 })).data ?? [];
const ours = lb.filter((r) => /^FN /.test(r.name));
ok("everyone is on the leaderboard with the right coins", ours.length === 5 && ours.every((r) => USERS.some((u) => r.name === "FN " + { a: "Asad", b: "Bushra", c: "Kamran", d: "Dua", e: "Ehsan" }[u] && r.coins === expected(u))), JSON.stringify(ours.map((r) => [r.name, r.coins, r.rank])));
ok("ordered by coins, highest first, with ties sharing a rank", lb.every((r, i) => i === 0 || (lb[i - 1].coins >= r.coins && (lb[i - 1].coins === r.coins ? lb[i - 1].rank === r.rank : r.rank > lb[i - 1].rank))));
const wa = await wallet("a");
ok("each wallet's rank matches the leaderboard", lb.find((r) => r.name === "FN Asad")?.rank === wa.rank, `leaderboard ${lb.find((r) => r.name === "FN Asad")?.rank}, wallet ${wa.rank}`);
ok("is_me marks only your own row", lb.filter((r) => r.is_me).length === 1 && lb.find((r) => r.is_me)?.name === "FN Asad");

console.log("\n— 11. Predictor of the day");
const today = new Date(Date.now() + 5 * 3600_000 - 4 * 3600_000).toISOString().slice(0, 10);
const dp = (await call("a", "rpc/day_predictors", "POST", { p_day: today, n: 10 })).data ?? [];
const top = dp[0];
ok("today's best predictors are listed (most right calls, then coins won)", top && dp.every((r, i) => i === 0 || dp[i - 1].right_calls > r.right_calls || (dp[i - 1].right_calls === r.right_calls && dp[i - 1].won >= r.won)), JSON.stringify(dp.slice(0, 4).map((r) => [r.name, r.right_calls, r.won])));
const topKey = USERS.find((u) => "FN " + NAMES[u] === top?.name);
if (topKey) {
  const b0 = (await wallet(topKey)).coins;
  const cr = await call("org", "rpc/crown_predictor", "POST", { p_day: today, p_bonus: 250 });
  ok(`crowning pays ${NAMES[topKey]} a 250 bonus`, cr.ok && (await wallet(topKey)).coins === b0 + 250, cr.msg);
  const again = await call("org", "rpc/crown_predictor", "POST", { p_day: today, p_bonus: 250 });
  ok("crowning twice doesn't pay twice", (await wallet(topKey)).coins === b0 + 250, again.msg);
  const un = await call("org", "rpc/uncrown_predictor", "POST", { p_day: today });
  ok("Undo (uncrown) takes the bonus back", un.ok && (await wallet(topKey)).coins === b0, un.msg);
  const sneaky = await call("a", "rpc/crown_predictor", "POST", { p_day: today, p_bonus: 5000 });
  ok("a spectator can't crown anyone (or pay themselves)", !sneaky.ok && (await wallet("a")).coins === expected("a"), sneaky.msg);
} else ok("a test user leads today's predictors", false, JSON.stringify(top));

console.log("\n— 12. Nobody can mint coins");
const mint = await call("a", "coin_ledger", "POST", { user_id: P.a.id, reason: "bonus", delta: 100000 });
ok("writing to the coin ledger directly is refused", !mint.ok, mint.msg);
const steal = await call("a", "poll_votes?on_conflict=poll_id,user_id", "POST", { poll_id: p1.id, user_id: P.b.id, choice: 0, stake: 0 }, "resolution=merge-duplicates,return=minimal");
ok("voting as someone else is refused", !steal.ok, steal.msg);
const peek = (await call("a", `poll_votes?user_id=eq.${P.b.id}&select=choice,stake`)).data;
ok("nobody can see another person's votes or stakes", Array.isArray(peek) && peek.length === 0, JSON.stringify(peek));
const forge = await call("a", `polls?id=eq.${q2.id}`, "PATCH", { answer: 1 });
const q2now = (await call("org", `polls?id=eq.${q2.id}&select=answer`)).data[0];
ok("a spectator can't settle a prediction", q2now.answer === 0, forge.msg || `status ${forge.status}`);
await check("the end");

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
