// LOS6 test suite "sim": the simulator (Live → Simulator, migration 0065, lib/simulator.ts).
// Run with: npm run test:ui -- sim   (see tests/README.md). Real database: starts a simulation, plays a
// whole set (drafts, line-ups, results, End series) with realistic time, jumps time, lines the schedule
// up around now, then ends it and checks every table is back exactly as it was (a fingerprint before
// and after). Never runs if someone else's simulation is already on.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
const { createServer } = await import("file:///" + process.env.LOS6_ROOT + "/node_modules/vite/dist/node/index.js");
const { createClient } = await import("file:///" + process.env.LOS6_ROOT + "/node_modules/@supabase/supabase-js/dist/index.mjs");
const [email, pw] = process.argv.slice(2);
const env = Object.fromEntries(readFileSync(process.env.LOS6_ROOT + "/.env", "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")]));
const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "error" });
const load = (p) => vite.ssrLoadModule(p);
const { supabase } = await load("/src/lib/auth.ts");
const U = await load("/src/lib/undo.tsx");
const SIM = await load("/src/lib/simulator.ts");
const SG = await load("/src/lib/seriesGames.ts");
const R = await load("/src/lib/runOfShow.ts");
const { data: sess } = await supabase.auth.signInWithPassword({ email, password: pw });
const me = sess.user.id;
U.setActivityUser(me, "FN Admin");
const svc = createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
let pass = 0, fail = 0;
const ok = (n, c, x = "") => { c ? pass++ : fail++; console.log(`${c ? "PASS" : "FAIL"}  ${n}${x ? "  — " + String(x).slice(0, 300) : ""}`); };

// ---------------- pure: the plan of winners and a valid line-up
const p1 = SIM.setPlan({ winner: "a", result: "sweep" }, 3), p2 = SIM.setPlan({ winner: "b", result: "close" }, 3), p5 = SIM.setPlan({ winner: "a", result: "close" }, 5);
ok("plan: A sweeps a Bo3 = A A; B goes the distance = 2–1 ending with B; Bo5 close = 3–2 ending with A",
  p1.join() === "a,a" && p2.length === 3 && p2[2] === "b" && p2.filter((x) => x === "b").length === 2 && p5.length === 5 && p5[4] === "a" && p5.filter((x) => x === "a").length === 3, [p1, p2, p5].map((p) => p.join("")).join(" "));
