// LOS6 test suite "showcase": good-play tags on clips (highlights.play_team / play_player, migration 0064).
// Run with: npm run test:ui -- showcase   (see tests/README.md). Real database, throwaway FN clips (removed after).
// The database rule (a player tag needs a team), tag / clear / Undo, the Showcase lists, the Copilot tool.
const { createServer } = await import("file:///" + process.env.LOS6_ROOT + "/node_modules/vite/dist/node/index.js");
const [email, pw] = process.argv.slice(2);
const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "error" });
const load = (p) => vite.ssrLoadModule(p);
const { supabase } = await load("/src/lib/auth.ts");
const U = await load("/src/lib/undo.tsx");
const SC = await load("/src/lib/showcase.ts");
const { data: sess } = await supabase.auth.signInWithPassword({ email, password: pw });
const me = sess.user.id;
U.setActivityUser(me, "FN Admin");
let pass = 0, fail = 0;
const ok = (n, c, x = "") => { c ? pass++ : fail++; console.log(`${c ? "PASS" : "FAIL"}  ${n}${x ? "  — " + String(x).slice(0, 300) : ""}`); };

const teams = [
  { name: "FN Lahore Samurai", color: "#f00", players: [{ user_id: me, name: "FN Nadir", avatar: null }] },
  { name: "FN Karachi Berserkers", color: "#00f", players: [] },
];
const t0 = Date.now();
const rows = [0, 1, 2].map((i) => ({ file_path: `C:/fn/showcase-${i}.mp4`, label: `FN showcase clip ${i + 1}`, seconds: 10, match_label: "FN vs FN", created_by: me, created_at: new Date(t0 - (3 - i) * 1000).toISOString() }));
const { data: ins, error: e0 } = await supabase.from("highlights").insert(rows).select();
ok("FN clips saved", !e0 && ins?.length === 3, e0?.message);
const ids = (ins ?? []).map((r) => r.id);
const get = async () => (await supabase.from("highlights").select("*").in("id", ids).order("created_at")).data ?? [];
try {
  // the database rule
  const { error: bad } = await supabase.from("highlights").update({ play_player: me, play_team: null }).eq("id", ids[0]);
  ok("a player tag without a team is refused by the database", !!bad, bad?.message);

  // tag: a player (sets the team too), a team play, then clear + Undo
  let c = await get();
  let msg = await SC.setClipPlay(c[0], { team: 0, player: me }, teams);
  ok("tag a player's play", /good play by FN Nadir \(FN Lahore Samurai\)/.test(msg), msg);
  await SC.setClipPlay(c[1], { team: 1, player: null }, teams);
  c = await get();
  ok("saved: player + their team, and a team play", c[0].play_team === 0 && c[0].play_player === me && c[1].play_team === 1 && c[1].play_player === null);
  ok("select value round-trips", SC.tagValue(c[0]) === `p:0:${me}` && SC.parseTagValue(SC.tagValue(c[0]))?.player === me && SC.parseTagValue("")?.team === undefined);
  ok("tagText", SC.tagText(c[1], teams) === "FN Karachi Berserkers" && SC.tagText(c[2], teams) === null);
  await SC.setClipPlay(c[0], null, teams);
  ok("clear the tag", (await get())[0].play_team === null);
  await U.undoLatest();
  c = await get();
  ok("Undo puts the player tag back", c[0].play_team === 0 && c[0].play_player === me);

  // the Showcase lists
  await SC.setClipPlay(c[2], { team: 0, player: null }, teams, false);
  c = await get();
  const team0 = SC.showcaseClips(c, { team: 0 }), mine = SC.showcaseClips(c, { player: me });
  ok("team showcase: its team plays and its players' plays, oldest first", team0.map((h) => h.id).join() === [ids[0], ids[2]].join());
  ok("player showcase: only that player's plays", mine.map((h) => h.id).join() === ids[0]);
  const cnt = SC.showcaseCounts(c);
  ok("counts per team and player", cnt.teams.get(0) === 2 && cnt.teams.get(1) === 1 && cnt.players.get(me) === 1);

  // Copilot
  let reloaded = 0;
  const [act] = SC.clipActions({ items: c, teams, series: [], reload: () => reloaded++ });
  msg = await act.run({ clip: "clip 2", player: "fn nadir" });
  c = await get();
  ok("Copilot: tag by clip name + player name (team found from the player)", c[1].play_team === 0 && c[1].play_player === me && reloaded === 1, msg);
  msg = await act.run({ clip: "last", team: "Karachi" });
  c = await get();
  ok("Copilot: \"last\" clip, team by one word of its name", c[2].play_team === 1 && c[2].play_player === null, msg);
  let er = ""; try { await act.run({ clip: "last", player: "nobody" }); } catch (x) { er = x.message; }
  ok("Copilot: unknown player is explained", /No player “nobody”/.test(er), er);
  er = ""; try { await act.run({ clip: "last" }); } catch (x) { er = x.message; }
  ok("Copilot: no team or player asks for one", /Say the team or the player/.test(er), er);
  await act.run({ clip: "clip 3", clear: true });
  ok("Copilot: clear=true removes the tag", (await get())[2].play_team === null);
  const r = SC.resolveTag(teams, "FN Karachi Berserkers", "", [0]);
  ok("a team outside the clip's series is refused", false, JSON.stringify(r));
} catch (x) {
  if (/in this series/.test(x.message)) ok("a team outside the clip's series is refused", true);
  else ok("no unexpected error", false, x.stack);
} finally {
  await supabase.from("highlights").delete().in("id", ids);
  ok("FN clips removed", !(await get()).length);
}
console.log(`\n${pass} passed, ${fail} failed`);
await vite.close();
process.exit(fail ? 1 : 0);
