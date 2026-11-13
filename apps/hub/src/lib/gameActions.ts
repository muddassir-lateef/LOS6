// Copilot's game log tool: "game 2 on Lombardia, Lions won, they played Huns, Mayans,
// Byzantines". Recording a game changes the score, so it's sensitive: the person sees
// the whole result in plain words and presses Allow first. There's no delete.

import type { BroadcastAction } from "./actions";
import { ADMIN_MAP, CIVS } from "./cmPresets";
import { MAP_POOL } from "./maps";
import type { PublishedTeam } from "./publishedTeams";
import { sideName, sideTeam, type Series } from "./series";
import { saveGame, tally, type GameCiv, type Position, type SeriesGame, type Side } from "./seriesGames";
import type { useHubState } from "./state";

type Hub = ReturnType<typeof useHubState>;
const norm = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]/g, "");

function findCiv(raw: string) {
  const q = norm(raw);
  return CIVS.find((c) => norm(c) === q) ?? CIVS.find((c) => norm(c).startsWith(q) && q.length >= 3) ?? null;
}
function findMapName(raw: string) {
  const q = norm(raw);
  return MAP_POOL.find((m) => norm(m.name) === q || norm(m.slug) === q)?.name ?? MAP_POOL.find((m) => norm(m.name).startsWith(q) && q.length >= 3)?.name ?? null;
}

/** "Franks (Ali, pocket), Britons, Mongols (flank)" → civs with optional player and position. */
function parseCivs(raw: unknown, side: Side, roster: string[]): GameCiv[] {
  const text = String(raw ?? "").trim();
  if (!text) return [];
  const items = text.match(/[^,(]+(\([^)]*\))?/g)?.map((x) => x.trim()).filter(Boolean) ?? [];
  if (items.length > 4) throw new Error(`Team ${side.toUpperCase()}: at most 4 civs.`);
  return items.map((item) => {
    const m = /^([^(]+?)\s*(?:\(([^)]*)\))?$/.exec(item)!;
    const civ = findCiv(m[1]);
    if (!civ) throw new Error(`“${m[1].trim()}” isn’t a civ name.`);
    let player: string | null = null;
    let position: Position | null = null;
    for (const tok of (m[2] ?? "").split(/[,/;]|\s+-\s+/).map((t) => t.trim()).filter(Boolean)) {
      if (/^(flank|pocket)$/i.test(tok)) position = tok.toLowerCase() as Position;
      else player = roster.find((p) => norm(p) === norm(tok)) ?? roster.find((p) => norm(p).startsWith(norm(tok))) ?? tok.slice(0, 40);
    }
    return { side, civ, player, position };
  });
}

const civText = (c: GameCiv) => c.civ + (c.player || c.position ? ` (${[c.player, c.position].filter(Boolean).join(", ")})` : "");

