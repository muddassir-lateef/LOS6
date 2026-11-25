// The roast bank's third part: Roman Urdu and Punjabi, harder, with context. lib/roastBank.ts merges it in.
//   COMPARE3   head-to-heads that know who's who: teammates, a captain against his own player, captain vs
//              captain, star vs star, the field's top against its bottom, two teams' players across a rivalry
//   TEAM3 / PLAYER3 / FIELD3   Punjabi jugtaan and desi roasts on the same numbers as the first two parts
// Memes here are mostly joke shapes (lib/roastShapes.ts): one joke, many templates, picked at random.
// Rules read the merged flags of every part (any), so they can combine conditions.

import type { Skill } from "./scout";
import { SKILLS } from "./scout";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Rule = { id: string; w: number; when: (f: any) => boolean; about?: string[]; lines?: string[]; memes?: [string, ...string[]][] };

// ================================================================ head to head, with context
export const COMPARE3: Rule[] = [
  { id: "matesFar", w: 11, when: (f) => f.mates && f.gapBig, about: ["W", "L"], lines: [
    "{W} aur {L} ek hi team mein, lekin level mein zameen aasmaan ka farq. Ek tent mein do alag mausam.",
    "{L} ko {W} ke saath team mein dekh ke lagta hai baraat mein dulhe ke saath uska chhota bhai bhi ghoray pe baith gaya.",
    "Oye {L}, {W} tera teammate hai, tera tuition teacher nahi. Kuch khud bhi seekh le.",
    "{W} khed raha hai, {L} sirf naal naal tur raha hai. Paa ji, eh team ae ya sair?",
    "{team} ke andar ki kahani: {W} kamata hai, {L} kharch karta hai.",
    "{L} ki rating dekh ke {W} ne team chat mein sirf ek emoji bheja: chup wala.",
  ], memes: [
    ["@vs", "{W}", "main sab sambhal lunga", "{L}", "main chai laata hoon"],
    ["@leftOut", "{L} jab {W} ke saath team photo mein khara ho:"],
    ["@ignore", "{team}", "{W}", "{L}", "{L} ki rating"],
    ["@watch", "{L} jab {W} akela fight jeet ke aaye"],
  ] },
  { id: "matesClose", w: 11, when: (f) => f.mates && f.close, about: ["W", "L"], lines: [
    "{W} aur {L}: ek team, ek rating, aur ek hi sawaal: carry kaun karega? Dono kehte hain 'tu kar'.",
    "{team} ke do judwa: {W} aur {L}. Ghar mein bhi ek doosre ke kapre pehen lete honge.",
    "{W} te {L} vich farq labhna aisa hai jaise do lassi de glass vich farq labhna. Dono barabar, dono thandi.",
    "Ek hi team, ek hi level: {W} aur {L} ke beech jhagra sirf is baat pe hoga ke pehle chai kaun peeyega.",
  ], memes: [
    ["@same", "{W}", "{L}", "same team, same rating"],
    ["spider-point", "{W}: tu carry kar", "{L}: nahi, tu kar"],
    ["@pawri", "team", "{W} aur {L}"],
  ] },
  { id: "mates", w: 9, when: (f) => f.mates && !f.gapBig && !f.close, about: ["W", "L"], lines: [
    "{W} aur {L} ek hi team mein, lekin crowd ne {W} ko aage rakha. Ghar ki baat ab WhatsApp group tak pohanch gayi.",
    "{L}, apne hi teammate {W} se peeche. Ghar ka bhedi, crowd ka faisla.",
    "{team} ki team meeting mein {L} ki awaaz thori dheemi hogi aaj kal.",
    "Same team, same tent, lekin {W} ki chai mein cheeni zyada. Crowd ka pyaar.",
  ], memes: [
    ["@vs", "{W}", "main team ka #1", "{L}", "main team ka #2, abhi ke liye"],
    ["@confused", "{L} jab crowd ki rating mein {W} ko upar dekhe:"],
  ] },
  { id: "capBeatsMate", w: 12, when: (f) => f.capOwn && f.capWins, about: ["cap", "mate"], lines: [
    "Captain {cap} apne hi player {mate} se aage. Armband bhi, rating bhi. {mate}, chup kar ke civ pick kar.",
    "{cap} captain bhi hai aur {mate} se behtar bhi. Is team mein democracy nahi, {cap}-cracy hai.",
    "{mate} ne socha tha captain se behtar hoga. Crowd ne kaha: 'beta, abhi nahi'.",
    "Captain {cap} vs apna hi banda {mate}: captain jeeta. Ghar ka mamla, ghar mein hi suljha.",
  ], memes: [
    ["@takeover", "{cap}"],
    ["@vs", "Captain {cap}", "calls bhi meri, rating bhi", "{mate}", "ji captain sahab"],
    ["@threat", "Captain {cap}, {mate} se:"],
  ] },
  { id: "mateBeatsCap", w: 12, when: (f) => f.capOwn && !f.capWins, about: ["cap", "mate"], lines: [
    "{mate} apne captain {cap} se zyada rated. Captain ki kursi hil rahi hai, armband dheela ho raha hai.",
    "Oye {cap}, tera player {mate} tere ton agge nikal gaya. Captaincy di izzat rakh le, practice kar le.",
    "{cap} calls deta hai, {mate} game jeetata hai. Credit? {cap} ko, obviously.",
    "Captain {cap} ke liye mashwara: {mate} ko captain bana do, khud vice-captain ban jao. Izzat bach jayegi.",
    "{team} ka asli boss {mate} hai. {cap} sirf toss ke liye jata hai.",
  ], memes: [
    ["captain-now", "{mate}: {cap}, idhar dekho", "captain ab main hoon"],
    ["@vs", "{mate}", "rating meri zyada", "Captain {cap}", "lekin captain main hoon"],
    ["@confused", "Captain {cap} jab {mate} ki rating dekhe:"],
    ["batman-slap", "{cap}: main captain hoon!", "{mate}: rating dekh pehle"],
  ] },
  { id: "capVsCap", w: 10, when: (f) => f.capVsCap, about: ["W", "L"], lines: [
    "Captain vs captain: {W} ({wTeam}) vs {L} ({lTeam}). Crowd ka faisla {W} ke haq mein, {L} ki team ka WhatsApp group khamosh.",
    "Do captain, do armband, ek hi winner: crowd ke hisaab se {W}. {L}, toss jeet lena, wohi bacha hai.",
    "{W} aur {L} toss ke liye milenge. {W} haath milayega, {L} sirf umeed karega.",
    "Captain {W} ki calls vs captain {L} ki calls: ek PTV ka khabarnama, doosra cartoon network.",
  ], memes: [
    ["@vs", "Captain {W}", "{wTeam} meri", "Captain {L}", "{lTeam} meri… bas"],
    ["@threat", "Captain {W}, captain {L} se:"],
    ["@choice", "{W} ko captain manna", "{L} ko captain manna", "crowd"],
  ] },
  { id: "starVsStar", w: 10, when: (f) => f.starVsStar, about: ["W", "L"], lines: [
    "Dono apni apni team ke star: {W} ({wTeam}) vs {L} ({lTeam}). Crowd ne thora sa {W} ko pasand kiya. Thora sa.",
    "{W} vs {L}: yeh match dekhne ke liye log apni shaadi bhi chhor dein.",
    "{wTeam} ka hero vs {lTeam} ka hero. Baqi chaar log sirf extras hain, achi seats ke saath.",
    "Star da muqabla star naal: {W} vs {L}. Lahore di sardi vich vi garmi ho jayegi.",
  ], memes: [
    ["@same", "{W}", "{L}", "dono star"],
    ["pk-shoaib", "{wTeam} jab {L} ko dekhe", "{lTeam} jab {W} ko dekhe"],
    ["@celebrate", "{W} vs {L}", "yeh match dekhna banta hai"],
  ] },
  { id: "topVsBottom", w: 11, when: (f) => f.topVsBottom, about: ["W", "L"], lines: [
    "{W} crowd ke top mein, {L} crowd ke bottom mein. Yeh comparison nahi, ek documentary hai.",
    "{L} ko {W} se compare karna aise hai jaise gali ke Wasim Akram ko asli Wasim Akram se.",
    "Oye {L}, {W} naal muqabla? Pehle {W} di chappal chak ke dikha.",
    "{W} ke autograph ki line mein {L} bhi khara hai. Sab se aage.",
    "{L} ke liye achi khabar: crowd ne usay bhi rate kiya. Buri khabar: {W} ko bhi.",
  ], memes: [
    ["@easy", "{L}"],
    ["@vs", "{W}", "crowd ka hero", "{L}", "crowd ka 'kaun?'"],
    ["@chase", "{L}", "{W} jaisi rating", "{L} ki {lWorst}"],
    ["@kill", "baqi sab", "{L} ki team", "{L}", "{W}"],
  ] },
  { id: "crossTeam", w: 6, when: (f) => f.crossTeam && !f.capVsCap && !f.starVsStar && !f.topVsBottom, about: ["W", "L"], lines: [
    "{W} ({wTeam}) vs {L} ({lTeam}): crowd {W} ke saath. {lTeam} wale ab {W} ka naam sun ke chai thandi kar dete hain.",
    "{wTeam} ka {W} aur {lTeam} ka {L}: ek ne crowd ka dil jeeta, doosre ne sirf crowd ka 'acha'.",
    "{L} ko {W} se bachane ke liye {lTeam} ko poori team bhejni paregi.",
    "{W} te {L}: ek di team, doosre di sirf hasrat.",
  ], memes: [
    ["@vs", "{W}", "{wTeam} ka sher", "{L}", "{lTeam} ka mehmaan"],
    ["@threat", "{W}, {L} se:"],
  ] },
  { id: "lowBest", w: 7, when: (f) => f.lLeadsBest, about: ["W", "L"], lines: [
    "{L} sirf {trailBest} mein {W} se aage. Ek hi hathiyar, aur woh bhi chhota.",
    "{L} ka {trailBest} {W} se behtar. Baqi sab mein {L} ke liye sirf achi umeed.",
  ], memes: [
    ["@boast", "{L}", "{trailBest}"],
  ] },
];

