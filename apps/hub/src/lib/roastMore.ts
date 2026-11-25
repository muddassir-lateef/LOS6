// The roast bank's second half (lib/roastBank.ts merges it in): rules that look across players and teams at
// once. The brain of a team who isn't its captain, a duo with a passenger, a team that's the field's best at
// one thing and nowhere overall, a player rated above a whole team, twins on different teams, one fan only,
// total domination in a head-to-head (the winner's worst skill beats the loser's best), and so on.
// Same shape as the first half: each rule has a condition on the numbers, lines and picture memes
// ([template id, slot…]); placeholders are filled from the live data.

import type { JabTeam } from "./jabs";
import { SKILLS, type Skill } from "./scout";

type Rule<F> = { id: string; w: number; when: (f: F) => boolean; about?: string[]; lines?: string[]; memes?: [string, ...string[]][] };
export type FP = { name: string; overall: number; sk: Record<Skill, number>; team: string; captain?: boolean; n?: number; split?: number | null };

const lbl = (k: Skill) => SKILLS.find((s) => s.key === k)!.label.toLowerCase();
const ord = (n: number) => `${n}${["th", "st", "nd", "rd"][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? "th"}`;
const KEYS = SKILLS.map((s) => s.key);

// ================================================================ teams
export type TX = {
  capStratLow: boolean; brainMate: boolean; duo: boolean; gang: boolean; handsNoBrain: boolean; brainNoHands: boolean;
  rival: boolean; fieldBest: boolean; fieldWorst: boolean; starWasted: boolean; hiddenTalent: boolean; starSolo: boolean;
  midHero: boolean; allTwRich: boolean;
};

