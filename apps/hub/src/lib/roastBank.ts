// Crowd scouting's roast bank: a big hand-written collection of jabs and picture memes (Roman Urdu and
// English), each rule firing only when the live numbers say so. Everything is filled in from the ratings and
// the real results, so the roasts change as answers come in. Which wording shows is picked from the names
// plus `spin` (the page's "Another one"), so a page reads the same until someone asks for another.
//   teamRoasts(team)            lines + memes about one team
//   playerRoasts(player, team)  lines + memes about one player
//   fieldRoasts(teams)          lines + memes across the whole event
//   compareRoasts(a, b)         lines + memes for a head-to-head (two players or two teams)
// Picture memes use the templates in lib/memeTemplates.ts: [template id, slot 1, slot 2, ...].
// Friendly ribbing about gameplay and ratings only: no religion, politics, appearance, money or swearing.
// Pure: everything comes in as numbers.

import type { JabTeam, JabPlayer } from "./jabs";
import { SKILLS, type Skill } from "./scout";
import { COMPARE2, compareExtra, FIELD2, fieldExtra, PLAYER2, playerExtra, TEAM2, teamExtra } from "./roastMore";
import { expand } from "./roastShapes";
import { COMPARE3, compareCtx, FIELD3, PLAYER3, TEAM3, type VsCtx } from "./roastVs";

export type Roast = { text: string; about: string[] };
export type PicMeme = { t: string; text: string[]; about: string[] };
export type Roasts = { lines: Roast[]; memes: PicMeme[] };

type V = Record<string, string>;
type M = [string, ...string[]];
type Rule<F> = { id: string; w: number; when: (f: F) => boolean; about?: string[]; lines?: string[]; memes?: M[] };

const hash = (s: string) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
const fill = (s: string, v: V) => s.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? "");
const ord = (n: number) => `${n}${["th", "st", "nd", "rd"][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? "th"}`;
const lbl = (k: Skill) => SKILLS.find((s) => s.key === k)!.label.toLowerCase();
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/** Roman Urdu or Punjabi (the bank's voice): a line needs at least one of these words to be shown. */
const URDU = /\b(hai|hain|ho|ka|ki|ke|ko|mein|nahi|bhi|se|aur|ne|wala|wali|kar|karo|tha|thi|gaya|raha|rahi|oye|ji|da|di|de|nu|kidda|tussi|assi|sanu|tenu|mainu|kyun|kya|jaise|yeh|woh|sab|bas|abhi|apna|apni|lekin|matlab)\b/i;
export const isUrdu = (s: string) => URDU.test(s);

/** A small seeded random: the same page reads the same until someone presses "Another one". */
const pick = <T,>(xs: T[], seed: string) => xs[hash(seed) % xs.length];

/** Every rule that fires: line variants and meme variants, rotating with spin. A meme written as a shape
 *  ("@vs", …) comes out on one of the templates that tell that joke, picked at random. */
function run<F>(rules: Rule<F>[], f: F, v: V, seed: string, spin: number, lineN = 1, memeN = 1): Roasts {
  const fired = rules.filter((r) => { try { return r.when(f); } catch { return false; } }).sort((a, b) => b.w - a.w);
  const lines: Roast[] = [], memes: PicMeme[] = [];
  for (const r of fired) {
    const about = (r.about ?? ["team"]).map((k) => v[k]).filter(Boolean);
    const h = hash(seed + r.id);
    const ls = (r.lines ?? []).filter(isUrdu);
    if (ls.length) for (let i = 0; i < Math.min(lineN, ls.length); i++) lines.push({ text: fill(ls[(h + spin * lineN + i) % ls.length], v), about });
    const ms = r.memes ?? [];
    for (let i = 0; i < Math.min(memeN, ms.length); i++) {
      const cands = expand(ms[(h + spin * memeN + i) % ms.length]);
      if (!cands.length) continue;
      const m = pick(cands, `${seed}|${r.id}|${spin}|${i}`);
      memes.push({ t: m[0], text: m.slice(1).map((s) => fill(s, v)), about });
    }
  }
  return { lines, memes };
}

// ================================================================ one team
type TF = {
  n: number; carry: boolean; gap: boolean; even: boolean; cap: boolean; capLow: boolean; capStar: boolean; capMid: boolean;
  last: boolean; first: boolean; middle: boolean; strong: boolean; weak: boolean; avg: boolean;
  soloTeam: boolean; teamTeam: boolean; bestSk: Skill; worstSk: Skill; skGap: number;
  played: boolean; over: boolean; under: boolean; winless: boolean; unbeaten: boolean; asExpected: boolean;
  lowDrag: boolean; allHigh: boolean; allLow: boolean;
};

