// "Know your opponents": the organisers' read on each LOS6 team (from Decade), two pages in the team books
// (pages/TeamBook.tsx). Each team's book shows the other five. Keyed by the team's published name.

export type TeamIntel = {
  team: string; players: string; points: { b: string; t: string }[]; note?: string;
  /** the chips on its card: who to target, where they're strong, what to push for, a "top team" ribbon */
  target: string; strong: string; push: string; top?: boolean;
};

export const INTEL_NOTE = "General advice from Decade. Your team may know better options for this tournament.";

export const TEAM_INTEL: TeamIntel[] = [
  {
    team: "Lahore Samurai", players: "Aqeel (JuTT, captain) · MSultanr · Coach",
    target: "MSultanr", strong: "Closed maps", push: "Open maps, then MSultanr",
    points: [
      { b: "Aqeel", t: "is their best player, strong on flank and pocket. Expect him on a flank: MSultanr prefers not to play flank, and he's an excellent boomer who'll want the pocket." },
      { b: "Coach", t: "is strong at single-track plays, but struggles when you do something unexpected, or hit his base while he's fighting at the front." },
      { b: "Their push (Aqeel + MSultanr)", t: "will be one of the strongest in the tournament: use two players to slow it down." },
      { b: "How to beat them:", t: "the other flank walls up, ignores Coach and goes straight for MSultanr. Pressure on him disrupts their whole team's communication." },
      { b: "Maps:", t: "they'll want closed maps. Push for open maps, target MSultanr and see what happens." },
    ],
  },
  {
    team: "Quetta Kipchaks", players: "Oxygen (captain) · Sir Irtaza · Daburai_T",
    target: "Oxygen's flanks", strong: "Closed maps", push: "Double flank all-in",
    points: [
      { b: "Oxygen", t: "is both their biggest strength and their weak point. He usually makes a small army and booms hard: go aggressive on both of his flanks at once, kill them, then go for Oxygen." },
      { b: "The trap:", t: "don't focus everything on one flank and leave the other flank and Oxygen untouched. A booming Oxygen will eat you alive." },
      { b: "Sir Irtaza", t: "on a flank will try to lame you, on Arabia and other maps. Guard your hunt." },
      { b: "Daburai_T", t: "is one of the best in his bracket, but plays defensively: he only takes the most efficient fights and skips trades that would help his team. Take the fights he avoids." },
      { b: "Maps:", t: "closed maps are one of their biggest strengths. Don't underestimate them there." },
    ],
  },
  {
    team: "Multan Mamelukes", players: "Heavy Yagami (captain) · Zaryab · Diabo",
    target: "Zaryab", strong: "Raw skill", push: "Maps that need a plan", top: true,
    points: [
      { b: "One of the two strongest teams.", t: "Zaryab is one of the best players in the event, and Heavy Yagami is strong all round." },
      { b: "Diabo", t: "is their third player: usually you can ignore him and damage the pocket." },
      { b: "The scary set-up:", t: "Diabo in the pocket with Yagami and Zaryab on the flanks, steamrolling one side. The answer: your best player in the pocket, and your second-best pushes on whichever side Diabo isn't helping to break that flank." },
      { b: "Target Zaryab:", t: "he hasn't been playing much, can't take as much damage, and his economy isn't the strongest." },
      { b: "Their weak points:", t: "teamwork, and adapting their strategy to different maps. Pick maps that ask for a plan." },
    ],
  },
  {
    team: "Islamabad Tarkans", players: "Decade (captain) · Tiger · Zulqarnain",
    target: "Zulqarnain's side", strong: "Closed maps", push: "Open, meta maps",
    points: [
      { b: "Play good meta against them", t: "and they will fall. They'll probably put Decade in the pocket: then use it, and beat their weaker side, Zulqarnain." },
      { b: "Watch for Persians and Saracens:", t: "Decade's best civs, including the Persian Douche. Ban them." },
      { b: "Tiger", t: "is a meta player." },
      { b: "Zulqarnain", t: "is a decent player, without much experience on open maps." },
      { b: "Maps:", t: "don't go for closed maps against them. Open, meta maps and solid team play will do well." },
    ],
    note: "Written by Decade, who plays for this team: he's giving his own team away here.",
  },
  {
    team: "Karachi Berserkers", players: "Combo (captain) · Captain Alex · Alamdar",
    target: "Alamdar first", strong: "Closed maps (Alex on Arena)", push: "Hit Alamdar early",
    points: [
      { b: "Don't underestimate them:", t: "they may not look strong on paper." },
      { b: "Captain Alex", t: "is very versatile: creative strategies done well, and excellent at re-booming. He does some funky stuff, especially on closed maps like Arena." },
      { b: "Combo", t: "is one of the better all-round players." },
      { b: "Don't ignore Alamdar.", t: "Most teams will skip him to attack the others, and he'll punish them. Damage Alamdar first, then go for the pocket." },
      { b: "Maps:", t: "they're strong on closed maps." },
    ],
  },
  {
    team: "Peshawar Huskarls", players: "The Ruler (captain) · lolzking · Dark",
    target: "lolzking, early", strong: "Land Nomad, closed", push: "Meta play", top: true,
    points: [
      { b: "One of the two strongest teams,", t: "maybe the strongest." },
      { b: "Their weak spot is roles:", t: "all of them like to be the pocket, and on the flanks their level drops a bit." },
      { b: "Play the meta against them, and hit lolzking early:", t: "his recovery is the weak point. Careful, though: he's good at going 3–4 archery ranges for a big army." },
      { b: "The Ruler", t: "tends to ignore the flank next to him and go straight for your pocket. Be ready." },
      { b: "Maps:", t: "expect them to want Land Nomad, and they're strong on closed maps too." },
    ],
  },
];
