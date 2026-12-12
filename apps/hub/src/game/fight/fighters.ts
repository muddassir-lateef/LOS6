// The fighters' move lists. Timings are in frames at 60 a second. Every special and super plays its voice line
// (a clip in /fight/audio, cut by videos/fighter/tools/cuts.mjs); LINES has the captions.
import type { FighterDef, HitDef, MoveDef } from "./types";

const hit = (o: Partial<HitDef> & Pick<HitDef, "box" | "damage">): HitDef => ({ level: "mid", hitstun: 18, blockstun: 12, push: 6, ...o });

// The normals both fighters share the shape of (different numbers per fighter).
function normals(o: { reach: number; heavyReach: number; dmg: number }): Record<string, MoveDef> {
  return {
    light: { id: "light", anim: "light", frames: 18, active: [5, 8], sfx: "whoosh",
      hit: hit({ box: { x: 30, y: -150, w: o.reach, h: 40 }, damage: o.dmg, hitstun: 16, blockstun: 10, push: 5 }) },
    heavy: { id: "heavy", anim: "heavy", frames: 32, active: [10, 14], sfx: "whoosh",
      // reaches up over the head as well: the anti-air answer to a jump-in
      hit: hit({ box: { x: 30, y: -215, w: o.heavyReach, h: 145 }, damage: o.dmg * 2.2, hitstun: 24, blockstun: 16, push: 12 }) },
    crouchLight: { id: "crouchLight", anim: "crouchLight", frames: 18, active: [5, 8], sfx: "whoosh",
      hit: hit({ box: { x: 30, y: -40, w: o.reach, h: 40 }, damage: o.dmg * 0.8, level: "low", hitstun: 15, blockstun: 10, push: 5 }) },
    crouchHeavy: { id: "crouchHeavy", anim: "crouchHeavy", frames: 38, active: [11, 15], sfx: "whoosh",
      hit: hit({ box: { x: 20, y: -30, w: o.heavyReach + 20, h: 30 }, damage: o.dmg * 1.8, level: "low", knockdown: true, blockstun: 16, push: 10 }) },
    airLight: { id: "airLight", anim: "airLight", frames: 20, active: [4, 12], air: true, sfx: "whoosh",
      hit: hit({ box: { x: 20, y: -110, w: o.reach, h: 50 }, damage: o.dmg * 0.9, level: "overhead", hitstun: 18, blockstun: 10 }) },
    airHeavy: { id: "airHeavy", anim: "airHeavy", frames: 26, active: [7, 14], air: true, sfx: "whoosh",
      hit: hit({ box: { x: 20, y: -80, w: Math.min(o.heavyReach, 115), h: 60 }, damage: o.dmg * 1.9, level: "overhead", hitstun: 22, blockstun: 14 }) },
  };
}

export const MALIK: FighterDef = {
  id: "malik",
  name: "Malik",
  title: "The Legend",
  colors: { body: "#f2efe6", trim: "#2f6b4f", skin: "#c68b5e", hair: "#2a1d14", legs: "#e6e1d3" },
  walk: 4.2, backWalk: 3.4, jumpV: -17, jumpX: 5.5, w: 70, h: 190,
  moves: {
    ...normals({ reach: 90, heavyReach: 115, dmg: 45 }),
    // Special: the goat throw. A slow, heavy projectile that knocks down.
    goat: { id: "goat", anim: "special1", frames: 46, throwAt: 18, line: "malik-goat",
      projectile: { kind: "goat", x: 60, y: -120, vx: 7.5, vy: -2, gravity: 0.08, life: 200, hits: 1, w: 70, h: 50,
        hit: hit({ box: { x: 0, y: 0, w: 0, h: 0 }, damage: 110, knockdown: true, blockstun: 18, push: 10 }) } },
    // Special + forward: the Tarzan swing. Leaps in and kicks; an overhead (block it standing).
    tarzan: { id: "tarzan", anim: "special2", frames: 56, kind: "tarzan", line: "malik-tarzan",
      move: { from: 6, to: 40, vx: 9.5, vy: -13 }, active: [22, 42],
      hit: hit({ box: { x: 10, y: -90, w: 110, h: 80 }, damage: 110, level: "overhead", knockdown: true, blockstun: 18, push: 14 }) },
    // Special + down: the mosquito cloud. Slow, lingers, hits 4 times for chip damage.
    machar: { id: "machar", anim: "special3", frames: 40, throwAt: 16, line: "malik-machar", sfx: "buzz",
      projectile: { kind: "mosquito", x: 70, y: -140, vx: 2.4, life: 200, hits: 4, w: 110, h: 90,
        hit: hit({ box: { x: 0, y: 0, w: 0, h: 0 }, damage: 28, hitstun: 14, blockstun: 8, push: 2, rehitEvery: 30 }) } },
    // Super: "Mera naam badal dena!" He roars and summons a giant flaming spirit goat that charges across the screen.
    super: { id: "super", anim: "super", frames: 80, throwAt: 34, cost: 1000, line: "malik-super", invuln: [0, 34], sfx: "stampede",
      projectile: { kind: "spirit", x: 40, y: -150, vx: 14, life: 110, hits: 5, w: 220, h: 190,
        hit: hit({ box: { x: 0, y: 0, w: 0, h: 0 }, damage: 62, hitstun: 22, blockstun: 12, push: 4, rehitEvery: 6 }) } },
    taunt: { id: "taunt", anim: "taunt", frames: 110, kind: "taunt", line: "malik-taunt" },
  },
  map: { light: "light", heavy: "heavy", crouchLight: "crouchLight", crouchHeavy: "crouchHeavy", airLight: "airLight", airHeavy: "airHeavy",
    special: "goat", specialFwd: "tarzan", specialDown: "machar", super: "super", taunt: "taunt" },
  lines: { intro: "malik-intro", round: "malik-round", round2: "malik-round2", win: "malik-win", lose: "malik-lose", revive: "malik-revive",
    lowHp: "malik-lowhp", throw: "malik-throw", hurt: "malik-hurt", perfect: "malik-perfect" },
};

