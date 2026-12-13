// The simulator (Live → Simulator, migration 0065): rehearse sets on the real system and put the
// event back afterwards. Start takes a copy of everything a set changes; End puts it all back.
// Inside, Next plays the set on air (or the next one) one step at a time, the way the crew would:
// put it on air, random drafts, line-up and start, the game ends, the winner is saved (the prediction
// pays out), End series. The controls say who wins, how close it is and how long each part takes;
// with "realistic time" on, each step moves the clock (sim_jump), so the Timing card, the schedule
// and the Break screen see a 40-minute game in a second. Jump buttons move time by hand.

import { useEffect, useState } from "react";
import { supabase } from "./auth";
import { adminMap, CIVS, cmPreset, DRAFT_MAPS, draftMaps, mapId } from "./cmPresets";
import { game1Map } from "./draft";
import type { DraftEntry, LiveDraft } from "./draft";
import type { PublishedTeam } from "./publishedTeams";
import { planAt, seriesOf, type PlanItem } from "./runOfShow";
import { nextSeries, putOnScoreboard, sideName, sideTeam, teamAt, teamSize, type Poll, type Series } from "./series";
import { endGame, endSeries, startGameRows, type ClockRow } from "./seriesClock";
import { draftPicks, type SeriesDraft } from "./seriesDrafts";
import { payoutFor, saveGame, settlePoll, type GameCiv, type SeriesGame, type Side } from "./seriesGames";
import { DEFAULT_STATE, type useHubState } from "./state";

type Hub = ReturnType<typeof useHubState>;
const MIN = 60_000;

export type SimState = { started_at: string | null; started_by: string | null; shifted_min: number };

/** Whether a simulation is running (crew and admins can read it), live. */
export function useSim() {
  const [st, setSt] = useState<SimState | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => supabase.from("sim_state").select("started_at, started_by, shifted_min").eq("id", 1).maybeSingle()
      .then(({ data }) => { if (alive) setSt((data as SimState | null) ?? { started_at: null, started_by: null, shifted_min: 0 }); });
    load();
    const ch = supabase.channel("sim_state-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "*", schema: "public", table: "sim_state" }, load)
      .subscribe((s) => s === "SUBSCRIBED" && load());
    return () => { alive = false; supabase.removeChannel(ch); };
  }, []);
  return st;
}

const rpc = async (fn: string, args?: Record<string, unknown>) => {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as Record<string, unknown>;
};
export const startSim = () => rpc("sim_start");
export const endSim = () => rpc("sim_end");
// ---------------------------------------------------------------- the test crowd (migration 0086)
// Test spectators ("Test fan Ali 1") who do what real spectators do, through the same functions and rules,
// only inside a simulation: End deletes them and everything they did. Each one makes the test spectators it's
// short of first, so "6 fantasy teams" always gives 6.

export type SimCrowd = { people: number; scouted: number; fantasy: number; votes: number; staked: number; caster_votes: number; coins: number };
export type Stake = "random" | "small" | "big" | "all-in";
export const simCrowd = () => rpc("sim_crowd") as Promise<SimCrowd>;
export const simAddFans = async (n: number) => { const r = await rpc("sim_add_spectators", { p_n: n }); return `${r.added} test spectator${n === 1 ? "" : "s"} added (${r.total} in all).`; };
export const simScout = async (n: number) => { const r = await rpc("sim_crowd_scout", { p_n: n }); return `${r.rated} test spectators filled in Crowd scouting.`; };
export const simFantasy = async (n: number) => { const r = await rpc("sim_crowd_fantasy", { p_n: n }); return `${r.teams} fantasy teams entered${r.opened_league ? " (the league was closed: opened it)" : ""}; ${r.entries} teams in all.`; };
export const simVote = async (n: number, opts: { poll?: string | null; choice?: number | null; stake?: Stake } = {}) => {
  const r = await rpc("sim_crowd_vote", { p_n: n, p_poll: opts.poll ?? null, p_choice: opts.choice ?? null, p_stake: opts.stake ?? "random" });
  return `${r.votes} votes on ${r.polls} open poll${r.polls === 1 ? "" : "s"}/prediction${r.polls === 1 ? "" : "s"}${Number(r.staked) ? `, ${r.staked} Indy Coins staked` : ""}${Number(r.skipped) ? ` (${r.skipped} turned away by the rules, e.g. too few coins)` : ""}.`;
};
export const simCaster = async (n: number) => { const r = await rpc("sim_crowd_caster", { p_n: n }); return `${r.votes} best caster votes.`; };

