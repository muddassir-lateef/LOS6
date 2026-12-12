// Every sound in the game, for the sound board (/fight?sounds): what it is and where it's used. Voice lines come
// from LINES (fighters.ts), with their captions as the transcript.
export interface SoundEntry { id: string; dir: "sfx" | "music" | "audio"; what: string; used: string }

export const SOUND_GROUPS: { title: string; items: SoundEntry[] }[] = [
  {
    title: "Music",
    items: [
      { id: "menu", dir: "music", what: "Swaggering dhol and dholak groove with harmonium and tumbi", used: "Menus, fighter select, online rooms (loops)" },
      { id: "fight", dir: "music", what: "90s arcade fight theme: driving Lahori dhol, tumbi riffs, brass stabs, a sarangi-style lead", used: "Every fight (loops)" },
      { id: "victory", dir: "music", what: "Dhol roll into a bhangra brass flourish", used: "A match is won" },
      { id: "irtaza-intro-song", dir: "music", what: "Dil Dil Pakistan: \"Dil dil Pakistan, jaan jaan Pakistan\" (one line)", used: "Under Sir Irtaza's entrance line" },
      { id: "irtaza-win-song", dir: "music", what: "Dil Dil Pakistan: the chorus, twice", used: "Sir Irtaza wins (instead of the victory jingle)" },
    ],
  },
  {
    title: "Announcer",
    items: [
      { id: "ann-title", dir: "sfx", what: "\"WEHLE… WARRIORS!\"", used: "The game opens" },
      { id: "ann-round-1", dir: "sfx", what: "\"Round… ONE!\"", used: "Round 1 starts" },
      { id: "ann-round-2", dir: "sfx", what: "\"Round… TWO!\"", used: "Round 2 starts" },
      { id: "ann-round-final", dir: "sfx", what: "\"FINAL… ROUND!\"", used: "The deciding round starts" },
      { id: "ann-laro", dir: "sfx", what: "\"LARO!\"", used: "The fight begins" },
      { id: "ann-ko", dir: "sfx", what: "\"K… O!\"", used: "A round ends by knockout" },
      { id: "ann-time", dir: "sfx", what: "\"TIME!\"", used: "A round ends on the clock" },
      { id: "ann-perfect", dir: "sfx", what: "\"PERFECT!\"", used: "A round won without losing health" },
      { id: "ann-win-malik", dir: "sfx", what: "\"MALIK… WINS!\"", used: "Malik wins the match" },
      { id: "ann-win-indy", dir: "sfx", what: "\"INDY… WINS!\"", used: "Indy wins the match" },
      { id: "ann-win-zaryab", dir: "sfx", what: "\"ZARYAB… WINS!\"", used: "Zaryab wins the match" },
      { id: "ann-win-msultanr", dir: "sfx", what: "\"SULTAN… WINS!\"", used: "MSultanr wins the match" },
      { id: "ann-win-irtaza", dir: "sfx", what: "\"SIR IRTAZA… WINS!\"", used: "Sir Irtaza wins the match" },
    ],
  },
  {
    title: "Combat",
    items: [
      { id: "hit-1", dir: "sfx", what: "Quick crisp punch", used: "A light hit lands (one of two, picked at random)" },
      { id: "hit-2", dir: "sfx", what: "Fast slap punch", used: "A light hit lands (one of two)" },
      { id: "heavy-1", dir: "sfx", what: "Deep thump-and-crack punch", used: "A heavy hit lands (one of two)" },
      { id: "heavy-2", dir: "sfx", what: "Heavy kick with a low boom", used: "A heavy hit lands (one of two); also Irtaza's cannon firing" },
      { id: "block", dir: "sfx", what: "Dull padded thud with a small clack", used: "A hit is blocked" },
      { id: "whoosh-1", dir: "sfx", what: "Fast punch swish", used: "An attack swings (one of two)" },
      { id: "whoosh-2", dir: "sfx", what: "Big kick swing", used: "An attack swings (one of two, at random); Zaryab's whirlwind and pole vault and Sultan's slam use this pair too" },
      { id: "jump", dir: "sfx", what: "Light jump whoosh with a cloth rustle", used: "Jumping" },
      { id: "land", dir: "sfx", what: "Feet landing on stone", used: "Landing" },
      { id: "grab", dir: "sfx", what: "Cloth snatch", used: "Throws and grabs" },
      { id: "slam", dir: "sfx", what: "Body slammed onto stone with dust", used: "Throws; Indy's grab slam" },
      { id: "super", dir: "sfx", what: "Rising energy swell into a burst", used: "Any super's activation" },
      { id: "ko", dir: "sfx", what: "Huge slow-motion impact boom with echo", used: "The knockout" },
      { id: "bell", dir: "sfx", what: "Big brass boxing bell", used: "Round start" },
    ],
  },
  {
    title: "Fighters' sound effects",
    items: [
      { id: "goat-1", dir: "sfx", what: "A loud comedic \"baa\"", used: "Malik's goat throw (one of two)" },
      { id: "goat-2", dir: "sfx", what: "A startled goat \"meeeh\" in flight", used: "Malik's goat throw (one of two)" },
      { id: "stampede", dir: "sfx", what: "Goats galloping past on stone, bleating", used: "Indy's super; Malik's spirit-goat super" },
      { id: "mosquitoes", dir: "sfx", what: "Close high-pitched mosquito swarm", used: "Malik's mosquito cloud" },
      { id: "coins", dir: "sfx", what: "Handful of gold coins clinking", used: "Indy's coin toss" },
      { id: "vine", dir: "sfx", what: "Creaking jungle vine with a rushing whoosh", used: "Malik's Tarzan swing" },
      { id: "absorb", dir: "sfx", what: "Low humming golden shield", used: "Indy's absorb stance takes a hit" },
      { id: "release", dir: "sfx", what: "Giant golden blast punch", used: "Indy's absorb pays it back" },
      { id: "handshake", dir: "sfx", what: "Palms clapping into a firm handshake", used: "Indy's handshake grab lands" },
      { id: "polo-gallop", dir: "sfx", what: "Hoofbeats thundering past, left to right", used: "Zaryab's horse charge and his super" },
      { id: "polo-swing", dir: "sfx", what: "Deep whoosh of a long swing", used: "Zaryab's lance jabs" },
      { id: "guitar-riff", dir: "sfx", what: "Fast aggressive distorted rock riff", used: "Sultan's power chord (the move)" },
      { id: "guitar-chord", dir: "sfx", what: "One huge power chord ringing through an amp", used: "Sultan's Rola; his sound wave flying" },
      { id: "guitar-smash", dir: "sfx", what: "Guitar smashed on a stage: splinters, strings, amp squeal", used: "Sultan's super" },
      { id: "radio", dir: "sfx", what: "Field radio crackle with a beep", used: "Irtaza's mic shout" },
      { id: "march", dir: "sfx", what: "Boots marching in step, ending in a halt stomp", used: "Irtaza's shoulder charge" },
      { id: "salute", dir: "sfx", what: "Sharp heel stomp and salute clap", used: "Irtaza's cannon move" },
      { id: "bugle", dir: "sfx", what: "Short proud military bugle fanfare", used: "Irtaza's super" },
      { id: "trebuchet", dir: "sfx", what: "Wooden creak, rising and falling whoosh, massive stone impact", used: "Irtaza's boulder" },
    ],
  },
  {
    title: "Crowd and stages",
    items: [
      { id: "crowd-loop", dir: "sfx", what: "Excited evening street-fight crowd, murmurs and shouts", used: "Background: Lahore Fort and Arena" },
      { id: "cheer", dir: "sfx", what: "A short cheer with whoops", used: "Big hits" },
      { id: "ooh", dir: "sfx", what: "A collective wincing \"ooooh!\"", used: "Big hits; super flashes" },
      { id: "roar", dir: "sfx", what: "Huge crowd roar and clapping", used: "Every knockout" },
      { id: "pigeons", dir: "sfx", what: "A flock taking off overhead", used: "Birds crossing (Lahore, Arena)" },
      { id: "forest-loop", dir: "sfx", what: "Wind in pines, distant crows, rustling leaves", used: "Background: Black Forest" },
      { id: "desert-loop", dir: "sfx", what: "Hot wind and sand, a distant goat, faint wind chimes", used: "Background: Arabia" },
      { id: "coast-loop", dir: "sfx", what: "Gentle waves, seagulls, light breeze", used: "Background: Tres Leches" },
    ],
  },
  {
    title: "Made but not used",
    items: [
      { id: "coin-bounce", dir: "sfx", what: "A single coin bouncing on stone", used: "Not used" },
      { id: "polo-hit", dir: "sfx", what: "Polo mallet cracking a hard ball", used: "Not used (from the polo design)" },
      { id: "polo-whistle", dir: "sfx", what: "Referee's whistle, a long blast then a short one", used: "Not used" },
      { id: "guitar-feedback", dir: "sfx", what: "Loud amp feedback squeal rising", used: "Not used" },
      { id: "drumroll", dir: "sfx", what: "Snare drum roll ending in a cymbal crash", used: "Not used" },
      { id: "eat", dir: "sfx", what: "Quick comedic chewing", used: "Not used" },
      { id: "desk", dir: "sfx", what: "A gaming desk flipped, keyboard and monitor crashing", used: "Not used" },
      { id: "torch-loop", dir: "sfx", what: "A burning torch crackling", used: "Not used any more" },
      { id: "dhol-loop", dir: "sfx", what: "A steady bhangra dhol", used: "Not used any more (the music has its own dhol)" },
    ],
  },
];

/** Where each voice line plays (the rest of the line id says whose it is). */
export const LINE_USE: Record<string, string> = {
  intro: "Match intro", round: "Round start", round2: "Rounds 2 and 3 start (instead of the round line)", win: "Wins the match", lose: "Loses the match",
  taunt: "Taunt (T)", super: "Super", lowhp: "Low health", revive: "Gets back up (once a match)", slam: "Grab slam lands",
  goat: "Special: goat throw", tarzan: "→ + Special: Tarzan swing", machar: "↓ + Special: mosquitoes",
  coins: "Special: coin toss", handshake: "→ + Special: handshake", absorb: "↓ + Special: absorb",
  neza: "Special: lance jabs", chord: "Special: power chord", rola: "↓ + Special: Rola",
  shout: "Special: mic shout", breakthrough: "→ + Special: shoulder charge",
};
