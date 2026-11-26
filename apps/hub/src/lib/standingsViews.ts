// The views of the Standings, Teams and Fantasy scenes, in one list for the overlay (titles), the Graphics
// card (buttons, in groups), Copilot (standings.view) and Show flow. Each scene's rotation (show.standingsCycle,
// teamsCycle, fantasyCycle) plays a chosen few in turn, every `secs` seconds, the same view on every screen at
// the same moment.

export const STANDINGS_VIEWS = [
  // the race
  { id: "table", label: "Table", title: "Standings", group: "race", hint: "Points, sets, maps, form" },
  { id: "bracket", label: "Road to the final", title: "Road to the Grand Final", group: "race", hint: "Each team's chance, what it needs, what the next set decides" },
  { id: "scenarios", label: "Scenarios", title: "Tonight's scenarios", group: "race", hint: "Who goes through or out with which result, in plain words" },
  { id: "changed", label: "What changed", title: "What just changed", group: "race", hint: "The last result and how every team's chance moved" },
  { id: "race", label: "The race", title: "The Grand Final race", group: "race", hint: "Every team's chance after each set, as a chart" },
  { id: "grid", label: "Results grid", title: "Every result", group: "race", hint: "Who played whom: every score, every set still to come" },
  // teams and players
  { id: "h2h", label: "Head to head", title: "Head to head", group: "teams", hint: "The set on air (or next), side by side" },
  { id: "team", label: "Team profile", title: "Team profile", group: "teams", hint: "One team: players, civs, maps, results, what it needs" },
  { id: "players", label: "Player leaders", title: "Player leaders", group: "teams", hint: "Most wins, best win rates, pocket and flank, MVPs" },
  // numbers
  { id: "today", label: "Today", title: "Today's results", group: "numbers", hint: "Every set of the day: results, on air, still to come" },
  { id: "draft", label: "Draft meta", title: "The draft meta", group: "numbers", hint: "Most picked and banned civs and maps, first bans" },
  { id: "records", label: "Records", title: "LOS6 records", group: "numbers", hint: "Longest and fastest games, comebacks, streaks" },
  { id: "towers", label: "3D towers", title: "Standings", group: "numbers", hint: "The table as 3D towers" },
  // Indy Coins (its own OBS scene, Coins)
  { id: "coins", label: "Leaderboard", title: "Indy Coin leaderboard", group: "coins", hint: "The coin leaderboard and the last prediction's winners" },
  { id: "co_pot", label: "The pot", title: "The prediction pot", group: "coins", hint: "The open prediction (or the last one): the coins on each answer, the odds, how many staked" },
  { id: "co_calls", label: "Right calls", title: "The best predictors", group: "coins", hint: "Who called the most results right, with their coins" },
  { id: "co_how", label: "How it works", title: "Indy Coins", group: "coins", hint: "How to earn and stake Indy Coins, the coin champion prize, and the QR code to the app" },
  // the Crowd Scouting Report (its own OBS scene, Scouting)
  { id: "crowd", label: "Top players", title: "Crowd ratings", group: "scout", hint: "The crowd's top players: Strategy, Economy, Army, Teamwork; where it's split; players vs crowd" },
  { id: "expect", label: "Crowd vs table", title: "Expectations vs reality", group: "scout", hint: "The crowd's team order against the real table" },
  { id: "sc_teams", label: "Team ratings", title: "Team ratings", group: "scout", hint: "Every team's crowd rating with its spider chart (Strategy, Economy, Army, Teamwork)" },
  { id: "sc_skills", label: "Best at each skill", title: "Best at each skill", group: "scout", hint: "The top five at Strategy, Economy, Army and Teamwork" },
  { id: "sc_how", label: "Rate the players", title: "Crowd scouting", group: "scout", hint: "How to rate the players, the QR code and how many answered" },
  // the fantasy league, My Team (its own OBS scene, Fantasy)
  { id: "fl_board", label: "Leaderboard", title: "Fantasy leaderboard", group: "fantasy", hint: "The top fantasy teams: their three players, captain and points" },
  { id: "fl_picked", label: "Most picked", title: "The crowd's picks", group: "fantasy", hint: "Who the fantasy managers picked and made captain most" },
  { id: "fl_scorers", label: "Top scorers", title: "Fantasy points so far", group: "fantasy", hint: "The players scoring the most fantasy points (their team's points × their price)" },
  { id: "fl_prices", label: "Rate list", title: "The rate list", group: "fantasy", hint: "Every player's price, team by team, from Crowd scouting" },
  { id: "fl_join", label: "How to play", title: "Pick your team", group: "fantasy", hint: "The rules in four lines, the QR code to /fantasy and when picks lock" },
] as const;

