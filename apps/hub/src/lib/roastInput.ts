// The live numbers in the shape the roast bank (lib/roastBank.ts) and the jabs (lib/jabs.ts) take: every team
// as a JabTeam (its players, skills, the crowd's order, the real table) and every rated player.

import type { JabTeam } from "./jabs";
import type { FieldPlayer } from "./roastBank";
import { useMemo } from "react";
import { useCaptains } from "./captains";
import { usePublishedTeams } from "./publishedTeams";
import { crowdTeamOrder, SKILLS, useScoutResults, type ScoutResults, type Skill } from "./scout";
import { standings, useSeries, type Series } from "./series";

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const skOf = (o: Record<Skill, number | null>) => Object.fromEntries(SKILLS.map((s) => [s.key, Number(o[s.key] ?? 0)])) as Record<Skill, number>;

export type RoastInput = { teams: JabTeam[]; players: FieldPlayer[]; byTeam: FieldPlayer[][] };

export function roastInput(r: ScoutResults, teamNames: string[], captains: Map<number, string> | null, series: Series[]): RoastInput {
  const shown = r.players.filter((p) => p.shown && p.overall !== null);
  const players: FieldPlayer[] = shown.map((p) => ({
    name: p.name, overall: Number(p.overall), sk: skOf(p), team: teamNames[p.team] ?? `Team ${p.team + 1}`,
    split: p.split, crowd: p.crowd, byPlayers: p.by_players, captain: captains?.get(p.team) === p.id, n: p.n,
  }));
  const byTeam = teamNames.map((_, t) => shown.map((p, i) => (p.team === t ? players[i] : null)).filter((x): x is FieldPlayer => !!x));
  const ranked = byTeam.map((ps, t) => ({ t, ps })).filter((x) => x.ps.length);
  const teamSk = (ps: FieldPlayer[]) => Object.fromEntries(SKILLS.map((s) => [s.key, avg(ps.map((p) => p.sk[s.key]))])) as Record<Skill, number>;
  const fieldSk = Object.fromEntries(SKILLS.map((s) => [s.key, avg(ranked.map((x) => teamSk(x.ps)[s.key]))])) as Record<Skill, number>;
  const order = crowdTeamOrder(r).map((x) => x.team);
  const table = standings(series, teamNames.length);
  const playedOf = (t: number) => series.filter((s) => s.stage === "group" && s.status === "done" && (s.team_a === t || s.team_b === t)).length;
  const teams: JabTeam[] = teamNames.map((name, t) => {
    const ps = byTeam[t];
    const sk = teamSk(ps);
    const row = table.find((x) => x.team === t);
    const played = playedOf(t);
    return {
      name, overall: avg(ps.map((p) => p.overall)), sk, fieldSk, teams: order.length,
      players: ps.map((p) => ({ name: p.name, overall: p.overall, sk: p.sk })),
      crowdPlace: order.includes(t) ? order.indexOf(t) + 1 : null,
      skillRank: Object.fromEntries(SKILLS.map((s) => [s.key, 1 + ranked.filter((x) => teamSk(x.ps)[s.key] > sk[s.key]).length])) as Record<Skill, number>,
      captain: ps.find((p) => p.captain)?.name ?? null,
      tablePlace: played ? table.findIndex((x) => x.team === t) + 1 : null, played, wins: row?.wins ?? 0, losses: row?.losses ?? 0,
    };
  });
  return { teams, players, byTeam };
}

/** The roast inputs, live (overlays and any page outside /scouting). */
export function useRoastInput(): RoastInput | null {
  const r = useScoutResults();
  const teams = usePublishedTeams();
  const captains = useCaptains();
  const series = useSeries();
  return useMemo(() => (r && teams?.length ? roastInput(r, teams.map((t) => t.name), captains, series ?? []) : null), [r, teams, captains, series]);
}
