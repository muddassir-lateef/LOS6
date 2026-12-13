// The facts behind the competitive intelligence (pages/Cabin.tsx), worked out from raw rows so the server
// (server/intel.ts, the AI brief) and the browser (the suggestions on screen) read the same thing:
//   teamRead()   one team at the event: sets, games, civs per player, drafts, pocket, habits, plus its ladder
//   suggest()    the suggestions without AI: civs to ban, maps to push or avoid, best player, likely pocket
//   factsText()  everything above for one team against its opponent in one set, as plain text for the AI
//   BRIEF_PROMPT / cleanBrief()   what the AI is asked for, and its answer checked against the real civs and maps
// No browser or React imports.

import { adminMap, CIVS, draftMaps } from "./cmPresets";
import type { LiveDraft } from "./draft";
import { type LadderData, type LadderPlayer, pct, tallyText } from "./ladder";
import { findMap, KIND_LABEL } from "./maps";
import { MAP_TIPS } from "./mapTips";
import type { Series } from "./series";
import type { SeriesDraft } from "./seriesDrafts";
import type { SeriesGame } from "./seriesGames";
import { TEAM_INTEL } from "./teamIntel";

type Side = "a" | "b";
export type Roster = Record<number, { name: string; players: { user_id: string; name: string }[] }>;
/** a broadcast crew note on one game (lib/gameNotes.ts): only of games with a result */
export type IntelNote = { series_id: string; game: number; body: string; tags: string[] };
export type IntelRows = { all: Series[]; games: SeriesGame[]; drafts: SeriesDraft[]; roster: Roster; ladder: LadderData | null; notes?: IntelNote[] };
/** a game's crew notes as one line of facts */
const notesOf = (rows: IntelRows, seriesId: string, game: number) =>
  (rows.notes ?? []).filter((n) => n.series_id === seriesId && n.game === game).map((n) => `${n.body.replace(/\s*\n\s*/g, " / ")}${n.tags.length ? ` [${n.tags.join(", ")}]` : ""}`);

const lc = (s: string | null | undefined) => (s ?? "").toLowerCase();
const hostSide = (e: { side: string }): Side => (e.side === "host" ? "a" : "b");
const otherSide = (s: Side): Side => (s === "a" ? "b" : "a");

/** a team's side in a set: from the set itself, or (the final) from `fixed` */
function sideIn(s: Series, team: number, fixed?: Record<string, { a: number | null; b: number | null }>): Side | null {
  const a = s.team_a ?? fixed?.[s.id]?.a ?? null, b = s.team_b ?? fixed?.[s.id]?.b ?? null;
  return a === team ? "a" : b === team ? "b" : null;
}
/** the set's official finished draft of a kind */
export function finished(drafts: SeriesDraft[], seriesId: string, kind: "maps" | "civs"): LiveDraft | null {
  const d = drafts.find((x) => x.series_id === seriesId && x.kind === kind && !x.practice && !x.voided_at && (x.result as LiveDraft | null)?.done);
  return (d?.result as LiveDraft | null) ?? null;
}
const picksOf = (d: LiveDraft | null, side: Side) => (d?.entries ?? []).filter((e) => hostSide(e) === side && (e.action === "pick" || e.action === "steal")).map((e) => e.name);
const bansOf = (d: LiveDraft | null, side: Side) => (d?.entries ?? []).filter((e) => hostSide(e) === side && (e.action === "ban" || e.action === "snipe")).map((e) => e.name);
const tally = (list: string[]) => {
  const m = new Map<string, number>();
  for (const x of list) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n);
};

export type TeamRead = ReturnType<typeof teamRead>;

/** The show match and the tournament are two separate competitions: a set's intel only ever uses sets of its own
 *  (the current set's stage, else the team: show teams are numbered from 100). */
const SHOW_TEAMS_FROM = 100;
export const sameCompetition = (all: Series[], current: string | null | undefined, team?: number) => {
  const cur = current ? all.find((x) => x.id === current) : undefined;
  const show = cur ? cur.stage === "show" : (team ?? 0) >= SHOW_TEAMS_FROM;
  return (s: Series) => (s.stage === "show") === show;
};