/** Who's who in a head-to-head of two players, from the whole field. */
export type VsCtx = { players: { name: string; team: string; captain?: boolean; overall: number; sk: Record<Skill, number> }[] };
export function compareCtx(W: { name: string; overall: number; sk: Record<Skill, number>; isTeam?: boolean }, L: { name: string; overall: number; sk: Record<Skill, number>; isTeam?: boolean }, ctx?: VsCtx) {
  const find = (n: string) => ctx?.players.find((p) => p.name === n);
  const w = W.isTeam ? undefined : find(W.name), l = L.isTeam ? undefined : find(L.name);
  const order = [...(ctx?.players ?? [])].sort((a, b) => b.overall - a.overall);
  const rank = (n?: string) => (n ? order.findIndex((p) => p.name === n) + 1 : 0);
  const teamBest = (p?: { name: string; team: string }) => !!p && [...(ctx?.players ?? [])].filter((x) => x.team === p.team).sort((a, b) => b.overall - a.overall)[0]?.name === p.name;
  const mates = !!w && !!l && w.team === l.team;
  const capOwn = mates && (!!w?.captain || !!l?.captain);
  const gap = W.overall - L.overall;
  const lWorst = SKILLS.map((s) => s.key).sort((a, b) => L.sk[a] - L.sk[b])[0];
  const lead = SKILLS.map((s) => s.key).filter((k) => L.sk[k] > W.sk[k] + 0.05);
  const f = {
    mates, gapBig: gap >= 2, close: gap < 0.3, capOwn, capWins: !!w?.captain,
    capVsCap: !mates && !!w?.captain && !!l?.captain,
    starVsStar: !mates && teamBest(w) && teamBest(l) && !!w && !!l,
    topVsBottom: !!w && !!l && order.length >= 9 && rank(w.name) <= 3 && rank(l.name) > order.length - 3,
    crossTeam: !!w && !!l && !mates,
    lLeadsBest: lead.length === 1 && gap >= 0.5,
  };
  const v: Record<string, string> = {
    wTeam: w?.team ?? "", lTeam: l?.team ?? "", team: mates ? w!.team : "",
    cap: capOwn ? (w?.captain ? W.name : L.name) : "", mate: capOwn ? (w?.captain ? L.name : W.name) : "",
    lWorst: SKILLS.find((s) => s.key === lWorst)!.label.toLowerCase(),
  };
  return { f, v };
}

