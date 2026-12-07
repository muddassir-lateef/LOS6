// The organisers' tips for each LOS6 map (from Decade), shown under a map's facts on the public map page
// (components/MapDetailView.tsx) and on its page in the team books (pages/TeamBook.tsx). lib/mapDetails.ts attaches
// them to each map. A tip is a bold lead and the rest; `positions` is who plays where, shown as its own line.

export type Tip = { b: string; t: string };
export type MapTips = { tips: Tip[]; positions?: string };

/** Above the map guide: the tips matter most on the maps players don't know yet. */
export const TIPS_INTRO = "Most of you know Arabia, Arena, Black Forest, Hideout and Land Nomad well, so their tips are short. The insight is in the new maps: Front Line, Grand Bara, Menindee, Team Acropolis and Tres Leches.";
/** The tips readable outside the printed book (the sample book, the public map page): map slug -> tip leads. */
export const TIP_TEASERS: Record<string, string[]> = {
  arabia: ["Fast builds work here."],
  "front-line": ["Forward spot:"],
  "grand-bara": ["All the gold is in the middle."],
  menindee: ["The Burgundian boom.", "Your team's pond has just one fish."],
};
/** Under every map's tips. */
export const TIPS_NOTE = "General advice from Decade. Your team may know better options for this tournament.";