export const TEAM2: Rule<TX>[] = [
  { id: "capStratLow", w: 8, when: (f) => f.capStratLow, about: ["team", "c", "sm"], lines: [
    "Captain {c} ki strategy {team} mein sab se kam, aur {sm} ki sab se zyada. Calls {c} deta hai, dimaag {sm} ka chalta hai.",
    "{team} ka asli captain {sm} hai. {c} ke paas bas armband hai, jaise shaadi mein dulhe ke paas sirf sehra.",
    "Captain {c} plan banata hai, {sm} chupke se usay theek karta hai. Ghar ghar ki kahani.",
    "{c}: 'push karo!' {sm}: 'haan, lekin mera wala plan.'",
    "{team} mein strategy ka department {sm} ke paas hai, captaincy ka department {c} ke paas. Bureaucracy.",
    "{c} captain kyun hai? Shayad {sm} ne kaha 'tum hi bano, main baad mein theek kar dunga'.",
  ], memes: [
    ["batman-slap", "{c}: plan yeh hai ke…", "{sm}: plan main banaunga"],
    ["pk-samajh-nahi", "{sm} jab Captain {c} ki strategy sune:"],
    ["two-buttons", "captain {c} ki call", "{sm} ka plan", "{team}"],
    ["pk-jethalal-thinking", "{c}: captain main hoon", "{sm}: lekin plan mera chalega"],
  ] },
  { id: "brainMate", w: 6, when: (f) => f.brainMate && !f.capStratLow, about: ["team", "sm"], lines: [
    "{team} ka dimaag {sm} hai. Baqi team haath pair hai, aur kabhi kabhi sirf pair.",
    "{sm} ki strategy {team} mein sab se upar. Yeh banda chess bhi chai ke saath khelta hoga.",
    "{team} ke plan ka copyright {sm} ke naam pe hai.",
  ], memes: [
    ["expanding-brain", "{low}: attack", "{star}: boom", "{c}: fast castle", "{sm} ka plan"],
  ] },
  { id: "duo", w: 7, when: (f) => f.duo, about: ["team", "star", "mid", "low"], lines: [
    "{team} = {star} aur {mid} ki jodi, aur {low} jo gaari ki pichli seat pe so raha hai.",
    "{star} aur {mid} game khel rahe hain, {low} unke liye chai bana raha hai.",
    "{team} asal mein 2v3 khelti hai: {star}, {mid}, aur {low} ka moral support.",
    "{star} aur {mid} ek team, {low} ek mehmaan. Mehmaan ki izzat karo, gold mat do.",
    "{team} ki photo mein {star} aur {mid} saath khare hain, {low} photo kheench raha hai.",
    "Duo plus a passenger: {star} and {mid} drive, {low} is in charge of the music.",
  ], memes: [
    ["handshake", "{star}", "{mid}", "{low} ko gold mat do"],
    ["pk-andar-lo", "{low} jab {star} aur {mid} plan bana rahe hon:"],
    ["distracted", "{star} aur {mid} ki jodi", "{team}", "{low}"],
    ["monkey-puppet", "{low} jab {star} aur {mid} 'hum dono' bolein"],
  ] },
  { id: "gang", w: 6, when: (f) => f.gang, about: ["team"], lines: [
    "{team} ke teeno ki {gangSk} zabardast. {gangSk} gang, Lahore chapter.",
    "{team} ko {gangSk} mein harana aise hai jaise Lahori ko biryani pe bahas mein harana.",
    "{team} ki {gangSk} dekh ke doosri teams ne apni {gangSk} ka tuition shuru kar diya.",
    "Teen log, ek hi shauq: {gangSk}. {team} ka WhatsApp group ka naam bhi yehi hoga.",
  ], memes: [
    ["pk-hera-trio", "{team} ke teeno", "{gangSk} mein teeno sher"],
    ["everywhere", "{gangSk}", "{team} mein {gangSk} everywhere"],
  ] },
  { id: "handsNoBrain", w: 6, when: (f) => f.handsNoBrain, about: ["team"], lines: [
    "{team} ke haath tez, dimaag slow. Pehle maarte hain, phir sochte hain kis ko maara.",
    "{team} ki micro Ferrari, strategy rickshaw. Speed bohot, direction zero.",
    "{team} ka plan: click click click… plan? kaun sa plan?",
    "{team} fights first and asks questions never.",
  ], memes: [
    ["drake", "{team}: plan banao", "{team}: bas click karo"],
    ["roll-safe", "strategy ki zaroorat nahi", "agar micro itni tez ho"],
  ] },
  { id: "brainNoHands", w: 6, when: (f) => f.brainNoHands, about: ["team"], lines: [
    "{team} ki strategy PhD, micro KG. Plan perfect, execution 'oops'.",
    "{team} ko pata hai kya karna hai. Bas haath nahi maante.",
    "{team} ka plan white board pe kamaal, game mein 'kya hua tha?'.",
    "Big brain, small hands: {team} plans like Gru and clicks like Gru's minions.",
  ], memes: [
    ["gru", "plan perfect", "timing perfect", "micro ka pata nahi", "micro ka pata nahi"],
    ["pk-jethalal-thinking", "{team} ki strategy: 10/10", "{team} ki micro: dekh lenge"],
  ] },
  { id: "rival", w: 6, when: (f) => f.rival, about: ["team", "rival"], lines: [
    "{team} aur {rival} crowd ki ranking mein itne qareeb ke dono ki chai ek hi kettle se aati hai.",
    "{team} vs {rival}: crowd faisla nahi kar saka. LAN pe faisla hoga, ya cousin ki shaadi ki tarah lambi bahas.",
    "{team} aur {rival} ka farq crowd ki nazar mein itna hai jitna Lahore aur Lahore ke paas Lahore.",
    "Neck and neck: {team} and {rival}. One of them is about to be very annoying on WhatsApp.",
  ], memes: [
    ["same-picture", "{team}", "{rival}"],
    ["pk-shoaib", "{team} jab {rival} ki rating dekhe", "{rival} jab {team} ki rating dekhe"],
    ["handshake", "{team}", "{rival}", "barabar ki rating"],
  ] },
  { id: "fieldBest", w: 7, when: (f) => f.fieldBest, about: ["team"], lines: [
    "{team} poore LAN mein {fbSk} ki number 1 team. Baqi har cheez mein... chalo {fbSk} pe focus karte hain.",
    "{team} ki {fbSk} sab se achi, ranking phir bhi {place}. Yeh hai talent ka ghalat istemaal.",
    "{team}: best {fbSk} at the LAN, and somehow still {place}. Biryani ki boti best, chawal kachay.",
  ], memes: [
    ["pk-babu-bhaiya", "{team} ki {fbSk}", "number 1, baba. Baqi mat poochho"],
    ["drake", "{team} ki ranking", "{team} ki {fbSk}"],
  ] },
  { id: "fieldWorst", w: 7, when: (f) => f.fieldWorst, about: ["team"], lines: [
    "{team} ki {fwSk} poore LAN mein sab se kamzor. Kisi ko to last aana tha, {team} ne qurbani di.",
    "{team} aur {fwSk} ka rishta wohi hai jo bijli aur load shedding ka: kabhi milte nahi.",
    "LAN ki sab se kamzor {fwSk}: {team}. Tuition wale sir ko phone karo.",
    "{team} ki {fwSk} dekh ke opponents ka pehla plan yehi hoga.",
  ], memes: [
    ["pk-kis-line", "{team} ki {fwSk} dekh ke opponents:"],
    ["uno", "{fwSk} theek karna", "{team}"],
    ["pk-angry-fan", "{team} ki {fwSk}", "{team} ke fans"],
  ] },
  { id: "starWasted", w: 8, when: (f) => f.starWasted, about: ["team", "star"], lines: [
    "{star} LAN ke top {starRank} players mein, aur team crowd ki ranking mein {place}. Heera, ghalat dukaan mein.",
    "{star} ka talent {team} mein aise hai jaise Ferrari gali ke andar: chal sakti hai, bhaag nahi sakti.",
    "Kisi ne {star} ko batao ke transfer window LAN se pehle band hoti hai.",
    "{star} is {starRank} in the whole field; {team} is {place}. Somebody call his agent.",
  ], memes: [
    ["pk-kholi", "{star} jab apni team ki ranking dekhe:"],
    ["pk-jethalal-peek", "Baqi teams jab {star} ko {team} mein dekhein:"],
    ["skeleton", "{star} ko achi team ka intezaar", "{star}"],
  ] },
  { id: "hiddenTalent", w: 6, when: (f) => f.hiddenTalent, about: ["team", "low"], lines: [
    "{low} {team} ka sab se kam rated, lekin {htSk} mein team ka sab se acha. Chupa rustam, bohot chupa.",
    "{low} ki {htSk} {star} se bhi achi. Baqi skills pe baat nahi karte.",
    "{low} ka secret weapon: {htSk}. Secret itna ke crowd ko bhi pata nahi chala.",
  ], memes: [
    ["pk-shoaib", "{team} jab {low} ki {htSk} dekhe", "{team} jab {low} ki baqi skills dekhe"],
    ["drake", "{star} ki {htSk}", "{low} ki {htSk}"],
  ] },
  { id: "starSolo", w: 6, when: (f) => f.starSolo, about: ["team", "star"], lines: [
    "{star} {team} ka best player, aur team ka sab se kam teamwork wala bhi. Akela aaya hai, akela jayega.",
    "{star} team ke saath khelta nahi, team {star} ke saath khelti hai.",
    "{star} ki teamwork: 'main jeet raha hoon, tum log dekho'.",
  ], memes: [
    ["distracted", "akela 1v3", "{star}", "{team} ki calls"],
    ["left-exit", "team ke saath push", "akela raid", "{star}"],
  ] },
  { id: "midHero", w: 4, when: (f) => f.midHero, about: ["team", "mid"], lines: [
    "{mid}: {team} ka beech wala bhai. Na {star} jaisi tareef, na {low} jaisi taana.",
    "{mid} {team} ka woh banda hai jo har jeet mein hota hai aur kisi photo mein nahi.",
  ], memes: [
    ["monkey-puppet", "{mid} jab crowd sirf {star} aur {low} ki baat kare"],
  ] },
  { id: "allTwRich", w: 5, when: (f) => f.allTwRich, about: ["team"], lines: [
    "{team} ke teeno ka teamwork 7 se upar. Yeh team nahi, joint family hai: sab saath khate hain.",
    "{team} ki calls itni smooth ke lagta hai pichle janam mein bhi ek hi team mein the.",
  ], memes: [
    ["handshake", "{star}", "{low}", "teamwork"],
  ] },
];