export const INDY: FighterDef = {
  id: "indy",
  name: "Indy",
  title: "The Coin",
  colors: { body: "#3a4d8f", trim: "#e2b33c", skin: "#b97b52", hair: "#1c1410", legs: "#2b2b33" },
  walk: 4.6, backWalk: 3.8, jumpV: -17.5, jumpX: 6, w: 66, h: 192,
  moves: {
    ...normals({ reach: 88, heavyReach: 112, dmg: 47 }),
    // Special: the Indy Coin toss. One coin, flipped in a bouncing arc at body height: block it standing or crouching.
    coins: { id: "coins", anim: "special1", frames: 40, throwAt: 12, line: "indy-boom", sfx: "coin",
      projectile: { kind: "coin", x: 50, y: -110, vx: 7, vy: -5, gravity: 0.32, bounce: 0.55, life: 150, hits: 1, w: 34, h: 34,
        hit: hit({ box: { x: 0, y: 0, w: 0, h: 0 }, damage: 75, level: "mid", hitstun: 16, blockstun: 10, push: 5 }) } },
    // Special + forward: "Haan, tu aa na zara." Offers a handshake; if it grabs, a slam. Can't be blocked; jump it.
    handshake: { id: "handshake", anim: "special2", frames: 44, kind: "grab", line: "indy-handshake",
      move: { from: 4, to: 14, vx: 5 }, active: [10, 18],
      hit: hit({ box: { x: 20, y: -170, w: 75, h: 150 }, damage: 120, level: "grab", knockdown: true, push: 0 }) },
    // Special + down: "Main toh paida hi is cheez ke liye hoon." Takes up to 2 hits without flinching (half
    // damage), stores the damage, and pays it back with one big punch (only if it took something; supers and
    // grabs go through it).
    absorb: { id: "absorb", anim: "special3", frames: 62, kind: "absorb", line: "indy-absorb", sfx: "absorb",
      active: [56, 60],
      hit: hit({ box: { x: 30, y: -160, w: 110, h: 80 }, damage: 60, knockdown: true, blockstun: 18, push: 16 }) },
    // Super: "You poor person!" A goat stampede across the whole screen.
    super: { id: "super", anim: "super", frames: 80, throwAt: 30, cost: 1000, line: "indy-super", invuln: [0, 30], sfx: "stampede",
      projectile: { kind: "stampede", x: -80, y: -80, vx: 13, life: 150, hits: 5, w: 160, h: 130,
        hit: hit({ box: { x: 0, y: 0, w: 0, h: 0 }, damage: 75, hitstun: 20, blockstun: 10, push: 3, rehitEvery: 6 }) } },
    taunt: { id: "taunt", anim: "taunt", frames: 90, kind: "taunt", line: "indy-taunt" },
  },
  map: { light: "light", heavy: "heavy", crouchLight: "crouchLight", crouchHeavy: "crouchHeavy", airLight: "airLight", airHeavy: "airHeavy",
    special: "coins", specialFwd: "handshake", specialDown: "absorb", super: "super", taunt: "taunt" },
  lines: { intro: "indy-intro", round: "indy-round", round2: "indy-round2", win: "indy-win", lose: "indy-lose", lowHp: "indy-lowhp", slam: "indy-slam", throw: "indy-throw" },
};

