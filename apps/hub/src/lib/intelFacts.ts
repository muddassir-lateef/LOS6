// The facts behind the competitive intelligence (pages/Cabin.tsx), worked out from raw rows so the server
// (server/intel.ts, the AI brief) and the browser (the suggestions on screen) read the same thing:
//   teamRead()   one team at the event: sets, games, civs per player, drafts, pocket, habits, plus its ladder
//   suggest()    the suggestions without AI: civs to ban, maps to push or avoid, best player, likely pocket
//   factsText()  everything above for one team against its opponent in one set, as plain text for the AI
//   BRIEF_PROMPT / cleanBrief()   what the AI is asked for, and its answer checked against the real civs and maps
// No browser or React imports.

import { ADMIN_MAP, CIVS, draftMaps } from "./cmPresets";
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
export type IntelRows = { all: Series[]; games: SeriesGame[]; drafts: SeriesDraft[]; roster: Roster; ladder: LadderData | null };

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

/** One team at the event so far (sets other than `except`), and its players' ladder. */
export function teamRead(team: number, rows: IntelRows, except?: string, fixed?: Record<string, { a: number | null; b: number | null }>) {
  const info = rows.roster[team];
  const sets = rows.all.filter((s) => s.id !== except && s.status !== "upcoming" && sideIn(s, team, fixed));
  const civPicks: string[] = [], civBans: string[] = [], mapPicks: string[] = [], mapBans: string[] = [], firstCivBans: string[] = [], firstMapBans: string[] = [];
  const afterLoss: string[] = [];
  const players = new Map<string, { civs: { civ: string; won: boolean; map: string | null }[]; pocket: number; flank: number }>();
  const maps = new Map<string, { w: number; l: number }>();
  const results: { code: string; vs: number | null; won: boolean | null; score: string; games: { game: number; map: string | null; won: boolean; civs: string[] }[] }[] = [];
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
      if (g.map) { const r = maps.get(g.map) ?? { w: 0, l: 0 }; if (won) r.w++; else r.l++; maps.set(g.map, r); }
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
    results.push({ code: s.code, vs, won: s.status === "done" ? a > b : null, score: `${a}–${b}`, games: gs.map((g) => ({ game: g.game, map: g.map, won: g.winner === side, civs: g.civs.filter((x) => x.side === side).map((x) => `${x.player ?? "?"} ${x.civ}${x.position ? ` (${x.position})` : ""}`) })) });
  }
  const ladder = (info?.players ?? []).map((p) => ({ name: p.name, l: rows.ladder?.players[p.user_id] ?? null }));
  const ladderTeam = rows.ladder?.teams.find((t) => t.team === team) ?? null;
  return {
    team, name: info?.name ?? `Team ${team}`, results, maps,
    civPicks: tally(civPicks), civBans: tally(civBans), mapPicks: tally(mapPicks), mapBans: tally(mapBans),
    firstCivBans: tally(firstCivBans), firstMapBans: tally(firstMapBans), afterLoss: tally(afterLoss),
    players: [...players].map(([name, p]) => ({ name, ...p })),
    ladder, ladderTeam,
    book: TEAM_INTEL.find((t) => lc(t.team) === lc(info?.name)) ?? null,
  };
}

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
export function suggest(us: TeamRead, them: TeamRead, pool: string[], taken: string[] = [], gone: string[] = []): Suggestions {
  // civs to ban: what they've won with here, what they pick, and each player's ladder favourites
  const civ = new Map<string, { score: number; why: string[] }>();
  const bump = (c: string, n: number, why: string) => { const x = civ.get(c) ?? { score: 0, why: [] }; x.score += n; if (why && x.why.length < 2) x.why.push(why); civ.set(c, x); };
  for (const p of them.players) for (const c of p.civs) bump(c.civ, c.won ? 4 : 1.5, `${p.name} ${c.won ? "won" : "played"} it here`);
  for (const c of them.civPicks) bump(c.name, 1.5 * c.n, `drafted ×${c.n} at LOS6`);
  for (const p of them.ladder) {
    if (!p.l?.games) continue;
    for (const c of p.l.civs.slice(0, 6)) {
      if (c.n < 3) continue;
      const share = c.n / p.l.games, rate = c.k >= 3 ? c.w / c.k : 0.5;
      bump(c.name, share * 14 * (0.5 + rate), `${p.name}: ${c.n} games${c.k >= 3 ? `, ${pct(c)}% won` : ""} lately`);
    }
  }
  const bans = [...civ].filter(([c]) => !taken.includes(c)).map(([name, x]) => ({ name, why: x.why.join(" · "), score: x.score })).sort((a, b) => b.score - a.score).slice(0, 4);

  // maps: both records here, practice on it, and the book's read on their strong and weak map types
  const mapScore = pool.filter((m) => m !== ADMIN_MAP && !gone.includes(m)).map((m) => {
    const why: string[] = []; let score = 0;
    const rec = (r: TeamRead) => r.maps.get(m) ?? { w: 0, l: 0 };
    const o = rec(us), t = rec(them);
    if (o.w + o.l) { score += (o.w - o.l) * 1.5; why.push(`we're ${o.w}–${o.l} here`); }
    if (t.w + t.l) { score -= (t.w - t.l) * 1.5; why.push(`they're ${t.w}–${t.l} here`); }
    const prac = (r: TeamRead) => r.ladderTeam?.maps.find((x) => x.name === m)?.n ?? 0;
    const op = prac(us), tp = prac(them);
    if (tp >= 2) { score -= Math.min(3, tp / 2); why.push(`they've practised it together ×${tp}`); }
    if (op >= 2) { score += Math.min(3, op / 2); why.push(`we've practised it ×${op}`); }
    const kind = findMap(m)?.kind;
    const strong = lc(them.book?.strong), push = lc(them.book?.push);
    if (kind && strong.includes(kind)) { score -= 2; why.push(`${kind} maps suit them`); }
    if (strong.includes(lc(m))) { score -= 3; why.push("one of their best maps"); }
    if (kind && push.includes(kind)) { score += 2; why.push(`they're weaker on ${kind} maps`); }
    const theyBan = them.mapBans.find((x) => x.name === m)?.n ?? 0;
    if (theyBan) { score += theyBan; why.push(`they banned it ×${theyBan}`); }
    const theyPick = them.mapPicks.find((x) => x.name === m)?.n ?? 0;
    if (theyPick) { score -= theyPick; why.push(`they picked it ×${theyPick}`); }
    return { name: m, why: why.slice(0, 3).join(" · ") || "no data either way", score };
  });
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
  for (const p of r.ladder) {
    const l = p.l;
    L.push(`- ${p.name}: ${l ? `team rating ${l.tg ?? "?"}, 1v1 ${l.solo ?? "?"}; ${l.games} team games in the last ${rows.ladder?.days ?? "?"} days (${l.ranked} ranked)` : "no ladder data"}`);
    if (l?.civs.length) L.push(`  civs lately: ${l.civs.slice(0, 8).map(tallyText).join(", ")}`);
    if (l?.pool.length) L.push(`  LOS6 maps lately (ranked or practice lobbies): ${l.pool.slice(0, 8).map(tallyText).join(", ")}`);
    const here = r.players.find((x) => lc(x.name) === lc(p.name));
    if (here) L.push(`  at LOS6: pocket ${here.pocket}, flank ${here.flank}; ${here.civs.map((c) => `${c.civ} on ${c.map ?? "?"} (${c.won ? "won" : "lost"})`).join(", ")}`);
  }
  if (r.ladderTeam) L.push(`- Together lately: ${r.ladderTeam.together} team games${r.ladderTeam.togetherKnown ? ` (${r.ladderTeam.togetherWon} of ${r.ladderTeam.togetherKnown} won)` : ""}; maps: ${r.ladderTeam.maps.map(tallyText).join(", ") || "none"}`);
  if (r.results.length) {
    L.push(`- LOS6 sets: ${r.results.map((s) => `${s.code} vs ${name(s.vs)} ${s.won === null ? "live" : s.won ? "won" : "lost"} ${s.score} [${s.games.map((g) => `G${g.game} ${g.map ?? "?"} ${g.won ? "W" : "L"}: ${g.civs.join(", ")}`).join("; ")}]`).join(" | ")}`);
    const t = (l: { name: string; n: number }[]) => l.map((x) => `${x.name}${x.n > 1 ? ` ×${x.n}` : ""}`).join(", ") || "none";
    L.push(`- LOS6 drafts: civ picks ${t(r.civPicks)}; civ bans ${t(r.civBans)}; map picks ${t(r.mapPicks)}; map bans ${t(r.mapBans)}; first civ ban ${t(r.firstCivBans)}; after losing a game picked ${t(r.afterLoss)}`);
  } else L.push("- No LOS6 sets played yet.");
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
export function factsText(s: Series, us: number, them: number, rows: IntelRows, size: number, fixed?: Record<string, { a: number | null; b: number | null }>) {
  const usR = teamRead(us, rows, s.id, fixed), themR = teamRead(them, rows, s.id, fixed);
  const side = sideIn(s, us, fixed) ?? "a";
  const pool = draftMaps(size);
  const md = finished(rows.drafts, s.id, "maps"), cd = finished(rows.drafts, s.id, "civs");
  const L: string[] = [];
  L.push(`# ${s.code} (${s.label}), best of ${s.best_of}${size === 4 ? ", 4v4 show match" : ", 3v3"}. Brief for ${usR.name} against ${themR.name}. Phase: ${setPhase(s, rows)}. Score ${side === "a" ? s.score_a : s.score_b}–${side === "a" ? s.score_b : s.score_a}.`);
  L.push(`Game 1 is always ${ADMIN_MAP}. Drafted maps: ${pool.map((m) => `${m} (${KIND_LABEL[findMap(m)?.kind ?? "open"]})`).join(", ")}. The loser of each game picks the next map from the drafted ones not played yet.`);
  if (md) L.push(`This set's map draft: ${usR.name} picked ${picksOf(md, side).join(", ") || "-"}, banned ${bansOf(md, side).join(", ") || "-"}; ${themR.name} picked ${picksOf(md, otherSide(side)).join(", ") || "-"}, banned ${bansOf(md, otherSide(side)).join(", ") || "-"}.`);
  if (cd) L.push(`This set's civ draft: ${usR.name} has ${picksOf(cd, side).join(", ")}; ${themR.name} has ${picksOf(cd, otherSide(side)).join(", ")}. Bans: ${[...bansOf(cd, "a"), ...bansOf(cd, "b")].join(", ")}.`);
  const here = rows.games.filter((g) => g.series_id === s.id && g.winner).sort((a, b) => a.game - b.game);
  if (here.length) L.push(`Games so far: ${here.map((g) => `G${g.game} ${g.map ?? "?"} won by ${g.winner === side ? usR.name : themR.name}; ${usR.name}: ${g.civs.filter((c) => c.side === side).map((c) => `${c.player ?? "?"} ${c.civ}${c.position ? ` ${c.position}` : ""}`).join(", ")}; ${themR.name}: ${g.civs.filter((c) => c.side !== side).map((c) => `${c.player ?? "?"} ${c.civ}${c.position ? ` ${c.position}` : ""}`).join(", ")}`).join(" | ")}`);
  L.push("", teamBlock(themR, rows, "THEM"), "", teamBlock(usR, rows, "US"));
  // the event's meta
  const allPicks: string[] = [], allBans: string[] = [];
  for (const x of rows.all) { const d = finished(rows.drafts, x.id, "civs"); if (d && x.stage !== "show") { allPicks.push(...picksOf(d, "a"), ...picksOf(d, "b")); allBans.push(...bansOf(d, "a"), ...bansOf(d, "b")); } }
  if (allPicks.length) L.push("", `Event meta: most picked ${tally(allPicks).slice(0, 8).map((x) => `${x.name} ×${x.n}`).join(", ")}; most banned ${tally(allBans).slice(0, 6).map((x) => `${x.name} ×${x.n}`).join(", ")}.`);
  L.push("", "## Map tips (the organisers' team book)");
  for (const m of [ADMIN_MAP, ...pool]) {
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
  keys: { b: string; t: string }[];
  bans: { civ: string; why: string }[];
  maps: { push: { map: string; why: string }[]; avoid: { map: string; why: string }[] };
  players: { name: string; read: string }[];
  pocket: string | null;
  draft: string | null;
};

export const BRIEF_PROMPT = `You are the analyst for League of Shaheens VI (LOS6), a 3v3 Age of Empires II: Definitive Edition LAN in Lahore. You write the scouting brief one team reads on the screen in its cabin and on its phones, before and during its set against one opponent. The brief is updated after every draft and every game, so write for the phase given.

Use ONLY the facts given. Ladder numbers are each player's recent online team games (ranked and lobbies); LOS6 numbers are this event. Small samples are weak evidence: say so instead of overclaiming. The organisers' read and map tips are expert opinion; combine them with the numbers. Be concrete: name players, civs, maps and numbers. No filler, no generic advice anyone could give.

Focus by phase:
- before the drafts: maps to push and ban, civs to ban, who to target, their likely pocket.
- map draft done: civs to ban and pick for the maps left, line-up thoughts.
- drafts done / between games: their civs left, the next map choice, what to expect from each player now, what changed in the games so far.
- over: one line on what decided it; keep the rest short.

Reply with JSON only, this shape:
{"headline": "one sentence, the single most useful thing",
 "keys": [{"b": "2-5 word lead", "t": "one or two sentences"}],            // 3 to 5
 "bans": [{"civ": "exact civ name", "why": "short reason with numbers"}],  // 0 to 3, only civs still free
 "maps": {"push": [{"map": "exact map", "why": "..."}], "avoid": [{"map": "exact map", "why": "..."}]},  // 0 to 2 each, drafted maps only
 "players": [{"name": "their player's exact name", "read": "one sentence"}], // each of their players
 "pocket": "who they'll likely put in the pocket and why, or null",
 "draft": "their draft habits in one sentence, or null"}
Plain words, short sentences, no markdown.`;

/** The AI's answer, kept only where it names real civs, maps and players. */
export function cleanBrief(raw: unknown, pool: string[], players: string[]): Brief | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const str = (v: unknown, max = 320) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
  const arr = (v: unknown) => (Array.isArray(v) ? v : []) as Record<string, unknown>[];
  const civ = (v: unknown) => CIVS.find((c) => lc(c) === lc(String(v ?? "")));
  const map = (v: unknown) => pool.find((m) => lc(m) === lc(String(v ?? "")));
  const maps = (o.maps ?? {}) as Record<string, unknown>;
  const headline = str(o.headline, 240);
  if (!headline) return null;
  return {
    headline,
    keys: arr(o.keys).map((k) => ({ b: str(k.b, 60) ?? "", t: str(k.t) ?? "" })).filter((k) => k.t).slice(0, 5),
    bans: arr(o.bans).map((b) => ({ civ: civ(b.civ) ?? "", why: str(b.why, 160) ?? "" })).filter((b) => b.civ).slice(0, 3),
    maps: {
      push: arr(maps.push).map((m) => ({ map: map(m.map) ?? "", why: str(m.why, 160) ?? "" })).filter((m) => m.map).slice(0, 2),
      avoid: arr(maps.avoid).map((m) => ({ map: map(m.map) ?? "", why: str(m.why, 160) ?? "" })).filter((m) => m.map).slice(0, 2),
    },
    players: arr(o.players).map((p) => ({ name: players.find((n) => lc(n) === lc(String(p.name ?? ""))) ?? "", read: str(p.read, 200) ?? "" })).filter((p) => p.name && p.read).slice(0, 4),
    pocket: str(o.pocket, 200),
    draft: str(o.draft, 200),
  };
}
