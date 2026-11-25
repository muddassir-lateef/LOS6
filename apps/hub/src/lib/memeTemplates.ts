// Picture meme templates for Crowd scouting's banter (the blank templates from imgflip's popular list,
// in public/brand/memes/templates/). Only the words change: the roast bank (lib/roastBank.ts) fills each slot
// from the live numbers.
//
// Boxes are fractions of the picture (x, y, w, h from the top left); `ar` is the picture's height / width,
// so the text can be sized to its box. `slots` says what goes in each box (same order).
// `fits` says which template-jab shapes it takes: "two" contrasting lines, "three" lines, "one" set-up + punchline.
// To add one (a Pakistani favourite, say): put the blank picture in the folder and add an entry here.

export type MemeBox = { x: number; y: number; w: number; h: number; color?: string; stroke?: boolean; align?: "left" | "center"; bg?: string; max?: number };
export type MemeTemplate = { id: string; name: string; file: string; ar: number; fits: ("two" | "three" | "one")[]; slots: string[]; boxes: MemeBox[]; use: string };

const DIR = "/brand/memes/templates/";
const IMP: Pick<MemeBox, "color" | "stroke"> = { color: "#fff", stroke: true };
const INK: Pick<MemeBox, "color" | "stroke"> = { color: "#111", stroke: false };
const topBottom = (top: string, bottom: string): Pick<MemeTemplate, "slots" | "boxes"> => ({
  slots: [top, bottom],
  boxes: [{ x: 0.02, y: 0.01, w: 0.96, h: 0.24, ...IMP }, { x: 0.02, y: 0.75, w: 0.96, h: 0.24, ...IMP }],
});

