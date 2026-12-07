// The LOS6 Captains Mode presets, in aoe2cm.net's own preset format. Its only import is lib/site.ts (itself
// import-free and browser-free), so a one-off Node script can still save them to aoe2cm.net.
//
// Map draft (once per set), the tournament: ten maps, Arabia among them, no admin map. Equal bans for both teams,
// then the draft itself picks one of the last two maps at random (aoe2cm's admin turn): that map is game 1. After
// each game the loser picks the next map from the set's maps not played yet.
//   Bo3: A bans, B bans, B picks, A picks, A bans, B bans, B bans, A bans, random of the last 2. Three maps.
//   Bo5 (Grand Final): A bans, B bans, B picks, A picks, A picks, B picks, A bans, B bans, random of the last 2. Five.
// The show match (4v4) keeps its old way: Arabia is the admin map (game 1, not drafted); its own eight maps, the
// pool from before December 2026: A bans, B bans, B picks, A picks (Bo5: then A picks, B picks).
// Civ draft (once per set): two bans each, then a civ for every player in every game, so no
//   player repeats a civ in the set: players x games picks per team (3v3 Bo3: 9, 3v3 Bo5: 15,
//   4v4 Bo3: 12), all in a snake: bans A B B A, picks A B B A A B B A ... Bans and picks are global,
//   so a civ banned or taken by one team is gone for both: no mirror civs. (56 civs: the biggest,
//   the Bo5 final, uses 4 + 30.)
// Team A is aoe2cm's "host", team B its "guest". aoe2cm gives each turn 30 seconds,
// then picks at random.

import { PUBLIC_SITE } from "./site";

export type CmKind = "maps" | "civs";

/** Saved on aoe2cm.net (POST /api/preset/new), so the drafts are grouped under them there. */
export const PRESET_IDS: Record<CmKind, string> = { maps: "vgidF", civs: "PSqdq" };
/** The Bo5 (Grand Final) map draft. */
export const MAPS_BO5_PRESET_ID = "NkKDF";
/** The saved preset a draft belongs to on aoe2cm ("" for the civ drafts: their size varies by set). */
export const presetId = (kind: CmKind, bestOf = 3, size = 3) => (kind !== "maps" ? "" : size >= 4 ? (bestOf >= 5 ? SHOW_MAPS_PRESET.bo5 : SHOW_MAPS_PRESET.bo3) : bestOf >= 5 ? MAPS_BO5_PRESET_ID : PRESET_IDS.maps);
/** Civ picks per team: one civ for each player in each game. */
export const civPicks = (bestOf = 3, size = 3) => size * bestOf;

/** The show match's admin map: its game 1, never drafted. The tournament has none (its game 1 is the draft's random map). */
export const ADMIN_MAP = "Arabia";
/** The tournament's ten maps, all drafted (the LOS6 Map Pack, December 2026; lib/maps.ts has their pictures and facts). */
export const DRAFT_MAPS = ["Arabia", "Arena", "Black Forest", "Front Line", "Hideout", "Land Nomad", "Grand Bara", "Menindee", "Team Acropolis", "Tres Leches"];
/** A set's admin map (game 1, not drafted): Arabia in the show match, none in the tournament. */
export const adminMap = (size = 3): string | null => (size >= 4 ? ADMIN_MAP : null);
/** Every map a set can play: the show match's admin map and its eight, or the tournament's ten. */
export const poolMaps = (size = 3) => (size >= 4 ? [ADMIN_MAP, ...SHOW_DRAFT_MAPS] : DRAFT_MAPS);
/** The show match (4v4) keeps the pool from before December 2026, with Arabia as its admin map. */
export const SHOW_DRAFT_MAPS = ["Hideout", "Arena", "Black Forest", "Chaos Pit", "African Clearing", "Land Nomad", "Lombardia", "Front Line"];
/** The maps drafted in a series: the show match's (4 players a team) or the tournament's. */
export const draftMaps = (size = 3) => (size >= 4 ? SHOW_DRAFT_MAPS : DRAFT_MAPS);
/** The show match's saved map-draft presets on aoe2cm.net (made for that pool, before December 2026). */
const SHOW_MAPS_PRESET = { bo3: "SPxZO", bo5: "qeRwT" };
/** aoe2cm.net has no art for these: their picture comes from our site (public/brand/maps, deployed). */
const NOT_ON_AOE2CM: Record<string, string> = { Menindee: `${PUBLIC_SITE}/brand/maps/menindee.webp` };

