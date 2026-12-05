// Runs on every staff dashboard (pages/Control.tsx): keeps the Grand Final's sides seeded from the crowd scouting
// (the lower seed of the two finalists is Team A), as soon as the group stage is over (lib/cabin.ts finalSides).
// Draws nothing.
import { useMemo } from "react";
import { useSeededFinal } from "../lib/cabin";
import { crowdTeamOrder, useScoutResults } from "../lib/scout";
import { useSeries, useTeamsOrPlaceholders } from "../lib/series";
import { useSeriesDrafts } from "../lib/seriesDrafts";
import { useSeriesGames } from "../lib/seriesGames";

export function SeededFinal() {
  const series = useSeries();
  const teams = useTeamsOrPlaceholders();
  const drafts = useSeriesDrafts() ?? [];
  const games = useSeriesGames() ?? [];
  const scout = useScoutResults();
  const order = useMemo(() => (scout ? crowdTeamOrder(scout).map((t) => t.team) : []), [scout]);
  const started = useMemo(() => new Set([...drafts.filter((d) => !d.voided_at && !d.practice).map((d) => d.series_id), ...games.map((g) => g.series_id)]), [drafts, games]);
  useSeededFinal(series, order, teams.length, started);
  return null;
}
