// LOS6 test suite "fantasy": the fantasy league "Apni Team" (migration 0079) with throwaway accounts.
// Run with: npm run test:ui -- fantasy   (see tests/README.md). The test accounts (and their entries and coins)
// are removed afterwards, and the league's state (open, prices) is put back as it was. If real people have
// already entered, the league is never reopened or repriced by the test.
// Checks: only the crew opens it (prices freeze from the crowd's ratings, 3 to 15); the rules (3 different
// players, one per team, within the budget, the captain among them); 50 coins once; every team (named) is public; the scoring on made-up results; paying out (and undoing it) is crew only.
import { readFileSync } from "node:fs";
const P = JSON.parse(process.env.PEOPLE);
const env = Object.fromEntries(readFileSync((process.env.LOS6_ROOT + "/.env"), "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")]));
let pass = 0, fail = 0;
const ok = (n, c, note = "") => { c ? pass++ : fail++; console.log(`${c ? "PASS" : "FAIL"}  ${n}${note ? "  — " + String(note).slice(0, 300) : ""}`); };
const tok = {};
for (const k of Object.keys(P)) tok[k] = (await (await fetch(`${env.SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ email: P[k].email, password: P[k].password }) })).json()).access_token;
const call = async (who, path, method = "GET", body) => {
  const key = who === "service" ? env.SUPABASE_SECRET_KEY : env.SUPABASE_PUBLISHABLE_KEY;
  const auth = who === "service" ? env.SUPABASE_SECRET_KEY : who ? tok[who] : null;
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, { method, headers: { apikey: key, ...(auth ? { Authorization: `Bearer ${auth}` } : {}), "Content-Type": "application/json", Prefer: "return=representation" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null; } catch { j = t; }
  return { ok: r.ok, status: r.status, data: j, msg: j?.message ?? (r.ok ? "" : t) };
};
const rpc = (who, fn, args = {}) => call(who, `rpc/${fn}`, "POST", args);
const board = async (who) => (await rpc(who, "fantasy_board")).data;
const coins = async (who, reason) => ((await call(who, `coin_ledger?select=delta&reason=eq.${reason}&user_id=eq.${P[who].id}`)).data ?? []).reduce((a, x) => a + x.delta, 0);

const before = (await call("service", "fantasy_state?id=eq.1")).data[0];
try {
  const b0 = await board(null);
  const real = b0.entries;
  ok("the board is readable signed out", !!b0 && Array.isArray(b0.board) && typeof b0.budget === "number");
  if (real) console.log(`(${real} real entr${real === 1 ? "y" : "ies"}: the league isn't reopened or repriced)`);

  const deny = await rpc("a", "fantasy_open", { p_open: true });
  ok("a spectator can't open it", !deny.ok && /crew/i.test(deny.msg), deny.msg);
  if (!real) {
    const op = await rpc("org", "fantasy_open", { p_open: true });
    ok("the crew opens it: prices freeze from the crowd's ratings", op.ok && op.data.open === true, JSON.stringify(op.data ?? op.msg));
  }
  const b1 = await board("a");
  const prices = b1.prices;
  ok("…prices between 3 and 15, every published player listed", prices.length >= 6 && prices.every((p) => p.price >= 3 && p.price <= 15), `${prices.length} players`);
  const rated = prices.filter((p) => p.rating !== null).sort((x, y) => y.rating - x.rating);
  ok("…the crowd's best costs 15, the lowest 3, unrated 9", rated.length < 2 || (rated[0].price === 15 && rated[rated.length - 1].price === 3 && prices.filter((p) => p.rating === null).every((p) => p.price === 9)),
    rated.length ? `${rated[0].name} ${rated[0].price}, ${rated[rated.length - 1].name} ${rated[rated.length - 1].price}` : "none rated");

  // a legal team: the three cheapest players from three different teams
  const byTeam = new Map();
  for (const p of [...prices].sort((x, y) => x.price - y.price)) if (!byTeam.has(p.team)) byTeam.set(p.team, p);
  const cheap = [...byTeam.values()].slice(0, 3);
  const sameTeam = prices.filter((p) => p.team === cheap[0].team).slice(0, 2);
  const dear = [...prices].sort((x, y) => y.price - x.price).reduce((acc, p) => (acc.length < 3 && !acc.some((q) => q.team === p.team) ? [...acc, p] : acc), []);
  const sub = (who, picks, cap, name = "FN Shaheens") => rpc(who, "fantasy_submit", { p_picks: picks.map((p) => p.id ?? p), p_captain: cap?.id ?? cap, ...(name === undefined || name === null ? {} : { p_name: name }) });

  const two = await sub("a", cheap.slice(0, 2), cheap[0]);
  ok("rules: 2 players isn't a team", !two.ok && /Pick 3/i.test(two.msg), two.msg);
  if (sameTeam.length === 2) {
    const st = await sub("a", [...sameTeam, cheap[1]], sameTeam[0]);
    ok("rules: one player per team", !st.ok && /(one player per team|different)/i.test(st.msg), st.msg);
  }
  const costDear = dear.reduce((a, p) => a + p.price, 0);
  if (costDear > b1.budget) {
    const over = await sub("a", dear, dear[0]);
    ok("rules: over the budget is refused", !over.ok && /budget/i.test(over.msg), over.msg);
  }
  const capOut = await sub("a", cheap, dear.find((p) => !cheap.some((c) => c.id === p.id)));
  ok("rules: the captain must be one of your picks", !capOut.ok && /captain/i.test(capOut.msg), capOut.msg);
  const fake = await sub("a", [cheap[0], cheap[1], "00000000-0000-0000-0000-000000000000"], cheap[0]);
  ok("rules: only players on the list", !fake.ok, fake.msg);

  const noName = await sub("a", cheap, cheap[1], " ");
  ok("rules: the team needs a name", !noName.ok && /name/i.test(noName.msg), noName.msg);
  const longName = await sub("a", cheap, cheap[1], "x".repeat(31));
  ok("…of 30 characters at most", !longName.ok && /30/.test(longName.msg), longName.msg);
  const good = await sub("a", cheap, cheap[1]);
  ok("a legal team is saved, +50 coins", good.ok && good.data.coins === b1.entry_coins && good.data.cost === cheap.reduce((a, p) => a + p.price, 0), JSON.stringify(good.data ?? good.msg));
  const again = await sub("a", cheap, cheap[2], null);
  ok("changing it (new captain) pays nothing more", again.ok && again.data.coins === 0 && (await coins("a", "fantasy")) === b1.entry_coins, JSON.stringify(again.data ?? again.msg));
  const bSub = await sub("b", cheap, cheap[0], "  FN   Falcons ");
  ok("a second person enters", bSub.ok, bSub.msg);

  const asB = await board("b");
  const aRow = asB.board.find((r) => r.user_id === P.a.id), bRow = asB.board.find((r) => r.user_id === P.b.id);
  ok("every team is public, before the lock too", aRow?.picks?.length === 3 && aRow.captain === cheap[2].id && bRow?.picks?.length === 3, JSON.stringify({ a: aRow?.picks, b: bRow?.picks }));
  ok("…with its name (kept when you change only the picks; spaces tidied)", aRow?.team_name === "FN Shaheens" && bRow?.team_name === "FN Falcons", JSON.stringify([aRow?.team_name, bRow?.team_name]));
  const want = bRow.picks.reduce((a, id) => { const p = asB.prices.find((q) => q.id === id); return a + (asB.team_points[String(p.team)]?.points ?? 0) * p.price * (id === bRow.captain ? 2 : 1); }, 0);
  ok("points: each pick scores its team's points × its price (captain ×2)", bRow.points === want, `${bRow.points} vs ${want}`);
  // prices moving: a saved team pushed over the budget is marked and scores nothing (simulated by lowering
  // the budget for a moment; the finally block puts it back)
  ok("prices are live until the price lock", typeof asB.prices_live === "boolean" && "prices_lock_at" in asB, JSON.stringify({ live: asB.prices_live, at: asB.prices_lock_at }));
  ok("…each team shows its cost now", bRow.cost === bRow.picks.reduce((a, id) => a + asB.prices.find((q) => q.id === id).price, 0) && bRow.over === false, JSON.stringify(bRow));
  await call("service", "fantasy_state?id=eq.1", "PATCH", { budget: bRow.cost - 1 });
  const squeezed = (await board("b")).board.find((r) => r.user_id === P.b.id);
  ok("…pushed over the budget: marked, and scores nothing", squeezed?.over === true && squeezed.points === 0, JSON.stringify(squeezed));
  const resave = await sub("b", cheap, cheap[0], null);
  ok("…and saving it as it is is refused until a player is swapped", !resave.ok && /budget/i.test(resave.msg), resave.msg);
  await call("service", "fantasy_state?id=eq.1", "PATCH", { budget: before.budget });
  ok("…ownership counts the picks", asB.prices.find((p) => p.id === cheap[0].id).owned >= 2 && asB.prices.find((p) => p.id === cheap[0].id).captained >= 1);
  const direct = await call("b", `fantasy_entries?user_id=eq.${P.a.id}`);
  ok("…and nobody reads the entries table for other people", direct.ok && (direct.data ?? []).length === 0);
  const write = await call("a", "fantasy_entries", "POST", { user_id: P.a.id, picks: dear.map((p) => p.id), captain: dear[0].id });
  ok("…nor writes it directly (only through the rules)", !write.ok);

  // the scoring, on made-up results
  const tp = (await rpc(null, "fantasy_team_points", {
    p_series: [
      { team_a: 0, team_b: 1, score_a: 2, score_b: 0, status: "done" },   // 0 sweeps 1 (rated higher): 6+2+1+3
      { team_a: 2, team_b: 0, score_a: 1, score_b: 1, status: "live" },   // a map each, still going: 3 each
      { team_a: 3, team_b: 4, score_a: 1, score_b: 2, status: "done" },   // 4 wins 2-1 over a higher-rated 3: 6+2+3; 3 gets 3
      { team_a: 5, team_b: 2, score_a: 2, score_b: 1, status: "done" },   // 5 wins 2-1, rated higher: 6+2; 2 gets 3
    ],
    p_ratings: { 0: 6, 1: 7, 2: 6.5, 3: 7.1, 4: 6.5, 5: 7 },
  })).data;
  ok("scoring: +3 a map, +2 the series, +1 a 2-0, +3 an upset", tp?.["0"]?.points === 15 && tp?.["1"]?.points === 0 && tp?.["4"]?.points === 11 && tp?.["3"]?.points === 3 && tp?.["5"]?.points === 8 && tp?.["2"]?.points === 6, JSON.stringify(tp));

  // paying out: crew only, once, with an undo
  const payDeny = await rpc("a", "fantasy_payout", { p_undo: false });
  ok("a spectator can't pay out", !payDeny.ok && /crew/i.test(payDeny.msg), payDeny.msg);
  if (!before.paid_at && !real) {
    const pay = await rpc("org", "fantasy_payout", { p_undo: false });
    ok("the crew pays out (nobody has points yet: nobody paid)", pay.ok && Array.isArray(pay.data.paid), JSON.stringify(pay.data ?? pay.msg));
    const twice = await rpc("org", "fantasy_payout", { p_undo: false });
    ok("…only once", !twice.ok && /already/i.test(twice.msg), twice.msg);
    const undo = await rpc("org", "fantasy_payout", { p_undo: true });
    ok("…and undo puts it back", undo.ok && (await board(null)).paid_at === null);
  }
  const close = await rpc("org", "fantasy_open", { p_open: false });
  const late = await sub("a", cheap, cheap[0]);
  ok("closed: no changes", close.ok && !late.ok && /isn.t open/i.test(late.msg), late.msg);
} finally {
  // the league as it was (the test accounts and their entries go with the runner's cleanup)
  await call("service", "fantasy_state?id=eq.1", "PATCH", { open: before.open, budget: before.budget, prices: before.prices, team_ratings: before.team_ratings, priced_at: before.priced_at, paid_at: before.paid_at, updated_at: before.updated_at });
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