/** One team at the event so far (sets other than `except`, of the same competition), and its players' ladder. */
export function teamRead(team: number, rows: IntelRows, except?: string, fixed?: Record<string, { a: number | null; b: number | null }>) {
  const info = rows.roster[team];
  const same = sameCompetition(rows.all, except, team);
  const sets = rows.all.filter((s) => s.id !== except && s.status !== "upcoming" && same(s) && sideIn(s, team, fixed));
  const civPicks: string[] = [], civBans: string[] = [], mapPicks: string[] = [], mapBans: string[] = [], firstCivBans: string[] = [], firstMapBans: string[] = [];
  const afterLoss: string[] = [];
  const players = new Map<string, { civs: { civ: string; won: boolean; map: string | null }[]; pocket: number; flank: number }>();
  const maps = new Map<string, { w: number; l: number }>();
  /** per map: the civs they played there and the civs played against them */
  const mapCivs = new Map<string, { mine: string[]; vs: string[] }>();
  const results: { code: string; vs: number | null; won: boolean | null; score: string; games: { game: number; map: string | null; won: boolean; civs: string[]; against: string[]; notes: string[] }[]; draft: string }[] = [];
  for (const s of sets) {
    const side = sideIn(s, team, fixed)!;
    const civs = finished(rows.drafts, s.id, "civs"), md = finished(rows.drafts, s.id, "maps");
    civPicks.push(...picksOf(civs, side)); civBans.push(...bansOf(civs, side));
    mapPicks.push(...picksOf(md, side)); mapBans.push(...bansOf(md, side));
    if (bansOf(civs, side)[0]) firstCivBans.push(bansOf(civs, side)[0]);
    if (bansOf(md, side)[0]) firstMapBans.push(bansOf(md, side)[0]);
    const gs = rows.games.filter((g) => g.series_id === s.id && g.winner).sort((x, y) => x.game - y.game);
    gs.forEach((g, i) => {
      const won = g.winner === side;
      if (g.map) {
        const r = maps.get(g.map) ?? { w: 0, l: 0 }; if (won) r.w++; else r.l++; maps.set(g.map, r);
        const c = mapCivs.get(g.map) ?? { mine: [], vs: [] };
        for (const x of g.civs) (x.side === side ? c.mine : c.vs).push(x.civ);
        mapCivs.set(g.map, c);
      }
      // the team that lost a game picks the next map
      const prev = gs[i - 1];
      if (prev && prev.winner !== side && g.map) afterLoss.push(g.map);
      for (const c of g.civs.filter((x) => x.side === side)) {
        if (!c.player) continue;
        const p = players.get(c.player) ?? { civs: [], pocket: 0, flank: 0 };
        p.civs.push({ civ: c.civ, won, map: g.map });
        if (c.position === "pocket") p.pocket++; else if (c.position === "flank") p.flank++;
        players.set(c.player, p);
      }
    });
    const a = side === "a" ? s.score_a : s.score_b, b = side === "a" ? s.score_b : s.score_a;
    const vs = side === "a" ? s.team_b ?? fixed?.[s.id]?.b ?? null : s.team_a ?? fixed?.[s.id]?.a ?? null;
    const draft = [md && `maps: picked ${picksOf(md, side).join(", ") || "-"}, banned ${bansOf(md, side).join(", ") || "-"} (they picked ${picksOf(md, otherSide(side)).join(", ") || "-"}, banned ${bansOf(md, otherSide(side)).join(", ") || "-"})`,
      civs && `civs: picked ${picksOf(civs, side).join(", ") || "-"}, banned ${bansOf(civs, side).join(", ") || "-"} (opponent picked ${picksOf(civs, otherSide(side)).join(", ") || "-"}, banned ${bansOf(civs, otherSide(side)).join(", ") || "-"})`].filter(Boolean).join("; ");
    results.push({ code: s.code, vs, won: s.status === "done" ? a > b : null, score: `${a}–${b}`, draft, games: gs.map((g) => ({ game: g.game, map: g.map, won: g.winner === side, civs: g.civs.filter((x) => x.side === side).map((x) => `${x.player ?? "?"} ${x.civ}${x.position ? ` (${x.position})` : ""}`), against: g.civs.filter((x) => x.side !== side).map((x) => `${x.player ?? "?"} ${x.civ}${x.position ? ` (${x.position})` : ""}`), notes: notesOf(rows, s.id, g.game) })) });
  }
  const ladder = (info?.players ?? []).map((p) => ({ name: p.name, l: rows.ladder?.players[p.user_id] ?? null }));
  const ladderTeam = rows.ladder?.teams.find((t) => t.team === team) ?? null;
  return {
    team, name: info?.name ?? `Team ${team}`, results, maps, mapCivs,
    civPicks: tally(civPicks), civBans: tally(civBans), mapPicks: tally(mapPicks), mapBans: tally(mapBans),
    firstCivBans: tally(firstCivBans), firstMapBans: tally(firstMapBans), afterLoss: tally(afterLoss),
    players: [...players].map(([name, p]) => ({ name, ...p })),
    ladder, ladderTeam,
    book: TEAM_INTEL.find((t) => lc(t.team) === lc(info?.name)) ?? null,
  };
}

