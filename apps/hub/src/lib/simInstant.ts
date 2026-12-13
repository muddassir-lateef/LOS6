// The simulator's instant skip (Live → Simulator → Skip to): jump straight to any set on the schedule, at a chosen
// stage, with every set before it already played. Everything is made up in the browser first (drafts by each team's
// style, line-ups, winners, the loser's map picks, crew notes from templates that follow who won) and then written
// in a few bulk writes, so a whole day takes a second or two, not the minutes Next takes step by step. Only inside a
// simulation: End puts everything back (game notes included, migration 0107).
//
// Left out on purpose (they need the real steps, use Next for them): predictions and polls, the test crowd, and
// the automations that fire on each step.

import { supabase } from "./auth";
import { adminMap, cmPreset } from "./cmPresets";
import { game1Map, type LiveDraft } from "./draft";
import { lineUpSchedule, simDraftTurns, simLineup, chooseFor, fresh, setPlan, type SimOptions, type SimWorld } from "./simulator";
import { simNotes } from "./simNotes";
import { putOnScoreboard, sideTeam, teamAt, teamSize, type Series } from "./series";
import { draftPicks } from "./seriesDrafts";
import type { SeriesGame, Side } from "./seriesGames";
import type { PlanItem } from "./runOfShow";
import { DEFAULT_STATE } from "./state";

const MIN = 60_000;
const BETWEEN_SETS = 20; // minutes from one set's end to the next one's draft

/** Where in the target set to stop. */
export type SkipStage = "air" | "half" | "drafted" | "game1";
export const SKIP_STAGES: [SkipStage, string][] = [
  ["air", "On air, before the drafts"],
  ["half", "Civ draft half way"],
  ["drafted", "Drafts done, game 1 next"],
  ["game1", "Game 1 played"],
];
/** Who wins each set that gets filled in (by set id); anything not given is random. */
export type SkipPicks = Record<string, Side | "random">;

type Game = Omit<SeriesGame, "updated_at">;
type Built = {
  s: Series; ta: number | null; tb: number | null; names: Record<Side, string>;
  maps: LiveDraft | null; civs: LiveDraft | null; games: Game[]; notes: { game: number; body: string; tags: string[] }[];
  /** minutes: the draft, then each game's length */
  draftMin: number; lens: number[];
  done: boolean;
};

/** The sets that would be filled in to reach `target` (every set before it on the schedule that isn't finished). */
export function setsBefore(all: Series[], targetId: string) {
  const list = [...all].sort((a, b) => a.position - b.position);
  const i = list.findIndex((s) => s.id === targetId);
  return i < 0 ? [] : list.slice(0, i).filter((s) => s.status !== "done");
}

/** Game winners for a set: the controls' plan, or coin flips (leaning to the chosen side) until someone has won. */
function winners(bestOf: number, pick: Side | "random", result: SimOptions["result"]): Side[] {
  const plan = setPlan({ winner: pick, result }, bestOf);
  if (plan) return plan;
  const need = Math.floor(bestOf / 2) + 1, out: Side[] = [];
  const lean = pick === "random" ? null : pick;
  let a = 0, b = 0;
  while (a < need && b < need) {
    const w: Side = lean ? (Math.random() < 0.7 ? lean : lean === "a" ? "b" : "a") : Math.random() < 0.5 ? "a" : "b";
    out.push(w); if (w === "a") a++; else b++;
  }
  // a chosen winner always wins the set: flip the last game if the coins said otherwise
  if (lean && (lean === "a" ? a < b : b < a)) return winners(bestOf, pick, result);
  return out;
}