// ================================================================ teams: Punjabi jugtaan and desi roasts
export const TEAM3: Rule[] = [
  { id: "pCarry", w: 7, when: (f) => f.carry, about: ["team", "star"], lines: [
    "{star} ne {team} nu modhe te chukeya hoya ae. Baqi do sirf bhaar ne, oh vi halka nahi.",
    "{team} di gaddi {star} chala reha, baqi do pichli seat te so rahe ne, te AC vi onha ne hi lagwaya.",
    "Oye {low}, {star} tere layi aina kuch kar reha, kadi ek chai hi pila de.",
    "{star} akela hai, team saath hai, lekin sirf naam ke liye. Jaise shaadi mein dulhe ka door ka cousin.",
    "{team} ka game plan: {star} ko gold do, {low} ko wifi password.",
    "{star} ke saath {team} aise hai jaise ek ghora aur do tange ke pahiye.",
  ], memes: [
    ["@ignore", "{team}", "{star}", "{low}", "team ki strategy"],
    ["@chase", "{team}", "trophy", "{low}"],
    ["@vs", "{star}", "main hoon na", "{low}", "haan bhai tu hai na"],
    ["@pawri", "team", "{star} aur do mehmaan"],
  ] },
  { id: "pGap", w: 7, when: (f) => f.gap, about: ["team", "star", "low"], lines: [
    "{star} te {low} vich aina farq ae jinna Lahore di lassi te dabbay wale doodh vich.",
    "{star} PSL da opener, {low} gali da 12th man. Ek hi team, do alag duniya.",
    "{low} ki rating dekh ke {star} ne apni team ka naam 'main aur mere do mehmaan' rakh diya.",
    "{star} Motorway pe 120 pe, {low} abhi tak toll plaza pe chillar dhoond raha hai.",
    "{low} ko {star} ki team mein dekh ke lagta hai nepotism LAN tak aa gaya hai.",
  ], memes: [
    ["@vs", "{star}", "mera level", "{low}", "mera bhi level hai, bas neeche"],
    ["@leftOut", "{low}, {star} ke level ki baat chalte hue:"],
    ["@clown", "{low} ko team mein lo", "{low} ko gold do", "{low} ko flank pe bhejo", "{team}"],
    ["@kill", "{low} ki micro", "{low} ki macro", "{low} ki strategy", "{star} ka gussa"],
  ] },
  { id: "pCapLow", w: 8, when: (f) => f.capLow, about: ["team", "c"], lines: [
    "Kaptaan {c} te team vich sab ton thalle. Oye, armband utaar ke dekh, halka mehsoos hoyega.",
    "{c} captain hai jaise mohalle ki committee ka president: kaam koi nahi, izzat poori.",
    "Captain {c} ke saath team ka rishta: woh order deta hai, team ignore karti hai, dono khush.",
    "{c} ki captaincy ka raaz: team ke group ka admin wohi hai. Remove karne ka option bhi usi ke paas.",
    "{c} sahab captain hain, {star} sahab player. Faisla {star} karta hai, announce {c}.",
  ], memes: [
    ["@takeover", "{star}"],
    ["@confused", "{star} jab captain {c} ki call sune:"],
    ["@planFail", "{c} captain banega", "team uski sunegi", "team ne {star} ki suni"],
    ["@truth", "{c} captain hai, leader nahi"],
  ] },
  { id: "pCapStar", w: 7, when: (f) => f.capStar, about: ["team", "c"], lines: [
    "Kaptaan {c} khud hi sab kuch: captain, carry, coach, te chai wala vi.",
    "{c} ki team mein sirf ek awaaz chalti hai: {c} ki. Baqi sab 'ji bhai' department.",
    "{c} ne captaincy li, rating li, aur team ka sara credit bhi. Bas haar ka blame team ko de diya.",
  ], memes: [
    ["@takeover", "{c}"],
    ["@celebrate", "Captain {c}", "sab kuch main hi hoon"],
  ] },
  { id: "pLast", w: 7, when: (f) => f.last, about: ["team"], lines: [
    "{team} crowd di list vich aakhri. Koi gal nahi, Lahore vich aakhri bus vi ghar pohncha dendi ae.",
    "{team} ki ranking dekh ke Daewoo wale bhi bolein: 'seat number aakhri, bhai'.",
    "{team} aakhri number pe, lekin hausla pehle number pe. Crowd ko kya pata.",
    "{team} ko crowd ne aakhri rakha, ab {team} crowd ko block karegi.",
    "Oye {team}, crowd ne tuhanu thalle rakheya, hun LAN te sab nu thalle rakh do.",
  ], memes: [
    ["@alive", "{team}, crowd ki ranking ke baad bhi:"],
    ["@sad", "{team} ki crowd ranking", "{team} ke fans"],
    ["@counter", "{team} ki taareef"],
    ["@want", "{team} ke liye crowd ka pyaar"],
  ] },
  { id: "pFirst", w: 6, when: (f) => f.first, about: ["team"], lines: [
    "{team} crowd di pehli pasand. Nazar na lage, kaala teeka laga lo, te practice vi kar lo.",
    "{team} ko crowd ne number 1 kaha hai. Ab haare to sab yaad rakhenge, jeete to kahenge 'pata tha'.",
    "{team}: favourite. Pakistan cricket team bhi favourite hoti hai, phir... chalo chhoro.",
  ], memes: [
    ["@celebrate", "{team} crowd ka #1", "nazar na lage"],
    ["@panic", "{team} crowd ka #1 ban gayi", "chalo, easy hai", "baqi teams practice kar rahi hain"],
  ] },
  { id: "pSolo", w: 7, when: (f) => f.soloTeam, about: ["team"], lines: [
    "{team} ka teamwork: teeno apne apne pind se khel rahe ne, te teeno da signal vi weak.",
    "{team} ki team call: ek bolta hai 'push', doosra 'boom', teesra 'main chai bana ke aaya'.",
    "{team} vich teamwork aina hi ae jinna shaadi de buffet di line vich discipline.",
    "{team} ki calls sun ke lagta hai teen alag TV channels ek saath chal rahe hain.",
    "{team} ko teamwork sikhane ke liye ammi ki ek awaaz kaafi hai: 'teeno idhar aao!'",
  ], memes: [
    ["@pawri", "team call", "{team}"],
    ["@panic", "dushman ka push aa gaya", "{team} saath hai", "{team} ke teeno alag alag jagah"],
    ["@counter", "{team} mein jhagra"],
    ["@chaos", "{team} ki team fight", "{low}"],
  ] },
  { id: "pDuo", w: 7, when: (f) => f.duo, about: ["team", "mid", "low"], lines: [
    "{star} te {mid} di jodi, te {low} onha da driver. Gaddi vi onha di, petrol vi {low} da.",
    "{team} mein {low} ka role: {star} aur {mid} ke liye chai, aur dushman ke liye ek aasaan target.",
    "{star} aur {mid} plan banate hain, {low} plan sunta hai, aur phir apna hi karta hai.",
  ], memes: [
    ["@leftOut", "{low} jab {star} aur {mid} plan bana rahe hon:"],
    ["@ignore", "{star} aur {mid}", "apni jodi", "{low}", "{low} ka gold"],
  ] },
  { id: "pBrain", w: 7, when: (f) => f.capStratLow, about: ["team", "c", "sm"], lines: [
    "Captain {c} ki strategy da haal: map khulta hai, plan band ho jata hai. Shukar hai {sm} saath hai.",
    "{sm} socha karda ae, {c} bolda ae, te team karti hai jo dil kare.",
    "{c} captain, {sm} dimaag. Jaise ghar mein abbu ka naam, ammi ka hukm.",
  ], memes: [
    ["@planFail", "Captain {c} ka plan", "team follow karegi", "{sm} ne plan badal diya"],
    ["@boast", "Captain {c}", "strategy"],
  ] },
  { id: "pFieldWorst", w: 7, when: (f) => f.fieldWorst, about: ["team"], lines: [
    "{team} di {fwSk} poore LAN vich sab ton kamzor. Oye, kisi tuition wale nu phone karo.",
    "{team} ki {fwSk} dekh ke opponents ne plan bana liya: {fwSk} pe maaro, chai piyo.",
  ], memes: [
    ["@investigate", "{team} ki {fwSk} kahan gayi?"],
    ["@counter", "{team} ki {fwSk}"],
  ] },
  { id: "pAny", w: 2, when: () => true, about: ["team", "star", "low"], lines: [
    "{team} di tayyari: practice ghatt, voice notes vadh, te biryani sab ton vadh.",
    "{team} LAN te aayegi, khaayegi, khedegi, te phir kahegi 'lag si yaar'.",
    "Oye {team}, crowd ne rating de ditti, hun tusi vi kuch de ke dikhao. Jeet, ya kam az kam izzat.",
    "{team} ke paas talent hai, bas ek hi bande mein: {star}. Baqi sab ke paas sirf headphones.",
    "{team} ka motto: jeet gaye to party, haar gaye to biryani. Har haal mein khana.",
    "{star} {team} ka Shoaib Akhtar, {low} {team} ka net bowler.",
    "{team} di strategy meeting chacha de dhabay te hundi ae, faisla doodh patti ton baad.",
    "{low} ka LAN ka plan: aana, baithna, chai peena, aur {star} ko 'great game bhai' bolna.",
  ], memes: [
    ["@chaos", "{team} ki pichli game", "{low}"],
    ["@planFail", "{team} jeetegi", "{star} carry karega", "{star} ka net chala gaya"],
    ["@waiting", "{team} ki pehli strategy meeting", "{team}"],
    ["@want", "{star} jaisa player"],
    ["@boast", "{low}", "AoE"],
    ["@pawri", "team", "{team}"],
    ["@investigate", "{team} ka plan kahan gaya?"],
    ["@easy", "{team}"],
  ] },
];

