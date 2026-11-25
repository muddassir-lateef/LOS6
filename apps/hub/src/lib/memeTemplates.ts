// Meme templates for Crowd scouting's banter, imgflip style: a picture plus where each line of text goes.
// The pictures aren't bundled (they're other people's photos and art): drop each one into
// public/brand/memes/templates/ under the file name below, and every meme that fits that template starts
// using it. A template whose picture isn't there yet is skipped (the card falls back to the site's own art).
//
// Boxes are fractions of the picture (x, y, w, h from the top left). `fits` says which banter shapes it takes:
//   "two"     two contrasting lines (Me / The crowd, X / Y, Expectation / Reality)
//   "three"   three lines (A: / B: / The crowd:)
//   "one"     a set-up and a punchline (Nobody: / X:, POV: / …) shown as top text and bottom text
// Add your own (Pakistani templates too): give it an id, a file, its boxes and what it fits.

export type MemeBox = { x: number; y: number; w: number; h: number; color?: string; stroke?: boolean; align?: "left" | "center" };
export type MemeTemplate = { id: string; name: string; file: string; fits: ("two" | "three" | "one")[]; boxes: MemeBox[] };

const DIR = "/brand/memes/templates/";
const IMPACT: Pick<MemeBox, "color" | "stroke"> = { color: "#fff", stroke: true };
const INK: Pick<MemeBox, "color" | "stroke"> = { color: "#111", stroke: false };

export const MEME_TEMPLATES: MemeTemplate[] = [
  // ---- global
  { id: "drake", name: "Drake hotline bling (no / yes)", file: DIR + "drake.jpg", fits: ["two"],
    boxes: [{ x: 0.52, y: 0.03, w: 0.46, h: 0.44, ...INK, align: "left" }, { x: 0.52, y: 0.53, w: 0.46, h: 0.44, ...INK, align: "left" }] },
  { id: "two-panel-pooh", name: "Tuxedo Winnie the Pooh (plain / fancy)", file: DIR + "pooh.jpg", fits: ["two"],
    boxes: [{ x: 0.5, y: 0.03, w: 0.48, h: 0.44, ...INK, align: "left" }, { x: 0.5, y: 0.53, w: 0.48, h: 0.44, ...INK, align: "left" }] },
  { id: "expectation", name: "Expectation vs reality (two pictures side by side)", file: DIR + "expectation.jpg", fits: ["two"],
    boxes: [{ x: 0.02, y: 0.78, w: 0.46, h: 0.2, ...IMPACT }, { x: 0.52, y: 0.78, w: 0.46, h: 0.2, ...IMPACT }] },
  { id: "distracted", name: "Distracted boyfriend (3 labels: the new one, the one looking, the old one)", file: DIR + "distracted.jpg", fits: ["three"],
    boxes: [{ x: 0.12, y: 0.55, w: 0.3, h: 0.2, ...IMPACT }, { x: 0.45, y: 0.4, w: 0.25, h: 0.2, ...IMPACT }, { x: 0.7, y: 0.5, w: 0.28, h: 0.2, ...IMPACT }] },
  { id: "gru", name: "Gru's plan (top two panels used)", file: DIR + "gru.jpg", fits: ["two"],
    boxes: [{ x: 0.27, y: 0.05, w: 0.22, h: 0.36, ...INK }, { x: 0.77, y: 0.05, w: 0.22, h: 0.36, ...INK }] },
  { id: "this-is-fine", name: "This is fine (dog in the burning room)", file: DIR + "this-is-fine.jpg", fits: ["one"],
    boxes: [{ x: 0.03, y: 0.03, w: 0.94, h: 0.2, ...IMPACT }, { x: 0.03, y: 0.77, w: 0.94, h: 0.2, ...IMPACT }] },
  { id: "pikachu", name: "Surprised Pikachu", file: DIR + "pikachu.jpg", fits: ["one", "two"],
    boxes: [{ x: 0.03, y: 0.02, w: 0.94, h: 0.24, ...INK, align: "left" }, { x: 0.03, y: 0.78, w: 0.94, h: 0.2, ...IMPACT }] },
  { id: "change-my-mind", name: "Change my mind (the sign)", file: DIR + "change-my-mind.jpg", fits: ["one"],
    boxes: [{ x: 0.03, y: 0.02, w: 0.94, h: 0.18, ...IMPACT }, { x: 0.3, y: 0.62, w: 0.42, h: 0.2, ...INK }] },
  { id: "spongebob", name: "Mocking SpongeBob", file: DIR + "spongebob.jpg", fits: ["one", "two"],
    boxes: [{ x: 0.03, y: 0.02, w: 0.94, h: 0.2, ...IMPACT }, { x: 0.03, y: 0.78, w: 0.94, h: 0.2, ...IMPACT }] },
  { id: "two-buttons", name: "Two buttons (sweating)", file: DIR + "two-buttons.jpg", fits: ["two"],
    boxes: [{ x: 0.1, y: 0.08, w: 0.3, h: 0.16, ...INK }, { x: 0.45, y: 0.04, w: 0.3, h: 0.16, ...INK }] },
  // ---- Pakistani: add the pictures you like, with one of these ids (or your own entries)
  { id: "pk-top-bottom-1", name: "Pakistani template 1 (top text, bottom text)", file: DIR + "pk-1.jpg", fits: ["one", "two"],
    boxes: [{ x: 0.03, y: 0.02, w: 0.94, h: 0.22, ...IMPACT }, { x: 0.03, y: 0.76, w: 0.94, h: 0.22, ...IMPACT }] },
  { id: "pk-top-bottom-2", name: "Pakistani template 2 (top text, bottom text)", file: DIR + "pk-2.jpg", fits: ["one", "two"],
    boxes: [{ x: 0.03, y: 0.02, w: 0.94, h: 0.22, ...IMPACT }, { x: 0.03, y: 0.76, w: 0.94, h: 0.22, ...IMPACT }] },
  { id: "pk-top-bottom-3", name: "Pakistani template 3 (top text, bottom text)", file: DIR + "pk-3.jpg", fits: ["one", "two"],
    boxes: [{ x: 0.03, y: 0.02, w: 0.94, h: 0.22, ...IMPACT }, { x: 0.03, y: 0.76, w: 0.94, h: 0.22, ...IMPACT }] },
  { id: "pk-top-bottom-4", name: "Pakistani template 4 (top text, bottom text)", file: DIR + "pk-4.jpg", fits: ["one", "two"],
    boxes: [{ x: 0.03, y: 0.02, w: 0.94, h: 0.22, ...IMPACT }, { x: 0.03, y: 0.76, w: 0.94, h: 0.22, ...IMPACT }] },
];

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
  const fit = MEME_TEMPLATES.filter((t) => have.has(t.id) && t.fits.includes(shape));
  if (!fit.length) return null;
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return fit[h % fit.length];
}