export function gameActions(ctx: { hub: Hub; series: Series[]; teams: PublishedTeam[]; games: SeriesGame[] }): BroadcastAction[] {
  const { hub, series, teams, games } = ctx;
  const findSeries = (code: unknown) => {
    const c = String(code ?? "").trim().toLowerCase();
    const s = c ? series.find((x) => x.code.toLowerCase() === c || x.label.toLowerCase() === c || x.label.toLowerCase() === `match ${c.replace(/^m/, "")}`)
      : series.find((x) => x.status === "live");
    if (!s) throw new Error(c ? `No series “${code}”. Use a code like M3 or GF.` : "No series is on air: say which one (e.g. M3).");
    return s;
  };

  /** Works out the full record from the arguments (merged with what's saved), without saving. */
  const plan = (a: Record<string, unknown>) => {
    const s = findSeries(a.series);
    const names = { a: sideName(s, "a", series, teams), b: sideName(s, "b", series, teams) };
    const roster = (side: Side) => { const i = sideTeam(s, side, series, teams.length); return i === null ? [] : teams[i]?.players.map((p) => p.name) ?? []; };
    const n = Number(a.game);
    if (!Number.isInteger(n) || n < 1 || n > s.best_of) throw new Error(`${s.label} is a Bo${s.best_of}: the game must be 1 to ${s.best_of}.`);
    const prev = games.find((g) => g.series_id === s.id && g.game === n) ?? null;

    let map = prev?.map ?? (n === 1 ? ADMIN_MAP : null);
    if (a.map !== undefined && a.map !== "") {
      map = findMapName(String(a.map));
      if (!map) throw new Error(`“${a.map}” isn’t a map in the pool: ${MAP_POOL.map((m) => m.name).join(", ")}.`);
    }
    let winner: Side | null = prev?.winner ?? null;
    if (a.winner !== undefined && a.winner !== "") {
      const w = norm(String(a.winner));
      winner = w === "a" || w === norm(names.a) || norm(names.a).startsWith(w) ? "a"
        : w === "b" || w === norm(names.b) || norm(names.b).startsWith(w) ? "b"
        : w === "none" || w === "notfinished" ? null
        : (() => { throw new Error(`“${a.winner}” isn’t ${names.a} or ${names.b}.`); })();
    }
    const civsA = a.civsA !== undefined && a.civsA !== "" ? parseCivs(a.civsA, "a", roster("a")) : prev?.civs.filter((c) => c.side === "a") ?? [];
    const civsB = a.civsB !== undefined && a.civsB !== "" ? parseCivs(a.civsB, "b", roster("b")) : prev?.civs.filter((c) => c.side === "b") ?? [];
    const clash = civsA.find((x) => civsB.some((y) => y.civ === x.civ));
    if (clash) throw new Error(`${clash.civ} is on both teams; civs can’t be mirrored.`);
    const row = { series_id: s.id, game: n, map, winner, civs: [...civsA, ...civsB] };
    const onAir = s.status === "live" && a.setScore !== false;
    const t = tally([...games.filter((g) => g.series_id === s.id && g.game !== n), { ...row, updated_at: "" }]);
    return { s, n, names, row, prev, onAir, t, civsA, civsB };
  };

  return [
    {
      id: "game.record", label: "Record a game in the game log", risk: "sensitive",
      description: "Save one game of a series: the map, who won, and each team's civs (optionally who played each civ and flank/pocket). "
        + "Only the fields given change; the rest stay as recorded. When the series is on air it also sets the scoreboard score from the log. "
        + "Civs format: \"Franks (Ali, pocket), Britons, Mongols (flank)\". Game 1 is Arabia unless said otherwise. The game log is in the LIVE CONTEXT under gameLog.",
      params: [
        { name: "series", type: "string", description: "Series code, e.g. M3 or GF. Empty = the one on air", optional: true },
        { name: "game", type: "number", description: "Game number in the series", min: 1, max: 7 },
        { name: "map", type: "string", description: "Map name", optional: true },
        { name: "winner", type: "string", description: "Winning team's name, or \"none\" if not finished", optional: true },
        { name: "civsA", type: "string", description: "Team A's civs (the first team in the series)", optional: true },
        { name: "civsB", type: "string", description: "Team B's civs", optional: true },
        { name: "setScore", type: "boolean", description: "Set the scoreboard from the log (default true, only when on air)", optional: true },
      ],
      preview: (a) => {
        try {
          const p = plan(a);
          const team = (side: Side, list: GameCiv[]) => `${p.names[side]}: ${list.length ? list.map(civText).join(", ") : "civs not set"}`;
          return `${p.s.label}, game ${p.n}${p.prev ? " (replaces what’s recorded)" : ""}: ${p.row.map ?? "map not set"}, `
            + `${p.row.winner ? `${p.names[p.row.winner]} won` : "not finished"}. ${team("a", p.civsA)}. ${team("b", p.civsB)}.`
            + (p.onAir ? ` The scoreboard becomes ${p.names.a} ${p.t.a}–${p.t.b} ${p.names.b}.` : "");
        } catch (e) { return `This can’t be saved: ${(e as Error).message}`; }
      },
      run: async (a) => {
        const p = plan(a ?? {});
        await saveGame(p.row);
        if (p.onAir) hub.patch({ scoreboard: { scoreA: p.t.a, scoreB: p.t.b } });
        return `Saved ${p.s.label} game ${p.n}: ${p.row.map ?? "no map"}, ${p.row.winner ? `${p.names[p.row.winner]} won` : "not finished"}, ${p.row.civs.length} civs.`
          + (p.onAir ? ` Scoreboard now ${p.t.a}-${p.t.b}.` : "");
      },
    },
  ];
}