export const MAP_TIPS: Record<string, MapTips> = {
  arabia: {
    tips: [
      { b: "Civs.", t: "For a steady economy, Franks, Mayans and Shu are among the best. Britons are top tier too if they're not banned." },
      { b: "Save your civs.", t: "In a 3v3 draft many civs get picked and banned: take civs for Arabia you won't need elsewhere, and keep specialists like Ethiopians and Vietnamese for the maps that need them." },
      { b: "Fast builds work here.", t: "There are always deer to push, so your best two players can try a quick 18-pop rush to finish someone early." },
      { b: "Force a tower from their pocket:", t: "it kills his free boom later on." },
      { b: "Magyars", t: "are a good civ here: Magyar scouts beat Frank scouts." },
    ],
    positions: "Best player in the pocket. Second-best goes aggressive on a flank. Third player goes fast and army-heavy on the other flank, e.g. Mayans on 3 archery ranges in Feudal: later to Castle Age, but the army overpowers better micro. If the aggression doesn't land, the pocket and second flank still do the damage, then help the third player.",
  },
  arena: {
    tips: [
      { b: "Civs.", t: "Turks, Bohemians and Burgundians are among the best. Few maps suit gunpowder civs and Burgundians like this, apart from Black Forest: if Black Forest isn't in your set, use them here." },
      { b: "The plan.", t: "Fast Castle, then early aggression. Even if the attack fails, these civs leave you with the better economy." },
      { b: "Burgundians", t: "are especially strong: their early economy spike overpowers almost everything. Cumans are decent too, unless you're saving them for Hideout." },
    ],
    positions: "Your two best players on the flanks, your weakest in the pocket. The Arena pocket takes little damage and has time to boom and help; they should practise an economic boom here before the event.",
  },
  "black-forest": {
    tips: [
      { b: "Late-game civs win.", t: "You want strong Bombard Cannons or Siege Onagers (they cut through the trees too)." },
      { b: "The pocket needs a strong boom civ:", t: "Persians or Lithuanians (Lithuanians grab relics easily here)." },
      { b: "Mongols are top tier:", t: "the map has extra boar, and Mongols hunt faster. Turks and Bohemians: their early gunpowder powers the pushes." },
      { b: "Keep your scout alive", t: "in the early fights: there are always deer to push now, and you lose them without it." },
    ],
    positions: "Your weakest player in the pocket. The flanks have to rush, and a weaker flank gets wrecked by a strong opponent.",
  },
  hideout: {
    tips: [
      { b: "Two ways to play: boom or all-in.", t: "With Saracens in your line-up, go all-in." },
      { b: "The all-in.", t: "Saracens with Hindustanis make a Feudal attack almost nobody can stop: the other team has to make army just to defend. Ethiopians pair really well with Saracens too, and Vietnamese work as well." },
      { b: "Hindustanis", t: "are good here anyway: a strong boom, and their Caravanserai makes trade faster for a strong late game." },
      { b: "No Saracens?", t: "Still open the flanks with Men-at-Arms to put on pressure: on this map, attack is the best defence." },
      { b: "Men-at-Arms with Danes.", t: "Danes get wood from every building they destroy. If the enemy flank has no army, deleting their houses pays your Men-at-Arms back. Keep moving and break gates on the way." },
    ],
    positions: "Your best player in the pocket. The walk from the pocket to the wrong flank is long: the pocket picks one side, pushes towards it, and decides in real time when to send army to the other side. That call needs your most experienced player.",
  },
  "land-nomad": {
    tips: [
      { b: "Civs.", t: "Vietnamese and Huns are among the best, but you probably won't get both. If you have the choice, take Huns: you get sheep from them as well." },
      { b: "Close to someone?", t: "Spanish and Danes push early with Conquistadors and Jomsvikings." },
    ],
  },
  "front-line": {
    tips: [
      { b: "The start.", t: "Your forward player's scout defends its hunt and tries to lame the enemy forward player. The middle player's scout helps bring in the forward player's food; the back player's scout helps the middle player, then goes back for their own." },
      { b: "Forward spot:", t: "the Persian Douche is one of the strongest openings there is. No Persians? Teutons with a tower rush: they can hide in houses." },
      { b: "Back spot:", t: "Mapuche can go round and destroy everything on the other team's side. Cumans booming at the back are just as dangerous, and Mapuche are about the only civ that counters them." },
      { b: "Khmer forward", t: "work well too: they manage their economy easily. Bohemians are a decent pick overall and strong later, since they get trade up quickly: Front Line games run longer than you think." },
    ],
    positions: "You choose who starts where. Boom: best and weakest players on the first two spots, the back player booms. Aggressive: best player at the back, second-best forward, third player in the middle so their army is close to the fighting.",
  },
  "grand-bara": {
    tips: [
      { b: "Wall in time.", t: "It's easy to wall behind an aggressive opening; miss it and the gaps are hard to close, with damage pouring in from the sides." },
      { b: "All the gold is in the middle.", t: "Get there on time, or it's very hard later. First there? Send archers onto their woodcutters, and even a villager to wall their woodlines. Lose the middle and you lose the relics too: a pocket left to boom can take all 7." },
      { b: "Hunt:", t: "1 lure animal (an elephant or rhino) and 2 deer herds, so push from the very start." },
      { b: "An alternative: Saracens plus Hindustanis.", t: "Their bonus damage against buildings cuts through walls, and later they can go into the middle and kill everything there too." },
      { b: "Civs.", t: "Poles are one of the best: they hold the middle's gold in Castle Age, and that carries into Imperial (pocket them if your flanks can boom behind). Lithuanians reach the middle fast, where the relics are: take 4 and go Cavaliers; skip the Leitis, a Castle trap. Khmer get very fast Age-ups, Tatars their hill bonus on the many hills. Mayans and Portuguese are strong here. Japanese are good on a flank, with strong Yasama towers later." },
      { b: "Don't poke forward", t: "with a flank when everyone is walled and booming: you only lose archers. Chop towards your ally, not the front: it's safer gold." },
    ],
    positions: "The flanks wall up in time or go for a faster build; Men-at-Arms openings work well on the flanks.",
  },
  menindee: {
    tips: [
      { b: "The Burgundian boom.", t: "Give Burgundians to the pocket: fast Feudal, fish traps with Gillnets (they get them in Feudal), then open Castle Age with Cavaliers. Extremely strong." },
      { b: "The power combo:", t: "Vietnamese fast Castle into Rattan Archers, plus a camel civ (Malians, Tatars). Close to a free win, but it has to be the pair: Persians beat Vietnamese plus Burgundians. Draft Vietnamese early if you want it." },
      { b: "Spanish:", t: "this map suits the Conquistador rush. Conquistadors and Burmese Arambai are also what threatens the Vietnamese–camel combo." },
      { b: "The cavalry player builds a second Town Center on gold", t: "straight away: their food economy explodes." },
      { b: "The forward player", t: "(by the lake with the deer) tower-rushes the enemy woodlines, then booms behind the army. Build your castle on the front, to defend the fish." },
      { b: "Towers on their woodlines", t: "are a really good option: there are only so many woodlines on this map." },
      { b: "Your team's pond has just one fish.", t: "Don't send 3–4 fishing ships in Dark Age: go Feudal and dock, or send 1–2 and go up faster. More fish in the long shallow strips along the sides: send one player for them." },
    ],
  },
  "team-acropolis": {
    tips: [
      { b: "Mapuche are the best civ here,", t: "thanks to their Bolas. If they're still free, take them or plan for them. The map needs mobile civs." },
      { b: "Aggressive Feudal play does a lot of damage here.", t: "Two ways to play it." },
      { b: "The slow push:", t: "build a team wall round your hilltop, then branch out later with Spearmen and support. You can't just boom on three Town Centers up top: go down the hill and build Town Centers there, and that only works if one teammate makes Castle Age army to slow down their Feudal aggression." },
      { b: "Hyper-aggressive:", t: "go archers and scouts and deny the other team everything; sooner or later they have to come down the hill for wood." },
      { b: "Mayans", t: "do well here; Bohemians struggle." },
    ],
  },
  "tres-leches": {
    tips: [
      { b: "Your forward player scouts straight away.", t: "Facing their water player? Go scouts and build a stable and a tower in the middle to stop him crossing." },
      { b: "Extra elephants in the middle.", t: "The mangrove strip down the centre has neutral elephants on top of your own hunt: extra food for whoever lures them first, so send a villager or scout for them early." },
      { b: "Flanks: wall with your dock.", t: "On the flanks your base runs down to the sea, so build the dock into the wall line to close the wall on that side." },
      { b: "Win the water early:", t: "Berbers are brutal there. Once their ships get on top of yours, the water is gone." },
      { b: "Read the sneak.", t: "Villagers walking forward, or a lured elephant left untaken, mean hidden archery ranges: wall up and get towers ready, and scout the front for ranges early." },
      { b: "Tiger Cavalry (Wei) wreck archers:", t: "your archer player needs camels from a teammate. Georgians can always drop churches to stay safe." },
      { b: "Civs.", t: "Georgians, Britons and Berbers make a strong line-up. Tatars and Bengalis are good picks; Japanese struggle." },
    ],
  },
};