export const MEME_TEMPLATES: MemeTemplate[] = [
  { id: "drake", name: "Drake Hotline Bling", file: DIR + "drake.jpg", ar: 1, fits: ["two"], use: "rejecting one thing, loving another",
    slots: ["what Drake rejects", "what Drake approves"],
    boxes: [{ x: 0.52, y: 0.02, w: 0.46, h: 0.46, ...INK }, { x: 0.52, y: 0.52, w: 0.46, h: 0.46, ...INK }] },
  { id: "pooh", name: "Tuxedo Winnie the Pooh", file: DIR + "pooh.jpg", ar: 0.7275, fits: ["two"], use: "the plain way vs the fancy way of saying the same thing",
    slots: ["the plain version", "the fancy version"],
    boxes: [{ x: 0.45, y: 0.03, w: 0.53, h: 0.44, ...INK }, { x: 0.45, y: 0.53, w: 0.53, h: 0.44, ...INK }] },
  { id: "two-buttons", name: "Two Buttons", file: DIR + "two-buttons.jpg", ar: 1.513, fits: ["two"], use: "someone sweating over two choices",
    slots: ["button 1 (max 4 words)", "button 2 (max 4 words)", "who is sweating"],
    boxes: [{ x: 0.08, y: 0.09, w: 0.3, h: 0.12, ...INK, max: 7 }, { x: 0.45, y: 0.05, w: 0.27, h: 0.11, ...INK, max: 7 }, { x: 0.04, y: 0.86, w: 0.92, h: 0.12, ...IMP }] },
  { id: "distracted", name: "Distracted Boyfriend", file: DIR + "distracted.jpg", ar: 0.667, fits: ["three"], use: "someone tempted away from what they should care about",
    slots: ["the temptation (woman in red)", "the one tempted (boyfriend)", "what he's ignoring (girlfriend)"],
    boxes: [{ x: 0.08, y: 0.62, w: 0.32, h: 0.24, ...IMP }, { x: 0.44, y: 0.26, w: 0.26, h: 0.22, ...IMP }, { x: 0.72, y: 0.6, w: 0.27, h: 0.24, ...IMP }] },
  { id: "uno", name: "UNO Draw 25", file: DIR + "uno.jpg", ar: 0.988, fits: ["two"], use: "someone would rather draw 25 cards than do something",
    slots: ["the thing they refuse to do (on the card, before 'OR draw 25'; max 5 words)", "who refuses"],
    boxes: [{ x: 0.13, y: 0.28, w: 0.29, h: 0.24, ...INK }, { x: 0.52, y: 0.01, w: 0.46, h: 0.16, ...IMP }] },
  { id: "left-exit", name: "Left Exit 12 Off Ramp", file: DIR + "left-exit.jpg", ar: 0.954, fits: ["three"], use: "swerving away from the sensible option",
    slots: ["straight on (the sensible option; max 3 words)", "the exit (the chaotic option; max 3 words)", "the driver swerving"],
    boxes: [{ x: 0.24, y: 0.14, w: 0.22, h: 0.2, ...IMP, max: 6 }, { x: 0.5, y: 0.14, w: 0.23, h: 0.2, ...IMP, max: 6 }, { x: 0.28, y: 0.56, w: 0.5, h: 0.2, ...IMP }] },
  { id: "gru", name: "Gru's Plan", file: DIR + "gru.jpg", ar: 0.641, fits: [], use: "a plan whose last step goes wrong (step 3 is written twice)",
    slots: ["step 1 (max 5 words)", "step 2 (max 5 words)", "step 3, the flaw (max 5 words)", "step 3 again, Gru notices (max 5 words)"],
    boxes: [{ x: 0.29, y: 0.06, w: 0.18, h: 0.38, ...INK, max: 4.5 }, { x: 0.79, y: 0.06, w: 0.18, h: 0.38, ...INK, max: 4.5 }, { x: 0.29, y: 0.56, w: 0.18, h: 0.4, ...INK, max: 4.5 }, { x: 0.79, y: 0.56, w: 0.18, h: 0.4, ...INK, max: 4.5 }] },
  { id: "handshake", name: "Epic Handshake", file: DIR + "handshake.jpg", ar: 0.717, fits: ["three"], use: "two unlike sides agreeing on one thing",
    slots: ["one side", "the other side", "what they agree on"],
    boxes: [{ x: 0.02, y: 0.6, w: 0.36, h: 0.22, ...IMP }, { x: 0.64, y: 0.55, w: 0.34, h: 0.22, ...IMP }, { x: 0.3, y: 0.01, w: 0.4, h: 0.18, ...IMP }] },
  { id: "disaster-girl", name: "Disaster Girl", file: DIR + "disaster-girl.jpg", ar: 0.75, fits: ["one", "two"], use: "someone smiling at the chaos they caused", ...topBottom("the chaos", "who caused it, smiling") },
  { id: "skeleton", name: "Waiting Skeleton", file: DIR + "skeleton.jpg", ar: 1.352, fits: ["one", "two"], use: "waiting forever for something that never comes", ...topBottom("still waiting for…", "who's waiting") },
  { id: "trade-offer", name: "Trade Offer", file: DIR + "trade-offer.jpg", ar: 1.308, fits: ["two"], use: "a lopsided deal",
    slots: ["i receive", "you receive"],
    boxes: [{ x: 0.02, y: 0.2, w: 0.46, h: 0.16, ...IMP }, { x: 0.52, y: 0.2, w: 0.46, h: 0.16, ...IMP }] },
  { id: "change-my-mind", name: "Change My Mind", file: DIR + "change-my-mind.jpg", ar: 0.749, fits: ["one"], use: "a hot take nobody can argue with",
    slots: ["the hot take on the sign"],
    boxes: [{ x: 0.43, y: 0.6, w: 0.46, h: 0.16, ...INK }] },
  { id: "woman-cat", name: "Woman Yelling at Cat", file: DIR + "woman-cat.jpg", ar: 0.644, fits: ["two"], use: "an angry accusation and a smug reply",
    slots: ["the angry accusation", "the cat's smug reply"],
    boxes: [{ x: 0.02, y: 0.0, w: 0.47, h: 0.21, ...INK }, { x: 0.51, y: 0.0, w: 0.47, h: 0.21, ...INK }] },
  { id: "batman-slap", name: "Batman Slapping Robin", file: DIR + "batman-slap.jpg", ar: 0.9675, fits: ["two"], use: "someone shutting down a silly claim",
    slots: ["Robin's silly claim", "Batman's slap-back"],
    boxes: [{ x: 0.03, y: 0.02, w: 0.42, h: 0.18, ...INK }, { x: 0.52, y: 0.02, w: 0.45, h: 0.18, ...INK }] },
  { id: "spongebob", name: "Mocking SpongeBob", file: DIR + "spongebob.jpg", ar: 0.703, fits: ["one", "two"], use: "mocking what someone said (write the bottom in aLtErNaTiNg CaPs)", ...topBottom("what they said", "the same, mocked in aLtErNaTiNg CaPs") },
  { id: "pigeon", name: "Is This a Pigeon", file: DIR + "pigeon.jpg", ar: 0.898, fits: ["three"], use: "someone completely misreading something",
    slots: ["the butterfly (what it really is)", "the confused guy", "his question: Is this …?"],
    boxes: [{ x: 0.62, y: 0.04, w: 0.36, h: 0.22, ...IMP }, { x: 0.02, y: 0.3, w: 0.4, h: 0.16, ...IMP }, { x: 0.02, y: 0.82, w: 0.96, h: 0.17, ...IMP }] },
  { id: "same-picture", name: "They're The Same Picture", file: DIR + "same-picture.jpg", ar: 1.118, fits: ["two"], use: "two things that are secretly identical",
    slots: ["picture 1", "picture 2"],
    boxes: [{ x: 0.1, y: 0.05, w: 0.34, h: 0.2, ...INK }, { x: 0.56, y: 0.1, w: 0.36, h: 0.2, ...INK }] },
  { id: "this-is-fine", name: "This Is Fine", file: DIR + "this-is-fine.jpg", ar: 0.486, fits: ["one"], use: "someone calm while everything burns",
    slots: ["the disaster", "who's calmly sitting in it"],
    boxes: [{ x: 0.02, y: 0.03, w: 0.5, h: 0.3, ...IMP }, { x: 0.02, y: 0.72, w: 0.96, h: 0.26, ...IMP }] },
  { id: "harold", name: "Hide the Pain Harold", file: DIR + "harold.jpg", ar: 1.252, fits: ["two"], use: "smiling through obvious pain", ...topBottom("the painful situation", "smiling through it") },
  { id: "roll-safe", name: "Roll Safe", file: DIR + "roll-safe.jpg", ar: 0.563, fits: ["one"], use: "a 'genius' bad idea", ...topBottom("can't lose if…", "…you never… (the 'smart' loophole)") },
  { id: "monkey-puppet", name: "Monkey Puppet", file: DIR + "monkey-puppet.jpg", ar: 0.832, fits: ["one"], use: "awkwardly looking away when something is said",
    slots: ["the awkward moment"],
    boxes: [{ x: 0.03, y: 0.02, w: 0.94, h: 0.32, ...INK }] },
  { id: "friendship-ended", name: "Friendship Ended (the Pakistani classic)", file: DIR + "friendship-ended.jpg", ar: 0.75, fits: [], use: "dumping an old favourite for a new one (the picture already says 'Friendship ended with … Now … is my best friend')",
    slots: ["the old best friend (one name)", "the new best friend (one name)"],
    boxes: [{ x: 0.6, y: 0.0, w: 0.4, h: 0.14, color: "#2c7a2c", bg: "#d9d3dc", stroke: false, max: 8 }, { x: 0.38, y: 0.2, w: 0.25, h: 0.17, color: "#b0306b", bg: "#d9d3dc", stroke: false, max: 6 }] },
  { id: "pikachu", name: "Surprised Pikachu", file: DIR + "pikachu.jpg", ar: 1, fits: ["one", "two"], use: "shocked by an obvious result",
    slots: ["what happened (the obvious set-up and result)"],
    boxes: [{ x: 0.03, y: 0.02, w: 0.94, h: 0.36, ...INK, align: "left" }] },
  { id: "doge-cheems", name: "Buff Doge vs Cheems", file: DIR + "doge-cheems.jpg", ar: 0.769, fits: [], use: "the strong version vs the weak version",
    slots: ["the strong one (who)", "the strong one says", "the weak one (who)", "the weak one says"],
    boxes: [{ x: 0.02, y: 0.0, w: 0.46, h: 0.12, ...INK }, { x: 0.02, y: 0.78, w: 0.46, h: 0.2, ...INK }, { x: 0.52, y: 0.0, w: 0.46, h: 0.12, ...INK }, { x: 0.52, y: 0.78, w: 0.46, h: 0.2, ...INK }] },
  { id: "always-has-been", name: "Always Has Been", file: DIR + "always-has-been.jpg", ar: 0.562, fits: ["two"], use: "realising something was always true",
    slots: ["Wait, it's all …?", "Always has been"],
    boxes: [{ x: 0.02, y: 0.02, w: 0.5, h: 0.3, ...IMP }, { x: 0.55, y: 0.02, w: 0.43, h: 0.2, ...IMP }] },
  { id: "absolute-cinema", name: "Absolute Cinema", file: DIR + "absolute-cinema.jpg", ar: 0.774, fits: ["one"], use: "something so dramatic it's cinema", ...topBottom("what happened", "ABSOLUTE CINEMA") },
  { id: "expanding-brain", name: "Expanding Brain", file: DIR + "expanding-brain.jpg", ar: 1.402, fits: [], use: "ideas getting 'smarter' (usually dumber)",
    slots: ["small brain", "bigger brain", "glowing brain", "galaxy brain"],
    boxes: [0, 1, 2, 3].map((i) => ({ x: 0.02, y: 0.01 + i * 0.25, w: 0.54, h: 0.23, ...INK })) },
  { id: "bike-fall", name: "Bike Fall", file: DIR + "bike-fall.jpg", ar: 1.36, fits: ["three"], use: "sabotaging yourself, then blaming someone else",
    slots: ["puts the stick in his own wheel", "falls", "blames someone else"],
    boxes: [{ x: 0.04, y: 0.04, w: 0.5, h: 0.12, ...INK }, { x: 0.04, y: 0.39, w: 0.45, h: 0.12, ...INK }, { x: 0.04, y: 0.68, w: 0.5, h: 0.11, ...INK }] },
  { id: "everywhere", name: "X, X Everywhere", file: DIR + "everywhere.jpg", ar: 0.68, fits: ["two"], use: "something that is everywhere", ...topBottom("X", "X everywhere") },
  { id: "trophy", name: "This Is Where I'd Put My Trophy", file: DIR + "trophy.jpg", ar: 1.393, fits: ["one"], use: "someone with no trophies", ...topBottom("this is where I'd put my trophy", "if I had one") },
  { id: "bad-luck-brian", name: "Bad Luck Brian", file: DIR + "bad-luck-brian.jpg", ar: 1.183, fits: ["one", "two"], use: "the unluckiest outcome", ...topBottom("the set-up", "the bad luck") },
];

