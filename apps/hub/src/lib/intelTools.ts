// The competitive intelligence AI's tools (server/intel.ts): read-only look-ups over the event's own data, so the AI
// can dig past what its first message holds: any set in full, every game on a map (all teams) with the crew's notes,
// a team's or a player's whole history, a civ's numbers, a map's guide, and a search through the crew's notes.
// Every tool works on rows the server has already loaded for the brief (no extra database reads: fast, and it can't
// fail half way), and only ever sees the set's own competition (the show match and the tournament never mix).
// No browser or React imports.

import { CIVS, draftMaps } from "./cmPresets";
import type { LiveDraft } from "./draft";
import { MAP_NOTES } from "./intel";
import { finished, sameCompetition, type IntelRows } from "./intelFacts";
import { findMap, KIND_LABEL } from "./maps";
import { MAP_TIPS } from "./mapTips";
import type { Series } from "./series";
import type { SeriesGame } from "./seriesGames";
import { TEAM_INTEL } from "./teamIntel";
import { civInfo, seriesSheet } from "./teamSheets";

type Side = "a" | "b";
const lc = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();
const hostSide = (e: { side: string }): Side => (e.side === "host" ? "a" : "b");
const picks = (d: LiveDraft | null, side: Side) => (d?.entries ?? []).filter((e) => hostSide(e) === side && (e.action === "pick" || e.action === "steal")).map((e) => e.name);
const bans = (d: LiveDraft | null, side: Side) => (d?.entries ?? []).filter((e) => hostSide(e) === side && (e.action === "ban" || e.action === "snipe")).map((e) => e.name);
const MAX = 6000; // characters a tool may return (the model reads every one)
const clip = (t: string) => (t.length > MAX ? `${t.slice(0, MAX)}\n… (cut: ask a narrower question)` : t);

/** What the tools work on: the brief's rows, the set it's for, and the teams on each side of every set. */
export type ToolWorld = { rows: IntelRows; set: Series; fixed?: Record<string, { a: number | null; b: number | null }> };

function view(w: ToolWorld) {
  const same = sameCompetition(w.rows.all, w.set.id);
  const sets = w.rows.all.filter(same).sort((a, b) => a.position - b.position);
  const teamOf = (s: Series, side: Side) => (side === "a" ? s.team_a ?? w.fixed?.[s.id]?.a ?? null : s.team_b ?? w.fixed?.[s.id]?.b ?? null);
  const name = (i: number | null) => (i === null ? "TBD" : w.rows.roster[i]?.name ?? `Team ${i}`);
  const ids = new Set(sets.map((s) => s.id));
  const games = w.rows.games.filter((g) => ids.has(g.series_id) && g.winner).sort((a, b) => a.game - b.game);
  const notes = (w.rows.notes ?? []).filter((n) => ids.has(n.series_id));
  const setOf = (id: string) => sets.find((s) => s.id === id)!;
  const notesOn = (g: SeriesGame) => notes.filter((n) => n.series_id === g.series_id && n.game === g.game).map((n) => `${n.body.replace(/\s*\n\s*/g, " / ")}${n.tags.length ? ` [${n.tags.join(", ")}]` : ""}`);
  const line = (g: SeriesGame, side: Side) => g.civs.filter((c) => c.side === side).map((c) => `${c.player ?? "?"} ${c.civ}${c.position ? ` ${c.position}` : ""}`).join(", ");
  /** one game in full, from nobody's side */
  const gameText = (g: SeriesGame) => {
    const s = setOf(g.series_id), A = name(teamOf(s, "a")), B = name(teamOf(s, "b"));
    const n = notesOn(g);
    return `${s.code} G${g.game} on ${g.map ?? "?"}: ${g.winner === "a" ? A : B} won. ${A}: ${line(g, "a")} | ${B}: ${line(g, "b")}${n.length ? `\n   Crew notes: ${n.join(" // ")}` : ""}`;
  };
  const teamIndex = (q: string) => {
    const k = Object.entries(w.rows.roster).find(([, t]) => lc(t.name) === lc(q)) ?? Object.entries(w.rows.roster).find(([, t]) => lc(t.name).includes(lc(q)));
    return k ? Number(k[0]) : null;
  };
  return { sets, teamOf, name, games, notes, setOf, notesOn, line, gameText, teamIndex };
}

// ---------------------------------------------------------------- the tools

