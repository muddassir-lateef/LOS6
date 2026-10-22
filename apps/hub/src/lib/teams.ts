// Team balancing. A 4v4 team plays 2 flanks + 2 pockets, so a team's strength on a
// map type is its best lineup: the best way to put its players into those slots using
// each player's position score. Teams are compared on a weighted mix of open
// (Arabia), closed (Arena, Hideout) and nomad maps, plus a small leadership bonus.
// Auto-balance = snake draft, then simulated annealing over swaps/moves, keeping
// locks, "together", "apart" and shared slots.

export type Rating = {
  user_id: string;
  tg: number | null; solo: number | null; skill: number | null;
  open_flank: number | null; open_flank_n: number | null; open_pocket: number | null; open_pocket_n: number | null;
  closed_flank: number | null; closed_flank_n: number | null; closed_pocket: number | null; closed_pocket_n: number | null;
  open_all: number | null; open_n: number | null; closed_all: number | null; closed_n: number | null;
  nomad: number | null; nomad_n: number | null;
  skill_override: number | null; leadership: number; admin_note: string | null; computed_note: string | null;
  overrides?: Partial<Record<OverrideKey, number>>;
};

/** The numbers an admin can override in the team builder. */
export const OVERRIDE_KEYS = ["tg", "solo", "skill", "open_flank", "open_pocket", "closed_flank", "closed_pocket", "nomad"] as const;
export type OverrideKey = (typeof OVERRIDE_KEYS)[number];
const W_1V1 = 0.4; // same blend as the analysis script

/** A number as used for balancing: the admin's override, else the computed value. */
export function eff(r: Rating | undefined | null, k: OverrideKey): number | null {
  if (!r) return null;
  const o = r.overrides?.[k];
  if (o != null) return o;
  if (k === "skill") {
    if (r.skill_override != null) return r.skill_override; // older overrides
    // TG or 1v1 edited: blend again like the analysis does
    if (r.overrides?.tg != null || r.overrides?.solo != null) {
      const tg = eff(r, "tg"), solo = eff(r, "solo");
      return tg == null ? r.skill : solo == null ? tg : Math.round((1 - W_1V1) * tg + W_1V1 * solo);
    }
  }
  return (r[k] as number | null) ?? null;
}

export type Settings = {
  teamCount: number;
  teamSize: number;
  weights: { open: number; closed: number; nomad: number }; // map mix, any scale
  leaderPoints: number;   // rating points a shotcaller is worth to a team (helpful = half)
  needLeader: boolean;    // every team should have at least one leader
};
export const DEFAULT_SETTINGS: Settings = { teamCount: 5, teamSize: 4, weights: { open: 2, closed: 2, nomad: 1 }, leaderPoints: 40, needLeader: true };

export type TeamMeta = { name: string; color: string };
export type Draft = {
  teams: TeamMeta[];
  members: Record<string, number>; // user_id -> team index; missing = bench
  locks: string[];
  together: [string, string][];
  apart: [string, string][];
  shared: [string, string][];       // two people sharing one slot
  settings: Settings;
};
export const TEAM_COLORS = ["#2f6fd6", "#d63a37", "#2f8f4e", "#8a4fd6", "#e08a1f", "#1f9fb0", "#b0386b", "#6b7280"];
export const emptyDraft = (settings = DEFAULT_SETTINGS): Draft => ({
  teams: Array.from({ length: settings.teamCount }, (_, i) => ({ name: `Team ${String.fromCharCode(65 + i)}`, color: TEAM_COLORS[i % TEAM_COLORS.length] })),
  members: {}, locks: [], together: [], apart: [], shared: [], settings,
});

/** A slot: one player, or two sharing it (their numbers averaged). */
export type Unit = { ids: string[]; skill: number; of: number; op: number; cf: number; cp: number; nomad: number; lead: number };

export const skillOf = (r?: Rating | null, fallback = 1400) => eff(r, "skill") ?? eff(r, "tg") ?? fallback;

/** Position score with sensible fallbacks: missing -> that map type overall -> skill. */
function scores(r: Rating | undefined) {
  const s = skillOf(r);
  // a changed skill shifts the computed position scores by the same amount
  const se = eff(r, "skill");
  const shift = r?.skill != null && se != null ? se - r.skill : 0;
  const open = (r?.open_all ?? r?.skill ?? s) + shift, closed = (r?.closed_all ?? r?.skill ?? s) + shift;
  const f = (k: OverrideKey, d: number) => r?.overrides?.[k] ?? (r?.[k] != null ? (r[k] as number) + shift : d);
  return { skill: s, of: f("open_flank", open), op: f("open_pocket", open), cf: f("closed_flank", closed), cp: f("closed_pocket", closed), nomad: f("nomad", s), lead: r?.leadership ?? 0 };
}