export function teamExtra(t: JabTeam, ctx?: { teams: JabTeam[]; players: FP[] }) {
  const ps = [...t.players].sort((a, b) => b.overall - a.overall);
  const star = ps[0], low = ps[ps.length - 1], mid = ps.length >= 3 ? ps[1] : undefined;
  const cap = t.captain ? ps.find((p) => p.name === t.captain) : undefined;
  const byStrat = [...ps].sort((a, b) => b.sk.strategy - a.sk.strategy);
  const brain = byStrat[0];
  const gangK = KEYS.find((k) => ps.length >= 3 && ps.every((p) => p.sk[k] >= 7.5));
  const ranked = (ctx?.teams ?? []).filter((x) => x.players.length && x.name !== t.name);
  const rival = ranked.find((x) => Math.abs(x.overall - t.overall) <= 0.15);
  const fb = KEYS.find((k) => t.skillRank[k] === 1);
  const fw = KEYS.find((k) => t.teams > 2 && t.skillRank[k] === t.teams);
  const fieldOrder = [...(ctx?.players ?? [])].sort((a, b) => b.overall - a.overall);
  const starRank = fieldOrder.findIndex((p) => p.name === star?.name) + 1;
  const ht = low && ps.length >= 2 ? KEYS.find((k) => ps.every((p) => p === low || low.sk[k] > p.sk[k] + 0.2)) : undefined;
  const f: TX = {
    capStratLow: !!cap && ps.length >= 2 && byStrat[byStrat.length - 1] === cap && brain !== cap && brain.sk.strategy - cap.sk.strategy >= 1,
    brainMate: ps.length >= 2 && brain !== star && brain.sk.strategy - star.sk.strategy >= 0.5,
    duo: !!mid && star.overall - mid.overall <= 0.9 && mid.overall - low.overall >= 1.6,
    gang: !!gangK,
    handsNoBrain: t.sk.micro - t.sk.strategy >= 1.2, brainNoHands: t.sk.strategy - t.sk.micro >= 1.2,
    rival: !!rival,
    fieldBest: !!fb && !!t.crowdPlace && t.crowdPlace > Math.ceil(t.teams / 2),
    fieldWorst: !!fw,
    starWasted: !!star && starRank > 0 && starRank <= 3 && !!t.crowdPlace && t.crowdPlace >= t.teams - 1 && t.teams > 3,
    hiddenTalent: !!ht,
    starSolo: ps.length >= 2 && star.sk.teamwork < Math.min(...ps.slice(1).map((p) => p.sk.teamwork)) - 0.3,
    midHero: !!mid && star.overall - mid.overall >= 0.8 && mid.overall - low.overall >= 0.8,
    allTwRich: ps.length >= 3 && ps.every((p) => p.sk.teamwork >= 7),
  };
  const v: Record<string, string> = {
    sm: brain?.name ?? "", mid: mid?.name ?? "", gangSk: gangK ? lbl(gangK) : "", rival: rival?.name ?? "",
    fbSk: fb ? lbl(fb) : "", fwSk: fw ? lbl(fw) : "", starRank: starRank ? ord(starRank) : "", htSk: ht ? lbl(ht) : "",
  };
  return { f, v };
}

