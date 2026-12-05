// Every LOS6 map in detail, for the public map pool (components/MapDetailView.tsx) and a page per map in the team
// books (pages/TeamBook.tsx), both drawn by components/MapFacts.tsx. Facts come from each map's script in the LOS6
// Map Pack, read for a 3v3 on a Normal map (200 x 200 tiles), standard resources, Random Map
// (mods/build_los6_map_pack.py builds the pack).
//   yours     what the script gives EVERY player round their own base (set_place_for_every_player), main pile first
//   neutral   what belongs to nobody (placed once for the whole map), or to a team where it says so
//   piles     size, how far in words (REACH), the script's tiles as a hint ("12+" = 12 or more, the nearest free spot)
//   callouts  labelled spots on the map's picture (x, y in % of the picture from the top left)
//   los6      the version it's based on (the game's or The League's) against ours
//   tips      popular plays on the map (from the organisers; empty until added)
// Animal types change with the map's biome or season; the counts don't. "As many as fit": the script asks for more
// groups than the map has room for, so the count depends on the spacing.

import { MAP_TIPS, type Tip } from "./mapTips";

export type Reach = "tc" | "close" | "out" | "far";
/** Distance in words (the books and the public page show only these): next to your TC up to 9 tiles, close 10–17,
 *  further out 18–30, far away 31+. The tiles stay in the data as the script's numbers, for checking. */
export const REACH_WORD: Record<Reach, string> = { tc: "next to your TC", close: "close", out: "further out", far: "far away" };
export type Pile = { n: string; at: Reach; tiles?: string; role?: "main" | "2nd"; note?: string };
export type Res = { label: string; piles?: Pile[]; text?: string };
export type Callout = { x: number; y: number; label: string; detail?: string; side?: "l" | "r" };
export type MapDetail = {
  slug: string; name: string;
  /** the picture the callouts sit on (the map pack's preview), and its width / height */
  image: string; aspect: number;
  start: string;
  yours: Res[];
  neutral: Res[];
  terrain: string[];
  varies: string[];
  los6: { by: "The game" | "The League"; was: string; ours: string };
  callouts: Callout[];
  /** the organisers' tips (lib/mapTips.ts), and who plays where */
  tips: Tip[];
  positions?: string;
  /** the "at a glance" strip on the map's page: walls, water, relics, hunt in a few words */
  glance?: { walls: string; water: string; relics: string; hunt: string };
};

export const STD_START = "Town Center, 3 villagers, a scout; the lobby's starting resources";
const pic = (slug: string) => `/brand/maps/detail/${slug}.webp`;
const p = (n: string, at: Reach, tiles?: string, more: Partial<Pile> = {}): Pile => ({ n, at, tiles, ...more });
const main = (n: string, at: Reach, tiles?: string, note?: string) => p(n, at, tiles, { role: "main", note });
const second = (n: string, at: Reach, tiles?: string, note?: string) => p(n, at, tiles, { role: "2nd", note });
const STRAGGLERS: Res = { label: "Trees", piles: [p("5 lone trees", "tc")] };
const NO_WATER: Res = { label: "Water", text: "None: no fish" };
const LEAGUE_WAS = "9 villagers, 30 less wood and 90 less food at the start";
const LEAGUE_OURS = "3 villagers and the lobby's full starting resources";