/** Everything about one team on one map: LOS6 record, drafts, civs played and faced, and the players' ladder there. */
export function mapRead(r: TeamRead, map: string) {
  const rec = r.maps.get(map) ?? { w: 0, l: 0 };
  const c = r.mapCivs.get(map) ?? { mine: [], vs: [] };
  const lad = { n: 0, w: 0, k: 0 };
  for (const p of r.ladder) { const t = p.l?.pool.find((x) => x.name === map); if (t) { lad.n += t.n; lad.w += t.w; lad.k += t.k; } }
  return {
    rec, picked: r.mapPicks.find((x) => x.name === map)?.n ?? 0, banned: r.mapBans.find((x) => x.name === map)?.n ?? 0,
    civs: tally(c.mine), vs: tally(c.vs), ladder: lad, together: r.ladderTeam?.maps.find((x) => x.name === map)?.n ?? 0,
  };
}
const mapText = (r: TeamRead, map: string) => {
  const m = mapRead(r, map);
  const bits = [
    m.rec.w + m.rec.l ? `LOS6 ${m.rec.w}–${m.rec.l}` : "",
    m.picked || m.banned ? `drafted: picked ×${m.picked}, banned ×${m.banned}` : "",
    m.civs.length ? `played ${m.civs.map((x) => `${x.name}${x.n > 1 ? ` ×${x.n}` : ""}`).join(", ")}` : "",
    m.vs.length ? `faced ${m.vs.map((x) => `${x.name}${x.n > 1 ? ` ×${x.n}` : ""}`).join(", ")}` : "",
    m.ladder.n ? `players' games there lately ${m.ladder.n}${m.ladder.k >= 3 ? ` (${Math.round((100 * m.ladder.w) / m.ladder.k)}% won)` : ""}` : "",
    m.together ? `together ×${m.together}` : "",
  ].filter(Boolean);
  return bits.length ? bits.join("; ") : "nothing";
};

// ---------------------------------------------------------------- suggestions without AI

export type Suggestion = { name: string; why: string; score: number };
export type Suggestions = {
  bans: Suggestion[];
  push: Suggestion[]; avoid: Suggestion[];
  best: { name: string; why: string } | null;
  pocket: { name: string; why: string } | null;
  habits: string[];
};

const ladderOf = (r: TeamRead, name: string): LadderPlayer | null => r.ladder.find((p) => lc(p.name) === lc(name))?.l ?? null;

/**
 * Suggestions for `us` against `them` in a set with this map pool. `taken` = civs no longer free in the civ draft
 * running now (banned or picked), `gone` = maps already banned or picked in the map draft.
 */
/** How much a team leans on each civ: what its players won with and played here, what it drafted, ladder favourites. */
export function civHeat(r: TeamRead) {
  const civ = new Map<string, { score: number; why: string[] }>();
  const bump = (c: string, n: number, why: string) => { const x = civ.get(c) ?? { score: 0, why: [] }; x.score += n; if (why && x.why.length < 3) x.why.push(why); civ.set(c, x); };
  for (const p of r.players) for (const c of p.civs) bump(c.civ, c.won ? 4 : 1.5, `${p.name} ${c.won ? "won" : "played"} it here`);
  for (const c of r.civPicks) bump(c.name, 1.5 * c.n, `drafted ×${c.n} at LOS6`);
  for (const p of r.ladder) {
    if (!p.l?.games) continue;
    for (const c of p.l.civs.slice(0, 6)) {
      if (c.n < 3) continue;
      const share = c.n / p.l.games, rate = c.k >= 3 ? c.w / c.k : 0.5;
      bump(c.name, share * 14 * (0.5 + rate), `${p.name}: ${c.n} games${c.k >= 3 ? `, ${pct(c)}% won` : ""} lately`);
    }
  }
  return civ;
}

/** Every free map scored for us against them: above 0 suits us, below 0 suits them, with the reasons. */
export function mapScores(us: TeamRead, them: TeamRead, pool: string[], gone: string[] = []) {
  return pool.filter((m) => !gone.includes(m)).map((m) => {
    const why: string[] = [], pros: string[] = [], cons: string[] = []; let score = 0;
    const add = (n: number, t: string) => { score += n; why.push(t); (n >= 0 ? pros : cons).push(t); };
    const rec = (r: TeamRead) => r.maps.get(m) ?? { w: 0, l: 0 };
    const o = rec(us), t = rec(them);
    if (o.w + o.l) add((o.w - o.l) * 1.5, `we're ${o.w}–${o.l} here`);
    if (t.w + t.l) add(-((t.w - t.l) * 1.5), `they're ${t.w}–${t.l} here`);
    const prac = (r: TeamRead) => r.ladderTeam?.maps.find((x) => x.name === m)?.n ?? 0;
    const op = prac(us), tp = prac(them);
    if (tp >= 2) add(-(Math.min(3, tp / 2)), `they've practised it together ×${tp}`);
    if (op >= 2) add(Math.min(3, op / 2), `we've practised it ×${op}`);
    const kind = findMap(m)?.kind;
    const strong = lc(them.book?.strong), push = lc(them.book?.push);
    if (kind && strong.includes(kind)) add(-(2), `${kind} maps suit them`);
    if (strong.includes(lc(m))) add(-(3), "one of their best maps");
    if (kind && push.includes(kind)) add(2, `they're weaker on ${kind} maps`);
    const theyBan = them.mapBans.find((x) => x.name === m)?.n ?? 0;
    if (theyBan) add(theyBan, `they banned it ×${theyBan}`);
    const theyPick = them.mapPicks.find((x) => x.name === m)?.n ?? 0;
    if (theyPick) add(-(theyPick), `they picked it ×${theyPick}`);
    return { name: m, why, pros, cons, score };
  });
}

