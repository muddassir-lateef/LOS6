// LOS6 test suite "feat2": More Copilot tools: status.read, awards, recap, players, MAX_TOOLS.
// Run with: npm run test:ui -- feat2   (see tests/README.md). Never touches the real OBS; test rows are named FN… and removed.
// Next step, stream health, recap, silence warning (pure, made-up data); predictor of the day,
// streaks and the remote-command claim against the real DB on throwaway FN rows; Copilot tools.
const { existsSync } = await import("node:fs");
const { join } = await import("node:path");
const { createServer } = await import("file:///" + process.env.LOS6_ROOT + "/node_modules/vite/dist/node/index.js");
const [email, pw] = process.argv.slice(2);
const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "error" });
const load = (p) => vite.ssrLoadModule(p);
const { supabase } = await load("/src/lib/auth.ts");
const U = await load("/src/lib/undo.tsx");
const N = await load("/src/lib/nextStep.ts");
const H = await load("/src/lib/streamHealth.ts");
const RC = await load("/src/lib/recap.ts");
const M = await load("/src/lib/meters.ts");
const P = await load("/src/lib/predictors.ts");
const E = await load("/src/lib/event.ts");
const { DEFAULT_STATE } = await load("/src/lib/state.ts");
const { toolDefs, MAX_TOOLS } = await load("/src/lib/assistant.ts");
const A = await load("/src/lib/actions.ts");
const { gameActions } = await load("/src/lib/gameActions.ts");
const { adminActions } = await load("/src/lib/adminActions.ts");
const { photoActions } = await load("/src/lib/photos.ts");
const AU = await load("/src/lib/automations.ts");
const SIMU = await load("/src/lib/simulator.ts");
const CPS = await load("/src/lib/checkpoints.ts");
const { data: sess } = await supabase.auth.signInWithPassword({ email, password: pw });
const me = sess.user.id;
U.setActivityUser(me, "FN Admin");
let pass = 0, fail = 0;
const ok = (n, c, x = "") => { c ? pass++ : fail++; console.log(`${c ? "PASS" : "FAIL"}  ${n}${x ? "  — " + String(x).slice(0, 300) : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------- next step (pure)
const S = (o) => ({ id: o.code, code: o.code, label: o.code, stage: "group", team_a: 0, team_b: 1, seed_a: null, seed_b: null, best_of: 3, score_a: 0, score_b: 0, status: "upcoming", starts_at: null, position: 1, ...o });
const now = new Date().toISOString();
const base = { clock: [], games: [], polls: [], clips: [], program: "Casters", scenes: ["Game", "Casters", "Versus", "Line-up", "Standings"] };
let n = N.nextStep({ ...base, series: [S({ code: "M1", position: 1 }), S({ code: "M2", position: 2 })] });
ok("nothing on air → put the next series on the scoreboard", n.primary?.id === "series.scoreboard" && n.primary.args.code === "M1", JSON.stringify(n.primary));
n = N.nextStep({ ...base, series: [S({ code: "M1", status: "live" })] });
ok("on air, nothing started → Start game 1 (+ Versus / Line-up / Cut to Game)", n.primary?.label === "Start game 1" && n.extra.length <= 2, `${n.primary?.label} | ${n.extra.map((e) => e.label).join(", ")}`);
n = N.nextStep({ ...base, series: [S({ code: "M1", status: "live" })], clock: [{ series_id: "M1", game: 0, started_at: now, ended_at: null }, { series_id: "M1", game: 1, started_at: now, ended_at: null }], clips: [{ series_id: "M1", game: 1 }] });
ok("game running → End game 1, extra: replay its last clip", n.primary?.label === "End game 1" && n.extra.some((e) => e.id === "replay.last"), `${n.primary?.label} | ${n.extra.map((e) => e.label).join(", ")}`);
n = N.nextStep({ ...base, series: [S({ code: "M1", status: "live" })], clock: [{ series_id: "M1", game: 0, started_at: now, ended_at: null }, { series_id: "M1", game: 1, started_at: now, ended_at: now }] });
ok("game ended, not recorded → Record game 1 (opens the form)", n.primary?.id === "record" && n.primary.args.game === 1, n.why);
const g1 = { series_id: "M1", game: 1, map: "Arabia", winner: "a", civs: [], updated_at: now }, g2 = { ...g1, game: 2 };
n = N.nextStep({ ...base, series: [S({ code: "M1", status: "live", score_a: 1 })], games: [g1], clock: [{ series_id: "M1", game: 0, started_at: now, ended_at: null }, { series_id: "M1", game: 1, started_at: now, ended_at: now }] });
ok("game 1 recorded → Start game 2", n.primary?.label === "Start game 2", n.primary?.label);
n = N.nextStep({ ...base, series: [S({ code: "M1", status: "live", score_a: 2 })], games: [g1, g2], clock: [{ series_id: "M1", game: 0, started_at: now, ended_at: null }] });
ok("2-0 → End series", n.primary?.label === "End series" && n.primary.args.do === "finish", n.why);
n = N.nextStep({ ...base, series: [S({ code: "M1", status: "done", score_a: 2 }), S({ code: "M2", position: 2 })] });
ok("finished, no MVP vote yet → open the MVP vote (extra: next series)", n.primary?.id === "mvp.open" && n.extra.some((e) => e.id === "series.scoreboard"), `${n.primary?.label} | ${n.extra.map((e) => e.label).join(", ")}`);
n = N.nextStep({ ...base, program: null, series: [S({ code: "M1", status: "live" })] });
ok("without OBS: no scene extras", n.extra.every((e) => !e.obs));
ok("nextText reads well", /Next: Start game 1/.test(N.nextText(n)), N.nextText(n));

// ---------------- show flow (pure): the guided path through a set
const F = await load("/src/lib/showFlow.ts");
const fb = { ...base, names: { a: "Lahore", b: "Karachi" }, draftsBlock: null, scenes: ["Game", "Casters", "Versus", "Line-up", "Standings", "Teams", "Draft", "Break", "Starting Soon", "Map Pool", "Wall View", "Team A · In game", "Team B · In game"] };
const nowOf = (f) => f.rail.find((r) => r.state === "now")?.key;
let f = F.showFlow({ ...fb, series: [S({ code: "M1", position: 1 }), S({ code: "M2", position: 2 })] });
ok("flow: nothing on air → Before M1, put it on air; Break / Starting Soon as branches", f.phase === "before" && f.primary?.id === "series.scoreboard" && f.options.some((o) => o.id === "flow.break") && nowOf(f) === "before", JSON.stringify({ p: f.phase, o: f.options.map((o) => o.label) }));
f = F.showFlow({ ...fb, program: "Casters", series: [S({ code: "M1", status: "live" })], draftsBlock: "Game 1 starts once the map and civ drafts are done: the civ draft is still running." });
ok("flow: on air, drafts not done → Drafts: show the Draft scene, series prediction + game 1 line-up as branches", f.phase === "drafts" && f.primary?.args?.scene === "Draft" && f.options.some((o) => o.args?.question === "Who wins the series?") && f.options.some((o) => o.id === "record") && nowOf(f) === "drafts", JSON.stringify(f.options.map((o) => o.label)));
f = F.showFlow({ ...fb, series: [S({ code: "M1", status: "live" })] });
ok("flow: drafts done → Start game 1 (Versus, Line-up, game prediction)", f.primary?.label === "Start game 1" && f.options.some((o) => o.args?.scene === "Versus") && f.options.some((o) => o.args?.game === 1 && o.id === "poll.open") && nowOf(f) === "g1", JSON.stringify(f.options.map((o) => o.label)));
f = F.showFlow({ ...fb, series: [S({ code: "M1", status: "live" })], clock: [{ series_id: "M1", game: 0, started_at: now, ended_at: null }, { series_id: "M1", game: 1, started_at: now, ended_at: null }] });
ok("flow: game 1 running → record the winner; game cams as branches; replays first", f.gameLive && f.primary?.id === "record" && f.primary.args.game === 1 && f.options.some((o) => o.args?.scene === "Team A · In game"));
const fg1 = { series_id: "M1", game: 1, winner: "a", map: "Arabia", civs: [], updated_at: now };
f = F.showFlow({ ...fb, series: [S({ code: "M1", status: "live", score_a: 1 })], games: [fg1], clips: [{ series_id: "M1", game: 1 }], clock: [{ series_id: "M1", game: 0, started_at: now, ended_at: null }, { series_id: "M1", game: 1, started_at: now, ended_at: now }] });
ok("flow: game 1 recorded → between games: Start game 2, loop game 1's clips", f.primary?.label === "Start game 2" && f.options.some((o) => o.id === "replay.loop") && f.rail.find((r) => r.key === "g1")?.state === "done" && nowOf(f) === "g2", JSON.stringify(f.options.map((o) => o.label)));
f = F.showFlow({ ...fb, series: [S({ code: "M1", status: "live", score_a: 2 })], games: [fg1, { ...fg1, game: 2 }] });
ok("flow: 2–0 → Wrap-up: End M1; game 3 crossed out on the rail", f.phase === "wrap" && f.primary?.args?.do === "finish" && f.rail.find((r) => r.key === "g3")?.state === "skip");
f = F.showFlow({ ...fb, series: [S({ code: "M1", status: "done", score_a: 2 }), S({ code: "M2", position: 2 })] });
ok("flow: set finished → MVP vote, skipping it puts M2 on air", f.phase === "after" && f.primary?.id === "mvp.open" && f.options.some((o) => o.args?.code === "M2"));
f = F.showFlow({ ...fb, autoPredict: true, series: [S({ code: "M1", status: "live" })] });
ok("flow: with the game-start prediction automation on, no manual prediction is offered", f.primary?.label === "Start game 1" && !f.options.some((o) => o.id === "poll.open"));
ok("flow: automations shown before a game = game start; while it runs = game end / result", F.flowTriggers(f).includes("game.started")
  && F.flowTriggers(F.showFlow({ ...fb, series: [S({ code: "M1", status: "live" })], clock: [{ series_id: "M1", game: 0, started_at: now, ended_at: null }, { series_id: "M1", game: 1, started_at: now, ended_at: null }] })).includes("game.won"));
f = F.showFlow({ ...fb, program: null, series: [S({ code: "M1", status: "live" })] });
ok("flow: without OBS, no scene branches (the game log still works)", f.primary?.id === "record" && !f.options.some((o) => o.obs));

// ---------------- show flow timing (pure): a set against its slot
{
  const T = await load("/src/lib/flowTime.ts");
  const R = await load("/src/lib/runOfShow.ts");
  const day = "2026-12-17";
  const at = (t) => new Date(R.planAt(day, t)).toISOString();
  const items = [
    { id: "i1", day, starts: "18:00", ends: "20:00", title: "Match 1 — A vs B", kind: "match", done: false },
    { id: "i2", day, starts: "20:30", ends: "22:30", title: "Match 2 — C vs D", kind: "match", done: false },
  ];
  const m1 = S({ code: "M1", label: "Match 1", status: "live", score_a: 1, starts_at: at("18:00") });
  const m2 = S({ code: "M2", label: "Match 2", position: 2, starts_at: at("20:30") });
  const clk = [{ series_id: "M1", game: 0, started_at: at("18:05"), ended_at: null }, { series_id: "M1", game: 1, started_at: at("18:20"), ended_at: at("19:00") }];
  const t = T.setTiming({ items, series: [m1, m2], clock: clk, now: R.planAt(day, "19:08") });
  ok("timing: started 5 min late, drafts 15 min, game 1 40 min, changeover running 8 min", t?.startLate === 5 && t.segments.map((g) => `${g.label}:${Math.round(g.minutes)}`).join() === "Drafts:15,Game 1:40,Before game 2:8" && t.current?.kind === "gap", JSON.stringify(t?.segments.map((g) => [g.label, g.minutes])));
  ok("timing: the set doesn't measure against itself: typical pace (40 / 10 / 15) while it's the only one", !t.pace.fromEvent && t.pace.game === 40 && t.pace.gap === 10 && t.pace.draft === 15);
const done0 = S({ code: "M0", label: "Match 0", status: "done", position: 0 });
const tp = T.setTiming({ items, series: [done0, m1, m2], clock: [...clk, { series_id: "M0", game: 0, started_at: at("14:00"), ended_at: at("16:00") }, { series_id: "M0", game: 1, started_at: at("14:10"), ended_at: at("14:46") }], now: R.planAt(day, "19:08") });
ok("timing: with another timed set, its pace counts (game 36 min, drafts 10)", tp.pace.fromEvent && Math.round(tp.pace.game) === 36 && Math.round(tp.pace.draft) === 10, JSON.stringify(tp.pace));
  ok("timing: likely finish 7:50 pm (2–0) to 8:40 pm (goes to 3), slot ends 8 pm", R.pkTime(t.finish.early) === "7:50 pm" && R.pkTime(t.finish.late) === "8:40 pm" && t.vsSlot.early === -10 && t.vsSlot.late === 40, JSON.stringify(t.vsSlot));
  ok("timing: Match 2 due 8:30 pm, likely 15 min late (the middle of the range)", t.next?.late === 15 && R.pkTime(t.next.expected) === "8:45 pm");
  const t2 = T.setTiming({ items, series: [m1, m2], clock: [clk[0], { ...clk[1], ended_at: at("18:52") }, { series_id: "M1", game: 2, started_at: at("18:58"), ended_at: null }], now: R.planAt(day, "19:10") });
  ok("timing: game 1 in 32 min and a 6 min changeover = 12 min saved", Math.round(t2.savedSoFar) === 12 && T.savedText(t2.savedSoFar) === "12 min saved" && t2.current?.label === "Game 2", String(t2.savedSoFar));
  const t3 = T.setTiming({ items, series: [{ ...m1, status: "upcoming" }, m2], clock: [], now: R.planAt(day, "17:30") });
  ok("timing: before the set, a full set at the usual pace from its slot (6 pm + 15 + 40 + 10 + 40 = 7:45 pm)", t3?.started === null && R.pkTime(t3.finish.early) === "7:45 pm", t3 && R.pkTime(t3.finish.early));
}

// ---------------- road to the Grand Final, head to head, coming up, pre-show check, keys (pure)
{
  const RD = await load("/src/lib/road.ts");
  const SR = await load("/src/lib/series.ts");
  const pairs = []; for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) pairs.push([a, b]);
  const rr = (nd, live) => pairs.map(([a, b], k) => {
    const sc = k < nd ? [[2, 0], [2, 1], [1, 2], [0, 2]][(k * 7 + 3) % 4] : [0, 0];
    return S({ id: "r" + k, code: "M" + (k + 1), label: "Match " + (k + 1), team_a: a, team_b: b, score_a: sc[0], score_b: sc[1], status: k < nd ? "done" : k === nd && live ? "live" : "upcoming", position: k + 1, ...(k === nd && live ? live : {}) });
  });
  const nm = (t) => "T" + t;
  const odds = RD.outcomeOdds(1, 0).map((o) => `${o.score.join("-")}:${o.p}`).join(" ");
  ok("road: a set 1–0 up ends 2–0 half the time, 2–1 or 1–2 a quarter each", odds === "2-0:0.5 2-1:0.25 1-2:0.25", odds);
  let r = RD.road(rr(0), 6);
  const sum = r.teams.reduce((a, t) => a + t.chance, 0);
  ok("road: before any result, sampled, every team in the race, chances add up to 2 finalists", !r.exact && r.teams.every((t) => t.status === "race") && Math.abs(sum - 2) < 0.02, `sum ${sum.toFixed(3)}`);
  r = RD.road(rr(14), 6);
  const st = SR.standings(rr(14), 6).map((x) => x.team).join();
  ok("road: one set left, every way counted, table order = standings", r.exact && r.ways === 4 && r.teams.map((t) => t.team).join() === st, `${r.ways} ${st}`);
  const by = (t) => r.teams.find((x) => x.team === t);
  ok("road: T2 is into the Grand Final, T0 T3 T4 are out", by(2).status === "in" && [0, 3, 4].every((t) => by(t).status === "out"), r.teams.map((t) => `${t.team}:${t.status}`).join());
  ok("road: T5 → “Take a map in M15 → into the Grand Final · Lose M15 0–2 → out”", RD.needsText(by(5), r, nm) === "Take a map in M15 → into the Grand Final · Lose M15 0–2 → out", RD.needsText(by(5), r, nm));
  ok("road: T1 (done) → “Done on 9 pts · needs T4 to win M15 2–0”", RD.needsText(by(1), r, nm) === "Done on 9 pts · needs T4 to win M15 2–0", RD.needsText(by(1), r, nm));
  const s20 = r.stake.outcomes.find((o) => o.score.join() === "2,0");
  ok("road: what's at stake in M15: T4 2–0 puts T1 in and knocks T5 out", r.stake.series.code === "M15" && s20.clinch.includes(1) && s20.out.includes(5), JSON.stringify(s20));
  ok("road: history has a point per finished set plus now", by(1).history.length === 15 && by(2).history.at(-1) === 1);
  r = RD.road(rr(10, { score_a: 1 }), 6);
  ok("road: the set on air 1–0 is the stake, with its three possible results", r.stake.live && r.stake.series.code === "M11" && r.stake.outcomes.length === 3 && r.exact, r.stake.outcomes.map((o) => o.score.join("-")).join());
  ok("road: phrases from a team's side", RD.scoresPhrase("M7", [[2, 0], [2, 1]]) === "Win M7" && RD.scoresPhrase("M7", [[0, 2]]) === "Lose M7 0–2" && RD.scoresPhrase("M7", [[2, 0], [2, 1], [1, 2]]) === "Take a map in M7");

  // head to head and talking points
  const MU = await load("/src/lib/matchup.ts");
  const teams6 = Array.from({ length: 6 }, (_, i) => ({ name: "T" + i, color: "#000", players: [{ user_id: "u" + i, name: "P" + i }] }));
  const ser = rr(1).map((s, k) => (k === 5 ? { ...s, team_a: 1, team_b: 0, status: "live", score_a: 0, score_b: 0 } : k === 0 ? { ...s, score_a: 2, score_b: 1 } : s));
  const g = (game, map, winner) => ({ series_id: "r0", game, map, winner, civs: [{ side: "a", civ: "Franks", player: "P0" }, { side: "b", civ: "Mongols", player: "P1" }], updated_at: "" });
  const gamesH = [g(1, "Arabia", "a"), g(2, "Arena", "b"), g(3, "Nomad", "a")];
  const m = MU.matchup({ a: 0, b: 1, series: ser, games: gamesH, clock: [], teams: teams6, road: null, except: "r5" });
  ok("h2h: earlier meeting M1 2–1 to T0, map by map", m.meetings.length === 1 && m.meetings[0].score.join() === "2,1" && m.meetings[0].winner === 0 && m.meetings[0].maps.map((x) => `${x.map}:${x.winner}`).join() === "Arabia:0,Arena:1,Nomad:0", JSON.stringify(m.meetings[0]));
  ok("h2h: profiles: T0 maps 2–1, Franks 3 games, P0 2–1", m.a.maps.w === 2 && m.a.maps.l === 1 && m.a.civs[0].name === "Franks" && m.a.players[0].wins === 2 && m.a.players[0].games === 3, JSON.stringify(m.a.players));
  const pts = MU.talkingPoints({ s: ser[5], series: ser, games: gamesH, clock: [], teams: teams6, road: RD.road(ser, 6), map: "Arena" });
  ok("talking points: last meeting and the map being played", pts.some((p) => p.startsWith("Last time (M1) T0 won 2–1")) && pts.some((p) => p === "T1 are 1–2 on Arena." || p === "T1 are 1–0 on Arena."), pts.join(" | "));

  // coming up: the set on air pushes the rest back
  const T = await load("/src/lib/flowTime.ts");
  const R = await load("/src/lib/runOfShow.ts");
  const day = "2026-12-17";
  const at = (t) => new Date(R.planAt(day, t)).toISOString();
  const items = [
    { id: "i1", day, starts: "18:00", ends: "20:00", title: "Match 1 — A vs B", kind: "match", done: false },
    { id: "i2", day, starts: "20:30", ends: "22:30", title: "Match 2 — C vs D", kind: "match", done: false },
    { id: "i3", day, starts: "22:30", ends: "23:00", title: "Dinner", kind: "meal", done: false },
  ];
  const m1 = S({ code: "M1", label: "Match 1", status: "live", score_a: 1 }), m2 = S({ code: "M2", label: "Match 2", position: 2 });
  const clk = [{ series_id: "M1", game: 0, started_at: at("18:05"), ended_at: null }, { series_id: "M1", game: 1, started_at: at("18:20"), ended_at: at("19:00") }];
  const c = T.comingUp({ items, series: [m1, m2], clock: clk, now: R.planAt(day, "19:08") });
  ok("coming up: M2 likely 8:45 pm (15 min late), dinner 10:45 pm", c.length === 2 && c[0].series?.code === "M2" && R.pkTime(c[0].expected) === "8:45 pm" && c[0].late === 15 && R.pkTime(c[1].expected) === "10:45 pm", c.map((x) => `${x.item.title} ${R.pkTime(x.expected)}`).join(", "));
  const c2 = T.comingUp({ items, series: [{ ...m1, status: "done" }, m2], clock: [], now: R.planAt(day, "20:40") });
  ok("coming up: M2 overdue 10 min → likely now, dinner 10 min late", c2[0].series?.code === "M2" && c2[0].expected === R.planAt(day, "20:40") && c2[1].late === 10, c2.map((x) => `${x.item.title} ${x.late}`).join(", "));

  // pre-show check (no OBS): the set's own checks
  const PS = await load("/src/components/PreShowCheck.tsx");
  const offObs = { status: "disconnected", info: { audio: [], scenes: [], slots: [] } };
  const checks = PS.preShowChecks({ ready: [{ key: "obs", label: "OBS connected", level: "bad", note: "" }], obs: offObs, config: {}, hub: { state: DEFAULT_STATE }, s: S({ code: "M3", status: "upcoming" }), names: { a: "Lahore", b: "Karachi" },
    casters: [], pair: { maps: null, civs: null, rows: { maps: null, civs: null } }, plan: null, series: [], clock: [], now: Date.now() });
  const lv = (k) => checks.find((x) => x.key === k)?.level;
  ok("pre-show: scoreboard not on M3 → red, no casters → amber, drafts not started → amber, mics need OBS", lv("board") === "bad" && lv("casters") === "warn" && lv("drafts") === "warn" && lv("mic") === "warn", checks.map((x) => `${x.key}:${x.level}`).join());
  const hubOn = { state: { ...DEFAULT_STATE, scoreboard: { ...DEFAULT_STATE.scoreboard, teamA: "Lahore", teamB: "Karachi" } } };
  const ok2 = PS.preShowChecks({ ready: [], obs: offObs, config: {}, hub: hubOn, s: S({ code: "M3", status: "live" }), names: { a: "Lahore", b: "Karachi" }, casters: ["Sana"], pair: { maps: { done: true }, civs: { done: false, next: 3, turns: [1, 2, 3, 4] }, rows: { maps: {}, civs: {} } }, plan: null, series: [], clock: [], now: Date.now() });
  ok("pre-show: on the scoreboard, casters named, drafts started → green", ["board", "casters", "drafts"].every((k) => ok2.find((x) => x.key === k)?.level === "ok"), ok2.map((x) => `${x.key}:${x.level}`).join());

  // show flow: the story screens as choices; keys
  const before = F.showFlow({ ...fb, series: [S({ code: "M1", position: 1 }), S({ code: "M2", position: 2 })] });
  const after = F.showFlow({ ...fb, series: [S({ code: "M1", status: "done", score_a: 2 }), S({ code: "M2", position: 2 })] });
  ok("flow: Before a group set offers Head to head and Tonight's scenarios; after one, What just changed", before.options.some((o) => o.id === "flow.standings" && o.args.view === "h2h" && o.args.scene === "Teams") && before.options.some((o) => o.args?.view === "scenarios") && after.options.some((o) => o.args?.view === "changed"), before.options.map((o) => o.label).join(", ") + " / " + after.options.map((o) => o.label).join(", "));
  const beforeGF = F.showFlow({ ...fb, mvp: false, series: [S({ code: "M1", status: "done", score_a: 2 }), S({ code: "GF", position: 2, stage: "final", best_of: 5 })] });
  ok("flow: before the Grand Final, Road to the Grand Final instead of scenarios", beforeGF.options.some((o) => o.args?.view === "bracket") && !beforeGF.options.some((o) => o.args?.view === "scenarios"), beforeGF.options.map((o) => o.label).join(", "));
  // the day's start and end
  const days = ["2026-12-17", "2026-12-18"];
  const pkAt = (d, h) => `${d}T${String(h - 5).padStart(2, "0")}:00:00Z`; // Pakistan hour h on day d
  const dayOne = [S({ code: "M1", position: 1, starts_at: pkAt(days[0], 14) }), S({ code: "M2", position: 2, starts_at: pkAt(days[0], 17) }), S({ code: "M3", position: 3, starts_at: pkAt(days[1], 14) })];
  const doors = F.showFlow({ ...fb, series: dayOne, streaming: false, today: days[0], days });
  ok("flow: Doors open before the day's first set while the stream isn't live: Go live", doors.phase === "doors" && doors.primary?.id === "stream.start", `${doors.phase} ${doors.primary?.label}`);
  const live1 = F.showFlow({ ...fb, series: dayOne, streaming: true, today: days[0], days });
  ok("flow: once live, Before the first set", live1.phase === "before" && live1.primary?.id === "series.scoreboard", live1.phase);
  const dayDone = [S({ code: "M1", position: 1, starts_at: pkAt(days[0], 14), status: "done", score_a: 2 }), S({ code: "M2", position: 2, starts_at: pkAt(days[0], 17), status: "done", score_b: 2 }), S({ code: "M3", position: 3, starts_at: pkAt(days[1], 14) })];
  const end1 = F.showFlow({ ...fb, mvp: false, series: dayDone, streaming: true, today: days[0], days, checkpoints: [] });
  ok("flow: End of day after the day's last set: save \"End of day 1\" first", end1.phase === "dayend" && end1.primary?.id === "flow.checkpoint" && end1.primary.args?.name === "End of day 1", `${end1.phase} ${end1.primary?.label}`);
  ok("…with the predictor of the day and the recap link beside it", ["predictor.crown", "flow.recap"].every((id) => end1.options.some((o) => o.id === id)), end1.options.map((o) => o.label).join(", "));
  const end2 = F.showFlow({ ...fb, mvp: false, series: dayDone, streaming: true, today: days[0], days, checkpoints: ["End of day 1 · Thu"] });
  ok("…then End the stream", end2.primary?.id === "stream.stop", end2.primary?.label);
  const end3 = F.showFlow({ ...fb, mvp: false, series: dayDone, streaming: false, today: days[0], days, checkpoints: ["End of day 1"] });
  ok("…and with both done, nothing left to press", end3.phase === "dayend" && end3.primary === null);
  const nextDay = F.showFlow({ ...fb, mvp: false, series: dayDone, streaming: false, today: days[1], days });
  ok("flow: the next morning, Doors open again", nextDay.phase === "doors", nextDay.phase);
  const noObs = F.showFlow({ ...fb, program: null, series: dayOne, streaming: undefined, today: days[0], days });
  ok("flow: Doors open without OBS too (its Ready list says to connect)", noObs.phase === "doors", noObs.phase);

  // the ready-made automations: valid recipes, unique keys, the victory takeover among them
  const AU2 = await load("/src/lib/automations.ts");
  const keys = AU2.READY.map((r) => r.key);
  ok("ready-made automations: unique keys, each in a group", new Set(keys).size === keys.length && AU2.READY.every((r) => AU2.READY_GROUPS.some((g) => g.id === r.group)), keys.join(", "));
  ok("…the victory takeover is one of them (on), not hidden in the TVs", AU2.READY.some((r) => r.key === "victory-tvs" && r.on && r.trigger.on === "match.decided" && r.steps.some((st) => st.do === "tv.control" && /victory:/.test(st.args?.slide))));
  ok("…no ready-made one uses the retired tv.pin", !AU2.READY.some((r) => r.steps.some((st) => st.do === "tv.pin")));
  const K = await load("/src/lib/shortcuts.ts");
  const keyEv = (code, target) => ({ code, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target });
  const onButton = { closest: (sel) => (sel.includes("button") ? {} : null) }, onPage = { closest: () => null };
  ok("keys: Space is the next step, but not while a button has focus", K.shortcutFor(keyEv("Space", onPage)) === "nextStep" && K.shortcutFor(keyEv("Space", onButton)) === null && K.shortcutFor(keyEv("Digit2", onPage)) === "scene2");
}

// ---------------- stream health (pure)
const smp = (o) => ({ at: 0, cpu: 20, fps: 30, diskMb: 200 * 1024, render: [0, 0], encode: [0, 0], stream: null, ...o });
let h = H.judge(smp({ at: 4000, render: [0, 120], encode: [0, 120], stream: { active: true, bytes: 3_000_000, skipped: 0, total: 120, congestion: 0, reconnecting: false } }),
  smp({ at: 0, render: [0, 0], encode: [0, 0], stream: { active: true, bytes: 0, skipped: 0, total: 0, congestion: 0, reconnecting: false } }));
ok("healthy stream → OK with the bitrate", h.level === "ok" && h.kbps === 6000, `${h.level} ${h.kbps} kbps`);
h = H.judge(smp({ at: 4000, render: [0, 120], encode: [0, 120], stream: { active: true, bytes: 1_000_000, skipped: 12, total: 120, congestion: 0.6, reconnecting: false } }),
  smp({ at: 0, stream: { active: true, bytes: 0, skipped: 0, total: 0, congestion: 0, reconnecting: false } }));
ok("10% dropped on the network → Network PROBLEM with what to do", h.level === "bad" && /lower the bitrate/.test(h.lines.find((l) => l.key === "net").note), h.lines.find((l) => l.key === "net").note);
h = H.judge(smp({ at: 4000, render: [5, 120], encode: [0, 120], cpu: 95, diskMb: 8 * 1024 }), smp({}));
ok("skipped render frames, CPU 95%, 8 GB disk → each flagged", h.lines.find((l) => l.key === "pc").level !== "ok" && h.lines.find((l) => l.key === "cpu").level === "bad" && h.lines.find((l) => l.key === "disk").level === "bad");

// ---------------- silence warning (fake OBS emitter)
const handlers = {};
const fakeObs = { status: "connected", obs: { on: (e, f) => { handlers[e] = f; }, off() {} }, info: { program: "LOS6 · Casters", audio: [{ name: "Desk Mic", kind: "wasapi_input_capture", muted: false, volumeDb: 0 }, { name: "LOS6 Game Sound", kind: "wasapi_process_output_capture", muted: false, volumeDb: 0 }] } };
const cfg = { cameras: [], comms: [], vdoPassword: "", overlayBase: "", obs: { host: "", port: 0, password: "" } };
M.attachMeters(fakeObs);
const t0 = Date.now();
handlers.InputVolumeMeters({ inputs: [{ inputName: "Desk Mic", inputLevelsMul: [[0.001, 0.0005, 0]] }] }); // ≈ -66 dB: silent
ok("a mic that just went quiet isn't flagged yet", M.silentInputs(fakeObs, cfg, t0 + 1000).length === 0);
// pretend it's been quiet for 31 s (keep the meter fresh)
M.levelsOf(fakeObs).get("Desk Mic").loudAt = t0 - 31_000;
let sil = M.silentInputs(fakeObs, cfg, t0 + 100);
ok("caster mic quiet for 31 s on Casters → flagged", sil.length === 1 && sil[0].name === "Desk Mic" && sil[0].secs >= 31, JSON.stringify(sil));
handlers.InputVolumeMeters({ inputs: [{ inputName: "Desk Mic", inputLevelsMul: [[0.2, 0.3, 0]] }] }); // talking
ok("…and clears as soon as someone talks", M.silentInputs(fakeObs, cfg).length === 0);
fakeObs.info.audio[0].muted = true;
sil = M.silentInputs(fakeObs, cfg);
ok("muted on a scene that wants it live → flagged as muted", sil.length === 1 && sil[0].muted, JSON.stringify(sil));
fakeObs.info.audio[0].muted = false;
ok("game sound isn't wanted on Casters → never flagged there", !M.silentInputs(fakeObs, cfg).some((s) => s.role === "game"));
ok("event day: 1 am counts for the day before", E.eventDay("2026-12-17T20:00:00Z") === "2026-12-17" && E.eventDay("2026-12-17T21:30:00Z") === "2026-12-17", `${E.eventDay("2026-12-17T20:00:00Z")} ${E.eventDay("2026-12-17T21:30:00Z")}`);

// ---------------- recap (pure)
const day = "2026-12-17";
const sA = S({ code: "M1", status: "done", score_a: 2, score_b: 1 }), sB = S({ code: "M2", status: "upcoming", position: 2 });
const clock = [1, 2, 3].map((g) => ({ series_id: "M1", game: g, started_at: `2026-12-17T1${g}:00:00Z`, ended_at: `2026-12-17T1${g}:${30 + g}:00Z` }));
const games = [1, 2, 3].map((g) => ({ series_id: "M1", game: g, map: ["Arabia", "Arena", "Nomad"][g - 1], winner: g === 2 ? "b" : "a", civs: [], updated_at: "2026-12-17T14:00:00Z" }));
const polls = [{ id: "p1", purpose: "mvp", series_id: "M1", options: ["Ali", "Bilal"], counts: { 0: 3, 1: 9 }, created_at: "2026-12-17T14:10:00Z" },
  { id: "p2", purpose: "clip", options: ["Castle drop", "Huge fight"], counts: { 0: 2, 1: 5 }, created_at: "2026-12-17T18:00:00Z" }];
const teams = [{ name: "Lahore Samurai", color: "#f00", players: [] }, { name: "Karachi Berserkers", color: "#00f", players: [] }];
const r = RC.buildRecap(day, { series: [sA, sB], teams, games, clock, polls, photos: [], predictors: [{ rank: 1, name: "Zara", right_calls: 4, calls: 5, won: 900, streak: 3, crowned: true, bonus: 250 }] });
ok("recap: M1 with 3 games, winner, MVP Bilal (75%); M2 not played", r.series.length === 1 && r.series[0].winner === "Lahore Samurai" && r.series[0].games.length === 3 && r.series[0].mvp?.player === "Bilal" && r.series[0].mvp.pct === 75, JSON.stringify(r.series[0].mvp));
ok("recap: longest game (game 3, 33 min), clip of the day, predictor", r.longest?.secs === 33 * 60 && r.clip?.label === "Huge fight" && r.predictor?.name === "Zara", JSON.stringify({ l: r.longest, c: r.clip }));
const txt = RC.recapText(r, "LOS6 Day 1 recap", "https://x/recap?day=2026-12-17");
ok("recap text for WhatsApp", /\*LOS6 Day 1 recap\*/.test(txt) && /M1: Lahore Samurai 2–1 Karachi Berserkers \(Lahore Samurai win\) · MVP Bilal/.test(txt) && /Predictor of the day: Zara/.test(txt), txt.replace(/\n/g, " | "));
ok("a different day shows nothing", RC.buildRecap("2026-12-18", { series: [sA], teams, games, clock, polls, photos: [], predictors: [] }).series.length === 0);

// ---------------- predictor of the day (DB, FN rows)
const today = E.eventDay();
const before = await P.dayPredictors(today, 50);
const { data: poll, error: pe } = await supabase.from("polls").insert({ kind: "predict", question: "FN who wins?", options: ["FN A", "FN B"], status: "open" }).select().single();
ok("FN prediction opened", !pe, pe?.message);
const { error: ve } = await supabase.from("poll_votes").insert({ poll_id: poll.id, choice: 0, stake: 100 });
ok("FN Admin stakes 100 on the right answer", !ve, ve?.message);
await supabase.from("polls").update({ status: "locked" }).eq("id", poll.id);
const { error: se } = await supabase.from("polls").update({ answer: 0 }).eq("id", poll.id);
ok("prediction paid out", !se, se?.message);
await sleep(800);
const after = await P.dayPredictors(today, 50);
const mine = after.find((x) => x.is_me);
ok("day_predictors: FN Admin listed with 1 right call, coins won, streak 1", mine && mine.right_calls === 1 && mine.calls === 1 && mine.won > 0 && mine.streak === 1, JSON.stringify(mine));
const { data: streak } = await supabase.rpc("my_streak");
ok("my_streak = 1", streak?.streak === 1, JSON.stringify(streak));
// crowning is only tested when FN Admin is the clear top (never crown or pay a real person in a test)
const top = after[0];
if (top?.is_me && (after[1]?.right_calls ?? 0) < top.right_calls && !after.some((x) => x.crowned)) {
  const hub = { state: { ...DEFAULT_STATE }, patch: (p) => { Object.assign(hub.state, p); } };
  const bal0 = (await supabase.from("coin_ledger").select("delta").eq("user_id", me)).data.reduce((a, b) => a + b.delta, 0);
  const msg = await P.crownPredictor(hub, today); // the bonus is fixed at 250 (migration 0054)
  const bal1 = (await supabase.from("coin_ledger").select("delta").eq("user_id", me)).data.reduce((a, b) => a + b.delta, 0);
  ok("crown: +250 bonus (fixed), lower third on", bal1 - bal0 === 250 && hub.state.lowerThird.visible && /Predictor of the day: FN Admin/.test(hub.state.lowerThird.title), msg);
  const c2 = (await P.dayPredictors(today, 5)).find((x) => x.is_me);
  ok("…shows as crowned with its bonus", c2?.crowned && c2.bonus === 250);
  await U.undoLatest(); await sleep(800);
  const bal2 = (await supabase.from("coin_ledger").select("delta").eq("user_id", me)).data.reduce((a, b) => a + b.delta, 0);
  const c3 = (await P.dayPredictors(today, 5)).find((x) => x.is_me);
  ok("undo: crown and bonus taken back, lower third hidden", bal2 === bal0 && !c3?.crowned && !hub.state.lowerThird.visible, `${bal0} → ${bal2}`);
} else {
  console.log("SKIP  crown test: someone real is ahead today or already crowned:", JSON.stringify(after.slice(0, 2)));
}
// staff-only crown
const anon = (await import("file:///" + process.env.LOS6_ROOT + "/node_modules/@supabase/supabase-js/dist/index.mjs")).createClient(supabase.supabaseUrl, supabase.supabaseKey);
const { error: anonCrown } = await anon.rpc("crown_predictor", { p_day: today, p_bonus: 1 });
ok("crown_predictor refused for someone signed out", !!anonCrown, anonCrown?.message);
const { data: anonRead, error: anonErr } = await anon.rpc("day_predictors", { p_day: today, n: 3 });
ok("day_predictors readable signed out (recap page), names only", !anonErr && Array.isArray(anonRead) && (!anonRead[0] || !("user_id" in anonRead[0])), anonErr?.message);

// ---------------- remote commands: only one dashboard wins the claim
const { data: cmd, error: ce } = await supabase.from("remote_commands").insert({ cmd: "clip", args: { seconds: 10 } }).select().single();
ok("phone command written", !ce, ce?.message);
const claim = () => supabase.from("remote_commands").update({ claimed_by: me, claimed_at: new Date().toISOString() }).eq("id", cmd.id).is("claimed_at", null).select("id").maybeSingle();
const [c1, c2] = await Promise.all([claim(), claim()]);
ok("two dashboards claim at once: exactly one wins", [c1.data, c2.data].filter(Boolean).length === 1, JSON.stringify([c1.data, c2.data, c1.error?.message, c2.error?.message]));
const { error: badCmd } = await supabase.from("remote_commands").insert({ cmd: "stream.stop" });
ok("only replay commands are allowed", !!badCmd);
const { data: anonCmd } = await anon.from("remote_commands").select("id");
ok("signed out can't see commands", !anonCmd?.length);
await supabase.from("remote_commands").delete().eq("created_by", me);

// ---------------- Copilot tools
const hub = { state: DEFAULT_STATE, patch: () => {} };
const fakeO = { status: "connected", obs: { call: async () => ({}), on() {}, off() {} }, info: { program: "LOS6 · Game", scenes: [], audio: [], canvas: { width: 1920, height: 1080 } } };
const replay = { clip: async () => null, instant: async () => {}, playStarred: async () => {}, playLast: () => "", clipVote: async () => "", playClipWinner: () => "", loop: () => "", stop: () => {}, items: [] };
const all = [...A.broadcastActions({ obs: fakeO, hub, config: cfg, replay }), ...A.showActions({ hub, series: [], teams: [], polls: [] }), ...gameActions({ hub, series: [], teams: [], games: [], polls: [], clock: [] }),
  ...AU.automationActions({ rows: [], catalog: [], asking: null, localRuns: [], stopAll: async () => 0, cancel: async () => {}, test: async () => "", connected: true }), ...U.undoActions(), ...photoActions(me), ...P.predictorActions(hub),
  { id: "status.read" }, { id: "recap.read" }, ...adminActions({ id: me }), ...SIMU.simActions({ world: { hub, teams: [], by: me }, on: false, shifted: 0 }), ...CPS.checkpointActions({ rows: [], simOn: false, fullAdmin: true })].filter((a) => a.id !== "mvp.read" && a.id !== "predictor.read").concat([{ id: "awards.read" }]);
ok(`admin Copilot tools stay under MAX_TOOLS (${all.length} of ${MAX_TOOLS})`, all.length <= MAX_TOOLS);
const ri = all.find((a) => a.id === "replay.instant");
ok("replay.instant takes slow", ri.params.some((p) => p.name === "slow"));
const pr = await P.predictorActions(hub)[0].run({});
ok("predictor.read lists today", /FN Admin|Nobody/.test(pr), pr.split("\n")[0]);

// ---- 15 cameras (14 and the joined wall cams), 6 rooms, the player-cam seats
{
  const C = await load("/src/lib/cameras.ts");
  const SU = await load("/src/lib/setup.ts");
  const SE = await load("/src/lib/seats.ts");
  const kit = C.LOS6_CAMERAS;
  const real = kit.filter((c) => c.kind !== "join");
  ok("camera kit: 14 cameras with unique ids and stream ids, each in a room, plus the joined wall cams", real.length === 14 && new Set(kit.map((c) => c.id)).size === 15 && new Set(real.map((c) => c.streamId)).size === 14 && kit.every((c) => c.room) && kit.find((c) => c.kind === "join")?.join?.left === "wallA", kit.map((c) => c.id).join(","));
  ok("…grouped by room in order: Cabin A, Cabin B, Both cabins, Room 3, Casting room, Lounge", C.camerasByRoom(kit).map((g) => g.room).join("|") === "Cabin A|Cabin B|Both cabins|Room 3|Casting room|Lounge", C.camerasByRoom(kit).map((g) => `${g.room}:${g.cams.length}`).join(" "));
  ok("…six light seat webcams, only A2's and B2's mics on", kit.filter((c) => c.seat).length === 6 && kit.filter((c) => c.seat).every((c) => c.quality === "light") && kit.filter((c) => c.seat && c.mic).map((c) => c.seat).join() === "A2,B2");
  ok("…the comms come from cameras whose mic is on", C.DEFAULT_COMMS.every((cm) => kit.find((c) => c.id === cm.cameraId)?.mic !== false));
  const cfg = { vdoPassword: "x", overlayBase: "http://x" };
  const a1 = kit.find((c) => c.id === "a1"), fo = { ...kit.find((c) => c.id === "wallA"), mic: undefined };
  ok("light webcam: pushes 720p with no audio, OBS asks 2 Mbps; a full camera 1080p at 6 Mbps", /quality=1/.test(C.pushUrl(a1, cfg)) && /audiodevice=0/.test(C.pushUrl(a1, cfg)) && /videobitrate=2000/.test(decodeURIComponent(C.viewUrl(a1, cfg))) && /quality=0/.test(C.pushUrl(fo, cfg)) && !/audiodevice/.test(C.pushUrl(fo, cfg)) && /videobitrate=6000/.test(decodeURIComponent(C.viewUrl(fo, cfg))));
  const slot = (n) => SU.SLOTS.find((s) => s.name === n);
  const startOn = (n, cams) => cams[SU.defaultCamIndex(slot(n), cams)]?.id;
  ok("slots start on the right camera of the new kit", startOn("Desk", kit) === "casters" && startOn("Team A Cam", kit) === "wallA" && startOn("Team B Cam", kit) === "wallB" && startOn("Wall", kit) === "wall" && startOn("Warm-up", kit) === "room3" && startOn("Seat B3", kit) === "b3" && startOn("Feature", kit) === "crowd");
  const old = ["aMain", "aSide", "bMain", "bSide", "casters", "crowd"].map((id) => ({ id }));
  ok("…and of the old 6-camera kit (nothing breaks before Load kit)", startOn("Team A Cam", old) === "aMain" && startOn("Team B Cam", old) === "bMain" && startOn("Warm-up", old) === "crowd" && startOn("Seat A1", old) === "aMain");
  ok("Team A, Break and the drafts use the new slots (the draft shows the cabins, not Room 3)", SU.SLOT_USAGE["Seat A1"]?.includes("Team A · In game") && SU.SLOT_USAGE["Back A"]?.includes("Team A · In game") && SU.SLOT_USAGE["Room A"]?.includes("Team A · Room") && SU.SLOT_USAGE["Warm-up"]?.includes("Break") && !SU.SLOT_USAGE["Warm-up"]?.includes("Draft") && SU.SLOT_USAGE["Wall"]?.includes("Draft") && SU.SLOT_USAGE["Left"]?.includes("Draft · Bo5"), JSON.stringify({ warm: SU.SLOT_USAGE["Warm-up"], wall: SU.SLOT_USAGE["Wall"], left: SU.SLOT_USAGE["Left"] }));
  const base = { rosterA: ["Ali", "Bilal", "Chand"], rosterB: ["Dani", "Ejaz", "Faiz"], seriesId: "S1", teamA: "A", teamB: "B", colorA: "#00f", colorB: "#f00" };
  const civs = [{ side: "a", civ: "Franks", player: "Chand", position: "flank" }, { side: "a", civ: "Mayans", player: "Ali", position: "pocket" }, { side: "a", civ: "Huns", player: "Bilal", position: "flank" }];
  const n1 = SE.seatNames({ ...base, civs, set: null });
  ok("seats: from the line-up, flank, pocket, flank", n1.slice(0, 3).map((x) => x.name).join() === "Chand,Ali,Bilal" && n1[0].fromLineup, n1.map((x) => x.name).join());
  ok("…no line-up yet: the roster order", n1.slice(3).map((x) => x.name).join() === "Dani,Ejaz,Faiz" && !n1[3].fromLineup);
  const n2 = SE.seatNames({ ...base, civs, set: { series: "S1", names: { A1: "Bilal" } } });
  ok("…set by hand wins for that series", n2[0].name === "Bilal" && n2[0].manual);
  const n3 = SE.seatNames({ ...base, civs, set: { series: "S0", names: { A1: "Bilal" } } });
  ok("…and is forgotten when the next series starts", n3[0].name === "Chand" && !n3[0].manual);
  const GS = await load("/src/lib/replayPip.ts");
  ok("Team A counts as a game scene (replay corner, show flow)", GS.GAME_SCENES.some((n) => n.endsWith("Team A · In game")) && !GS.GAME_SCENES.some((n) => n.endsWith("Player Cams")));
}

// ---- the prize draft: inside a team, the most MVP votes picks first
{
  const PC = await load("/src/lib/prizeCeremony.ts");
  const poll = (opts, counts, status = "closed") => ({ purpose: "mvp", status, options: opts, ref: opts, counts: Object.fromEntries(counts.map((c, i) => [i, c])) });
  const polls = [poll(["Ali", "Bilal", "Chand", "X", "Y", "Z"], [1, 5, 2, 0, 0, 0]), poll(["Ali", "Bilal", "Chand", "Q", "R", "S"], [6, 0, 2, 0, 0, 0]), poll(["Ali", "Bilal", "Chand"], [50, 0, 0], "open")];
  const mvp = PC.mvpVotes(polls);
  ok("MVP votes: summed over finished votes (open ones don't count)", PC.mvpOf(mvp, "Ali").votes === 7 && PC.mvpOf(mvp, "bilal").votes === 5 && PC.mvpOf(mvp, "Chand").votes === 4, JSON.stringify([...mvp]));
  ok("…and MVP awards counted", PC.mvpOf(mvp, "Ali").wins === 1 && PC.mvpOf(mvp, "Bilal").wins === 1 && PC.mvpOf(mvp, "Chand").wins === 0);
  const team = (players) => ({ place: 1, team: 0, name: "T", color: "#000", players: players.map((n) => ({ user_id: n, name: n, avatar: null })), gamesWon: 0 });
  const turn = PC.draftTurn([team(["Chand", "Bilal", "Ali"])], [], mvp);
  ok("prize draft order in a team: most MVP votes first", turn.waiting.map((p) => p.name).join() === "Ali,Bilal,Chand", turn.waiting.map((p) => p.name).join());
  const tie = PC.mvpVotes([poll(["Ali", "Bilal"], [2, 1]), poll(["Ali", "Bilal"], [0, 1]), poll(["Ali", "Bilal"], [0, 1])]);
  ok("…a tie on votes: more MVP awards first", PC.mvpOf(tie, "Ali").votes === 2 && PC.mvpOf(tie, "Bilal").votes === 3 ? PC.draftTurn([team(["Ali", "Bilal"])], [], tie).waiting[0].name === "Bilal" : false);
  const tie2 = PC.mvpVotes([poll(["Ali", "Bilal"], [2, 0]), poll(["Ali", "Bilal"], [0, 1]), poll(["Ali", "Bilal"], [0, 1])]);
  ok("…equal votes, Bilal won 2 MVP awards to Ali's 1: Bilal first", PC.draftTurn([team(["Ali", "Bilal"])], [], tie2).waiting[0].name === "Bilal", JSON.stringify([...tie2]));
  const after = PC.draftTurn([team(["Chand", "Bilal", "Ali"])], [{ unit: "x", user_id: "Ali", winner: "Ali", category: "draft", pick_no: 1, awarded_at: "" }], mvp);
  ok("…once they've picked, the next in line", after.waiting[0].name === "Bilal" && after.pick === 2);
}

// ---- the game scenes' cameras: a team each side, the big one rotating crowd / casters
{
  const CC = await load("/src/lib/centerCam.ts");
  const SU2 = await load("/src/lib/setup.ts");
  const cams = [{ id: "crowd" }, { id: "casters" }, { id: "a2" }];
  const c = CC.centerOf({});
  ok("centre camera: on by default, crowd and casters every 20 s", c.on && c.secs === 20 && c.cams.join() === "crowd,casters");
  ok("…the same camera for the same moment, switching every 20 s", CC.centerTarget(c, cams, 0) === "crowd" && CC.centerTarget(c, cams, 19_999) === "crowd" && CC.centerTarget(c, cams, 20_000) === "casters" && CC.centerTarget(c, cams, 40_000) === "crowd");
  ok("…held (off): nothing to switch", CC.centerTarget({ ...c, on: false }, cams, 0) === null);
  ok("…cameras that aren't in the list are skipped", CC.centerTarget({ ...c, cams: ["nope", "casters"] }, cams, 0) === "casters");
  const usedIn = (slot) => SU2.SLOT_USAGE[slot] ?? [];
  ok("Game: Left, Center and Right; Team A: Center and A's three seats", ["Left", "Center", "Right"].every((s) => usedIn(s).includes("Game")) && ["Center", "Seat A1", "Seat A2", "Seat A3"].every((s) => usedIn(s).includes("Team A · In game")) && !usedIn("Seat B1").includes("Team A · In game") && usedIn("Seat B2").includes("Team B · In game"), JSON.stringify({ center: usedIn("Center"), a1: usedIn("Seat A1") }));
  const kit = (await load("/src/lib/cameras.ts")).LOS6_CAMERAS;
  const start = (n) => kit[SU2.defaultCamIndex(SU2.SLOTS.find((x) => x.name === n), kit)].id;
  ok("…Left starts on Cabin A's wall cam, Right on Cabin B's, Center on the crowd, Wall on the joined wall cams", start("Left") === "wallA" && start("Right") === "wallB" && start("Center") === "crowd" && start("Wall") === "wall");
}

// ---- crowd scouting banter: each jab only when its condition holds, the same words every time
{
  const J = await load("/src/lib/jabs.ts");
  const sk = (v, o = {}) => ({ strategy: v, macro: v, micro: v, teamwork: v, ...o });
  const team = (players, o = {}) => ({ name: "FN Team", overall: players.reduce((a, p) => a + p.overall, 0) / players.length, sk: sk(6), players, crowdPlace: 3, teams: 6, skillRank: sk(3), fieldSk: sk(6), ...o });
  const pl = (name, v, o) => ({ name, overall: v, sk: sk(v, o) });
  const T = (...a) => J.teamJabs(...a).map((x) => x.text);
  const C = (...a) => J.compareJabs(...a).map((x) => x.text);
  const carry = T(team([pl("Star", 9.5), pl("B", 5), pl("C", 5.2)]), 8);
  ok("banter: a carry and a big gap are called out", carry.some((x) => /Star/.test(x) && /(carrying|lucky|heavy|kandhon|dost|load|please|1v3)/i.test(x)) && carry.some((x) => /(replays|league|plays|biryani|load shedding|buffering)/i.test(x)), carry.join(" | "));
  const even = T(team([pl("A", 7), pl("B", 7.2), pl("C", 7.4)]), 8);
  ok("…an even team gets no carry jab, but the even one", !even.some((x) => /carrying|lucky friends|kandhon/.test(x)) && even.some((x) => /peas|no star|teen cup|zero/.test(x)), even.join(" | "));
  ok("…last in the crowd's order: the underdog line", T(team([pl("A", 6), pl("B", 6), pl("C", 6)], { crowdPlace: 6 }), 8).some((x) => /underdog|nothing to lose|Underdog|aakhri/.test(x)));
  ok("…the same words on every visit; Another one gives a different set", T(team([pl("Star", 9.5), pl("B", 5), pl("C", 5.2)]), 8).join() === carry.join() && T(team([pl("Star", 9.5), pl("B", 5), pl("C", 5.2)]), 8, 1).join() !== carry.join());
  const capLow = T(team([pl("Cap", 5), pl("B", 7), pl("C", 7.5)], { captain: "Cap" }), 8);
  ok("…a captain rated lowest on the team gets called out", capLow.some((x) => /Cap/.test(x) && /(lowest|from the back|higher|prove|kam rated|behtar|neeche|captain AND|sure about|best player)/i.test(x)), capLow.join(" | "));
  const capCarry = T(team([pl("Cap", 9), pl("B", 6), pl("C", 6.5)], { captain: "Cap" }), 8);
  ok("…a captain who carries: captain and carry, not the plain carry line", capCarry.some((x) => /Captain and carry|picks the civs|captain bhi|ka kaam/.test(x)) && !capCarry.some((x) => /carrying FN Team|kandhon/.test(x)), capCarry.join(" | "));
  const over = J.teamJabs(team([pl("A", 6), pl("B", 6), pl("C", 6)], { crowdPlace: 6, tablePlace: 2, played: 3, wins: 3, losses: 0 }), 8);
  ok("…the real table against the crowd: rated 6th, sitting 2nd, an expectation vs reality card", over.some((x) => x.meme && /6th/.test(x.text) && /2nd/.test(x.text)), over.map((x) => x.text).join(" | "));
  const under = J.teamJabs(team([pl("A", 6), pl("B", 6), pl("C", 6)], { crowdPlace: 1, tablePlace: 5, played: 3, wins: 0, losses: 3 }), 8).map((x) => x.text);
  ok("…rated 1st, sitting 5th and winless: called out", /1st/.test(under.join(" ")) && /5th|0–3/.test(under.join(" ")) && under.length >= 3, under.join(" | "));
  const plain = J.teamJabs(team([pl("A", 7.9), pl("Cap", 7.5), pl("C", 5.7)], { crowdPlace: 4, captain: "Cap", fieldSk: sk(7) }), 4);
  ok("…a plain middle-of-the-table team still gets at least 3 jabs, one a meme, Roman Urdu among them", plain.length >= 3 && plain.some((x) => x.meme) && plain.some((x) => /( ki | ka | mein | hai)/.test(x.text)), plain.map((x) => x.text).join(" | "));
  const plainCmp = J.compareJabs({ name: "A", overall: 7.2, sk: sk(7.2, { micro: 6.5 }) }, { name: "B", overall: 6.9, sk: sk(6.9, { micro: 7.4 }) }, 3);
  ok("…and so does an unremarkable comparison", plainCmp.length >= 2 && plainCmp.some((x) => x.meme), plainCmp.map((x) => x.text).join(" | "));
  const all = new Set();
  for (let sp = 0; sp < 12; sp++) for (const x of T(team([pl("Star", 9.5), pl("B", 5), pl("C", 5.2)], { crowdPlace: 6, captain: "B" }), 4, sp)) all.add(x);
  ok("…plenty of different lines (12 spins of one team)", all.size >= 10, `${all.size} different`);
  const sweep = C({ name: "A", overall: 9, sk: sk(9) }, { name: "B", overall: 6, sk: sk(6) }, 6);
  ok("compare banter: a sweep and a mismatch", sweep.some((x) => /all four|clean sweep|Chaaron|4, B 0/.test(x)) && sweep.some((x) => /mismatch|bigger army|class|cycle/.test(x)), sweep.join(" | "));
  const mates = C({ name: "A", overall: 7, sk: sk(7), team: "T" }, { name: "B", overall: 7.05, sk: sk(7.05), team: "T" }, 6);
  ok("…teammates, and too close to call", mates.some((x) => /Teammates|Same team|Ek hi team|teammate/.test(x)) && mates.some((x) => /close|separate|Barabar|toss/.test(x)), mates.join(" | "));
}

// ---- the roast bank: big, every meme on a real template, nothing left unfilled, rules fire on the numbers
{
  const B = await load("/src/lib/roastBank.ts");
  const MT = await load("/src/lib/memeTemplates.ts");
  const sk = (v, o = {}) => ({ strategy: v, macro: v, micro: v, teamwork: v, ...o });
  const pl = (name, v, o) => ({ name, overall: v, sk: sk(v, o) });
  const mk = (name, players, o = {}) => ({ name, overall: players.reduce((a, p) => a + p.overall, 0) / players.length, sk: sk(players.reduce((a, p) => a + p.overall, 0) / players.length), players, crowdPlace: 3, teams: 6, skillRank: sk(3), fieldSk: sk(6.5), ...o });
  ok("roast bank: big enough (Urdu/Punjabi lines, memes, and the pictures they can come out on)", B.BANK_SIZE.lines >= 550 && B.BANK_SIZE.memes >= 300 && B.BANK_SIZE.pictures >= 500, JSON.stringify(B.BANK_SIZE));
  const teams = [
    mk("FN Lahore", [pl("Aqeel", 9.3), pl("MSultanr", 5.8, { teamwork: 2.2 }), pl("Coach", 3.9)], { captain: "Aqeel", crowdPlace: 6 }),
    mk("FN Quetta", [pl("Oxygen", 8, { teamwork: 4.8 }), pl("Daburai", 6), pl("Irtaza", 6.1)], { captain: "Oxygen", crowdPlace: 5, sk: sk(6.5, { teamwork: 5.2 }) }),
    mk("FN Multan", [pl("Heavy", 7.9), pl("Zaryab", 7.6), pl("Diabo", 7.3)], { captain: "Heavy", crowdPlace: 1 }),
    mk("FN Isb", [pl("Decade", 9.4), pl("Tiger", 6.5), pl("Zul", 6)], { captain: "Tiger", crowdPlace: 3, played: 3, tablePlace: 6, wins: 0, losses: 3 }),
  ];
  const all = teams.flatMap((t) => t.players.map((p) => ({ ...p, team: t.name, captain: t.captain === p.name, split: p.name === "Oxygen" ? 1.6 : 0.5 })));
  const ctx = { teams, players: all };
  const ctx0 = () => ctx;
  const memes = [], lines = [];
  for (let spin = 0; spin < 6; spin++) {
    for (const t of teams) {
      const r = B.teamRoasts(t, spin, 2); memes.push(...r.memes); lines.push(...r.lines.map((l) => l.text));
      for (const p of all.filter((x) => x.team === t.name)) { const q = B.playerRoasts(p, all, all.filter((x) => x.team === t.name), spin, 2); memes.push(...q.memes); lines.push(...q.lines.map((l) => l.text)); }
    }
    const f = B.fieldRoasts(teams, all, spin, 2); memes.push(...f.memes); lines.push(...f.lines.map((l) => l.text));
    const c = B.compareRoasts({ name: "Aqeel", overall: 9.3, sk: sk(9.3), team: "FN Lahore" }, { name: "Coach", overall: 3.9, sk: sk(3.9), team: "FN Lahore" }, spin, 2); memes.push(...c.memes); lines.push(...c.lines.map((l) => l.text));
  }
  const bad = memes.filter((m) => { const t = MT.templateById(m.t); return !t || m.text.length > t.slots.length || m.text.some((x) => !x || /\{\w+\}/.test(x)); });
  ok("…every meme on a real template, the right number of slots, nothing unfilled", !bad.length, JSON.stringify(bad.slice(0, 3)));
  ok("…no line left with a {placeholder} or an empty name", !lines.some((l) => /\{\w+\}|  |: ,| ,/.test(l)), lines.filter((l) => /\{\w+\}|  /.test(l)).slice(0, 3).join(" | "));
  const per = teams.map((t) => B.teamRoasts(t, 0).memes.length + all.filter((x) => x.team === t.name).reduce((a, p) => a + B.playerRoasts(p, all, all.filter((x) => x.team === t.name), 0).memes.length, 0));
  ok("…at least 5 picture memes for every team", per.every((n) => n >= 5), per.join(","));
  const lah = B.teamRoasts(teams[0], 0, 3).lines.map((l) => l.text).join(" | ");
  ok("…a carry captain is called out by name (Aqeel), and the weak link is Coach, not the captain", /Aqeel/.test(lah) && /Coach/.test(lah) && !/Captain Coach|captain Coach/.test(lah), lah.slice(0, 300));
  const isb = B.teamRoasts(teams[3], 0, 4).lines.map((l) => l.text).join(" | ");
  ok("…rated 3rd, sitting 6th and winless: called out", /6th/.test(isb) && /0–3/.test(isb), isb.slice(0, 300));
  ok("…no religion in the bank", !lines.some((l) => /\b(dua|eid|allah|namaz|masjid|roza)\b/i.test(l)));
  ok("…plenty of different lines across 6 spins", new Set(lines).size >= 150, `${new Set(lines).size} different`);


  // the meme composer: every shape only names real templates, with no more words than the template has slots
  const SH = await load("/src/lib/roastShapes.ts");
  const shapeBad = [];
  for (const [name, fn] of Object.entries(SH.SHAPES)) for (const m of fn("a", "b", "c", "d", "e")) { const t = MT.templateById(m[0]); if (!t || m.length - 1 > t.slots.length) shapeBad.push(name + ":" + m[0]); }
  ok("meme composer: every shape's templates exist and fit", !shapeBad.length, shapeBad.join(", "));
  ok("…every template picture is on disk", MT.MEME_TEMPLATES.every((t) => existsSync(join(process.env.LOS6_ROOT ?? "", "apps/hub/public", t.file))), MT.MEME_TEMPLATES.filter((t) => !existsSync(join(process.env.LOS6_ROOT ?? "", "apps/hub/public", t.file))).map((t) => t.id).join(","));
  const tpls = new Set(); for (let sp = 0; sp < 10; sp++) for (const t of teams) B.teamRoasts(t, sp, 1, ctx0(), 2).memes.forEach((m) => tpls.add(m.t));
  ok("…the same jokes come out on many different templates (10 spins of 4 teams)", tpls.size >= 30, `${tpls.size} templates`);
  // head-to-heads in context
  const vctx = { players: [{ name: "Cap", team: "T1", captain: true, overall: 8, sk: sk(8) }, { name: "Mate", team: "T1", overall: 5, sk: sk(5) }, { name: "Cap2", team: "T2", captain: true, overall: 7, sk: sk(7) }, ...Array.from({ length: 8 }, (_, i) => ({ name: "X" + i, team: "T3", overall: 6 + i * 0.1, sk: sk(6) }))] };
  const own = B.compareRoasts({ name: "Cap", overall: 8, sk: sk(8) }, { name: "Mate", overall: 5, sk: sk(5) }, 0, 4, vctx).lines.map((l) => l.text).join(" | ");
  ok("…a captain against his own player: called out as such", /(apne hi|captain|Captain)/.test(own) && /Mate/.test(own), own.slice(0, 300));
  const mateWins = B.compareRoasts({ name: "Mate", overall: 9, sk: sk(9) }, { name: "Cap", overall: 6, sk: sk(6) }, 0, 4, { players: vctx.players.map((p) => p.name === "Mate" ? { ...p, overall: 9 } : p.name === "Cap" ? { ...p, overall: 6 } : p) }).lines.map((l) => l.text).join(" | ");
  ok("…a player rated above his own captain: a different roast", /(captain|Captain|kursi|armband)/.test(mateWins) && /Mate/.test(mateWins), mateWins.slice(0, 300));
  const caps = B.compareRoasts({ name: "Cap", overall: 8, sk: sk(8) }, { name: "Cap2", overall: 7, sk: sk(7) }, 0, 4, vctx).lines.map((l) => l.text).join(" | ");
  ok("…captain vs captain across teams", /(Captain vs captain|Do captain|captain)/i.test(caps) && /T1|T2/.test(caps), caps.slice(0, 300));
  const shown = [];
  for (let sp = 0; sp < 4; sp++) for (const t of teams) shown.push(...B.teamRoasts(t, sp, 3, ctx0()).lines.map((l) => l.text));
  ok("…the lines shown are Roman Urdu / Punjabi", shown.every(B.isUrdu), shown.filter((l) => !B.isUrdu(l)).slice(0, 3).join(" | "));
  // the cross-player rules
  const brain = B.teamRoasts(mk("FN Brain", [pl("Cap", 6, { strategy: 4 }), pl("Brainy", 6.5, { strategy: 9 }), pl("Third", 6.2)], { captain: "Cap" }), 0, 3, ctx).lines.map((l) => l.text).join(" | ");
  ok("…a captain with the team's worst strategy and a teammate who's the brain: both named", /Brainy/.test(brain) && /Cap/.test(brain) && /(dimaag|plan|strategy|captain)/i.test(brain), brain.slice(0, 300));
  const duo = B.teamRoasts(mk("FN Duo", [pl("One", 8), pl("Two", 7.6), pl("Rider", 5.2)]), 0, 3, ctx).lines.map((l) => l.text).join(" | ");
  ok("…a duo and a passenger", /One/.test(duo) && /Two/.test(duo) && /Rider/.test(duo), duo.slice(0, 300));
  const twinA = { ...pl("TwinA", 7), team: "FN Lahore", n: 1 }, twinB = { ...pl("TwinB", 7.03), team: "FN Quetta", n: 4 };
  const pool = [...all, twinA, twinB];
  const tw = B.playerRoasts(twinA, pool, [twinA], 0, 3, teams).lines.map((l) => l.text).join(" | ");
  ok("…twins on different teams, and a player with one rating ('fan club: 1')", /TwinB/.test(tw) && /(ek bande|one rating|ek hi vote|1 member)/i.test(tw), tw.slice(0, 300));
  const dom = B.compareRoasts({ name: "Big", overall: 9, sk: sk(9, { teamwork: 8.5 }) }, { name: "Small", overall: 5, sk: sk(5, { micro: 7 }) }, 0, 3).lines.map((l) => l.text).join(" | ");
  ok("…total domination: the winner's worst skill beats the loser's best", /(kamzor skill bhi|worst skill beats|best skill .* worst)/i.test(dom), dom.slice(0, 300));
  const tA = all.filter((p) => p.team === "FN Isb"), tB = all.filter((p) => p.team === "FN Lahore");
  const cmpT = B.compareRoasts({ name: "FN Isb", overall: 7.3, sk: sk(7.3), isTeam: true, players: tA }, { name: "FN Lahore", overall: 6.3, sk: sk(6.3), isTeam: true, players: tB }, 0, 3).lines.map((l) => l.text).join(" | ");
  ok("…team vs team: captains and stars by name", /(Tiger|Aqeel)/.test(cmpT) && /(Decade|Aqeel)/.test(cmpT), cmpT.slice(0, 300));
}

console.log(`\n${pass} passed, ${fail} failed`);
await vite.close();
process.exit(fail ? 1 : 0);