/** One set made up in memory: drafts, `upto` games (all of them for a finished set), notes. */
function build(s: Series, mem: Series[], w: SimWorld, o: SimOptions, pick: Side | "random", stage: "all" | SkipStage): Built {
  const ta = sideTeam(s, "a", mem, w.teams.length), tb = sideTeam(s, "b", mem, w.teams.length);
  const A = teamAt(w.teams, ta), B = teamAt(w.teams, tb);
  if (!A || !B) throw new Error(`${s.code}: its teams aren't known yet (${s.seed_a ?? "?"} vs ${s.seed_b ?? "?"}).`);
  const names = { a: A.name, b: B.name };
  const size = teamSize(s);
  const out: Built = { s, ta, tb, names, maps: null, civs: null, games: [], notes: [], draftMin: o.draft, lens: [], done: stage === "all" };
  if (stage === "air") return out;
  out.maps = simDraftTurns("maps", names.a, names.b, s.code, s.best_of, size, null, 99);
  const civTurns = cmPreset("civs", s.best_of, size).turns.length;
  out.civs = simDraftTurns("civs", names.a, names.b, s.code, s.best_of, size, null, stage === "half" ? Math.ceil(civTurns / 2) : 999);
  if (stage === "half" || stage === "drafted") return out;

  const order = winners(s.best_of, pick, o.result);
  const games = stage === "game1" ? order.slice(0, 1) : order;
  const rosters = { a: A.players.map((p) => p.name), b: B.players.map((p) => p.name) };
  const drafted = [...draftPicks(out.maps, "a"), ...draftPicks(out.maps, "b")];
  const civs = { a: draftPicks(out.civs, "a"), b: draftPicks(out.civs, "b") };
  const played: SeriesGame[] = [];
  games.forEach((winner, i) => {
    const n = i + 1;
    const lu = simLineup({ n, size, maps: drafted, game1: game1Map(out.maps, adminMap(size)), civs, rosters, before: played, teams: names });
    if (n > 1) {
      // the team that lost the last game picks the next map from the drafted ones left
      const used = new Set(played.map((g) => (g.map ?? "").toLowerCase()));
      const left = drafted.filter((m) => !used.has(m.toLowerCase()));
      const lost: Side = played[played.length - 1].winner === "a" ? "b" : "a";
      if (left.length > 1) lu.map = chooseFor("maps", "pick", names[lost], names[lost === "a" ? "b" : "a"], left);
      else if (left.length === 1) lu.map = left[0];
    }
    const g: Game = { series_id: s.id, game: n, map: lu.map, winner, civs: lu.civs };
    played.push({ ...g, updated_at: "" });
    out.games.push(g);
    out.lens.push(o.game || 25 + Math.round(Math.random() * 30));
    for (const nt of simNotes({ map: lu.map, game: n, won: winner, teams: names, civs: lu.civs })) out.notes.push({ game: n, ...nt });
  });
  return out;
}

/**
 * Skips to `targetId` at `stage`: every unfinished set before it is played out (winners from `picks`, else the
 * controls), the target set is put on air and taken to the stage, and its schedule slot is lined up with now.
 */