export function suggest(us: TeamRead, them: TeamRead, pool: string[], taken: string[] = [], gone: string[] = []): Suggestions {
  // civs to ban: what they've won with here, what they pick, and each player's ladder favourites
  const bans = [...civHeat(them)].filter(([c]) => !taken.includes(c)).map(([name, x]) => ({ name, why: x.why.slice(0, 2).join(" · "), score: x.score })).sort((a, b) => b.score - a.score).slice(0, 4);

  // maps: both records here, practice on it, and the book's read on their strong and weak map types
  const mapScore = mapScores(us, them, pool, gone).map((x) => ({ name: x.name, why: x.why.slice(0, 3).join(" · ") || "no data either way", score: x.score }));
  const ranked = [...mapScore].sort((a, b) => b.score - a.score);
  const push = ranked.filter((x) => x.score > 0).slice(0, 3);
  const avoid = ranked.filter((x) => x.score < 0).reverse().slice(0, 3);

  // their best player: highest team rating
  const rated = them.ladder.filter((p) => p.l?.tg).sort((a, b) => (b.l!.tg ?? 0) - (a.l!.tg ?? 0));
  const best = rated[0] ? { name: rated[0].name, why: `highest team rating (${rated[0].l!.tg}${rated[1] ? `; next ${rated[1].name} ${rated[1].l!.tg}` : ""})` } : null;
  const pk = them.players.filter((p) => p.pocket > 0).sort((a, b) => b.pocket - a.pocket)[0];
  const pocket = pk ? { name: pk.name, why: `pocket in ${pk.pocket} of ${pk.pocket + pk.flank} games here` } : null;

  const habits: string[] = [];
  if (them.firstCivBans[0]) habits.push(`First civ ban: ${them.firstCivBans.slice(0, 2).map((x) => `${x.name}${x.n > 1 ? ` ×${x.n}` : ""}`).join(", ")}`);
  if (them.firstMapBans[0]) habits.push(`First map ban: ${them.firstMapBans.slice(0, 2).map((x) => `${x.name}${x.n > 1 ? ` ×${x.n}` : ""}`).join(", ")}`);
  if (them.afterLoss[0]) habits.push(`After losing a game they picked: ${them.afterLoss.slice(0, 3).map((x) => `${x.name}${x.n > 1 ? ` ×${x.n}` : ""}`).join(", ")}`);
  if (them.ladderTeam && them.ladderTeam.together >= 3) habits.push(`Played ${them.ladderTeam.together} team games together lately${them.ladderTeam.maps[0] ? `, most on ${them.ladderTeam.maps.slice(0, 2).map((x) => x.name).join(" and ")}` : ""}`);
  return { bans, push, avoid, best, pocket, habits };
}

// ---------------------------------------------------------------- the facts, for the AI

function teamBlock(r: TeamRead, rows: IntelRows, label: string) {
  const name = (i: number | null) => (i === null ? "?" : rows.roster[i]?.name ?? `Team ${i}`);
  const L: string[] = [`## ${label}: ${r.name}`];
  // the broadcast crew's eyewitness notes first: what changed their games
  const seen = r.results.flatMap((x) => x.games.flatMap((g) => g.notes.map((n) => `- ${x.code} G${g.game} on ${g.map ?? "?"} (${r.name} ${g.won ? "won" : "lost"}): ${n}`)));
  if (seen.length) L.push(`### What the broadcast crew saw in ${r.name}${/s$/i.test(r.name) ? "'" : "'s"} games`, ...seen);
  if (r.book) L.push(`- Pre-tournament guess about the players (unproven): ${r.book.players}`);
  for (const p of r.ladder) {
    const here = r.players.find((x) => lc(x.name) === lc(p.name));
    L.push(`- ${p.name} in earlier LOS6 sets: ${here ? `pocket ${here.pocket}, flank ${here.flank}; ${here.civs.map((c) => `${c.civ} on ${c.map ?? "?"} (${c.won ? "won" : "lost"})`).join(", ")}` : "none yet"}`);
  }
  if (r.results.length) {
    for (const s of r.results) {
      L.push(`- ${s.code} vs ${name(s.vs)}: ${s.won === null ? "live" : s.won ? "won" : "lost"} ${s.score}. Draft ${s.draft || "-"}. ${s.games.map((g) => `G${g.game} ${g.map ?? "?"} ${g.won ? "won" : "lost"}: ${g.civs.join(", ")} vs ${g.against.join(", ")}`).join(" | ")}`);
    }
    const t = (l: { name: string; n: number }[]) => l.map((x) => `${x.name}${x.n > 1 ? ` ×${x.n}` : ""}`).join(", ") || "none";
    L.push(`- LOS6 drafts: civ picks ${t(r.civPicks)}; civ bans ${t(r.civBans)}; map picks ${t(r.mapPicks)}; map bans ${t(r.mapBans)}; first civ ban ${t(r.firstCivBans)}; after losing a game picked ${t(r.afterLoss)}`);
  } else L.push("- No earlier LOS6 sets (this set's games are above).");
  if (r.book) L.push(label === "THEM"
    ? `- Pre-tournament guess about them (unproven; check it against their games above): target ${r.book.target}; strong on ${r.book.strong}; push for ${r.book.push}. ${r.book.points.map((p) => `${p.b} ${p.t}`).join(" ")}`
    : `- What the pre-tournament guess (in every team's book) says about US, unproven (weak points to cover if the games confirm them, never advice to attack our own players): opponents are told to target ${r.book.target} and push for ${r.book.push}; we're strong on ${r.book.strong}.`);
  return L.join("\n");
}

