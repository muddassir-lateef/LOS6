// Who sits at each player webcam (the seats A1–A3 in Cabin A, B1–B3 in Cabin B), for the name
// under each seat camera in the Team A / Team B scenes. Cabin A is the scoreboard's Team A (side a).
//
// By default from the game's line-up as the game log has it: flank, pocket, flank (3v3; 4v4 adds
// a second pocket and only the first three seats show). Before the line-up is in, the team's
// roster order. The crew can set a seat by hand (Live → On air → Cameras → Seats): that holds for
// the rest of the series and is forgotten when the next series starts.

import { useHubState } from "./state";
import { currentSeries, sideTeam, teamAt, useSeries, useTeamsOrPlaceholders } from "./series";
import { clockState, recordedGames, useSeriesClock } from "./seriesClock";
import { useSeriesGames, type GameCiv } from "./seriesGames";
import { SEATS, type Seat } from "./cameras";

export type SeatInfo = { seat: Seat; name: string | null; team: string; color: string; fromLineup: boolean; manual: boolean };
export type SeatsSet = { series: string | null; names: Partial<Record<Seat, string>> };

/** Flank, pocket(s), flank: the order the seats run in. */
export function seatOrder(civs: GameCiv[], side: "a" | "b") {
  const l = civs.filter((c) => c.side === side);
  const pocket = l.filter((c) => c.position === "pocket"), rest = l.filter((c) => c.position !== "pocket");
  return rest.length === 2 && pocket.length >= 1 ? [rest[0], ...pocket, rest[1]] : l;
}

/** The names for every seat, from the line-up, the roster and the crew's own choices (pure, for tests). */
export function seatNames(opts: { civs: GameCiv[]; rosterA: string[]; rosterB: string[]; set: SeatsSet | null | undefined; seriesId: string | null; teamA: string; teamB: string; colorA: string; colorB: string }): SeatInfo[] {
  const manual = opts.set && opts.set.series === opts.seriesId ? opts.set.names : {};
  return SEATS.map((seat) => {
    const side = seat[0] === "A" ? "a" : "b";
    const i = Number(seat[1]) - 1;
    const lineup = seatOrder(opts.civs, side).map((c) => c.player).filter((p): p is string => !!p);
    const roster = side === "a" ? opts.rosterA : opts.rosterB;
    const hand = manual[seat];
    const name = hand ?? lineup[i] ?? roster[i] ?? null;
    return { seat, name, team: side === "a" ? opts.teamA : opts.teamB, color: side === "a" ? opts.colorA : opts.colorB, fromLineup: !hand && !!lineup[i], manual: !!hand };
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
  const roster = (side: "a" | "b") => (live ? teamAt(teams, sideTeam(live, side, series, teams.length))?.players.map((p) => p.name) : null) ?? [];
  const s = state.scoreboard;
  const rosters = { a: roster("a"), b: roster("b") };
  return {
    seats: seatNames({ civs: row?.civs ?? [], rosterA: rosters.a, rosterB: rosters.b, set: state.show.seats as SeatsSet | undefined, seriesId: live?.id ?? null, teamA: s.teamA, teamB: s.teamB, colorA: s.colorA, colorB: s.colorB }),
    seriesId: live?.id ?? null,
    rosters,
  };
}