function getSeries(w: ToolWorld, code: string) {
  const v = view(w);
  const s = v.sets.find((x) => lc(x.code) === lc(code));
  if (!s) return `No set "${code}" in this competition. Sets: ${v.sets.map((x) => x.code).join(", ")}.`;
  const A = v.name(v.teamOf(s, "a")), B = v.name(v.teamOf(s, "b"));
  const md = finished(w.rows.drafts, s.id, "maps"), cd = finished(w.rows.drafts, s.id, "civs");
  const L = [`${s.code} (${s.label}), best of ${s.best_of}: ${A} vs ${B}. ${s.status === "done" ? `Finished ${s.score_a}–${s.score_b}` : s.status === "live" ? `On now, ${s.score_a}–${s.score_b}` : "Not played yet"}.`];
  if (md) L.push(`Map draft: ${A} picked ${picks(md, "a").join(", ") || "-"}, banned ${bans(md, "a").join(", ") || "-"}; ${B} picked ${picks(md, "b").join(", ") || "-"}, banned ${bans(md, "b").join(", ") || "-"}.${md.game1 ? ` Game 1 (random): ${md.game1.name}.` : ""}`);
  if (cd) L.push(`Civ draft: ${A} has ${picks(cd, "a").join(", ")}; ${B} has ${picks(cd, "b").join(", ")}. Bans ${A}: ${bans(cd, "a").join(", ") || "-"}; ${B}: ${bans(cd, "b").join(", ") || "-"}.`);
  const gs = v.games.filter((g) => g.series_id === s.id);
  L.push(...(gs.length ? gs.map((g) => `- ${v.gameText(g)}`) : ["No games with a result yet."]));
  return L.join("\n");
}

function gamesOnMap(w: ToolWorld, map: string, team?: string) {
  const v = view(w);
  const m = findMap(map)?.name ?? map;
  const t = team ? v.teamIndex(team) : null;
  if (team && t === null) return `No team "${team}".`;
  const gs = v.games.filter((g) => lc(g.map) === lc(m) && (t === null || [v.teamOf(v.setOf(g.series_id), "a"), v.teamOf(v.setOf(g.series_id), "b")].includes(t)));
  if (!gs.length) return `No finished games on ${m}${team ? ` with ${v.name(t)}` : ""} yet.`;
  const civ = new Map<string, { w: number; g: number; pos: string[] }>();
  for (const g of gs) for (const c of g.civs) { const r = civ.get(c.civ) ?? { w: 0, g: 0, pos: [] }; r.g++; if (c.side === g.winner) r.w++; if (c.position) r.pos.push(c.position); civ.set(c.civ, r); }
  const top = [...civ].sort((a, b) => b[1].w - a[1].w || a[1].g - b[1].g).slice(0, 10).map(([c, r]) => `${c} ${r.w}/${r.g}`).join(", ");
  return clip([`${gs.length} game${gs.length === 1 ? "" : "s"} on ${m}${team ? ` with ${v.name(t)}` : " (every team)"}. Civs (wins/games): ${top}.`, ...gs.map((g) => `- ${v.gameText(g)}`)].join("\n"));
}

function teamHistory(w: ToolWorld, team: string) {
  const v = view(w);
  const t = v.teamIndex(team);
  if (t === null) return `No team "${team}". Teams: ${Object.values(w.rows.roster).map((x) => x.name).join(", ")}.`;
  const mine = v.sets.filter((s) => s.status !== "upcoming" && (v.teamOf(s, "a") === t || v.teamOf(s, "b") === t));
  const book = TEAM_INTEL.find((b) => lc(b.team) === lc(v.name(t)));
  const L = [`${v.name(t)}: ${w.rows.roster[t]?.players.map((p) => p.name).join(", ") ?? "?"}.`];
  if (book) L.push(`Pre-tournament guess (unproven; test it against the sets below): ${book.players} Target ${book.target}; strong on ${book.strong}; push for ${book.push}. ${book.points.map((p) => `${p.b} ${p.t}`).join(" ")}`);
  if (!mine.length) L.push("No sets played yet.");
  for (const s of mine) L.push(getSeries(w, s.code));
  return clip(L.join("\n\n"));
}