ok("plan: random result = no fixed order", SIM.setPlan({ winner: "random", result: "random" }, 3) === null);
const civs = { a: ["Franks", "Britons", "Mongols", "Aztecs", "Huns", "Goths", "Celts"], b: ["Mayans", "Turks", "Vikings", "Persians", "Chinese", "Japanese", "Slavs"] };
const rosters = { a: ["A1", "A2", "A3"], b: ["B1", "B2", "B3"] };
const g1 = SIM.simLineup({ n: 1, size: 3, maps: ["Arena", "Nomad", "Gold Rush"], game1: "Arabia", civs, rosters, before: [] });
const names = { a: "Team A", b: "Team B" };
ok("line-up: game 1 on the set's game 1 map (the draft's random one)", SIM.simLineup({ n: 1, size: 3, maps: ["Arena", "Nomad"], game1: "Menindee", civs, rosters, before: [] }).map === "Menindee");
ok("…the show match's game 1 is Arabia (its admin map)", SIM.simLineup({ n: 1, size: 4, maps: ["Arena", "Lombardia"], civs: { a: [...civs.a, "Wu"], b: [...civs.b, "Wei"] }, rosters: { a: ["A1", "A2", "A3", "A4"], b: ["B1", "B2", "B3", "B4"] }, before: [] }).map === "Arabia");
// the map draft's order (lib/cmPresets.ts): the tournament's ten maps, equal bans, then the draft's own random pick
const P = await load("/src/lib/cmPresets.ts");
const order = (bo, size) => P.cmPreset("maps", bo, size).turns.map((t) => `${t.player[0]}${t.action[0]}`).join(" ");
ok("map draft Bo3: A ban, B ban, B pick, A pick, bans A B B A, random", order(3, 3) === "HB GB GP HP HB GB GB HB NP", order(3, 3));
ok("map draft Bo5: bans A B, picks B A A B, bans A B, random", order(5, 3) === "HB GB GP HP HP GP HB GB NP", order(5, 3));
ok("…ten maps, Arabia among them; equal bans; two maps left for the random pick", P.DRAFT_MAPS.length === 10 && P.DRAFT_MAPS.includes("Arabia") && [3, 5].every((bo) => { const t = P.cmPreset("maps", bo, 3).turns; const n = (p, a) => t.filter((x) => x.player === p && x.action === a).length; return n("HOST", "BAN") === n("GUEST", "BAN") && n("HOST", "PICK") === n("GUEST", "PICK") && 10 - t.filter((x) => x.player !== "NONE").length === 2; }));
ok("show match map draft unchanged: A ban, B ban, B pick, A pick (Arabia admin, its own eight)", order(3, 4) === "HB GB GP HP" && order(5, 4) === "HB GB GP HP HP GP" && P.adminMap(4) === "Arabia" && P.adminMap(3) === null && P.draftMaps(4).length === 8 && !P.draftMaps(4).includes("Arabia"));
const RD = await load("/src/lib/seriesDrafts.ts");
const rd = RD.randomDraft("maps", "A", "B", "T", 3, 3);
ok("random test draft: 6 bans, 2 picks, game 1 from the two left, done", rd.done && rd.entries.filter((e) => e.action === "ban").length === 6 && rd.entries.filter((e) => e.action === "pick").length === 2 && !!rd.game1 && !rd.entries.some((e) => e.name === rd.game1.name), JSON.stringify(rd.game1));
const LD = await load("/src/lib/draft.ts");
const parsed = LD.parse({ preset: P.cmPreset("maps", 3, 3), nameHost: "A", nameGuest: "B", events: [...P.cmPreset("maps", 3, 3).turns.slice(0, 8).map((t, i) => ({ player: t.player, actionType: t.action.toLowerCase(), chosenOptionId: P.mapId(P.DRAFT_MAPS[i]) }))] });
ok("aoe2cm draft read: not done until the random pick lands", !parsed.done && !parsed.game1);
const parsed2 = LD.parse({ preset: P.cmPreset("maps", 3, 3), nameHost: "A", nameGuest: "B", events: [...P.cmPreset("maps", 3, 3).turns.map((t, i) => ({ player: t.player, actionType: t.action.toLowerCase(), chosenOptionId: P.mapId(P.DRAFT_MAPS[i]) }))] });
ok("…then done, with game 1 (the random map) apart from the teams' picks", parsed2.done && parsed2.game1?.name === P.DRAFT_MAPS[8] && parsed2.entries.length === 8, JSON.stringify(parsed2.game1));
ok("line-up: game 1 on Arabia, valid (one pocket each, drafted civs, every player)", g1.map === "Arabia" && SG.gameProblems({ map: g1.map, winner: "a", civs: g1.civs }, names, 3).length === 0 && g1.civs.filter((c) => c.position === "pocket").length === 2 && g1.civs.every((c) => civs[c.side].includes(c.civ)), JSON.stringify(SG.gameProblems({ map: g1.map, winner: "a", civs: g1.civs }, names, 3)));
const g2 = SIM.simLineup({ n: 2, size: 3, maps: ["Arena", "Nomad"], civs, rosters, before: [{ series_id: "x", game: 1, map: "Arabia", winner: "a", civs: g1.civs, updated_at: "" }] });
const same = (side) => g2.civs.filter((c) => c.side === side).map((c) => `${c.player}:${c.position}`).join() === g1.civs.filter((c) => c.side === side).map((c) => `${c.player}:${c.position}`).join();
ok("line-up: game 2 on a drafted map, new civs, same players and positions as game 1", ["Arena", "Nomad"].includes(g2.map) && same("a") && same("b") && g2.civs.every((c) => !g1.civs.some((x) => x.side === c.side && x.civ === c.civ)));
ok("line-up: never the same civ on both sides", (() => { for (let k = 0; k < 50; k++) { const g = SIM.simLineup({ n: 1, size: 3, maps: [], civs: { a: ["Franks", "Huns", "Goths", "Celts"], b: ["Franks", "Huns", "Goths", "Celts"] }, rosters, before: [] }); const a = g.civs.filter((c) => c.side === "a").map((c) => c.civ); if (g.civs.some((c) => c.side === "b" && a.includes(c.civ))) return false; } return true; })());