export function buildUnits(ids: string[], ratings: Record<string, Rating>, shared: [string, string][]): Unit[] {
  const used = new Set<string>();
  const units: Unit[] = [];
  for (const [a, b] of shared) {
    if (!ids.includes(a) || !ids.includes(b) || used.has(a) || used.has(b)) continue;
    used.add(a).add(b);
    const x = scores(ratings[a]), y = scores(ratings[b]);
    const avg = (k: keyof typeof x) => Math.round((x[k] + y[k]) / 2);
    units.push({ ids: [a, b], skill: avg("skill"), of: avg("of"), op: avg("op"), cf: avg("cf"), cp: avg("cp"), nomad: avg("nomad"), lead: Math.max(x.lead, y.lead) });
  }
  for (const id of ids) if (!used.has(id)) units.push({ ids: [id], ...scores(ratings[id]) });
  return units;
}

export type Slot = { ids: string[]; role: "flank" | "pocket"; score: number };
export type Lineup = { value: number; slots: Slot[] };

/**
 * Best 2-flank / 2-pocket split for a team on one map type: tries every pair as the
 * flanks (6 ways for 4 players) and keeps the highest total. Value = the average of
 * the four slot scores. A short team fills 2 flanks first, the rest pocket.
 */
function lineup(us: Unit[], flank: (u: Unit) => number, pocket: (u: Unit) => number): Lineup {
  const n = us.length;
  if (n === 0) return { value: 0, slots: [] };
  const nf = Math.min(2, n);
  let best = -Infinity, flankIdx: number[] = [];
  const pick = (start: number, chosen: number[]) => {
    if (chosen.length === nf) {
      const v = us.reduce((a, u, k) => a + (chosen.includes(k) ? flank(u) : pocket(u)), 0);
      if (v > best) { best = v; flankIdx = chosen.slice(); }
      return;
    }
    for (let k = start; k < n; k++) pick(k + 1, [...chosen, k]);
  };
  pick(0, []);
  const slots: Slot[] = us.map((u, k) => (flankIdx.includes(k) ? { ids: u.ids, role: "flank", score: flank(u) } : { ids: u.ids, role: "pocket", score: pocket(u) }));
  return { value: best / n, slots: slots.sort((a, b) => (a.role === b.role ? b.score - a.score : a.role === "flank" ? -1 : 1)) };
}

export type TeamStats = {
  strength: number; base: number; open: number; closed: number; nomad: number; avgSkill: number;
  leaders: number; leadBonus: number; leadLevels: number[];
  openLineup: Lineup; closedLineup: Lineup; nomadScores: { ids: string[]; score: number }[];
  openFlanks: string[][]; closedFlanks: string[][]; size: number;
};

export function teamStats(us: Unit[], s: Settings): TeamStats {
  const open = lineup(us, (u) => u.of, (u) => u.op);
  const closed = lineup(us, (u) => u.cf, (u) => u.cp);
  const nomad = us.length ? us.reduce((a, u) => a + u.nomad, 0) / us.length : 0;
  const w = s.weights, total = w.open + w.closed + w.nomad || 1;
  // leadership: best leader counts fully, the next one half, then nothing
  const leads = us.map((u) => u.lead).filter(Boolean).sort((a, b) => b - a);
  const leadBonus = ((leads[0] ?? 0) + (leads[1] ?? 0) * 0.5) * (s.leaderPoints / 2);
  const base = (open.value * w.open + closed.value * w.closed + nomad * w.nomad) / total;
  return {
    strength: base + leadBonus, base, open: open.value, closed: closed.value, nomad,
    avgSkill: us.length ? us.reduce((a, u) => a + u.skill, 0) / us.length : 0,
    leaders: leads.length, leadBonus, leadLevels: leads,
    openLineup: open, closedLineup: closed, nomadScores: us.map((u) => ({ ids: u.ids, score: u.nomad })).sort((a, b) => b.score - a.score),
    openFlanks: open.slots.filter((x) => x.role === "flank").map((x) => x.ids),
    closedFlanks: closed.slots.filter((x) => x.role === "flank").map((x) => x.ids),
    size: us.length,
  };
}

type Ctx = { units: Unit[]; locks: Map<number, number>; together: [number, number][]; apart: [number, number][]; s: Settings; leadersAvailable: number };

function cost(assign: number[], c: Ctx): number {
  const teams: Unit[][] = Array.from({ length: c.s.teamCount }, () => []);
  assign.forEach((t, i) => t >= 0 && teams[t].push(c.units[i]));
  const st = teams.map((t) => teamStats(t, c.s).strength);
  const mean = st.reduce((a, b) => a + b, 0) / st.length;
  let v = Math.sqrt(st.reduce((a, b) => a + (b - mean) ** 2, 0) / st.length) + (Math.max(...st) - Math.min(...st)) * 0.5;
  for (const [a, b] of c.together) if (assign[a] !== assign[b]) v += 1000;
  for (const [a, b] of c.apart) if (assign[a] === assign[b] && assign[a] >= 0) v += 1000;
  if (c.s.needLeader && c.leadersAvailable >= c.s.teamCount) {
    for (const t of teams) if (!t.some((u) => u.lead > 0)) v += 150;
  }
  return v;
}

