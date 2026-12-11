// The LOS6 map pool (December 2026): ten maps, all drafted on our draft page (aoe2cm): bans and picks, then the
// draft picks game 1 at random from the last two (lib/cmPresets.ts). No admin map (the show match keeps Arabia as one). The maps players load come from the LOS6 Map Pack mod (mods/build_los6_map_pack.py): the
// game's own Arabia, Arena, Black Forest, Hideout and Land Nomad, plus Front Line, Grand Bara, Menindee, Team
// Acropolis and Tres Leches from The League 2026 map pack, standard 3-villager versions.
// Icons in /brand/maps/: the in-game map previews (AoE2 wiki) for the older maps; the new four are the map pack's
// own minimaps. Facts for the older maps from ageofempires.fandom.com; for the new four, from their map scripts.

export type MapKind = "closed" | "nomad" | "open";
export type PoolMap = { slug: string; name: string; kind: MapKind; hook: string; facts: string[] };

export const KIND_LABEL: Record<MapKind, string> = { closed: "Closed", nomad: "Nomad", open: "Open" };

export const MAP_POOL: PoolMap[] = [
  { slug: "arabia", name: "Arabia", kind: "open", hook: "Open desert with hills and cliffs. Nowhere to hide.", facts: ["The classic competitive map", "Your own gold and stone close by, smaller piles further out", "Small woodlines: aggression from the Feudal Age"] },
  { slug: "arena", name: "Arena", kind: "closed", hook: "Stone-walled bases around a wide open centre.", facts: ["Safe start: fast Castle Age and booms", "Relics always in the middle"] },
  { slug: "black-forest", name: "Black Forest", kind: "closed", hook: "A sea of trees. Narrow paths, huge late fights.", facts: ["Chokepoints are easy to wall", "Clearings hide gold, stone and relics"] },
  { slug: "front-line", name: "Front Line", kind: "open", hook: "Teams packed in the middle, face to face.", facts: ["Pine forest walls on both edges", "Fighting from the first minutes"] },
  { slug: "hideout", name: "Hideout", kind: "closed", hook: "Palisade-walled bases, the forest in the middle.", facts: ["Palisades are weak: Feudal rushes still land", "Relics outside the walls"] },
  { slug: "land-nomad", name: "Land Nomad", kind: "nomad", hook: "Three scattered villagers. Pick a spot, build a TC.", facts: ["No water, no berries", "Treaty until every TC is up (max 5 min)"] },
  { slug: "grand-bara", name: "Grand Bara", kind: "open", hook: "African savanna: bases in a ring around an open middle.", facts: ["Gold piles and relics in the middle", "Baobab forests round the outside", "Elephants and rhinos to hunt near home"] },
  { slug: "menindee", name: "Menindee", kind: "open", hook: "The outback: each team shares a forest, open plains around it.", facts: ["Forest along the top and bottom edges", "Six ponds out on the plains", "Emus to hunt"] },
  { slug: "team-acropolis", name: "Team Acropolis", kind: "open", hook: "Each team shares a raised hilltop. Hold the high ground.", facts: ["Bases up on the hill, the open map below", "Relics in the middle, away from the hilltops"] },
  { slug: "tres-leches", name: "Tres Leches", kind: "open", hook: "Three bands of land between two seas.", facts: ["Seas along the top and bottom, plus four lakes", "Water buffalo instead of sheep", "Seven relics"] },
];

/** The show match keeps the map pool from before December 2026 (lib/cmPresets.ts SHOW_DRAFT_MAPS): these three
 *  are in it but not in the tournament's. */
export const SHOW_ONLY_MAPS: PoolMap[] = [
  { slug: "chaos-pit", name: "Chaos Pit", kind: "closed", hook: "Trapped in a ring of trees. All the gold is outside.", facts: ["About 8 minutes to chop your way out", "Pagodas with berries and chickens inside"] },
  { slug: "african-clearing", name: "African Clearing", kind: "nomad", hook: "Nomad savanna: no berries, ponds full of fish.", facts: ["No Town Center at the start", "Shore fish make very fast Castle Age"] },
  { slug: "lombardia", name: "Lombardia", kind: "open", hook: "Snowy hills; allies start side by side.", facts: ["8 cows instead of sheep", "Thin woodlines: walls don't hold"] },
];
/** Every map either pool uses, for looking one up by name. */
const ALL_MAPS = [...MAP_POOL, ...SHOW_ONLY_MAPS];

export const mapIcon = (slug: string) => `/brand/maps/${slug}.webp`;
/** The in-game picture of a pool map, the same as the team book's (a 2:1 picture; the show-only maps fall back to their icon). */
const PICS = new Set(["arabia", "arena", "black-forest", "front-line", "grand-bara", "hideout", "land-nomad", "menindee", "team-acropolis", "tres-leches"]);
export const mapPic = (slug: string) => (PICS.has(slug) ? `/brand/maps/detail/${slug}.webp` : mapIcon(slug));
/** How many maps are in the pool (all drafted), in words: "ten". */
export const DRAFTED_WORD = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"][MAP_POOL.length] ?? String(MAP_POOL.length);
const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
/** Our pool map for a name from aoe2cm ("Black Forest", "FrontLine", "black_forest"...). */
export const findMap = (name: string | null | undefined) => (name ? ALL_MAPS.find((m) => norm(m.name) === norm(name) || norm(m.slug) === norm(name)) : undefined);