// The staff fighter: long reach with the tent-pegging lance, slower to recover.
export const ZARYAB: FighterDef = {
  id: "zaryab",
  name: "Zaryab",
  title: "The Rider",
  colors: { body: "#1d1d1f", trim: "#c9a227", skin: "#c58c5e", hair: "#151515", legs: "#27355a" },
  walk: 4.0, backWalk: 3.3, jumpV: -16.5, jumpX: 5.2, w: 72, h: 192,
  moves: {
    ...normals({ reach: 130, heavyReach: 160, dmg: 38 }),
    // Special: "Maar maar maar!" A burst of lance jabs, up to four hits.
    neza: { id: "neza", anim: "special1", frames: 52, sfx: "lance", line: "zaryab-neza", active: [10, 26],
      hit: hit({ box: { x: 30, y: -150, w: 155, h: 45 }, damage: 26, hitstun: 14, blockstun: 8, push: 3, rehitEvery: 7 }) },
    // Special + forward: whistles for his horse and charges through with the lance lowered.
    charge: { id: "charge", anim: "special2", frames: 62, sfx: "gallop", line: "zaryab-charge", move: { from: 10, to: 44, vx: 13 }, active: [12, 44],
      hit: hit({ box: { x: 20, y: -190, w: 150, h: 170 }, damage: 120, knockdown: true, blockstun: 18, push: 14 }) },
    // Special + down: the whirlwind. Spins the lance overhead: an anti-air, several hits (it goes over a crouch).
    whirl: { id: "whirl", anim: "special3", frames: 60, sfx: "whoosh", line: "zaryab-whirl", active: [8, 38],
      hit: hit({ box: { x: -20, y: -260, w: 165, h: 150 }, damage: 20, hitstun: 14, blockstun: 8, push: 4, rehitEvery: 8 }) },
    // Special + back: the pole vault. Plants the lance, vaults up and kicks down: an overhead.
    vault: { id: "vault", anim: "special4", frames: 50, kind: "tarzan", sfx: "whoosh", line: "zaryab-vault",
      move: { from: 8, to: 32, vx: 8, vy: -12 }, active: [19, 34],
      hit: hit({ box: { x: 10, y: -100, w: 110, h: 90 }, damage: 110, level: "overhead", knockdown: true, blockstun: 16, push: 12 }) },
    // Super: "Chal beta, ghar ja!" On horseback, the full tent-pegging run straight through the opponent.
    super: { id: "super", anim: "super", frames: 92, cost: 1000, sfx: "gallop", line: "zaryab-super", invuln: [0, 22], move: { from: 16, to: 72, vx: 15 }, active: [20, 72],
      hit: hit({ box: { x: 10, y: -200, w: 170, h: 190 }, damage: 70, hitstun: 26, blockstun: 12, push: 6, rehitEvery: 12 }) },
    taunt: { id: "taunt", anim: "dare", frames: 90, kind: "taunt", line: "zaryab-taunt" },
  },
  map: { light: "light", heavy: "heavy", crouchLight: "crouchLight", crouchHeavy: "crouchHeavy", airLight: "airLight", airHeavy: "airHeavy",
    special: "neza", specialFwd: "charge", specialDown: "whirl", specialBack: "vault", super: "super", taunt: "taunt" },
  lines: { intro: "zaryab-intro", round: "zaryab-round", round2: "zaryab-round2", win: "zaryab-win", lose: "zaryab-lose", lowHp: "zaryab-lowhp" },
};

