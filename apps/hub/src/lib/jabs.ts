// Crowd scouting's banter: friendly jabs, in English and Roman Urdu, that fire only when the numbers say so
// (a carry, a weak link, a captain at the bottom, a team beating or failing the crowd's expectations in the
// real table, a lopsided comparison…). Some are lines, some are meme cards (Expectation vs reality,
// "Nobody: / X:", POV, Me / Also me). Everything is filled in from the live numbers, so the banter changes
// as ratings come in and as results are played. Which wording shows is picked from the names plus `spin`
// (the page's "Another one" button), so a page reads the same until someone asks for another.
// Friendly ribbing only: nothing about religion, politics, families or real public figures.
// Pure: everything comes in as numbers, nothing is fetched.

import { SKILLS, type Skill } from "./scout";

type Ratings = Record<Skill, number>;
export type JabPlayer = { name: string; overall: number; sk: Ratings };
export type JabTeam = {
  name: string; overall: number; sk: Ratings; players: JabPlayer[]; crowdPlace: number | null; teams: number;
  skillRank: Record<Skill, number>; fieldSk: Ratings; captain?: string | null;
  /** the real group table, once sets are played */
  tablePlace?: number | null; played?: number; wins?: number; losses?: number;
};
/** A line, or a meme card (`meme` names the format; `text` has one line per row; `art` the picture it wants,
 *  components/MemeCard.tsx MEME_ART, with the brand's unit art until that picture exists). */
export type Jab = { text: string; meme?: string; art?: string };

const label = (k: Skill) => SKILLS.find((s) => s.key === k)!.label.toLowerCase();
const hash = (s: string) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? "");
const ord = (n: number) => `${n}${["th", "st", "nd", "rd"][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? "th"}`;

type Cand = { w: number; jab: Jab };
function bag(seed: string, spin: number) {
  const out: Cand[] = [];
  const add = (w: number, key: string, lines: string[], v: Record<string, string>, meme?: string, art?: string) => {
    const s = lines[(hash(seed + key) + spin) % lines.length];
    out.push({ w, jab: { text: fill(s, v), meme, art } });
  };
  // the strongest few, and on a spin also a different mix of rules (not only different words)
  const take = (n: number) => {
    const sorted = out.sort((a, b) => b.w - a.w);
    let chosen: Cand[];
    if (!spin || sorted.length <= n) chosen = sorted.slice(0, n);
    else {
      const top = sorted.slice(0, n + 2);
      const start = spin % top.length;
      chosen = [...top.slice(start), ...top.slice(0, start)].slice(0, n);
    }
    // always one picture meme when one fits: it takes the last place
    const memes = sorted.filter((x) => x.jab.meme);
    if (memes.length && !chosen.some((x) => x.jab.meme)) chosen = [...chosen.slice(0, Math.max(0, n - 1)), memes[spin % memes.length]];
    return chosen.map((x) => x.jab);
  };
  return { add, take };
}