// ---- desi favourites (Pakistani cricket fans, Hera Pheri, Munna Bhai, Jethalal…). Several have their famous
// line already in the picture; our words go on top.
const topLine = (y = 0.02, h = 0.26): MemeBox[] => [{ x: 0.02, y, w: 0.96, h, ...IMP }];
MEME_TEMPLATES.push(
  { id: "pk-angry-fan", name: "Angry Pakistani Fan", file: DIR + "pk-angry-fan.jpg", ar: 0.571, fits: ["one", "two"], use: "disappointment", ...topBottom("what happened", "the fans") },
  { id: "pk-disappointed-fan", name: "Disappointed Pakistani Fan (close-up)", file: DIR + "pk-disappointed-fan.jpg", ar: 0.723, fits: ["one"], use: "disappointment",
    slots: ["who's disappointed, and why"], boxes: topLine() },
  { id: "pk-aunty", name: "Aunty (Gormint)", file: DIR + "pk-aunty.jpg", ar: 0.586, fits: ["one", "two"], use: "an aunty's complaint", ...topBottom("the thing", "aunty's verdict") },
  { id: "pk-hera-trio", name: "Hera Pheri trio", file: DIR + "pk-hera-trio.jpg", ar: 0.725, fits: ["one", "two"], use: "three people, no plan", ...topBottom("the three", "the situation") },
  { id: "pk-game-bajana", name: "Tera toh game bajana padega", file: DIR + "pk-game-bajana.jpg", ar: 0.58, fits: ["one"], use: "a threat (the picture says 'Tera toh game bajana paray ga')",
    slots: ["who says it to whom"], boxes: [{ x: 0.04, y: 0.04, w: 0.92, h: 0.3, ...IMP }] },
  { id: "pk-kholi", name: "Babu Bhaiya: kisi dusre ki kholi mein aa gaya", file: DIR + "pk-kholi.jpg", ar: 0.521, fits: ["one"], use: "being in the wrong place (the picture says 'lgta h kisi dusre k kholi m aa gaya')",
    slots: ["who, where"], boxes: topLine() },
  { id: "pk-jethalal-thinking", name: "Jethalal thinking", file: DIR + "pk-jethalal-thinking.jpg", ar: 0.666, fits: ["two"], use: "thinking it over", ...topBottom("the thought", "the conclusion") },
  { id: "pk-jethalal-peek", name: "Jethalal peeking", file: DIR + "pk-jethalal-peek.jpg", ar: 0.6, fits: ["one"], use: "nervously watching",
    slots: ["who's peeking at what"], boxes: topLine(0.02, 0.24) },
  { id: "pk-kis-line", name: "Bhaisahab, yeh kis line mein aa gaye aap?", file: DIR + "pk-kis-line.jpg", ar: 0.51, fits: ["one"], use: "someone in the wrong job (the picture asks 'yeh kis line mein aa gaye aap?')",
    slots: ["who's asking, about whom"], boxes: topLine() },
  { id: "pk-moye-moye", name: "Moye moye", file: DIR + "pk-moye-moye.jpg", ar: 0.654, fits: ["one", "two"], use: "a sad ending", ...topBottom("what happened", "moye moye") },
  { id: "pk-babu-bhaiya", name: "Babu Bhaiya", file: DIR + "pk-babu-bhaiya.jpg", ar: 0.85, fits: ["one", "two"], use: "Babu Bhaiya's verdict", ...topBottom("the thing", "Babu Bhaiya's verdict") },
  { id: "pk-samajh-nahi", name: "Samajh nahi aaya, par sun ke achha laga", file: DIR + "pk-samajh-nahi.jpg", ar: 0.483, fits: ["one"], use: "not understanding but liking it",
    slots: ["who heard what"], boxes: topLine() },
  { id: "pk-shoaib", name: "Shoaib Akhtar: shocked, then hyped", file: DIR + "pk-shoaib.jpg", ar: 0.5, fits: ["two"], use: "a before/after or this vs that reaction",
    slots: ["left (shocked)", "right (hyped)"], boxes: [{ x: 0.02, y: 0.03, w: 0.46, h: 0.3, ...IMP }, { x: 0.52, y: 0.03, w: 0.46, h: 0.3, ...IMP }] },
  { id: "pk-munna", name: "Munna Bhai: zaroori hai kya?", file: DIR + "pk-munna.jpg", ar: 0.562, fits: ["two"], use: "questioning whether it's necessary",
    slots: ["the claim", "the reply"], boxes: [{ x: 0.02, y: 0.0, w: 0.96, h: 0.2, ...IMP }, { x: 0.02, y: 0.8, w: 0.96, h: 0.2, ...IMP }] },
  { id: "pk-andar-lo", name: "Abe mereko to andar lo", file: DIR + "pk-andar-lo.jpg", ar: 0.589, fits: ["one"], use: "being left out (the picture says 'Abe mereko to andar lo')",
    slots: ["who's left out of what"], boxes: topLine() },
  { id: "pk-jaldi-bol", name: "Jaldi bol", file: DIR + "pk-jaldi-bol.jpg", ar: 0.562, fits: ["one"], use: "demanding a quick answer (the picture says 'Jaldi bol kal subah panvel nikalna hai')",
    slots: ["the question"], boxes: topLine() },
);