// ================================================================ players
export type PX = {
  aboveCap: boolean; fieldTop: boolean; fieldBottom: boolean; twin: boolean; aboveTeam: boolean;
  oneFan: boolean; famous: boolean; nearTop: boolean; capBelowAll: boolean;
};

export const PLAYER2: Rule<PX>[] = [
  { id: "aboveCap", w: 7, when: (f) => f.aboveCap, about: ["p", "pc"], lines: [
    "{p} apne captain {pc} se zyada rated hai. Team meeting mein {p} chup rehta hai, phir apna kaam karta hai.",
    "{p} ki rating captain {pc} se upar. Armband ka faisla dobara hona chahiye, lekin dosti bhi koi cheez hai.",
    "{pc} calls deta hai, {p} game jeetata hai. Credit kis ko? {pc} ko, obviously.",
    "Crowd ka paighaam {pc} ke liye: captain tum ho, lekin {p} ka bhi khayal rakho.",
  ], memes: [
    ["batman-slap", "{pc}: main captain hoon!", "{p} ki rating dekho"],
    ["pk-kis-line", "{pc} jab {p} ki rating dekhe:"],
  ] },
  { id: "fieldTop", w: 7, when: (f) => f.fieldTop, about: ["p"], lines: [
    "Poore LAN mein sab se achi {topSk}: {p}. Baqi sab ki {topSk} {p} ke saamne ghar ka bana pizza.",
    "{p} ki {topSk} number 1. Baqi skills? Woh baad ki baat hai.",
    "{topSk} ka badshah: {p}. Sar pe taaj, haath mein mouse.",
    "If {topSk} were a degree, {p} would be the professor. And the principal.",
  ], memes: [
    ["absolute-cinema", "{p} ki {topSk}", "absolute cinema"],
    ["pk-shoaib", "baqi sab ki {topSk}", "{p} ki {topSk}"],
    ["change-my-mind", "{p} has the best {topSk} at this LAN"],
  ] },
  { id: "fieldBottom", w: 6, when: (f) => f.fieldBottom, about: ["p"], lines: [
    "Poore LAN ki sab se kamzor {botSk}: {p}. Kisi ko to yeh medal lena tha.",
    "{p} ki {botSk} dekh ke opponents ne plan bana liya: {botSk} pe maaro.",
    "{p} aur {botSk}: jaise ammi aur dair se ghar aana. Kabhi nahi milte.",
  ], memes: [
    ["pk-moye-moye", "{p} ki {botSk}", "moye moye"],
    ["harold", "{p} jab apni {botSk} ki rating dekhe", "sab theek hai"],
  ] },
  { id: "twin", w: 6, when: (f) => f.twin, about: ["p", "twin"], lines: [
    "{p} aur {twin} ki rating bilkul ek jaisi. Mele mein bichre hue bhai lagte hain.",
    "{p} ({team}) aur {twin} ({twinTeam}): rating mein judwa. LAN pe pata chalega asli kaun hai.",
    "{p} and {twin}: same rating, different teams. Bollywood twins, AoE edition.",
  ], memes: [
    ["same-picture", "{p}", "{twin}"],
    ["pk-jethalal-thinking", "{p} ki rating", "{twin} ki rating bhi wohi"],
    ["handshake", "{p}", "{twin}", "ek hi rating"],
  ] },
  { id: "aboveTeam", w: 7, when: (f) => f.aboveTeam, about: ["p", "weakTeam"], lines: [
    "{p} akela {weakTeam} ki poori team ke average se upar. Ek banda, ek team ke barabar.",
    "{weakTeam} ko {p} ke saath trade kar lo, crowd ke hisaab se fair deal hai.",
    "{p} ki rating {weakTeam} ki team rating se zyada. {weakTeam} ka group chat aaj khamosh hai.",
  ], memes: [
    ["trade-offer", "{p} akela", "{weakTeam} ki poori team"],
    ["doge-cheems", "{p}", "akela kaafi hoon", "{weakTeam}", "hum teen hain"],
  ] },
  { id: "oneFan", w: 6, when: (f) => f.oneFan, about: ["p"], lines: [
    "{p} ko sirf ek bande ne rate kiya hai. Shayad bhai ne, shayad padosi ne. Fan club: 1 member.",
    "{p} ki rating ek hi vote se bani hai. Woh ek banda bohot important hai, usay chai pilao.",
    "{p} has exactly one rating. Somebody knows him, and that somebody has opinions.",
  ], memes: [
    ["pk-jethalal-peek", "{p} ka akela fan, LAN pe:"],
    ["skeleton", "{p} ko doosri rating ka intezaar", "{p}"],
  ] },
  { id: "famous", w: 5, when: (f) => f.famous, about: ["p"], lines: [
    "{p} ko sab se zyada logon ne rate kiya. Mashhoor banda, ya sab ka kuch udhaar hai.",
    "Sab {p} ko jaante hain. Mohalle ka woh larka jis ka naam har ghar mein liya jata hai.",
  ], memes: [
    ["everywhere", "{p}", "{p} ki ratings everywhere"],
  ] },
  { id: "nearTop", w: 5, when: (f) => f.nearTop, about: ["p", "topP"], lines: [
    "{p} number 1 se bas thora sa peeche. {topP}, peeche dekh ke chalna.",
    "{p} aur {topP} ka farq itna kam hai ke ek acha game sab badal de.",
  ], memes: [
    ["pk-jethalal-peek", "{p} jab {topP} ki rating dekhe:"],
  ] },
  { id: "capBelowAll", w: 6, when: (f) => f.capBelowAll, about: ["p"], lines: [
    "Captain {p} apni team mein sab se neeche. Captain ki kursi, last bench ki rating.",
    "{p} ne captain ki responsibility li, rating ne responsibility nahi li.",
  ], memes: [
    ["pk-aunty", "Captain {p} ki rating", "pehle khud to theek khelo"],
  ] },
];