// ================================================================ players
export const PLAYER3: Rule[] = [
  { id: "pFirst", w: 7, when: (f) => f.first, about: ["p"], lines: [
    "{p} crowd da number 1. Oye, nazar utaar lo, te LAN te chappal vi sambhal ke rakhna.",
    "{p} ka naam sun ke baqi players ka micro khud ba khud slow ho jata hai.",
    "{p} number 1 hai, aur yeh baat {p} ko pata hai. Problem yehi hai.",
  ], memes: [
    ["@celebrate", "{p} crowd ka #1", "shabaash"],
    ["@threat", "{p}, baqi sab se:"],
  ] },
  { id: "pBottom", w: 7, when: (f) => f.bottom3, about: ["p"], lines: [
    "{p} di rating dekh ke lagda ae crowd ne pencil naal likhi ae, te rubber vi kol hi rakheya ae.",
    "{p} ki rating aur Lahore ka winter sun: dono kam nazar aate hain.",
    "Oye {p}, koi gal nahi. Pind de mele vich vi koi aakhri aanda ae, te usnu vi jalebi mildi ae.",
    "{p}: crowd ka 'sleeper pick'. Itna sleeper ke abhi tak so raha hai.",
  ], memes: [
    ["@alive", "{p}, crowd ki rating ke baad:"],
    ["@sad", "{p} ki rating", "{p}"],
    ["@boast", "{p}", "AoE"],
  ] },
  { id: "pOneTrick", w: 6, when: (f) => f.oneTrick, about: ["p"], lines: [
    "{p} di {best} sher, {worst} bakri. Ek pair te khara bandh.",
    "{p} ki {worst} itni kamzor ke lagta hai yeh skill abhi tak download ho rahi hai, 2G pe.",
    "{p} ka {best} dekh ke 'wah', {worst} dekh ke 'aah'.",
  ], memes: [
    ["@vs", "{p} ki {best}", "main sab sambhal lunga", "{p} ki {worst}", "main so raha hoon"],
    ["@pref", "{p} ki {worst}", "{p} ki {best}"],
  ] },
  { id: "pSolo", w: 6, when: (f) => f.solo, about: ["p"], lines: [
    "{p} di teamwork: 'main aa reha haan' keh ke kadi nahi aanda.",
    "{p} team mein aise hai jaise shaadi mein woh mehmaan jo sirf apni plate bharta hai.",
    "{p} ko teamwork samjhao to kehta hai: 'haan haan, tum log aao, main yahin hoon'.",
  ], memes: [
    ["@ignore", "{p}", "apna boom", "{team}", "team ki call"],
    ["@counter", "{p} ka akela raid"],
  ] },
  { id: "pAboveCap", w: 7, when: (f) => f.aboveCap, about: ["p", "pc"], lines: [
    "{p} apne captain {pc} ton agge. Oye {pc}, armband di izzat rakh, practice shuru kar.",
    "{p} ki rating captain {pc} se upar. Team meeting mein {pc} bolta hai, {p} muskurata hai.",
  ], memes: [
    ["captain-now", "{p}: {pc}, idhar dekho", "captain ab main hoon"],
  ] },
  { id: "pOneFan", w: 6, when: (f) => f.oneFan, about: ["p"], lines: [
    "{p} nu sirf ikk bande ne rate kitta. Oh banda kaun ae? Shayad apna hi cousin.",
    "{p} ka fan club: 1 member, aur woh bhi shayad ghar ka.",
  ], memes: [
    ["@investigate", "{p} ko rate karne wala woh ek banda kaun hai?"],
    ["@want", "{p} ke liye ratings"],
  ] },
  { id: "pTwin", w: 6, when: (f) => f.twin, about: ["p", "twin"], lines: [
    "{p} te {twin} di rating ikko jayi. Mele vich vichhre hoye bhra lagde ne.",
    "{p} aur {twin}: same rating, alag team. Bollywood ki kahani, AoE ka set.",
  ], memes: [
    ["@same", "{p}", "{twin}", "ek hi rating"],
  ] },
  { id: "pAny", w: 1, when: () => true, about: ["p"], lines: [
    "{p} di rating {ov}. Na aini changi ke photo frame karwaiye, na aini maadi ke lukaiye.",
    "{p} LAN te aayega, {best} dikhayega, {worst} lukayega. Simple plan.",
    "Oye {p}, crowd ne apna kaam kar ditta, hun tu apna kar.",
    "{p} ke liye crowd ka paighaam: {worst} pe kaam karo, {best} pe ghamand mat karo.",
  ], memes: [
    ["@boast", "{p}", "{best}"],
    ["@chase", "{p}", "top 3", "{p} ki {worst}"],
    ["@confused", "{p} jab apni rating dekhe:"],
  ] },
];

