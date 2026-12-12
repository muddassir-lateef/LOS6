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
      projectile: { kind: "mosquito", x: 70, y: -140, vx: 2.4, life: 260, hits: 4, w: 110, h: 90,
        hit: hit({ box: { x: 0, y: 0, w: 0, h: 0 }, damage: 28, hitstun: 14, blockstun: 8, push: 2, rehitEvery: 30 }) } },
    // Super: "Mera naam badal dena!" A rush across the screen; on contact, a flurry of blows.
    super: { id: "super", anim: "super", frames: 70, kind: "rush", cost: 1000, line: "malik-super", invuln: [0, 14],
      move: { from: 12, to: 40, vx: 16 }, active: [12, 40],
      hit: hit({ box: { x: 20, y: -170, w: 90, h: 160 }, damage: 40, knockdown: true, blockstun: 24, push: 16 }) }, // + the flurry (sim.ts): about 300 in all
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
    coins: { id: "coins", anim: "special1", frames: 36, throwAt: 12, line: undefined, sfx: "coin",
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
  lines: { intro: "indy-intro", round: "indy-round", win: "indy-win", lose: "indy-lose", lowHp: "indy-lowhp" },
};

export const FIGHTERS = { malik: MALIK, indy: INDY } as const;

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
  "indy-taunt": { ur: "Kahan ja raha hai, Babloo? Aaja.", en: "Where are you going, Babloo? Come on." },
  "game-intro": { ur: "(Malik AoE ki dhun gungunate hue)", en: "(Malik humming the Age of Empires theme)" },
};