const TEAM: Rule<TF>[] = [
  // ---- one man carrying
  { id: "carry", w: 9, when: (f) => f.carry, about: ["team", "star"], lines: [
    "{star} akela {team} ko kandhon pe utha ke chal raha hai. Baqi do sirf saath mein selfie le rahe hain.",
    "{team} = {star} + do log jo ghar se bore ho rahe the.",
    "{star} ki halat us bande jaisi hai jo group project mein akela kaam karta hai aur naam sab ka aata hai.",
    "{team} ki strategy simple hai: {star} ko gold do aur door se taaliyan bajao.",
    "Rickshaw mein 8 log aur driver akela {star}. Petrol bhi wohi daal raha hai.",
    "{star} ke bina {team} wohi hai jo biryani bina chawal ke: sirf masala.",
    "{team} ka game plan: {star}, aur agar {star} na ho to bhi {star}.",
    "{star} is carrying {team} like a Daewoo bus carrying an entire baraat.",
    "Crowd ne {team} ko dekha aur ek hi naam likha: {star}. Baqi ke liye pencil bhi nahi nikli.",
    "{star} ko overtime milna chahiye. {team} ki tankhwah akela kama raha hai.",
    "{team} ke teen players hain: {star}, aur do log jo {star} ke fan hain.",
    "Agar {star} ka internet gaya, to {team} ka tournament bhi gaya.",
  ], memes: [
    ["drake", "{team} ka teamwork", "{star} ka akela 1v3"],
    ["this-is-fine", "{team} ki baqi team", "{star}"],
    ["left-exit", "team ke saath khelna", "{star} ko sab de do", "{team}"],
    ["pk-kholi", "{low} {team} ki team mein aa kar:"],
    ["skeleton", "{star} ka support ka intezaar", "{star}"],
    ["trade-offer", "{star} ki saari mehnat", "{team} ka naam"],
    ["pk-andar-lo", "{low} jab {star} jeet ke aaye:"],
    ["bike-fall", "{team}: {star} ko gold do", "{star} ka gold khatam", "{team}: lag scene tha"],
  ] },
  { id: "capStar", w: 9, when: (f) => f.capStar, about: ["team", "c"], lines: [
    "Captain {c} hi {team} ka best player bhi hai. Civ bhi wohi chunta hai, game bhi wohi jeetta hai, chai bhi wohi banata hai.",
    "{c} captain bhi, carry bhi, coach bhi. {team} mein baqi log sirf attendance lagate hain.",
    "{c} ki halat us abba jaisi hai jo ghar bhi chalata hai aur Sunday ko khana bhi banata hai.",
    "Captain {c}: armband bhi pehna, team bhi uthayi. Baqi log 'haan bhai theek hai' bolte hain.",
    "{team} mein democracy nahi hai. {c} bolta hai, {c} khelta hai, {c} jeetta hai.",
    "Captain and carry: {c} does both jobs for {team}, and probably sets up the LAN cables too.",
  ], memes: [
    ["pk-munna", "{c}: captain bhi main, carry bhi main", "zaroori hai kya?"],
    ["doge-cheems", "Captain {c}", "civ main pick karunga", "{team} ke baqi log", "theek hai bhai"],
    ["drake", "captain sirf calls de", "captain {c} sab kuch khud kare"],
  ] },
  // ---- the captain at the bottom
  { id: "capLow", w: 10, when: (f) => f.capLow, about: ["team", "c"], lines: [
    "Captain {c} crowd ki nazar mein {team} ka sab se kam rated banda hai. Leadership from the back seat.",
    "{c} captain hai, lekin team mates zyada achay hain. Team meeting mein {c} sirf 'acha' bolta hoga.",
    "{team} ka captain {c}: armband to mil gaya, rating abhi courier mein hai.",
    "Captain sahab {c} ko crowd ne team mein sab se neeche rakha hai. Kaptaan ya mehmaan?",
    "{c} captain kaise bana? Shayad sab se pehle WhatsApp group bana diya tha.",
    "Rishta aunty bhi poochti: 'captain ho, phir team mein sab se peeche kyun ho beta?'",
    "{c} wears the armband, the crowd rates both teammates higher. Awkward team talks ahead.",
    "{team} mein {c} captain is liye hai kyunke LAN ka extension cord usi ka hai.",
    "Captain {c} ki calls sun ke {star} bas 'haan bhai' bolta hai aur apna kaam karta hai.",
  ], memes: [
    ["pk-kis-line", "Captain {c} ki rating dekh ke {team}:"],
    ["pk-samajh-nahi", "{c} ki team talk sun ke {star}:"],
    ["drake", "best player ko captain banao", "{c} ko captain banao"],
    ["pikachu", "{team} ne {c} ko captain banaya, aur crowd ne {c} ko team mein sab se neeche rakh diya"],
    ["batman-slap", "Main captain hoon!", "{star} zyada rated hai"],
    ["pk-aunty", "Captain {c} ki calls", "team phir bhi apni marzi karti hai"],
  ] },
  { id: "capMid", w: 4, when: (f) => f.capMid, about: ["team", "c"], lines: [
    "Captain {c} {team} mein beech mein hai: na sab se acha, na sab se kamzor. Middle manager energy.",
    "{c} captain hai aur team mein #2. Calls de sakta hai, lekin {star} ke saamne awaaz thori dheemi.",
    "{c}: captain ki kursi pe, lekin crowd ke hisaab se {star} ki kursi zyada aaraam deh hai.",
    "Captain {c} is the team's middle child: in charge, but {star} gets the attention.",
  ], memes: [
    ["pk-jethalal-thinking", "Captain {c}: main captain hoon", "lekin crowd {star} ko zyada pasand karta hai"],
  ] },
  // ---- the gap inside the team
  { id: "gap", w: 8, when: (f) => f.gap, about: ["team", "star", "low"], lines: [
    "{star} aur {low} ek hi team mein. Ek biryani hai, doosra plain chawal.",
    "{team} mein {star} aur {low} ka farq Lahore aur Lahore Cantt ke traffic jaisa hai: bohot zyada.",
    "{star} ki replays dekhni chahiye, {low} ki sirf thumbnail.",
    "{star} PSL khel raha hai, {low} abhi mohalla tape ball pe hai.",
    "Same team, alag league: {star} vs {low}.",
    "{low} ki game {star} ke saath aise hai jaise generator ke saath UPS: shor zyada, bijli kam.",
    "{star} 4K mein chal raha hai, {low} abhi buffering pe hai.",
    "{team} ke andar ki gap itni bari hai ke us mein ek aur team aa jaye.",
    "{low} {team} mein waise hai jaise shaadi mein woh cousin jo sirf khana khane aaya hai.",
  ], memes: [
    ["pk-shoaib", "{star} ka game dekh ke", "{low} ka game dekh ke"],
    ["doge-cheems", "{star}", "main sab sambhal lunga", "{low}", "main moral support hoon"],
    ["same-picture", "{star} ka game", "{low} ka game"],
    ["pk-jethalal-peek", "{low} jab {star} ko akela fight karte dekhe:"],
    ["drake", "{low} ko gold dena", "{star} ko sab kuch dena"],
    ["expanding-brain", "{low} ko feed karo", "{low} ko boom karne do", "{star} ko feed karo", "{star} ko sab de do aur so jao"],
  ] },
  { id: "lowDrag", w: 6, when: (f) => f.lowDrag, about: ["team", "low"], lines: [
    "{low} ki {worstLow} dekh ke {team} ka average bhi sharam se laal ho gaya.",
    "{team} ki {worstLow} ko {low} aise neeche kheench raha hai jaise ammi ki chappal: seedha zameen pe.",
    "{low} ki {worstLow} itni slow hai ke Mall Road ka traffic bhi overtake kar le.",
    "{team} ki {worstLow} ka sab se bara masla: {low}. Doosra masla bhi {low}.",
    "{low} ne {worstLow} ka tuition liya tha, lekin sir khud chhutti pe the.",
    "Crowd ka faisla: {team} ki {worstLow} ka load shedding {low} ki taraf se hai.",
  ], memes: [
    ["pk-angry-fan", "{low} ki {worstLow}", "{team} ke fans"],
    ["uno", "{worstLow} improve karna", "{low}"],
    ["skeleton", "{low} ki {worstLow} theek hone ka intezaar", "{team}"],
    ["pk-disappointed-fan", "{team} jab {low} ki {worstLow} dekhe"],
  ] },
  { id: "even", w: 5, when: (f) => f.even, about: ["team"], lines: [
    "{team}: teen players, ek jaisi rating. Teen cup chai, ek jaisi cheeni.",
    "{team} mein koi star nahi, koi zero nahi. Sab barabar, jaise shaadi mein biryani ki plates.",
    "Three peas in a pod: {team} is the most even team the crowd has rated. No star, no excuse.",
    "{team} ka koi hero nahi hai. Teeno ek doosre ko blame karne ke liye barabar ke haqdaar hain.",
    "{team} ki team photo mein koi aage nahi khara: sab ek line mein, sab ek level pe.",
    "Is team mein koi carry nahi karta. Sab mil ke ek doosre ko dhakka dete hain.",
  ], memes: [
    ["same-picture", "{star}", "{low}"],
    ["handshake", "{star}", "{low}", "ek jaisi rating"],
    ["pk-hera-trio", "{team} ke teeno players", "rating mein bhi teeno ek jaise"],
  ] },
  // ---- the crowd's order
  { id: "last", w: 8, when: (f) => f.last, about: ["team"], lines: [
    "Crowd ne {team} ko aakhri number pe rakha hai. Underdog hai, nothing to lose, sirf izzat.",
    "{team} crowd ki list mein aakhri. Matric ke result mein bhi koi to last aata hai.",
    "Crowd ki ranking mein {team} wahan hai jahan cousin ki shaadi pe dulha ka door ka rishtedaar: bilkul peeche.",
    "{team}: last in the crowd's order. Underdogs with nothing to lose but the group chat.",
    "{team} ko crowd ne itna neeche rakha hai ke Google Maps bhi raasta nahi dhoond sakta.",
    "Load shedding ka schedule aur {team} ki ranking: dono pe kisi ko yaqeen nahi.",
    "{team} ki ranking dekh ke tuition wale sir bhi bolte: 'beta mehnat karo, abhi bohot time hai'.",
    "Crowd says last. {team} says 'dekh lenge'. Classic Lahori confidence.",
  ], memes: [
    ["pk-moye-moye", "{team} ki crowd ranking", "moye moye"],
    ["trophy", "{team}: yahan trophy rakhni thi", "agar crowd ki ranking acchi hoti"],
    ["bad-luck-brian", "{team} ne LAN ke liye chhutti li", "crowd ne aakhri rank de di"],
    ["pk-game-bajana", "{team} ke liye crowd ki ranking:"],
    ["harold", "{team} jab crowd ki ranking dekhe", "phir bhi muskura raha hai"],
  ] },
  { id: "first", w: 7, when: (f) => f.first, about: ["team"], lines: [
    "{team} crowd ki pehli pasand. Nazar ka teeka laga lo, abhi tournament baqi hai.",
    "Crowd ne {team} ko number 1 pe rakha. Ab har team ka target {team} hai.",
    "{team}: the crowd's favourite. Favourites ka haal sab ko pata hai, poochna mat.",
    "{team} ko itna pyaar mila hai jitna rishta aunty ko foreign return larka. Dekhte hain kitna tikta hai.",
    "Crowd ka favourite {team}. Kisi ne nazar utaar di ho to theek, warna risk hai.",
    "Number 1 on paper. Kaghaz pe sher, ab LAN pe dekhte hain.",
  ], memes: [
    ["pk-shoaib", "baqi teams", "{team} crowd ka #1"],
    ["absolute-cinema", "crowd ne {team} ko #1 rank di", "absolute cinema"],
    ["pk-babu-bhaiya", "{team} jab crowd ki ranking dekhe", "number 1, baba"],
    ["roll-safe", "crowd ki ranking mein haar nahi sakte", "agar crowd ka #1 tum ho"],
  ] },
  { id: "middle", w: 3, when: (f) => f.middle, about: ["team"], lines: [
    "{team} crowd ki list mein {place}: na teen mein, na terah mein.",
    "{team} na top pe, na bottom pe. Middle class team: EMI pe chal rahi hai.",
    "{place} out of {teams}: {team} is the crowd's 'theek hai, chalo' pick.",
    "{team} ki ranking itni average hai jitna shaadi ka sab se pehla khana: na acha na bura.",
    "{team}: crowd ki nazar mein woh dost jo har plan mein 'dekhte hain' bolta hai.",
  ], memes: [
    ["pk-samajh-nahi", "Crowd ki ranking mein {team} ki jagah:"],
    ["pooh", "{team} average team hai", "{team} ek balanced mid-table contender hai"],
  ] },
  // ---- strong or weak overall
  { id: "strong", w: 5, when: (f) => f.strong && !f.first, about: ["team"], lines: [
    "{team} paper pe khatarnak hai. Bas LAN pe light na jaye.",
    "{team} ki rating dekh ke doosri teams ne chai pe charcha shuru kar di hai.",
    "{team} is the team nobody wants in their bracket. The crowd agrees.",
    "{team} ki team itni strong hai ke inke saath khelne wale bhi bolte hain 'easy rehna yaar'.",
  ], memes: [
    ["pk-jethalal-peek", "Baqi teams jab {team} ki rating dekhein:"],
    ["doge-cheems", "{team}", "aa jao sab", "baqi teams", "hum to sirf maze ke liye aaye hain"],
  ] },
  { id: "weak", w: 5, when: (f) => f.weak && !f.last, about: ["team"], lines: [
    "{team} ki rating average se neeche. Matlab practice ki zaroorat hai, aur bohot saari.",
    "{team} ko crowd ne zyada serious nahi liya. Inhein bhi shayad nahi lena chahiye.",
    "{team}: crowd ke hisaab se is LAN ka 'participation certificate' inhi ka hai.",
    "{team} jab lobby mein aaye to doosri teams ne apni civ zara aaram se chuni.",
  ], memes: [
    ["pk-aunty", "{team} ki rating", "beta pehle practice karo"],
    ["pk-kis-line", "{team} ko crowd ki ranking mein dekh ke:"],
  ] },
  // ---- skills
  { id: "soloTeam", w: 7, when: (f) => f.soloTeam, about: ["team"], lines: [
    "{team} ki teamwork dekh ke lagta hai teeno alag alag ghar se khel rahe hain, aur teeno ka WiFi bhi alag.",
    "{team} ka teamwork: teen log, teen plan, ek bhi kaam ka nahi.",
    "{team} mein teamwork utna hi hai jitna shaadi ke buffet mein line ka discipline.",
    "{team} ki team call: sab bolte hain, koi nahi sunta. PTV talk show vibes.",
    "{team} ko teamwork ka tuition chahiye. Fees teeno alag alag denge, obviously.",
    "Three players, three phones, three plans. {team}'s teamwork is a WhatsApp group nobody reads.",
    "{team} jab push karti hai to ek aage jata hai, ek peeche, aur teesra market chala jata hai.",
  ], memes: [
    ["pk-hera-trio", "{team} ki team call", "teen log, teen alag plans"],
    ["distracted", "apna boom", "{team}", "teamwork"],
    ["spongebob", "hum ek team hain", "hUm Ek TeAm HaIn"],
    ["gru", "{team} fight karegi", "sab saath push karenge", "teeno alag raste", "teeno alag raste"],
  ] },
  { id: "teamTeam", w: 5, when: (f) => f.teamTeam, about: ["team"], lines: [
    "{team} ka teamwork kamaal ka hai. Akele akele shayad kuch na kar saken, saath mein khatarnak.",
    "{team}: teeno ek hi thaali se khate hain. Crowd ko inka teamwork pasand hai.",
    "{team} ki calls itni sync mein hain jaise shaadi mein bhangra wale cousins.",
    "{team} wins on teamwork. Individually 'theek hain', together 'dekh ke khelna'.",
  ], memes: [
    ["handshake", "{star}", "{low}", "{team} ka teamwork"],
    ["drake", "akela hero banna", "{team} ka teamwork"],
  ] },
  { id: "best", w: 4, when: (f) => f.skGap >= 0.6, about: ["team"], lines: [
    "{team} ki {best} achi hai, {worst} pe baat na hi karein to behtar.",
    "{team}: {best} mein sher, {worst} mein bakri.",
    "{team} ki {best} dekh ke dil khush, {worst} dekh ke dil udaas. Mixed plate.",
    "{team} is all {best}, very little {worst}. A biryani with no salan.",
    "{team} ki {worst} itni kamzor hai ke {best} ka sara kaam pani mein.",
    "{team} ka plan: {best} se jeeto, {worst} ka koi zikr mat karo.",
  ], memes: [
    ["drake", "{team} ki {worst}", "{team} ki {best}"],
    ["two-buttons", "{best} pe focus", "{worst} theek karo", "{team}"],
    ["pk-jaldi-bol", "{team}, {worst} kab theek hogi?"],
  ] },
  { id: "allHigh", w: 6, when: (f) => f.allHigh, about: ["team"], lines: [
    "{team} ke teeno players crowd ke hisaab se 7 se upar. Yeh team nahi, all-star XI hai.",
    "{team} mein koi kamzor link nahi. Doosri teams ke liye bura khwab.",
    "{team}: no weak link, no excuses, no mercy.",
  ], memes: [
    ["pk-shoaib", "baqi teams ka lineup", "{team} ka lineup"],
  ] },
  { id: "allLow", w: 5, when: (f) => f.allLow, about: ["team"], lines: [
    "{team} ke teeno players crowd ke hisaab se 6 se neeche. Underdogs, but with style.",
    "{team} pe pressure zero hai. Kisi ko umeed hi nahi, to haarne ka gham bhi nahi.",
    "{team} plays for fun. Crowd ne bhi yehi socha hai.",
  ], memes: [
    ["pk-moye-moye", "{team} ke teeno players ki rating", "moye moye"],
  ] },
  // ---- the real table against the crowd
  { id: "over", w: 10, when: (f) => f.over, about: ["team"], lines: [
    "Crowd ne {team} ko {place} rakha, table mein {tp} pe baithe hain. Crowd ki rating ab sharminda hai.",
    "{team} crowd ki ranking ko chappal dikha rahi hai: rated {place}, table {tp}.",
    "{team} ne crowd ki bolti band kar di: {place} rank, aur table mein {tp}.",
    "The crowd said {place}. The table says {tp}. {team} has been reading the comments.",
  ], memes: [
    ["pk-shoaib", "crowd: {team} {place}", "table: {team} {tp}"],
    ["pikachu", "Crowd ne {team} ko {place} rakha, aur {team} table mein {tp} pe aa gayi"],
    ["batman-slap", "{team} to {place} hai", "table dekho, {tp}"],
  ] },
  { id: "under", w: 10, when: (f) => f.under, about: ["team"], lines: [
    "Crowd ne {team} ko {place} rakha tha, table mein {tp}. Crowd ka dil toot gaya.",
    "{team}: rated {place}, sitting {tp}. Nazar lag gayi, ya practice nahi ki?",
    "Expectation: {place}. Reality: {tp}. {team} ka haal cousin ki shaadi pe mehndi ki raat jaisa: plan kuch, hua kuch.",
    "{team} ko crowd ne {place} rakha, team ne khud ko {tp} pe rakh diya. Dono mein se ek galat hai.",
  ], memes: [
    ["pk-angry-fan", "{team}: crowd ka {place}", "table mein {tp}"],
    ["pk-disappointed-fan", "{team} ke fans jab table dekhein"],
    ["always-has-been", "{team} rated {place} tha?", "table mein to {tp} hai"],
  ] },
  { id: "winless", w: 8, when: (f) => f.winless, about: ["team"], lines: [
    "{team} abhi tak {rec}. Jeet ka intezaar aise hai jaise UPS ki beep ke baad bijli ka.",
    "{team} ka record {rec}. Rishta aunty bhi ab number block kar chuki hai.",
    "{rec}: {team} is collecting experience. Lots of it.",
  ], memes: [
    ["skeleton", "{team} ki pehli jeet", "{team} ke fans"],
    ["pk-moye-moye", "{team} ka record: {rec}", "moye moye"],
    ["this-is-fine", "{team}: {rec}", "{team}"],
  ] },
  { id: "unbeaten", w: 8, when: (f) => f.unbeaten, about: ["team"], lines: [
    "{team} abhi tak {rec}, unbeaten. Nazar ka teeka zaroori hai.",
    "{team}: {rec}. Doosri teams ab inke against civ chunte waqt ghabrati hain.",
    "Unbeaten {team} ({rec}). Somebody please check their WiFi, it's too stable.",
  ], memes: [
    ["absolute-cinema", "{team}: {rec}, unbeaten", "absolute cinema"],
    ["pk-babu-bhaiya", "{team} ka record", "{rec}, baba"],
  ] },
  { id: "asExpected", w: 4, when: (f) => f.asExpected, about: ["team"], lines: [
    "{team}: crowd ne {place} kaha, table ne bhi {tp} kaha. Crowd ne aaj apna homework kiya tha.",
    "Na surprise, na shock: {team} wahin hai jahan crowd ne socha tha.",
  ], memes: [
    ["same-picture", "crowd ki ranking", "{team} ki table position"],
  ] },
  // ---- always something to say
  { id: "anyLine", w: 2, when: () => true, about: ["team", "star", "low"], lines: [
    "{team} ka best player {star}, kamzor kadi {low}. Har team ki kahani, bas naam alag.",
    "{team} ke saath khelna aisa hai jaise Lahori nashta: bhaari, mazedaar, aur baad mein neend aati hai.",
    "{star} {team} ki jaan hai, {low} {team} ka imtehaan.",
    "{team} ki civ pick dekh ke lagta hai plan ghar se nahi, chacha ke dhabay se aaya hai.",
    "{team}: crowd ki nazar mein {star} hero, {low} sidekick.",
    "{team} ka WhatsApp group: {star} ke voice notes, {low} ke 'ok'.",
    "{team} ki team photo mein {star} beech mein hai. Baqi frame mein fit hone ki koshish kar rahe hain.",
  ], memes: [
    ["pk-jethalal-thinking", "{team} ka plan", "{star} ko sab de do"],
    ["roll-safe", "haarne ka darr nahi", "agar sab blame {low} pe daal do"],
    ["woman-cat", "{low}, tumhari wajah se haare!", "{star} ne akele kya kar liya?"],
    ["disaster-girl", "{team} ki pichli game", "{low}"],
    ["pk-kholi", "{low}, {star} ke saath ek team mein:"],
    ["pigeon", "average rating", "{team}", "kya yeh championship team hai?"],
    ["change-my-mind", "{star} is {team}"],
    ["monkey-puppet", "Jab koi poochhe {team} ka plan kya hai"],
    ["pk-munna", "{team}: hum jeetenge", "zaroori hai kya?"],
    ["pk-game-bajana", "{team} ke against khelne wali team ko:"],
    ["everywhere", "{star}", "{star} everywhere"],
    ["friendship-ended", "{low}", "{star}"],
  ] },
];