// ---------------------------------------------------------------- one team
export function teamJabs(t: JabTeam, n = 3, spin = 0): Jab[] {
  const { add, take } = bag(t.name, spin);
  const ps = [...t.players].sort((a, b) => b.overall - a.overall);
  if (!ps.length) return [];
  const star = ps[0], low = ps[ps.length - 1];
  const rest = ps.length > 1 ? ps.slice(1).reduce((a, p) => a + p.overall, 0) / (ps.length - 1) : star.overall;
  const v = { team: t.name, star: star.name, low: low.name };
  const cap = t.captain ? ps.find((p) => p.name === t.captain) : undefined;

  // ---- the captain
  if (cap && ps.length >= 2) {
    const others = ps.filter((p) => p !== cap);
    const cv = { ...v, c: cap.name };
    if (cap === low && star.overall - cap.overall >= 0.8) {
      add(10, "capLow", [
        "The captain, {c}, is the crowd's lowest-rated player on {team}. Leading from the back.",
        "{c} wears the armband, but the crowd rates both teammates higher. Awkward team meetings ahead.",
        "{team} is led by its lowest-rated player, says the crowd. {c} has something to prove.",
        "Captain {c}: team ka sab se kam rated banda. Leadership ka naya andaaz.",
        "{c} captain hai, lekin crowd kehta hai team mates behtar hain. Mehfil mein khamoshi.",
        "Captain sahab {c} ko crowd ne team mein sab se neeche rakha hai. Kaptaan ya mehmaan?",
      ], cv);
      add(8, "capLowMeme", [
        "Nobody:\nThe crowd: {c} is the captain AND the lowest rated on {team}",
        "{team} picking a captain:\nThe crowd: you sure about {c}?",
        "Me: the captain must be the best player\n{team}: {c}",
      ], cv, "Meme", "chappal");
    } else if (cap === star && others.every((p) => cap.overall - p.overall >= 1)) {
      add(9, "capCarry", [
        "Captain and carry: {c} does both jobs for {team}.",
        "{c} picks the civs, makes the calls and plays the best. The others just try to keep up.",
        "{c}: captain bhi, carry bhi, aur shayad chai bhi khud banata hai.",
        "{team} mein {c} ka kaam: draft, calls, fights. Baaqi team: moral support.",
      ], cv);
      add(7, "capCarryMeme", [
        "{c} in the draft: captain\n{c} in the game: carry\n{c} after the game: still carrying the team's chai order",
        "POV: you're {c}\nCaptain, best player, and the one who has to explain the loss",
      ], cv, "Meme", "chai");
    }
    if (others.length && cap.sk.teamwork < Math.min(...others.map((p) => p.sk.teamwork)) - 0.5) add(8, "capTeamwork", [
      "The captain has the lowest teamwork on {team}. Bold leadership choice.",
      "{c} leads the team and rates last on teamwork. Do as I say, not as I do.",
      "Captain {c} ki teamwork team mein sab se kam. Baqi sab 'ji captain sahab' karte reh jayein ge.",
    ], cv);
    if (others.length && cap.sk.strategy >= Math.max(...others.map((p) => p.sk.strategy)) + 1) add(5, "capBrain", [
      "{c} is the brains of {team}: the best strategy on the team by a distance.",
      "{team} ka dimaagh: {c}. Baaqi team sirf haath hain.",
    ], cv);
  }

  // ---- carry, gaps, weak links
  if (ps.length >= 2 && star.overall - rest >= 1.5 && star.overall - ps[1].overall >= 1 && cap !== star) {
    add(9, "carry", [
      "{star} is carrying {team} on their back. The other two are along for the ride.",
      "{team} is {star} and two very lucky friends.",
      "Somebody check on {star}: carrying a whole team is heavy work.",
      "{star} poori {team} ko kandhon pe utha ke chal raha hai. Physio ka number save kar lo.",
      "{team} = {star} + do dost jo shaadi pe khana khane aaye hain.",
      "{star} ki carry dekh ke rickshaw wale bhi kehte hain: bhai itna load?",
    ], v);
    add(7, "carryMeme", [
      "{team} in the draft: we're a team\n{team} in the game: {star}, please",
      "Nobody:\n{star}: carrying {team} through the whole event",
      "Expectation: a 3v3\nReality: {star} 1v3 with two spectators",
    ], v, "Meme", "rickshaw");
  }
  if (ps.length >= 2 && star.overall - low.overall >= 3) {
    add(8, "gap", [
      "{low} might want to watch a few of {star}'s replays before the event.",
      "Between {star} and {low} there's a whole league of difference.",
      "{star} plays AoE. {low}, according to the crowd, plays something like it.",
      "{star} aur {low} ek hi team mein? Ek biryani, doosra plain chawal.",
      "{low} ko {star} ki replays homework mein di gayi hain. Ammi ki chappal ready hai.",
      "{star} ka level aur {low} ka level: Lahore aur Lahore ki load shedding.",
    ], v);
    add(6, "gapMeme", [
      "{star}: 2000 Elo plays\n{low}: villagers idle since Dark Age",
      "Me watching {star}: cinema\nMe watching {low}: buffering...",
    ], v, "Meme", "biryani");
  }
  for (const s of SKILLS) {
    const worst = [...t.players].sort((a, b) => a.sk[s.key] - b.sk[s.key])[0];
    if (worst && t.sk[s.key] - worst.sk[s.key] >= 2.5) add(7, "drag" + s.key, [
      "{p}'s {skill} is the team's best-kept secret. Kept very, very well.",
      "When {team} talks {skill}, {p} goes quiet.",
      "{p} and {skill}: it's complicated.",
      "{p} ki {skill} ka haal: light gayi hui hai, generator bhi kharab.",
      "{p} se {skill} ke baare mein poocho to jawab: 'agle saal'.",
      "{skill} ke paper mein {p} ne sirf naam likha aur ghar chala gaya.",
    ], { ...v, p: worst.name, skill: label(s.key) });
  }
  if (ps.length >= 3 && star.overall - low.overall <= 0.8) add(5, "even", [
    "Three peas in a pod: nobody in {team} stands out, for better or worse.",
    "{team} has no star and no weak link. The crowd can't tell them apart.",
    "{team} ke teeno players ek jaise: jaise teen cup chai, ek hi patti se.",
    "{team}: na koi hero, na koi zero. Sab barabar, sab dost.",
  ], v);

  // ---- the crowd's order
  if (t.crowdPlace === t.teams && t.teams > 1) add(8, "last", [
    "The crowd has written {team} off. Perfect setup for an underdog story.",
    "Dead last in the crowd's eyes. {team} has nothing to lose.",
    "Crowd ne {team} ko aakhri rakha hai. Underdog wali film ka pehla scene.",
    "{team}: crowd ki list mein aakhri, lekin dil mein... wahan bhi aakhri.",
  ], v);
  if (t.crowdPlace === 1) add(5, "firstMeme", [
    "Nobody:\nThe whole crowd: {team} will win it",
    "POV: you're {team}\nEveryone's favourite. Kaala teeka laga lo.",
  ], v, "Meme", "nazar");
  if (t.crowdPlace === t.teams && t.teams > 1) add(5, "lastMeme", [
    "Nobody:\nThe crowd: {team}, last",
    "POV: you're {team}\nThe crowd already booked your bus home",
  ], v, "Meme", "loadshedding");
  if (t.crowdPlace === 1) add(7, "first", [
    "The crowd's favourites. No pressure, {team}.",
    "Everyone expects {team} to win. Everyone remembers when favourites lose.",
    "{team} sab ki pasand. Nazar na lage, kaala teeka laga lo.",
    "Crowd ki pehli pasand {team}. Ab haar gaye to rishta aunty bhi nahi poochhe gi.",
  ], v);

  // ---- the real table against the crowd (live, once sets are played)
  if (t.played && t.tablePlace && t.crowdPlace) {
    const gap = t.crowdPlace - t.tablePlace; // > 0: better than the crowd thought
    const tv = { ...v, cp: ord(t.crowdPlace), tp: ord(t.tablePlace), w: String(t.wins ?? 0), l: String(t.losses ?? 0) };
    if (gap >= 2) {
      add(10, "over", [
        "The crowd had {team} {cp}. The table has them {tp}. Somebody owes {team} an apology.",
        "{team}: rated {cp}, sitting {tp}. The crowd's scouting needs scouting.",
        "Crowd ne {team} ko {cp} rakha tha, ab {tp} pe hain. Kaun hai jo kehta tha 'ye kya karein ge'?",
        "{team} ne crowd ki predictions ka load shedding kar diya: {cp} se {tp}.",
      ], tv);
      add(9, "overMeme", [
        "Expectation: {team} {cp}\nReality: {team} {tp}",
        "The crowd before the event: {team}? {cp} at best\n{team} now: {w}–{l}, {tp} in the table",
      ], tv, "Expectation vs reality");
    } else if (gap <= -2) {
      add(10, "under", [
        "The crowd had {team} {cp}. The table says {tp}. Hype is cheap.",
        "{team}: rated {cp}, playing like {tp}. The crowd wants a refund.",
        "Crowd ne {team} ko {cp} pe bithaya tha, team ne khud ko {tp} pe utaar liya. Shabash.",
        "{team} ki performance: shaadi ka khana jaisa, intezaar zyada, mazaa kam.",
      ], tv);
      add(9, "underMeme", [
        "Expectation: {team} {cp}\nReality: {team} {tp}",
        "{team} on paper: {cp}\n{team} on the server: {w}–{l}",
        "POV: you rated {team} {cp} in the scouting form\nand they're {tp}",
      ], tv, "Expectation vs reality");
    } else if (t.played >= 2) add(4, "asExpected", [
      "{team} is exactly where the crowd said: {tp}. Boring, but correct.",
      "Crowd ne {team} ko {cp} kaha, {team} {tp} pe hai. Ammi ki tarah crowd bhi hamesha theek hota hai.",
    ], tv);
    if ((t.losses ?? 0) >= 2 && (t.wins ?? 0) === 0) add(7, "winlessMeme", [
      "Nobody:\n{team}: still waiting for the first win ({w}–{l})",
      "POV: you're {team}'s fans\nChai thandi, jeet abhi tak nahi aayi",
    ], tv, "Meme", "chai");
    if ((t.losses ?? 0) >= 2 && (t.wins ?? 0) === 0) add(8, "winless", [
      "{team}: {l} sets, 0 wins. Chai thandi ho rahi hai.",
      "{team} abhi tak 0–{l}. Pehli jeet ka intezaar, jaise bijli ka intezaar.",
    ], tv);
    if ((t.wins ?? 0) >= 3 && (t.losses ?? 0) === 0) add(8, "unbeaten", [
      "{team}: {w}–0. Nazar utaarni padegi.",
      "{team} unbeaten at {w}–0. Somebody stop them, please.",
    ], tv);
  }

  // ---- styles
  const tw = t.sk.teamwork - t.fieldSk.teamwork;
  if (tw <= -1) add(6, "soloMeme", [
    "Nobody:\n{team}'s comms: three people, three different plans",
    "POV: you're on {team}'s Discord\nEveryone talking, nobody listening",
  ], v, "Meme", "phones");
  if (tw <= -1) add(8, "solo", [
    "Teamwork {tw} below the field: three solo players sharing a lobby.",
    "{team}'s comms, according to the crowd: three people talking at once.",
    "{team} ki teamwork itni kam ke teeno alag alag ranked game khel rahe hain.",
    "{team} ki comms: 'bhai idhar aa' 'kidhar?' 'chhoro'.",
  ], { ...v, tw: Math.abs(tw).toFixed(1) });
  if (t.sk.micro - t.sk.strategy >= 1.2) add(6, "hands", [
    "All hands, no plan: {team} out-clicks people it hasn't out-thought.",
    "{team} wins the fights. Which fights, nobody planned.",
    "{team}: haath tez, dimaagh traffic mein phansa hua.",
  ], v);
  if (t.sk.strategy - t.sk.micro >= 1.2) add(6, "plan", [
    "The plan is perfect. The clicking, less so.",
    "{team} draws great plans and then has to play them.",
    "{team} ka plan PhD level, execution matric fail.",
  ], v);
  if (t.sk.macro - t.sk.micro >= 1.2) add(5, "boom", [
    "{team} booms like a wedding budget and fights like it ran out.",
    "{team} ki economy shaandaar, fights mein 'bhai pehle aap'.",
  ], v);
  const tops = SKILLS.filter((s) => t.skillRank[s.key] === 1);
  if (tops.length >= 3) add(7, "tops", [
    "Top of the field at {n} skills out of 4. Show-offs.",
    "{team} leads the event in {n} of the 4 skills. The others are taking notes.",
    "{n} skills mein number one. {team}, thoda dusron ke liye bhi chhor do.",
  ], { ...v, n: String(tops.length) });
  else if (tops.length === 1) add(4, "top1", [
    "Nobody in the event has better {skill} than {team}, says the crowd.",
    "{skill} mein {team} ka koi muqabla nahi. Baaqi cheezon mein... baad mein baat karte hain.",
  ], { ...v, skill: label(tops[0].key) });
  // ---- always something to say: these fit every team, so no team page is ever empty
  const others = ps.filter((p) => p !== star);
  const fieldOverall = (t.fieldSk.strategy + t.fieldSk.macro + t.fieldSk.micro + t.fieldSk.teamwork) / 4;
  const sorted = SKILLS.map((s) => ({ s, d: t.sk[s.key] - t.fieldSk[s.key] })).sort((a, b) => b.d - a.d);
  const bestSk = sorted[0], worstSk = sorted[sorted.length - 1];
  const fv = { ...v, best: label(bestSk.s.key), worst: label(worstSk.s.key), cp: t.crowdPlace ? ord(t.crowdPlace) : "", n: String(t.teams) };
  if (t.crowdPlace && t.crowdPlace > 1 && t.crowdPlace < t.teams) add(3, "middle", [
    "{team}: crowd ki list mein {cp}. Na teen mein, na terah mein.",
    "{cp} out of {n}. {team} ko na koi darta hai, na koi bhoolta hai. Bas... yaad bhi nahi rakhta.",
    "{team} beech mein phansi hui, jaise rush hour mein Mall Road pe rickshaw.",
    "Crowd ne {team} ko {cp} rakha hai. Matlab: 'achay bachay hain, lekin rishta nahi denge'.",
    "{team} ka scene: na hero, na villain. Film ka woh dost jo interval ke baad gayab ho jata hai.",
  ], fv);
  if (Math.abs(t.overall - fieldOverall) < 0.35) add(3, "average", [
    "{team} bilkul average: daal chawal team. Koi shikayat nahi, koi tareef nahi.",
    "{team} itni average hai ke Excel bhi isko median bol raha hai.",
    "{team}: na garam, na thandi. Microwave mein do minute aur chahiye.",
  ], fv);
  add(2, "bestWorst", [
    "{team} ki {best} theek hai. {worst} ke baare mein... baad mein baat karte hain.",
    "{team}: {best} mein shair, {worst} mein ser. Kabhi kabhi sawa ser bhi nahi.",
    "{worst} {team} ki kamzori hai. Opponents notes le rahe hain, {team} chai le rahi hai.",
    "{team} ki {best} dekh ke lagta hai pro hain. Phir {worst} dekh ke lagta hai cousin ki team hai.",
  ], fv);
  if (cap && cap !== star && cap !== low) add(4, "capMid", [
    "Captain {c} apni hi team mein doosre number pe. Kaptaani ka kaam, carry {star} ka.",
    "{c} captain hai, lekin crowd ka hero {star} hai. Draft {c} karega, credit {star} le jayega.",
    "{team} mein faislay {c} ke, kamaal {star} ka. Classic joint family system.",
  ], { ...fv, c: cap.name });
  if (others.length && star.overall - low.overall >= 1.5 && star.overall - low.overall < 3) add(4, "midGap", [
    "{star} aur {low} mein {g} ka farq. Practice ka time {low} ke calendar mein nahi hai shayad.",
    "{low}, {star} se {g} peeche. Ammi kehti hain: '{star} ko dekho, kitna acha khelta hai'.",
    "{star} ki shaadi pe khana, {low} ki shaadi pe sirf chai. Farq {g} ka.",
  ], { ...fv, g: (star.overall - low.overall).toFixed(1) });
  else if (ps.length >= 2) add(2, "starLow", [
    "{star} {team} ki umeed. {low} {team} ka 'dekhte hain'.",
    "{team} ka top player {star}, aur {low}... {low} bhi hai.",
    "{star} trophy ki baat karta hai, {low} pehle ghar se nikalne ki.",
  ], fv);
  for (const s of SKILLS) {
    const worst = [...t.players].sort((a, b) => a.sk[s.key] - b.sk[s.key])[0];
    const below = t.sk[s.key] - (worst?.sk[s.key] ?? 0);
    if (worst && below >= 1.3 && below < 2.5) add(3, "dragSoft" + s.key, [
      "{p} ki {skill} thori kamzor: team average se {g} neeche. Abhi time hai, beta.",
      "{skill} mein {p} team ka speed breaker: {g} neeche.",
      "{p} se {skill} ki baat karo to network chala jata hai. {g} neeche.",
    ], { ...fv, p: worst.name, skill: label(s.key), g: below.toFixed(1) });
  }
  add(1, "anyMeme", [
    "Nobody:\n{team}: {cp} in the crowd's eyes and pretending not to care",
    "POV: you're {team}\nThe crowd rates you {cp}. Chai pi ke bhool jao.",
    "Me: {team} will surprise everyone\nThe crowd: {cp}, sit down",
  ], { ...fv, cp: fv.cp || "somewhere" }, "Meme", "chai");
  return take(n);
}

