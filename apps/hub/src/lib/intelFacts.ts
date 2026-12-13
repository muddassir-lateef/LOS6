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
  if (r.book) L.push(`- Players: ${r.book.players}`);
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
    ? `- Organisers' read on them (Decade's team book): target ${r.book.target}; strong on ${r.book.strong}; push for ${r.book.push}. ${r.book.points.map((p) => `${p.b} ${p.t}`).join(" ")}`
    : `- What the team book tells every opponent about US (our weak points to cover, never advice to attack our own players): they're told to target ${r.book.target} and push for ${r.book.push}; we're strong on ${r.book.strong}.`);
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
  L.push("", "## Map by map (them | us)");
  for (const m of [...(admin ? [admin] : []), ...pool]) L.push(`- ${m}: THEM ${mapText(themR, m)} | US ${mapText(usR, m)}`);
  // the event's meta
  const allPicks: string[] = [], allBans: string[] = [];
  // the meta of this set's own competition (the tournament's, or the show match's)
  for (const x of rows.all) { const d = finished(rows.drafts, x.id, "civs"); if (d && (x.stage === "show") === (s.stage === "show")) { allPicks.push(...picksOf(d, "a"), ...picksOf(d, "b")); allBans.push(...bansOf(d, "a"), ...bansOf(d, "b")); } }
  if (allPicks.length) L.push("", `Event meta: most picked ${tally(allPicks).slice(0, 8).map((x) => `${x.name} ×${x.n}`).join(", ")}; most banned ${tally(allBans).slice(0, 6).map((x) => `${x.name} ×${x.n}`).join(", ")}.`);
  L.push("", "## Map tips (the organisers' team book)");
  for (const m of [...(admin ? [admin] : []), ...pool]) {
    const t = MAP_TIPS[findMap(m)?.slug ?? ""];
    if (t) L.push(`- ${m}: ${t.tips.map((x) => `${x.b} ${x.t}`).join(" ")}${t.positions ? ` Positions: ${t.positions}` : ""}`);
  }
  const sug = suggest(usR, themR, pool, cd ? [...picksOf(cd, "a"), ...picksOf(cd, "b"), ...bansOf(cd, "a"), ...bansOf(cd, "b")] : [], md ? [...picksOf(md, "a"), ...picksOf(md, "b"), ...bansOf(md, "a"), ...bansOf(md, "b")] : []);
  L.push("", `Computed hints: bans ${sug.bans.map((b) => `${b.name} (${b.why})`).join("; ") || "-"}; push ${sug.push.map((b) => `${b.name} (${b.why})`).join("; ") || "-"}; avoid ${sug.avoid.map((b) => `${b.name} (${b.why})`).join("; ") || "-"}.`);
  return { text: L.join("\n"), pool, themPlayers: themR.ladder.map((p) => p.name) };
}

// ---------------------------------------------------------------- the AI's answer

export type Brief = {
  headline: string;
  /** the single biggest exploitable weakness, if the facts show one */
  weakness: { b: string; t: string } | null;
  keys: { b: string; t: string }[];
  bans: { civ: string; why: string }[];
  maps: { push: { map: string; why: string }[]; avoid: { map: string; why: string }[] };
  players: { name: string; read: string }[];
  pocket: string | null;
  draft: string | null;
};

