// Builds src/lib/civRef.json: what every civ has, for the cabin screens (overlay /cabin) and the team booklet.
// From aoe2techtree.net's data (the game's own files: SiegeEngineers/aoe2techtree), so nothing is typed by
// hand: each civ's type line, bonuses, unique units, unique techs and team bonus, plus which of the key units and
// techs it lacks ("no Bracer, no Paladin"). Re-run after a game patch: node scripts/build-civ-ref.mjs
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const BASE = "https://aoe2techtree.net/data";
const get = async (p) => { const r = await fetch(`${BASE}/${p}`, { headers: { "User-Agent": "los6-hub-build/1.0" } }); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.json(); };
const [data, strings] = await Promise.all([get("data.json"), get("locales/en/strings.json")]);

/**
 * The key things a civ can lack, in the order players care about, by the game's own ids (stable across patches;
 * each checked against its internal name below). Any of `ids` counts as had: a replacement (Winged Hussar for
 * Hussar, Houfnice for Bombard Cannon, Savar for Paladin, Imperial Skirmisher for Elite Skirmisher).
 */
const KEY = [
  { label: "Arbalester", kind: "Unit", ids: { 492: "ACOAR" } },
  { label: "Elite Skirmisher", kind: "Unit", ids: { 6: "HXBOW", 1155: "IHXBOW" } },
  { label: "Hand Cannoneer", kind: "Unit", ids: { 5: "HCANR" } },
  { label: "Heavy Cavalry Archer", kind: "Unit", ids: { 474: "HCVAR" } },
  { label: "Bracer", kind: "Tech", ids: { 201: "Bracer" } },
  { label: "Thumb Ring", kind: "Tech", ids: { 437: "Thumb Ring" } },
  { label: "Parthian Tactics", kind: "Tech", ids: { 436: "Parthian Tactics" } },
  { label: "Ring Archer Armor", kind: "Tech", ids: { 219: "Ring Archer Armor" } },
  { label: "Hussar", kind: "Unit", ids: { 441: "HUSSAR", 1707: "WINGEDHUSSAR" } },
  { label: "Cavalier", kind: "Unit", ids: { 283: "PALDN" } },
  { label: "Paladin", kind: "Unit", ids: { 569: "HEROC", 1813: "SAVAR" } },
  { label: "Heavy Camel Rider", kind: "Unit", ids: { 330: "HCLRY" } },
  { label: "Bloodlines", kind: "Tech", ids: { 435: "Bloodlines" } },
  { label: "Husbandry", kind: "Tech", ids: { 39: "Husbandry" } },
  { label: "Plate Barding Armor", kind: "Tech", ids: { 80: "Plate Barding Armor" } },
  { label: "Champion", kind: "Unit", ids: { 567: "HEROI" } },
  { label: "Halberdier", kind: "Unit", ids: { 359: "HLBDM" } },
  { label: "Blast Furnace", kind: "Tech", ids: { 75: "Blast Furnace" } },
  { label: "Plate Mail Armor", kind: "Tech", ids: { 77: "Plate Mail Armor" } },
  { label: "Siege Onager", kind: "Unit", ids: { 588: "SNAGR" } },
  { label: "Siege Ram", kind: "Unit", ids: { 548: "SGRAM" } },
  { label: "Bombard Cannon", kind: "Unit", ids: { 36: "BCANN", 1709: "HOUFNICE" } },
  { label: "Heavy Scorpion", kind: "Unit", ids: { 542: "HWBAL" } },
  { label: "Chemistry", kind: "Tech", ids: { 47: "Chemistry" } },
  { label: "Siege Engineers", kind: "Tech", ids: { 377: "Siege Engineers" } },
  { label: "Conscription", kind: "Tech", ids: { 315: "Conscription" } },
  { label: "Redemption", kind: "Tech", ids: { 316: "Redemption" } },
  { label: "Two-Man Saw", kind: "Tech", ids: { 221: "Two Man Saw" } },
  { label: "Gold Shaft Mining", kind: "Tech", ids: { 182: "Gold Shaft Mining" } },
  { label: "Crop Rotation", kind: "Tech", ids: { 12: "Crop rotation" } },
];
const wrong = KEY.flatMap((k) => Object.entries(k.ids).filter(([id, internal]) => data.data[k.kind][id]?.internal_name !== internal).map(([id]) => `${k.label} (${k.kind} ${id}: ${data.data[k.kind][id]?.internal_name ?? "missing"})`));
if (wrong.length) throw new Error(`The data changed, check these ids: ${wrong.join(", ")}`);

const clean = (s) => s.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
/** the civ's help text, split into its parts */
function parseHelp(html) {
  const lines = html.split(/<br>\s*/i).map((l) => l.trim());
  const out = { type: clean(lines[0] ?? ""), bonuses: [], units: "", techs: [], team: "" };
  let part = "bonuses";
  for (const raw of lines.slice(1)) {
    const l = clean(raw);
    if (!l) continue;
    if (/^Unique Units?:/i.test(l)) { part = "units"; const rest = l.replace(/^Unique Units?:\s*/i, ""); if (rest) out.units = rest; continue; }
    if (/^Unique Techs?:/i.test(l)) { part = "techs"; continue; }
    if (/^Team Bonus:/i.test(l)) { part = "team"; const rest = l.replace(/^Team Bonus:\s*/i, ""); if (rest) out.team = rest; continue; }
    const text = l.replace(/^•\s*/, "");
    if (part === "bonuses") out.bonuses.push(text);
    else if (part === "units") out.units = out.units ? `${out.units}, ${text}` : text;
    else if (part === "techs") out.techs.push(text);
    else out.team = out.team ? `${out.team} ${text}` : text;
  }
  return out;
}

const civs = {};
for (const [name, c] of Object.entries(data.civs)) {
  const has = { Unit: new Set(c.Unit), Tech: new Set(c.Tech) };
  civs[name] = { ...parseHelp(strings[String(c.help_string_id)] ?? ""), lacks: KEY.filter((k) => !Object.keys(k.ids).some((id) => has[k.kind].has(Number(id)))).map((k) => k.label) };
}

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "..", "src", "lib", "civRef.json");
writeFileSync(out, JSON.stringify({ source: "aoe2techtree.net (SiegeEngineers/aoe2techtree), from the game's data", built: new Date().toISOString().slice(0, 10), civs }, null, 1));
console.log(`${Object.keys(civs).length} civs -> ${out}`);
