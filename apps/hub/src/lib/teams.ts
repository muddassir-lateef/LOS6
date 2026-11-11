// Team builder: the admins sort players into tiers by hand (S strongest, then A, B,
// C, with an order inside each tier) and drag them into teams. Each player gets a
// strength value from both: the tier sets the base (C 10, then each tier up adds its
// gap, by default 10: B 20, A 30, S 40) and the place inside the tier moves it up or
// down by up to half that tier's spread (by default 8: A1 = 34 ... last A = 26), so a team's total reflects who exactly
// is in it, not just how many of each tier.

export const TIERS = ["S", "A", "B", "C"] as const;
export type Tier = (typeof TIERS)[number];
const C_BASE = 10;

/** One player's row in player_ratings (only the tier part is used now). */
export type TierRow = { user_id: string; tier: Tier | null; tier_order: number | null };

export type Settings = {
  teamCount: number;
  teamSize: number;
  gaps: { S: number; A: number; B: number }; // value from the tier below up to this one (S over A, A over B, B over C)
  spreads: Record<Tier, number>; // per tier: value gap between its best and worst player (0 = order inside doesn't matter)
};
export const DEFAULT_SETTINGS: Settings = { teamCount: 5, teamSize: 3, gaps: { S: 10, A: 10, B: 10 }, spreads: { S: 8, A: 8, B: 8, C: 8 } };

/** Settings from a saved draft or the browser, filled in with defaults (older drafts had one rankWeight for every tier). */
export function normSettings(raw: any): Settings {
  const r = raw ?? {};
  const old = typeof r.rankWeight === "number" ? r.rankWeight : null;
  const spreads = old == null ? DEFAULT_SETTINGS.spreads : { S: old, A: old, B: old, C: old };
  return {
    teamCount: r.teamCount ?? DEFAULT_SETTINGS.teamCount,
    teamSize: r.teamSize ?? DEFAULT_SETTINGS.teamSize,
    gaps: { ...DEFAULT_SETTINGS.gaps, ...r.gaps },
    spreads: { ...spreads, ...r.spreads },
  };
}

/** Tier pairs where the best of the lower tier reaches the worst of the tier above. */
export function overlaps(settings: Settings): [Tier, Tier][] {
  const base = tierBase(settings.gaps), sp = settings.spreads;
  const out: [Tier, Tier][] = [];
  for (let i = 0; i < TIERS.length - 1; i++) {
    const hi = TIERS[i], lo = TIERS[i + 1];
    if (base[lo] + sp[lo] / 2 >= base[hi] - sp[hi] / 2) out.push([hi, lo]);
  }
  return out;
}

/** Base value of each tier: C 10, then each tier up adds its gap. */
export function tierBase(gaps: Settings["gaps"]): Record<Tier, number> {
  const B = C_BASE + gaps.B, A = B + gaps.A;
  return { S: A + gaps.S, A, B, C: C_BASE };
}

export type TeamMeta = { name: string; color: string };
export type Draft = {
  teams: TeamMeta[];
  members: Record<string, number>; // user_id -> team index; missing = bench
  locks: string[];                  // pinned: auto-balance leaves them where they are
  settings: Settings;
};
export const TEAM_COLORS = ["#2f6fd6", "#d63a37", "#2f8f4e", "#8a4fd6", "#e08a1f", "#1f9fb0", "#b0386b", "#6b7280"];
export const teamMeta = (i: number): TeamMeta => ({ name: `Team ${String.fromCharCode(65 + i)}`, color: TEAM_COLORS[i % TEAM_COLORS.length] });
export const emptyDraft = (settings = DEFAULT_SETTINGS): Draft => ({
  teams: Array.from({ length: settings.teamCount }, (_, i) => teamMeta(i)),
  members: {}, locks: [], settings,
});

/** Players of each tier in their order (1st = best), plus the unranked ones. */
export function tierLists(ids: string[], rows: Record<string, TierRow>) {
  const lists = { S: [] as string[], A: [] as string[], B: [] as string[], C: [] as string[], none: [] as string[] };
  for (const id of ids) {
    const t = rows[id]?.tier;
    (t ? lists[t] : lists.none).push(id);
  }
  for (const t of TIERS) lists[t].sort((a, b) => (rows[a]?.tier_order ?? 999) - (rows[b]?.tier_order ?? 999));
  return lists;
}

/** "A2" style label: tier + place inside the tier. */
export type Place = { tier: Tier; n: number };
export function places(lists: ReturnType<typeof tierLists>): Record<string, Place> {
  const out: Record<string, Place> = {};
  for (const t of TIERS) lists[t].forEach((id, i) => (out[id] = { tier: t, n: i + 1 }));
  return out;
}

