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

/** Pages matching a search, best first: title and keywords count most, then the summary, then the text. */
export function searchHelp(q: string, audiences?: Audience[]): { page: HelpPage; score: number }[] {
  const ws = words(q);
  if (!ws.length) return [];
  const out: { page: HelpPage; score: number }[] = [];
  for (const page of HELP) {
    if (audiences && !audiences.includes(page.audience)) continue;
    const title = page.title.toLowerCase(), kw = (page.keywords ?? "").toLowerCase(), sum = page.summary.toLowerCase(), body = page.body.toLowerCase();
    let score = 0;
    for (const w of ws) {
      if (title.includes(w)) score += 6;
      if (kw.includes(w)) score += 4;
      if (sum.includes(w)) score += 3;
      const hits = body.split(w).length - 1;
      score += Math.min(hits, 4);
    }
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