// ---------------------------------------------------------------- two, head to head
type Side = { name: string; overall: number; sk: Ratings; team?: string };
export function compareJabs(a: Side, b: Side, n = 2, spin = 0): Jab[] {
  const { add, take } = bag([a.name, b.name].sort().join("|"), spin);
  const diffs = SKILLS.map((s) => ({ s, d: a.sk[s.key] - b.sk[s.key] }));
  const aWins = diffs.filter((x) => x.d > 0.05).length, bWins = diffs.filter((x) => x.d < -0.05).length;
  const lead = a.overall >= b.overall ? a : b, trail = lead === a ? b : a;
  const gap = Math.abs(a.overall - b.overall);
  const v = { a: a.name, b: b.name, lead: lead.name, trail: trail.name, gap: gap.toFixed(1) };
  if (a.team && a.team === b.team) add(9, "mates", [
    "Teammates. Only one of them gets the bragging rights in the team chat.",
    "Same team, very different reviews. Awkward at the next team dinner.",
    "Ek hi team, lekin crowd ne {lead} ko behtar kaha. Group chat mein aaj aag lagi hai.",
    "{trail}, apne hi teammate {lead} se peeche? Ghar ki baat ghar mein rehni chahiye thi.",
  ], v);
  if (aWins === 4 || bWins === 4) {
    const w = aWins === 4 ? a.name : b.name, l = aWins === 4 ? b.name : a.name;
    add(8, "sweep", [
      "{w} wins all four. {l} might want a rematch, off the record.",
      "A clean sweep for {w}. {l} will be checking the scoreboard is right.",
      "Chaaron skills {w} ki. {l}, beta, agle saal try karna.",
      "{w} 4, {l} 0. Is se zyada saaf to sirf shaadi se pehle ghar hota hai.",
    ], { ...v, w, l });
    add(6, "sweepMeme", [
      "{l}: let's compare skills\n{w}: sure\nThe crowd: 4–0",
      "Nobody:\nThe crowd: {w} over {l} in every single skill",
    ], { ...v, w, l }, "Meme", "chappal");
  }
  if (gap < 0.2) add(7, "close", [
    "Too close to call. Settle it in game.",
    "The crowd can't separate them. Somebody book a 1v1.",
    "Barabar ka muqabla. Faisla ab Arabia pe hoga.",
    "Itna close ke toss se faisla karna paray ga. Ya chai ka khel.",
  ], v);
  else if (gap >= 3) add(8, "mismatch", [
    "This isn't a comparison, it's a mismatch.",
    "{trail} is going to need a bigger army.",
    "{lead} vs {trail}: ye muqabla nahi, ye to class chal rahi hai.",
    "{trail} ko {lead} se compare karna aisa hai jaise cycle ko Corolla se.",
  ], v);
  if (aWins === 2 && bWins === 2) add(6, "split", [
    "Two skills each: a proper clash of styles.",
    "Even split. One out-thinks, the other out-plays.",
    "Do do skills dono ki. Biryani ya pulao, faisla aap ka.",
  ], v);
  const big = [...diffs].sort((p, q) => Math.abs(q.d) - Math.abs(p.d))[0];
  if (Math.abs(big.d) >= 2.5) add(6, "skillgap", [
    "On {skill}, {up} is in a different league ({sg} ahead).",
    "{down} should keep the {skill} conversation short: {up} is {sg} ahead.",
    "{skill} mein {up} aur {down} ka farq: {sg}. Itna to petrol ki qeemat bhi nahi barhti.",
  ], { ...v, skill: label(big.s.key), up: big.d > 0 ? a.name : b.name, down: big.d > 0 ? b.name : a.name, sg: Math.abs(big.d).toFixed(1) });
  if (lead.overall >= 9 && gap >= 1) add(5, "elite", [
    "{lead} is rated like a 2000 Elo player. {trail}, respectfully, isn't.",
    "{lead} is the crowd's idea of a pro. {trail} is the crowd's idea of a good friend.",
    "{lead} ko crowd pro samajhta hai. {trail} ko crowd... dost samajhta hai.",
  ], v);
  if (gap >= 1) add(4, "plain", [
    "Me: {trail} is just as good\nThe crowd: {lead} by {gap}",
    "{trail} in the lobby: I got this\nThe crowd: {lead} by {gap}",
  ], v, "Meme", "cycle");
  // ---- always something to say about a head-to-head
  const lw = lead.sk, tl = trail.sk;
  const trailBest = [...SKILLS].sort((p, q) => (tl[q.key] - lw[q.key]) - (tl[p.key] - lw[p.key]))[0];
  add(2, "anyLead", [
    "{lead} aagay, {trail} peeche: {gap} ka farq. {trail}, bhai, Arabia pe dikha dena.",
    "Crowd ka faisla: {lead}. {trail} ka jawab: 'match mein dekhte hain'. Classic.",
    "{trail} ke liye ek hi mashwara: {lead} ki replays aur ek cup doodh patti.",
    "{lead} vs {trail}: crowd ne {lead} ko {gap} se aagay rakha. {trail} ki ammi abhi bhi {trail} ko behtar kehti hain.",
  ], v);
  if (tl[trailBest.key] > lw[trailBest.key]) add(3, "trailEdge", [
    "{trail} peeche zaroor hai, lekin {skill} mein {lead} ko maat deta hai. Umeed abhi zinda hai.",
    "{skill} mein {trail} aagay hai. Baaqi sab mein... chalo, {skill} hi sahi.",
  ], { ...v, skill: label(trailBest.key) });
  add(1, "anyMeme", [
    "Me: {trail} and {lead} are the same level\nThe crowd: {lead} by {gap}",
    "{trail}: I'm better than {lead}\nThe crowd: haan haan, bilkul",
  ], v, "Meme", "cycle");
  return take(n);
}