export type StandingsView = (typeof STANDINGS_VIEWS)[number]["id"];
export const STANDINGS_VIEW_IDS = STANDINGS_VIEWS.map((v) => v.id) as StandingsView[];
export const STANDINGS_GROUPS = [
  { id: "race", label: "The race" },
  { id: "teams", label: "Teams & players" },
  { id: "numbers", label: "Numbers" },
  { id: "coins", label: "Indy Coins" },
  { id: "scout", label: "Crowd scouting" },
  { id: "fantasy", label: "Fantasy league" },
] as const;

export const isStandingsView = (v: unknown): v is StandingsView => STANDINGS_VIEW_IDS.includes(v as StandingsView);

/** Five OBS scenes share these views, by group: Teams, Coins, Scouting and Fantasy their own, Standings the rest. */
export type ViewScene = "standings" | "teams" | "coins" | "scout" | "fantasy";
export const VIEW_SCENES: ViewScene[] = ["standings", "teams", "coins", "scout", "fantasy"];
const sceneOfGroup = (g: string | undefined): ViewScene => (g === "teams" || g === "coins" || g === "scout" || g === "fantasy" ? g : "standings");
export const sceneOfView = (v: StandingsView): ViewScene => sceneOfGroup(STANDINGS_VIEWS.find((x) => x.id === v)?.group);
export const viewsOfScene = (s: ViewScene) => STANDINGS_VIEWS.filter((v) => sceneOfGroup(v.group) === s);
/** Each scene's OBS scene name (also its label). */
export const SCENE_NAME: Record<ViewScene, string> = { standings: "Standings", teams: "Teams", coins: "Coins", scout: "Scouting", fantasy: "Fantasy" };
/** Each scene's overlay page, /overlay/<path>. */
export const SCENE_PATH: Record<ViewScene, string> = { standings: "standings", teams: "teams", coins: "coins", scout: "scouting", fantasy: "fantasy" };
type ViewKey = "standingsView" | "teamsView" | "coinsView" | "scoutView" | "fantasyView";
type CycleKey = "standingsCycle" | "teamsCycle" | "coinsCycle" | "scoutCycle" | "fantasyCycle";
/** Each scene's own view and rotation in show state. */
export const VIEW_KEYS: Record<ViewScene, { view: ViewKey; cycle: CycleKey }> = {
  standings: { view: "standingsView", cycle: "standingsCycle" }, teams: { view: "teamsView", cycle: "teamsCycle" },
  coins: { view: "coinsView", cycle: "coinsCycle" }, scout: { view: "scoutView", cycle: "scoutCycle" }, fantasy: { view: "fantasyView", cycle: "fantasyCycle" },
};
export const DEFAULT_TEAMS_CYCLE: StandingsCycle = { on: false, views: ["h2h", "team", "players"], secs: 20 };
export const DEFAULT_FANTASY_CYCLE: StandingsCycle = { on: false, views: ["fl_board", "fl_picked", "fl_scorers"], secs: 20 };
export const DEFAULT_COINS_CYCLE: StandingsCycle = { on: false, views: ["coins", "co_pot", "co_calls"], secs: 20 };
export const DEFAULT_SCOUT_CYCLE: StandingsCycle = { on: false, views: ["crowd", "sc_teams", "sc_skills"], secs: 20 };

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

/** Each scene's first view and rotation. */
export const SCENE_DEFAULTS: Record<ViewScene, { view: StandingsView; cycle: StandingsCycle }> = {
  standings: { view: "table", cycle: DEFAULT_CYCLE }, teams: { view: "h2h", cycle: DEFAULT_TEAMS_CYCLE },
  coins: { view: "coins", cycle: DEFAULT_COINS_CYCLE }, scout: { view: "crowd", cycle: DEFAULT_SCOUT_CYCLE }, fantasy: { view: "fl_board", cycle: DEFAULT_FANTASY_CYCLE },
};