// ---- the second batch: more global classics and desi favourites (Yeh hamari pawri ho rahi hai, Rasode mein
// kaun tha, Kaleen Bhaiya, Mogambo, Rajpal's "mereko sab aata hai", Abhi hum zinda hain, Hum log CID se aaye hain)
const box = (x: number, y: number, w: number, h: number, style = IMP, max?: number): MemeBox => ({ x, y, w, h, ...style, ...(max ? { max } : {}) });
const tb = (top: string, bottom: string) => topBottom(top, bottom);
MEME_TEMPLATES.push(
  { id: "anakin", name: "Anakin and Padme (…right?)", file: DIR + "anakin.jpg", ar: 1, fits: [], use: "a plan with an obvious flaw nobody mentions",
    slots: ["Anakin: the plan", "Padme: the hopeful follow-up, …right?", "Padme again, worried: …right?"],
    boxes: [box(0.02, 0.34, 0.46, 0.15), box(0.52, 0.34, 0.46, 0.15), box(0.52, 0.84, 0.46, 0.15)] },
  { id: "ancient-aliens", name: "Ancient Aliens guy", file: DIR + "ancient-aliens.jpg", ar: 0.872, fits: ["one", "two"], use: "a ridiculous explanation", ...tb("the claim", "the explanation") },
  { id: "balloon", name: "Running away balloon", file: DIR + "balloon.jpg", ar: 1.345, fits: [], use: "someone chasing a goal, held back by something",
    slots: ["who", "the goal", "what holds them back", "who (again)", "the goal (again)"],
    boxes: [box(0.02, 0.32, 0.38, 0.13), box(0.66, 0.06, 0.32, 0.12), box(0.02, 0.72, 0.3, 0.12), box(0.33, 0.62, 0.3, 0.1), box(0.72, 0.62, 0.26, 0.1)] },
  { id: "laughing-leo", name: "Laughing Leo", file: DIR + "laughing-leo.jpg", ar: 1, fits: ["one", "two"], use: "laughing at someone's situation", ...tb("the situation", "the laugh") },
  { id: "captain-now", name: "Look at me, I'm the captain now", file: DIR + "captain-now.jpg", ar: 0.732, fits: ["two"], use: "someone taking charge", ...tb("look at me", "I'm the captain now") },
  { id: "clown", name: "Clown applying makeup", file: DIR + "clown.jpg", ar: 1.064, fits: [], use: "four steps to becoming a clown",
    slots: ["step 1", "step 2", "step 3", "step 4 (full clown)"], boxes: [0, 1, 2, 3].map((i) => box(0.02, 0.01 + i * 0.25, 0.6, 0.23, INK)) },
  { id: "imagination", name: "Imagination SpongeBob", file: DIR + "imagination.jpg", ar: 0.732, fits: ["one"], use: "dreaming big", ...tb("the dream", "imagination") },
  { id: "fry", name: "Futurama Fry: not sure if", file: DIR + "fry.jpg", ar: 0.75, fits: ["two"], use: "can't tell which it is", ...tb("not sure if …", "or …") },
  { id: "walter", name: "Walter: am I the only one", file: DIR + "walter.jpg", ar: 0.696, fits: ["one"], use: "the only sane one", ...tb("am I the only one around here", "who …") },
  { id: "leo-cheers", name: "Leo cheers", file: DIR + "leo-cheers.jpg", ar: 0.667, fits: ["one"], use: "a toast", ...tb("here's to …", "the toast") },
  { id: "megamind", name: "Megamind: no …?", file: DIR + "megamind.jpg", ar: 1, fits: ["one"], use: "no X?", slots: ["No …?"], boxes: [box(0.02, 0.02, 0.96, 0.24)] },
  { id: "mother-ignoring", name: "Mother ignoring kid drowning", file: DIR + "mother-ignoring.jpg", ar: 1.32, fits: [], use: "favouring one thing while another drowns",
    slots: ["the busy one (mum)", "the favourite (happy kid)", "the one drowning", "the one long gone (skeleton)"],
    boxes: [box(0.62, 0.05, 0.36, 0.11), box(0.3, 0.03, 0.3, 0.1), box(0.02, 0.4, 0.4, 0.11), box(0.25, 0.72, 0.5, 0.11)] },
  { id: "not-the-same", name: "Gus Fring: we are not the same", file: DIR + "not-the-same.jpg", ar: 1.429, fits: [], use: "you do X, I do Y, we are not the same",
    slots: ["you …", "I …", "we are not the same"], boxes: [box(0.03, 0.02, 0.94, 0.15), box(0.03, 0.18, 0.94, 0.15), box(0.03, 0.84, 0.94, 0.14)] },
  { id: "one-does-not", name: "One does not simply", file: DIR + "one-does-not.jpg", ar: 0.59, fits: ["one"], use: "something impossible", ...tb("one does not simply", "the impossible thing") },
  { id: "opponent", name: "When I'm in a competition and my opponent is…", file: DIR + "opponent.jpg", ar: 0.982, fits: [], use: "an easy opponent (the picture says 'when I'm in a competition and my opponent is')",
    slots: ["the opponent"], boxes: [box(0.03, 0.74, 0.94, 0.22)] },
  { id: "oprah", name: "Oprah: you get a…", file: DIR + "oprah.jpg", ar: 0.748, fits: ["two"], use: "everybody gets one", ...tb("you get a …", "everybody gets a …") },
  { id: "panik", name: "Panik Kalm Panik", file: DIR + "panik.jpg", ar: 1.377, fits: [], use: "panic, calm, panic again",
    slots: ["the panic", "the calm", "the panic again"], boxes: [box(0.02, 0.02, 0.52, 0.3, INK), box(0.02, 0.35, 0.52, 0.3, INK), box(0.02, 0.68, 0.52, 0.3, INK)] },
  { id: "pk-mogambo", name: "Mogambo", file: DIR + "pk-mogambo.jpg", ar: 0.75, fits: ["two"], use: "the villain's verdict", ...tb("the news", "Mogambo's verdict") },
  { id: "pk-cid", name: "Hum log CID se aaye hain", file: DIR + "pk-cid.jpg", ar: 0.547, fits: ["one"], use: "an investigation (the picture says 'Hum log CID se aaye hain')",
    slots: ["what they're investigating"], boxes: [box(0.02, 0.02, 0.96, 0.28)] },
  { id: "pk-kaleen", name: "Kaleen Bhaiya", file: DIR + "pk-kaleen.jpg", ar: 0.667, fits: ["two"], use: "the boss's verdict", ...tb("the situation", "Kaleen Bhaiya's verdict") },
  { id: "pk-pawri", name: "Yeh hamari pawri ho rahi hai", file: DIR + "pk-pawri.jpg", ar: 1.779, fits: [], use: "Yeh hamari X hai, yeh hum hain, aur yeh hamari pawri ho rahi hai",
    slots: ["yeh hamari … hai", "yeh hum hain", "aur yeh hamari pawri ho rahi hai"], boxes: [box(0.02, 0.22, 0.96, 0.1), box(0.02, 0.55, 0.96, 0.1), box(0.02, 0.88, 0.96, 0.11)] },
  { id: "pk-expert", name: "Mereko sab aata hai, main expert hoon", file: DIR + "pk-expert.jpg", ar: 0.719, fits: ["one"], use: "fake confidence (the picture says 'Mai… mereko sab aata hai… mai expert hu')",
    slots: ["who, about what"], boxes: [box(0.02, 0.02, 0.96, 0.26)] },
  { id: "pk-rasode", name: "Rasode mein kaun tha?", file: DIR + "pk-rasode.jpg", ar: 0.808, fits: ["two"], use: "who did it?", ...tb("what happened, rasode mein kaun tha?", "who did it") },
  { id: "pk-zinda", name: "Abhi hum zinda hain", file: DIR + "pk-zinda.jpg", ar: 0.425, fits: ["one"], use: "still alive (the picture says 'Abhi hum zinda hai')",
    slots: ["who's still alive"], boxes: [box(0.02, 0.02, 0.96, 0.34)] },
  { id: "reaper", name: "Grim Reaper knocking", file: DIR + "reaper.jpg", ar: 0.624, fits: [], use: "victims, and who's next",
    slots: ["first victim", "second victim", "next on the list", "the reaper"],
    boxes: [box(0.02, 0.18, 0.2, 0.2, IMP, 6), box(0.26, 0.08, 0.22, 0.2, IMP, 6), box(0.66, 0.08, 0.26, 0.2, IMP, 6), box(0.42, 0.62, 0.3, 0.16, IMP, 6)] },
  { id: "rock-driving", name: "The Rock driving", file: DIR + "rock-driving.jpg", ar: 1.232, fits: ["two"], use: "a question and an alarming answer",
    slots: ["the Rock asks", "the alarming answer"], boxes: [box(0.56, 0.03, 0.41, 0.17, INK), box(0.57, 0.23, 0.4, 0.13, INK)] },
  { id: "sad-pablo", name: "Sad Pablo Escobar", file: DIR + "sad-pablo.jpg", ar: 0.985, fits: ["three"], use: "waiting, lonely, all alone",
    slots: ["sad 1", "sad 2", "sad 3"], boxes: [box(0.02, 0.02, 0.96, 0.14), box(0.02, 0.55, 0.46, 0.14), box(0.52, 0.55, 0.46, 0.14)] },
  { id: "scientist", name: "I'm something of a scientist myself", file: DIR + "scientist.jpg", ar: 0.5, fits: ["one"], use: "claiming to be an expert", ...tb("the setup", "I'm something of a … myself") },
  { id: "scroll-truth", name: "The Scroll of Truth", file: DIR + "scroll-truth.jpg", ar: 0.966, fits: [], use: "a hard truth nobody wants to read",
    slots: ["the hard truth (max 5 words)"], boxes: [box(0.05, 0.6, 0.15, 0.27, INK, 3.4)] },
  { id: "skeptical-kid", name: "Skeptical kid", file: DIR + "skeptical-kid.jpg", ar: 1, fits: ["two"], use: "doubting a claim", ...tb("the claim", "the doubt") },
  { id: "spider-point", name: "Spider-Man pointing at Spider-Man", file: DIR + "spider-point.jpg", ar: 0.562, fits: ["two"], use: "two that are the same",
    slots: ["one", "the other"], boxes: [box(0.02, 0.02, 0.48, 0.24), box(0.5, 0.02, 0.48, 0.24)] },
  { id: "bernie", name: "Bernie: I am once again asking", file: DIR + "bernie.jpg", ar: 1, fits: ["one"], use: "asking yet again (the picture says 'I am once again asking')",
    slots: ["…for what"], boxes: [box(0.02, 0.87, 0.96, 0.12)] },
  { id: "days-without", name: "0 days without", file: DIR + "days-without.jpg", ar: 0.651, fits: ["one"], use: "0 days without (the sign says '0 DAYS WITHOUT')",
    slots: ["without what"], boxes: [box(0.28, 0.28, 0.7, 0.24, INK)] },
  { id: "yall-got", name: "Y'all got any more of that", file: DIR + "yall-got.jpg", ar: 0.785, fits: ["two"], use: "wanting more", ...tb("y'all got any more of that", "the thing") },
);