export function playerExtra(p: FP, all: FP[], teamPlayers: FP[], teams?: JabTeam[]) {
  const cap = teamPlayers.find((x) => x.captain && x.name !== p.name);
  const best = (k: Skill) => [...all].sort((a, b) => b.sk[k] - a.sk[k]);
  const topK = all.length >= 6 ? KEYS.find((k) => best(k)[0].name === p.name && best(k)[0].sk[k] - best(k)[1].sk[k] >= 0.2) : undefined;
  const botK = all.length >= 6 ? KEYS.find((k) => { const s = best(k); return s[s.length - 1].name === p.name; }) : undefined;
  const twin = all.find((x) => x.team !== p.team && x.name !== p.name && Math.abs(x.overall - p.overall) <= 0.05);
  const weakTeam = (teams ?? []).filter((t) => t.players.length >= 2 && t.name !== p.team && p.overall - t.overall >= 1.5).sort((a, b) => a.overall - b.overall)[0];
  const maxN = Math.max(0, ...all.map((x) => x.n ?? 0));
  const order = [...all].sort((a, b) => b.overall - a.overall);
  const top = order[0];
  const f: PX = {
    aboveCap: !!cap && p.overall - cap.overall >= 0.3,
    fieldTop: !!topK, fieldBottom: !!botK, twin: !!twin, aboveTeam: !!weakTeam,
    oneFan: p.n === 1, famous: !!p.n && p.n === maxN && maxN >= 4 && all.filter((x) => x.n === maxN).length <= 3,
    nearTop: !!top && top.name !== p.name && top.overall - p.overall <= 0.3,
    capBelowAll: !!p.captain && teamPlayers.length >= 2 && teamPlayers.every((x) => x === p || x.overall > p.overall),
  };
  const v: Record<string, string> = {
    pc: cap?.name ?? "", topSk: topK ? lbl(topK) : "", botSk: botK ? lbl(botK) : "", twin: twin?.name ?? "", twinTeam: twin?.team ?? "",
    weakTeam: weakTeam?.name ?? "", topP: top?.name ?? "",
  };
  return { f, v };
}