/** Every civ in the LOS6 civ draft (aoe2cm's "all active civs" plus Danes, Saxons, Varangians), alphabetical. */
export const CIVS = [
  "Armenians", "Aztecs", "Bengalis", "Berbers", "Bohemians", "Britons", "Bulgarians", "Burgundians", "Burmese", "Byzantines",
  "Celts", "Chinese", "Cumans", "Danes", "Dravidians", "Ethiopians", "Franks", "Georgians", "Goths", "Gurjaras", "Hindustanis",
  "Huns", "Incas", "Italians", "Japanese", "Jurchens", "Khitans", "Khmer", "Koreans", "Lithuanians", "Magyars",
  "Malay", "Malians", "Mapuche", "Mayans", "Mongols", "Muisca", "Persians", "Poles", "Portuguese", "Romans",
  "Saracens", "Saxons", "Shu", "Sicilians", "Slavs", "Spanish", "Tatars", "Teutons", "Tupi", "Turks", "Varangians",
  "Vietnamese", "Vikings", "Wei", "Wu",
];
/** aoe2cm's code for the civ pool: its "all active civs" set plus Danes, Saxons and Varangians (the code The
 *  League's later civ drafts used, December 2026). */
const ALL_ACTIVE_CIVS = "7e3e3fffffffefff";

/** aoe2cm's id for a map option ("Black Forest" → "black-forest"); civs use their name. */
export const mapId = (name: string) => name.toLowerCase().replace(/[^a-z]/g, "-");
/** Self-hosted copies of aoe2cm's civ art (public/brand/civs): emblem and unique-unit portrait. */
export const civEmblem = (civ: string) => `/brand/civs/${civ.toLowerCase()}-emblem.webp`;
export const civPortrait = (civ: string) => `/brand/civs/${civ.toLowerCase()}.webp`;

type Side = "HOST" | "GUEST" | "NONE";
const turn = (player: Side, action: "BAN" | "PICK", n: number) => ({
  id: `los6-${n}`, player, executingPlayer: player, action, exclusivity: "GLOBAL",
  hidden: false, parallel: false, categories: ["default"], poolId: "default",
});
const snake = (first: Side, n: number) => Array.from({ length: n }, (_, i): Side => ((Math.floor((i + 1) / 2) % 2 === 0) === (first === "HOST") ? "HOST" : "GUEST"));
const mapOption = (name: string) => {
  const u = NOT_ON_AOE2CM[name] ?? `/images/maps/${mapId(name)}.png`; // aoe2cm's own map art, so its site shows them too
  return { id: mapId(name), name, imageUrls: { unit: u, emblem: u, animated_left: u, animated_right: u }, i18nPrefix: "", category: "default" };
};

/** size: players per team (3; 4 in the show match): the civ draft has a pick per player per game. */
export function cmPreset(kind: CmKind, bestOf = 3, size = 3) {
  const id = presetId(kind, bestOf, size) || undefined;
  if (kind === "maps") {
    const bo5 = bestOf >= 5, show = size >= 4;
    const order: [Side, "BAN" | "PICK"][] = show
      ? [["HOST", "BAN"], ["GUEST", "BAN"], ["GUEST", "PICK"], ["HOST", "PICK"], ...(bo5 ? [["HOST", "PICK"], ["GUEST", "PICK"]] as [Side, "PICK"][] : [])]
      : bo5
        ? [["HOST", "BAN"], ["GUEST", "BAN"], ["GUEST", "PICK"], ["HOST", "PICK"], ["HOST", "PICK"], ["GUEST", "PICK"], ["HOST", "BAN"], ["GUEST", "BAN"], ["NONE", "PICK"]]
        : [["HOST", "BAN"], ["GUEST", "BAN"], ["GUEST", "PICK"], ["HOST", "PICK"], ["HOST", "BAN"], ["GUEST", "BAN"], ["GUEST", "BAN"], ["HOST", "BAN"], ["NONE", "PICK"]];
    return {
      name: `LOS6 · ${show ? "Show match map draft" : "Map draft"} (Bo${bo5 ? 5 : 3}, ${show ? "Arabia admin" : "random game 1"})`, presetId: id,
      pools: [{ id: "default", name: "Default", draftOptions: draftMaps(size).map(mapOption) }],
      turns: order.map(([p, a], i) => turn(p, a, i + 1)),
      categoryLimits: { pick: {}, ban: {} },
    };
  }
  const bans = snake("HOST", 4).map((p, i) => turn(p, "BAN", i + 1));
  const picks = snake("HOST", civPicks(bestOf, size) * 2).map((p, i) => turn(p, "PICK", i + 5));
  return {
    name: `LOS6 · Civ draft (${size}v${size} Bo${bestOf}, ${civPicks(bestOf, size)} picks each)`, presetId: id,
    pools: [{ id: "default", name: "Default", encodedCivilisations: ALL_ACTIVE_CIVS }],
    turns: [...bans, ...picks],
    categoryLimits: { pick: {}, ban: {} },
  };
}
