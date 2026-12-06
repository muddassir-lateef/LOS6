// Archer and cavalry civs for the civ draft's labels and counts (pages/Draft.tsx), from the game's own tech tree
// (civRef.json, built from aoe2techtree by scripts/build-civ-ref.mjs):
//   Archer civ:   Arbalester, fully upgraded at the Blacksmith (Bracer and Ring Archer Armor).
//   Cavalry civ:  Cavalier, fully upgraded at the Blacksmith (Blast Furnace and Plate Barding Armor).
//   Paladin civ:  the same, with Paladin (or the Persians' Savar): the best cavalry.
// What a civ still misses at the Archery Range or Stable (Thumb Ring, Bloodlines, Husbandry) is a note, not a
// disqualifier: some civs get it from a bonus instead.

import REF from "./civRef.json";

const civs = (REF as { civs: Record<string, { lacks: string[] }> }).civs;

export type CivRole = {
  archer: boolean;
  cav: "paladin" | "cavalier" | null;
  /** e.g. "Arbalester, no Thumb Ring" · "Paladin, no Bloodlines" */
  notes: string[];
};

const cache = new Map<string, CivRole>();

export function civRole(civ: string): CivRole {
  const hit = cache.get(civ);
  if (hit) return hit;
  const l = new Set(civs[civ]?.lacks ?? ["Arbalester", "Cavalier"]);
  const archer = !l.has("Arbalester") && !l.has("Bracer") && !l.has("Ring Archer Armor");
  const cavFull = !l.has("Cavalier") && !l.has("Blast Furnace") && !l.has("Plate Barding Armor");
  const cav = cavFull ? (l.has("Paladin") ? "cavalier" : "paladin") : null;
  const notes: string[] = [];
  if (archer) notes.push(`Full Arbalester${l.has("Thumb Ring") ? ", no Thumb Ring" : ""}`);
  if (cav) {
    const miss = ["Bloodlines", "Husbandry"].filter((t) => l.has(t));
    notes.push(`Full ${cav === "paladin" ? "Paladin" : "Cavalier"}${miss.length ? `, no ${miss.join(" or ")}` : ""}`);
  }
  const r = { archer, cav, notes } as CivRole;
  cache.set(civ, r);
  return r;
}

/** A team's picks counted: archer civs, cavalry civs (Paladin ones included) and Paladin civs. */
export function roleCounts(picks: string[]) {
  const rs = picks.map(civRole);
  return { archer: rs.filter((r) => r.archer).length, cav: rs.filter((r) => r.cav).length, paladin: rs.filter((r) => r.cav === "paladin").length };
}