function playerHistory(w: ToolWorld, player: string) {
  const v = view(w);
  const rows = v.games.flatMap((g) => g.civs.filter((c) => lc(c.player) === lc(player) || lc(c.player).includes(lc(player))).map((c) => ({ g, c })));
  if (!rows.length) return `No games found for "${player}" in this competition.`;
  const who = rows[0].c.player;
  const won = rows.filter(({ g, c }) => g.winner === c.side).length;
  const pos = { pocket: rows.filter((r) => r.c.position === "pocket").length, flank: rows.filter((r) => r.c.position === "flank").length };
  const mention = v.notes.filter((n) => lc(n.body).includes(lc(who)));
  return clip([`${who}: ${rows.length} games, won ${won}; pocket ${pos.pocket}, flank ${pos.flank}.`,
    ...rows.map(({ g, c }) => `- ${v.setOf(g.series_id).code} G${g.game} ${g.map ?? "?"}: ${c.civ} ${c.position ?? ""} (${g.winner === c.side ? "won" : "lost"})`),
    ...(mention.length ? ["Crew notes naming them:", ...mention.map((n) => `- ${v.setOf(n.series_id).code} G${n.game}: ${n.body}`)] : [])].join("\n"));
}

function civStats(w: ToolWorld, civName: string) {
  const v = view(w);
  const civ = CIVS.find((c) => lc(c) === lc(civName));
  if (!civ) return `No civ "${civName}".`;
  const i = civInfo(civ);
  let picked = 0, banned = 0;
  const by = new Map<string, number>(), banBy = new Map<string, number>();
  for (const s of v.sets) {
    const cd = finished(w.rows.drafts, s.id, "civs");
    for (const side of ["a", "b"] as Side[]) {
      if (picks(cd, side).includes(civ)) { picked++; by.set(v.name(v.teamOf(s, side)), (by.get(v.name(v.teamOf(s, side))) ?? 0) + 1); }
      if (bans(cd, side).includes(civ)) { banned++; banBy.set(v.name(v.teamOf(s, side)), (banBy.get(v.name(v.teamOf(s, side))) ?? 0) + 1); }
    }
  }
  const plays = v.games.flatMap((g) => g.civs.filter((c) => c.civ === civ).map((c) => ({ g, c })));
  const mention = v.notes.filter((n) => lc(n.body).includes(lc(civ)));
  return clip([
    i ? `${civ}: ${i.type}. Bonuses: ${i.bonuses.join("; ")}. Unique: ${i.units}. Techs: ${i.techs.join("; ")}. Team bonus: ${i.team}. Lacks: ${i.lacks.join(", ")}.` : civ,
    `At this event: picked ${picked}×${by.size ? ` (${[...by].map(([t, n]) => `${t} ${n}`).join(", ")})` : ""}, banned ${banned}×${banBy.size ? ` (${[...banBy].map(([t, n]) => `${t} ${n}`).join(", ")})` : ""}; played ${plays.length} games, won ${plays.filter(({ g, c }) => g.winner === c.side).length}.`,
    ...plays.map(({ g, c }) => `- ${v.setOf(g.series_id).code} G${g.game} ${g.map ?? "?"}: ${c.player ?? "?"} ${c.position ?? ""} for ${v.name(v.teamOf(v.setOf(g.series_id), c.side))} (${g.winner === c.side ? "won" : "lost"})`),
    ...(mention.length ? ["Crew notes naming it:", ...mention.map((n) => `- ${v.setOf(n.series_id).code} G${n.game}: ${n.body}`)] : []),
  ].join("\n"));
}

/** A map's guide: what it is, its script's hunt and variations, the organisers' tips, and the event's games there. */
export function mapGuide(w: ToolWorld | null, map: string) {
  const m = findMap(map);
  if (!m) return `No map "${map}". The pool: ${draftMaps(3).join(", ")}.`;
  const tips = MAP_TIPS[m.slug];
  const L = [`${m.name} (${KIND_LABEL[m.kind]}): ${m.hook} ${m.facts.join(". ")}.`];
  const script = MAP_NOTES[m.name];
  if (script?.length) L.push(`From its LOS6 script: ${script.join("; ")}.`);
  if (tips) L.push(`Pre-tournament tips (unproven: check them against the games below): ${tips.tips.map((t) => `${t.b} ${t.t}`).join(" ")}${tips.positions ? ` Positions: ${tips.positions}` : ""}`);
  if (w) L.push(gamesOnMap(w, m.name));
  return clip(L.join("\n"));
}