// ================================================================ the field
export type FX = { capsWorse: boolean; capsBetter: boolean; twinTeams: boolean; richPoor: boolean; skillMood: boolean; manyTeams: boolean };

export const FIELD2: Rule<FX>[] = [
  { id: "capsWorse", w: 7, when: (f) => f.capsWorse, about: [], lines: [
    "Captains ka average unke players se kam hai. Is LAN pe captain banne ki pehli shart: thora kam khelo.",
    "Crowd ke hisaab se captains apni teams se kamzor hain. Leadership ka matlab shayad 'pehle tum'.",
    "Captains on average rated below their own players. The armband is heavy, apparently.",
    "Is LAN ke captains: calls zyada, rating kam. Sarkari daftar ke manager jaise.",
  ], memes: [
    ["drake", "best player captain bane", "jis ke paas WhatsApp group ka admin ho"],
    ["pk-samajh-nahi", "Captains jab apni rating dekhein:"],
  ] },
  { id: "capsBetter", w: 5, when: (f) => f.capsBetter, about: [], lines: [
    "Is LAN ke captains apni teams se zyada rated. Armband deserve kiya hai, sab ne nahi, lekin zyada ne.",
    "Captains ki rating teams se upar: matlab captain chunne wale ne aankhein khol ke chuna.",
  ], memes: [
    ["pk-babu-bhaiya", "LAN ke captains", "sahi chune, baba"],
  ] },
  { id: "twinTeams", w: 6, when: (f) => f.twinTeams, about: ["tA", "tB"], lines: [
    "{tA} aur {tB} crowd ki nazar mein bilkul barabar. Toss se faisla karo ya LAN pe.",
    "{tA} vs {tB}: rating mein judwa. Group chat mein dono kehte honge 'hum behtar hain'.",
  ], memes: [
    ["same-picture", "{tA}", "{tB}"],
    ["handshake", "{tA}", "{tB}", "barabar"],
  ] },
  { id: "richPoor", w: 6, when: (f) => f.richPoor, about: ["topTeam", "lastTeam"], lines: [
    "{topTeam} aur {lastTeam} ka farq: ek ke paas generator, doosre ke paas sirf UPS ki beep.",
    "{topTeam} Gulberg mein rehti hai, {lastTeam} abhi rent pe hai.",
    "{lastTeam} ke liye {topTeam} ke against plan: practice, practice, aur thori si aur practice.",
  ], memes: [
    ["pk-shoaib", "{lastTeam} jab {topTeam} ka lineup dekhe", "{topTeam} jab {lastTeam} ka lineup dekhe"],
    ["doge-cheems", "{topTeam}", "aa jao", "{lastTeam}", "thora time do"],
  ] },
  { id: "skillMood", w: 4, when: (f) => f.skillMood, about: [], lines: [
    "Is LAN ki sab se strong skill {fsBest}, sab se kamzor {fsWorst}. Pakistani AoE scene in one line.",
    "Crowd ke hisaab se sab ki {fsBest} achi aur {fsWorst} kamzor. Matlab sab ek jaise hain, bas naam alag.",
    "The whole field: great at {fsBest}, allergic to {fsWorst}.",
  ], memes: [
    ["drake", "LAN ki {fsWorst}", "LAN ki {fsBest}"],
    ["everywhere", "{fsBest}", "{fsBest} everywhere, {fsWorst} nowhere"],
  ] },
];