/** The phase of a set, for the AI's focus. */
export function setPhase(s: Series, rows: IntelRows) {
  const md = finished(rows.drafts, s.id, "maps"), cd = finished(rows.drafts, s.id, "civs");
  const games = rows.games.filter((g) => g.series_id === s.id && g.winner).length;
  if (s.status === "done") return "over";
  if (games) return "between games";
  if (cd) return "drafts done, before game 1";
  if (md) return "map draft done, civ draft next";
  return "before the drafts";
}

/** Everything for `us` against `them` in set `s`, as plain text. */
export function factsText(s: Series, us: number, them: number, withLadder: IntelRows, size: number, fixed?: Record<string, { a: number | null; b: number | null }>) {
  // the organisers' call: the AI works from the event alone (Decade's notes, the drafts, the games, the crew's notes),
  // never the players' online ladder
  const rows: IntelRows = { ...withLadder, ladder: null };
  const usR = teamRead(us, rows, s.id, fixed), themR = teamRead(them, rows, s.id, fixed);
  const side = sideIn(s, us, fixed) ?? "a";
  const pool = draftMaps(size);
  const md = finished(rows.drafts, s.id, "maps"), cd = finished(rows.drafts, s.id, "civs");
  const L: string[] = [];
  L.push(`# ${s.code} (${s.label}), best of ${s.best_of}${size === 4 ? ", 4v4 show match" : ", 3v3"}. Brief for ${usR.name} against ${themR.name}. Phase: ${setPhase(s, rows)}. Score ${side === "a" ? s.score_a : s.score_b}–${side === "a" ? s.score_b : s.score_a}.`);
  const admin = adminMap(size);
  const kinds = pool.map((m) => `${m} (${KIND_LABEL[findMap(m)?.kind ?? "open"]})`).join(", ");
  L.push(admin
    ? `Game 1 is always ${admin} (the show match's admin map). Drafted maps: ${kinds}. The loser of each game picks the next map from the drafted ones not played yet.`
    : `No admin map: all ${pool.length} maps are drafted (${kinds}). Each team bans and picks (Bo3: 3 bans and 1 pick each; Bo5: 2 and 2), then the draft picks game 1 at random from the last two maps. The loser of each game picks the next map from the set's maps not played yet.`);
  if (md?.game1) L.push(`This set's game 1 (the draft's random pick): ${md.game1.name}.`);
  if (md) L.push(`This set's map draft: ${usR.name} picked ${picksOf(md, side).join(", ") || "-"}, banned ${bansOf(md, side).join(", ") || "-"}; ${themR.name} picked ${picksOf(md, otherSide(side)).join(", ") || "-"}, banned ${bansOf(md, otherSide(side)).join(", ") || "-"}.`);
  if (cd) L.push(`This set's civ draft: ${usR.name} has ${picksOf(cd, side).join(", ")}; ${themR.name} has ${picksOf(cd, otherSide(side)).join(", ")}. Bans: ${[...bansOf(cd, "a"), ...bansOf(cd, "b")].join(", ")}.`);
  const here = rows.games.filter((g) => g.series_id === s.id && g.winner).sort((a, b) => a.game - b.game);
  if (here.length) L.push(`Games so far: ${here.map((g) => `G${g.game} ${g.map ?? "?"} won by ${g.winner === side ? usR.name : themR.name}; ${usR.name}: ${g.civs.filter((c) => c.side === side).map((c) => `${c.player ?? "?"} ${c.civ}${c.position ? ` ${c.position}` : ""}`).join(", ")}; ${themR.name}: ${g.civs.filter((c) => c.side !== side).map((c) => `${c.player ?? "?"} ${c.civ}${c.position ? ` ${c.position}` : ""}`).join(", ")}`).join(" | ")}`);
  for (const g of here) for (const n of notesOf(rows, s.id, g.game)) L.push(`Crew note on this set's G${g.game} (won by ${g.winner === side ? usR.name : themR.name}): ${n}`);
  L.push("", teamBlock(themR, rows, "THEM"), "", teamBlock(usR, rows, "US"));
  // (map by map isn't sent: the games_on_map tool has every game on a map, for both teams and the rest)
  // the event's meta
  const allPicks: string[] = [], allBans: string[] = [];
  // the meta of this set's own competition (the tournament's, or the show match's)
  for (const x of rows.all) { const d = finished(rows.drafts, x.id, "civs"); if (d && (x.stage === "show") === (s.stage === "show")) { allPicks.push(...picksOf(d, "a"), ...picksOf(d, "b")); allBans.push(...bansOf(d, "a"), ...bansOf(d, "b")); } }
  // (the event's meta isn't in the first message: it changes with every draft anywhere and would rewrite every brief;
  // the event_meta tool has it)
  if (false && allPicks.length) L.push("", `Event meta: most picked ${tally(allPicks).slice(0, 8).map((x) => `${x.name} ×${x.n}`).join(", ")}; most banned ${tally(allBans).slice(0, 6).map((x) => `${x.name} ×${x.n}`).join(", ")}.`);
  // the tips for every pool map only matter while maps are still being drafted (after that, the next map's guide has its own)
  if (!md) L.push("", "## Map tips (pre-tournament guesses, unproven: confirm or drop them using the games played on each map)");
  for (const m of md ? [] : [...(admin ? [admin] : []), ...pool]) {
    const t = MAP_TIPS[findMap(m)?.slug ?? ""];
    if (t) L.push(`- ${m}: ${t.tips.map((x) => `${x.b} ${x.t}`).join(" ")}${t.positions ? ` Positions: ${t.positions}` : ""}`);
  }
  const sug = suggest(usR, themR, pool, cd ? [...picksOf(cd, "a"), ...picksOf(cd, "b"), ...bansOf(cd, "a"), ...bansOf(cd, "b")] : [], md ? [...picksOf(md, "a"), ...picksOf(md, "b"), ...bansOf(md, "a"), ...bansOf(md, "b")] : []);
  L.push("", `Computed hints: bans ${sug.bans.map((b) => `${b.name} (${b.why})`).join("; ") || "-"}; push ${sug.push.map((b) => `${b.name} (${b.why})`).join("; ") || "-"}; avoid ${sug.avoid.map((b) => `${b.name} (${b.why})`).join("; ") || "-"}.`);
  return { text: L.join("\n"), pool, themPlayers: themR.ladder.map((p) => p.name), usPlayers: usR.ladder.map((p) => p.name) };
}