// ---------------- the round trip on the real database
const pages = async (t, order) => { let all = [], from = 0; for (;;) { const { data, error } = await svc.from(t).select("*").order(order).range(from, from + 999); if (error) throw new Error(`${t}: ${error.message}`); all = all.concat(data); if (data.length < 1000) return all; from += 1000; } };
/** Which keys of the broadcast state differ (two levels deep), to say what changed. */
function hubDiff(a, b, at = "") {
  const out = [];
  for (const k of new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])) {
    const x = a?.[k], y = b?.[k];
    if (JSON.stringify(x) === JSON.stringify(y)) continue;
    if (x && y && typeof x === "object" && typeof y === "object" && !Array.isArray(x) && !at) out.push(...hubDiff(x, y, k + "."));
    else out.push(`${at}${k}: ${JSON.stringify(x)?.slice(0, 60)} → ${JSON.stringify(y)?.slice(0, 60)}`);
  }
  return out;
}

async function fingerprint() {
  const t = {
    series: await pages("series", "id"), series_games: await pages("series_games", "series_id"), series_clock: await pages("series_clock", "series_id"),
    series_drafts: await pages("series_drafts", "id"), polls: await pages("polls", "id"), poll_votes: await pages("poll_votes", "poll_id"),
    coin_ledger: await pages("coin_ledger", "id"), day_awards: await pages("day_awards", "day"), coin_race: await pages("coin_race", "id"),
    schedule: (await pages("schedule_items", "id")).map((i) => [i.id, i.day, i.starts, i.ends, i.done]),
  };
  const sortRows = (l) => l.map((r) => JSON.stringify(r, Object.keys(r).sort())).sort();
  const hub = (await svc.from("hub_state").select("state").eq("id", 1).single()).data.state;
  delete hub.show?.onAir; // kept by any dashboard running OBS, any time
  const parts = Object.fromEntries(Object.entries(t).map(([k, v]) => [k, sortRows(v)]));
  parts.hub = JSON.stringify(hub, (k, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v));
  const h = (x) => createHash("sha1").update(JSON.stringify(x)).digest("hex").slice(0, 10);
  return { all: h(parts), each: Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, h(v)])), counts: Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v.length])), hub };
}

const anon = createClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
const { error: anonErr } = await anon.rpc("sim_start");
ok("someone not signed in can't start a simulation", !!anonErr, anonErr?.message);

