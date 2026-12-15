// Player cards: one player's LOS6 so far: team, record, civs played (with wins), flank or pocket,
// series MVP titles and clips of their moments. Shown when someone taps a player in the app or on
// /casters (components/PlayerCard.tsx), and as a lower third on stream (player.card, Copilot).

import type { BroadcastAction } from "./actions";
import type { PublishedTeam } from "./publishedTeams";
import type { Poll, Series } from "./series";
import type { useHubState } from "./state";
import type { Stats } from "./stats";
import { offerUndo } from "./undo";
import { mvpTally } from "./votes";

type Hub = ReturnType<typeof useHubState>;
export type PlayerCardData = {
  name: string; team: string | null; color: string | null; avatar: string | null;
  /** their cut-out photo (Teams → People), shown standing instead of the round picture */
  photo: string | null;
  games: number; wins: number; pocket: number; flank: number;
  civs: { civ: string; games: number; wins: number }[];
  mvp: string[]; mvpVotes: number;
};

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Finds a player by name (case-insensitive; a unique start of the name works too). */
export function findPlayer(name: string, teams: PublishedTeam[]) {
  const all = teams.flatMap((t) => t.players.map((p) => ({ ...p, team: t })));
  return all.find((p) => same(p.name, name)) ?? (() => { const m = all.filter((p) => p.name.toLowerCase().startsWith(name.trim().toLowerCase())); return m.length === 1 ? m[0] : null; })();
}

export function playerCard(name: string, d: { stats: Stats | null; teams: PublishedTeam[]; polls: Poll[]; series: Series[] }): PlayerCardData {
  const p = findPlayer(name, d.teams);
  const real = p?.name ?? name;
  const s = d.stats?.players.find((x) => same(x.player, real));
  const mvp = mvpTally(d.polls, d.series);
  const m = mvp.ranking.find((r) => same(r.player, real));
  return {
    name: real, team: p?.team.name ?? null, color: p?.team.color ?? null, avatar: p?.avatar ?? null, photo: p?.photo ?? null,
    games: s?.games ?? 0, wins: s?.wins ?? 0, pocket: s?.pocket ?? 0, flank: s?.flank ?? 0,
    civs: [...(s?.civs ?? [])].sort((a, b) => b.games - a.games || b.wins - a.wins),
    mvp: m?.series ?? [], mvpVotes: m?.votes ?? 0,
  };
}

/** One line: "7–3 in LOS6 · best on Franks 3–0 · MVP of M1, M4". */
export function cardLine(c: PlayerCardData) {
  const best = [...c.civs].sort((a, b) => b.wins - a.wins || b.games - a.games)[0];
  return [
    c.games ? `${c.wins}–${c.games - c.wins} in LOS6` : "First LOS6 games",
    best && best.wins ? `best on ${best.civ} ${best.wins}–${best.games - best.wins}` : null,
    c.pocket || c.flank ? (c.pocket >= c.flank ? "plays pocket" : "plays flank") : null,
    c.mvp.length ? `MVP of ${c.mvp.join(", ")}` : null,
  ].filter(Boolean).join(" · ");
}

export const CARD_SECONDS = 12;

/** Puts a player's card on stream (bottom left, any scene) for CARD_SECONDS; Undo takes it off. */
export function showPlayerCard(hub: Hub, name: string, secs = CARD_SECONDS) {
  const prev = hub.state.show.playerCard;
  const at = Date.now();
  hub.patch({ show: { playerCard: { name, until: at + secs * 1000, at } } });
  offerUndo(`Player card: ${name} on stream`, () => hub.patch({ show: { playerCard: prev && prev.until && prev.until > Date.now() ? prev : null } }));
}

/** Takes the card off stream now (it slides out as when its time runs out); Undo brings it back for the time it had left. */
export function hidePlayerCard(hub: Hub) {
  const prev = hub.state.show.playerCard;
  if (!prev) return;
  // a minute in the past: the overlay PC's clock may run a little behind this one
  hub.patch({ show: { playerCard: { ...prev, until: Date.now() - 60_000 } } });
  const left = prev.until ? prev.until - Date.now() : CARD_SECONDS * 1000;
  offerUndo(`Player card: ${prev.name} taken off`, () => hub.patch({ show: { playerCard: { ...prev, until: Date.now() + Math.max(3000, left), at: Date.now() } } }));
}

export function playerActions(ctx: { hub: Hub; stats: Stats | null; teams: PublishedTeam[]; polls: Poll[]; series: Series[] }): BroadcastAction[] {
  return [{
    id: "player.card", label: "Player card", risk: "safe",
    description: "A player's LOS6 so far (team, record, civs, flank/pocket, series MVPs). show=true also puts their player card on stream (bottom left, any scene) for 12 s (can be undone); otherwise it only reads it.",
    params: [
      { name: "player", type: "string", description: "Player name (a unique start is enough)" },
      { name: "show", type: "boolean", description: "true = show it on stream as a lower third", optional: true },
    ],
    run: async (a) => {
      const q = String(a?.player ?? "").trim();
      if (!q) throw new Error("Say which player.");
      if (!findPlayer(q, ctx.teams)) throw new Error(`No player “${q}” in the published teams.`);
      const c = playerCard(q, ctx);
      const line = cardLine(c);
      const civs = c.civs.slice(0, 5).map((x) => `${x.civ} ${x.wins}–${x.games - x.wins}`).join(", ");
      if (a?.show === true || a?.show === "true") {
        showPlayerCard(ctx.hub, c.name);
        return `On stream for ${CARD_SECONDS} s: ${c.name}: ${line}.`;
      }
      return `${c.name}${c.team ? ` (${c.team})` : ""}: ${line}.${civs ? ` Civs: ${civs}.` : ""}${c.mvpVotes ? ` ${c.mvpVotes} MVP votes in all.` : ""}`;
    },
  } as BroadcastAction];
}