// ================================================================ one player
type PF = {
  top3: boolean; bottom3: boolean; first: boolean; teamBest: boolean; teamWorst: boolean; captain: boolean;
  oneTrick: boolean; balanced: boolean; solo: boolean; teamMan: boolean; split: boolean; playersLike: boolean; playersDislike: boolean;
  high: boolean; low: boolean; micro: boolean; macro: boolean; strat: boolean;
};

const PLAYER: Rule<PF>[] = [
  { id: "first", w: 9, when: (f) => f.first, about: ["p"], lines: [
    "{p} crowd ka number 1. Baqi sab ab {p} ke autograph ki line mein hain.",
    "{p} ki rating dekh ke baqi players ne chupke se apni rating screenshot karna band kar diya.",
    "{p} is the crowd's #1. Nazar utaar lo, chacha ke dhabay pe bhi log iski baat kar rahe hain.",
    "{p} ka naam sun ke lobby mein sab ka micro apne aap slow ho jata hai.",
  ], memes: [
    ["absolute-cinema", "{p} crowd ka #1", "absolute cinema"],
    ["pk-jethalal-peek", "Baqi 17 players jab {p} ki rating dekhein:"],
    ["change-my-mind", "{p} is the best player at this LAN"],
  ] },
  { id: "top3", w: 6, when: (f) => f.top3 && !f.first, about: ["p"], lines: [
    "{p} crowd ke top 3 mein. Podium pe jagah pakki, bas trophy ka intezaar.",
    "{p} ko crowd ne top 3 mein rakha hai. Ab is izzat ko LAN pe bachana hai.",
    "{p}: top-three material, says the crowd. Ab bas ghar wale bhi maan lein.",
  ], memes: [
    ["pk-babu-bhaiya", "{p} ki rank", "top 3, baba"],
  ] },
  { id: "bottom3", w: 6, when: (f) => f.bottom3, about: ["p"], lines: [
    "{p} crowd ki list mein neeche se teesre number tak. Potential bohot hai, bas abhi tak chhupa hua hai.",
    "{p} ki rating dekh ke tuition wale sir bhi bolein: 'beta, extra class aa jana'.",
    "{p}: crowd ke hisaab se is LAN ka hidden gem. Bohot hidden.",
    "{p} ki rating load shedding jaisi: aati hai, jaati hai, zyada der tikti nahi.",
  ], memes: [
    ["pk-samajh-nahi", "{p} ki rating dekh ke {p}:"],
    ["harold", "{p} jab apni rating dekhe", "phir bhi muskura ke 'gg' likhe"],
    ["pk-kis-line", "{p} ki rating dekh ke crowd:"],
  ] },
  { id: "teamBest", w: 5, when: (f) => f.teamBest && !f.first, about: ["p"], lines: [
    "{p} {team} ka sab se acha player. Team ka bojh bhi isi ke kandhe pe.",
    "{team} ki umeed ka naam: {p}. Baqi naam sirf fixture mein likhe hain.",
    "{p} carries {team}'s hopes and probably the snacks too.",
  ], memes: [
    ["pk-munna", "{p}: {team} ko akela uthaunga", "zaroori hai kya?"],
  ] },
  { id: "teamWorst", w: 5, when: (f) => f.teamWorst, about: ["p"], lines: [
    "{p} {team} ka sab se kam rated banda. Team bus ka conductor: kiraya leta hai, gaari nahi chalata.",
    "{p} ko {team} mein crowd ne aakhri rakha. Lekin har team ko ek dil ka acha banda bhi chahiye.",
    "{p}: {team} ki kamzor kadi, ya team ka secret weapon? Crowd pehle wale pe vote karta hai.",
    "{p} {team} ki team ka woh cousin hai jise shaadi mein bas tent lagane ka kaam milta hai.",
  ], memes: [
    ["pk-andar-lo", "{p} jab {team} ki jeet ki photo dekhe:"],
    ["pk-kholi", "{p} {team} ke strong players ke saath:"],
    ["uno", "{team} ko carry karna", "{p}"],
  ] },
  { id: "captain", w: 4, when: (f) => f.captain, about: ["p"], lines: [
    "Captain {p}: civ pick ka bojh, haar ka blame, aur jeet ka kuch credit.",
    "{p} captain hai. Matlab har haar ke baad pehla voice note isi ko aata hai.",
    "Captain {p} ki calls: aadhi samajh aati hain, aadhi baad mein replay mein.",
  ], memes: [
    ["pk-aunty", "Captain {p} ki calls", "koi nahi sunta"],
  ] },
  { id: "oneTrick", w: 7, when: (f) => f.oneTrick, about: ["p"], lines: [
    "{p} ki {best} kamaal, {worst} pe chup hi rahein. Ek pahiye wali cycle.",
    "{p}: {best} mein Ronaldo, {worst} mein mohalle ka goalkeeper.",
    "{p} ki {best} dekh ke dil khush, {worst} dekh ke petrol ki qeemat jaisa dukh.",
    "{p} plays {best} like a pro and {worst} like it's his first day on the keyboard.",
    "{p} ki {worst} itni kamzor hai ke {best} ka sara kaam {worst} kha jati hai.",
    "{p}: one skill, one dream. {best}.",
  ], memes: [
    ["drake", "{p} ki {worst}", "{p} ki {best}"],
    ["doge-cheems", "{p} ki {best}", "main sab sambhal lunga", "{p} ki {worst}", "mujhse na ho payega"],
    ["two-buttons", "{best} pe focus", "{worst} theek karo", "{p}"],
    ["pk-shoaib", "{p} ki {best}", "{p} ki {worst}"],
  ] },
  { id: "balanced", w: 3, when: (f) => f.balanced, about: ["p"], lines: [
    "{p} har cheez mein barabar: na koi kamaal, na koi kamzori. Plain doodh patti.",
    "{p} is the all-rounder: equally okay at everything.",
    "{p} ki chaaron skills ek jaisi. Consistency ka badshah, highlight reel ka mehmaan.",
  ], memes: [
    ["same-picture", "{p} ki {best}", "{p} ki {worst}"],
  ] },
  { id: "solo", w: 6, when: (f) => f.solo, about: ["p"], lines: [
    "{p} ki teamwork sab se kamzor. Team call pe headphone utaar ke khelta hoga.",
    "{p}: akela khelta hai, akela jeetta hai, akela haarta hai, aur phir team ko blame karta hai.",
    "{p} ka teamwork itna kam hai ke WhatsApp pe bhi sirf 'seen' karta hai.",
    "{p} ko teamwork ka matlab samjhao to bolta hai 'haan haan, main flank pe hoon'.",
  ], memes: [
    ["distracted", "apna boom", "{p}", "team ki call"],
    ["left-exit", "team ke saath push", "akela raid", "{p}"],
    ["pk-jethalal-thinking", "{p}: team ke saath chalun?", "nahi, main apna game khelunga"],
  ] },
  { id: "teamMan", w: 4, when: (f) => f.teamMan, about: ["p"], lines: [
    "{p} ka teamwork sab se acha. Har team ko aisa ek banda chahiye jo sab ki sune.",
    "{p}: team ka glue. Baqi tootay, {p} jodta hai.",
    "{p} ki teamwork dekh ke lagta hai yeh banda shaadi mein bhi sab ki plates bharta hai.",
  ], memes: [
    ["handshake", "{p}", "{team}", "teamwork"],
  ] },
  { id: "split", w: 6, when: (f) => f.split, about: ["p"], lines: [
    "{p} pe crowd do hisson mein bata hua hai: kuch kehte hain pro, kuch kehte hain 'kaun?'.",
    "{p} ki ratings mein itna farq hai jitna ammi aur abbu ki raye mein shaadi ke menu pe.",
    "The crowd can't agree on {p}. Somebody book a 1v1 and settle it.",
  ], memes: [
    ["woman-cat", "{p} pro hai!", "{p} kaun?"],
    ["pk-samajh-nahi", "{p} ki ratings dekh ke crowd:"],
  ] },
  { id: "playersLike", w: 6, when: (f) => f.playersLike, about: ["p"], lines: [
    "Players {p} ko crowd se zyada rate karte hain. Players ko pata hai, crowd ko abhi pata chalega.",
    "{p}: underrated by the crowd, respected by the lobby.",
  ], memes: [
    ["pk-jethalal-peek", "Players jab crowd ki {p} wali rating dekhein:"],
  ] },
  { id: "playersDislike", w: 6, when: (f) => f.playersDislike, about: ["p"], lines: [
    "Crowd {p} ko zyada rate karta hai, players kam. Lobby wale kuch jaante hain jo crowd nahi jaanta.",
    "{p}: crowd ka hero, players ka 'theek hai'.",
  ], memes: [
    ["batman-slap", "crowd: {p} pro hai", "players: humne khela hai uske saath"],
  ] },
  { id: "micro", w: 4, when: (f) => f.micro, about: ["p"], lines: [
    "{p} ki micro dekh ke lagta hai haath nahi, rickshaw ka meter chal raha hai.",
    "{p} ke haath itne tez hain ke mouse ko overtime chahiye.",
  ], memes: [
    ["pk-game-bajana", "{p} ki micro ke saamne:"],
  ] },
  { id: "macro", w: 4, when: (f) => f.macro, about: ["p"], lines: [
    "{p} ki macro: villagers itne ke census karna pare.",
    "{p} ka boom dekh ke lagta hai yeh banda real life mein bhi plot pe plot leta hai.",
  ], memes: [
    ["pk-babu-bhaiya", "{p} ka boom", "itne villagers, baba"],
  ] },
  { id: "strat", w: 4, when: (f) => f.strat, about: ["p"], lines: [
    "{p} ki strategy itni gehri hai ke kabhi kabhi khud bhi samajh nahi aati.",
    "{p}: plan A, plan B, aur plan C jo sirf {p} ko pata hai.",
  ], memes: [
    ["expanding-brain", "attack karo", "boom karo", "fast castle", "{p} ka plan"],
  ] },
  { id: "anyP", w: 1, when: () => true, about: ["p"], lines: [
    "{p} ki rating {ov}. Na itni achi ke ghamand ho, na itni buri ke ghar wale pooche.",
    "{p}: {team} ka banda, crowd ki nazar mein {ov}. Ab LAN pe dekhte hain.",
    "{p} ka best {best}, kamzor {worst}. Crowd ne sab note kar liya hai.",
  ], memes: [
    ["pk-munna", "{p}: main {best} ka badshah hoon", "{worst} zaroori hai kya?"],
  ] },
];