// ---------------------------------------------------------------- the AI's answer

export type Brief = {
  headline: string;
  /** the read: the agent's report in a small markup ("## " headings, "- " bullets, **bold**), shown in the big panel */
  report?: string;
  /** the single biggest exploitable weakness, if the facts show one */
  weakness: { b: string; t: string } | null;
  keys: { b: string; t: string }[];
  bans: { civ: string; why: string }[];
  maps: { push: { map: string; why: string }[]; avoid: { map: string; why: string }[] };
  /** each of their players: the read, where they'll likely play, the civs to expect from them */
  players: { name: string; read: string; role?: "pocket" | "flank" | null; civs?: string[] }[];
  pocket: string | null;
  draft: string | null;
  /** their team panel: their event in a line, the target / strong / push chips, the crew's notes digested */
  team?: { summary: string | null; target: string | null; strong: string | null; push: string | null; saw: { label: string; text: string }[]; play?: { b: string; t: string }[] };
  /** civ combinations (2 or 3 of their civs left) they may play together next, and why to beware */
  combos?: { civs: string[]; positions: string | null; why: string }[];
  /** their civs not played yet in this set, most dangerous first */
  civsLeft?: { civ: string; threat: string; who: string | null }[];
  /** the civ draft: what beats each of their picks, and their civ habits */
  theirPicks?: { civ: string; beat: string }[];
  habits?: string[];
  /** the map draft: a line on every map in the pool */
  mapNotes?: { map: string; note: string }[];
  /** the next game's map: the plan, tips, civs that do well there */
  nextMap?: { map: string; plan: string; tips: { b: string; t: string }[]; civs: { civ: string; why: string }[] } | null;
  /** the event's meta in a line */
  meta?: string | null;
  /** the next game: the line-up we should play, and the one we expect from them */
  ourLineup?: { player: string; civ: string; position: "pocket" | "flank"; why: string }[];
  theirLineup?: { player: string; civ: string; position: "pocket" | "flank" }[];
  /** what the AI looked up with its tools (set by the server, for the screen's "looked up" line) */
  lookups?: string[];
  /** tokens per model call (set by the server, for the cost) */
  usage?: { step: string; in: number; cached: number; out: number }[];
};