/** Strength value per ranked player: tier base ± their place inside the tier. */
export function values(lists: ReturnType<typeof tierLists>, settings: Settings): Record<string, number> {
  const out: Record<string, number> = {};
  const base = tierBase(settings.gaps);
  for (const t of TIERS) {
    const l = lists[t], w = settings.spreads[t];
    l.forEach((id, i) => (out[id] = base[t] + (l.length > 1 ? w / 2 - (w * i) / (l.length - 1) : 0)));
  }
  return out;
}
export const fmt = (v: number) => (Math.round(v * 10) / 10).toString();

export type TeamStats = { size: number; power: number; count: Record<Tier, number>; unranked: number; members: string[] };

export function teamStats(draft: Draft, ids: string[], place: Record<string, Place>, value: Record<string, number>): TeamStats[] {
  return draft.teams.map((_, i) => {
    const members = ids.filter((id) => draft.members[id] === i)
      .sort((a, b) => sortKey(place[a]) - sortKey(place[b]));
    const count = { S: 0, A: 0, B: 0, C: 0 };
    let power = 0, unranked = 0;
    for (const id of members) {
      const p = place[id];
      if (p) { count[p.tier]++; power += value[id]; } else unranked++;
    }
    return { size: members.length, power, count, unranked, members };
  });
}
const sortKey = (p?: Place) => (p ? TIERS.indexOf(p.tier) * 1000 + p.n : 9999);

/** Strength range across the teams that have players. */
export function spread(stats: TeamStats[]) {
  const pw = stats.filter((s) => s.size).map((s) => s.power);
  return pw.length ? Math.max(...pw) - Math.min(...pw) : 0;
}

/**
 * Split the ranked players into teams as evenly as possible. Pinned players stay
 * where they are; the free slots go to the best remaining players (S1, ..., then A,
 * B, C) and the rest stay on the bench as subs. Even first means the same number of
 * each tier per team where possible, then the closest total strengths. Many random
 * starts, each improved by swapping players between teams until no swap helps.
 */
export function autoBalance(draft: Draft, ids: string[], lists: ReturnType<typeof tierLists>, value: Record<string, number>): Record<string, number> {
  const { teamCount: n, teamSize: size } = draft.settings;
  const tierOf: Record<string, Tier> = {};
  for (const t of TIERS) for (const id of lists[t]) tierOf[id] = t;
  // pinned players, and unranked ones you placed by hand, keep their spot
  const locked = ids.filter((id) => (draft.locks.includes(id) || !tierOf[id]) && draft.members[id] != null && draft.members[id] < n);
  const free = Array.from({ length: n }, (_, i) => size - locked.filter((id) => draft.members[id] === i).length);
  const pool = TIERS.flatMap((t) => lists[t]).filter((id) => !locked.includes(id))
    .slice(0, free.reduce((a, f) => a + Math.max(0, f), 0));

  const cost = (team: Record<string, number>) => {
    const pw = Array(n).fill(0), cnt = TIERS.map(() => Array(n).fill(0));
    for (const [id, t] of Object.entries(team)) {
      if (!tierOf[id]) continue;
      pw[t] += value[id];
      cnt[TIERS.indexOf(tierOf[id])][t]++;
    }
    const tierGap = cnt.reduce((a, c) => a + Math.max(...c) - Math.min(...c), 0);
    const mean = pw.reduce((a, v) => a + v, 0) / n;
    return 1000 * tierGap + (Math.max(...pw) - Math.min(...pw)) + 0.01 * pw.reduce((a, v) => a + (v - mean) ** 2, 0);
  };

  let best: Record<string, number> = {}, bestCost = Infinity;
  for (let start = 0; start < 200; start++) {
    // random start that respects each team's free slots
    const slots = free.flatMap((f, i) => Array(Math.max(0, f)).fill(i));
    for (let k = slots.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [slots[k], slots[j]] = [slots[j], slots[k]]; }
    const team: Record<string, number> = {};
    for (const id of locked) team[id] = draft.members[id];
    pool.forEach((id, k) => (team[id] = slots[k]));
    let c = cost(team);
    for (let improved = true; improved; ) {
      improved = false;
      for (let x = 0; x < pool.length; x++) for (let y = x + 1; y < pool.length; y++) {
        const a = pool[x], b = pool[y];
        if (team[a] === team[b]) continue;
        [team[a], team[b]] = [team[b], team[a]];
        const c2 = cost(team);
        if (c2 < c - 1e-9) { c = c2; improved = true; } else [team[a], team[b]] = [team[b], team[a]];
      }
    }
    if (c < bestCost) { bestCost = c; best = { ...team }; }
  }
  return best;
}