// ================================================================ the whole field
type FF = { hasCaps: boolean; hasGap: boolean; hasSolo: boolean; played: boolean };
const FIELD: Rule<FF>[] = [
  { id: "topTeam", w: 8, when: () => true, about: ["topTeam", "lastTeam"], lines: [
    "Crowd ka favourite {topTeam}, aur sab se kam umeed {lastTeam} se. Ab dekhte hain kaun crowd ko sharminda karta hai.",
    "{topTeam} upar, {lastTeam} neeche. Beech mein sab apni apni practice ka bahana bana rahe hain.",
    "Top: {topTeam}. Bottom: {lastTeam}. Middle: everybody pretending they saw this coming.",
  ], memes: [
    ["pk-shoaib", "{topTeam} crowd ki ranking dekh ke", "{lastTeam} crowd ki ranking dekh ke"],
    ["drake", "{lastTeam}", "{topTeam}"],
  ] },
  { id: "topPlayer", w: 8, when: () => true, about: ["topP", "lowP"], lines: [
    "{topP} crowd ka number 1, {lowP} ko abhi recognition ka intezaar. Sab ki apni apni journey.",
    "Is LAN ka highest rated {topP}. Lowest rated? Naam nahi lenge... {lowP}.",
    "{topP} aur {lowP} ek hi LAN pe. Ek ka autograph, doosre ki selfie.",
  ], memes: [
    ["doge-cheems", "{topP}", "crowd ka #1", "{lowP}", "main bhi aaya hoon"],
    ["pk-kholi", "{lowP}, {topP} ke saath ek LAN pe:"],
  ] },
  { id: "bestAt", w: 6, when: () => true, about: ["bestMicro", "bestMacro"], lines: [
    "Micro ka badshah {bestMicro}, macro ka badshah {bestMacro}. Dono ko ek team mein daal do to LAN band.",
    "Sab se tez haath {bestMicro}, sab se bara boom {bestMacro}, sab se gehri soch {bestStrat}.",
    "Teamwork ka asli khiladi {bestTeamwork}. Baqi sab 'main flank pe hoon' wale hain.",
  ], memes: [
    ["handshake", "{bestMicro} ki micro", "{bestMacro} ki macro", "dream team"],
    ["pk-hera-trio", "{bestMicro}, {bestMacro}, {bestStrat}", "crowd ki dream team"],
  ] },
  { id: "worstTw", w: 6, when: (f) => f.hasSolo, about: ["soloTeam"], lines: [
    "Sab se kamzor teamwork {soloTeam} ki. Teen log ek hi game mein, teen alag duniyaon mein.",
    "{soloTeam} ki team call sun ke PTV ke talk show bhi sharmaa jayein.",
  ], memes: [
    ["pk-hera-trio", "{soloTeam} ki team call", "sab bol rahe hain, koi nahi sun raha"],
  ] },
  { id: "caps", w: 6, when: (f) => f.hasCaps, about: ["topCap", "lowCap"], lines: [
    "Captains mein sab se upar {topCap}, sab se neeche {lowCap}. Captain ki armband rating nahi badalti.",
    "Captain {lowCap} ki rating sab captains mein sab se kam. Armband hai, aura nahi.",
    "Best captain on paper: {topCap}. Ab dekhna hai calls bhi itni achi hain ya nahi.",
  ], memes: [
    ["drake", "Captain {lowCap}", "Captain {topCap}"],
    ["pk-munna", "Captain {lowCap}: main bhi captain hoon", "zaroori hai kya?"],
  ] },
  { id: "gapTeam", w: 5, when: (f) => f.hasGap, about: ["gapTeam"], lines: [
    "Sab se bari andar ki gap {gapTeam} mein: ek player PSL, ek mohalla cricket.",
    "{gapTeam} mein star aur support ka farq itna hai ke beech mein ek pul banana pare.",
  ], memes: [
    ["pk-shoaib", "{gapTeam} ka star", "{gapTeam} ka support"],
  ] },
  { id: "general", w: 3, when: () => true, about: [], lines: [
    "Crowd ne ratings de di hain. Ab players ke paas LAN pe sirf ek kaam hai: crowd ko galat sabit karna.",
    "Is LAN ki ratings dekh ke lagta hai Lahore ki sardi mein bhi garmi hone wali hai.",
    "Jo crowd ki rating se naraz hai, woh LAN pe aa ke jawab de. Chai crowd ki taraf se.",
    "Ratings are in. Excuses open at the LAN, right after the WiFi password.",
    "Kuch players crowd ki rating dekh ke khush, kuch ne app hi uninstall kar diya.",
    "Crowd ke paas rating hai, players ke paas mouse. LAN pe dekhte hain kis ki chalti hai.",
  ], memes: [
    ["pk-game-bajana", "LAN pe crowd ki ratings ka jawab:"],
    ["pk-jaldi-bol", "Crowd, jaldi bolo: kaun jeetega?"],
    ["monkey-puppet", "Jab koi poochhe tumne apne aap ko kitni rating di"],
    ["pk-aunty", "Crowd ki ratings", "sab ghalat hain, mera beta best hai"],
  ] },
];