function searchNotes(w: ToolWorld, query: string) {
  const v = view(w);
  const words = lc(query).split(/[^a-z0-9]+/).filter((x) => x.length > 2);
  if (!words.length) return "Give a word or two to look for (a strat, a player, a civ, a map).";
  const hits = v.notes.map((n) => {
    const s = v.setOf(n.series_id), g = v.games.find((x) => x.series_id === n.series_id && x.game === n.game);
    const hay = lc(`${n.body} ${n.tags.join(" ")} ${g?.map ?? ""} ${g?.civs.map((c) => `${c.civ} ${c.player}`).join(" ") ?? ""} ${v.name(v.teamOf(s, "a"))} ${v.name(v.teamOf(s, "b"))}`);
    return { n, s, g, score: words.filter((x) => hay.includes(x)).length };
  }).filter((h) => h.score > 0).sort((a, b) => b.score - a.score).slice(0, 25);
  if (!hits.length) return `No crew notes match "${query}".`;
  return clip(hits.map((h) => `- ${h.s.code} G${h.n.game}${h.g ? ` on ${h.g.map} (won by ${v.name(v.teamOf(h.s, h.g.winner as Side))})` : ""}: ${h.n.body}${h.n.tags.length ? ` [${h.n.tags.join(", ")}]` : ""}`).join("\n"));
}

function headToHead(w: ToolWorld, a: string, b: string) {
  const v = view(w);
  const ta = v.teamIndex(a), tb = v.teamIndex(b);
  if (ta === null || tb === null) return "Name two teams.";
  const sets = v.sets.filter((s) => s.status !== "upcoming" && [v.teamOf(s, "a"), v.teamOf(s, "b")].includes(ta) && [v.teamOf(s, "a"), v.teamOf(s, "b")].includes(tb));
  if (!sets.length) return `${v.name(ta)} and ${v.name(tb)} haven't met yet in this competition.`;
  return clip(sets.map((s) => getSeries(w, s.code)).join("\n\n"));
}

function eventMeta(w: ToolWorld) {
  const v = view(w);
  const tally = (l: string[]) => { const m = new Map<string, number>(); for (const x of l) m.set(x, (m.get(x) ?? 0) + 1); return [...m].sort((x, y) => y[1] - x[1]); };
  const p: string[] = [], b: string[] = [], mp: string[] = [], mb: string[] = [];
  for (const s of v.sets) {
    const cd = finished(w.rows.drafts, s.id, "civs"), md = finished(w.rows.drafts, s.id, "maps");
    p.push(...picks(cd, "a"), ...picks(cd, "b")); b.push(...bans(cd, "a"), ...bans(cd, "b"));
    mp.push(...picks(md, "a"), ...picks(md, "b")); mb.push(...bans(md, "a"), ...bans(md, "b"));
  }
  const civ = new Map<string, { w: number; g: number }>();
  for (const g of v.games) for (const c of g.civs) { const r = civ.get(c.civ) ?? { w: 0, g: 0 }; r.g++; if (c.side === g.winner) r.w++; civ.set(c.civ, r); }
  const maps = new Map<string, number>(); for (const g of v.games) maps.set(g.map ?? "?", (maps.get(g.map ?? "?") ?? 0) + 1);
  const fmt = (l: [string, number][], n = 12) => l.slice(0, n).map(([x, k]) => `${x} ${k}`).join(", ") || "-";
  return [`${v.sets.filter((s) => s.status === "done").length} sets finished, ${v.games.length} games.`,
    `Civ picks: ${fmt(tally(p))}.`, `Civ bans: ${fmt(tally(b))}.`, `Map picks: ${fmt(tally(mp))}.`, `Map bans: ${fmt(tally(mb))}.`,
    `Games per map: ${fmt([...maps].sort((x, y) => y[1] - x[1]))}.`,
    `Best civs (wins/games, 2+ games): ${[...civ].filter(([, r]) => r.g >= 2).sort((x, y) => y[1].w / y[1].g - x[1].w / x[1].g).slice(0, 12).map(([c, r]) => `${c} ${r.w}/${r.g}`).join(", ") || "-"}.`].join("\n");
}

/**
 * Civ combinations: every past team line-up (one side's civs in one game) that overlaps `pool`, best matches first,
 * with the team, map, positions, result and the crew's notes. "Exact": every civ of it is in the pool, so a team with
 * that pool could replay it. Optionally only games on `map` (or those first).
 */
