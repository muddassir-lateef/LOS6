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
      hit: hit({ box: { x: 30, y: -130, w: o.heavyReach, h: 60 }, damage: o.dmg * 2.2, hitstun: 24, blockstun: 16, push: 12 }) },
    crouchLight: { id: "crouchLight", anim: "crouchLight", frames: 18, active: [5, 8], sfx: "whoosh",
      hit: hit({ box: { x: 30, y: -40, w: o.reach, h: 40 }, damage: o.dmg * 0.8, level: "low", hitstun: 15, blockstun: 10, push: 5 }) },
    crouchHeavy: { id: "crouchHeavy", anim: "crouchHeavy", frames: 38, active: [11, 15], sfx: "whoosh",
      hit: hit({ box: { x: 20, y: -30, w: o.heavyReach + 20, h: 30 }, damage: o.dmg * 1.8, level: "low", knockdown: true, blockstun: 16, push: 10 }) },
    airLight: { id: "airLight", anim: "airLight", frames: 20, active: [4, 12], air: true, sfx: "whoosh",
      hit: hit({ box: { x: 20, y: -110, w: o.reach, h: 50 }, damage: o.dmg * 0.9, level: "overhead", hitstun: 18, blockstun: 10 }) },
    airHeavy: { id: "airHeavy", anim: "airHeavy", frames: 26, active: [7, 14], air: true, sfx: "whoosh",
      hit: hit({ box: { x: 20, y: -80, w: o.heavyReach, h: 60 }, damage: o.dmg * 1.9, level: "overhead", hitstun: 22, blockstun: 14 }) },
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
    tarzan: { id: "tarzan", anim: "special2", frames: 52, kind: "tarzan", line: "malik-tarzan",
      move: { from: 6, to: 40, vx: 9.5, vy: -13 }, active: [22, 42],
      hit: hit({ box: { x: 10, y: -90, w: 110, h: 80 }, damage: 120, level: "overhead", knockdown: true, blockstun: 18, push: 14 }) },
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
  lines: { intro: "malik-intro", round: "malik-round", win: "malik-win", lose: "malik-lose", revive: "malik-revive" },
};

