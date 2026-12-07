// A captain's own civ categories for the civ draft (pages/DraftCats.tsx, pages/Draft.tsx): groups they make
// themselves, like "Cavalry", "Archers" or "Arabia", with any civs in them (a civ can be in several). They're
// built while the civ draft waits for both captains to be ready, then drive the draft's filters and the dots on
// each tile. Private to the team: kept on this device only (localStorage, per team, so they're there next set;
// a team new to the device starts from the last ones saved on it), never sent anywhere, so the other team and
// the stream never see them.

import { useCallback, useEffect, useState } from "react";
import { CIVS } from "./cmPresets";
import { civRole } from "./civRoles";

export type CivCat = { id: string; name: string; color: string; civs: string[] };

/** Distinct on the dark board, and readable as small dots. */
export const CAT_COLORS = ["#d4b26a", "#7fa3cc", "#8fbf8a", "#cc8a76", "#ad97cf", "#cfa067", "#7fbcb5", "#c793ad"];
const OLD_COLORS = ["#e0b64f", "#4f9be0", "#5fbf73", "#e0574a", "#b07be0", "#e08a3c", "#4fc9c0", "#e07bb4"];

const keyOf = (team: string) => `los6-civcats:${team.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
/** the categories last saved on this device, by any team: a team's first set here starts from them */
const LAST = "los6-civcats:last";
const newId = () => Math.random().toString(36).slice(2, 9);

function read(key: string): CivCat[] | null {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return null;
    const v = JSON.parse(raw);
    if (!Array.isArray(v)) return null;
    // categories saved with the first, brighter colours take the quieter ones
    return v.filter((c) => c && typeof c.name === "string" && Array.isArray(c.civs))
      .map((c) => { const i = OLD_COLORS.indexOf(c.color); return i < 0 ? c : { ...c, color: CAT_COLORS[i] }; });
  } catch { return null; }
}
/** This team's categories from last time; a team new to this device starts from the last ones saved here. */
const load = (team: string): CivCat[] => read(keyOf(team)) ?? read(LAST) ?? [];

export function useCivCats(team: string | null) {
  const [cats, setCats] = useState<CivCat[]>(() => (team ? load(team) : []));
  useEffect(() => { setCats(team ? load(team) : []); }, [team]);
  const save = useCallback((next: CivCat[] | ((c: CivCat[]) => CivCat[])) => {
    setCats((cur) => {
      const v = typeof next === "function" ? next(cur) : next;
      if (team) { try { const j = JSON.stringify(v); localStorage.setItem(keyOf(team), j); localStorage.setItem(LAST, j); } catch { /* private mode: kept for this visit */ } }
      return v;
    });
  }, [team]);
  return [cats, save] as const;
}

export const nextColor = (cats: CivCat[]) => CAT_COLORS.find((c) => !cats.some((x) => x.color === c)) ?? CAT_COLORS[cats.length % CAT_COLORS.length];

export const makeCat = (cats: CivCat[], name: string, civs: string[] = []): CivCat => ({ id: newId(), name, color: nextColor(cats), civs });

/** A starting point the captain can change: the tech tree's archer and cavalry civs (lib/civRoles.ts). */
export function techTreeCats(cats: CivCat[]): CivCat[] {
  const out = [...cats];
  const add = (name: string, civs: string[]) => { if (!out.some((c) => c.name.toLowerCase() === name.toLowerCase())) out.push(makeCat(out, name, civs)); };
  add("Archers", CIVS.filter((c) => civRole(c).archer));
  add("Cavalry", CIVS.filter((c) => civRole(c).cav));
  add("Paladin", CIVS.filter((c) => civRole(c).cav === "paladin"));
  return out;
}

/** The categories a civ is in, in the captain's order. */
export const catsOf = (cats: CivCat[], civ: string) => cats.filter((c) => c.civs.includes(civ));
