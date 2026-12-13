// Made-up crew notes for the simulator's instant skip (lib/simInstant.ts): what the broadcast crew would have written
// on a game (lib/gameNotes.ts), from templates filled with that game's real line-up, map and result. Each simulated
// team has a signature plan (fixed by its name) that its notes keep coming back to, and the plan a civ runs follows its
// type and the player's position, so the competitive intelligence has patterns to find, like after a real day.

import type { GameCiv, Side } from "./seriesGames";
import { civInfo } from "./teamSheets";
import { NOTE_CHARS, NOTE_LINES } from "./gameNotes";

const hash = (t: string) => { let h = 2166136261; for (const ch of t) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };
const pick = <T,>(l: T[]) => l[Math.floor(Math.random() * l.length)];

/** The plans a civ of each kind runs, flank and pocket. */
const PLANS: [RegExp, { flank: string[]; pocket: string[] }][] = [
  [/Cavalry Archer/, { flank: ["scouts into fast castle cav archers", "a fast castle into mass cav archers"], pocket: ["fast castle cav archers with Bloodlines first"] }],
  [/Camel/, { flank: ["a scout rush into camels"], pocket: ["fast castle camels to counter their knights"] }],
  [/Elephant/, { flank: ["a long boom into elephants"], pocket: ["a fast castle elephant timing"] }],
  [/Cavalry/, { flank: ["a scout rush into knights"], pocket: ["a fast castle into double-stable knights", "a fast castle knight boom off three TCs"] }],
  [/Foot Archer|Archer/, { flank: ["men-at-arms into archers", "straight archers into crossbows"], pocket: ["a fast castle into mass crossbows"] }],
  [/Infantry/, { flank: ["a drush into militia pressure", "men-at-arms into long swords at the front"], pocket: ["a fast castle into eagles and siege"] }],
  [/Gunpowder/, { flank: ["a long boom into hand cannons"], pocket: ["a fast imperial with bombard cannons"] }],
  [/Defensive/, { flank: ["a tower rush on their flank's wood line", "a castle drop forward"], pocket: ["a walled boom into a fast castle"] }],
  [/Monk/, { flank: ["monks and mangonels to hold the flank"], pocket: ["a relic grab with monks off a fast castle"] }],
  [/Siege/, { flank: ["a ram push behind a few archers"], pocket: ["a castle-age ram push with the flank"] }],
  [/Naval/, { flank: ["scouts into skirmishers"], pocket: ["a fast castle into knights"] }],
];
function planFor(civ: string, position: string | null | undefined) {
  const type = civInfo(civ)?.type ?? "";
  const p = PLANS.find(([re]) => re.test(type))?.[1] ?? { flank: ["a scout opening into archers"], pocket: ["a fast castle into knights"] };
  return pick(position === "pocket" ? p.pocket : p.flank);
}
/** A civ's unique unit, plain ("Mangudai"), if the data knows it. */
const uniqueUnit = (civ: string) => civInfo(civ)?.units.split(",")[0]?.replace(/\s*\(.*$/, "").trim() || null;

/** A simulated team's signature plan, by its name: the one its notes keep coming back to. */
const SIGNATURES = [
  "a coordinated drush on one flank", "a fast imperial with trebuchets", "an early forward tower on the enemy flank",
  "a pocket that goes up first and feeds the flanks", "early walls and a three-TC boom", "a scout-rush into a castle drop",
  "a feudal all-in on one flank", "an archer flood off two ranges", "trading the middle for the gold and holding it",
];
export const signatureOf = (team: string) => SIGNATURES[hash(team + "|sig") % SIGNATURES.length];

type Ctx = {
  map: string; game: number; won: Side; teams: Record<Side, string>; civs: GameCiv[];
};

const TAGS = { strat: "Unique strat", turn: "Turning point", comeback: "Comeback", play: "Stand-out play", mistake: "Big mistake", surprise: "Surprise civ use" } as const;

/** 0, 1 or 2 notes for one game (most games get one), each `{ body, tags }` and within the note limits. */
export function simNotes(c: Ctx): { body: string; tags: string[] }[] {
  const lost: Side = c.won === "a" ? "b" : "a";
  const of = (side: Side) => c.civs.filter((x) => x.side === side);
  const W = of(c.won), L = of(lost);
  if (!W.length || !L.length) return [];
  const w = pick(W), l = pick(L);
  const wPocket = W.find((x) => x.position === "pocket") ?? w;
  const lFlank = L.find((x) => x.position === "flank") ?? l;
  const min = () => 8 + Math.floor(Math.random() * 28);
  const who = (x: GameCiv) => `${x.player ?? "?"} (${x.civ})`;
  const poss = (t: string) => (t.endsWith("s") ? `${t}'` : `${t}'s`);
  const uu = uniqueUnit(w.civ);
  const sig = signatureOf(c.teams[c.won]);
  const lsig = signatureOf(c.teams[lost]);

  const wins: [() => string, string[]][] = [
    [() => `${c.teams[c.won]} went for ${sig} again. ${who(w)} led it and ${c.teams[lost]} had no answer by min ${min()}.`, [TAGS.strat]],
    [() => `${who(w)} opened ${planFor(w.civ, w.position)} on the ${w.position ?? "flank"}. It broke ${who(lFlank)} by min ${14 + Math.floor(Math.random() * 16)}.`, [TAGS.strat, TAGS.turn]],
    [() => `Turning point: the fight in the middle of ${c.map} at min ${min()}. ${who(wPocket)} arrived just in time and ${c.teams[c.won]} took the map.`, [TAGS.turn]],
    [() => `${who(w)} played ${planFor(w.civ, w.position)} and boomed behind it. ${c.teams[lost]} spent too long on walls.`, [TAGS.strat]],
    ...(uu ? [[() => `${who(w)} massed ${uu}s in imp and won every big fight from min ${25 + Math.floor(Math.random() * 15)}.`, [TAGS.play]]] as [() => string, string[]][] : []),
    [() => `Comeback: ${c.teams[lost]} were well ahead until min ${18 + Math.floor(Math.random() * 15)}. Then ${who(w)} cleaned up their army and ${c.teams[c.won]} turned it.`, [TAGS.comeback, TAGS.turn]],
    [() => `${who(w)} played ${w.civ} off-meta: ${planFor(w.civ, w.position === "pocket" ? "flank" : "pocket")} from the ${w.position ?? "flank"}. It caught ${c.teams[lost]} out.`, [TAGS.surprise, TAGS.strat]],
  ];
  const losses: [() => string, string[]][] = [
    [() => `Big mistake: ${who(l)} lost most of their villagers to a raid at min ${min()} and never caught up.`, [TAGS.mistake]],
    [() => `${c.teams[lost]} tried ${lsig} but ${c.teams[c.won]} scouted it early and walled. It cost them the game.`, [TAGS.mistake, TAGS.strat]],
    [() => `${who(lFlank)} was left alone on their flank twice. ${poss(c.teams[lost])} pocket didn't come over in time.`, [TAGS.mistake]],
    [() => `${who(l)} went ${planFor(l.civ, l.position)}. It looked strong but ran out of gold on ${c.map} by min ${20 + Math.floor(Math.random() * 15)}.`, [TAGS.strat]],
  ];

  const out: { body: string; tags: string[] }[] = [];
  const roll = Math.random();
  const n = roll < 0.12 ? 0 : roll < 0.8 ? 1 : 2;
  const used = new Set<number>();
  for (let i = 0; i < n; i++) {
    // the first note is about the winners most of the time; a second one about what the losers did wrong
    const list = i === 0 && Math.random() < 0.75 ? wins : losses;
    let k = Math.floor(Math.random() * list.length), guard = 0;
    while (used.has(k + (list === wins ? 0 : 100)) && guard++ < 10) k = Math.floor(Math.random() * list.length);
    used.add(k + (list === wins ? 0 : 100));
    const [f, tags] = list[k];
    const body = f().slice(0, NOTE_CHARS).split("\n").slice(0, NOTE_LINES).join("\n");
    out.push({ body, tags });
  }
  return out;
}