const running = (await svc.from("sim_state").select("started_at").eq("id", 1).single()).data?.started_at;
if (running) {
  ok("a simulation is already running (someone is using it): the round trip is skipped", true);
} else {
  const before = await fingerprint();
  const teams = ((await svc.from("published_teams").select("data").eq("id", 1).maybeSingle()).data?.data?.teams) ?? [];
  let hubState = (await svc.from("hub_state").select("state").eq("id", 1).single()).data.state;
  const hub = { get state() { return hubState; }, patch: async (p) => { const { data } = await supabase.rpc("hub_patch", { patch: p }); if (data) hubState = data; } };
  const world = { hub, teams, by: me };
  let started = false;
  try {
    await SIM.startSim(); started = true;
    ok("Start: the simulation is on", !!(await svc.from("sim_state").select("started_at").eq("id", 1).single()).data.started_at);
    const { error: twice } = await supabase.rpc("sim_start");
    ok("…a second Start is refused", !!twice, twice?.message);

    // a whole set, A wins after going the distance, 40-minute games, 10-minute changeovers, 15-minute drafts
    const steps = [];
    const o = { winner: "a", result: "close", game: 40, gap: 10, draft: 15, realistic: true };
    const r = await SIM.simPlay(world, o, 1, (t) => steps.push(t));
    console.log("   " + steps.join("\n   "));
    const doneSet = (await svc.from("series").select("*").eq("status", "done").order("updated_at", { ascending: false }).limit(1)).data?.[0];
    ok("Play out this set: put on air, drafts, three games, End series", /1 set played/.test(r) && steps.some((t) => /on air/.test(t)) && steps.some((t) => /Drafts done/.test(t)) && steps.filter((t) => /Game \d started/.test(t)).length === 3, r);
    ok("…A won it 2–1 (goes the distance), and it's finished", doneSet && doneSet.score_a === 2 && doneSet.score_b === 1, doneSet && `${doneSet.code} ${doneSet.score_a}-${doneSet.score_b}`);
    const clk = (await svc.from("series_clock").select("*").eq("series_id", doneSet.id).order("game")).data;
    const mins = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 60_000);
    const g = (n) => clk.find((x) => x.game === n);
    ok("…realistic time: drafts 15 min, games 40 min, changeovers 10 min", mins(g(0).started_at, g(1).started_at) === 15 && [1, 2, 3].every((n) => mins(g(n).started_at, g(n).ended_at) === 40) && mins(g(1).ended_at, g(2).started_at) === 10,
      `drafts ${mins(g(0).started_at, g(1).started_at)}, games ${[1, 2, 3].map((n) => mins(g(n).started_at, g(n).ended_at)).join("/")}, gap ${mins(g(1).ended_at, g(2).started_at)}`);
    const logged = (await svc.from("series_games").select("*").eq("series_id", doneSet.id)).data;
    ok("…every game in the game log is complete (map, civs, players, positions)", logged.length === 3 && logged.every((x) => SG.gameProblems(x, { a: "A", b: "B" }, doneSet.stage === "show" ? 4 : 3).length === 0));
    const shifted = (await svc.from("sim_state").select("shifted_min").eq("id", 1).single()).data.shifted_min;
    ok("…and the simulated time adds up (15 + 3×40 + 2×10 = 155 min)", shifted === 155, String(shifted));

    // time passes by hand
    const c0 = g(1).started_at;
    await SIM.simJump(30);
    const c1 = (await svc.from("series_clock").select("started_at").eq("series_id", doneSet.id).eq("game", 1).single()).data.started_at;
    ok("+30 min: every timer moved 30 minutes into the past", mins(c1, c0) === 30, `${c0} → ${c1}`);

    // the schedule around now
    const items = (await svc.from("schedule_items").select("id, day, starts, ends, title, kind, done")).data;
    const all = (await svc.from("series").select("*").order("position")).data;
    const next = all.find((s) => s.status === "upcoming" && s.stage === "group");
    const slot = items.find((i) => R.seriesOf(i, all)?.id === next?.id);
    if (slot) {
      const msg = await SIM.lineUpSchedule(items, all, next, -15);
      const moved = (await svc.from("schedule_items").select("day, starts").eq("id", slot.id).single()).data;
      const late = Math.round((Date.now() - R.planAt(moved.day, moved.starts)) / 60_000);
      ok(`Schedule: ${next.code}'s slot was due 15 min ago (its whole day moved)`, late >= 14 && late <= 16, `${msg} · ${moved.day} ${moved.starts} (${late} min ago)`);
    } else ok("Schedule: (no slot for the next set on the schedule; skipped)", true);

    await SIM.endSim(); started = false;
    ok("End: the simulation is off", !(await svc.from("sim_state").select("started_at").eq("id", 1).single()).data.started_at);
  } finally {
    if (started) {
      try { await SIM.endSim(); } catch (e) {
        console.log("could not end as the admin:", e.message);
        const { error } = await svc.rpc("sim_end"); // the server's own key: never leave a simulation on
        if (error) console.log("could not end at all:", error.message);
      }
    }
  }
  const after = await fingerprint();
  const diff = Object.keys(before.each).filter((k) => before.each[k] !== after.each[k]);
  ok("…every table is back exactly as it was (series, game log, drafts, timers, polls, votes, coins, schedule, broadcast state)", before.all === after.all,
    diff.length ? `changed: ${diff.join(", ")}${diff.includes("hub") ? ` (hub: ${hubDiff(before.hub, after.hub).join(", ")})` : ""} · before ${JSON.stringify(before.counts)} after ${JSON.stringify(after.counts)}` : JSON.stringify(before.counts));
}

console.log(`\n${pass} passed, ${fail} failed`);
await vite.close();
process.exit(fail ? 1 : 0);
