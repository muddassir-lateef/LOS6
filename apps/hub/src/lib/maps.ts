// The LOS6 map pool. Arabia is the admin pick; the other eight are drafted on
// aoe2cm (bans, then picks). Icons are the in-game map previews from the AoE2 wiki
// (transparent diamonds), in /brand/maps/. Facts from ageofempires.fandom.com.

export type MapKind = "admin" | "closed" | "hybrid" | "open";
export type PoolMap = { slug: string; name: string; kind: MapKind; hook: string; facts: string[] };

export const KIND_LABEL: Record<MapKind, string> = { admin: "Admin pick", closed: "Closed", hybrid: "Hybrid · nomad start", open: "Open" };

export const MAP_POOL: PoolMap[] = [
  { slug: "arabia", name: "Arabia", kind: "admin", hook: "Open desert with hills and cliffs. Nowhere to hide.", facts: ["The classic competitive map", "Gold 7 + 5 + 5 tiles · stone 5 + 4", "Small woodlines: aggression from the Feudal Age"] },
  { slug: "hideout", name: "Hideout", kind: "closed", hook: "Palisade-walled bases, the forest in the middle.", facts: ["Palisades are weak: Feudal rushes still land", "Relics outside the walls"] },
  { slug: "arena", name: "Arena", kind: "closed", hook: "Stone-walled bases around a wide open centre.", facts: ["Safe start: fast Castle Age and booms", "Relics always in the middle"] },
  { slug: "black-forest", name: "Black Forest", kind: "closed", hook: "A sea of trees. Narrow paths, huge late fights.", facts: ["Chokepoints are easy to wall", "Clearings hide gold, stone and relics"] },
  { slug: "chaos-pit", name: "Chaos Pit", kind: "closed", hook: "Trapped in a ring of trees. All the gold is outside.", facts: ["About 8 minutes to chop your way out", "Pagodas with berries and chickens inside"] },
  { slug: "african-clearing", name: "African Clearing", kind: "hybrid", hook: "Nomad savanna: no berries, ponds full of fish.", facts: ["No Town Center at the start", "Shore fish make very fast Castle Age"] },
  { slug: "land-nomad", name: "Land Nomad", kind: "hybrid", hook: "Three scattered villagers. Pick a spot, build a TC.", facts: ["No water, no berries", "Treaty until every TC is up (max 5 min)"] },
  { slug: "lombardia", name: "Lombardia", kind: "open", hook: "Snowy hills; allies start side by side.", facts: ["8 cows instead of sheep", "Thin woodlines: walls don't hold"] },
  { slug: "front-line", name: "Front Line", kind: "open", hook: "Teams packed in the middle, face to face.", facts: ["Pine forest walls on both edges", "Fighting from the first minutes"] },
];

export const mapIcon = (slug: string) => `/brand/maps/${slug}.webp`;
const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
/** Our pool map for a name from aoe2cm ("Black Forest", "FrontLine", "black_forest"...). */
export const findMap = (name: string | null | undefined) => (name ? MAP_POOL.find((m) => norm(m.name) === norm(name) || norm(m.slug) === norm(name)) : undefined);
