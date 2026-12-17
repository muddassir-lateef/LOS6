// Who sits at each player webcam (the seats A1–A3 in Cabin A, B1–B3 in Cabin B), for the name
// under each seat camera in the Team A / Team B scenes. Cabin A is the scoreboard's Team A (side a).
//
// Players use the middle three of the cabin's five PCs and keep their seat for the whole set: seat 1
// (the wall-cam side) the team's second best, seat 2 (the middle, its webcam carries the voices) the
// captain, seat 3 the third (team_captains, lib/captains.ts). A team without a captain set (the show
// match) goes by the game's line-up as the game log has it: flank, pocket, flank (4v4 adds a second
// pocket and only the first three seats show), and before that the roster order. The crew can set a
// seat by hand (Live → On air → Cameras → Seats): that holds for the rest of the series and is
// forgotten when the next series starts.

import { useHubState } from "./state";
import { currentSeries, sideTeam, teamAt, useSeries, useTeamsOrPlaceholders } from "./series";
import { clockState, recordedGames, useSeriesClock } from "./seriesClock";
import { useSeriesGames, type GameCiv } from "./seriesGames";
import { SEATS, type Seat } from "./cameras";
import { useTeamLeads } from "./captains";

export type SeatInfo = { seat: Seat; name: string | null; team: string; color: string; fromLineup: boolean; fromSeating: boolean; manual: boolean };
export type SeatsSet = { series: string | null; names: Partial<Record<Seat, string>> };

/** Flank, pocket(s), flank: the order the seats run in. */
export function seatOrder(civs: GameCiv[], side: "a" | "b") {
  const l = civs.filter((c) => c.side === side);
  const pocket = l.filter((c) => c.position === "pocket"), rest = l.filter((c) => c.position !== "pocket");
  return rest.length === 2 && pocket.length >= 1 ? [rest[0], ...pocket, rest[1]] : l;
}

/** A team's names in seat order: the second best (wall-cam side), the captain (middle), the rest. Null without a captain. */
export function seatingOrder(players: { user_id: string; name: string }[], captain?: string | null, second?: string | null): string[] | null {
  const cap = players.find((p) => p.user_id === captain);
  if (!cap) return null;
  const rest = players.filter((p) => p !== cap);
  const sec = rest.find((p) => p.user_id === second) ?? rest[0];
  if (!sec) return null;
  return [sec.name, cap.name, ...rest.filter((p) => p !== sec).map((p) => p.name)];
}

/** The names for every seat, from the line-up, the roster and the crew's own choices (pure, for tests). */
export function seatNames(opts: { civs: GameCiv[]; rosterA: string[]; rosterB: string[]; set: SeatsSet | null | undefined; seriesId: string | null; teamA: string; teamB: string; colorA: string; colorB: string; seatingA?: string[] | null; seatingB?: string[] | null }): SeatInfo[] {
  const manual = opts.set && opts.set.series === opts.seriesId ? opts.set.names : {};
  return SEATS.map((seat) => {
    const side = seat[0] === "A" ? "a" : "b";
    const i = Number(seat[1]) - 1;
    const lineup = seatOrder(opts.civs, side).map((c) => c.player).filter((p): p is string => !!p);
    const roster = side === "a" ? opts.rosterA : opts.rosterB;
    const seating = (side === "a" ? opts.seatingA : opts.seatingB) ?? [];
    const hand = manual[seat];
    const name = hand ?? seating[i] ?? lineup[i] ?? roster[i] ?? null;
    return { seat, name, team: side === "a" ? opts.teamA : opts.teamB, color: side === "a" ? opts.colorA : opts.colorB, fromSeating: !hand && !!seating[i], fromLineup: !hand && !seating[i] && !!lineup[i], manual: !!hand };
  });
}

/** The seats now: the live (or next) series, the game running (or the next one). */
export function useSeats(): { seats: SeatInfo[]; seriesId: string | null; rosters: { a: string[]; b: string[] } } {
  const { state } = useHubState();
  const series = useSeries() ?? [];
  const teams = useTeamsOrPlaceholders();
  const live = currentSeries(series);
  const logged = useSeriesGames(live?.id ?? null) ?? [];
  const clock = useSeriesClock(live?.id ?? null);
  const mine = logged.filter((g) => g.series_id === live?.id);
  const st = clockState(clock, live, recordedGames(mine, live?.id));
  const n = st.running?.game ?? (st.last && !mine.some((g) => g.game === st.last!.game && g.winner) ? st.last.game : st.next);
  const row = mine.find((g) => g.game === n) ?? null;
  const leads = useTeamLeads();
  const teamOf = (side: "a" | "b") => (live ? sideTeam(live, side, series, teams.length) : null);
  const roster = (side: "a" | "b") => teamAt(teams, teamOf(side))?.players.map((p) => p.name) ?? [];
  const seating = (side: "a" | "b") => {
    const t = teamOf(side), lead = t === null ? undefined : leads?.get(t);
    return lead ? seatingOrder(teamAt(teams, t)?.players ?? [], lead.captain, lead.second) : null;
  };
  const s = state.scoreboard;
  const rosters = { a: roster("a"), b: roster("b") };
  return {
    seats: seatNames({ civs: row?.civs ?? [], rosterA: rosters.a, rosterB: rosters.b, set: state.show.seats as SeatsSet | undefined, seriesId: live?.id ?? null, teamA: s.teamA, teamB: s.teamB, colorA: s.colorA, colorB: s.colorB, seatingA: seating("a"), seatingB: seating("b") }),
    seriesId: live?.id ?? null,
    rosters,
  };
}
