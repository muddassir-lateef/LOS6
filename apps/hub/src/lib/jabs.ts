// Crowd scouting's banter: short, friendly jabs that fire only when the ratings say so (a carry, a weak
// link, a lopsided comparison…). Each rule has a few wordings; which one shows is picked from the names
// (so the same page always says the same thing, and different teams don't all get the same line).
// Pure: everything comes in as numbers, nothing is fetched.

import { SKILLS, type Skill } from "./scout";

type Ratings = Record<Skill, number>;
export type JabPlayer = { name: string; overall: number; sk: Ratings };
export type JabTeam = { name: string; overall: number; sk: Ratings; players: JabPlayer[]; crowdPlace: number | null; teams: number; skillRank: Record<Skill, number>; fieldSk: Ratings };

const label = (k: Skill) => SKILLS.find((s) => s.key === k)!.label.toLowerCase();
function pick(seed: string, lines: string[]) {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return lines[h % lines.length];
}
const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? "");

/** Jabs about one team, strongest first (at most `n`). */
export function teamJabs(t: JabTeam, n = 3): string[] {
  const out: { w: number; s: string }[] = [];
  const add = (w: number, key: string, lines: string[], v: Record<string, string> = {}) => out.push({ w, s: fill(pick(t.name + key, lines), { team: t.name, ...v }) });
  const ps = [...t.players].sort((a, b) => b.overall - a.overall);
  const star = ps[0], low = ps[ps.length - 1];
  const rest = ps.length > 1 ? ps.slice(1).reduce((a, p) => a + p.overall, 0) / (ps.length - 1) : star.overall;

  if (ps.length >= 2 && star.overall - rest >= 1.5) add(9, "carry", [
    "{star} is carrying {team} on their back. The other two are along for the ride.",
    "{team} is {star} and two very lucky friends.",
    "Somebody check on {star}: carrying a whole team is heavy work.",
  ], { star: star.name });
  if (ps.length >= 2 && star.overall - low.overall >= 3) add(8, "gap", [
    "{low} might want to watch a few of {star}'s replays before the event.",
    "Between {star} and {low} there's a whole league of difference.",
    "{star} plays AoE. {low}, according to the crowd, plays something like it.",
  ], { star: star.name, low: low.name });
  for (const s of SKILLS) {
    const worst = [...t.players].sort((a, b) => a.sk[s.key] - b.sk[s.key])[0];
    if (worst && t.sk[s.key] - worst.sk[s.key] >= 2.5) add(7, "drag" + s.key, [
      "{p}'s {skill} is the team's best-kept secret. Kept very, very well.",
      "When {team} talks {skill}, {p} goes quiet.",
      "{p} and {skill}: it's complicated.",
    ], { p: worst.name, skill: label(s.key) });
  }
  if (ps.length >= 3 && star.overall - low.overall <= 0.8) add(5, "even", [
    "Three peas in a pod: nobody in {team} stands out, for better or worse.",
    "{team} has no star and no weak link. The crowd can't tell them apart.",
  ]);
  if (t.crowdPlace === t.teams && t.teams > 1) add(8, "last", [
    "The crowd has written {team} off. Perfect setup for an underdog story.",
    "Dead last in the crowd's eyes. {team} has nothing to lose.",
  ]);
  if (t.crowdPlace === 1) add(7, "first", [
    "The crowd's favourites. No pressure, {team}.",
    "Everyone expects {team} to win. Everyone remembers when favourites lose.",
  ]);
  const tw = t.sk.teamwork - t.fieldSk.teamwork;
  if (tw <= -1) add(8, "solo", [
    "Teamwork {tw} below the field: three solo players sharing a lobby.",
    "{team}'s comms, according to the crowd: three people talking at once.",
  ], { tw: Math.abs(tw).toFixed(1) });
  if (t.sk.micro - t.sk.strategy >= 1.2) add(6, "hands", ["All hands, no plan: {team} out-clicks people it hasn't out-thought.", "{team} wins the fights. Which fights, nobody planned."]);
  if (t.sk.strategy - t.sk.micro >= 1.2) add(6, "plan", ["The plan is perfect. The clicking, less so.", "{team} draws great plans and then has to play them."]);
  const tops = SKILLS.filter((s) => t.skillRank[s.key] === 1);
  if (tops.length >= 3) add(7, "tops", ["Top of the field at {n} skills out of 4. Show-offs.", "{team} leads the event in {n} of the 4 skills. The others are taking notes."], { n: String(tops.length) });
  else if (tops.length === 1) add(4, "top1", ["Nobody in the event has better {skill} than {team}, says the crowd."], { skill: label(tops[0].key) });
  return out.sort((a, b) => b.w - a.w).slice(0, n).map((x) => x.s);
}

/** Jabs about a head-to-head (two players, or two teams). */
export function compareJabs(a: { name: string; overall: number; sk: Ratings; team?: string }, b: { name: string; overall: number; sk: Ratings; team?: string }, n = 2): string[] {
  const out: { w: number; s: string }[] = [];
  const seed = [a.name, b.name].sort().join("|");
  const add = (w: number, key: string, lines: string[], v: Record<string, string> = {}) => out.push({ w, s: fill(pick(seed + key, lines), { a: a.name, b: b.name, ...v }) });
  const diffs = SKILLS.map((s) => ({ s, d: a.sk[s.key] - b.sk[s.key] }));
  const aWins = diffs.filter((x) => x.d > 0.05).length, bWins = diffs.filter((x) => x.d < -0.05).length;
  const lead = a.overall >= b.overall ? a : b, trail = lead === a ? b : a;
  const gap = Math.abs(a.overall - b.overall);
  if (a.team && a.team === b.team) add(9, "mates", [
    "Teammates. Only one of them gets the bragging rights in the team chat.",
    "Same team, very different reviews. Awkward at the next team dinner.",
  ]);
  if (aWins === 4 || bWins === 4) add(8, "sweep", [
    "{lead} wins all four. {trail} might want a rematch, off the record.",
    "A clean sweep for {lead}. {trail} will be checking the scoreboard is right.",
  ], { lead: aWins === 4 ? a.name : b.name, trail: aWins === 4 ? b.name : a.name });
  if (gap < 0.2) add(7, "close", ["Too close to call. Settle it in game.", "The crowd can't separate them. Somebody book a 1v1."]);
  else if (gap >= 3) add(8, "mismatch", ["This isn't a comparison, it's a mismatch.", "{trail} is going to need a bigger army."], { trail: trail.name });
  if (aWins === 2 && bWins === 2) add(6, "split", ["Two skills each: a proper clash of styles.", "Even split. One out-thinks, the other out-plays."]);
  const big = [...diffs].sort((p, q) => Math.abs(q.d) - Math.abs(p.d))[0];
  if (Math.abs(big.d) >= 2.5) add(6, "skillgap", [
    "On {skill}, {up} is in a different league ({gap} ahead).",
    "{down} should keep the {skill} conversation short: {up} is {gap} ahead.",
  ], { skill: label(big.s.key), up: big.d > 0 ? a.name : b.name, down: big.d > 0 ? b.name : a.name, gap: Math.abs(big.d).toFixed(1) });
  if (lead.overall >= 9 && gap >= 1) add(5, "elite", ["{lead} is rated like a 2000 Elo player. {trail}, respectfully, isn't.", "{lead} is the crowd's idea of a pro. {trail} is the crowd's idea of a good friend."], { lead: lead.name, trail: trail.name });
  return out.sort((x, y) => y.w - x.w).slice(0, n).map((x) => x.s);
}
