// The help wiki: every page, search, and the pages the AI should read for a question.
// Pure (no browser or Supabase imports), so server/assistant.ts can use it too.
import { CREW } from "./crew.js";
import { EVERYONE } from "./everyone.js";
import { ORGANISERS } from "./organisers.js";
import type { Audience, HelpPage } from "./types.js";

export * from "./types.js";
export const HELP: HelpPage[] = [...EVERYONE, ...CREW, ...ORGANISERS];
export const helpPage = (slug: string) => HELP.find((p) => p.slug === slug) ?? null;

const STOP = new Set("a an and are as at be but by can do does for from how i if in is it its me my of on or so that the then this to was what when where which who why will with you your".split(" "));
const words = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length > 1 && !STOP.has(w));
/** Plain text of a page's body (for snippets and the AI). */
export const plain = (md: string) => md.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/[*`>#|]/g, "").replace(/- \[[ x]\] /g, "- ").replace(/\n{3,}/g, "\n\n").trim();

// Everyday words (and Roman Urdu) people type, and the words the pages use for them.
const SYNONYMS: Record<string, string> = {
  khana: "food meal", khaana: "food meal", lunch: "food meal", dinner: "food meal", breakfast: "food meal", eat: "food meal",
  kab: "time schedule", timing: "time schedule", kahan: "venue", address: "venue",
  paisa: "coins fund", paise: "coins fund", money: "coins fund", bet: "predict stake coins", betting: "predict stake coins", gamble: "predict stake coins",
  inaam: "prize award", prize: "prize award", reward: "prize award coins",
  wifi: "offline connection internet", internet: "offline connection", net: "offline connection", stuck: "offline refresh", slow: "offline refresh",
  login: "sign in discord", signin: "sign in discord", password: "sign in discord", account: "sign in discord",
  join: "invite sign up", invite: "invite link", onboard: "invite link role", access: "role invite", promote: "role invite",
  seat: "venue seats", room: "stay accommodation", bed: "stay accommodation", hotel: "stay accommodation", sleep: "stay accommodation",
  ride: "transport ride", lift: "transport ride", car: "transport ride", gari: "transport ride",
  crash: "drop pause restore", dc: "drop pause restore", disconnect: "drop pause restore", lag: "drop pause",
  mic: "audio casters mute", sound: "audio", commentary: "casters casting", commentator: "casters casting", caster: "casters casting",
  pick: "draft", ban: "draft", civ: "draft civ", map: "draft map", captain: "draft captain",
  picture: "photo", selfie: "photo", pic: "photo", tv: "venue tv screen", screen: "tv screen",
};
/** The words of a search, plus the page words for everyday ones (counted lower). */
export function searchWords(q: string) {
  const ws = words(q);
  const extra = ws.flatMap((w) => (SYNONYMS[w] ?? "").split(" ").filter((x) => x && !ws.includes(x)));
  return { ws, extra: [...new Set(extra)] };
}
/** How well a text matches a search: title and keywords count most, then the summary, then the text. */
export function scoreText(q: string, t: { title: string; keywords?: string; summary?: string; body: string }) {
  const { ws, extra } = searchWords(q);
  const title = t.title.toLowerCase(), kw = (t.keywords ?? "").toLowerCase(), sum = (t.summary ?? "").toLowerCase(), body = t.body.toLowerCase();
  const one = (w: string) => (title.includes(w) ? 6 : 0) + (kw.includes(w) ? 4 : 0) + (sum.includes(w) ? 3 : 0) + Math.min(body.split(w).length - 1, 4);
  return ws.reduce((n, w) => n + one(w), 0) + extra.reduce((n, w) => n + one(w) / 2, 0);
}

/** Pages matching a search, best first. */
export function searchHelp(q: string, audiences?: Audience[]): { page: HelpPage; score: number }[] {
  if (!words(q).length) return [];
  const out: { page: HelpPage; score: number }[] = [];
  for (const page of HELP) {
    if (audiences && !audiences.includes(page.audience)) continue;
    const score = scoreText(q, page);
    if (score > 0) out.push({ page, score });
  }
  return out.sort((a, b) => b.score - a.score);
}

/**
 * The help pages to give the AI for a question: the best matches it may read (spectators only get
 * the spectators' pages), as plain text within a size budget.
 */
export function helpForAI(question: string, audiences: Audience[], n = 3, maxChars = 7000) {
  const hits = searchHelp(question, audiences).slice(0, n).map((h) => h.page);
  let out = "", used = 0;
  for (const p of hits) {
    const text = `## ${p.title} (/help/${p.slug})\n${plain(p.body).replace(/\{site\}/g, "the LOS6 site")}`;
    if (used + text.length > maxChars) break;
    out += (out ? "\n\n" : "") + text;
    used += text.length;
  }
  const index = HELP.filter((p) => audiences.includes(p.audience)).map((p) => `- /help/${p.slug}: ${p.title}: ${p.summary}`).join("\n");
  return { pages: out, index };
}