// The raging guitarist: a sound-wave projectile, a jumping slam, and a rage that makes him hit harder.
export const MSULTANR: FighterDef = {
  id: "msultanr",
  name: "MSultanr",
  title: "The Rager",
  colors: { body: "#151515", trim: "#c0262d", skin: "#c48a5c", hair: "#101010", legs: "#1b1b1b" },
  walk: 4.4, backWalk: 3.6, jumpV: -17, jumpX: 5.6, w: 68, h: 188,
  moves: {
    ...normals({ reach: 88, heavyReach: 112, dmg: 44 }),
    // Special: a power chord. A sound wave flies across the screen.
    chord: { id: "chord", anim: "special1", frames: 46, throwAt: 14, sfx: "riff", line: "msultanr-chord",
      projectile: { kind: "chord", x: 70, y: -115, vx: 9, life: 120, hits: 1, w: 90, h: 80,
        hit: hit({ box: { x: 0, y: 0, w: 0, h: 0 }, damage: 70, hitstun: 20, blockstun: 12, push: 8 }) } },
    // Special + forward: "Yeh 1650 hai!" A jumping slam: an overhead.
    slam1650: { id: "slam1650", anim: "special2", frames: 52, kind: "tarzan", sfx: "whoosh", line: "msultanr-slam",
      move: { from: 6, to: 24, vx: 7, vy: -12 }, active: [20, 40],
      hit: hit({ box: { x: 0, y: -90, w: 120, h: 90 }, damage: 105, level: "overhead", knockdown: true, blockstun: 16, push: 12 }) },
    // Special + down: Rola. Ten seconds of rage: 30% more damage and faster feet, then 5 seconds before it can be used again.
    rola: { id: "rola", anim: "special3", frames: 50, kind: "rage", sfx: "chord", line: "msultanr-rage" },
    // Super: "Main nahi khel raha!" Smashes his guitar over the opponent.
    super: { id: "super", anim: "super", frames: 66, cost: 1000, sfx: "guitarSmash", line: "msultanr-super", invuln: [0, 16], move: { from: 4, to: 16, vx: 10 }, active: [16, 26],
      hit: hit({ box: { x: 10, y: -200, w: 140, h: 200 }, damage: 290, knockdown: true, blockstun: 26, push: 16 }) },
    taunt: { id: "taunt", anim: "taunt", frames: 90, kind: "taunt", line: "msultanr-taunt" },
  },
  map: { light: "light", heavy: "heavy", crouchLight: "crouchLight", crouchHeavy: "crouchHeavy", airLight: "airLight", airHeavy: "airHeavy",
    special: "chord", specialFwd: "slam1650", specialDown: "rola", super: "super", taunt: "taunt" },
  lines: { intro: "msultanr-intro", round: "msultanr-round", round2: "msultanr-round2", win: "msultanr-win", lose: "msultanr-lose", lowHp: "msultanr-lowhp",
    throw: "msultanr-throw", hurt: "msultanr-hurt", perfect: "msultanr-perfect" },
};

// The army man in a suit: a stunning shout, a shoulder charge, the cannon, and a trebuchet strike from the sky.
export const IRTAZA: FighterDef = {
  id: "irtaza",
  name: "Sir Irtaza",
  title: "The Officer",
  colors: { body: "#1d2b52", trim: "#c9a227", skin: "#c18a5e", hair: "#2a2a2a", legs: "#1d2b52" },
  walk: 4.3, backWalk: 3.5, jumpV: -17, jumpX: 5.5, w: 70, h: 192,
  moves: {
    ...normals({ reach: 86, heavyReach: 110, dmg: 44 }),
    // Special: "So, Combo is almost dead!" A shout into the mic: a short-range sound wave at head height (duck it).
    shout: { id: "shout", anim: "special1", frames: 44, throwAt: 12, sfx: "radio", line: "irtaza-shout",
      projectile: { kind: "shout", x: 70, y: -165, vx: 11, life: 34, hits: 1, w: 100, h: 80,
        hit: hit({ box: { x: 0, y: 0, w: 0, h: 0 }, damage: 60, hitstun: 22, blockstun: 12, push: 6 }) } },
    // Special + forward: "Yellow wala pahar tor ke nikal gaya!" A shoulder charge.
    breakthrough: { id: "breakthrough", anim: "special2", frames: 50, sfx: "march", line: "irtaza-breakthrough", move: { from: 13, to: 29, vx: 14 }, active: [13, 31],
      hit: hit({ box: { x: 20, y: -170, w: 90, h: 150 }, damage: 100, knockdown: true, blockstun: 16, push: 14 }) },
    // Special + down: salutes while a field cannon behind him fires a cannonball.
    cannon: { id: "cannon", anim: "special3", frames: 54, throwAt: 26, sfx: "salute", line: "irtaza-cannon",
      projectile: { kind: "cannonball", x: 40, y: -110, vx: 12, life: 120, hits: 1, w: 50, h: 50,
        hit: hit({ box: { x: 0, y: 0, w: 0, h: 0 }, damage: 100, knockdown: true, blockstun: 16, push: 10 }) } },
    // Super: "Tayyari karo!" Calls in a trebuchet: a boulder drops on the opponent from the sky.
    super: { id: "super", anim: "super", frames: 96, throwAt: 48, cost: 1000, sfx: "bugle", line: "irtaza-super", invuln: [0, 48],
      projectile: { kind: "boulder", fromSky: true, x: 0, y: -760, vx: 0, vy: 15, gravity: 0.35, life: 100, hits: 1, w: 150, h: 150,
        hit: hit({ box: { x: 0, y: 0, w: 0, h: 0 }, damage: 300, knockdown: true, blockstun: 30, push: 6 }) } },
    taunt: { id: "taunt", anim: "taunt", frames: 90, kind: "taunt", line: "irtaza-taunt" },
  },
  map: { light: "light", heavy: "heavy", crouchLight: "crouchLight", crouchHeavy: "crouchHeavy", airLight: "airLight", airHeavy: "airHeavy",
    special: "shout", specialFwd: "breakthrough", specialDown: "cannon", super: "super", taunt: "taunt" },
  lines: { intro: "irtaza-intro", round: "irtaza-round", round2: "irtaza-round2", win: "irtaza-win", lose: "irtaza-lose", lowHp: "irtaza-lowhp",
    throw: "irtaza-throw", perfect: "irtaza-perfect" },
};

