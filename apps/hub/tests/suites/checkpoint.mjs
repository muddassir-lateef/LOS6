// LOS6 test suite "checkpoint": save the event under a name and load it back (migration 0066,
// lib/checkpoints.ts). Run with: npm run test:ui -- checkpoint   (see tests/README.md).
// Real database, and it never changes the event: every load is of a checkpoint of the state it's
// loaded into (or happens inside a simulation that is ended afterwards), checked with a fingerprint of
// every table before and after. If someone's simulation is running, it only loads into that simulation
// the very state it already has, and checks that loading for real is refused.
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
const CP = await load("/src/lib/checkpoints.ts");
const { data: sess } = await supabase.auth.signInWithPassword({ email, password: pw });
U.setActivityUser(sess.user.id, "FN Admin");
const svc = createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
let pass = 0, fail = 0;
const ok = (n, c, x = "") => { c ? pass++ : fail++; console.log(`${c ? "PASS" : "FAIL"}  ${n}${x ? "  — " + String(x).slice(0, 300) : ""}`); };

const pages = async (t, order) => { let all = [], from = 0; for (;;) { const { data, error } = await svc.from(t).select("*").order(order).range(from, from + 999); if (error) throw new Error(`${t}: ${error.message}`); all = all.concat(data); if (data.length < 1000) return all; from += 1000; } };
async function fingerprint() {
  const t = {
    series: (await pages("series", "id")).map(({ updated_at, ...r }) => r), series_games: await pages("series_games", "series_id"), series_clock: await pages("series_clock", "series_id"),
    series_drafts: await pages("series_drafts", "id"), polls: await pages("polls", "id"), poll_votes: await pages("poll_votes", "poll_id"),
    coin_ledger: await pages("coin_ledger", "id"), day_awards: await pages("day_awards", "day"), coin_race: await pages("coin_race", "id"),
    schedule: (await pages("schedule_items", "id")).map((i) => [i.id, i.day, i.starts, i.ends, i.done]),
  };
  const sortRows = (l) => l.map((r) => JSON.stringify(r, Object.keys(r).sort())).sort();
  const hub = (await svc.from("hub_state").select("state").eq("id", 1).single()).data.state;
  delete hub.show?.onAir;
  const parts = Object.fromEntries(Object.entries(t).map(([k, v]) => [k, sortRows(v)]));
  parts.hub = JSON.stringify(hub, (k, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v));
  const h = (x) => createHash("sha1").update(JSON.stringify(x)).digest("hex").slice(0, 10);
  return { all: h(parts), each: Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, h(v)])) };
}
const diff = (a, b) => Object.keys(a.each).filter((k) => a.each[k] !== b.each[k]).join(",") || "none";

// ---------------- pure
ok("summary text", CP.summaryText({ sets_done: 6, sets: 16, live: "M7", last_done: "M6", games: 14, polls: 20, votes: 3 }) === "6 of 16 sets played · M7 on air · 14 games · 20 polls");
ok("suggested name", /^After M6 · /.test(CP.suggestName("M6", null)) && /^During M7 · /.test(CP.suggestName("M6", "M7")));

// ---------------- who can
const anon = createClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
const { error: e1 } = await anon.rpc("checkpoint_save", { p_name: "FN anon" });
ok("someone not signed in can't save a checkpoint", !!e1, e1?.message);
const { data: peek } = await anon.from("checkpoints").select("id").limit(1);
ok("…nor read them", !peek?.length);
const { error: e2 } = await supabase.rpc("checkpoint_save", { p_name: "   " });
ok("a checkpoint needs a name", !!e2, e2?.message);

const mine = [];
const running = !!(await svc.from("sim_state").select("started_at").eq("id", 1).single()).data?.started_at;
let startedSim = false;
try {
  const f0 = await fingerprint();
  const c1 = await CP.saveCheckpoint("FN checkpoint one", "test");
  mine.push(c1.id);
  const row = (await svc.from("checkpoints").select("*").eq("id", c1.id).single()).data;
  ok("Save: stored with its summary and the whole copy", row && row.summary.sets > 0 && Array.isArray(row.snapshot.series) && !!row.snapshot.hub_state && row.during_sim === running, JSON.stringify(row?.summary));
  ok("…saving changes nothing", (await fingerprint()).all === f0.all);

  if (running) {
    const { error } = await supabase.rpc("checkpoint_load", { p_id: c1.id, p_mode: "real" });
    ok("a simulation is running: loading for real is refused", !!error && /simulation is running/.test(error.message), error?.message);
    const r = await CP.loadCheckpoint(c1.id, "sim");
    ok("…loading into the running simulation works (and doesn't start another)", r.mode === "sim" && r.started_sim === false, JSON.stringify(r));
    const f1 = await fingerprint();
    ok("…and the same state loaded back is exactly the same", f1.all === f0.all, diff(f0, f1));
    ok("(the rest is skipped: someone's simulation is running)", true);
  } else {
    // for real: loading the state it already is changes nothing, and saves an undo point
    const r = await CP.loadCheckpoint(c1.id, "real");
    if (r.backup) mine.push(r.backup);
    const back = r.backup && (await svc.from("checkpoints").select("name, auto").eq("id", r.backup).single()).data;
    ok("Load for real: an undo point is saved first", back?.auto === true && /^Before loading FN checkpoint one/.test(back.name), JSON.stringify(back));
    const f1 = await fingerprint();
    ok("…and the event is exactly the checkpoint", f1.all === f0.all, diff(f0, f1));

    // as a rehearsal: starts a simulation; a change made in it, saved, loaded back and forth; End puts today back
    const r2 = await CP.loadCheckpoint(c1.id, "sim");
    startedSim = r2.started_sim;
    ok("Rehearse from here: starts a simulation", r2.started_sim === true && !!(await svc.from("sim_state").select("started_at").eq("id", 1).single()).data.started_at);
    const up = (await svc.from("series").select("id, code").eq("status", "upcoming").order("position").limit(1)).data?.[0];
    await supabase.from("series").update({ status: "live" }).eq("id", up.id);
    const c2 = await CP.saveCheckpoint("FN checkpoint two");
    mine.push(c2.id);
    ok("…a checkpoint saved during it is marked simulated", (await svc.from("checkpoints").select("during_sim").eq("id", c2.id).single()).data.during_sim === true);
    await CP.loadCheckpoint(c1.id, "sim");
    ok("…loading the first one into it undoes the change", (await fingerprint()).all === f0.all);
    await CP.loadCheckpoint(c2.id, "sim");
    ok(`…loading the second brings it back (${up.code} on air)`, (await svc.from("series").select("status").eq("id", up.id).single()).data.status === "live");
    await supabase.rpc("sim_end"); startedSim = false;
    const f2 = await fingerprint();
    ok("End simulation: the event is exactly as before", f2.all === f0.all, diff(f0, f2));
  }
} catch (e) {
  ok("no errors", false, e.stack);
} finally {
  if (startedSim) await svc.rpc("sim_end");
  for (const id of mine) await svc.rpc("checkpoint_delete", { p_id: id }).then(() => svc.from("checkpoints").delete().eq("id", id));
  const left = (await svc.from("checkpoints").select("id").like("name", "%FN checkpoint%")).data ?? [];
  ok("cleanup: the test's checkpoints are gone", left.length === 0, left.length);
}

await vite.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