function combos(w: ToolWorld, pool: string[], opts: { map?: string | null; min?: number; limit?: number; exclude?: string } = {}) {
  const v = view(w);
  const P = new Set(pool.map(lc));
  const rows = v.games.flatMap((g) => (["a", "b"] as Side[]).map((side) => {
    const civs = g.civs.filter((c) => c.side === side);
    const hit = civs.filter((c) => P.has(lc(c.civ))).length;
    return { g, side, civs, hit, exact: hit === civs.length && civs.length > 0, onMap: !!opts.map && lc(g.map) === lc(opts.map) };
  })).filter((r) => r.hit >= (opts.min ?? 2) && (!opts.exclude || v.setOf(r.g.series_id).id !== opts.exclude));
  rows.sort((a, b) => Number(b.onMap) - Number(a.onMap) || Number(b.exact) - Number(a.exact) || b.hit - a.hit);
  return rows.slice(0, opts.limit ?? 14).map((r) => {
    const s = v.setOf(r.g.series_id), team = v.name(v.teamOf(s, r.side)), n = v.notesOn(r.g);
    return `- ${r.exact ? "EXACT" : `${r.hit} of ${r.civs.length}`}: ${r.civs.map((c) => `${c.civ} (${c.player ?? "?"} ${c.position ?? ""})`).join(" + ")}, played by ${team} in ${s.code} G${r.g.game} on ${r.g.map ?? "?"}, ${r.g.winner === r.side ? "won" : "lost"}${n.length ? `. Crew notes: ${n.join(" // ")}` : ""}`;
  });
}

/**
 * Civ pairs: every two civs of `pool` that one side has played together in a game, how often, how often they won, the
 * positions they were in (pocket + flank, flank + flank) and where. A duo can be the real pattern even when the third
 * civ changes.
 */
function pairs(w: ToolWorld, pool: string[], opts: { map?: string | null; limit?: number } = {}) {
  const v = view(w);
  const P = new Set(pool.map(lc));
  const m = new Map<string, { civs: [string, string]; n: number; won: number; onMap: number; pos: Map<string, number>; where: string[] }>();
  for (const g of v.games) for (const side of ["a", "b"] as Side[]) {
    const civs = g.civs.filter((c) => c.side === side && P.has(lc(c.civ)));
    for (let i = 0; i < civs.length; i++) for (let j = i + 1; j < civs.length; j++) {
      const [x, y] = [civs[i], civs[j]].sort((p, q) => p.civ.localeCompare(q.civ));
      const k = `${x.civ}+${y.civ}`;
      const r = m.get(k) ?? { civs: [x.civ, y.civ] as [string, string], n: 0, won: 0, onMap: 0, pos: new Map<string, number>(), where: [] as string[] };
      r.n++; if (g.winner === side) r.won++; if (opts.map && lc(g.map) === lc(opts.map)) r.onMap++;
      const pk = `${x.civ} ${x.position ?? "?"} + ${y.civ} ${y.position ?? "?"}`; r.pos.set(pk, (r.pos.get(pk) ?? 0) + 1);
      const s = v.setOf(g.series_id);
      r.where.push(`${v.name(v.teamOf(s, side))} ${s.code} G${g.game} ${g.map ?? "?"} (${g.winner === side ? "won" : "lost"})`);
      m.set(k, r);
    }
  }
  return [...m.values()].sort((a, b) => b.onMap - a.onMap || b.n - a.n || b.won - a.won).slice(0, opts.limit ?? 10)
    .map((r) => `- ${r.civs.join(" + ")}: played together in ${r.n} game${r.n === 1 ? "" : "s"}, won ${r.won}${r.onMap ? `, ${r.onMap} of them on ${opts.map}` : ""}; as ${[...r.pos].map(([k, n]) => `${k}${n > 1 ? ` (${n} times)` : ""}`).join(", ")}; ${r.where.slice(0, 4).join("; ")}`);
}

function civCombos(w: ToolWorld, civs: string[], map?: string) {
  const list = civs.map((c) => CIVS.find((x) => lc(x) === lc(c))).filter((c): c is string => !!c);
  if (list.length < 2) return "Give at least two civ names.";
  const r = combos(w, list, { map: map ?? null, min: 2, limit: 16 });
  const pr = pairs(w, list, { map: map ?? null, limit: 10 });
  if (!r.length) return `No team has played 2 or more of ${list.join(", ")} together yet.`;
  return clip([`Pairs from ${list.join(", ")} that teams have played together:`, ...pr, "", `Whole past line-ups sharing 2+ of them${map ? ` (games on ${map} first)` : ""}:`, ...r].join("\n"));
}