export function fieldExtra(teams: JabTeam[], all: FP[]) {
  const ts = teams.filter((t) => t.players.length).sort((a, b) => b.overall - a.overall);
  const caps = all.filter((p) => p.captain), rest = all.filter((p) => !p.captain);
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const capD = avg(caps.map((p) => p.overall)) - avg(rest.map((p) => p.overall));
  let pair: [JabTeam, JabTeam] | null = null;
  for (let i = 0; i + 1 < ts.length; i++) if (ts[i].overall - ts[i + 1].overall <= 0.1) { pair = [ts[i], ts[i + 1]]; break; }
  const skAvg = KEYS.map((k) => ({ k, v: avg(all.map((p) => p.sk[k])) })).sort((a, b) => b.v - a.v);
  const f: FX = {
    capsWorse: caps.length >= 3 && capD <= -0.3, capsBetter: caps.length >= 3 && capD >= 0.5,
    twinTeams: !!pair, richPoor: ts.length >= 3 && ts[0].overall - ts[ts.length - 1].overall >= 1.2,
    skillMood: skAvg.length === 4 && skAvg[0].v - skAvg[3].v >= 0.6,
    manyTeams: ts.length >= 4,
  };
  const v: Record<string, string> = {
    tA: pair?.[0].name ?? "", tB: pair?.[1].name ?? "", fsBest: lbl(skAvg[0].k), fsWorst: lbl(skAvg[3].k),
    // the three lowest teams (lo1 the lowest), for memes that need different names
    lo1: ts[ts.length - 1]?.name ?? "", lo2: ts[ts.length - 2]?.name ?? "", lo3: ts[ts.length - 3]?.name ?? "",
  };
  return { f, v };
}

// ================================================================ head to head
export type CX = { dominate: boolean; onlyTw: boolean; sameWeak: boolean; paradox: boolean; lowBeatsBest: boolean; starTwist: boolean; capBattle: boolean; starWar: boolean };

export const COMPARE2: Rule<CX>[] = [
  { id: "dominate", w: 10, when: (f) => f.dominate, about: ["W", "L"], lines: [
    "{W} ki sab se kamzor skill bhi {L} ki sab se achi skill se behtar. Yeh comparison nahi, insult hai.",
    "{L} ki best skill {W} ki worst skill se bhi neeche. Ammi isay 'koi muqabla hi nahi' kehti hain.",
    "{W}'s worst skill beats {L}'s best. That's not a matchup, that's a tutorial.",
    "{L} ko {W} se compare karna aise hai jaise doodh patti ko kehwa se: dono chai, lekin baat alag.",
  ], memes: [
    ["pk-game-bajana", "{W} ki sab se kamzor skill, {L} ko:"],
    ["doge-cheems", "{W} ki worst skill", "phir bhi aage", "{L} ki best skill", "phir bhi peeche"],
    ["pk-kis-line", "{L} ko {W} ke saamne dekh ke:"],
  ] },
  { id: "onlyTw", w: 7, when: (f) => f.onlyTw, about: ["W", "L"], lines: [
    "{L} sirf teamwork mein {W} se aage. Matlab dosti mein jeet gaya, game mein haar gaya.",
    "{L} ka {W} ke against sab se bara hathiyar: acha insaan hona.",
    "{L} beats {W} at exactly one thing: being a nice teammate. Cute.",
  ], memes: [
    ["drake", "{L} ki strategy, macro, micro", "{L} ki teamwork"],
    ["pk-babu-bhaiya", "{L} vs {W}", "teamwork mein to aage hai, baba"],
  ] },
  { id: "sameWeak", w: 5, when: (f) => f.sameWeak, about: ["W", "L"], lines: [
    "{W} aur {L} dono ki sab se kamzor skill {wk}. Ek doosre ko {wk} ka tuition de sakte hain, free mein.",
    "{W} aur {L}: alag alag log, ek hi kamzori: {wk}.",
    "Both {W} and {L} are weakest at {wk}. Something to bond over at the LAN.",
  ], memes: [
    ["handshake", "{W}", "{L}", "kamzor {wk}"],
  ] },
  { id: "paradox", w: 7, when: (f) => f.paradox, about: ["W", "L"], lines: [
    "{L} zyada skills mein aage, phir bhi {W} overall upar. Ganit ka jadoo, ya {W} ki ek skill ka kamaal.",
    "{L} ne {more} skills jeeti, {W} ne match. Crowd ka math bhi rishta aunty jaisa hai.",
  ], memes: [
    ["pk-samajh-nahi", "{L} jab dekhe zyada skills jeet ke bhi peeche hai:"],
  ] },
  { id: "lowBeatsBest", w: 9, when: (f) => f.lowBeatsBest, about: ["W", "L"], lines: [
    "{W} ka sab se kam rated player ({wLow}) bhi {L} ke sab se ache ({lStar}) se upar. Yeh match nahi, tuition class hai.",
    "{wLow}, jo {W} mein aakhri hai, {L} mein captain ban sakta hai.",
    "{W}'s weakest ({wLow}) outrates {L}'s best ({lStar}). The bench is better than the starting XI.",
  ], memes: [
    ["trade-offer", "{lStar}", "{wLow}"],
    ["pk-kholi", "{lStar} jab dekhe {wLow} bhi us se upar hai:"],
  ] },
  { id: "starTwist", w: 7, when: (f) => f.starTwist, about: ["W", "L", "lStar"], lines: [
    "Twist: {L} ka star {lStar} {W} ke star {wStar} se behtar. Team haarti hai, star nahi.",
    "{lStar} {L} mein aise hai jaise purani gaari mein naya engine. {W} ke paas poori gaari hai.",
    "{L} has the better star ({lStar} over {wStar}); {W} has the better team. Classic.",
  ], memes: [
    ["pk-shoaib", "{wStar} jab {lStar} ki rating dekhe", "{W} jab apni team dekhe"],
    ["distracted", "{lStar}", "{W}", "{wStar}"],
  ] },
  { id: "capBattle", w: 6, when: (f) => f.capBattle, about: ["W", "L", "wCap", "lCap"], lines: [
    "Captains ki jang: {wCap} vs {lCap}. Crowd {capWin} ke saath hai.",
    "{wCap} aur {lCap} toss ke liye milenge. Crowd ke hisaab se toss ke baad bhi {capWin} hi jeetega.",
    "Captain vs captain: {capWin} by the crowd's numbers. The other one gets to pick the civ first, as consolation.",
  ], memes: [
    ["pk-jaldi-bol", "{wCap} ya {lCap}: behtar captain kaun?"],
    ["drake", "Captain {capLose}", "Captain {capWin}"],
  ] },
  { id: "starWar", w: 6, when: (f) => f.starWar, about: ["wStar", "lStar"], lines: [
    "Asli muqabla: {wStar} vs {lStar}. Baqi chaar log sirf audience.",
    "{wStar} vs {lStar}: yeh 1v1 dekhne ke liye log ticket khareedenge.",
    "Star vs star: {wStar} and {lStar}. The other four are extras with good seats.",
  ], memes: [
    ["pk-shoaib", "{wStar}", "{lStar}"],
    ["handshake", "{wStar}", "{lStar}", "baqi sab extras"],
  ] },
];