export const FIGHTERS = { malik: MALIK, indy: INDY, zaryab: ZARYAB, msultanr: MSULTANR, irtaza: IRTAZA } as const;
export const ROSTER = ["malik", "indy", "zaryab", "msultanr", "irtaza"] as const;

/** Song stings that play under a voice line (a file in /fight/music): e.g. an ISPR song under Sir Irtaza's entrance and win.
 *  Only list files that exist: the game loads every one before it starts. */
export const STINGS: Record<string, string> = { "irtaza-intro": "irtaza-intro-song", "irtaza-win": "irtaza-win-song", "irtaza-win2": "irtaza-win-song", "irtaza-super": "irtaza-intro-song" };

/** A second take of a line: the game picks one of them each time (by the frame number, so online play stays in step). */
export const ALTS: Record<string, string[]> = {
  "malik-win": ["malik-win2"], "malik-taunt": ["malik-taunt2"],
  "indy-win": ["indy-win2"], "indy-taunt": ["indy-taunt2"], "indy-boom": ["indy-boom2"],
  "msultanr-win": ["msultanr-win2"], "msultanr-taunt": ["msultanr-taunt2"], "msultanr-lose": ["msultanr-lose2"],
  "msultanr-chord": ["msultanr-chord2"], "msultanr-rage": ["msultanr-rola"],
  "irtaza-win": ["irtaza-win2"],
};

/** Matchup intros: "<a>-vs-<b>" is what a says to b, instead of a's usual intro. The one first in ROSTER speaks first. */
export const matchIntro = (a: string, b: string) => (LINES[`${a}-vs-${b}`] ? `${a}-vs-${b}` : undefined);