// ================================================================ head to head
type CF = { mates: boolean; sweep: boolean; close: boolean; mismatch: boolean; split: boolean; bigSkill: boolean; edge: boolean; teams: boolean };
const COMPARE: Rule<CF>[] = [
  { id: "mates", w: 9, when: (f) => f.mates, about: ["W", "L"], lines: [
    "{W} aur {L} ek hi team mein. Crowd ne {W} ko aage rakha: ghar ki baat ghar mein rehni chahiye thi.",
    "Teammates, but the crowd picked a favourite: {W}. {L} will hear about this at dinner.",
    "Ek hi team, ek hi tent, lekin crowd ki nazar mein {W} bara bhai.",
  ], memes: [
    ["pk-kholi", "{L} jab dekhe crowd ne {W} ko aage rakha:"],
    ["friendship-ended", "{L}", "{W}"],
  ] },
  { id: "sweep", w: 9, when: (f) => f.sweep, about: ["W", "L"], lines: [
    "{W} chaaron skills mein {L} se aage. Yeh comparison nahi, clean sweep hai.",
    "4-0. {W} ne {L} ko har skill mein peeche chhor diya. Itni safai to ammi bhi mehmaanon se pehle nahi karti.",
    "{L} ko {W} se compare karna aise hai jaise cycle ko Daewoo se.",
    "{W} wins all four. {L} wins the 'best effort' certificate.",
  ], memes: [
    ["pk-shoaib", "{L}: chaaron skills", "{W}: chaaron skills mein aage"],
    ["doge-cheems", "{W}", "chaaron skills", "{L}", "main try karunga"],
    ["batman-slap", "{L} bhi utna hi acha hai", "chaaron skills dekho"],
  ] },
  { id: "close", w: 8, when: (f) => f.close, about: ["W", "L"], lines: [
    "{W} aur {L} mein farq itna kam ke toss se faisla ho. Ya ek 1v1, crowd ke saamne.",
    "Barabar ki takkar: {W} vs {L}. Crowd ne bhi haath khare kar diye.",
    "Too close to call. Somebody book {W} vs {L} for the LAN floor.",
    "{W} aur {L} ki rating mein utna farq hai jitna do doodh pattiyon mein.",
  ], memes: [
    ["same-picture", "{W}", "{L}"],
    ["handshake", "{W}", "{L}", "barabar ki rating"],
    ["pk-jethalal-thinking", "Crowd: {W} behtar hai?", "ya {L}?"],
  ] },
  { id: "mismatch", w: 8, when: (f) => f.mismatch, about: ["W", "L"], lines: [
    "{W} vs {L}: yeh match nahi, mismatch hai. Cycle aur Lambo ki race.",
    "{L} ko {W} ke saamne bhejna aise hai jaise tape ball wale ko Test match mein.",
    "{W} vs {L}: one brought an army, the other brought a villager and hope.",
    "{L} ke liye mashwara: {W} ke against civ kuch bhi lo, chai pehle pee lena.",
  ], memes: [
    ["pk-game-bajana", "{W} ka {L} ke liye message:"],
    ["pk-andar-lo", "{L} jab {W} ke saath ek hi bracket mein aaye:"],
    ["pk-moye-moye", "{L} vs {W}", "moye moye"],
    ["uno", "{W} ke against khelna", "{L}"],
  ] },
  { id: "split", w: 6, when: (f) => f.split, about: ["W", "L"], lines: [
    "2-2: {W} aur {L} ne skills baant li hain jaise bhai bahan TV remote.",
    "{W} aur {L} do do skills mein aage. Shaadi ke menu jaisa: dono ki pasand thori thori.",
    "Two skills each: {W} and {L} split it like a plate of biryani between cousins.",
  ], memes: [
    ["handshake", "{W} ki {aBest}", "{L} ki {bBest}", "2-2"],
  ] },
  { id: "bigSkill", w: 6, when: (f) => f.bigSkill, about: ["W", "L"], lines: [
    "Sab se bari gap {big} mein: {bigLead} aage, aur bohot aage.",
    "{big} mein {bigLead} itna aage hai ke doosra rear-view mirror mein bhi nazar nahi aata.",
    "{bigTrail} ki {big} dekh ke {bigLead} muskura raha hai.",
  ], memes: [
    ["drake", "{bigTrail} ki {big}", "{bigLead} ki {big}"],
    ["pk-shoaib", "{bigTrail} ki {big}", "{bigLead} ki {big}"],
  ] },
  { id: "edge", w: 4, when: (f) => f.edge, about: ["W", "L"], lines: [
    "{W} aage, lekin {L} ki {trailBest} mein abhi jaan baqi hai.",
    "{L} haara nahi, bas {W} thora zyada jeeta. Ammi wali logic.",
    "{W} leads, {L} has {trailBest}. That's the plot twist.",
  ], memes: [
    ["pk-samajh-nahi", "{L}: main {trailBest} mein aage hoon"],
  ] },
  { id: "teams", w: 5, when: (f) => f.teams, about: ["W", "L"], lines: [
    "{W} vs {L}: crowd {W} ke saath hai. {L} ke saath sirf unke ghar wale.",
    "{L} ko {W} ke against plan ki zaroorat hai, aur shayad thori si nazar bhi.",
    "{W} ke fans chai la rahe hain, {L} ke fans abhi parking dhoond rahe hain.",
  ], memes: [
    ["pk-jaldi-bol", "{W} ya {L}, jaldi bol!"],
    ["trade-offer", "{W} ka ek player", "{L} ke teeno players"],
  ] },
  { id: "any", w: 2, when: () => true, about: ["W", "L"], lines: [
    "Crowd ka faisla: {W}. {L} ka jawab: 'match mein dekhte hain'. Classic.",
    "{W} vs {L}: crowd ne apna vote de diya. Ab mouse ki baari.",
    "{L} ke liye achi khabar: rating se match nahi jeete jaate. Buri khabar: {W} ko bhi yeh pata hai.",
  ], memes: [
    ["woman-cat", "{L} {W} se behtar hai!", "crowd ki rating dekho"],
    ["pk-munna", "{L}: main {W} ko hara dunga", "zaroori hai kya?"],
    ["pigeon", "{W}", "{L}", "kya yeh mera level hai?"],
  ] },
];