export const BRIEF_PROMPT = `You are the analyst for League of Shaheens VI (LOS6), a 3v3 Age of Empires II: Definitive Edition LAN in Lahore. You write the scouting brief one team reads on the screen in its cabin and on its phones, before and during its set against one opponent. The brief is updated after every draft and every game, so write for the phase given.

Use ONLY the facts given: everything comes from this event. Before a team's first set there is only the organisers' read (Decade's notes on each team and each player), the map tips and this set's drafts: build the brief on those. As the tournament goes on, their LOS6 games, drafts and the crew's notes add the evidence. Small samples are weak evidence: say so instead of overclaiming. The organisers' read and map tips are expert opinion; combine them with what has happened here.

"What the broadcast crew saw" and crew notes are eyewitness notes on a game: the strategies a team actually used (with which civ, on which map, from which position), the plays that changed the game, the mistakes. They're the best facts about HOW a team plays, so use them freely and specifically whenever there are any: name the set and game, and tie them to what's coming. A strategy they ran with a civ may come again when they have that civ or a similar one, on that map or one like it; a strat that won will likely be tried again; a mistake may repeat; a player who struggled may be targeted. One game is still one game, but a pattern across notes is strong. Be concrete: name players, civs, maps and numbers. No filler, no generic advice anyone could give.

Focus by phase:
- before the drafts: maps to push and ban, civs to ban, who to target, their likely pocket.
- map draft done: civs to ban and pick for the maps left, line-up thoughts.
- drafts done / between games: their civs left, the next map choice, what to expect from each player now, what changed in the games so far.
- over: one line on what decided it; keep the rest short.

Before writing, look hard for a GLARING WEAKNESS: something in their games, drafts, civ choices, positions, the crew's notes or the organisers' read that a smart opponent can exploit (a map they always lose or avoid, a player who always loses his flank, a strat the crew saw fail, a civ type they never answer, a predictable first ban, a narrow civ pool). Only call it glaring if the facts back it; otherwise null.

Reply with JSON only, this shape:
{"headline": "one sentence, the single most useful thing",
 "weakness": {"b": "3-6 word name of the weakness", "t": "the evidence and how to exploit it, two sentences"} or null,
 "keys": [{"b": "2-5 word lead", "t": "one or two sentences"}],            // 3 to 5
 "bans": [{"civ": "exact civ name", "why": "short reason with numbers"}],  // 0 to 3, only civs still free
 "maps": {"push": [{"map": "exact map", "why": "..."}], "avoid": [{"map": "exact map", "why": "..."}]},  // 0 to 2 each, drafted maps only
 "players": [{"name": "their player's exact name", "read": "one sentence"}], // each of their players
 "pocket": "who they'll likely put in the pocket and why, or null",
 "draft": "their draft habits in one sentence, or null"}
Plain words, short sentences, no markdown. It's read on a screen from a few metres away, so be brief: headline up to 25 words; each key, weakness and player read up to 30 words; each map or ban reason up to 18 words; pocket and draft up to 25 words.`;

/** The AI's answer, kept only where it names real civs, maps and players. */
export function cleanBrief(raw: unknown, pool: string[], players: string[]): Brief | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  // over the limit: cut at the last full sentence or word, never mid-word
  const str = (v: unknown, max = 400) => {
    if (typeof v !== "string" || !v.trim()) return null;
    const t = v.trim();
    if (t.length <= max) return t;
    const cut = t.slice(0, max), dot = cut.lastIndexOf(". ");
    return dot > max * 0.6 ? cut.slice(0, dot + 1) : cut.slice(0, cut.lastIndexOf(" ")) + "…";
  };
  const arr = (v: unknown) => (Array.isArray(v) ? v : []) as Record<string, unknown>[];
  const civ = (v: unknown) => CIVS.find((c) => lc(c) === lc(String(v ?? "")));
  const map = (v: unknown) => pool.find((m) => lc(m) === lc(String(v ?? "")));
  const maps = (o.maps ?? {}) as Record<string, unknown>;
  const headline = str(o.headline, 240);
  if (!headline) return null;
  const wk = (o.weakness ?? null) as Record<string, unknown> | null;
  return {
    headline,
    weakness: wk && str(wk.t) ? { b: str(wk.b, 70) ?? "Weak spot", t: str(wk.t, 400)! } : null,
    keys: arr(o.keys).map((k) => ({ b: str(k.b, 60) ?? "", t: str(k.t) ?? "" })).filter((k) => k.t).slice(0, 5),
    bans: arr(o.bans).map((b) => ({ civ: civ(b.civ) ?? "", why: str(b.why, 220) ?? "" })).filter((b) => b.civ).slice(0, 3),
    maps: {
      push: arr(maps.push).map((m) => ({ map: map(m.map) ?? "", why: str(m.why, 220) ?? "" })).filter((m) => m.map).slice(0, 2),
      avoid: arr(maps.avoid).map((m) => ({ map: map(m.map) ?? "", why: str(m.why, 220) ?? "" })).filter((m) => m.map).slice(0, 2),
    },
    players: arr(o.players).map((p) => ({ name: players.find((n) => lc(n) === lc(String(p.name ?? ""))) ?? "", read: str(p.read, 260) ?? "" })).filter((p) => p.name && p.read).slice(0, 4),
    pocket: str(o.pocket, 260),
    draft: str(o.draft, 300),
  };
}

// ---------------------------------------------------------------- the draft coach