export const BRIEF_PROMPT = `You are the analyst for League of Shaheens VI (LOS6), a 3v3 Age of Empires II: Definitive Edition LAN in Lahore. You write THE READ: the full scouting report one team reads in the big panel of the competitive intelligence screen in its cabin (and on its phones), before and during its set against one opponent, plus one line on each of their players and one on each civ they have left. It is the ONE place where everything comes together: the games, the drafts, the crew's notes, the pre-tournament guesses (tested against the results), the map and civ knowledge. The screen also shows counted records, so interpret numbers rather than listing them. It is rewritten after every draft and every game, so write for the phase given.

Use ONLY facts from this event: the first message holds the full history of both teams, this set so far, the pre-tournament guesses about each team, player and map, the civ sheets and the map facts. You also have TOOLS to look up anything else: any set in full, every game on a map across all teams with the crew's notes, a team's or player's whole history, a civ's numbers, a map's guide, a search through the crew's notes, head-to-heads, the event meta. Use them to get richer evidence before you write, especially:
- the next map (or the maps still open): games_on_map / map_guide for what wins there and how teams played it;
- their players: player_history when a player's habits matter;
- strats: search_notes for a strat, civ or player the crew may have written about, in any team's games;
- common opponents: team_history or head_to_head.
Make a few focused calls (usually 2 to 6, all at once when you can), then write. Never call a tool for something already in the first message.

"What the broadcast crew saw" and crew notes are eyewitness notes on a game: the strategies a team actually used (with which civ, on which map, from which position), the plays that changed the game, the mistakes. They're the best facts about HOW teams play: use them freely and specifically, name the set and game, and tie them to what's coming. A strat that worked on a map may come again there; a mistake may repeat. Small samples are weak evidence: say so instead of overclaiming.

The pre-tournament guesses (about each team, each player and each map's tips) were written BEFORE a single game was played. They are hypotheses, not facts. Test each one against what has happened here:
- the games back it up: affirm it, with the evidence ("as expected, Diabo has flanked in all 10 games");
- the games contradict it: drop it, or say plainly that it turned out wrong if that matters ("Zaryab was expected to be weak on economy, but he has out-boomed his lane in 6 of his 10 games");
- no evidence yet: use it only as a cautious lean, never as the headline or the glaring weakness, and never as certain.
The more games a team has played, the more the results outrank the guesses. Civ sheets and map facts (hunt, terrain, what a civ lacks) are game data: those are reliable.

Focus by phase:
- before the drafts / map draft: maps to push and ban, civs to ban, who to target, their likely pocket.
- civ draft: bans (only civs still free), what beats each of their picks, their civ habits.
- drafts done / between games: their likely line-up and civ combinations next game, our line-up and plan for the next map, what changed in the games so far.
- over: a short paragraph on what decided it.

CIV COMBINATIONS: a team plays its civs as a line-up (3 civs in 3v3: a pocket and two flanks), and on a given map with its positions certain duos and trios go together. The first message lists the PAIRS of their civs left that teams have played together and the past line-ups their civs left could copy (EXACT = they have every civ of it), with the crew's notes; civ_combos looks up more. Use them: "Franks + Mongols is what Karachi won with on Acropolis in M4 G2 (vs Lahore Samurai) with knights pocket and cav archers flank: Multan has both left, so beware the same". Tie in the team's own history: who of theirs played which civ, in which position, how it went, and the team bonuses that make a duo strong together.

THINK LIKE A TOP 3v3 COACH, not a stats reader. Work through this in "think" before writing the report:
1. Series state: the score, who picks the next map (the loser of each game), which maps and civs each side still has. What do THEY need, and what will they likely do next given their habits after a win or a loss?
2. Their game plan: predict their line-up for the next game (who pockets, who flanks, on which civs) and the strat they'll run on this map.
3. Our win condition: which of OUR civs left fit this map and beat what they'll bring (unit counters, what their civs lack, timings: Feudal pressure vs fast Castle vs boom), and which player of ours should play what and where.
4. Pressure points: the player or position to attack, when (Feudal, Castle, Imperial) and how.
5. The draft as a game: ban what they rely on and what beats our plan; pick for the maps left; keep a flexible civ for the last map.
Be decisive and concrete: one clear plan beats a list of options. Every claim rests on a fact (a number, a game, a note) or clear civ/map logic.

A GLARING WEAKNESS section only if the facts of this event back one (a pre-tournament guess alone is not enough).

When you're done looking things up, reply with JSON only:
{"think": "your private reasoning, 4 to 8 short lines through the coach's steps (not shown)",
 "headline": "one sentence, the single most useful thing (12 to 25 words)",
 "report": "the read, in the simple markup below, 300 to 450 words (it has to fit one panel at a size readable from a few metres)",
 "players": [{"name": "their player (exact name)", "read": "one line on what to expect from them now, 10 to 22 words"}],
 "civsLeft": [{"civ": "each civ THEY have left in this set (once the civ draft is done)", "threat": "what it does on the next map, who of theirs plays it and how it went before, what it pairs with, how to answer it: 14 to 26 words", "who": "likely player or null"}]}

The report's markup (nothing else is rendered): "## " a section heading, "- " a bullet, "**bold**" for the key words (civ, player and map names, the thing to do). Short paragraphs or bullets under each heading. Use 4 or 5 sections that fit the phase, for example: "## Glaring weakness" (only if real), "## Their game plan" (predicted line-up and the civ combinations to beware, with precedents), "## Our plan" (our line-up: player, civ, pocket or flank, and the map plan with timings), "## The draft" (in draft phases: bans and picks), "## What changed" (between games), "## Their players" (habits worth knowing), "## The maps" (in map phases). Every section should carry specific facts: names, civs, maps, games with opponent and map, numbers explained. Don't repeat the headline.

When you cite a game or set, say who it was against and on which map in brackets, unless the sentence already says so: "in M6 G3 (vs Quetta Kipchaks on Team Acropolis) they led until min 30", never just "in M6 G3".
Numbers must explain themselves: always say what was counted and where. Never "they win 5 of 7", "6/10", "×3" or "2–1" on their own; write "they've won 5 of their 7 games on Arabia", "Zaryab has played pocket in 8 of the 10 games played so far", "they've banned Franks in 3 of their 4 sets", "they lead this set 1–0".
Never attribute anything to Decade, the organisers, the team book, "the book", the map notes or the tips: no "Decade says", "the book says", "the organisers say", "per the map tips". Those points are YOUR read: state them directly. Crew notes may be cited by set and game.
Plain words, short sentences: it's read from a few metres away.`;