// ================================================================ more of the same rules (merged in by id)
const MORE: Record<string, string[]> = {
  "TEAM:carry": [
    "{team} ka game dekh ke lagta hai {star} ne baqi do ko charity mein team mein rakha hai.",
    "{star} ke kandhe itne mazboot hain ke {team} ke saath saath unka WiFi bill bhi utha le.",
    "{team} ki jeet ka formula: 90% {star}, 10% {star} ka mood.",
    "{star} haar jaye to {team} haar jati hai. {star} jeet jaye to {team} 'humne jeeta' bolti hai.",
    "{star} ke saath {team} ke baqi players aise hain jaise biryani mein aaloo: hain, lekin koi unke liye nahi khata.",
    "{team} ki team talk: {star} bolta hai, baqi 'ji bhai' bolte hain.",
    "Agar {team} ek ghar hai to {star} us ka generator hai. Baqi sirf pankhe.",
    "{star} ke bina {team} wohi hai jo UPS bina battery ke: sirf beep.",
  ],
  "TEAM:capLow": [
    "{c} ki captaincy aisi hai jaise naye driver ke haath mein Daewoo: steering pakri hai, gaari {star} chala raha hai.",
    "Captain {c} ki pehli call: '{star}, tum hi kuch karo'.",
    "{c} captain hai kyunke kisi ko to group ka admin banna tha.",
    "Crowd ne {c} ko team mein aakhri rakha, phir bhi armband wapas nahi liya. Yeh hoti hai dosti.",
  ],
  "TEAM:gap": [
    "{star} aur {low} ki rating ka farq dekh ke lagta hai ek ne game kharidi, doosre ne sirf box.",
    "{star} biryani ki boti hai, {low} us ka tez patta.",
    "{team} mein {star} ka level alag, {low} ka planet alag.",
    "{low} ko {star} ke saath khelte dekh ke lagta hai cousin ko zabardasti shaadi ke dance mein daal diya.",
    "{star} highlight reel banata hai, {low} us reel ka 'blooper' section.",
    "{star} Motorway pe hai, {low} abhi GT Road ke traffic mein phansa hai.",
  ],
  "TEAM:lowDrag": [
    "{low} ki {worstLow} dekh ke {team} ke baqi do ne mute ka button dhoondna shuru kar diya.",
    "{team} ki {worstLow} ki report card pe red line: {low} ke naam.",
    "{low} ki {worstLow} itni kamzor hai ke ammi ki chappal bhi isse tez chalti hai.",
  ],
  "TEAM:even": [
    "{team} ke teeno players ek jaise hain. Agar ek ghum ho jaye to kisi ko pata bhi na chale.",
    "{team}: teeno ki rating barabar, teeno ka ego bhi barabar.",
    "{team} mein koi captain ke baghair bhi chal sakta hai, kyunke sab ek doosre jaise hain.",
  ],
  "TEAM:last": [
    "{team} ko crowd ne itna neeche rakha hai ke inki ranking ko dhoondne ke liye torch chahiye.",
    "{team} ke liye LAN ka sab se bara goal: crowd ko ghalat sabit karna. Doosra goal: free chai.",
    "{team}: aakhri number, lekin dil number one. Crowd ko dil se kya.",
    "{team} ki ranking dekh ke Lahore ki dhund bhi bole: 'mujhe bhi itna kam nazar nahi aata'.",
  ],
  "TEAM:first": [
    "{team} ko crowd ne itna sar pe chadha liya hai ke ab gir gaye to awaaz Lahore tak jayegi.",
    "{team} crowd ka #1: baqi teams ab inki civ pick ka screenshot le rahi hain.",
    "Favourite hona asaan hai, favourite rehna mushkil. {team}, khayal rakhna.",
  ],
  "TEAM:middle": [
    "{team}: crowd ki ranking mein woh seat jahan na fan pohanchta hai, na AC.",
    "{team} ki ranking {place}: na itni achi ke ghamand, na itni buri ke sharam.",
    "{team} beech mein hai. Shaadi mein beech wali table: na dulha dikhta hai, na khana jaldi aata hai.",
  ],
  "TEAM:soloTeam": [
    "{team} ki teamwork itni kamzor hai ke teeno ek hi game mein alag alag map pe lagte hain.",
    "{team} ke liye 'push together' ek myth hai, jaise load shedding ka schedule.",
    "{team} ka teamwork dekh ke lagta hai inka WhatsApp group bhi 'mute' pe hai.",
    "{team} ki calls: 'main aa raha hoon' (nahi aaya), 'ruko' (koi nahi ruka), 'gg' (sab ne likha).",
  ],
  "TEAM:best": [
    "{team} ki {best} pe crowd fida, {worst} pe crowd khafa.",
    "{team} ko {worst} ka tuition chahiye, aur {best} ka koi tuition de sakti hai.",
    "{team}: {best} mein PhD, {worst} mein abhi KG.",
  ],
  "TEAM:anyLine": [
    "{team} ki tayyari: practice kam, voice notes zyada.",
    "{team} ke saath LAN pe sab se zyada chai {low} piyega, aur sab se zyada kaam {star} karega.",
    "{team} ki team photo: {star} pose de raha hai, {low} chips kha raha hai.",
    "{team} ka plan B bhi {star} hai, plan C bhi {star}. Plan D: chai break.",
    "{team} ko dekh ke lagta hai yeh team LAN pe khelne kam, khana khane zyada aa rahi hai.",
    "{team} ka motto: 'jeetenge to bhi party, haarenge to bhi biryani'.",
    "{team} ki strategy meeting chacha ke dhabay pe hoti hai, decisions doodh patti ke baad.",
    "{star} {team} ka Wasim Akram hai, {low} abhi net bowler.",
    "{team} ki LAN entry: {star} aage, {low} peeche, aur charger kisi ke paas nahi.",
    "{team} ke paas talent hai, bas ek hi player mein: {star}.",
  ],
  "PLAYER:oneTrick": [
    "{p} ki {best} itni achi hai ke {worst} ka sara qarz utar deti hai. Taqreeban.",
    "{p}: {best} mein shair, {worst} mein shor.",
    "{p} ki {worst} dekh ke lagta hai yeh skill abhi download ho rahi hai.",
  ],
  "PLAYER:solo": [
    "{p} ki teamwork itni kamzor hai ke apne villagers se bhi baat nahi karta.",
    "{p} team mein aise hai jaise shaadi mein woh banda jo sirf apni plate bharta hai.",
    "{p} ke liye 'team' sirf ek lafz hai jo lobby ke naam mein likha hota hai.",
  ],
  "PLAYER:bottom3": [
    "{p} ki rating dekh ke lagta hai crowd ne pencil se likhi hai: mitaayi ja sakti hai.",
    "{p} ko crowd ne neeche rakha. Ab LAN pe izzat wapas lene ka waqt hai.",
    "{p}: crowd ka 'sleeper pick'. Abhi tak so hi raha hai.",
  ],
  "PLAYER:teamWorst": [
    "{p} {team} ka woh player hai jis ke liye baqi do pehle se 'koi baat nahi' tayyar rakhte hain.",
    "{p} ke bina {team} ka average upar, lekin team mein hasi kam.",
    "{p}: {team} ka sab se kam rated, aur sab se zyada 'sorry bhai' bolne wala.",
  ],
  "PLAYER:teamBest": [
    "{p} {team} ka Babar Azam: sab umeed isi se, sab blame bhi isi pe.",
    "{p} ke kandhon pe {team} aur {team} ke kandhon pe sirf bag.",
  ],
  "PLAYER:anyP": [
    "{p} ki rating {ov}. Crowd ne socha, likha, aur chai pe chala gaya.",
    "{p} ke liye crowd ka paighaam: {worst} pe kaam karo, {best} pe ghamand mat karo.",
    "{p}: LAN pe aao, rating ka jawab mouse se do.",
    "{p} ki {best} dekh ke crowd khush, {worst} dekh ke crowd chup.",
  ],
  "FIELD:general": [
    "Crowd scouting ka result: sab ne apne dost ko zyada aur dushman ko kam rating di. Pakistani tradition.",
    "Ratings dekh ke kuch players ne bio mein 'underrated' likh diya hai.",
    "Is LAN pe sab se zyada load: crowd ki ratings ka, aur bijli ka.",
    "Rating kam aayi? Fikar na karo, rishta aunty bhi pehli baar mein 'na' kehti hai.",
    "Crowd ki ratings final nahi hain. Final sirf woh hai jo LAN ke screen pe aata hai.",
  ],
  "COMPARE:mismatch": [
    "{W} vs {L}: ek taraf Shoaib Akhtar ka bouncer, doosri taraf mohalle ka underarm.",
    "{L} ke liye {W} ke against best plan: lobby mein der se aao.",
    "{W} aur {L} ki rating ka farq: Mall Road se Motorway tak.",
  ],
  "COMPARE:close": [
    "{W} vs {L}: rating mein itna farq bhi nahi jitna do bhaiyon ke chai ke cup mein.",
    "{W} aur {L} ka faisla crowd nahi kar saka. Toss kar lo, ya ammi se poochh lo.",
    "{W} vs {L}: jaise Lahore vs Karachi ki biryani bahas. Koi nahi jeetega, sab larenge.",
  ],
  "COMPARE:sweep": [
    "{W} ne {L} ko chaaron skills mein aise hara diya jaise ammi har bahas mein jeetti hain.",
    "{L} ke paas {W} ke against ek bhi skill nahi. Bas dosti ka rishta.",
  ],
  "COMPARE:any": [
    "{W} vs {L}: crowd ne faisla sunaya, {L} ne appeal kar di.",
    "{W} aage hai, {L} ke paas abhi bhi bahane bohot hain.",
    "{L} ka {W} ke liye message: 'LAN pe milte hain'. {W} ka jawab: 'seen'.",
  ],
};
Object.assign(MORE, {
  "TEAM:capMid": [
    "Captain {c} {team} ka vice-president lagta hai: kursi badi, faisle {star} ke.",
    "{c} captain hai, {star} superstar hai. Ghar mein abbu ki chalti hai, lekin remote bhai ke paas.",
  ],
  "TEAM:strong": [
    "{team} ko dekh ke doosri teams ne apne WhatsApp group ka naam 'bas izzat bacha lo' rakh diya.",
    "{team} ki rating itni achi hai ke opponents ki civ pick bhi kaanpti hai.",
    "{team} LAN pe aise aayegi jaise baraat: dhol, shor, aur poora mohalla saath.",
  ],
  "TEAM:weak": [
    "{team} ke liye LAN ek seekhne ka mauqa hai. Bohot saari seekh, thori si jeet.",
    "{team} ki rating dekh ke lagta hai yeh team LAN pe experience lene aa rahi hai, trophy nahi.",
    "{team}: crowd ne kam rating di, ab LAN pe ghussa nikalna hai. Shareef tareeqe se.",
  ],
  "TEAM:teamTeam": [
    "{team} ka teamwork itna acha hai ke ek ki chai thandi ho to teeno ki ho jati hai.",
    "{team} ek doosre ki calls itni sunte hain jitna koi ammi ki bhi nahi sunta.",
  ],
  "TEAM:allHigh": [
    "{team} mein bench pe baithne wala bhi doosri team mein captain hota.",
    "{team} ki team sheet dekh ke organisers ne socha 'yeh to fixed hai'. Nahi hai, bas strong hai.",
  ],
  "TEAM:allLow": [
    "{team} ki team LAN pe sirf ek cheez ke liye aa rahi hai: maze. Aur shayad free biryani.",
    "{team} se kisi ko koi umeed nahi. Sab se khatarnak team wohi hoti hai.",
  ],
  "TEAM:over": [
    "{team} ne crowd ki rating ka chalaan kaat diya: {place} se seedha {tp}.",
    "Crowd ki rating: {place}. {team} ki performance: 'kaun crowd?'",
  ],
  "TEAM:under": [
    "{team} ko crowd ne itni umeed di thi, team ne itni hi jaldi wapas kar di.",
    "{team} ki performance us shaadi jaisi: card pe 'grand reception', venue pe 'tent mein bijli nahi'.",
  ],
  "TEAM:winless": [
    "{team} ki jeet ka intezaar matric ke result jaisa: sab poochh rahe hain, kisi ko pata nahi.",
    "{team} ka record {rec}. Haar ka bhi ek apna maza hai, lekin itna bhi nahi.",
  ],
  "TEAM:unbeaten": [
    "{team} {rec}. Kisi ne inka WiFi check kiya? Itna stable kaise?",
    "{team} haar nahi rahi. Doosri teams ab sirf ek cheez maang rahi hain: rematch.",
  ],
  "PLAYER:captain": [
    "Captain {p} ka sab se bara hathiyar: 'chalo, next game'.",
    "Captain {p} ke voice notes 3 minute ke, plan 3 second ka.",
  ],
  "PLAYER:top3": [
    "{p} top 3 mein. Ab har koi isi ke flank pe jana chahta hai, aur isi ko hi maarna.",
    "{p} ki rating dekh ke opponents ka pehla sawaal: 'yeh kis team mein hai?'",
  ],
  "PLAYER:split": [
    "{p} pe crowd ki raaye aisi bati hui hai jaise doodh patti vs green tea: koi beech ka raasta nahi.",
    "{p}: aadhay kehte hain legend, aadhay kehte hain 'kal hi to haara tha'.",
  ],
  "PLAYER:teamMan": [
    "{p} team ka woh banda hai jo game ke baad sab ke liye chai bhi laata hai.",
    "{p} ki teamwork dekh ke lagta hai yeh banda group project mein bhi sab ka kaam kar deta tha.",
  ],
  "PLAYER:balanced": [
    "{p} ki chaaron skills ek jaisi: na koi shikayat, na koi tareef. Sarkari naukri wali vibes.",
  ],
  "PLAYER:micro": [
    "{p} ki micro itni tez ke archers ko bhi chakkar aa jate hain.",
    "{p} ke clicks ki awaaz se padosi bhi jaag jate hain.",
  ],
  "PLAYER:macro": [
    "{p} ka economy dekh ke State Bank bhi notes le raha hai.",
    "{p} itna boom karta hai ke villagers ko bhi overtime milta hai.",
  ],
  "PLAYER:strat": [
    "{p} ka plan itna gehra ke opponents ko replay mein samajh aata hai.",
    "{p} chess ka shauqeen hai, bas pieces ki jagah knights hain.",
  ],
  "FIELD:topTeam": [
    "{topTeam} ko crowd ka pyaar, {lastTeam} ko crowd ka 'koi baat nahi'.",
    "{lastTeam} ke paas ek hi option: {topTeam} ko hara ke crowd ka munh band karna.",
  ],
  "FIELD:topPlayer": [
    "{topP} ka autograph lena ho to line abhi se lagao. {lowP} ka autograph... wo bhi le lo, dil rakh lo.",
    "{topP} ko crowd ka salaam. {lowP} ko crowd ki best wishes, aur ek extra practice session.",
  ],
  "FIELD:caps": [
    "{topCap} ki captaincy crowd ko pasand, {lowCap} ki captaincy crowd ko 'theek hai'.",
  ],
  "COMPARE:mates": [
    "{W} aur {L} ek team mein, ek tent mein, lekin crowd ki rating mein alag alag kamron mein.",
    "{L}, apne hi teammate {W} se peeche. Ghar ka bhedi, crowd ka faisla.",
  ],
  "COMPARE:split": [
    "{W} aur {L}: aadhi skills tumhari, aadhi meri. Bilkul shaadi ke kharchay ki tarah.",
  ],
  "COMPARE:bigSkill": [
    "{big} mein {bigLead} aur {bigTrail} ka farq itna hai jitna Lahore aur Murree ki sardi mein.",
  ],
  "COMPARE:teams": [
    "{W} vs {L}: crowd ki nazar mein ek taraf baraat, ek taraf mehmaan.",
    "{L} ke fans ka plan: {W} ke match ke din chhutti le lo, dil tootne ka risk hai.",
  ],
});