// ================================================================ the whole field
export const FIELD3: Rule[] = [
  { id: "pTop", w: 6, when: () => true, about: ["topTeam", "lastTeam"], lines: [
    "{topTeam} crowd di akh da taara, {lastTeam} crowd di 'koi gal nahi'.",
    "{topTeam} upar, {lastTeam} thalle, te baqi sab vichkaar khare apni chai thandi kar rahe ne.",
    "{lastTeam} ke liye mashwara: {topTeam} ke saath match se pehle chai pi lena. Baad mein waqt nahi milega.",
  ], memes: [
    ["@vs", "{topTeam}", "aa jao sab", "{lastTeam}", "thora time chahiye"],
  ] },
  { id: "pReaper", w: 5, when: (f) => f.manyTeams, about: ["topTeam"], lines: [
    "{topTeam} ki list: pehle {lo3}, phir {lo2}, aur agla number {lo1} ka. Darwaza khula rakhna.",
    "{lo1}, {lo2} aur {lo3} ka group chat: 'bhai {topTeam} se kaun milega pehle?'",
  ], memes: [
    ["@kill", "{lo3}", "{lo2}", "{lo1}", "{topTeam}"],
  ] },
  { id: "pPlayers", w: 6, when: () => true, about: ["topP", "lowP"], lines: [
    "{topP} crowd da hero, {lowP} crowd da 'acha, yeh bhi khel raha hai?'.",
    "{topP} ka autograph lo, {lowP} ke saath selfie lo, dil rakh lo.",
  ], memes: [
    ["@vs", "{topP}", "crowd ka #1", "{lowP}", "crowd ka 'kaun?'"],
    ["@pawri", "LAN", "{topP}"],
  ] },
  { id: "pGeneral", w: 3, when: () => true, about: [], lines: [
    "Crowd scouting da natija: har koi apne yaar nu 10 te dushman nu 3 de reha. Pakistani tradition.",
    "Ratings aa gayi ne. Hun LAN te sirf ikk kaam: bahane tayyar rakho.",
    "Kuch players ne rating dekh ke practice shuru kar di, kuch ne crowd ko block kar diya.",
    "Crowd ki rating aur Lahore ka mausam: dono pe yaqeen mat karo, LAN pe dekho.",
    "Oye LAN waalo, rating te gussa na karo. Gussa keyboard te kaddo.",
  ], memes: [
    ["@chaos", "crowd ki ratings", "crowd"],
    ["@want", "achi ratings"],
    ["@investigate", "kis ne kis ko kitni rating di"],
    ["@truth", "crowd hamesha sahi nahi hota"],
  ] },
];

void ({} as Skill);
