// LOS6 test suite "community": the Pakistani community list on the aoepak.com front page (migration 0089,
// lib/community.ts, lib/communityAdmin.ts) with throwaway accounts and made-up AoE2 profile IDs (removed after;
// the last-sync line is put back). Run with: npm run test:ui -- community
// Checks: anyone can read the list, nobody but admins can change it; a sync adds and updates rows; linked
// accounts group under one person; hidden ones leave the public list and a later sync doesn't bring them back;
// adding by hand, removing and putting back (undo); LOS6 players are on the list with their flag; and
// aoe2companion answers the browser (CORS, a country filter, games for many accounts in one request).
import { readFileSync } from "node:fs";
const P = JSON.parse(process.env.PEOPLE);
const env = Object.fromEntries(readFileSync((process.env.LOS6_ROOT + "/.env"), "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")]));
let pass = 0, fail = 0;
const ok = (n, c, note = "") => { c ? pass++ : fail++; console.log(`${c ? "PASS" : "FAIL"}  ${n}${note ? "  — " + String(note).slice(0, 300) : ""}`); };
const tok = {};
for (const k of Object.keys(P)) tok[k] = (await (await fetch(`${env.SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ email: P[k].email, password: P[k].password }) })).json()).access_token;
const call = async (who, path, method = "GET", body) => {
  const key = who === "service" ? env.SUPABASE_SECRET_KEY : env.SUPABASE_PUBLISHABLE_KEY;
  const auth = who === "service" ? env.SUPABASE_SECRET_KEY : who ? tok[who] : env.SUPABASE_PUBLISHABLE_KEY;
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, { method, headers: { apikey: key, Authorization: `Bearer ${auth}`, "Content-Type": "application/json", Prefer: "return=representation" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null; } catch { j = t; }
  return { ok: r.ok, status: r.status, data: j, msg: j?.message ?? (r.ok ? "" : t) };
};
const rpc = (who, fn, args = {}) => call(who, `rpc/${fn}`, "POST", args);
const list = async () => (await rpc(null, "community_list")).data ?? [];

const A = 990000000001, B = 990000000002, M = 990000000003;   // made-up profile IDs
const ids = [A, B, M];
const state = (await call("service", "community_state?id=eq.1")).data?.[0];
try {
  const pub = await rpc(null, "community_list");
  ok("anyone (signed out) reads the list", pub.ok && Array.isArray(pub.data), pub.msg);
  const los6 = pub.data.filter((r) => r.los6);
  ok("LOS6 players are on it, marked LOS6", los6.length > 0, `${los6.length} LOS6 accounts`);
  ok("…with nothing else from their registration (no phone, team, notes)", los6.every((r) => !("phone" in r) && !("notes" in r)), Object.keys(los6[0] ?? {}).join(","));

  const rows = [{ profile_id: A, name: "[tst] Test Alpha", country: "pk", ratings: { rm_1v1: { r: 1500, max: 1600, games: 10 } }, games: 10, last_match: "2026-11-30T10:00:00Z" },
                { profile_id: B, name: "Test Beta", country: "pk", ratings: { rm_team: { r: 1300 } }, games: 3 }];
  const deny = await rpc("a", "community_sync", { p_rows: rows });
  ok("a spectator can't sync", !deny.ok && /admin/i.test(deny.msg), deny.msg);
  for (const [fn, args] of [["community_add", { p_row: { profile_id: M, name: "x" } }], ["community_set_hidden", { p_id: A, p_hidden: true }], ["community_remove", { p_id: A }], ["community_link", { p_rows: [] }]]) {
    const d = await rpc("a", fn, args);
    ok(`…or ${fn.replace("community_", "")}`, !d.ok, d.msg);
  }
  const direct = await call("org", "community_players", "POST", { profile_id: M, name: "direct" });
  ok("nobody writes the table directly, not even an admin (only through the functions)", !direct.ok, direct.status);

  const s1 = await rpc("org", "community_sync", { p_rows: rows });
  ok("the admin's sync adds them", s1.ok && s1.data?.new === 2 && s1.data?.found === 2, JSON.stringify(s1.data ?? s1.msg));
  let l = await list();
  ok("…and they're on the public list, with ratings", l.some((r) => r.profile_id === A && r.ratings?.rm_1v1?.r === 1500) && l.some((r) => r.profile_id === B));
  const s2 = await rpc("org", "community_sync", { p_rows: [{ ...rows[0], name: "[tst] Test Alpha2", ratings: { rm_1v1: { r: 1520 } } }] });
  l = await list();
  ok("a later sync updates names and ratings (nothing new)", s2.data?.new === 0 && l.find((r) => r.profile_id === A)?.name === "[tst] Test Alpha2" && l.find((r) => r.profile_id === A)?.ratings?.rm_1v1?.r === 1520, JSON.stringify(s2.data));

  const lk = await rpc("org", "community_link", { p_rows: [{ profile_id: B, person_id: A, avatar: "abc" }, { profile_id: A, person_id: A }] });
  l = await list();
  ok("linked accounts: the alt points to the main account, the main to nobody", lk.data === 2 && l.find((r) => r.profile_id === B)?.person_id === A && l.find((r) => r.profile_id === A)?.person_id === null, JSON.stringify(l.filter((r) => ids.includes(r.profile_id)).map((r) => [r.profile_id, r.person_id])));

  const wkDeny = await rpc("a", "community_week", { p_rows: [{ profile_id: A, week: [[1, 1]] }] });
  ok("games this week: a spectator can't store them", !wkDeny.ok, wkDeny.msg);
  const now = Math.round(Date.now() / 1000);
  const wk = await rpc("org", "community_week", { p_rows: [{ profile_id: A, week: [[11, now - 3600], [12, now - 7200]], last_match: new Date((now - 3600) * 1000).toISOString() }] });
  l = await list();
  const la = l.find((r) => r.profile_id === A);
  ok("…the admin's sync stores them; the list has them and the last game moves on", wk.data === 1 && la?.week?.length === 2 && Date.parse(la.last_match) > Date.parse("2026-11-30T10:00:00Z"), JSON.stringify(la?.week) + " " + la?.last_match);
  ok("…and someone never counted has none (the page shows –)", l.find((r) => r.profile_id === B)?.week == null);

  await rpc("org", "community_set_hidden", { p_id: A, p_hidden: true });
  l = await list();
  ok("hide: gone from the public list", !l.some((r) => r.profile_id === A));
  ok("…and from the table for spectators and signed-out visitors", (await call("a", `community_players?profile_id=eq.${A}`)).data?.length === 0 && (await call(null, `community_players?profile_id=eq.${A}`)).data?.length === 0);
  ok("…but the admin still sees it (to show it again)", (await call("org", `community_players?profile_id=eq.${A}&select=hidden`)).data?.[0]?.hidden === true);
  await rpc("org", "community_sync", { p_rows: rows });
  ok("a sync doesn't bring a hidden one back", !(await list()).some((r) => r.profile_id === A));
  await rpc("org", "community_set_hidden", { p_id: A, p_hidden: false });
  ok("show: back on the list", (await list()).some((r) => r.profile_id === A));

  const add = await rpc("org", "community_add", { p_row: { profile_id: M, name: "Hand Added", country: "gb", ratings: {}, source: "manual" } });
  const mr = (await list()).find((r) => r.profile_id === M);
  ok("add by hand: on the list as added by hand (no flag needed)", add.ok && add.data === null && mr?.source === "manual" && mr?.country === "gb", JSON.stringify(mr ?? add.msg));
  const rm = await rpc("org", "community_remove", { p_id: M });
  ok("remove: gone, and the old row comes back for undo", rm.ok && rm.data?.profile_id === M && !(await list()).some((r) => r.profile_id === M));
  await rpc("org", "community_add", { p_row: rm.data });
  ok("undo (add the old row back): back as it was", (await list()).find((r) => r.profile_id === M)?.source === "manual");
  const rmA = await rpc("org", "community_remove", { p_id: A });
  ok("removing a main account frees its alts", !(await list()).find((r) => r.profile_id === B)?.person_id);
  await rpc("org", "community_add", { p_row: rmA.data });
  ok("…and undo brings back a synced one as synced", (await call("org", `community_players?profile_id=eq.${A}&select=source`)).data?.[0]?.source === "sync");

  // aoe2companion, as a browser asks it
  const H = { Origin: "https://www.aoepak.com" };
  const lb = await fetch("https://data.aoe2companion.com/api/leaderboards/rm_team?country=pk&page=1", { headers: H });
  const lbj = await lb.json().catch(() => ({}));
  if (lb.status === 403 || lb.status === 429) {
    // aoe2companion limits requests per connection; after a full sync this computer can be paused for a while
    console.log("SKIP  aoe2companion checks: it says this computer is making too many requests right now (try again later)");
  } else {
  ok("aoe2companion: lets a browser ask (CORS) and filters a leaderboard by the Pakistani flag", lb.headers.get("access-control-allow-origin") === "*" && lbj.players?.length > 0 && lbj.players.every((p) => p.country === "pk"), `${lbj.players?.length} players`);
  const some = (lbj.players ?? []).slice(0, 40).map((p) => p.profileId);
  const mt = await fetch(`https://data.aoe2companion.com/api/matches?profile_ids=${some.join(",")}&page=1`, { headers: H });
  const mtj = await mt.json().catch(() => ({}));
  ok("…and answers games for 40 accounts in one request (newest first; a game not finished is one in progress)", mt.ok && Array.isArray(mtj.matches) && mtj.matches.length > 0 && "finished" in mtj.matches[0], `${mtj.matches?.length} matches, ${mtj.matches?.filter((m) => !m.finished).length} in progress`);
  }
} finally {
  for (const id of ids) await call("service", `community_players?profile_id=eq.${id}`, "DELETE");
  if (state) await call("service", "community_state?id=eq.1", "PATCH", { synced_at: state.synced_at, synced_by: state.synced_by, found: state.found });
  const left = (await call("service", `community_players?profile_id=in.(${ids.join(",")})`)).data?.length;
  ok("cleanup: the made-up accounts are gone and the last-sync line is as it was", left === 0, `${left} left`);
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