// ---------------------------------------------------------------- for the model

const fn = (name: string, description: string, properties: Record<string, { type: string; description: string; enum?: string[] }>, required: string[]) =>
  ({ type: "function" as const, function: { name, description, parameters: { type: "object", properties, required } } });

/** The tool definitions (OpenAI / Fireworks format). */
export const INTEL_TOOLS = [
  fn("get_series", "One set in full: teams, score, both drafts, every game's line-ups (player, civ, flank/pocket), winners and the crew's notes.", { code: { type: "string", description: "The set's code, e.g. M4, GF" } }, ["code"]),
  fn("games_on_map", "Every finished game on one map in this competition, all teams (or one team), with line-ups, winners, crew notes and which civs win there. Best for a map's strat guide.", { map: { type: "string", description: "Map name" }, team: { type: "string", description: "Optional: only this team's games" } }, ["map"]),
  fn("team_history", "Any team's whole event: the pre-tournament guess about them (unproven) and every set they played in full.", { team: { type: "string", description: "Team name" } }, ["team"]),
  fn("player_history", "Every game one player played: civ, map, flank/pocket, result, and crew notes that name them.", { player: { type: "string", description: "Player name" } }, ["player"]),
  fn("civ_stats", "A civ: its bonuses, unique units and techs, team bonus and what it lacks, then its picks, bans, games and wins at the event, who played it, and crew notes naming it.", { civ: { type: "string", description: "Civ name" } }, ["civ"]),
  fn("map_guide", "A map: what it's like, its LOS6 script's hunt and variations, the pre-tournament tips and positions (unproven guesses), and every game played on it here with notes.", { map: { type: "string", description: "Map name" } }, ["map"]),
  fn("search_notes", "Search the crew's notes on every finished game (words in the note, its tags, map, civs, players, teams): find a strat, a player's habit or a civ's use.", { query: { type: "string", description: "Words to look for, e.g. 'drush', 'Zaryab', 'fast castle knights'" } }, ["query"]),
  fn("civ_combos", "Civ combinations from the civs you give: the PAIRS any team has played together (how often, won, positions, where) and whole past line-ups sharing 2+ of them (EXACT = the whole line-up is in your list), with team, map, positions, result and crew notes. Use it to spot a duo or trio a team might copy, or one they've played before.", { civs: { type: "string", description: "Civ names, comma separated (e.g. their civs left)" }, map: { type: "string", description: "Optional: put games on this map first" } }, ["civs"]),
  fn("head_to_head", "Every set two teams have played against each other in full.", { a: { type: "string", description: "Team name" }, b: { type: "string", description: "Team name" } }, ["a", "b"]),
  fn("event_meta", "The whole competition so far: civ and map picks and bans, games per map, the best civs.", {}, []),
];

/** Runs one tool call by name; never throws (a bad call comes back as text the model can read and correct). */
export function runIntelTool(w: ToolWorld, name: string, rawArgs: string): string {
  let a: Record<string, unknown> = {};
  try { a = rawArgs ? JSON.parse(rawArgs) : {}; } catch { return "The arguments weren't valid JSON."; }
  const s = (k: string) => String(a[k] ?? "").slice(0, 120);
  try {
    switch (name) {
      case "get_series": return getSeries(w, s("code"));
      case "games_on_map": return gamesOnMap(w, s("map"), a.team ? s("team") : undefined);
      case "team_history": return teamHistory(w, s("team"));
      case "player_history": return playerHistory(w, s("player"));
      case "civ_stats": return civStats(w, s("civ"));
      case "map_guide": return mapGuide(w, s("map"));
      case "search_notes": return searchNotes(w, s("query"));
      case "head_to_head": return headToHead(w, s("a"), s("b"));
      case "civ_combos": return civCombos(w, String(a.civs ?? "").slice(0, 400).split(/\s*,\s*/), a.map ? s("map") : undefined);
      case "event_meta": return eventMeta(w);
      default: return `No tool "${name}".`;
    }
  } catch (e) {
    return `That look-up failed: ${(e as Error).message}`;
  }
}