Object.assign(MORE, {
  "TEAM:even": [...MORE["TEAM:even"], "{team} mein agar koi haare to blame kis pe daalein? Sab ki rating ek jaisi hai. Mushkil hai.", "{team} ki team aisi hai jaise teen ek jaise kurtay: koi farq nahi, bas size."],
  "TEAM:best": [...MORE["TEAM:best"], "{team} ki {best} dekh ke tareef, {worst} dekh ke khamoshi. Rishta aunty ki report jaisi.", "{team} ka resume: {best} mein expert, {worst} mein 'learning'."],
  "TEAM:lowDrag": [...MORE["TEAM:lowDrag"], "{low} ki {worstLow} ki wajah se {team} ka graph Lahore ke smog jaisa: neeche hi neeche."],
  "TEAM:anyLine": [...MORE["TEAM:anyLine"],
    "{team} ki team bus mein {star} driving seat pe, {low} sirf horn bajata hai.",
    "{team} ke paas ek hi hathiyar: {star}. Aur ek hi bahana: {low} ka net.",
    "{team} ki pre-match meeting: 10 minute biryani, 2 minute strategy.",
    "{team} ki civ pick: jo {star} kahe. Aur jo {low} kahe woh bhi sun lete hain, phir {star} wali lete hain.",
    "{team} ki jeet ka nuskha: {star} ko chai do, {low} ko chips, aur sab ko chup.",
  ],
  "PLAYER:anyP": [...MORE["PLAYER:anyP"],
    "{p} ki rating {ov}: na itni achi ke photo frame karwayein, na itni buri ke chupayein.",
    "{p} ka {best} dekh ke crowd ne 'wah', {worst} dekh ke 'hmm'.",
    "{p} LAN pe aayega, {best} dikhayega, {worst} chupayega. Plan simple hai.",
  ],
  "PLAYER:oneTrick": [...MORE["PLAYER:oneTrick"], "{p} ki {best} aur {worst} ka farq dekh ke lagta hai do alag log khel rahe hain.", "{p}: {best} mein shahi tukra, {worst} mein sookhi roti."],
  "PLAYER:solo": [...MORE["PLAYER:solo"], "{p} team call pe sirf ek cheez bolta hai: 'main aa raha hoon'. Kabhi nahi aata."],
  "PLAYER:bottom3": [...MORE["PLAYER:bottom3"], "{p} ki rating ko crowd ne 'under construction' ka board laga diya hai."],
  "PLAYER:teamWorst": [...MORE["PLAYER:teamWorst"], "{p}: {team} ki team mein sab se kam rated, lekin LAN pe sab se zyada khana khane ka record shayad isi ka."],
  "FIELD:general": [...MORE["FIELD:general"],
    "Crowd scouting ka asar: kuch players ne raat ko practice shuru kar di, kuch ne crowd ko block.",
    "LAN se pehle ratings, LAN ke baad bahane. Pakistani tournament ki taraqqi.",
    "Crowd ki rating aur asli game ka utna hi rishta hai jitna weather forecast aur Lahore ki baarish ka.",
  ],
  "COMPARE:any": [...MORE["COMPARE:any"], "{W} aur {L} ka muqabla: crowd ke paas numbers, {L} ke paas umeed.", "{L} ka plan {W} ke against: chai pe bula ke dosti kar lo."],
  "COMPARE:mismatch": [...MORE["COMPARE:mismatch"], "{W} vs {L}: ek taraf PSL ka opener, doosri taraf gali ka last batsman."],
  "COMPARE:close": [...MORE["COMPARE:close"], "{W} aur {L} itne barabar hain ke crowd ne aankhein band kar ke rating di hogi."],
});

const MORE_MEMES: Record<string, M[]> = {
  "TEAM:carry": [["pk-munna", "{team}: hum teen hain", "zaroori hai kya? {star} kaafi hai"], ["pk-babu-bhaiya", "{team} ka plan", "{star} ko de do, baba"]],
  "TEAM:gap": [["pk-moye-moye", "{star} ke baad {low} ki rating", "moye moye"], ["trade-offer", "{star}", "{low} + extra chai"]],
  "TEAM:capLow": [["pk-munna", "{c}: main captain hoon", "rating dekhi? zaroori hai kya?"], ["uno", "captaincy chhorna", "{c}"]],
  "TEAM:last": [["pk-angry-fan", "{team} crowd ki ranking mein aakhri", "{team} ke fans"], ["pk-jaldi-bol", "{team}, upar kab aaoge?"]],
  "TEAM:first": [["pk-jethalal-peek", "Baqi teams jab {team} ka #1 dekhein:"], ["pk-aunty", "{team} crowd ka #1", "nazar na lage"]],
  "TEAM:soloTeam": [["pk-samajh-nahi", "{team} jab ek doosre ki calls sune:"], ["pk-kholi", "{team} ki team call mein har koi:"]],
  "TEAM:anyLine": [["pk-jaldi-bol", "{team}, jaldi bolo: plan kya hai?"], ["pk-shoaib", "{team} jab {star} ko dekhe", "{team} jab {low} ko dekhe"], ["drake", "{low} ka plan", "{star} ka plan"]],
  "PLAYER:oneTrick": [["pk-kis-line", "{p} ki {worst} dekh ke:"], ["everywhere", "{best}", "{p} ki {best} everywhere"]],
  "PLAYER:bottom3": [["pk-moye-moye", "{p} ki rating", "moye moye"], ["pk-andar-lo", "{p} jab top 10 ki list dekhe:"]],
  "PLAYER:teamWorst": [["pk-jethalal-peek", "{p} jab {team} ki team photo dekhe:"]],
  "PLAYER:first": [["pk-babu-bhaiya", "{p} crowd ka #1", "bohot hua, baba"], ["pk-shoaib", "baqi sab", "{p}"]],
  "PLAYER:solo": [["pk-game-bajana", "{p} apni team se:"]],
  "FIELD:general": [["pk-babu-bhaiya", "crowd ki ratings", "sab ka game bajega, baba"], ["pk-angry-fan", "jab crowd ne tumhe kam rating di", "tum"]],
  "COMPARE:mismatch": [["pk-kholi", "{L} jab {W} ke saath ek match mein:"], ["doge-cheems", "{W}", "aa jao", "{L}", "thora time chahiye"]],
  "COMPARE:close": [["pk-jaldi-bol", "{W} ya {L}? jaldi bol!"], ["pk-shoaib", "{W}", "{L}"]],
  "COMPARE:any": [["pk-babu-bhaiya", "{W} vs {L}", "{W}, baba"], ["pk-samajh-nahi", "{L} jab crowd ka faisla sune:"]],
};
for (const [key, extra] of Object.entries(MORE_MEMES)) {
  const [group, id] = key.split(":");
  const rule = ({ TEAM, PLAYER, FIELD, COMPARE } as Record<string, Rule<never>[]>)[group]?.find((r) => r.id === id);
  if (rule) rule.memes = [...(rule.memes ?? []), ...extra];
}

for (const [key, extra] of Object.entries(MORE)) {
  const [group, id] = key.split(":");
  const list = ({ TEAM, PLAYER, FIELD, COMPARE } as Record<string, Rule<never>[]>)[group];
  const rule = list?.find((r) => r.id === id);
  if (rule) rule.lines = [...(rule.lines ?? []), ...extra];
}

// ================================================================ entry points
const MIN = 0.35;