export const templateById =(id: string) => MEME_TEMPLATES.find((t) => t.id === id) ?? null;


/** The banter's shape: how many lines, and whether it's a set-up/punchline. */
export function shapeOf(lines: string[]): "one" | "two" | "three" {
  if (/^(nobody|pov)/i.test(lines[0] ?? "")) return "one";
  return lines.length >= 3 ? "three" : "two";
}

/** The templates whose picture is on the server (checked once per page, shared). */
let available: Promise<Set<string>> | null = null;
export function availableTemplates(): Promise<Set<string>> {
  available ??= Promise.all(MEME_TEMPLATES.map((t) => new Promise<string | null>((res) => {
    const img = new Image();
    img.onload = () => res(t.id);
    img.onerror = () => res(null);
    img.src = t.file;
  }))).then((ids) => new Set(ids.filter((x): x is string => !!x)));
  return available;
}

/** A template for this banter (the same one every time for the same words), or null if none is available. */
export function pickTemplate(lines: string[], seed: string, have: Set<string>): MemeTemplate | null {
  const shape = shapeOf(lines);
  const fit = MEME_TEMPLATES.filter((t) => have.has(t.id) && t.fits.includes(shape) && t.slots.length >= Math.min(lines.length, t.boxes.length));
  if (!fit.length) return null;
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return fit[h % fit.length];
}

/** Font size for a box (in cqw of the picture's width): as big as fits the words, capped. */
export function fitSize(box: MemeBox, ar: number, text: string) {
  const w = box.w * 100, h = box.h * 100 * ar;
  const chars = Math.max(4, text.length);
  const s = Math.sqrt((w * h) / (chars * (box.stroke ? 0.62 : 0.7))) * 0.8;
  return Math.max(2.6, Math.min(box.max ?? (box.stroke ? 8 : 7), s, h * 0.8));
}