/** Captions for every voice line: Roman Urdu, and the English meaning. */
export const LINES: Record<string, { ur: string; en: string }> = {
  "malik-intro": { ur: "Chup, chup, chup, saare chup!", en: "Quiet, quiet, quiet, everyone quiet!" },
  "malik-round": { ur: "Meri bakri ko jisne pakra hai, main usko nahi chhorunga!", en: "Whoever took my goat, I won't spare him!" },
  "malik-goat": { ur: "Meri bakri le gaya koi!", en: "Someone took my goat!" },
  "malik-tarzan": { ur: "Aaa-aa-aaaa!", en: "(the Tarzan yell)" },
  "malik-machar": { ur: "Yaar kya zindagi hai… yeh machar!", en: "What a life… these mosquitoes!" },
  "malik-super": { ur: "Yeh game agar haar gaye na, mera naam badal dena!", en: "If we lose this game, change my name!" },
  "malik-revive": { ur: "Main idhar hi hoon bhai. Bimari itni jaldi nahi jaati.", en: "I'm right here, bro. A disease doesn't go away that fast." },
  "malik-taunt": { ur: "Hum saare din khelte rehte hain. Aap wehle ho!", en: "We play all day. You're the jobless ones!" },
  "malik-lose": { ur: "…meri bakri le gaya hai.", en: "…he's taken my goat." },
  "malik-win": { ur: "Yaar pagal hai tu? Tere jaise chawlon ki wajah se na yeh mulk barbaad hai hamara.", en: "Are you mad? It's clowns like you who've ruined this country." },
  "indy-intro": { ur: "Aaja, aaja.", en: "Come on, come on." },
  "indy-round": { ur: "Aa raha hai phir se mere upar.", en: "Here he comes at me again." },
  "indy-absorb": { ur: "Main toh paida hi is cheez ke liye hoon.", en: "I was born for this." },
  "indy-handshake": { ur: "Haan, tu aa na zara.", en: "Yeah, come here then." },
  "indy-super": { ur: "Bakriyan hi bakriyan… gareeb aadmi, you poor person!", en: "Goats and more goats… poor man, you poor person!" },
  "indy-win": { ur: "O bari bakriyan bacha ke rakhi hain.", en: "Oh, saved up lots of goats, have we." },
  "indy-lose": { ur: "Ndy bhai… Ndy bhai… (rota hua)", en: "Indy bhai… Indy bhai… (crying)" },
  "indy-boom": { ur: "Yaar, main boom into GG karta hoon.", en: "Bro, I boom straight into GG." },
  "indy-slam": { ur: "Balgham Bashir!", en: "Balgham Bashir!" },
  "indy-taunt": { ur: "Kahan ja raha hai, Babloo? Aaja.", en: "Where are you going, Babloo? Come on." },
  "zaryab-round": { ur: "Idhar idhar ki maar bhai, ye maar.", en: "Hit him here, here, bro, hit him." },
  "zaryab-neza": { ur: "Maar, maar, maar, maar!", en: "Hit, hit, hit, hit!" },
  "zaryab-taunt": { ur: "Mujhe maaro, mujhe maaro!", en: "Hit me, hit me!" },
  "zaryab-super": { ur: "Chal beta, ghar ja.", en: "Go home, kid." },
  "zaryab-win": { ur: "Udhar se na rone ki awaazein aane lag gayi… bachche rote hue idhar aaye.", en: "Crying started coming from over there… the kids came over here in tears." },
  "msultanr-chord": { ur: "Itna jaldi 2k2 maine zindagi mein nahi dekha kabhi.", en: "Never in my life have I seen a 2k2 that fast." },
  "msultanr-slam": { ur: "Up time bhi dekh li, ye saadhe solah sau hai, [beep].", en: "Check the up time too, this is a 1650, [beep]." },
  "msultanr-rola": { ur: "Yaar main kya khelun yaar, [beep]!", en: "What am I supposed to play, [beep]!" },
  "msultanr-super": { ur: "Main nahi karna [beep], main nahi khelna!", en: "I'm not doing it, [beep], I'm not playing!" },
  "msultanr-lose": { ur: "O [beep] nahi na… game [beep] wale hain, khelta hai nahi.", en: "No, [beep]… they're [beep] at this game, he doesn't play." },
  "irtaza-shout": { ur: "So, Combo is almost dead!", en: "So, Combo is almost dead!" },
  "irtaza-breakthrough": { ur: "Yellow wala pahar pahar tor ke nikal gaya!", en: "The yellow one broke right through the mountain!" },
  "irtaza-intro": { ur: "Main to Aqeel bhai, Tattoo aur Hera se nahi darta.", en: "I'm not scared of Aqeel bhai, Tattoo and Hera." },
  "irtaza-super": { ur: "Isiliye kehte hain jab tournament hona hota hai to tayyari karo.", en: "That's why they say: when there's a tournament, prepare for it." },
  "irtaza-lose": { ur: "Dubai se aakar haar gaye hain… gandi team se haar gaye hain.", en: "Came all the way from Dubai and lost… lost to a rubbish team." },
  "malik-lowhp": { ur: "Ruko ruko, mera ping dekho!", en: "Wait wait, look at my ping!" },
  "malik-throw": { ur: "Idhar aa, bakri chor!", en: "Come here, goat thief!" },
  "malik-round2": { ur: "Abhi to bakri bhi nahi nikali.", en: "I haven't even brought out the goat yet." },
  "malik-taunt2": { ur: "Bakri wapas kar, phir baat karte hain.", en: "Give the goat back, then we'll talk." },
  "malik-hurt": { ur: "Haaye meri kamar!", en: "Oh, my back!" },
  "malik-win2": { ur: "Legend hoon main! Naam yaad rakhna… badla nahi na.", en: "I'm a legend! Remember the name… it didn't change." },
  "malik-perfect": { ur: "Ek bhi nahi laga? Wehle!", en: "Not one hit? Jobless!" },
  "malik-vs-indy": { ur: "Indy… meri bakri tere paas hai na?", en: "Indy… you've got my goat, haven't you?" },
  "malik-vs-zaryab": { ur: "Ghora le ke aaya? Bakri se darr gaya?", en: "Brought a horse? Scared of a goat?" },
  "malik-vs-msultanr": { ur: "Sultan, aaj rage quit nahi karna.", en: "Sultan, no rage-quitting today." },
  "malik-vs-irtaza": { ur: "Fauji aa gaya… saare chup!", en: "The soldier's here… everyone quiet!" },
  "indy-lowhp": { ur: "Coin khatam ho gaye… koi loan de do!", en: "Out of coins… someone give me a loan!" },
  "indy-round2": { ur: "Babloo, ab asli Indy Coin aayega.", en: "Babloo, now the real Indy Coin comes out." },
  "indy-throw": { ur: "Paisa wasool!", en: "Worth every rupee!" },
  "indy-taunt2": { ur: "Gareeb aadmi, ek coin le le.", en: "Poor man, have a coin." },
  "indy-boom2": { ur: "Ek coin tera, ek mera… dono mere.", en: "One coin for you, one for me… both mine." },
  "indy-win2": { ur: "Boom kiya, GG kiya. Simple.", en: "Boomed, GG'd. Simple." },
  "indy-vs-malik": { ur: "Bakri? Main coin deta hoon, bakri nahi.", en: "Goat? I give coins, not goats." },
  "indy-vs-zaryab": { ur: "Ghora bech de, coin de deta hoon.", en: "Sell me the horse, I'll pay in coins." },
  "indy-vs-msultanr": { ur: "Kitne coin chahiye shaant hone ke liye?", en: "How many coins to calm you down?" },
  "indy-vs-irtaza": { ur: "Dubai se coin laaye ho?", en: "Brought coins from Dubai?" },
  "zaryab-intro": { ur: "Ghora tayyar, neza tayyar… tu tayyar hai?", en: "Horse ready, lance ready… are you?" },
  "zaryab-charge": { ur: "Hatt ja raaste se!", en: "Out of the way!" },
  "zaryab-whirl": { ur: "Upar se aayega? Aa!", en: "Coming from above? Come on!" },
  "zaryab-vault": { ur: "Killa utha liya!", en: "Took the peg!" },
  "zaryab-round2": { ur: "Abhi to ghora garam ho raha hai.", en: "The horse is only just warming up." },
  "zaryab-lowhp": { ur: "Koi naya ghora bhejo, jaldi!", en: "Send a fresh horse, quick!" },
  "zaryab-lose": { ur: "Ghora hi theek nahi tha aaj.", en: "The horse just wasn't right today." },
  "zaryab-vs-malik": { ur: "Bakri ko bhi neza lagega, Malik bhai.", en: "The goat gets the lance too, Malik bhai." },
  "zaryab-vs-indy": { ur: "Ghora nahi bikta, Indy.", en: "The horse isn't for sale, Indy." },
  "zaryab-vs-msultanr": { ur: "Guitar rakh, neza utha.", en: "Put the guitar down, pick up a lance." },
  "zaryab-vs-irtaza": { ur: "Cavalry vs army. Dekhte hain.", en: "Cavalry vs army. Let's see." },
  "msultanr-intro": { ur: "Guitar bhi tayyar, gussa bhi tayyar. Aa ja!", en: "Guitar ready, temper ready. Come on!" },
  "msultanr-round": { ur: "Chal, 1650 wala game dikhata hoon.", en: "Come on, I'll show you a 1650 game." },
  "msultanr-round2": { ur: "Ab Rola shuru.", en: "Now the rage starts." },
  "msultanr-win": { ur: "Dekh liya? Yeh hota hai 1650!", en: "See that? That's what 1650 looks like!" },
  "msultanr-win2": { ur: "Uth ja beghairat, game khatam.", en: "Get up, you shameless lot, game over." },
  "msultanr-taunt": { ur: "Tu khel raha hai ya chai pee raha hai?", en: "Are you playing or drinking tea?" },
  "msultanr-taunt2": { ur: "Aa ja aa ja, darta kyun hai?", en: "Come on, come on, why so scared?" },
  "msultanr-lowhp": { ur: "Lag hai, lag! Mera internet!", en: "It's lag, lag! My internet!" },
  "msultanr-throw": { ur: "Idhar aa, beghairat!", en: "Come here, you shameless—!" },
  "msultanr-rage": { ur: "Aaaargh! Bas! Ab nahi chhorunga!", en: "Aaaargh! Enough! Now I won't spare you!" },
  "msultanr-hurt": { ur: "Yeh kya bakwas hai!", en: "What nonsense is this!" },
  "msultanr-perfect": { ur: "Saaf! Ek hit bhi nahi khayi.", en: "Clean! Didn't take a single hit." },
  "msultanr-lose2": { ur: "Haar gaya? Nahi… lag tha, lag!", en: "I lost? No… it was lag, lag!" },
  "msultanr-chord2": { ur: "Sun yeh chord!", en: "Hear this chord!" },
  "msultanr-vs-malik": { ur: "Tu bas game shuru kar, beghairat.", en: "Just start the game, you shameless lot." },
  "msultanr-vs-indy": { ur: "Tere saare.", en: "All of yours." },
  "msultanr-vs-zaryab": { ur: "Pehle 1650 pe pahunch ke dikha.", en: "Reach 1650 first." },
  "msultanr-vs-irtaza": { ur: "Yeh kaun sa general hai, beghairat?", en: "Which general is this, shameless?" },
  "irtaza-round": { ur: "Positions sambhalo! Attack!", en: "Take positions! Attack!" },
  "irtaza-cannon": { ur: "Topkhana… fire!", en: "Artillery… fire!" },
  "irtaza-taunt": { ur: "Discipline, beta. Discipline.", en: "Discipline, son. Discipline." },
  "irtaza-throw": { ur: "Attention!", en: "Attention!" },
  "irtaza-lowhp": { ur: "Reinforcements bhejo… Dubai se!", en: "Send reinforcements… from Dubai!" },
  "irtaza-round2": { ur: "Plan B. Hamesha plan B hota hai.", en: "Plan B. There's always a plan B." },
  "irtaza-perfect": { ur: "Clean operation.", en: "Clean operation." },
  "irtaza-win": { ur: "Mission complete. Report Dubai bhej do.", en: "Mission complete. Send the report to Dubai." },
  "irtaza-vs-malik": { ur: "Chup aap honge, sir.", en: "You'll be the quiet one, sir." },
  "irtaza-vs-indy": { ur: "Coin nahi, cannon laaya hoon.", en: "Not coins: I brought a cannon." },
  "irtaza-vs-zaryab": { ur: "Army hamesha jeetti hai.", en: "The army always wins." },
  "irtaza-vs-msultanr": { ur: "Woh jo tumhara Rola khatam karega.", en: "The one who ends your rage." },
  "irtaza-win2": { ur: "Yard bana hua tha. Room number two, chaar logon ki laashein pari hui thi.", en: "It was a graveyard. Room number two, four bodies lying there." },
  "game-intro": { ur: "(Malik AoE ki dhun gungunate hue)", en: "(Malik humming the Age of Empires theme)" },
};

