// Joke shapes for the roast bank's picture memes. A rule can write a meme as a shape instead of a fixed
// template: ["@vs", winner, what the winner says, loser, what the loser says]. The shape knows every
// template that tells that joke (Buff Doge vs Cheems, Gus Fring "hum ek jaise nahi", Drake, Shoaib Akhtar…),
// and the bank picks one at random (fixed until "Another one"), so the same joke comes out on many pictures.
// Fixed words for the template's own catchphrase are in Roman Urdu where the picture allows it.

type Shape = (...a: string[]) => string[][];

export const SHAPES: Record<string, Shape> = {
  /** no thanks / yes please */
  pref: (no, yes) => [["drake", no, yes], ["pooh", no, yes], ["pk-shoaib", no, yes]],
  /** the strong one and the weak one, each saying something */
  vs: (hi, hiSay, lo, loSay) => [
    ["doge-cheems", hi, hiSay, lo, loSay],
    ["not-the-same", `${lo}: ${loSay}`, `${hi}: ${hiSay}`, "hum ek jaise nahi hain"],
    ["drake", `${lo}: ${loSay}`, `${hi}: ${hiSay}`],
    ["pk-shoaib", `${lo}: ${loSay}`, `${hi}: ${hiSay}`],
  ],
  /** two that are the same */
  same: (a, b, what) => [["spider-point", a, b], ["same-picture", a, b], ["handshake", a, b, what]],
  /** someone watching nervously */
  watch: (cap) => [["pk-jethalal-peek", cap], ["monkey-puppet", cap], ["megamind", cap], ["pk-cid", cap]],
  /** confused by what they see */
  confused: (cap) => [["pk-samajh-nahi", cap], ["pk-kis-line", cap], ["skeptical-kid", cap, "pakka?"], ["fry", cap, "ya bas aankhon ka dhoka?"], ["pk-jethalal-thinking", cap, "kuch samajh nahi aaya"]],
  /** left out, or in the wrong room */
  leftOut: (cap) => [["pk-andar-lo", cap], ["pk-kholi", cap]],
  /** a threat from a to b */
  threat: (cap) => [["pk-game-bajana", cap], ["pk-mogambo", cap, "Mogambo khush hua"], ["pk-kaleen", cap, "ab bhaukaal hoga"], ["laughing-leo", cap, "hahaha, tera kya hoga"]],
  /** fake confidence */
  boast: (who, what) => [["pk-expert", `${who}, ${what} ke baare mein:`], ["scientist", `${who} ki ${what} dekh ke`, `main bhi ${what} ka scientist hoon`], ["ancient-aliens", `${who} ki ${what}`, "talent"], ["imagination", `${who} ki ${what}`, "imagination"], ["fry", `${who} ki ${what} achi hai`, "ya bas lag raha hai?"]],
  /** sad news */
  sad: (top, bottom) => [["pk-moye-moye", top, "moye moye"], ["pk-disappointed-fan", top], ["pk-angry-fan", top, bottom], ["harold", top, bottom], ["sad-pablo", top, bottom, "aur ab sirf intezaar"]],
  /** a celebration */
  celebrate: (top, bottom) => [["leo-cheers", top, bottom], ["absolute-cinema", top, "absolute cinema"], ["pk-babu-bhaiya", top, bottom], ["oprah", top, bottom], ["pk-kaleen", top, bottom], ["laughing-leo", top, bottom]],
  /** everything burns, someone is calm (or guilty) */
  chaos: (what, who) => [["this-is-fine", what, who], ["disaster-girl", what, who], ["pk-rasode", `${what}. Rasode mein kaun tha?`, who], ["panik", what, "sab theek hai", `${who} ne kiya`]],
  /** waiting forever */
  waiting: (what, who) => [["skeleton", what, who], ["bernie", what], ["sad-pablo", what, who, "abhi bhi intezaar"], ["pk-jaldi-bol", `${what}: jaldi bol!`]],
  /** a sweaty choice */
  choice: (a, b, who) => [["two-buttons", a, b, who], ["left-exit", a, b, who]],
  /** busy with one, ignoring the one drowning */
  ignore: (busy, fav, drowning, gone) => [["mother-ignoring", busy, fav, drowning, gone], ["distracted", fav, busy, drowning]],
  /** a plan that goes wrong */
  planFail: (a, b, c) => [["gru", a, b, c, c], ["anakin", a, `${b}… na?`, `${b}… na??`], ["bike-fall", a, b, c]],
  /** a hard truth */
  truth: (t) => [["scroll-truth", t], ["change-my-mind", t], ["pk-aunty", t, "sach kaha, beta"], ["pk-mogambo", t, "Mogambo sach bolta hai"]],
  /** victims, and who's next */
  kill: (v1, v2, next, reaper) => [["reaper", v1, v2, next, reaper]],
  /** chasing a goal, held back */
  chase: (who, goal, obstacle) => [["balloon", who, goal, obstacle, who, goal]],
  /** 0 days without… */
  counter: (x) => [["days-without", x], ["skeleton", `${x} ka intezaar`, "LAN"]],
  /** an easy opponent */
  easy: (name) => [["opponent", name], ["pk-game-bajana", `${name} ke liye:`], ["laughing-leo", `opponent: ${name}`, "hahaha, easy"], ["leo-cheers", `${name} ke saath match`, "free ki jeet"]],
  /** still alive */
  alive: (who) => [["pk-zinda", who]],
  /** an investigation */
  investigate: (what) => [["pk-cid", what]],
  /** Yeh hamari pawri ho rahi hai */
  pawri: (thing, who) => [["pk-pawri", `Yeh hamari ${thing} hai`, `yeh ${who} hai`, "aur yeh hamari pawri ho rahi hai"]],
  /** panic, calm, panic */
  panic: (a, b, c) => [["panik", a, b, c]],
  /** four steps to clowning yourself */
  clown: (a, b, c, d) => [["clown", a, b, c, d], ["expanding-brain", a, b, c, d]],
  /** wanting more */
  want: (x) => [["yall-got", "aur hai kisi ke paas", x], ["bernie", x], ["oprah", `tumhe ${x}`, `sab ko ${x}!`]],
  /** a captain's takeover */
  takeover: (who) => [["captain-now", `${who}: idhar dekho`, "captain ab main hoon"], ["pk-munna", `${who}: captain main hoon`, "zaroori hai kya?"]],
};

/** A meme as written in the bank: a fixed template tuple, or a shape ("@name", args…). */
export function expand(m: string[]): string[][] {
  if (!m[0].startsWith("@")) return [m];
  const shape = SHAPES[m[0].slice(1)];
  return shape ? shape(...m.slice(1)) : [];
}