/** Time passes: every timer, poll and countdown moves `minutes` into the past. */
export const simJump = (minutes: number) => rpc("sim_jump", { p_minutes: Math.round(minutes) });

// ---------------------------------------------------------------- the controls

export type SimOptions = {
  /** who wins the set */
  winner: "a" | "b" | "random";
  /** sweep = 2–0 (3–0), close = goes the distance, random = every game a coin flip */
  result: "sweep" | "close" | "random";
  /** minutes: a game (0 = random 25–55), the changeover, the drafts */
  game: number;
  gap: number;
  draft: number;
  /** each step moves the clock by its length (else the steps happen in real time) */
  realistic: boolean;
};
export const SIM_DEFAULTS: SimOptions = { winner: "random", result: "random", game: 40, gap: 10, draft: 15, realistic: true };

const pick = <T,>(l: T[]) => l[Math.floor(Math.random() * l.length)];
const shuffle = <T,>(l: T[]) => { const a = [...l]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/** The order of game winners for a set, from the controls (e.g. close, A wins a Bo3: B A A or A B A). */
export function setPlan(o: Pick<SimOptions, "winner" | "result">, bestOf: number): Side[] | null {
  if (o.result === "random") return null; // each game a coin flip (or the winner's side, below)
  const need = Math.floor(bestOf / 2) + 1;
  const w: Side = o.winner === "random" ? pick(["a", "b"]) : o.winner;
  const l: Side = w === "a" ? "b" : "a";
  if (o.result === "sweep") return Array(need).fill(w);
  // goes the distance: the loser takes need-1 of the first bestOf-1 games, the winner the last
  return [...shuffle([...Array(need - 1).fill(w), ...Array(need - 1).fill(l)]), w];
}

/** A plan per set, kept while the controls stay the same. */
const plans = new Map<string, { key: string; order: Side[] | null; winner: Side | null }>();
export const resetPlans = () => plans.clear();

function winnerFor(s: Series, n: number, o: SimOptions): Side {
  const key = `${o.winner}|${o.result}`;
  let p = plans.get(s.id);
  if (!p || p.key !== key) { p = { key, order: setPlan(o, s.best_of), winner: o.winner === "random" ? null : o.winner }; plans.set(s.id, p); }
  if (p.order) return p.order[n - 1] ?? p.order[p.order.length - 1];
  // random result: a coin flip each game; with a chosen winner, they win half of the rest
  if (p.winner) return Math.random() < 0.65 ? p.winner : p.winner === "a" ? "b" : "a";
  return pick(["a", "b"]);
}

// ---------------------------------------------------------------- simulated teams have a style
// So the competitive intelligence (pages/Cabin.tsx) has patterns to find, every simulated team leans the same way
// set after set: a handful of favourite civs and maps it picks most of the time, civs it likes to ban, and one
// player who usually takes the pocket. Fixed per team name, so a re-run gives the same styles.

const hash = (t: string) => { let h = 2166136261; for (const ch of t) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };
const seeded = <T,>(xs: T[], seed: string) => [...xs].sort((a, b) => hash(seed + String(a)) - hash(seed + String(b)));
/** A team's leanings (by its name). */
export const teamStyle = (team: string) => ({
  civs: seeded(CIVS, team + "|civ").slice(0, 9),
  bans: seeded(CIVS, team + "|ban").slice(0, 4),
  maps: seeded(DRAFT_MAPS, team + "|map").slice(0, 3),
  /** the roster player who usually plays pocket */
  pocket: (roster: string[]) => [...roster].sort((a, b) => hash(team + "|pocket" + a) - hash(team + "|pocket" + b))[0] ?? null,
});

/** Which option a side takes on its turn: mostly from what it likes (or, banning, from what the other side likes). */
export function chooseFor(kind: "maps" | "civs", action: DraftEntry["action"], mine: string, theirs: string, free: string[]) {
  const me = teamStyle(mine), them = teamStyle(theirs);
  const like = action === "ban"
    ? (kind === "maps" ? them.maps : [...me.bans, ...them.civs.slice(0, 3)])
    : (kind === "maps" ? me.maps : me.civs);
  const fav = like.filter((x) => free.includes(x));
  return fav.length && Math.random() < (action === "ban" ? 0.6 : 0.7) ? pick(fav)! : pick(free)!;
}

/** Plays a draft's turns from where it is up to `upto` turns (the real preset's order), each side by its style. */
export function simDraftTurns(kind: "maps" | "civs", host: string, guest: string, code: string, bestOf: number, size: number, from: LiveDraft | null, upto: number): LiveDraft {
  const preset = cmPreset(kind, bestOf, size);
  // the teams' turns; the draft's own turn (the tournament map draft's random game 1) comes after them
  const turns = preset.turns.filter((t) => t.player !== "NONE").map((t) => ({ side: (t.player === "HOST" ? "host" : "guest") as "host" | "guest", action: t.action.toLowerCase() as DraftEntry["action"], hidden: false }));
  const wantsGame1 = preset.turns.some((t) => t.player === "NONE");
  const entries: DraftEntry[] = [...(from?.entries ?? [])];
  let game1 = from?.game1 ?? null;
  const pool = kind === "maps" ? draftMaps(size) : CIVS;
  for (let i = entries.length; i < Math.min(upto, turns.length); i++) {
    const t = turns[i];
    const free = pool.filter((x) => !entries.some((e) => e.name === x));
    const name = chooseFor(kind, t.action, t.side === "host" ? host : guest, t.side === "host" ? guest : host, free);
    entries.push({
      side: t.side, action: t.action, option: name, name, random: false,
      image: kind === "maps" ? `https://aoe2cm.net/images/maps/${mapId(name)}.png` : `https://aoe2cm.net/images/civemblems/${name.toLowerCase()}.png`,
    });
  }
  if (wantsGame1 && !game1 && entries.length >= turns.length) {
    const g = pick(pool.filter((x) => !entries.some((e) => e.name === x)))!;
    game1 = { option: mapId(g), name: g, image: `https://aoe2cm.net/images/maps/${mapId(g)}.png` };
  }
  return { title: `LOS6 ${code} · ${kind === "maps" ? "Map" : "Civ"} draft · simulated`, host, guest, entries, turns, next: entries.length, done: entries.length >= turns.length && (!wantsGame1 || !!game1), isMaps: kind === "maps", game1 };
}

/**
 * The simulator's drafts in two steps, so the cabin screens can be tried mid-draft: first the map draft done and
 * the civ draft half way (saved as running), then the civ draft finished. Saved straight to the set (no aoe2cm);
 * End puts the event back.
 */
async function simDraftStep(s: Series, host: string, guest: string, by: string | null): Promise<"half" | "done"> {
  const { data, error } = await supabase.from("series_drafts").select("*").eq("series_id", s.id).eq("practice", false).is("voided_at", null);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as SeriesDraft[];
  const size = teamSize(s);
  const put = async (kind: "maps" | "civs", result: LiveDraft) => {
    const old = rows.find((r) => r.kind === kind);
    const q = old
      ? await supabase.from("series_drafts").update({ result }).eq("id", old.id)
      : await supabase.from("series_drafts").insert({ series_id: s.id, kind, game: 0, draft_id: `sim-${kind}-${Math.random().toString(36).slice(2, 8)}`, host, guest, practice: false, created_by: by, result });
    if (q.error) throw new Error(q.error.message);
  };
  const cur = (kind: "maps" | "civs") => (rows.find((r) => r.kind === kind)?.result ?? null) as LiveDraft | null;
  const maps = cur("maps"), civs = cur("civs");
  if (!maps?.done) await put("maps", simDraftTurns("maps", host, guest, s.code, s.best_of, size, maps, 99));
  if (!civs || (!civs.done && !civs.entries.length)) {
    const total = cmPreset("civs", s.best_of, size).turns.length;
    await put("civs", simDraftTurns("civs", host, guest, s.code, s.best_of, size, null, Math.ceil(total / 2)));
    return "half";
  }
  await put("civs", simDraftTurns("civs", host, guest, s.code, s.best_of, size, civs, 999));
  return "done";
}

// ---------------------------------------------------------------- a line-up

/**
 * A valid line-up for game n: game 1 on the set's game 1 map (the draft's random pick; the show match's Arabia),
 * later games on a drafted map not played yet; each
 * team's drafted civs not played yet (never the same civ on both sides); players and flank/pocket
 * dealt at random for game 1 (one pocket; two in 4v4), copied from the game before after that.
 */
export function simLineup(x: {
  n: number; size: number; maps: string[]; civs: Record<Side, string[]>; rosters: Record<Side, string[]>; before: SeriesGame[];
  /** the set's game 1 map (game1Map); without it game 1 is the admin map, else a drafted one */
  game1?: string | null;
  /** team names: each team's usual pocket player takes the pocket most of the time */
  teams?: Record<Side, string>;
}): { map: string; civs: GameCiv[] } {
  const playedMaps = new Set(x.before.map((g) => g.map).filter(Boolean));
  const map = (x.n === 1 ? x.game1 ?? adminMap(x.size) : null)
    ?? pick(x.maps.filter((m) => !playedMaps.has(m))) ?? pick(draftMaps(x.size).filter((m) => !playedMaps.has(m))) ?? DRAFT_MAPS[0];
  const prev = [...x.before].sort((a, b) => b.game - a.game).find((g) => g.civs.length);
  const out: GameCiv[] = [];
  const taken = new Set<string>();
  for (const side of ["a", "b"] as Side[]) {
    const played = new Set(x.before.flatMap((g) => g.civs.filter((c) => c.side === side).map((c) => c.civ)));
    let left = shuffle(x.civs[side].filter((c) => !played.has(c) && !taken.has(c)));
    if (left.length < x.size) left = [...left, ...shuffle(CIVS.filter((c) => !played.has(c) && !taken.has(c) && !left.includes(c)))];
    const was = prev?.civs.filter((c) => c.side === side) ?? [];
    const who = was.length ? was.map((c) => c.player ?? null) : shuffle(x.rosters[side]);
    let pockets = was.length ? null : new Set(shuffle(Array.from({ length: x.size }, (_, i) => i)).slice(0, x.size - 2));
    // a simulated team's usual pocket player plays pocket three games in four
    const usual = x.teams ? teamStyle(x.teams[side]).pocket(x.rosters[side]) : null;
    if (pockets && usual && x.size === 3 && Math.random() < 0.75 && who.includes(usual)) pockets = new Set([who.indexOf(usual)]);
    for (let i = 0; i < x.size; i++) {
      const civ = left[i];
      taken.add(civ);
      out.push({ side, civ, player: who[i] ?? x.rosters[side][i] ?? null, position: was[i]?.position ?? (pockets!.has(i) ? "pocket" : "flank") });
    }
  }
  return { map, civs: out };
}

// ---------------------------------------------------------------- one step

export type SimWorld = { hub: Hub; teams: PublishedTeam[]; by: string | null };

export async function fresh() {
  const [s, g, c, d, p] = await Promise.all([
    supabase.from("series").select("*").order("position"),
    supabase.from("series_games").select("*"),
    supabase.from("series_clock").select("*"),
    supabase.from("series_drafts").select("*").eq("practice", false).is("voided_at", null),
    supabase.from("polls").select("*").order("created_at", { ascending: false }).limit(200),
  ]);
  for (const r of [s, g, c, d, p]) if (r.error) throw new Error(r.error.message);
  return { series: s.data as Series[], games: g.data as SeriesGame[], clock: c.data as ClockRow[], drafts: d.data as SeriesDraft[], polls: p.data as Poll[] };
}

/** How many minutes to jump so a part that started `since` lasts `want` minutes (0 if it already has). */
const topUp = (since: number | null, want: number) => (since === null ? want : Math.max(0, Math.round(want - (Date.now() - since) / MIN)));

/** Plays one step of the set on air (or puts the next one on air). Returns what happened, in words. */
export async function simNext(w: SimWorld, o: SimOptions): Promise<string> {
  const d = await fresh();
  const live = d.series.find((s) => s.status === "live") ?? null;
  const names = (s: Series) => ({ a: sideName(s, "a", d.series, w.teams), b: sideName(s, "b", d.series, w.teams) });
  if (!live) {
    const next = nextSeries(d.series);
    if (!next) return "Every set is played: nothing left to simulate.";
    const sb = { ...DEFAULT_STATE.scoreboard, ...w.hub.state.scoreboard }; // a stored state can lack it (the app fills in the defaults)
    await putOnScoreboard(next, d.series, w.teams, w.hub.patch, { colorA: sb.colorA, colorB: sb.colorB });
    const n = names(next);
    return `${next.code} on air: ${n.a} vs ${n.b}.`;
  }
  const s = live, n = names(s);
  const rows = d.clock.filter((r) => r.series_id === s.id);
  const games = d.games.filter((g) => g.series_id === s.id).sort((a, b) => a.game - b.game);
  const recorded = games.filter((g) => g.winner);
  const need = Math.floor(s.best_of / 2) + 1;
  const wins = { a: recorded.filter((g) => g.winner === "a").length, b: recorded.filter((g) => g.winner === "b").length };

  // a game running: it ends (after its length)
  const running = rows.find((r) => r.game > 0 && !r.ended_at);
  if (running) {
    const len = o.game || 25 + Math.round(Math.random() * 30);
    const j = o.realistic ? topUp(Date.parse(running.started_at), len) : 0;
    if (j) await simJump(j);
    await endGame(s, running.game);
    return `Game ${running.game} is over${o.realistic ? ` after ${len} min` : ""}: the flow asks for the winner.`;
  }
  // a game over without its winner: the winner is saved (the prediction pays out)
  const ended = rows.filter((r) => r.game > 0 && r.ended_at).map((r) => r.game).find((g) => !recorded.some((x) => x.game === g));
  if (ended) {
    const g = games.find((x) => x.game === ended);
    const winner = winnerFor(s, ended, o);
    await saveGame({ series_id: s.id, game: ended, map: g?.map ?? null, winner, civs: g?.civs ?? [] });
    const pay = payoutFor(d.polls, n, winner, s.id, ended);
    if (pay && pay.answer >= 0) await settlePoll(pay.poll.id, pay.answer);
    const a = wins.a + (winner === "a" ? 1 : 0), b = wins.b + (winner === "b" ? 1 : 0);
    return `Game ${ended}: ${winner === "a" ? n.a : n.b} win${g?.map ? ` on ${g.map}` : ""}. ${s.code} is ${a}–${b}${pay && pay.answer >= 0 ? "; the prediction paid out" : ""}.`;
  }
  // the set is decided: End series
  if (wins.a >= need || wins.b >= need) {
    await endSeries({ ...s, score_a: wins.a, score_b: wins.b });
    return `${s.code} finished ${wins.a}–${wins.b}: ${wins.a > wins.b ? n.a : n.b} win the set. Next puts the next set on air.`;
  }
  // the drafts first
  const mine = d.drafts.filter((r) => r.series_id === s.id);
  const done = (k: "maps" | "civs") => (mine.find((r) => r.kind === k)?.result as LiveDraft | null)?.done;
  if (!done("maps") || !done("civs")) {
    const stage = await simDraftStep(s, n.a, n.b, w.by);
    if (stage === "half") return `Map draft done; the civ draft is half way (each team picks by its style). The cabin screens show the draft intelligence now. Next finishes it.`;
    const set = (await supabase.from("series_clock").select("started_at").eq("series_id", s.id).eq("game", 0).maybeSingle()).data as { started_at: string } | null;
    const j = o.realistic ? topUp(set ? Date.parse(set.started_at) : null, o.draft) : 0;
    if (j) await simJump(j);
    return `Drafts done${o.realistic ? ` after ${o.draft} min` : ""}: game 1 can start. The cabin screens show the intelligence for game 1.`;
  }
  // the next game: line-up saved, game starts
  const nGame = recorded.length + 1;
  const civDraft = mine.find((r) => r.kind === "civs")?.result as LiveDraft;
  const mapDraft = mine.find((r) => r.kind === "maps")?.result as LiveDraft;
  // after a game the team that lost picks the next map from the drafted ones left (the cabins' Action screens show
  // the pick until it's made); the last map left needs no pick
  const drafted = [...draftPicks(mapDraft, "a"), ...draftPicks(mapDraft, "b")];
  const used = new Set(games.map((g) => (g.map ?? "").toLowerCase()).filter(Boolean));
  const left = drafted.filter((m) => !used.has(m.toLowerCase()));
  const setup = games.find((g) => g.game === nGame);
  if (nGame > 1 && !setup?.map && left.length > 1) {
    const lost: Side = recorded[recorded.length - 1].winner === "a" ? "b" : "a";
    const map = chooseFor("maps", "pick", lost === "a" ? n.a : n.b, lost === "a" ? n.b : n.a, left);
    await saveGame({ series_id: s.id, game: nGame, map, winner: null, civs: [] });
    return `${lost === "a" ? n.a : n.b} (lost game ${nGame - 1}) pick ${map} for game ${nGame}.`;
  }
  const roster = (side: Side) => teamAt(w.teams, sideTeam(s, side, d.series, w.teams.length))?.players.map((p) => p.name) ?? [];
  const lu = simLineup({
    n: nGame, size: teamSize(s), maps: [...draftPicks(mapDraft, "a"), ...draftPicks(mapDraft, "b")], game1: game1Map(mapDraft, adminMap(teamSize(s))),
    civs: { a: draftPicks(civDraft, "a"), b: draftPicks(civDraft, "b") }, rosters: { a: roster("a"), b: roster("b") }, before: recorded,
    teams: { a: n.a, b: n.b },
  });
  if (o.realistic && nGame > 1) {
    const lastEnd = rows.filter((r) => r.game > 0 && r.ended_at).map((r) => Date.parse(r.ended_at!)).sort((a, b) => b - a)[0] ?? null;
    const j = topUp(lastEnd, o.gap);
    if (j) await simJump(j);
  }
  const map = setup?.map ?? (nGame > 1 && left.length === 1 ? left[0] : lu.map);
  lu.map = map;
  await saveGame({ series_id: s.id, game: nGame, map, winner: null, civs: lu.civs });
  await startGameRows(s, nGame);
  return `Game ${nGame} started on ${lu.map}${o.realistic && nGame > 1 ? ` after a ${o.gap} min changeover` : ""}: ${lu.civs.filter((c) => c.side === "a").map((c) => c.civ).join(", ")} vs ${lu.civs.filter((c) => c.side === "b").map((c) => c.civ).join(", ")}.`;
}

/** Plays steps until the set on air is finished (or `sets` sets are), then stops. */
export async function simPlay(w: SimWorld, o: SimOptions, sets = 1, onStep?: (t: string) => void) {
  let finished = 0, steps = 0;
  while (finished < sets && steps < Math.min(sets, 20) * 30) {
    const t = await simNext(w, o);
    steps++;
    onStep?.(t);
    if (/finished \d–\d/.test(t)) finished++;
    if (/nothing left to simulate/.test(t)) break;
  }
  return `${finished} set${finished === 1 ? "" : "s"} played in ${steps} steps.`;
}

// ---------------------------------------------------------------- the schedule around now

/** "2026-11-24" and "15:30" in Pakistan time for a moment (times before 06:00 belong to the day before). */
function pkDayTime(ms: number) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  let day = `${p.year}-${p.month}-${p.day}`;
  if (Number(p.hour) < 6) day = new Date(Date.parse(`${day}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  return { day, time: `${p.hour}:${p.minute}` };
}

/**
 * Moves the day of a set's slot so that slot starts `offsetMin` from now (negative = it was due that
 * long ago): every item that day moves by the same amount, so the rest of the day keeps its shape.
 * The schedule comes back when the simulation ends.
 */
export async function lineUpSchedule(items: PlanItem[], series: Series[], s: Series, offsetMin: number) {
  const slot = items.find((i) => seriesOf(i, series)?.id === s.id);
  if (!slot) throw new Error(`${s.code} isn't on the schedule (Schedule tab).`);
  const delta = Date.now() + offsetMin * MIN - planAt(slot.day, slot.starts);
  const day = items.filter((i) => i.day === slot.day);
  await Promise.all(day.map(async (i) => {
    const st = pkDayTime(planAt(i.day, i.starts) + delta);
    let ends: string | null = null;
    if (i.ends) { let e = planAt(i.day, i.ends); if (e <= planAt(i.day, i.starts)) e += 86_400_000; ends = pkDayTime(e + delta).time; }
    const { error } = await supabase.from("schedule_items").update({ day: st.day, starts: st.time, ends }).eq("id", i.id);
    if (error) throw new Error(error.message);
  }));
  if (typeof dispatchEvent === "function") dispatchEvent(new Event("los6:plan"));
  return `${day.length} item${day.length === 1 ? "" : "s"} moved: ${s.code}'s slot now ${offsetMin === 0 ? "starts now" : offsetMin < 0 ? `was due ${-offsetMin} min ago` : `starts in ${offsetMin} min`}.`;
}

// ---------------------------------------------------------------- Copilot

/**
 * Copilot: the simulator. status (read), start / end (sensitive: they change what everyone sees, and
 * end puts the event back), next (one step), play (whole sets), jump (time passes).
 */
export function simActions(ctx: { world: SimWorld; on: boolean; shifted: number }): import("./actions").BroadcastAction[] {
  return [{
    id: "sim.run", label: "Simulator", risk: "sensitive",
    description: `The rehearsal simulator (Live → Simulator). Now: ${ctx.on ? `a simulation is running (${ctx.shifted} min of time simulated)` : "off"}. do=status reads it; start copies the event (everything after is real for viewers until end); next plays one step of the set on air (put on air, drafts, line-up and start, game over, winner saved, End series); play plays whole sets (sets, default 1); skip jumps instantly to set "code" at "stage" (air, half, drafted, game1) with every unfinished set before it played out at random (drafts, game log, made-up crew notes; no predictions); jump moves time by minutes; end puts every result, draft, timer, poll, coin and schedule time back and deletes the test crowd. The test crowd (only inside a simulation): fans adds n test spectators; scout has n fill in Crowd scouting; fantasy has n enter the fantasy league (opens it if closed); vote has n vote on every open poll and stake on every open prediction (choice, stake); caster has n vote for the best caster; crowd reads what the test crowd has done. Each makes the test spectators it's short of. winner a/b/random, result sweep/close/random, game minutes (0 = random) for next/play.`,
    params: [
      { name: "do", type: "string", description: "What to do", enum: ["status", "start", "next", "play", "skip", "jump", "end", "fans", "scout", "fantasy", "vote", "caster", "crowd"] },
      { name: "n", type: "number", description: "fans/scout/fantasy/vote/caster: how many test spectators", optional: true, min: 1, max: 200 },
      { name: "choice", type: "number", description: "vote: the option every test spectator picks (0 = first; leave out for random)", optional: true, min: 0, max: 20 },
      { name: "stake", type: "string", description: "vote: how much they stake on predictions", optional: true, enum: ["random", "small", "big", "all-in"] },
      { name: "code", type: "string", description: "skip: the set to skip to (e.g. M9, GF)", optional: true },
      { name: "stage", type: "string", description: "skip: where in that set to stop", optional: true, enum: ["air", "half", "drafted", "game1"] },
      { name: "sets", type: "number", description: "play: how many sets", optional: true, min: 1, max: 15 },
      { name: "minutes", type: "number", description: "jump: minutes", optional: true, min: 1, max: 1440 },
      { name: "winner", type: "string", description: "Who wins the set", optional: true, enum: ["a", "b", "random"] },
      { name: "result", type: "string", description: "How close", optional: true, enum: ["sweep", "close", "random"] },
      { name: "game", type: "number", description: "Game length in minutes (0 = random)", optional: true, min: 0, max: 120 },
    ],
    preview: (a) => (a?.do === "end" ? "End the simulation and put the event back as it was" : a?.do === "start" ? "Start a simulation (viewers see it until it ends)" : `Simulator: ${a?.do}`),
    run: async (a) => {
      const what = String(a?.do ?? "status");
      if (what === "status") return ctx.on ? `A simulation is running: ${ctx.shifted} min of time simulated. End puts the event back.` : "No simulation is running.";
      if (what === "start") { await startSim(); return "Simulation started: the event as it is now is saved."; }
      if (what === "end") { await endSim(); return "Simulation ended: the event is back as it was (the test crowd is gone)."; }
      if (!ctx.on) throw new Error("Start a simulation first (do=start).");
      const n = Math.max(1, Math.min(200, Math.round(Number(a?.n ?? 5))));
      if (what === "fans") return simAddFans(Math.min(50, n));
      if (what === "scout") return simScout(Math.min(50, n));
      if (what === "fantasy") return simFantasy(Math.min(50, n));
      if (what === "vote") return simVote(n, { choice: a?.choice !== undefined ? Number(a.choice) : null, stake: (a?.stake as Stake) ?? "random" });
      if (what === "caster") return simCaster(n);
      if (what === "crowd") { const c = await simCrowd(); return `Test crowd: ${c.people} people, ${c.scouted} scouted, ${c.fantasy} fantasy teams, ${c.votes} votes (${c.staked} coins staked on open predictions), ${c.caster_votes} caster votes, ${c.coins} coins between them.`; }
      const o: SimOptions = { ...SIM_DEFAULTS, ...(a?.winner ? { winner: a.winner as SimOptions["winner"] } : {}), ...(a?.result ? { result: a.result as SimOptions["result"] } : {}), ...(a?.game !== undefined ? { game: Number(a.game) } : {}) };
      if (what === "next") return simNext(ctx.world, o);
      if (what === "skip") {
        const { simSkipTo } = await import("./simInstant");
        const { data } = await supabase.from("series").select("id").eq("code", String(a?.code ?? "").trim().toUpperCase()).maybeSingle();
        if (!data) throw new Error("Say which set to skip to (code, e.g. M9).");
        return simSkipTo(ctx.world, { targetId: data.id as string, stage: (a?.stage as "air" | "half" | "drafted" | "game1") ?? "drafted", picks: {}, o, notes: true, plan: null });
      }
      if (what === "play") return simPlay(ctx.world, o, Math.max(1, Math.min(15, Number(a?.sets ?? 1))));
      if (what === "jump") { const m = Math.round(Number(a?.minutes ?? 0)); if (!(m >= 1 && m <= 1440)) throw new Error("Say how many minutes (1 to 1440)."); await simJump(m); return `${m} min passed.`; }
      throw new Error(`Unknown: ${what}`);
    },
  }];
}