export const MAP_DETAILS: MapDetail[] = [
  {
    slug: "arabia", name: "Arabia", image: pic("arabia"), aspect: 616 / 307, start: STD_START,
    yours: [
      { label: "Gold", piles: [main("7", "close", "12+"), second("4", "out", "22+"), p("4", "out", "28+"), p("3", "far", "46+")] },
      { label: "Stone", piles: [main("5", "close", "16+"), second("4", "out", "22+"), p("3", "far", "46+")] },
      { label: "Berries", piles: [p("6", "close", "12+")] },
      { label: "Sheep", piles: [p("4", "tc"), p("2 pairs", "out", "22+")] },
      { label: "Hunt", piles: [p("2–4 deer", "out", "20–28"), p("2–4", "far", "36–40")] },
      { label: "Boar", piles: [p("2", "out", "18+")] },
      { label: "Relic", piles: [p("1", "far", "32+")] },
      STRAGGLERS,
    ],
    neutral: [
      { label: "Relics", text: "2, in the middle" },
      { label: "Wolves", text: "16, far from everyone" },
      { label: "Trees", text: "About 96 lone trees" },
      { label: "Water", text: "No fish; some games put a small pond in a wood" },
    ],
    terrain: ["Open desert; players on a circle", "Home woodlines: 2–5 small forests, near or far from your base", "12–20 short cliffs; hills vary"],
    varies: ["One of 11 biomes (about 9% each): it sets the animals and trees", "Home forest distance and size, hills, hunt herd sizes"],
    los6: { by: "The game", was: "hunt is a 50/50 roll between deer and small hunt (chickens, hares, pheasants: they can't be pushed)", ours: "always deer; everything else the same" },
    callouts: [
      { x: 31, y: 33, label: "Your base", detail: "Main gold 7, stone 5, berries, close" },
      { x: 26, y: 62, label: "Hunt", detail: "2–4 deer further out, 2–4 far" },
      { x: 48, y: 50, label: "Hills & cliffs", detail: "12–20 short cliffs" },
      { x: 62, y: 22, label: "Woodlines", detail: "2–5 home forests, small" },
      { x: 56, y: 56, label: "Relics", detail: "1 each, 2 in the middle" },
      { x: 80, y: 66, label: "No water", detail: "No fish anywhere" },
    ],
    tips: [],
  },
  {
    slug: "arena", name: "Arena", image: pic("arena"), aspect: 616 / 307, start: `${STD_START}; stone walls round every base`,
    yours: [
      { label: "Walls", text: "Stone walls round your base; no gates or towers: build your own" },
      { label: "Gold", piles: [main("7", "close", "10–11", "inside the walls"), second("4", "close", "12–13", "inside the walls"), p("4", "out", "26–27", { note: "outside the walls" }), p("3", "far", "46+", { note: "outside the walls" })] },
      { label: "Stone", piles: [main("5", "close", "10–11", "inside the walls"), second("4", "out", "26–27", "outside the walls"), p("3", "far", "46+", { note: "outside the walls" })] },
      { label: "Berries", piles: [p("6", "close", "10–11")] },
      { label: "Sheep", piles: [p("4", "tc"), p("2 pairs", "close", "16+")] },
      { label: "Hunt", piles: [p("3 deer (sometimes 4)", "close", "14+")] },
      { label: "Boar", piles: [p("2", "close", "12+")] },
      STRAGGLERS,
    ],
    neutral: [
      { label: "Relics", text: "8, out in the open, far from everyone" },
      { label: "Berries", text: "Groups of 6, far from everyone, lots of them" },
      { label: "Foxes", text: "Pairs, far from everyone" },
      { label: "Wolves", text: "16, far from everyone" },
      { label: "Trees", text: "About 40 lone trees" },
      NO_WATER,
    ],
    terrain: ["Bases on a circle round an open grass middle", "Forest outside the bases and a ring of woods near the edge", "No cliffs; hills only in the forest"],
    varies: ["One of 10 biomes (10% each), snow included", "Hunt 3 or 4"],
    los6: { by: "The game", was: "the standard Arena", ours: "the same, nothing changed" },
    callouts: [
      { x: 49, y: 26, label: "Stone walls", detail: "Round every base, no gates" },
      { x: 49, y: 19, label: "Inside", detail: "Main gold 7 + 4, stone 5, berries" },
      { x: 50, y: 52, label: "Open middle", detail: "Relics, neutral berries" },
      { x: 18, y: 30, label: "Forest", detail: "Round the bases, ring near the edge" },
      { x: 76, y: 36, label: "Outside", detail: "Your 2nd gold & stone, further out" },
      { x: 80, y: 74, label: "No water", detail: "No fish" },
    ],
    tips: [],
  },
  {
    slug: "black-forest", name: "Black Forest", image: pic("black-forest"), aspect: 616 / 307, start: STD_START,
    yours: [
      { label: "Gold", piles: [main("7", "close", "12+"), second("4", "close", "16+"), p("4", "out", "22+"), p("3", "far", "36+")] },
      { label: "Stone", piles: [main("5", "close", "14+"), second("4", "out", "20+"), p("3", "far", "36+")] },
      { label: "Berries", piles: [p("6", "close", "12+")] },
      { label: "Sheep", piles: [p("4", "tc"), p("2 pairs", "out", "22+")] },
      { label: "Hunt", piles: [p("4 deer (sometimes 3)", "out", "20+")] },
      { label: "Boar", piles: [p("2", "out", "18+"), p("2", "far", "38+")] },
      { label: "Relics", piles: [p("2", "out", "24+")] },
      { label: "Pond", text: "Half of games: a pond in your clearing, with fish along its shore" },
      STRAGGLERS,
    ],
    neutral: [
      { label: "Gold", text: "Piles of 3 in gaps inside the forest, lots of them" },
      { label: "Stone", text: "Piles of 2, the same way" },
      { label: "Wolves", text: "A few, far from everyone" },
    ],
    terrain: ["Forest everywhere; player clearings are 44% of the land", "3-tile paths cut to every player; roads between teammates", "No cliffs"],
    varies: ["One of 7 biomes (14–15% each)", "Ponds or not (50%)", "Hunt 3 or 4"],
    los6: { by: "The game", was: "hunt is a 50/50 roll between deer and small hunt (can't be pushed)", ours: "always deer; everything else the same" },
    callouts: [
      { x: 63, y: 25, label: "Your base", detail: "Main gold 7, stone 5, close" },
      { x: 36, y: 40, label: "Paths", detail: "Cut to every player; roads to teammates" },
      { x: 50, y: 58, label: "The forest", detail: "Neutral gold & stone piles" },
      { x: 71, y: 32, label: "Pond", detail: "Half of games, one per player" },
      { x: 25, y: 52, label: "Relics", detail: "2 per player" },
      { x: 84, y: 58, label: "Boar", detail: "2 further out, 2 far" },
    ],
    tips: [],
  },
  {
    slug: "front-line", name: "Front Line", image: pic("front-line"), aspect: 616 / 307, start: STD_START,
    yours: [
      { label: "Gold", piles: [main("4", "close", "8–25"), second("4", "close", "10–28")] },
      { label: "Stone", piles: [main("3", "close", "10–34"), second("3", "out", "16–34")] },
      { label: "Berries", piles: [p("6", "close", "10–25")] },
      { label: "Sheep", piles: [p("4 (3 if cows)", "tc", "7–10"), p("2 pairs", "out", "14–34")] },
      { label: "Hunt", piles: [p("6 deer", "out", "14–56")] },
      { label: "Boar", piles: [p("2", "close", "10–25")] },
      { label: "Foxes", piles: [p("2 groups of 3", "far", "30+")] },
      STRAGGLERS,
    ],
    neutral: [
      { label: "Gold", text: "A handful of piles of 4, away from the bases" },
      { label: "Stone", text: "A handful of piles of 4, away from the bases" },
      { label: "Relics", text: "7, away from the bases" },
      NO_WATER,
    ],
    terrain: ["All six Town Centers in one line down the middle: your team on one half, theirs on the other", "Forest strips along both long edges; bamboo trees hold 50 wood", "14 hills"],
    varies: ["Season: spring 25%, alpine 25%, frozen 20%, autumn 14%, tropical 8% + 8%", "Which team gets which side (50/50)"],
    los6: { by: "The game", was: "a special map built from a scenario", ours: "Forgotten Empires' random-map version (from The League pack) with 3 villagers: same objects, side forests, foxes and 50-wood bamboo" },
    callouts: [
      { x: 75, y: 22, label: "Forest strip", detail: "Along the long edge" },
      { x: 30, y: 34, label: "One team", detail: "Its half of the line" },
      { x: 43, y: 47, label: "Your base", detail: "Gold 4 + 4, stone 3 + 3, close" },
      { x: 64, y: 62, label: "The other team", detail: "The other half" },
      { x: 52, y: 78, label: "Relics", detail: "7 on the map" },
      { x: 18, y: 72, label: "Forest strip", detail: "Bamboo: 50 wood a tree" },
    ],
    tips: [],
  },
  {
    slug: "hideout", name: "Hideout", image: pic("hideout"), aspect: 616 / 307, start: `${STD_START}; a palisade round every base`,
    yours: [
      { label: "Walls", text: "A palisade round the open side of your base (the forest closes the rest); no gates" },
      { label: "Gold", piles: [main("5", "close", "10–14", "inside the walls"), second("4", "out", "22–34", "outside the walls"), p("2 piles of 3", "far", "44+ and 52+")] },
      { label: "Stone", piles: [main("4", "close", "10–13", "inside the walls"), second("4", "out", "25–40", "outside the walls"), p("2 piles of 3", "far", "49+ and 54+")] },
      { label: "Berries", piles: [p("6", "close", "9–12", { note: "inside the walls" })] },
      { label: "Sheep", piles: [p("4 (3 if cows)", "tc", "7–10"), p("2 pairs", "out", "14–25", { note: "either side of the wall" })] },
      { label: "Hunt", piles: [p("3 or 4", "close", "10–14", { note: "always inside the walls" })] },
      { label: "Boar", piles: [p("2", "out", "12–25", { note: "either side of the wall" })] },
      STRAGGLERS,
    ],
    neutral: [
      { label: "Relics", text: "7, away from the bases, out of the forest" },
      { label: "Wolves", text: "About 12 (bears in some seasons), far from everyone" },
      { label: "Trees", text: "About 120 lone trees" },
      NO_WATER,
    ],
    terrain: ["A forest cross in the middle, a base at the end of each arm", "Open grass with small woods all round"],
    varies: ["Season: alpine 25%, frozen 25%, spring 20%, tropical 10% + 10%, Mediterranean 10%: it sets the hunt and boar types"],
    los6: { by: "The game", was: "hunt is a 50/50 roll: inside the walls or outside", ours: "always inside the walls" },
    callouts: [
      { x: 31, y: 36, label: "Palisade", detail: "Round the open side of each base" },
      { x: 37, y: 41, label: "Inside", detail: "Main gold 5, stone 4, berries, sheep, hunt" },
      { x: 50, y: 50, label: "Forest cross", detail: "Bases at its arms" },
      { x: 66, y: 46, label: "Your base", detail: "The forest closes the back" },
      { x: 22, y: 66, label: "Outside", detail: "Your 2nd gold & stone" },
      { x: 82, y: 30, label: "Open grass", detail: "Relics; your far gold & stone" },
    ],
    tips: [],
  },
  {
    slug: "land-nomad", name: "Land Nomad", image: pic("land-nomad"), aspect: 616 / 307, start: "No Town Center: 3 villagers and 1 herd animal, no scout; the game's nomad treaty at the start",
    yours: [
      { label: "Start", text: "3 villagers and 1 herd animal, far from everyone" },
      { label: "Your base", text: "Nothing of your own: build your Town Center by what's near" },
    ],
    neutral: [
      { label: "Gold", text: "Piles of 4 all over the map" },
      { label: "Stone", text: "Piles of 3 all over the map" },
      { label: "Berries", text: "Groups of 7 or 5, all over the map" },
      { label: "Animals", text: "Sheep in pairs, deer in 3s, boar alone, spread out" },
      { label: "Relics", text: "8" },
      { label: "Trees", text: "About 220 lone trees" },
      { label: "Water", text: "None: no fish; no wolves" },
    ],
    terrain: ["All land; woods in clumps all over the map (17% of it)", "48 hill clumps; no cliffs"],
    varies: ["One of 11 biomes (Europe taiga 20%)", "Where everyone starts"],
    los6: { by: "The game", was: "the standard Land Nomad", ours: "the same, nothing changed" },
    callouts: [
      { x: 52, y: 34, label: "Start spots", detail: "3 villagers + a sheep each, far apart" },
      { x: 22, y: 46, label: "Woods", detail: "Clumps all over the map" },
      { x: 74, y: 62, label: "Resources", detail: "Gold, stone, berries for anyone" },
      { x: 41, y: 76, label: "Start spot", detail: "Pick where your TC goes" },
      { x: 50, y: 92, label: "Relics", detail: "8 on the map" },
      { x: 86, y: 46, label: "No water", detail: "No fish" },
    ],
    tips: [],
  },
  {
    slug: "grand-bara", name: "Grand Bara", image: pic("grand-bara"), aspect: 616 / 307, start: STD_START,
    yours: [
      { label: "Gold", piles: [main("2", "close", "8–12"), second("2", "out", "16–20")] },
      { label: "Stone", piles: [main("4", "out", "18–24"), second("3", "far", "42–48")] },
      { label: "Berries", piles: [p("6 fruit bushes", "close", "10–12")] },
      { label: "Goats", piles: [p("4", "tc", "8–10"), p("2 pairs", "out", "16–26")] },
      { label: "Hunt", piles: [p("4 zebra/ostrich", "out", "16–18"), p("4", "out", "25–27")] },
      { label: "Lure", piles: [p("1 elephant or rhino", "out", "16–18")] },
      { label: "Trees", piles: [p("4 baobabs", "tc")] },
    ],
    neutral: [
      { label: "Gold", text: "Big piles of 8 on the cracked sand in the middle, lots of them" },
      { label: "Relics", text: "7, in the middle" },
      { label: "Lions", text: "Plenty, far from everyone" },
      { label: "Trees", text: "About 96 baobab and dragon trees; dead trees in the middle" },
      NO_WATER,
    ],
    terrain: ["Players on raised ground round a low open middle", "A ring of dragon trees on the slope; baobab forest outside"],
    varies: ["Elephant or rhino as the lure (50/50)", "How the herd splits between zebra and ostrich"],
    los6: { by: "The League", was: `${LEAGUE_WAS}; 3 goats by the TC and 1 goat at each of 2 spots further out (5 in all)`, ours: `${LEAGUE_OURS}; 4 goats by the TC and 2 at each of the 2 spots (8 in all)` },
    callouts: [
      { x: 55, y: 26, label: "Your base", detail: "Gold 2 + 2, close; stone further out" },
      { x: 50, y: 46, label: "The middle", detail: "Neutral gold piles of 8, 7 relics" },
      { x: 30, y: 40, label: "Slope ring", detail: "Dragon trees" },
      { x: 74, y: 56, label: "Animals", detail: "Zebra & ostrich herds, elephant or rhino" },
      { x: 84, y: 76, label: "Outside", detail: "Baobab forest, lions" },
      { x: 14, y: 66, label: "No water", detail: "No fish" },
    ],
    tips: [],
  },
  {
    slug: "menindee", name: "Menindee", image: pic("menindee"), aspect: 616 / 307, start: STD_START,
    yours: [
      { label: "Gold", piles: [main("4", "tc", "8–10", "in your team's clearing: your only gold")] },
      { label: "Stone", text: "None of your own" },
      { label: "Berries", piles: [p("5", "close", "8–12")] },
      { label: "Sheep", piles: [p("3", "close", "8–13"), p("2 pairs", "out", "14–24")] },
      { label: "Emus", piles: [p("3 or 4", "out", "17–19")] },
      { label: "Boar", piles: [p("2", "close", "16+")] },
      { label: "Team pond", text: "Shared by your team: a 2-tile stone pile and usually just one fish" },
    ],
    neutral: [
      { label: "Middle pond", text: "A mud pond between the teams: 4 fish" },
      { label: "Outer ponds", text: "6, no fish; a big stone pile by each" },
      { label: "Shore fish", text: "In the shallow strips at the top and bottom" },
      { label: "Gold", text: "Big piles by the outer ponds, small ones by the side edges; in 2 games of 3, a few round the middle" },
      { label: "Stone", text: "Piles by the side edges" },
      { label: "Relics", text: "7: 3 in the middle, 2 on each side" },
    ],
    terrain: ["Each team in a palm-forest oasis round a pond, paths cut through", "Teams on opposite sides; forest and shallows along the top and bottom", "Hills: few, some or lots"],
    varies: ["Where each player sits in the oasis (4 layouts)", "Which team gets which side", "Hills", "3 or 4 emus"],
    los6: { by: "The League", was: `${LEAGUE_WAS}; 1 sheep at each of 2 spots further out (5 in all)`, ours: `${LEAGUE_OURS}; 2 sheep at each of the 2 spots (7 in all)` },
    callouts: [
      { x: 44, y: 58, label: "Team oasis", detail: "Your gold 4; the team's pond, stone, fish" },
      { x: 51, y: 50, label: "Mud pond", detail: "4 fish, between the teams" },
      { x: 30, y: 40, label: "Outer ponds", detail: "No fish; stone piles of 7" },
      { x: 20, y: 22, label: "Edge strip", detail: "Forest, shallows, shore fish" },
      { x: 72, y: 66, label: "Animals", detail: "3–4 emus, 2 boars" },
      { x: 82, y: 40, label: "Relics", detail: "7 on the map" },
    ],
    tips: [],
  },
  {
    slug: "team-acropolis", name: "Team Acropolis", image: pic("team-acropolis"), aspect: 616 / 307, start: STD_START,
    yours: [
      { label: "Gold", piles: [main("7", "close", "10+", "on the hill"), second("4", "out", "20+", "lowland")] },
      { label: "Stone", piles: [main("5", "close", "12+"), second("4", "out", "26+", "lowland")] },
      { label: "Berries", piles: [p("6", "close", "10+")] },
      { label: "Herd", piles: [p("4 sheep, geese or pigs", "tc", "7–9"), p("2 pairs", "out", "18–22")] },
      { label: "Hunt", piles: [p("4 ibex or deer", "close", "16+"), p("4 of the other", "far", "38–42")] },
      { label: "Boar", piles: [p("2", "close", "14+"), p("2", "far", "42+", { note: "lowland" })] },
      STRAGGLERS,
    ],
    neutral: [
      { label: "Gold", text: "8 piles of 4 on the lowland" },
      { label: "Berries", text: "Groups of 6 on the lowland, lots of them" },
      { label: "Hunt", text: "Herds of 4 on the lowland, lots of them" },
      { label: "Relics", text: "Up to 7, off the hilltops" },
      { label: "Predators", text: "Up to 16 wolves or bears, far from everyone" },
      { label: "Lake", text: "In the middle, with deep water; no fish" },
    ],
    terrain: ["Each team shares a raised hilltop (elevation 7) with pine forest", "Autumn forest on the lowland; no cliffs"],
    varies: ["The herd animal (sheep, geese or pigs)", "Ibex or deer first", "Wolves or bears"],
    los6: { by: "The League", was: `${LEAGUE_WAS}; 3 herd animals by the TC, 1 at each of 2 spots further out (5 in all), 4 lone trees`, ours: `${LEAGUE_OURS}; 4 by the TC, 2 at each of the 2 spots (8 in all), 5 lone trees` },
    callouts: [
      { x: 25, y: 36, label: "Team hilltop", detail: "Main gold 7, stone 5 up top" },
      { x: 51, y: 49, label: "Middle lake", detail: "Deep water, no fish" },
      { x: 78, y: 58, label: "Team hilltop", detail: "Raised, pine forest" },
      { x: 40, y: 72, label: "Lowland", detail: "Your 2nd gold; neutral gold, hunt, berries" },
      { x: 62, y: 22, label: "Relics", detail: "Up to 7, off the hills" },
    ],
    tips: [],
  },
  {
    slug: "tres-leches", name: "Tres Leches", image: pic("tres-leches"), aspect: 616 / 307, start: STD_START,
    yours: [
      { label: "Gold", piles: [main("2 piles of 4", "tc", "8+")] },
      { label: "Stone", piles: [main("2 pairs", "tc", "9+")] },
      { label: "Berries", piles: [p("4 orange bushes", "close", "11+")] },
      { label: "Herd", piles: [p("3 water buffalo", "tc", "7+"), p("2 pairs of goats", "close", "15–23")] },
      { label: "Hunt", piles: [p("4 ostriches", "close", "11+")] },
      { label: "Lure", piles: [p("2 rhinos", "close", "15+")] },
      STRAGGLERS,
    ],
    neutral: [
      { label: "Seas", text: "Top and bottom: 42 shore fish and 42 deep fish (tuna)" },
      { label: "Middle strip", text: "Mangrove: stone piles, elephants, komodo dragons, 7 relics" },
      { label: "Edge strips", text: "6 gold piles of 4 on each; ibex on one, deer on the other; lone cows" },
      { label: "Desert", text: "Zebra pairs and lone goats, away from the bases" },
    ],
    terrain: ["Desert in three bands: a forested strip each side, the mangrove strip down the middle", "Seas top and bottom: shallow by the shore, deep water further out"],
    varies: ["Which team gets which side (50/50); the pocket sits in the middle, the flanks top and bottom"],
    los6: { by: "The League", was: `${LEAGUE_WAS}; 2 water buffalo, 1 goat at each of 2 spots further out, 4 lone trees`, ours: `${LEAGUE_OURS}; 3 water buffalo, 2 goats at each spot, 5 lone trees` },
    callouts: [
      { x: 24, y: 30, label: "Sea", detail: "Shore fish and tuna" },
      { x: 50, y: 50, label: "Mangrove strip", detail: "Stone, elephants, relics" },
      { x: 42, y: 60, label: "Your base", detail: "Gold 4 + 4, stone 2 + 2, by your TC" },
      { x: 80, y: 24, label: "Sea", detail: "42 shore + 42 deep fish" },
      { x: 86, y: 54, label: "Edge strip", detail: "6 gold piles, ibex or deer" },
      { x: 14, y: 54, label: "Edge strip", detail: "Forested, raised" },
    ],
    tips: [],
  },
];