/** The move list shown on fighter select and in the pause menu: [input, name, what it does, the animation it plays]. */
export const MOVE_LIST: Record<string, [string, string, string, string?][]> = {
  malik: [
    ["Special", "Bakri le gaya koi", "throws a goat", "special1"],
    ["→ + Special", "Tarzan swing", "a flying kick from the vine; block it standing", "special2"],
    ["↓ + Special", "Machar", "a cloud of mosquitoes, several small hits", "special3"],
    ["Special + Heavy", "Mera naam badal dena!", "SUPER: a giant flaming spirit goat charges across the screen", "super"],
    ["Passive", "Bimari itni jaldi nahi jaati", "gets back up once a match", "getup"],
  ],
  indy: [
    ["Special", "Indy Coin", "flips a bouncing coin: block it standing or crouching", "special1"],
    ["→ + Special", "Haan, tu aa na zara", "a handshake… that's a grab; jump it", "special2"],
    ["↓ + Special", "Paida hi is ke liye", "a counter: takes up to 2 hits for half damage, then pays them back (not supers or grabs)", "special3"],
    ["Special + Heavy", "You poor person!", "SUPER: a goat stampede", "super"],
  ],
  zaryab: [
    ["Special", "Maar maar maar!", "a burst of lance jabs with long reach", "special1"],
    ["→ + Special", "Ghoray ki charge", "whistles for his horse and charges through", "special2"],
    ["↓ + Special", "Whirlwind", "spins the lance in front and overhead: stops jump-ins", "special3"],
    ["← + Special", "Pole vault", "vaults on the lance and kicks down; block it standing", "special4"],
    ["Special + Heavy", "Chal beta, ghar ja!", "SUPER: the tent-pegging run on horseback", "super"],
    ["Style", "Staff fighter", "his normal attacks use the lance: the longest reach in the game", "heavy"],
  ],
  msultanr: [
    ["Special", "Power chord", "a sound wave flies across the screen", "special1"],
    ["→ + Special", "Yeh 1650 hai!", "a jumping slam; block it standing", "special2"],
    ["↓ + Special", "Rola", "10 seconds of rage: 30% more damage, faster feet; then a 5 s rest", "special3"],
    ["Special + Heavy", "Main nahi khel raha!", "SUPER: smashes his guitar over the opponent", "super"],
  ],
  irtaza: [
    ["Special", "So, Combo is almost dead!", "a shout into the mic: a short sound wave at head height (crouch under it)", "special1"],
    ["→ + Special", "Pahar tor ke nikal gaya", "a shoulder charge", "special2"],
    ["↓ + Special", "Salute and fire", "salutes while a field cannon behind him fires", "special3"],
    ["Special + Heavy", "Tayyari karo!", "SUPER: a trebuchet boulder drops on the opponent", "super"],
  ],
};
