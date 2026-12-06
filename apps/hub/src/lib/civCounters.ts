// What beats a civ, and which civs answer it (the cabin screen's civ draft, pages/Cabin.tsx), from each civ's type and
// missing units in civRef.json (aoe2techtree). Rules of thumb only: a civ's type says what it's best at, and the
// counter needs the units to do it (a cavalry answer without Paladin or Heavy Camel is a weak one).

import REF from "./civRef.json";

type Rule = { beats: string; by: string[]; needs: string[] };
/** for each civ type: the units that beat it, the civ types that bring them, the units that make it work */
const RULES: Record<string, Rule> = {
  "Cavalry": { beats: "Halberdiers, camels, monks", by: ["Camel", "Infantry", "Monk", "Elephant"], needs: ["Halberdier", "Heavy Camel Rider"] },
  "Cavalry Archer": { beats: "Skirmishers, Hussars, Onagers", by: ["Archer", "Cavalry", "Siege"], needs: ["Hussar", "Siege Onager"] },
  "Archer": { beats: "Skirmishers, Knights, Onagers, rams", by: ["Cavalry", "Siege", "Infantry"], needs: ["Paladin", "Siege Onager"] },
  "Foot Archer": { beats: "Skirmishers, Knights, Onagers, rams", by: ["Cavalry", "Siege", "Infantry"], needs: ["Paladin", "Siege Onager"] },
  "Infantry": { beats: "Archers, Hand Cannoneers, Cataphracts", by: ["Archer", "Foot Archer", "Gunpowder", "Cavalry Archer"], needs: ["Arbalester", "Hand Cannoneer"] },
  "Camel": { beats: "Champions, archers, Halberdiers", by: ["Infantry", "Archer", "Foot Archer"], needs: ["Champion", "Arbalester"] },
  "Elephant": { beats: "Halberdiers, monks, camels", by: ["Monk", "Infantry", "Camel"], needs: ["Halberdier", "Redemption"] },
  "Monk": { beats: "Hussars, Eagles, fast raids", by: ["Cavalry", "Cavalry Archer"], needs: ["Hussar"] },
  "Gunpowder": { beats: "Knights, Skirmishers, Onagers", by: ["Cavalry", "Siege", "Archer"], needs: ["Paladin", "Siege Onager"] },
  "Siege": { beats: "Cavalry raids, Bombard Cannons", by: ["Cavalry", "Gunpowder", "Cavalry Archer"], needs: ["Hussar", "Bombard Cannon"] },
  "Defensive": { beats: "Siege pushes and a bigger boom", by: ["Siege", "Gunpowder", "Infantry"], needs: ["Siege Ram", "Bombard Cannon"] },
  "Counter-Units": { beats: "Heavy infantry and monks", by: ["Infantry", "Monk"], needs: ["Champion"] },
};

type Civ = { type: string; lacks: string[] };
const civs = (REF as { civs: Record<string, Civ> }).civs;
/** "Infantry and Naval civilization" -> ["Infantry"] (naval left out: LOS6 maps are land only) */
export const typesOf = (civ: string) => (civs[civ]?.type ?? "").replace(/ civilization$/i, "").split(/ and |, /).map((t) => t.trim()).filter((t) => t && t !== "Naval");

export type Counter = { civ: string; beats: string; answers: { civ: string; ours: boolean }[] };

/**
 * For one of their civs: what beats it, and the best answers among `ours` (civs we already drafted) and `free`
 * (still free in the draft), ours first. A candidate scores for each matching type and loses for missing the units.
 */
export function counterOf(civ: string, ours: string[], free: string[]): Counter | null {
  const rules = typesOf(civ).map((t) => RULES[t]).filter(Boolean);
  if (!rules.length) return null;
  const score = (c: string) => {
    const t = typesOf(c), lacks = civs[c]?.lacks ?? [];
    let n = 0;
    for (const r of rules) {
      // the first type listed is the strongest answer
      const at = r.by.findIndex((b) => t.includes(b));
      if (at >= 0) n += 3 - 0.6 * at;
      if (r.needs.every((u) => lacks.includes(u))) n -= 2; // has none of the units that make it work
      else if (r.needs.some((u) => lacks.includes(u))) n -= 0.5;
    }
    return n;
  };
  const rank = (list: string[], isOurs: boolean) => list.filter((c) => c !== civ).map((c) => ({ civ: c, ours: isOurs, s: score(c) })).filter((x) => x.s > 0);
  const answers = [...rank(ours, true).sort((a, b) => b.s - a.s).slice(0, 2), ...rank(free, false).sort((a, b) => b.s - a.s).slice(0, 3)];
  return { civ, beats: rules.map((r) => r.beats).join("; "), answers: answers.map(({ civ: c, ours: o }) => ({ civ: c, ours: o })) };
}