/** ctx (every team and player) lets the cross-team rules fire: rivals, a star stuck in a bottom team… */
export function teamRoasts(t: JabTeam, spin = 0, lineN = 1, ctx?: { teams: JabTeam[]; players: FieldPlayer[] }, memeN = 1): Roasts {
  const ps = [...t.players].sort((a, b) => b.overall - a.overall);
  if (!ps.length) return { lines: [], memes: [] };
  const star = ps[0], low = ps[ps.length - 1];
  const rest = ps.length > 1 ? avg(ps.slice(1).map((p) => p.overall)) : star.overall;
  const cap = t.captain ? ps.find((p) => p.name === t.captain) : undefined;
  const skills = SKILLS.map((s) => ({ k: s.key, d: t.sk[s.key] - t.fieldSk[s.key] })).sort((a, b) => b.d - a.d);
  const fieldOverall = avg(SKILLS.map((s) => t.fieldSk[s.key]));
  const worstLow = SKILLS.map((s) => s.key).sort((a, b) => low.sk[a] - low.sk[b])[0];
  const placeGap = t.played && t.tablePlace && t.crowdPlace ? t.crowdPlace - t.tablePlace : 0;
  const f: TF = {
    n: ps.length,
    carry: ps.length >= 2 && star.overall - rest >= 1.5 && cap !== star,
    gap: ps.length >= 2 && star.overall - low.overall >= 2.5,
    even: ps.length >= 3 && star.overall - low.overall <= 0.8,
    cap: !!cap, capLow: !!cap && ps.length >= 2 && cap === low && star.overall - cap.overall >= 0.8,
    capStar: !!cap && ps.length >= 2 && cap === star && ps.slice(1).every((p) => cap.overall - p.overall >= 1),
    capMid: !!cap && cap !== star && cap !== low,
    last: !!t.crowdPlace && t.crowdPlace === t.teams && t.teams > 1,
    first: t.crowdPlace === 1,
    middle: !!t.crowdPlace && t.crowdPlace > 1 && t.crowdPlace < t.teams,
    strong: t.overall - fieldOverall >= 0.5, weak: fieldOverall - t.overall >= 0.5, avg: Math.abs(t.overall - fieldOverall) < 0.35,
    soloTeam: t.sk.teamwork - t.fieldSk.teamwork <= -0.7, teamTeam: t.sk.teamwork - t.fieldSk.teamwork >= 0.7,
    bestSk: skills[0].k, worstSk: skills[skills.length - 1].k, skGap: skills[0].d - skills[skills.length - 1].d,
    played: !!t.played, over: placeGap >= 2, under: placeGap <= -2, asExpected: !!t.played && (t.played ?? 0) >= 2 && Math.abs(placeGap) <= 1,
    winless: (t.losses ?? 0) >= 2 && (t.wins ?? 0) === 0, unbeaten: (t.wins ?? 0) >= 3 && (t.losses ?? 0) === 0,
    lowDrag: ps.length >= 2 && t.sk[worstLow] - low.sk[worstLow] >= 1.2,
    allHigh: ps.length >= 3 && low.overall >= 7, allLow: ps.length >= 3 && star.overall < 6,
  };
  const v: V = {
    team: t.name, star: star.name, low: low.name, c: cap?.name ?? "", best: lbl(f.bestSk), worst: lbl(f.worstSk), worstLow: lbl(worstLow),
    place: t.crowdPlace ? ord(t.crowdPlace) : "", teams: String(t.teams), tp: t.tablePlace ? ord(t.tablePlace) : "", rec: `${t.wins ?? 0}–${t.losses ?? 0}`,
  };
  const x = teamExtra(t, ctx);
  return run<TF & ReturnType<typeof teamExtra>["f"]>([...TEAM, ...TEAM2, ...TEAM3], { ...f, ...x.f }, { ...v, ...x.v }, t.name, spin, lineN, memeN);
}

export type FieldPlayer = JabPlayer & { team: string; split?: number | null; crowd?: number | null; byPlayers?: number | null; captain?: boolean; n?: number };

export function playerRoasts(p: FieldPlayer, all: FieldPlayer[], teamPlayers: FieldPlayer[], spin = 0, lineN = 1, teams?: JabTeam[], memeN = 1): Roasts {
  const order = [...all].sort((a, b) => b.overall - a.overall);
  const rank = order.findIndex((x) => x.name === p.name) + 1;
  const sk = SKILLS.map((s) => ({ k: s.key, v: p.sk[s.key] })).sort((a, b) => b.v - a.v);
  const tw = [...all].sort((a, b) => a.sk.teamwork - b.sk.teamwork);
  const mates = [...teamPlayers].sort((a, b) => b.overall - a.overall);
  const fieldAvg = (k: Skill) => avg(all.map((x) => x.sk[k]));
  const f: PF = {
    first: rank === 1, top3: rank > 0 && rank <= 3, bottom3: all.length >= 6 && rank > all.length - 3,
    teamBest: mates.length > 1 && mates[0].name === p.name, teamWorst: mates.length > 1 && mates[mates.length - 1].name === p.name,
    captain: !!p.captain, oneTrick: sk[0].v - sk[3].v >= 2, balanced: sk[0].v - sk[3].v <= 0.6,
    solo: p.sk.teamwork === sk[3].v && sk[0].v - p.sk.teamwork >= 1.2 || (tw.length >= 6 && tw.slice(0, 2).some((x) => x.name === p.name)),
    teamMan: p.sk.teamwork === sk[0].v && p.sk.teamwork - sk[3].v >= 1,
    split: (p.split ?? 0) >= 1.2,
    playersLike: p.byPlayers != null && p.crowd != null && p.byPlayers - p.crowd >= 0.8,
    playersDislike: p.byPlayers != null && p.crowd != null && p.crowd - p.byPlayers >= 0.8,
    high: p.overall >= 8, low: p.overall < 5.5,
    micro: p.sk.micro - fieldAvg("micro") >= 1.5, macro: p.sk.macro - fieldAvg("macro") >= 1.5, strat: p.sk.strategy - fieldAvg("strategy") >= 1.5,
  };
  const v: V = { p: p.name, team: p.team, best: lbl(sk[0].k), worst: lbl(sk[3].k), ov: p.overall.toFixed(1), rank: ord(rank) };
  const x = playerExtra(p, all, teamPlayers, teams);
  return run<PF & ReturnType<typeof playerExtra>["f"]>([...PLAYER, ...PLAYER2, ...PLAYER3], { ...f, ...x.f }, { ...v, ...x.v }, p.name, spin, lineN, memeN);
}

export function fieldRoasts(teams: JabTeam[], all: FieldPlayer[], spin = 0, lineN = 1, memeN = 1): Roasts {
  const ts = teams.filter((t) => t.players.length).sort((a, b) => b.overall - a.overall);
  if (!ts.length || !all.length) return { lines: [], memes: [] };
  const ps = [...all].sort((a, b) => b.overall - a.overall);
  const bestAt = (k: Skill) => [...all].sort((a, b) => b.sk[k] - a.sk[k])[0].name;
  const caps = all.filter((p) => p.captain).sort((a, b) => b.overall - a.overall);
  const solo = [...ts].sort((a, b) => a.sk.teamwork - b.sk.teamwork)[0];
  const gapT = [...ts].map((t) => { const s = [...t.players].sort((a, b) => b.overall - a.overall); return { t, g: s[0].overall - s[s.length - 1].overall }; }).sort((a, b) => b.g - a.g)[0];
  const f: FF = { hasCaps: caps.length >= 2, hasGap: !!gapT && gapT.g >= 2.5, hasSolo: ts.length >= 3 && solo.sk.teamwork < avg(ts.map((t) => t.sk.teamwork)) - 0.4, played: ts.some((t) => t.played) };
  const v: V = {
    topTeam: ts[0].name, lastTeam: ts[ts.length - 1].name, topP: ps[0].name, lowP: ps[ps.length - 1].name,
    bestMicro: bestAt("micro"), bestMacro: bestAt("macro"), bestStrat: bestAt("strategy"), bestTeamwork: bestAt("teamwork"),
    topCap: caps[0]?.name ?? "", lowCap: caps[caps.length - 1]?.name ?? "", soloTeam: solo.name, gapTeam: gapT?.t.name ?? "",
  };
  const x = fieldExtra(teams, all);
  return run<FF & ReturnType<typeof fieldExtra>["f"]>([...FIELD, ...FIELD2, ...FIELD3], { ...f, ...x.f }, { ...v, ...x.v }, "field", spin, lineN, memeN);
}

export type CmpSide = { name: string; overall: number; sk: Record<Skill, number>; team?: string; isTeam?: boolean; players?: FieldPlayer[] };

/** ctx (every rated player) tells who's who: teammates, a captain and his own player, captain vs captain, star vs star… */
export function compareRoasts(a: CmpSide, b: CmpSide, spin = 0, lineN = 1, ctx?: VsCtx, memeN = 1): Roasts {
  const W = a.overall >= b.overall ? a : b, L = W === a ? b : a;
  const wins = SKILLS.filter((s) => W.sk[s.key] > L.sk[s.key] + 0.05).length, losses = SKILLS.filter((s) => L.sk[s.key] > W.sk[s.key] + 0.05).length;
  const big = SKILLS.map((s) => ({ k: s.key, d: W.sk[s.key] - L.sk[s.key] })).sort((x, y) => Math.abs(y.d) - Math.abs(x.d))[0];
  const trailBest = SKILLS.map((s) => ({ k: s.key, d: L.sk[s.key] - W.sk[s.key] })).sort((x, y) => y.d - x.d)[0];
  const best = (x: CmpSide) => lbl(SKILLS.map((s) => s.key).sort((p, q) => x.sk[q] - x.sk[p])[0]);
  const gap = W.overall - L.overall;
  const f: CF = {
    mates: !!a.team && a.team === b.team && !a.isTeam, sweep: wins === 4, close: gap < 0.25, mismatch: gap >= 2.5,
    split: wins === 2 && losses === 2, bigSkill: Math.abs(big.d) >= 2, edge: trailBest.d > 0.05 && gap >= 0.25, teams: !!a.isTeam,
  };
  const v: V = {
    W: W.name, L: L.name, big: lbl(big.k), bigLead: big.d >= 0 ? W.name : L.name, bigTrail: big.d >= 0 ? L.name : W.name,
    trailBest: lbl(trailBest.k), aBest: best(W), bBest: best(L),
  };
  const x = compareExtra(W, L), y = compareCtx(W, L, ctx);
  // in context, the old generic "teammates" rule gives way to the new ones (they know who's the captain)
  return run<CF & ReturnType<typeof compareExtra>["f"] & ReturnType<typeof compareCtx>["f"]>([...COMPARE.filter((r) => !(ctx && r.id === "mates")), ...COMPARE2, ...COMPARE3], { ...f, ...x.f, ...y.f }, { ...v, ...x.v, ...y.v }, [a.name, b.name].sort().join("|"), spin, lineN, memeN);
}

/** How big the bank is (for the record). */
export const BANK_SIZE = ([TEAM, PLAYER, FIELD, COMPARE, TEAM2, PLAYER2, FIELD2, COMPARE2, TEAM3, PLAYER3, FIELD3, COMPARE3] as { lines?: string[]; memes?: string[][] }[][]).flat().reduce(
  (a, r) => ({ lines: a.lines + (r.lines ?? []).filter(isUrdu).length, memes: a.memes + (r.memes?.length ?? 0), pictures: a.pictures + (r.memes ?? []).reduce((n, m) => n + expand(m).length, 0) }),
  { lines: 0, memes: 0, pictures: 0 },
);
void MIN;