export async function simSkipTo(w: SimWorld, x: { targetId: string; stage: SkipStage; picks: SkipPicks; o: SimOptions; notes: boolean; plan: PlanItem[] | null }): Promise<string> {
  const t0 = performance.now();
  // End must be able to put the notes back (a simulation started before migration 0107 had no copy of them)
  const [{ data: st }, d, keep] = await Promise.all([
    supabase.from("sim_state").select("started_at").eq("id", 1).maybeSingle(), fresh(), supabase.rpc("sim_keep_notes"),
  ]);
  if (!st?.started_at) throw new Error("Start a simulation first.");
  const target = d.series.find((s) => s.id === x.targetId);
  if (!target) throw new Error("That set isn't on the list.");
  if (target.status === "done") throw new Error(`${target.code} is already finished.`);
  const kept = Boolean(keep.data);
  const notesOk = x.notes && kept;

  // made up in memory, in schedule order, so a seed (1st, Winner M3) sees the results before it
  const mem: Series[] = d.series.map((s) => ({ ...s }));
  const fill = setsBefore(mem, target.id);
  const built: Built[] = [];
  for (const s of fill) {
    const b = build(s, mem, w, x.o, x.picks[s.id] ?? "random", "all");
    const sa = b.games.filter((g) => g.winner === "a").length, sb = b.games.filter((g) => g.winner === "b").length;
    Object.assign(s, { status: "done", score_a: sa, score_b: sb, team_a: b.ta, team_b: b.tb });
    built.push(b);
  }
  const tm = mem.find((s) => s.id === target.id)!;
  const tb = build(tm, mem, w, x.o, x.picks[target.id] ?? x.o.winner, x.stage);
  Object.assign(tm, { team_a: tb.ta, team_b: tb.tb, score_a: tb.games.filter((g) => g.winner === "a").length, score_b: tb.games.filter((g) => g.winner === "b").length });

  // the times: back to back, the target's stage ending about now
  const targetMin = x.stage === "air" ? 0 : x.stage === "half" ? Math.round(x.o.draft / 2) : x.stage === "drafted" ? x.o.draft : x.o.draft + tb.lens[0] + 1;
  const setMin = (b: Built) => b.draftMin + b.lens.reduce((a, l) => a + l, 0) + Math.max(0, b.lens.length - 1) * x.o.gap;
  let at = Date.now() - (built.reduce((a, b) => a + setMin(b) + BETWEEN_SETS, 0) + targetMin) * MIN;
  const iso = (ms: number) => new Date(ms).toISOString();
  const clockGames: { series_id: string; game: number; started_at: string; ended_at: string | null }[] = [];
  const clockSets: { series_id: string; game: number; started_at: string; ended_at: string | null }[] = [];
  const drafts: Record<string, unknown>[] = [];
  const games: (Game & { updated_at: string })[] = [];
  const notes: { series_id: string; game: number; body: string; tags: string[] }[] = [];
  for (const b of [...built, ...(x.stage === "air" ? [] : [tb])]) {
    const start = at;
    for (const [kind, result] of [["maps", b.maps], ["civs", b.civs]] as const) {
      if (result) drafts.push({ series_id: b.s.id, kind, game: 0, draft_id: `sim-${kind}-${Math.random().toString(36).slice(2, 10)}`, host: b.names.a, guest: b.names.b, practice: false, created_by: w.by, created_at: iso(start), result });
    }
    at += b.draftMin * MIN;
    b.games.forEach((g, i) => {
      if (i > 0) at += x.o.gap * MIN;
      const gs = at, ge = at + b.lens[i] * MIN;
      clockGames.push({ series_id: b.s.id, game: g.game, started_at: iso(gs), ended_at: iso(ge) });
      games.push({ ...g, updated_at: iso(ge) });
      at = ge;
    });
    if (notesOk) for (const n of b.notes) notes.push({ series_id: b.s.id, ...n });
    clockSets.push({ series_id: b.s.id, game: 0, started_at: iso(start), ended_at: b.done ? iso(at) : null });
    at += BETWEEN_SETS * MIN;
  }

  // the writes: clear what the filled sets (and the target) had, then everything in one go per table
  const ids = [...fill.map((s) => s.id), target.id];
  const q = (r: { error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); };
  // (independent writes go together: a whole day lands in a few round trips)
  await Promise.all([
    supabase.from("series_games").delete().in("series_id", ids).then(q),
    supabase.from("series_clock").delete().in("series_id", ids).then(q),
    supabase.from("series_drafts").delete().in("series_id", ids).eq("practice", false).then(q),
    // their old notes were about games that are now made up again (End brings them back)
    kept ? supabase.from("game_notes").delete().in("series_id", ids).then(q) : null,
  ]);
  const now = iso(Date.now());
  await Promise.all([
    // games' timers first (each one opens its set's timer), then the sets' own rows on top with the right times
    (async () => {
      if (clockGames.length) q(await supabase.from("series_clock").insert(clockGames));
      if (clockSets.length) q(await supabase.from("series_clock").upsert(clockSets, { onConflict: "series_id,game" }));
    })(),
    drafts.length ? supabase.from("series_drafts").insert(drafts).then(q) : null,
    // the games (the score comes from them), then their notes (readable once the game has a result)
    (async () => {
      if (games.length) q(await supabase.from("series_games").insert(games));
      if (notes.length) q(await supabase.from("game_notes").insert(notes));
    })(),
    // the finished sets: done, with the teams their seeds resolved to locked in
    ...built.map((b) => supabase.from("series").update({ status: "done", team_a: b.ta, team_b: b.tb, updated_at: now }).eq("id", b.s.id).then(q)),
  ]);
  // the target on air (any other live set goes back to upcoming), the scoreboard filled
  const sb = { ...DEFAULT_STATE.scoreboard, ...w.hub.state.scoreboard };
  // and the schedule: the target's slot lined up so that it started when its made-up draft did
  let planMsg = "";
  await Promise.all([
    putOnScoreboard(tm, mem, w.teams, w.hub.patch, { colorA: sb.colorA, colorB: sb.colorB }),
    x.plan?.length ? lineUpSchedule(x.plan, mem, tm, -targetMin).then(() => { planMsg = " Its schedule slot lines up with that."; }, () => { /* not on the schedule */ }) : null,
  ]);

  const secs = ((performance.now() - t0) / 1000).toFixed(1);
  const res = built.map((b) => `${b.s.code} ${b.games.filter((g) => g.winner === "a").length}–${b.games.filter((g) => g.winner === "b").length}`).join(", ");
  const where = SKIP_STAGES.find(([k]) => k === x.stage)![1].toLowerCase();
  return `Skipped to ${target.code} (${tb.names.a} vs ${tb.names.b}), ${where}, in ${secs} s.${built.length ? ` Played: ${res}.` : ""} ${games.length} game${games.length === 1 ? "" : "s"} logged, ${notes.length} crew note${notes.length === 1 ? "" : "s"}${x.notes && !notesOk ? " (notes left out: no simulation copy of them)" : ""}.${planMsg}`;
}
