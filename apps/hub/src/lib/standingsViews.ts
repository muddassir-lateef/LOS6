// The Standings scene's views, in one list for the overlay (titles), the Graphics card (buttons, in
// groups), Copilot (standings.view) and Show flow. The rotation (show.standingsCycle) plays a chosen
// few in turn, every `secs` seconds, the same view on every screen at the same moment.

export const STANDINGS_VIEWS = [
  // the race
  { id: "table", label: "Table", title: "Standings", group: "race", hint: "Points, sets, maps, form" },
  { id: "bracket", label: "Road to the final", title: "Road to the Grand Final", group: "race", hint: "Each team's chance, what it needs, what the next set decides" },
  { id: "scenarios", label: "Scenarios", title: "Tonight's scenarios", group: "race", hint: "Who goes through or out with which result, in plain words" },
  { id: "changed", label: "What changed", title: "What just changed", group: "race", hint: "The last result and how every team's chance moved" },
  { id: "race", label: "The race", title: "The Grand Final race", group: "race", hint: "Every team's chance after each set, as a chart" },
  { id: "grid", label: "Results grid", title: "Every result", group: "race", hint: "Who played whom: every score, every set still to come" },
  { id: "expect", label: "Crowd vs table", title: "Expectations vs reality", group: "race", hint: "The crowd's team order (Crowd Scouting Report) against the real table" },
  // teams and players
  { id: "h2h", label: "Head to head", title: "Head to head", group: "teams", hint: "The set on air (or next), side by side" },
  { id: "team", label: "Team profile", title: "Team profile", group: "teams", hint: "One team: players, civs, maps, results, what it needs" },
  { id: "players", label: "Player leaders", title: "Player leaders", group: "teams", hint: "Most wins, best win rates, pocket and flank, MVPs" },
  { id: "crowd", label: "Crowd ratings", title: "Crowd ratings", group: "teams", hint: "The crowd's top players: Strategy, Economy, Army, Teamwork, tier; where it's split; players vs crowd" },
  // numbers
  { id: "today", label: "Today", title: "Today's results", group: "numbers", hint: "Every set of the day: results, on air, still to come" },
  { id: "draft", label: "Draft meta", title: "The draft meta", group: "numbers", hint: "Most picked and banned civs and maps, first bans" },
  { id: "records", label: "Records", title: "LOS6 records", group: "numbers", hint: "Longest and fastest games, comebacks, streaks" },
  { id: "coins", label: "Indy Coins", title: "Indy Coin leaderboard", group: "numbers", hint: "The coin leaderboard and the last prediction's winners" },
  { id: "towers", label: "3D towers", title: "Standings", group: "numbers", hint: "The table as 3D towers" },
] as const;

export type StandingsView = (typeof STANDINGS_VIEWS)[number]["id"];
export const STANDINGS_VIEW_IDS = STANDINGS_VIEWS.map((v) => v.id) as StandingsView[];
export const STANDINGS_GROUPS = [
  { id: "race", label: "The race" },
  { id: "teams", label: "Teams & players" },
  { id: "numbers", label: "Numbers" },
] as const;

export const isStandingsView = (v: unknown): v is StandingsView => STANDINGS_VIEW_IDS.includes(v as StandingsView);

/** Two OBS scenes share these views: Teams has the teams & players ones, Standings the rest. */
export type ViewScene = "standings" | "teams";
export const sceneOfView = (v: StandingsView): ViewScene => (STANDINGS_VIEWS.find((x) => x.id === v)?.group === "teams" ? "teams" : "standings");
export const viewsOfScene = (s: ViewScene) => STANDINGS_VIEWS.filter((v) => (v.group === "teams") === (s === "teams"));
export const SCENE_NAME: Record<ViewScene, string> = { standings: "Standings", teams: "Teams" };
export const DEFAULT_TEAMS_CYCLE: StandingsCycle = { on: false, views: ["h2h", "team", "players"], secs: 20 };
export const viewInfo = (v: StandingsView) => STANDINGS_VIEWS.find((x) => x.id === v)!;

/** The rotation: off, or these views in turn every `secs` seconds. */
export type StandingsCycle = { on: boolean; views: StandingsView[]; secs: number };
export const DEFAULT_CYCLE: StandingsCycle = { on: false, views: ["table", "bracket", "grid", "records"], secs: 20 };
export const CYCLE_SECS = [12, 20, 30, 45, 60] as const;

/**
 * The view on screen now. With the rotation on, every screen works it out from the clock (the
 * same moment gives the same view everywhere); `now` is server time in ms.
 */
export function cycleView(c: StandingsCycle | null | undefined, fallback: StandingsView, now: number): StandingsView {
  const views = (c?.views ?? []).filter(isStandingsView);
  if (!c?.on || views.length < 2) return c?.on && views.length === 1 ? views[0] : fallback;
  const secs = Math.max(5, c.secs || 20);
  return views[Math.floor(now / 1000 / secs) % views.length];
}