export const INDY: FighterDef = {
  id: "indy",
  name: "Indy",
  title: "The Coin",
  colors: { body: "#3a4d8f", trim: "#e2b33c", skin: "#b97b52", hair: "#1c1410", legs: "#2b2b33" },
  walk: 4.6, backWalk: 3.8, jumpV: -17.5, jumpX: 6, w: 66, h: 192,
  moves: {
    ...normals({ reach: 85, heavyReach: 110, dmg: 42 }),
    // Special: the Indy Coin toss. Two coins bouncing along the floor: low, block crouching.
    coins: { id: "coins", anim: "special1", frames: 46, throwAt: 12, line: "indy-coins", sfx: "coin",
      projectile: [
        { kind: "coin", x: 50, y: -60, vx: 8, vy: -6, gravity: 0.5, bounce: 0.6, life: 140, hits: 1, w: 30, h: 30,
          hit: hit({ box: { x: 0, y: 0, w: 0, h: 0 }, damage: 40, level: "low", hitstun: 16, blockstun: 10, push: 4 }) },
        { kind: "coin", x: 50, y: -60, vx: 6, vy: -9, gravity: 0.5, bounce: 0.6, life: 150, hits: 1, w: 30, h: 30,
          hit: hit({ box: { x: 0, y: 0, w: 0, h: 0 }, damage: 40, level: "low", hitstun: 16, blockstun: 10, push: 4 }) },
      ] },
    // Special + forward: "Haan, tu aa na zara." Offers a handshake; if it grabs, a slam. Can't be blocked; jump it.
    handshake: { id: "handshake", anim: "special2", frames: 44, kind: "grab", line: "indy-handshake",
      move: { from: 4, to: 16, vx: 4 }, active: [12, 18],
      hit: hit({ box: { x: 20, y: -170, w: 75, h: 150 }, damage: 130, level: "grab", knockdown: true, push: 0 }) },
    // Special + down: "Main toh paida hi is cheez ke liye hoon." Takes up to 2 hits without flinching (half
    // damage), stores the damage, and pays it back with one big punch.
    absorb: { id: "absorb", anim: "special3", frames: 70, kind: "absorb", line: "indy-absorb", sfx: "absorb",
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
  lines: { intro: "indy-intro", round: "indy-round", round2: "indy-round2", win: "indy-win", lose: "indy-lose", lowHp: "indy-lowhp", slam: "indy-slam" },
};

// The staff fighter: long reach with the tent-pegging lance, slower to recover.
export const ZARYAB: FighterDef = {
  id: "zaryab",
  name: "Zaryab",
  title: "The Rider",
  colors: { body: "#1d1d1f", trim: "#c9a227", skin: "#c58c5e", hair: "#151515", legs: "#27355a" },
  walk: 4.0, backWalk: 3.3, jumpV: -16.5, jumpX: 5.2, w: 72, h: 192,
  moves: {
    ...normals({ reach: 135, heavyReach: 175, dmg: 40 }),
    // Special: "Maar maar maar!" A burst of lance jabs, up to four hits.
    neza: { id: "neza", anim: "special1", frames: 44, sfx: "lance", line: "zaryab-neza", active: [8, 32],
      hit: hit({ box: { x: 30, y: -150, w: 175, h: 45 }, damage: 24, hitstun: 14, blockstun: 8, push: 3, rehitEvery: 7 }) },
    // Special + forward: whistles for his horse and charges through with the lance lowered.
    charge: { id: "charge", anim: "special2", frames: 62, sfx: "gallop", move: { from: 10, to: 44, vx: 13 }, active: [12, 44],
      hit: hit({ box: { x: 20, y: -190, w: 150, h: 170 }, damage: 120, knockdown: true, blockstun: 18, push: 14 }) },
    // Special + down: the whirlwind. Spins the lance in front and overhead: an anti-air, several hits.
    whirl: { id: "whirl", anim: "special3", frames: 52, sfx: "whoosh", active: [8, 42],
      hit: hit({ box: { x: -20, y: -230, w: 175, h: 200 }, damage: 20, hitstun: 14, blockstun: 8, push: 4, rehitEvery: 8 }) },
    // Special + back: the pole vault. Plants the lance, vaults up and kicks down: an overhead.
    vault: { id: "vault", anim: "special4", frames: 44, kind: "tarzan", sfx: "whoosh",
      move: { from: 6, to: 30, vx: 8, vy: -12 }, active: [14, 32],
      hit: hit({ box: { x: 10, y: -100, w: 110, h: 90 }, damage: 110, level: "overhead", knockdown: true, blockstun: 16, push: 12 }) },
    // Super: "Chal beta, ghar ja!" On horseback, the full tent-pegging run straight through the opponent.
    super: { id: "super", anim: "super", frames: 92, cost: 1000, sfx: "gallop", line: "zaryab-super", invuln: [0, 22], move: { from: 16, to: 72, vx: 15 }, active: [20, 72],
      hit: hit({ box: { x: 10, y: -200, w: 170, h: 190 }, damage: 70, hitstun: 26, blockstun: 12, push: 6, rehitEvery: 12 }) },
    taunt: { id: "taunt", anim: "dare", frames: 90, kind: "taunt", line: "zaryab-taunt" },
  },
  map: { light: "light", heavy: "heavy", crouchLight: "crouchLight", crouchHeavy: "crouchHeavy", airLight: "airLight", airHeavy: "airHeavy",
    special: "neza", specialFwd: "charge", specialDown: "whirl", specialBack: "vault", super: "super", taunt: "taunt" },
  lines: { round: "zaryab-round", win: "zaryab-win" },
};

// The raging guitarist: a sound-wave projectile, a jumping slam, and a rage that makes him hit harder.
export const MSULTANR: FighterDef = {
  id: "msultanr",
  name: "MSultanr",
  title: "The Rager",
  colors: { body: "#151515", trim: "#c0262d", skin: "#c48a5c", hair: "#101010", legs: "#1b1b1b" },
  walk: 4.4, backWalk: 3.6, jumpV: -17, jumpX: 5.6, w: 68, h: 188,
  moves: {
    ...normals({ reach: 88, heavyReach: 112, dmg: 46 }),
    // Special: a power chord. A sound wave flies across the screen.
    chord: { id: "chord", anim: "special1", frames: 42, throwAt: 14, sfx: "riff", line: "msultanr-chord",
      projectile: { kind: "chord", x: 70, y: -130, vx: 9, life: 120, hits: 1, w: 90, h: 110,
        hit: hit({ box: { x: 0, y: 0, w: 0, h: 0 }, damage: 80, hitstun: 20, blockstun: 12, push: 8 }) } },
    // Special + forward: "Yeh 1650 hai!" A jumping slam: an overhead.
    slam1650: { id: "slam1650", anim: "special2", frames: 46, kind: "tarzan", sfx: "whoosh", line: "msultanr-slam",
      move: { from: 4, to: 22, vx: 7, vy: -12 }, active: [16, 40],
      hit: hit({ box: { x: 0, y: -90, w: 120, h: 90 }, damage: 120, level: "overhead", knockdown: true, blockstun: 16, push: 12 }) },
    // Special + down: Rola. Ten seconds of rage: 30% more damage and faster feet.
    rola: { id: "rola", anim: "special3", frames: 50, kind: "rage", sfx: "chord", line: "msultanr-rola" },
    // Super: "Main nahi khel raha!" Smashes his guitar over the opponent.
    super: { id: "super", anim: "super", frames: 66, cost: 1000, sfx: "guitarSmash", line: "msultanr-super", invuln: [0, 16], move: { from: 4, to: 16, vx: 10 }, active: [16, 26],
      hit: hit({ box: { x: 10, y: -200, w: 140, h: 200 }, damage: 290, knockdown: true, blockstun: 26, push: 16 }) },
    taunt: { id: "taunt", anim: "taunt", frames: 90, kind: "taunt" },
  },
  map: { light: "light", heavy: "heavy", crouchLight: "crouchLight", crouchHeavy: "crouchHeavy", airLight: "airLight", airHeavy: "airHeavy",
    special: "chord", specialFwd: "slam1650", specialDown: "rola", super: "super", taunt: "taunt" },
  lines: { intro: "msultanr-intro", lose: "msultanr-lose" },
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
    // Special: "So, Combo is almost dead!" A shout into the mic: a short-range sound wave that stuns.
    shout: { id: "shout", anim: "special1", frames: 40, throwAt: 12, sfx: "radio", line: "irtaza-shout",
      projectile: { kind: "shout", x: 70, y: -140, vx: 11, life: 60, hits: 1, w: 100, h: 120,
        hit: hit({ box: { x: 0, y: 0, w: 0, h: 0 }, damage: 60, hitstun: 30, blockstun: 12, push: 6 }) } },
    // Special + forward: "Yellow wala pahar tor ke nikal gaya!" A shoulder charge.
    breakthrough: { id: "breakthrough", anim: "special2", frames: 44, sfx: "march", line: "irtaza-breakthrough", move: { from: 8, to: 26, vx: 14 }, active: [8, 28],
      hit: hit({ box: { x: 20, y: -170, w: 90, h: 150 }, damage: 110, knockdown: true, blockstun: 16, push: 14 }) },
    // Special + down: salutes while a field cannon behind him fires a cannonball.
    cannon: { id: "cannon", anim: "special3", frames: 54, throwAt: 26, sfx: "salute",
      projectile: { kind: "cannonball", x: 40, y: -110, vx: 12, life: 120, hits: 1, w: 50, h: 50,
        hit: hit({ box: { x: 0, y: 0, w: 0, h: 0 }, damage: 100, knockdown: true, blockstun: 16, push: 10 }) } },
    // Super: "Tayyari karo!" Calls in a trebuchet: a boulder drops on the opponent from the sky.
    super: { id: "super", anim: "super", frames: 96, throwAt: 48, cost: 1000, sfx: "bugle", line: "irtaza-super", invuln: [0, 48],
      projectile: { kind: "boulder", fromSky: true, x: 0, y: -760, vx: 0, vy: 15, gravity: 0.35, life: 100, hits: 1, w: 150, h: 150,
        hit: hit({ box: { x: 0, y: 0, w: 0, h: 0 }, damage: 300, knockdown: true, blockstun: 30, push: 6 }) } },
    taunt: { id: "taunt", anim: "taunt", frames: 90, kind: "taunt" },
  },
  map: { light: "light", heavy: "heavy", crouchLight: "crouchLight", crouchHeavy: "crouchHeavy", airLight: "airLight", airHeavy: "airHeavy",
    special: "shout", specialFwd: "breakthrough", specialDown: "cannon", super: "super", taunt: "taunt" },
  lines: { intro: "irtaza-intro", win: "irtaza-win", lose: "irtaza-lose" },
};

export const FIGHTERS = { malik: MALIK, indy: INDY, zaryab: ZARYAB, msultanr: MSULTANR, irtaza: IRTAZA } as const;
export const ROSTER = ["malik", "indy", "zaryab", "msultanr", "irtaza"] as const;

/** Song stings that play under a voice line (a file in /fight/music): e.g. an ISPR song under Sir Irtaza's entrance and win.
 *  Only list files that exist: the game loads every one before it starts. */
export const STINGS: Record<string, string> = { "irtaza-intro": "irtaza-intro-song", "irtaza-win": "irtaza-win-song" };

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
  "indy-lowhp": { ur: "…bhai score dekhiye, Ndy bhai, Ndy bhai…", en: "…look at the score, Indy bhai, Indy bhai…" },
  "indy-lose": { ur: "Ndy bhai… Ndy bhai… (rota hua)", en: "Indy bhai… Indy bhai… (crying)" },
  "indy-coins": { ur: "Kang-sang-chuk! Lan-san-pa! Bun-sun-li!", en: "(his secret kung-fu chant)" },
  "indy-round2": { ur: "Yaar, main boom into GG karta hoon.", en: "Bro, I boom straight into GG." },
  "indy-slam": { ur: "Balgham Bashir!", en: "Balgham Bashir!" },
  "indy-taunt": { ur: "Kahan ja raha hai, Babloo? Aaja.", en: "Where are you going, Babloo? Come on." },
  "zaryab-round": { ur: "Idhar idhar ki maar bhai, ye maar.", en: "Hit him here, here, bro, hit him." },
  "zaryab-neza": { ur: "Maar, maar, maar, maar!", en: "Hit, hit, hit, hit!" },
  "zaryab-taunt": { ur: "Mujhe maaro, mujhe maaro!", en: "Hit me, hit me!" },
  "zaryab-super": { ur: "Chal beta, ghar ja.", en: "Go home, kid." },
  "zaryab-win": { ur: "Udhar se na rone ki awaazein aane lag gayi… bachche rote hue idhar aaye.", en: "Crying started coming from over there… the kids came over here in tears." },
  "msultanr-intro": { ur: "Ruler ka score dekh le, mera score dekh le, army bhi meri dekh le field mein.", en: "Look at Ruler's score, look at mine, look at my army in the field too." },
  "msultanr-chord": { ur: "Itna jaldi 2k2 maine zindagi mein nahi dekha kabhi.", en: "Never in my life have I seen a 2k2 that fast." },
  "msultanr-slam": { ur: "Up time bhi dekh li, ye saadhe solah sau hai, [beep].", en: "Check the up time too, this is a 1650, [beep]." },
  "msultanr-rola": { ur: "Yaar main kya khelun yaar, [beep]!", en: "What am I supposed to play, [beep]!" },
  "msultanr-super": { ur: "Main nahi karna [beep], main nahi khelna!", en: "I'm not doing it, [beep], I'm not playing!" },
  "msultanr-lose": { ur: "O [beep] nahi na… game [beep] wale hain, khelta hai nahi.", en: "No, [beep]… they're [beep] at this game, he doesn't play." },
  "irtaza-shout": { ur: "So, Combo is almost dead!", en: "So, Combo is almost dead!" },
  "irtaza-breakthrough": { ur: "Yellow wala pahar pahar tor ke nikal gaya!", en: "The yellow one broke right through the mountain!" },
  "irtaza-intro": { ur: "Main to Aqeel bhai, Tattoo aur Hera se nahi darta.", en: "I'm not scared of Aqeel bhai, Tattoo and Hera." },
  "irtaza-win": { ur: "Yard bana hua tha. Room number two, chaar logon ki laashein pari hui thi.", en: "It was a graveyard. Room number two, four bodies lying there." },
  "irtaza-super": { ur: "Isiliye kehte hain jab tournament hona hota hai to tayyari karo.", en: "That's why they say: when there's a tournament, prepare for it." },
  "irtaza-lose": { ur: "Dubai se aakar haar gaye hain… gandi team se haar gaye hain.", en: "Came all the way from Dubai and lost… lost to a rubbish team." },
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
    ["Special", "Indy Coin", "bouncing coins; block them low", "special1"],
    ["→ + Special", "Haan, tu aa na zara", "a handshake… that's a grab; jump it", "special2"],
    ["↓ + Special", "Paida hi is ke liye", "takes 2 hits, then pays them back", "special3"],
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
    ["↓ + Special", "Rola", "10 seconds of rage: 30% more damage, faster feet", "special3"],
    ["Special + Heavy", "Main nahi khel raha!", "SUPER: smashes his guitar over the opponent", "super"],
  ],
  irtaza: [
    ["Special", "So, Combo is almost dead!", "a shout into the mic: a short sound wave that stuns", "special1"],
    ["→ + Special", "Pahar tor ke nikal gaya", "a shoulder charge", "special2"],
    ["↓ + Special", "Salute and fire", "salutes while a field cannon behind him fires", "special3"],
    ["Special + Heavy", "Tayyari karo!", "SUPER: a trebuchet boulder drops on the opponent", "super"],
  ],
};
