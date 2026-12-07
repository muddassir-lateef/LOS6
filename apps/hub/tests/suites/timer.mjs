// LOS6 test suite "timer": The series timer: start/end/record order, clock clamp, End series.
// Run with: npm run test:ui -- timer   (see tests/README.md). Never touches the real OBS; test rows are named FN… and removed.
// Timer ↔ game log: game N+1 only starts once game N is recorded; End series (decided / not), with undo.
const { createServer } = await import("file:///" + process.env.LOS6_ROOT + "/node_modules/vite/dist/node/index.js");
const [email, pw] = process.argv.slice(2);
const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "error" });
const load = (p) => vite.ssrLoadModule(p);
const { supabase } = await load("/src/lib/auth.ts");
const U = await load("/src/lib/undo.tsx");
const C = await load("/src/lib/seriesClock.ts");
const { gameActions } = await load("/src/lib/gameActions.ts");
const { DEFAULT_STATE } = await load("/src/lib/state.ts");
await supabase.auth.signInWithPassword({ email, password: pw });
let pass = 0, fail = 0;
const ok = (n, c, x = "") => { c ? pass++ : fail++; console.log(`${c ? "PASS" : "FAIL"}  ${n}${x ? "  — " + String(x).slice(0, 260) : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const err = async (fn) => { try { await fn(); return null; } catch (e) { return e.message; } };

const pub = (await supabase.from("published_teams").select("data").eq("id", 1).single()).data?.data?.teams ?? [];
const ra = (pub[0]?.players ?? []).map((p) => p.name), rb = (pub[1]?.players ?? []).map((p) => p.name);
const civ = (side, civs, r) => civs.map((c, i) => ({ side, civ: c, player: r[i] ?? `P${i}`, position: i === 1 ? "pocket" : "flank" }));
const { data: s0, error: e0 } = await supabase.from("series").insert({ code: "FNT", label: "FN timer series", stage: "show", best_of: 3, position: 998, team_a: 0, team_b: 1 }).select().single();
if (e0) throw e0;
const S = async () => (await supabase.from("series").select("*").eq("id", s0.id).single()).data;
const clock = async () => (await supabase.from("series_clock").select("*").eq("series_id", s0.id)).data;
const games = async () => (await supabase.from("series_games").select("*").eq("series_id", s0.id)).data;
const record = (n, w) => supabase.from("series_games").upsert({ series_id: s0.id, game: n, map: "Arabia", winner: w, civs: [...civ("a", ["Franks", "Britons", "Mongols"], ra), ...civ("b", ["Huns", "Aztecs", "Mayans"], rb)] });
const acts = async () => Object.fromEntries(gameActions({ hub: { state: DEFAULT_STATE, patch: () => {} }, series: [await S()], teams: pub, games: await games(), polls: [], clock: await clock() }).map((a) => [a.id, a]));

let s = await S();
ok("fresh Bo3: Start game 1 allowed", C.clockState([], s, []).canStart && C.clockState([], s, []).next === 1);

// ---------- game 1 waits for both drafts (map and civ)
const D = await load("/src/lib/seriesDrafts.ts");
let m0 = await err(() => C.startGame(s, 1));
ok("no drafts yet: startGame(1) refused, says to start them at /draft", /map and civ drafts are done/.test(m0 ?? "") && /hasn't been started/.test(m0 ?? "") && /\/draft/.test(m0 ?? ""), m0);
let a0 = await acts();
m0 = await err(() => a0["game.record"].run({ series: "FNT", game: 1, map: "Arabia", civsA: `Franks (${ra[0]}, flank), Britons (${ra[1]}, pocket), Mongols (${ra[2]}, flank)`, civsB: `Huns (${rb[0]}, flank), Aztecs (${rb[1]}, pocket), Mayans (${rb[2]}, flank)` }));
ok("Copilot: saving game 1's line-up doesn't start it without the drafts (says start=false)", /drafts are done/.test(m0 ?? "") && /start=false/.test(m0 ?? ""), m0);
ok("…and nothing was started", !(await clock()).some((r) => r.game === 1));
const tag = Math.random().toString(36).slice(2, 8);
const done = (isMaps) => ({ title: "FN", host: "A", guest: "B", entries: [], turns: [{ side: "host", action: "ban", hidden: false }], next: 1, done: true, isMaps });
// a map draft that's finished, a civ draft still running (an id aoe2cm doesn't know: its REST API says 404, like a running draft)
await supabase.from("series_drafts").insert([{ series_id: s0.id, kind: "maps", draft_id: "FNm" + tag, host: "A", guest: "B", result: done(true) }, { series_id: s0.id, kind: "civs", draft_id: "FNc" + tag, host: "A", guest: "B" }]);
m0 = await err(() => C.startGame(s, 1));
ok("map draft done, civ draft running: still refused, names the civ draft", /civ draft is still running/.test(m0 ?? "") && !/map draft/.test(m0 ?? ""), m0);
ok("pure check: draftsBlock reads the live pair the same way", D.draftsBlock(D.draftSteps({ maps: done(true), civs: { ...done(false), done: false, next: 5, turns: Array(22).fill({}) }, rows: { maps: {}, civs: {} } }))?.includes("5 of 22 turns"));
ok("pure check: both done → no block", D.draftsBlock(D.draftSteps({ maps: done(true), civs: done(false), rows: { maps: {}, civs: {} } })) === null);
await supabase.from("series_drafts").update({ result: done(false) }).eq("draft_id", "FNc" + tag);
await C.startGame(s, 1);
ok("both drafts done: game 1 starts", (await clock()).some((r) => r.game === 1 && !r.ended_at));

// ---------- the line-up: only drafted civs (Copilot), one pocket a team
const pk = (side, name) => ({ side: side === "a" ? "host" : "guest", action: "pick", name });
await supabase.from("series_drafts").update({ result: { ...done(false), entries: [...["Franks", "Britons", "Mongols", "Celts"].map((c) => pk("a", c)), ...["Huns", "Aztecs", "Mayans", "Goths"].map((c) => pk("b", c))] } }).eq("draft_id", "FNc" + tag);
ok("draftedCivs reads each team's picks", JSON.stringify(await D.draftedCivs(s0.id)) === JSON.stringify({ a: ["Franks", "Britons", "Mongols", "Celts"], b: ["Huns", "Aztecs", "Mayans", "Goths"] }));
let a1 = await acts();
m0 = await err(() => a1["game.record"].run({ series: "FNT", game: 2, start: false, civsA: `Franks (${ra[0]}, flank), Britons (${ra[1]}, pocket), Teutons (${ra[2]}, flank)`, civsB: `Huns (${rb[0]}, flank), Aztecs (${rb[1]}, pocket), Mayans (${rb[2]}, flank)` }));
ok("Copilot: a civ the team didn't draft is refused, names their picks", /Teutons wasn't drafted by/.test(m0 ?? "") && /Celts/.test(m0 ?? ""), m0);
const G = await load("/src/lib/seriesGames.ts");
const two = G.gameProblems({ map: null, winner: null, civs: [{ side: "a", civ: "Franks", player: null, position: "pocket" }, { side: "a", civ: "Celts", player: null, position: "pocket" }] }, { a: "A", b: "B" }, 3);
ok("a line-up with two pockets is refused (even before a winner)", two.some((x) => /only one pocket/.test(x)), two.join(" | "));
ok("4v4: two pockets are fine, a third isn't", !G.gameProblems({ map: null, winner: null, civs: ["Franks", "Celts"].map((c) => ({ side: "a", civ: c, player: null, position: "pocket" })) }, { a: "A", b: "B" }, 4).length
  && G.gameProblems({ map: null, winner: null, civs: ["Franks", "Celts", "Goths"].map((c) => ({ side: "a", civ: c, player: null, position: "pocket" })) }, { a: "A", b: "B" }, 4).some((x) => /only 2 pockets/.test(x)));
await C.endGame(s, 1);
let st = C.clockState(await clock(), s, C.recordedGames(await games(), s.id));
ok("game 1 ended, not recorded → no Start game 2, needsRecord = 1", !st.canStart && st.needsRecord === 1 && st.next === 2, JSON.stringify({ canStart: st.canStart, needsRecord: st.needsRecord, next: st.next }));
const m = await err(() => C.startGame(s, 2));
ok("startGame(2) refused in the library (Copilot / Ctrl+K can't skip it)", /Record game 1 first/.test(m ?? ""), m);
let a = await acts();
ok("Copilot game.timer start says record game 1 first", /Record game 1 first/.test(a["game.timer"].preview({ do: "start", series: "FNT" })), a["game.timer"].preview({ do: "start", series: "FNT" }));
ok("…even naming game 2 directly", /Record game 1 first/.test(a["game.timer"].preview({ do: "start", game: 2, series: "FNT" })), a["game.timer"].preview({ do: "start", game: 2, series: "FNT" }));
ok("restarting game 1 is still fine", !/can’t|can't/.test(a["game.timer"].preview({ do: "start", game: 1, series: "FNT" })), a["game.timer"].preview({ do: "start", game: 1, series: "FNT" }));

await record(1, "a"); await sleep(800);
s = await S();
st = C.clockState(await clock(), s, C.recordedGames(await games(), s.id));
ok("game 1 recorded → Start game 2 appears", st.canStart && st.next === 2 && st.needsRecord === null, `score ${s.score_a}-${s.score_b}`);
ok("…and startGame(2) works", (await err(() => C.startGame(s, 2))) === null);

// recording without the timer at all also counts (crew forgot Start game)
const r2 = await record(2, "a"); if (r2.error) console.log("record 2 error:", r2.error.message); await sleep(1500);
s = await S();
st = C.clockState(await clock(), s, C.recordedGames(await games(), s.id));
ok("2-0 in a Bo3: decided, no Start game 3, End series is the next step", st.decided && !st.canStart && !st.running && !st.over, `score ${s.score_a}-${s.score_b}; running ${!!st.running}`);
a = await acts();
ok("Copilot game.timer finish preview says it finishes the series", /end FNT and finish it 2-0/.test(a["game.timer"].preview({ do: "finish", series: "FNT" })), a["game.timer"].preview({ do: "finish", series: "FNT" }));
const before = (await S()).status;
await C.endSeries(s); await sleep(600);
s = await S();
st = C.clockState(await clock(), s, C.recordedGames(await games(), s.id));
ok("End series (decided): timer ended and the series finished", st.over && s.status === "done", `status ${s.status}`);
await U.undoLatest(); await sleep(1200);
s = await S();
st = C.clockState(await clock(), s, C.recordedGames(await games(), s.id));
ok("undo: series back to its status, timer running again", s.status === before && st.series && !st.series.ended_at, `status ${s.status}, ended ${st.series?.ended_at}`);

// undecided: only the timer ends
await supabase.from("series_games").delete().eq("series_id", s0.id).eq("game", 2); await sleep(800);
s = await S();
await C.startGame(s, 2);
await C.endSeries(s); await sleep(600);
s = await S();
const cl = await clock();
ok("End series at 1-0 (a forfeit): running game 2 ended, timer ended, series finished at 1-0", cl.every((r) => r.ended_at) && s.status === "done" && s.score_a === 1, JSON.stringify(cl.map((r) => [r.game, !!r.ended_at])) + " " + s.status);
await U.undoLatest(); await sleep(1000);
const cl2 = await clock();
ok("undo: game 2 and the series run again, not finished", cl2.find((r) => r.game === 2 && !r.ended_at) && cl2.find((r) => r.game === 0 && !r.ended_at) && (await S()).status === before, JSON.stringify(cl2.map((r) => [r.game, !!r.ended_at])));

// a dashboard whose clock runs 30 s fast starts a game, and the winner is recorded right away
await supabase.from("series_games").delete().eq("series_id", s0.id).eq("game", 2); await sleep(600);
const fast = new Date(Date.now() + 30_000).toISOString();
await supabase.from("series_clock").upsert({ series_id: s0.id, game: 2, started_at: fast, ended_at: null });
const rf = await record(2, "a"); await sleep(800);
const g2c = (await clock()).find((r) => r.game === 2);
ok("dashboard clock 30 s fast: start comes back to now, recording the winner still works", !rf.error && g2c && Date.parse(g2c.started_at) < Date.now() + 5000 && g2c.ended_at, rf.error?.message ?? JSON.stringify(g2c));
// ---------- random drafts (the game log's test button): finished, unblock game 1, Undo removes them
{
  const { data: r0 } = await supabase.from("series").insert({ code: "FNR", label: "FN random drafts", stage: "show", best_of: 3, position: 997, team_a: 0, team_b: 1 }).select().single();
  try {
    // an unfinished official civ draft first: it gets replaced (and comes back on Undo)
    await supabase.from("series_drafts").insert({ series_id: r0.id, kind: "civs", draft_id: "FNrun" + Math.random().toString(36).slice(2, 7), host: "A", guest: "B" });
    const r = await D.randomSeriesDrafts({ seriesId: r0.id, code: "FNR", host: "FN A", guest: "FN B", bestOf: 3, size: 3, by: null });
    ok("random drafts: both made", r.made === 2);
    ok("…game 1 isn't blocked any more", (await D.draftsBlockGame1(r0.id)) === null);
    const dc = await D.draftedCivs(r0.id);
    ok("…9 civs a team, all different", dc?.a.length === 9 && dc.b.length === 9 && new Set([...dc.a, ...dc.b]).size === 18, JSON.stringify(dc));
    const md = (await supabase.from("series_drafts").select("result").eq("series_id", r0.id).eq("kind", "maps").is("voided_at", null).single()).data?.result;
    ok("…the map draft: 6 bans, 2 picks, finished, game 1 drawn from the two left", md?.done && md.entries.filter((e) => e.action === "ban").length === 6 && md.entries.filter((e) => e.action === "pick").length === 2 && !!md.game1 && !md.entries.some((e) => e.name === md.game1.name));
    await r.undo();
    const left = (await supabase.from("series_drafts").select("draft_id, voided_at").eq("series_id", r0.id)).data ?? [];
    ok("Undo: the random drafts are gone, the unfinished civ draft is back", left.length === 1 && left[0].draft_id.startsWith("FNrun") && !left[0].voided_at, JSON.stringify(left));
  } finally {
    await supabase.from("series").delete().eq("id", r0.id);
  }
}
console.log(`\n${pass} passed, ${fail} failed`);
await vite.close();
process.exit(fail ? 1 : 0);