export type CSide = { name: string; overall: number; sk: Record<Skill, number>; isTeam?: boolean; players?: FP[] };

export function compareExtra(W: CSide, L: CSide) {
  const wMin = Math.min(...KEYS.map((k) => W.sk[k])), lMax = Math.max(...KEYS.map((k) => L.sk[k]));
  const lLeads = KEYS.filter((k) => L.sk[k] > W.sk[k] + 0.05);
  const wWeak = KEYS.slice().sort((a, b) => W.sk[a] - W.sk[b])[0], lWeak = KEYS.slice().sort((a, b) => L.sk[a] - L.sk[b])[0];
  const wps = [...(W.players ?? [])].sort((a, b) => b.overall - a.overall), lps = [...(L.players ?? [])].sort((a, b) => b.overall - a.overall);
  const wCap = wps.find((p) => p.captain), lCap = lps.find((p) => p.captain);
  const f: CX = {
    dominate: wMin > lMax + 0.05,
    onlyTw: lLeads.length === 1 && lLeads[0] === "teamwork",
    sameWeak: wWeak === lWeak,
    paradox: lLeads.length >= 3,
    lowBeatsBest: !!W.isTeam && wps.length >= 2 && lps.length >= 1 && wps[wps.length - 1].overall > lps[0].overall,
    starTwist: !!W.isTeam && !!wps[0] && !!lps[0] && lps[0].overall > wps[0].overall + 0.1,
    capBattle: !!W.isTeam && !!wCap && !!lCap,
    starWar: !!W.isTeam && !!wps[0] && !!lps[0] && wps[0].overall >= 8 && lps[0].overall >= 8,
  };
  const capWin = wCap && lCap ? (wCap.overall >= lCap.overall ? wCap : lCap) : undefined;
  const v: Record<string, string> = {
    wk: lbl(wWeak), more: String(lLeads.length),
    wLow: wps[wps.length - 1]?.name ?? "", lStar: lps[0]?.name ?? "", wStar: wps[0]?.name ?? "",
    wCap: wCap?.name ?? "", lCap: lCap?.name ?? "", capWin: capWin?.name ?? "", capLose: capWin ? (capWin === wCap ? lCap!.name : wCap!.name) : "",
  };
  return { f, v };
}