/** the "at a glance" strip on each map's page */
const GLANCE: Record<string, MapDetail["glance"]> = {
  "arabia": { walls: "None", water: "None", relics: "8: 1 each, 2 mid", hunt: "Deer, always" },
  "arena": { walls: "Stone walls", water: "None", relics: "8, in the open", hunt: "3–4 deer" },
  "black-forest": { walls: "The forest", water: "Pond in half", relics: "12: 2 each", hunt: "Deer, always" },
  "front-line": { walls: "None", water: "None", relics: "7", hunt: "6 deer" },
  "hideout": { walls: "Palisade", water: "None", relics: "7", hunt: "Deer, inside" },
  "land-nomad": { walls: "None", water: "None", relics: "8", hunt: "Deer, shared" },
  "grand-bara": { walls: "None", water: "None", relics: "7, in the middle", hunt: "Zebra + elephant" },
  "menindee": { walls: "None", water: "Ponds, fish", relics: "7", hunt: "Emus" },
  "team-acropolis": { walls: "None", water: "Lake, no fish", relics: "Up to 7", hunt: "Ibex or deer" },
  "tres-leches": { walls: "None", water: "Seas, fish", relics: "7, in the middle", hunt: "Ostrich + rhino" },
};
for (const m of MAP_DETAILS) { const t = MAP_TIPS[m.slug]; if (t) { m.tips = t.tips; m.positions = t.positions; } m.glance = GLANCE[m.slug]; }

export const mapDetail = (slug: string) => MAP_DETAILS.find((m) => m.slug === slug) ?? null;