/** Fill teams to teamSize. Returns the new members map (user_id -> team). */
export function autoBalance(draft: Draft, ids: string[], ratings: Record<string, Rating>, iterations = 30000): Record<string, number> {
  const s = draft.settings;
  const units = buildUnits(ids, ratings, draft.shared);
  const idx = (id: string) => units.findIndex((u) => u.ids.includes(id));
  const locks = new Map<number, number>();
  for (const id of draft.locks) if (draft.members[id] != null && idx(id) >= 0) locks.set(idx(id), draft.members[id]);
  const pairs = (list: [string, string][]) => list.map(([a, b]) => [idx(a), idx(b)] as [number, number]).filter(([a, b]) => a >= 0 && b >= 0 && a !== b);
  const ctx: Ctx = { units, locks, together: pairs(draft.together), apart: pairs(draft.apart), s, leadersAvailable: units.filter((u) => u.lead > 0).length };

  // capacity per team in units (a shared slot is one unit)
  const cap = Array(s.teamCount).fill(s.teamSize);
  const assign = Array(units.length).fill(-1);
  for (const [u, t] of locks) if (t < s.teamCount && cap[t] > 0) { assign[u] = t; cap[t]--; }
  // snake draft the rest by skill (strongest first), with a little randomness
  const free = units.map((_, i) => i).filter((i) => assign[i] < 0).sort((a, b) => units[b].skill + Math.random() * 30 - (units[a].skill + Math.random() * 30));
  let t = 0, dir = 1;
  for (const u of free) {
    let tries = 0;
    while (cap[t] <= 0 && tries++ < s.teamCount * 2) { t += dir; if (t >= s.teamCount || t < 0) { dir = -dir; t += dir; } }
    if (cap[t] <= 0) break; // everyone else goes to the bench
    assign[u] = t; cap[t]--;
    t += dir;
    if (t >= s.teamCount || t < 0) { dir = -dir; t += dir; }
  }

  // anneal: swap two units between teams, or move one into a team with space / to the bench
  const movable = units.map((_, i) => i).filter((i) => !locks.has(i));
  let cur = cost(assign, ctx), best = cur, bestA = assign.slice();
  let temp = 60;
  for (let it = 0; it < iterations && movable.length > 1; it++) {
    const a = movable[(Math.random() * movable.length) | 0];
    const b = movable[(Math.random() * movable.length) | 0];
    if (a === b || assign[a] === assign[b]) continue;
    [assign[a], assign[b]] = [assign[b], assign[a]];
    const next = cost(assign, ctx);
    if (next <= cur || Math.random() < Math.exp((cur - next) / temp)) {
      cur = next;
      if (cur < best) { best = cur; bestA = assign.slice(); }
    } else [assign[a], assign[b]] = [assign[b], assign[a]];
    temp = Math.max(0.5, temp * 0.9997);
  }
  const out: Record<string, number> = {};
  bestA.forEach((tm, i) => { if (tm >= 0) for (const id of units[i].ids) out[id] = tm; });
  return out;
}

/** Stats for every team in a draft, plus warnings. */
export function evaluate(draft: Draft, ids: string[], ratings: Record<string, Rating>) {
  const units = buildUnits(ids, ratings, draft.shared);
  const teams: Unit[][] = draft.teams.map(() => []);
  const bench: Unit[] = [];
  for (const u of units) {
    const t = draft.members[u.ids[0]];
    if (t != null && t < teams.length) teams[t].push(u);
    else bench.push(u);
  }
  const stats = teams.map((t) => teamStats(t, draft.settings));
  const str = stats.filter((x) => x.size).map((x) => x.strength);
  const mean = str.length ? str.reduce((a, b) => a + b, 0) / str.length : 0;
  const spread = str.length ? Math.max(...str) - Math.min(...str) : 0;
  const leadersAvailable = units.filter((u) => u.lead > 0).length;
  const warnings = teams.map((t, i) => {
    const w: string[] = [];
    const s = stats[i];
    if (s.size < draft.settings.teamSize) w.push(`${draft.settings.teamSize - s.size} empty slot${draft.settings.teamSize - s.size === 1 ? "" : "s"}`);
    if (s.size > draft.settings.teamSize) w.push(`${s.size - draft.settings.teamSize} too many`);
    if (draft.settings.needLeader && leadersAvailable > 0 && s.size && !t.some((u) => u.lead > 0)) w.push("no leader");
    if (s.size && Math.abs(s.strength - mean) > 40) w.push(`${s.strength > mean ? "+" : "−"}${Math.round(Math.abs(s.strength - mean))} vs average`);
    return w;
  });
  const broken = [
    ...draft.together.filter(([a, b]) => draft.members[a] !== draft.members[b]).map(([a, b]) => ({ kind: "together" as const, a, b })),
    ...draft.apart.filter(([a, b]) => draft.members[a] != null && draft.members[a] === draft.members[b]).map(([a, b]) => ({ kind: "apart" as const, a, b })),
  ];
  return { teams, bench, stats, mean, spread, warnings, broken, units };
}

/** green / amber / red for the spread between the strongest and weakest team. */
export const spreadLevel = (spread: number) => (spread <= 30 ? "ok" : spread <= 70 ? "warn" : "bad");