/** Civ sheets for a list of civs (the civs in this set), one line each, for the brief's first message. */
export const civSheets = (civs: string[]) => [...new Set(civs)].map((c) => {
  const i = civInfo(c);
  return i ? `- ${c}: ${i.type.replace(/ civilization$/i, "")}. ${i.bonuses.slice(0, 2).join("; ")}. Unique ${i.units}. Team bonus: ${i.team}. Lacks ${i.lacks.slice(0, 6).join(", ")}.` : `- ${c}`;
}).join("\n");

/**
 * This set right now, from `side`'s point of view, for the brief's first message: each team's civs (left / played),
 * the maps still open with their guides, the next map with its full guide, the map pick, the civ sheets. Also what the
 * answer may name (cleanBrief's limits).
 */
export function setDetails(w: ToolWorld, side: Side) {
  const s = w.set;
  const md = w.rows.drafts.find((d) => d.series_id === s.id && d.kind === "maps" && !d.practice && !d.voided_at)?.result as LiveDraft | null ?? null;
  const cd = w.rows.drafts.find((d) => d.series_id === s.id && d.kind === "civs" && !d.practice && !d.voided_at)?.result as LiveDraft | null ?? null;
  const sh = seriesSheet(s, side, md, cd, w.rows.games);
  const L: string[] = ["## This set right now"];
  const fmt = (l: typeof sh.ours) => l.map((c) => `${c.civ}${c.game ? ` (played G${c.game}${c.player ? ` by ${c.player}` : ""}${c.position ? ` ${c.position}` : ""}, ${c.won ? "won" : "lost"})` : ""}`).join(", ") || "-";
  if (cd) L.push(`Our civs: ${fmt(sh.ours)}.`, `Their civs: ${fmt(sh.theirs)}.`);
  if (cd && !cd.done) L.push(`The civ draft is running: ${cd.entries.length} of ${cd.turns.length} turns done. Civs still free: ${CIVS.filter((c) => !cd.entries.some((e) => e.name === c)).join(", ")}.`);
  if (md && !md.done) L.push(`The map draft is running: ${md.entries.length} of ${md.turns.length} turns done.`);
  const open = md ? draftMaps(s.stage === "show" ? 4 : 3).filter((m) => !md.entries.some((e) => e.name === m)) : draftMaps(s.stage === "show" ? 4 : 3);
  if (sh.mapDraft !== "done") L.push("", "## The maps still open", ...open.map((m) => `- ${mapGuide(null, m).split("\n").slice(0, 3).join(" ")}`));
  if (sh.pick) L.push(`Game ${sh.pick.game}: ${sh.pick.side === side ? "WE pick" : "THEY pick"} the map from ${sh.pick.options.join(", ")}.`, ...sh.pick.options.map((m) => `- ${mapGuide(null, m).split("\n").slice(0, 3).join(" ")}`));
  if (sh.nextMap && sh.civDraft === "done") L.push("", `## The next map: game ${sh.nextGame} on ${sh.nextMap}`, mapGuide(w, sh.nextMap));
  const civs = [...sh.ours, ...sh.theirs].map((c) => c.civ);
  if (civs.length) L.push("", "## Civ sheets (this set's civs)", civSheets(civs));
  const left = sh.theirs.filter((c) => !c.game).map((c) => c.civ);
  const ourLeft = sh.ours.filter((c) => !c.game).map((c) => c.civ);
  if (left.length >= 2) {
    const theirs = combos(w, left, { map: sh.nextMap, min: 2, limit: 8 });
    const duo = pairs(w, left, { map: sh.nextMap, limit: 6 });
    if (duo.length) L.push("", "## Civ pairs from THEIR civs left that teams have played together (any team; a duo can matter even when the third civ changes)", ...duo);
    if (theirs.length) L.push("", `## Civ combinations: past line-ups that THEIR civs left could copy or echo (EXACT = all of it is in their pool; ${sh.nextMap ? `games on ${sh.nextMap} first` : "best matches first"})`, ...theirs);
    const ours = combos(w, ourLeft, { map: sh.nextMap, min: 2, limit: 4 });
    if (ours.length) L.push("", "## Past line-ups OUR civs left could copy", ...ours);
  }
  return {
    text: L.join("\n"),
    theirCivs: sh.theirs.map((c) => c.civ), theirLeft: left, ourLeft: sh.ours.filter((c) => !c.game).map((c) => c.civ),
    nextMap: sh.civDraft === "done" ? sh.nextMap : null,
  };
}
