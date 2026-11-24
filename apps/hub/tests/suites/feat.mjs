// LOS6 test suite "feat": Copilot and command tools against the live database (tool counts, actions).
// Run with: npm run test:ui -- feat   (see tests/README.md). Never touches the real OBS; test rows are named FN… and removed.
// The new features against the real DB as a temp admin, on throwaway rows (FN…): activity log,
// MVP and clip votes, chapters, game lengths, crowd photos (storage + RLS + rate limit), the new
// automation recipes, and the Copilot tools (count + a real model conversation).
import { readFileSync } from "node:fs";
const { createServer } = await import("file:///" + process.env.LOS6_ROOT + "/node_modules/vite/dist/node/index.js");
const [email, pw] = process.argv.slice(2);
const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "error" });
const load = (p) => vite.ssrLoadModule(p);
const { supabase } = await load("/src/lib/auth.ts");
const U = await load("/src/lib/undo.tsx");
const V = await load("/src/lib/votes.ts");
const { vodChapters } = await load("/src/lib/chapters.ts");
const { lengthStats } = await load("/src/lib/stats.ts");
const P = await load("/src/lib/photos.ts");
const A = await load("/src/lib/actions.ts");
const AU = await load("/src/lib/automations.ts");
const { gameActions } = await load("/src/lib/gameActions.ts");
const { adminActions } = await load("/src/lib/adminActions.ts");
const { toolDefs, actionId, MAX_TOOLS } = await load("/src/lib/assistant.ts");
const { DEFAULT_STATE } = await load("/src/lib/state.ts");
const { handleAssistant } = await load("/server/assistant.ts");
const { createClient } = await import("file:///" + process.env.LOS6_ROOT + "/node_modules/@supabase/supabase-js/dist/index.mjs").catch(() => import("@supabase/supabase-js"));
const env = Object.fromEntries(readFileSync((process.env.LOS6_ROOT + "/.env"), "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")]));
const { data: sess } = await supabase.auth.signInWithPassword({ email, password: pw });
const me = sess.user.id;
let pass = 0, fail = 0;
const ok = (n, c, x = "") => { c ? pass++ : fail++; console.log(`${c ? "PASS" : "FAIL"}  ${n}${x ? "  — " + String(x).slice(0, 260) : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- activity log
U.setActivityUser(me, "FN Admin");
U.offerUndo("FN did a thing", async () => {});
await sleep(1200);
let log = (await supabase.from("activity_log").select("*").eq("text", "FN did a thing")).data;
ok("offerUndo writes the shared activity log (who, text, source=button)", log?.length === 1 && log[0].by === me && log[0].by_name === "FN Admin" && log[0].source === "button", JSON.stringify(log));
await U.undoLatest(); await sleep(1000);
log = (await supabase.from("activity_log").select("*").eq("text", "FN did a thing")).data;
ok("undo marks it undone", !!log[0].undone_at);
await U.asSource("copilot", async () => { U.offerUndo("FN copilot thing", () => {}); });
await sleep(1200);
const lc = (await supabase.from("activity_log").select("source").eq("text", "FN copilot thing")).data;
ok("changes made via Copilot are tagged copilot", lc?.[0]?.source === "copilot");
const forged = await supabase.from("activity_log").insert({ by: "00000000-0000-0000-0000-000000000000", text: "FN forged" });
ok("can't log as someone else (RLS)", !!forged.error);
const ar = await U.undoActions().find((a) => a.id === "activity.read").run({ limit: 5 });
ok("Copilot activity.read lists it", /FN Admin \(copilot\): FN copilot thing/.test(ar), ar);

// ---- MVP vote on a throwaway series with two fake teams
const s = (await supabase.from("series").insert({ code: "FNX", label: "FN test series", stage: "show", best_of: 3, position: 999, team_a: 0, team_b: 1, status: "done" }).select().single()).data;
const teams = [{ name: "FN Lions", color: "#f00", players: ["Ali", "Bilal", "Zain"].map((n) => ({ name: "FN " + n })) }, { name: "FN Falcons", color: "#00f", players: ["Omar", "Hamza", "Saad"].map((n) => ({ name: "FN " + n })) }];
const hub = { state: structuredClone(DEFAULT_STATE), patch: (p) => { for (const [k, v] of Object.entries(p)) hub.state[k] = { ...hub.state[k], ...v }; } };
const r1 = await V.openMvpVote(hub, s, [s], teams);
let mvpPoll = (await supabase.from("polls").select("*").eq("series_id", s.id).eq("purpose", "mvp")).data?.[0];
ok("MVP vote: six players, on stream, undo offered", mvpPoll?.options.length === 6 && hub.state.show.poll === mvpPoll.id && /MVP vote opened/.test(U.undoable()[0]?.text ?? ""), r1);
let dup = ""; try { await V.openMvpVote(hub, s, [s], teams); } catch (e) { dup = e.message; }
ok("one MVP vote per series", /already has an MVP vote/.test(dup), dup);
const t = V.mvpTally([{ ...mvpPoll, counts: { 0: 3, 1: 9, 2: 1 } }], [s]);
ok("tally: series MVP = most votes, tournament ranking", t.perSeries[0]?.player === "FN Bilal" && t.ranking[0].player === "FN Bilal" && t.ranking[0].titles === 1 && t.ranking[0].votes === 9);

// ---- clip of the day
const today = V.pkDay();
const clips = [1, 2, 3].map((i) => ({ id: crypto.randomUUID(), label: i === 3 ? "FN Castle drop" : "FN Big fight", created_at: new Date(Date.now() - i * 60000).toISOString(), starred: true, game: 1, series_id: s.id }));
const opts = V.clipVoteOptions(clips, today);
ok("clip vote options: today's starred, names unique", opts.length === 3 && new Set(opts.map((o) => o.name)).size === 3, JSON.stringify(opts.map((o) => o.name)));
await V.openClipVote(hub, clips, today);
const cp = (await supabase.from("polls").select("*").eq("purpose", "clip").order("created_at", { ascending: false }).limit(1)).data[0];
ok("clip vote poll stores the clip ids in option order", cp && cp.ref.length === 3 && cp.ref[0] === opts[0].clip.id);
const w = V.clipWinner([{ ...cp, counts: { 2: 5, 0: 1 } }]);
ok("clip winner = most votes", w.clipId === cp.ref[2] && w.votes === 5 && w.total === 6);
await supabase.from("polls").delete().eq("id", cp.id);
let few = ""; try { await V.openClipVote(hub, clips.slice(0, 1), today); } catch (e) { few = e.message; }
ok("needs at least 2 starred clips today", /at least 2/.test(few), few);

// ---- chapters and game lengths (synthetic timer rows)
const day = "2026-12-18";
const rows = [
  { series_id: s.id, game: 0, started_at: `${day}T10:00:00Z`, ended_at: null, stream_tc: "00:05:10" },
  { series_id: s.id, game: 1, started_at: `${day}T10:20:00Z`, ended_at: `${day}T10:55:00Z`, stream_tc: "00:25:30" },
  { series_id: s.id, game: 2, started_at: `${day}T11:05:00Z`, ended_at: `${day}T11:47:00Z`, stream_tc: "01:10:02" },
];
const ch = vodChapters(rows, [s], teams);
ok("chapters: 0:00 first, then draft and games in stream order", ch.length === 1 && ch[0].lines[0] === "0:00 Pre-show" && /^5:10 FN test series: FN Lions vs FN Falcons \(draft\)/.test(ch[0].lines[1]) && /^1:10:02 FN test series Game 2/.test(ch[0].lines[3]), ch[0]?.text);
const ls = lengthStats([{ series_id: s.id, game: 1, map: "Arabia", winner: "a", civs: [] }, { series_id: s.id, game: 2, map: "Lombardia", winner: "b", civs: [] }], rows);
ok("game lengths: average 38.5 min, longest 42 min on Lombardia", ls.timed === 2 && ls.avg === 2310 && ls.longest.secs === 2520 && ls.longest.map === "Lombardia" && ls.perMap.length === 2);

// ---- crowd photos: upload into your folder, RLS, rate limit, review + undo, public read
const png = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));
const path = `${me}/FN-${crypto.randomUUID()}.png`;
const up = await supabase.storage.from("crowd").upload(path, new Blob([png], { type: "image/png" }), { contentType: "image/png" });
ok("upload into your own folder", !up.error, up.error?.message);
const bad = await supabase.storage.from("crowd").upload(`someone-else/FN.png`, new Blob([png], { type: "image/png" }), { contentType: "image/png" });
ok("can't upload into someone else's folder", !!bad.error);
const ins = await supabase.from("crowd_photos").insert({ path, caption: "FN crowd" }).select().single();
ok("photo row starts pending", !ins.error && ins.data.status === "pending", ins.error?.message);
const sneaky = await supabase.from("crowd_photos").insert({ path: `${me}/FN-2.png`, caption: "FN fast" });
ok("one photo every 20 s (rate limit)", /20 seconds/.test(sneaky.error?.message ?? ""), sneaky.error?.message);
const anon = createClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
const before = (await anon.from("crowd_photos").select("id").eq("id", ins.data.id)).data;
ok("the public can't see a pending photo", before?.length === 0);
await P.reviewPhoto(ins.data, "approved", me);
const after = (await anon.from("crowd_photos").select("id").eq("id", ins.data.id)).data;
ok("approved → the public (TVs, overlays) can see it", after?.length === 1);
const img = await fetch(P.photoUrl(path));
ok("its file is served by public URL", img.ok && (img.headers.get("content-type") ?? "").startsWith("image/"), img.status);
await U.undoLatest(); await sleep(300);
ok("undo approve → pending again", (await supabase.from("crowd_photos").select("status").eq("id", ins.data.id).single()).data.status === "pending");
const pr = await P.photoActions(me).find((a) => a.id === "photos.read").run();
// (other people's photos may be waiting too: count them all, ours among them)
const { count: waiting } = await supabase.from("crowd_photos").select("id", { count: "exact", head: true }).eq("status", "pending");
ok("Copilot photos.read counts the waiting ones, ours among them", waiting >= 1 && pr.startsWith(`${waiting} waiting`) && /FN crowd/.test(pr), pr);
await supabase.from("crowd_photos").delete().eq("id", ins.data.id);
await supabase.storage.from("crowd").remove([path]);

// ---- automation recipes check out against the real catalog
const replay = { clip: async () => {}, instant: async () => {}, playStarred: async () => {}, stop: () => {}, loop: () => "", playLast: () => "", clipVote: async () => "", playClipWinner: () => "" };
const GA = await load("/src/lib/gameActions.ts");
const catalog = [...A.broadcastActions({ obs: { obs: { call: async () => ({}) }, info: { audio: [], scenes: [] } }, hub, config: { autoAudio: false }, replay }), ...A.showActions({ hub, series: [s], teams, polls: [] }), ...GA.gameActions({ hub, series: [s], teams, games: [], polls: [], clock: [] })];
for (const key of AU.READY.map((r) => r.key)) {
  const tp = AU.TEMPLATES.find((x) => x.key === key);
  let e = ""; try { AU.normalize({ trigger: tp.trigger, steps: tp.steps, cooldown: tp.cooldown }, catalog); } catch (x) { e = x.message; }
  ok(`recipe “${tp?.name}” is valid`, !!tp && !e, e);
}

// ---- the real "game starts → who-wins prediction (60 s)" automation is valid for the engine
{
  const { data: real } = await supabase.from("automations").select("*").eq("name", "Game starts → who-wins prediction (60 s)");
  let e = ""; let n = null; try { n = AU.normalize({ trigger: real?.[0]?.trigger, steps: real?.[0]?.steps, cooldown: real?.[0]?.cooldown_secs }, catalog); } catch (x) { e = x.message; }
  const st = n?.steps?.[0];
  ok("the game-start prediction automation is on and valid: 60 s voting, 60 s on stream, tied to the game", real?.[0]?.enabled && !e && st?.do === "poll.open" && Number(st.args.voteSeconds) === 60 && Number(st.args.showSeconds) === 60 && st.args.game === "{game}", e || JSON.stringify(st));
}

{
  const { data: real } = await supabase.from("automations").select("*").eq("name", "Payout → show the result on stream (30 s)");
  let e = ""; let n = null; try { n = AU.normalize({ trigger: real?.[0]?.trigger, steps: real?.[0]?.steps, cooldown: real?.[0]?.cooldown_secs }, catalog); } catch (x) { e = x.message; }
  const st = n?.steps?.[0];
  ok("the payout automation is on and valid: shows that poll's result for 30 s", real?.[0]?.enabled && !e && n.trigger.on === "poll.settled" && st?.do === "poll.show" && st.args.poll === "{poll}" && Number(st.args.seconds) === 30, e || JSON.stringify(st));
}

// ---- Copilot: tool count + real conversation
const all = [...catalog, ...gameActions({ hub, series: [s], teams, games: [], polls: [], clock: rows }), ...U.undoActions(), ...P.photoActions(me),
  { id: "ready.read", label: "Ready for show?", risk: "safe", description: "The pre-show checklist.", run: async () => "OBS connected: OK. This dashboard controls OBS.\nReplay buffer running: NOT OK (fix this). Live → On air → Highlights → Start." },
  ...adminActions({ id: me })];
ok(`admin Copilot tools stay under MAX_TOOLS (${all.length} of ${MAX_TOOLS})`, all.length <= MAX_TOOLS);
const defs = toolDefs(all);
const senv = { ...process.env, ...env, VITE_SUPABASE_URL: env.VITE_SUPABASE_URL ?? env.SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY: env.VITE_SUPABASE_PUBLISHABLE_KEY ?? env.SUPABASE_PUBLISHABLE_KEY };
async function copilot(prompt) {
  const msgs = [{ role: "user", content: prompt }], calls = [];
  for (let round = 0; round < 6; round++) {
    const res = await handleAssistant(new Request("http://x/api/assistant", { method: "POST", headers: { Authorization: `Bearer ${sess.session.access_token}`, "Content-Type": "application/json" }, body: JSON.stringify({ mode: "admin", messages: msgs, context: { casterCue: "none" }, tools: defs }) }), senv);
    const j = await res.json();
    if (!res.ok) return { error: j.error, calls };
    msgs.push(j.message);
    if (!j.message.tool_calls?.length) return { text: j.message.content, calls };
    for (const c of j.message.tool_calls) {
      const id = actionId(c.function.name), a = all.find((x) => x.id === id);
      let args = {}; try { args = JSON.parse(c.function.arguments || "{}"); } catch {}
      calls.push({ id, args });
      let out; try { out = (await a.run(args)) ?? "Done."; } catch (e) { out = "Failed: " + e.message; }
      msgs.push({ role: "tool", tool_call_id: c.id, content: String(out) });
    }
  }
  return { text: "(too many rounds)", calls };
}
const q = async (prompt, want, test) => { const c = await copilot(prompt); ok(`Copilot: “${prompt}” → ${want}`, c.calls.some((x) => x.id === want && (!test || test(x.args))), `${c.error ?? ""} ${JSON.stringify(c.calls)} → ${c.text?.slice(0, 140)}`); };
await q("are we ready for the show?", "ready.read");
await q("tell the casters 30 seconds to break", "casters.cue", (a) => /30 s/i.test(a.text ?? ""));
await q("who is the tournament MVP so far?", "mvp.read");
await q("give me the YouTube chapters for the stream", "vod.chapters");
await q("any crowd photos waiting?", "photos.read");
await q("what has the crew changed recently?", "activity.read");

console.log(`\n${pass} passed, ${fail} failed`);
await vite.close(); process.exit(fail ? 1 : 0);
