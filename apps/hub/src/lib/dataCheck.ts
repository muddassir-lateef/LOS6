// Data check before the show: things that would look wrong on stream. Teams without a name,
// colour, crest or three players; the same player in two teams; series without teams, odd best-of,
// a repeated code; game-log civs or maps the app doesn't know (no picture); and (on request) every
// civ, map and crest picture actually loading. Shown in Setup, as one line of the Ready check,
// and to Copilot (data.check).

import { CIVS, civEmblem, civPortrait } from "./cmPresets";
import { findMap, mapIcon, MAP_POOL, SHOW_ONLY_MAPS } from "./maps";
import type { PublishedTeam } from "./publishedTeams";
import type { Series } from "./series";
import type { SeriesGame } from "./seriesGames";
import { teamLogo } from "./teamLogos";

export type Issue = { level: "warn" | "bad"; text: string; fix: string };
const PLAYERS = 3;

/** The quick checks (no network). teams = the published teams (null = not published yet). */
export function checkData(d: { teams: PublishedTeam[] | null; series: Series[]; games: SeriesGame[] }): Issue[] {
  const out: Issue[] = [];
  const teams = d.teams ?? [];
  if (!teams.length) out.push({ level: "bad", text: "No teams published", fix: "Teams → Publish." });
  const seen = new Map<string, string>();
  teams.forEach((t, i) => {
    const name = t.name?.trim();
    if (!name || /^team \d+$/i.test(name)) out.push({ level: "bad", text: `Team ${i + 1} has no real name`, fix: "Teams → give it its name." });
    if (!t.color || !/^#[0-9a-f]{6}$/i.test(t.color)) out.push({ level: "warn", text: `${name || `Team ${i + 1}`} has no colour`, fix: "Teams → pick its colour (scoreboard, crests, frames use it)." });
    if (name && !teamLogo(name)) out.push({ level: "warn", text: `${name} has no crest`, fix: "Name it after its city (e.g. “Lahore …”) so its crest shows, or ask for a crest." });
    if (t.players.length !== PLAYERS) out.push({ level: t.players.length ? "warn" : "bad", text: `${name || `Team ${i + 1}`} has ${t.players.length} player${t.players.length === 1 ? "" : "s"}`, fix: `Teams → ${PLAYERS} players per team.` });
    for (const p of t.players) {
      if (!p.name?.trim()) out.push({ level: "bad", text: `A player in ${name} has no name`, fix: "Give them a Known as name in Teams → People." });
      const k = p.name.trim().toLowerCase();
      if (seen.has(k) && seen.get(k) !== name) out.push({ level: "bad", text: `${p.name} is in ${seen.get(k)} and ${name}`, fix: "Teams → keep them in one team." });
      seen.set(k, name);
    }
  });
  const codes = new Map<string, number>();
  for (const s of d.series) {
    codes.set(s.code, (codes.get(s.code) ?? 0) + 1);
    if (![1, 3, 5, 7].includes(s.best_of)) out.push({ level: "bad", text: `${s.code} is a Bo${s.best_of}`, fix: "Best of must be 1, 3, 5 or 7." });
    if (s.status !== "done" && s.stage !== "final" && s.team_a === null && s.team_b === null && !s.seed_a && !s.seed_b) out.push({ level: "warn", text: `${s.code} has no teams yet`, fix: "Live → Match → pick its two teams." });
    if (s.team_a !== null && s.team_a === s.team_b) out.push({ level: "bad", text: `${s.code} has the same team on both sides`, fix: "Live → Match → fix its teams." });
  }
  for (const [c, n] of codes) if (n > 1) out.push({ level: "bad", text: `${n} series use the code ${c}`, fix: "Each series needs its own code." });
  const civs = new Set(CIVS.map((c) => c.toLowerCase()));
  for (const g of d.games) {
    const s = d.series.find((x) => x.id === g.series_id)?.code ?? "?";
    for (const c of g.civs) if (c.civ && !civs.has(c.civ.toLowerCase())) out.push({ level: "warn", text: `${s} game ${g.game}: “${c.civ}” isn't a civ the app knows (no picture)`, fix: "Open the game in the Game log and pick the civ from the list." });
    if (g.map && !findMap(g.map)) out.push({ level: "warn", text: `${s} game ${g.game}: map “${g.map}” isn't in the pool (no picture)`, fix: "Pick the map from the list in the Game log." });
  }
  return out;
}

/** Loads every civ, map and crest picture; returns the ones that don't load. */
export async function checkImages(teams: PublishedTeam[]): Promise<Issue[]> {
  const urls = [
    ...CIVS.flatMap((c) => [{ url: civEmblem(c), what: `${c} emblem` }, { url: civPortrait(c), what: `${c} portrait` }]),
    ...[...MAP_POOL, ...SHOW_ONLY_MAPS].map((m) => ({ url: mapIcon(m.slug), what: `${m.name} map picture` })),
    ...teams.map((t) => ({ url: teamLogo(t.name) ?? "", what: `${t.name} crest` })).filter((x) => x.url),
  ];
  const load = (u: string) => new Promise<boolean>((res) => {
    const img = new Image();
    const t = setTimeout(() => res(false), 8000);
    img.onload = () => { clearTimeout(t); res(img.naturalWidth > 0); };
    img.onerror = () => { clearTimeout(t); res(false); };
    img.src = u;
  });
  const results = await Promise.all(urls.map(async (x) => ({ ...x, ok: await load(x.url) })));
  return results.filter((r) => !r.ok).map((r) => ({ level: "warn" as const, text: `Picture missing: ${r.what}`, fix: `${r.url} doesn't load: ask for it to be added.` }));
}

export const issuesText = (l: Issue[]) => (l.length ? l.map((i) => `${i.level === "bad" ? "PROBLEM" : "check"}: ${i.text}. ${i.fix}`).join("\n") : "No problems found.");