/** The screen never credits its sources ("the organisers say", "per the map tips", "Decade's book says"): the points stay,
 *  the attribution goes, even when the model slips. */
const SRC = String.raw`(?:decade(?:'s)?(?: (?:team )?book| notes| read| tips)?|the organi[sz]ers(?:'s?)?(?: read| notes| book| tips)?|(?:the |our )?(?:team )?book|the (?:map )?tips|the map notes)`;
const ATTR = [
  new RegExp(String.raw`\s*\(?(?:according to|per|as per|based on|as) ${SRC}\)?,?`, "gi"),
  new RegExp(String.raw`${SRC} (?:says?|said|notes?|suggests?|recommends?|calls? (?:it|them|him)|rates?|thinks?)(?: that)?,?\s*`, "gi"),
];
export function unattribute(t: string) {
  let out = t;
  for (const re of ATTR) out = out.replace(re, (m, off: number) => (off === 0 ? "" : m.startsWith(" ") ? " " : ""));
  out = out.replace(/\s{2,}/g, " ").replace(/\s+([,.;:])/g, "$1").replace(/^[,;:\s]+/, "").trim();
  return out ? out[0].toUpperCase() + out.slice(1) : out;
}

/** What the brief may name, so the answer can be checked: the set's pool, their players, their civs (all / left). */
export type BriefLimits = { pool: string[]; players: string[]; ourPlayers?: string[]; theirCivs?: string[]; theirLeft?: string[]; ourLeft?: string[]; nextMap?: string | null };

/** The AI's answer, kept only where it names real civs, maps and players. */
export function cleanBrief(raw: unknown, poolOrLimits: string[] | BriefLimits, playersArg?: string[]): Brief | null {
  const lim: BriefLimits = Array.isArray(poolOrLimits) ? { pool: poolOrLimits, players: playersArg ?? [] } : poolOrLimits;
  const { players } = lim;
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  // over the limit: cut at the last full sentence or word, never mid-word
  const str = (v: unknown, max = 400) => {
    if (typeof v !== "string" || !v.trim()) return null;
    const t = unattribute(v.trim());
    if (!t) return null;
    if (t.length <= max) return t;
    const cut = t.slice(0, max), dot = cut.lastIndexOf(". ");
    return dot > max * 0.6 ? cut.slice(0, dot + 1) : cut.slice(0, cut.lastIndexOf(" ")) + "…";
  };
  const arr = (v: unknown) => (Array.isArray(v) ? v : []).filter((x) => x && typeof x === "object") as Record<string, unknown>[];
  const headline = str(o.headline, 240);
  const report = cleanReport(o.report);
  if (!headline || !report) return null;
  return {
    headline, report, weakness: null, keys: [], bans: [], maps: { push: [], avoid: [] },
    players: arr(o.players).map((p) => ({ name: players.find((n) => lc(n) === lc(String(p.name ?? ""))) ?? "", read: str(p.read, 200) ?? "" })).filter((p) => p.name && p.read).slice(0, 4),
    pocket: null, draft: null,
    civsLeft: arr(o.civsLeft).map((x) => {
      const c = CIVS.find((k) => lc(k) === lc(String(x.civ ?? "")));
      return { civ: c && (!lim.theirLeft || lim.theirLeft.some((y) => lc(y) === lc(c))) ? c : "", threat: str(x.threat, 220) ?? "", who: players.find((n) => lc(n) === lc(String(x.who ?? ""))) ?? null };
    }).filter((x) => x.civ && x.threat).slice(0, 10),
  };
}

/** The report's markup, tidied: only "## " headings, "- " bullets and **bold** survive; no HTML; source credits removed; at
 *  most ~5,200 characters, cut at a line. */
export function cleanReport(v: unknown): string | null {
  if (typeof v !== "string" || !v.trim()) return null;
  const lines = v.replace(/\r/g, "").replace(/<[^>]*>/g, "").split("\n").map((l) => l.trimEnd())
    .map((l) => l.replace(/^#{1,6}\s+/, "## ").replace(/^\s*[*•]\s+/, "- ").replace(/^\s*\d+[.)]\s+/, "- "))
    .map((l) => {
      const m = /^(## |- )?(.*)$/.exec(l)!;
      const body = m[2].trim() ? unattribute(m[2].trim()) : "";
      return body ? `${m[1] ?? ""}${body}` : "";
    });
  const out: string[] = [];
  let n = 0;
  for (const l of lines) {
    if (!l && (!out.length || !out[out.length - 1])) continue;
    if (n + l.length > 5200) break;
    out.push(l); n += l.length + 1;
  }
  const t = out.join("\n").trim();
  return t.length >= 80 ? t : null;
}

// ---------------------------------------------------------------- the draft coach
