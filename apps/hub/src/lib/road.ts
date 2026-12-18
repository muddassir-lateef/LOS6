// Road to the Grand Final: every way the rest of the round robin can still go, and what it means for
// each team. The group stage is a full round robin of Bo3 sets; the top FINALISTS play the Grand Final.
// Points per set: 2–0 win 3, 2–1 win 2, a loss 0 (lib/series standings, same tie-breaks).
//
// Each set still to play can end four ways. With every game a coin flip, 2–0, 2–1, 1–2 and 0–2 are
// equally likely (a set already under way starts from its score: 1–0 up is 2–0 half the time).
// When there are few enough sets left (up to EXACT_MAX ways), every way is counted, so "into the Grand
// Final" and "out" are certain. Earlier, a fixed sample of SAMPLES ways gives the chances, and only
// point bounds (no team can catch up any more) make a claim certain.

import { FINALISTS, sideTeam, type Series } from "./series";

export const EXACT_MAX = 70_000;
const HISTORY_EXACT_MAX = 4_096;
const SAMPLES = 12_000;
const HISTORY_SAMPLES = 1_500;
/** how many of the next sets get a "what's at stake" */
const STAKES = 4;

type Score = [number, number];
const BO3: Score[] = [[2, 0], [2, 1], [1, 2], [0, 2]];
/** Points a side gets for a set score: 2–0 3, 2–1 2, a loss (1–2 or 0–2) 0. */
export const setPoints = (mine: number, theirs: number) => (mine > theirs ? (theirs ? 2 : 3) : 0);

/** How likely each final score is from the score now (each game a coin flip). */
export function outcomeOdds(a: number, b: number, need = 2): { score: Score; p: number }[] {
  const out = new Map<string, number>();
  const walk = (x: number, y: number, p: number) => {
    if (x >= need || y >= need) { const k = `${x}-${y}`; out.set(k, (out.get(k) ?? 0) + p); return; }
    walk(x + 1, y, p / 2); walk(x, y + 1, p / 2);
  };
  walk(Math.min(a, need), Math.min(b, need), 1);
  return BO3.filter(([x, y]) => out.has(`${x}-${y}`)).map((score) => ({ score, p: out.get(`${score[0]}-${score[1]}`)! }));
}

/** beat[x * n + y] = 1: x beat y in a finished set */
type Base = { points: number[]; gw: number[]; gl: number[]; beat: number[] };
type Left = { s: Series; a: number; b: number; odds: { score: Score; p: number }[] };

function baseOf(done: Series[], n: number): Base {
  const b: Base = { points: Array(n).fill(0), gw: Array(n).fill(0), gl: Array(n).fill(0), beat: Array(n * n).fill(0) };
  for (const s of done) {
    const ta = s.team_a!, tb = s.team_b!;
    if (ta >= n || tb >= n) continue;
    b.gw[ta] += s.score_a; b.gl[ta] += s.score_b; b.gw[tb] += s.score_b; b.gl[tb] += s.score_a;
    b.points[ta] += setPoints(s.score_a, s.score_b); b.points[tb] += setPoints(s.score_b, s.score_a);
    if (s.score_a > s.score_b) b.beat[ta * n + tb] = 1; else if (s.score_b > s.score_a) b.beat[tb * n + ta] = 1;
  }
  return b;
}

/** The table's rules (same tie-breaks as lib/series standings): < 0 when x is above y, 0 when level on all of them. */
function rulesOf(pts: number[], gw: number[], gl: number[], beat: number[]) {
  const n = pts.length;
  const count = new Map<number, number>();
  for (const p of pts) count.set(p, (count.get(p) ?? 0) + 1);
  return (x: number, y: number) =>
    pts[y] - pts[x] ||
    (count.get(pts[x]) === 2 ? (beat[y * n + x] ? 1 : beat[x * n + y] ? -1 : 0) : 0) ||
    (gw[y] - gl[y]) - (gw[x] - gl[x]) || gw[y] - gw[x];
}
/** The order of a table: team numbers, 1st first (teams level on everything by number, only to have an order). */
function order(pts: number[], gw: number[], gl: number[], beat: number[]): number[] {
  const rules = rulesOf(pts, gw, gl, beat);
  return Array.from({ length: pts.length }, (_, i) => i).sort((x, y) => rules(x, y) || x - y);
}
/**
 * Each team's share of the Grand Final places in one way things can go: 1 in, 0 out, and for teams level on
 * everything across the cut an even share (a one-game decider would settle it: a coin flip to the numbers).
 */
function shares(o: number[], pts: number[], gw: number[], gl: number[], beat: number[]): Map<number, number> {
  const rules = rulesOf(pts, gw, gl, beat);
  const out = new Map<number, number>();
  let i = 0;
  while (i < o.length) {
    let j = i + 1;
    while (j < o.length && rules(o[i], o[j]) === 0) j++;
    const slots = Math.max(0, Math.min(j, FINALISTS) - i); // places this level group covers
    for (let k = i; k < j; k++) if (slots) out.set(o[k], slots / (j - i));
    i = j;
  }
  return out;
}

/** mulberry32: the same sample every time for the same results, so the numbers don't flicker. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

/** Runs every way (or a sample of ways) the sets left can go: calls `visit` with each outcome pick and its weight. */
function scenarios(left: Left[], visit: (pick: number[], w: number) => void, samples: number, seed: number, exactMax = EXACT_MAX) {
  const total = left.reduce((a, l) => a * l.odds.length, 1);
  const pick = Array(left.length).fill(0);
  if (total <= exactMax) {
    const go = (k: number, w: number) => {
      if (k === left.length) { visit(pick, w); return; }
      left[k].odds.forEach((o, i) => { pick[k] = i; go(k + 1, w * o.p); });
    };
    go(0, 1);
    return { exact: true, count: total };
  }
  const r = rng(seed);
  for (let n = 0; n < samples; n++) {
    left.forEach((l, k) => { let u = r(), i = 0; while (i < l.odds.length - 1 && u >= l.odds[i].p) { u -= l.odds[i].p; i++; } pick[k] = i; });
    visit(pick, 1 / samples);
  }
  return { exact: false, count: samples };
}

export type OutcomeEffect = {
  score: Score;
  p: number;
  /** each team's chance of the Grand Final if the set ends this way */
  chance: number[];
  /** teams this result sends into the Grand Final / knocks out (that weren't already) */
  clinch: number[];
  out: number[];
};
export type Stake = { series: Series; a: number; b: number; outcomes: OutcomeEffect[]; live: boolean };

export type RoadTeam = {
  team: number;
  rank: number;
  points: number;
  played: number;
  wins: number;
  losses: number;
  left: number;
  /** the most points it can still reach */
  maxPoints: number;
  chance: number;
  status: "in" | "out" | "race";
  /** best and worst place still possible (1 = top) */
  best: number;
  worst: number;
  /** its next set and its chances after each result */
  next: { series: Series; vs: number; ifWin: number; ifLose: number; byScore: { score: Score; chance: number }[] } | null;
  /** its chance if it wins every set it has left (null: none left) */
  winOut: number | null;
  /** the result elsewhere that helps it most (when it wins out; or, with no sets left, at all) */
  help: { series: Series; winner: number; loser: number; chance: number } | null;
  /** with no sets left: the scores of one set still to play that put it in / knock it out */
  waits: { series: Series; a: number; b: number; in: Score[]; out: Score[] } | null;
  /** its chance after each finished set, oldest first (the last is now) */
  history: number[];
  /**
   * The clinch number: this many more set wins (any score, of the `left` it has) put it in the Grand
   * Final whatever else happens. null: its own results can't make sure (it needs help), or it's in/out.
   */
  clinch: number | null;
};

export type Road = {
  teams: RoadTeam[];
  /** group sets still to play (the one on air counts) */
  left: number;
  played: number;
  exact: boolean;
  /** ways counted (exact) or sampled */
  ways: number;
  /** the next group set (the one on air first) and what each result does */
  stake: Stake | null;
  /** the same for the next few sets (stakes[0] is stake) */
  stakes: Stake[];
  /** the finished sets in running order: history[k] is each team's chance after historyCodes[k] */
  historyCodes: string[];
  /** the group stage is over */
  done: boolean;
};

const EPS = 1e-9;

/** Chances only (for the history line): each team's chance of the top FINALISTS from these results. */
function chancesOnly(done: Series[], left: Left[], n: number, samples: number, seed: number) {
  const b = baseOf(done, n);
  const q = Array(n).fill(0);
  const pts = Array(n).fill(0), gw = Array(n).fill(0), gl = Array(n).fill(0);
  scenarios(left, (pick, w) => {
    for (let t = 0; t < n; t++) { pts[t] = b.points[t]; gw[t] = b.gw[t]; gl[t] = b.gl[t]; }
    const beat = b.beat.slice();
    left.forEach((l, k) => {
      const [sa, sb] = l.odds[pick[k]].score;
      pts[l.a] += setPoints(sa, sb); pts[l.b] += setPoints(sb, sa);
      gw[l.a] += sa; gl[l.a] += sb; gw[l.b] += sb; gl[l.b] += sa;
      if (sa > sb) beat[l.a * n + l.b] = 1; else beat[l.b * n + l.a] = 1;
    });
    const o = order(pts, gw, gl, beat);
    for (const [t, sh] of shares(o, pts, gw, gl, beat)) q[t] += w * sh;
  }, samples, seed, HISTORY_EXACT_MAX);
  return q;
}

/** The whole road: chances, what each team needs, what the next set decides. */
export function road(all: Series[], teamCount: number): Road {
  const n = teamCount;
  const group = all.filter((s) => s.stage === "group").map((s) => ({ ...s, team_a: sideTeam(s, "a", all, n), team_b: sideTeam(s, "b", all, n) }));
  const known = (s: Series) => s.team_a !== null && s.team_b !== null && s.team_a < n && s.team_b < n;
  const done = group.filter((s) => s.status === "done" && known(s) && s.score_a !== s.score_b);
  const pending = group.filter((s) => s.status !== "done" && known(s))
    .sort((x, y) => (x.status === "live" ? -1 : 0) - (y.status === "live" ? -1 : 0) || x.position - y.position);
  const left: Left[] = pending.map((s) => ({ s, a: s.team_a!, b: s.team_b!, odds: outcomeOdds(s.score_a, s.score_b, Math.floor(s.best_of / 2) + 1) }));
  const base = baseOf(done, n);
  const seed = hash(JSON.stringify([done.map((s) => [s.id, s.score_a, s.score_b]), left.map((l) => [l.s.id, l.s.score_a, l.s.score_b])]));

  // accumulators
  const q = Array(n).fill(0);                       // chance of the top FINALISTS
  const best = Array(n).fill(n), worst = Array(n).fill(1);
  const byOut = left.map((l) => l.odds.map(() => ({ w: 0, q: Array(n).fill(0) }))); // per set, per result
  const wo = Array.from({ length: n }, () => ({ w: 0, q: 0 }));                       // when t wins out
  const woHelp = Array.from({ length: n }, () => left.map(() => [{ w: 0, q: 0 }, { w: 0, q: 0 }])); // ... and set k's winner is a (0) / b (1)
  const setsOf = Array.from({ length: n }, (_, t) => left.map((l, k) => (l.a === t || l.b === t ? k : -1)).filter((k) => k >= 0));
  // outAt[t][w]: some way with exactly w more set wins for t leaves it out of the top FINALISTS
  const outAt = setsOf.map((ks) => Array(ks.length + 1).fill(false));

  const pts = Array(n).fill(0), gw = Array(n).fill(0), gl = Array(n).fill(0);
  const run = scenarios(left, (pick, w) => {
    for (let t = 0; t < n; t++) { pts[t] = base.points[t]; gw[t] = base.gw[t]; gl[t] = base.gl[t]; }
    const beat = base.beat.slice();
    left.forEach((l, k) => {
      const [sa, sb] = l.odds[pick[k]].score;
      pts[l.a] += setPoints(sa, sb); pts[l.b] += setPoints(sb, sa);
      gw[l.a] += sa; gl[l.a] += sb; gw[l.b] += sb; gl[l.b] += sa;
      if (sa > sb) beat[l.a * n + l.b] = 1; else beat[l.b * n + l.a] = 1;
    });
    const o = order(pts, gw, gl, beat);
    const share = shares(o, pts, gw, gl, beat);
    // "in" for the clinch numbers only when sure: a place that needs a decider isn't
    const top = new Set([...share].filter(([, sh]) => sh >= 1 - EPS).map(([t]) => t));
    o.forEach((t, r) => { best[t] = Math.min(best[t], r + 1); worst[t] = Math.max(worst[t], r + 1); });
    for (const [t, sh] of share) q[t] += w * sh;
    left.forEach((_, k) => { const acc = byOut[k][pick[k]]; acc.w += w; for (const [t, sh] of share) acc.q[t] += w * sh; });
    for (let t = 0; t < n; t++) {
      const wins = setsOf[t].filter((k) => { const [sa, sb] = left[k].odds[pick[k]].score; return left[k].a === t ? sa > sb : sb > sa; }).length;
      if (!top.has(t)) outAt[t][wins] = true;
      const won = wins === setsOf[t].length;
      if (!won) continue;
      wo[t].w += w; wo[t].q += w * (share.get(t) ?? 0);
      left.forEach((l, k) => {
        if (l.a === t || l.b === t) return;
        const [sa, sb] = l.odds[pick[k]].score;
        const h = woHelp[t][k][sa > sb ? 0 : 1];
        h.w += w; h.q += w * (share.get(t) ?? 0);
      });
    }
  }, SAMPLES, seed);

  // point bounds make a claim certain even from a sample
  const leftOf = (t: number) => setsOf[t].length;
  const maxPts = Array.from({ length: n }, (_, t) => base.points[t] + 3 * leftOf(t));
  const minPts = Array.from({ length: n }, (_, t) => base.points[t] + left.filter((l) => (l.a === t || l.b === t)).reduce((a, l) => {
    // a set under way guarantees nothing now (a loss is 0 however close), so this is the points already banked
    const mine = l.odds.map((o) => (l.a === t ? setPoints(o.score[0], o.score[1]) : setPoints(o.score[1], o.score[0])));
    return a + Math.min(...mine);
  }, 0));
  const surelyIn = (t: number) => Array.from({ length: n }, (_, u) => u).filter((u) => u !== t && maxPts[u] >= minPts[t]).length < FINALISTS;
  const surelyOut = (t: number) => Array.from({ length: n }, (_, u) => u).filter((u) => u !== t && minPts[u] > maxPts[t]).length >= FINALISTS;

  const now = order(base.points, base.gw, base.gl, base.beat);
  const rec = (t: number) => {
    let w = 0, l = 0;
    for (const s of done) if (s.team_a === t || s.team_b === t) { const mine = s.team_a === t ? s.score_a > s.score_b : s.score_b > s.score_a; if (mine) w++; else l++; }
    return { w, l };
  };
  const cond = (k: number, pickIdx: (i: number) => boolean, t: number) => {
    let w = 0, qq = 0;
    byOut[k].forEach((acc, i) => { if (pickIdx(i)) { w += acc.w; qq += acc.q[t]; } });
    return w > EPS ? qq / w : NaN;
  };

  // the chance after each finished set, oldest first (finished sets in running order)
  const history = Array.from({ length: n }, () => [] as number[]);
  const doneOrder = [...done].sort((a, b) => a.position - b.position);
  const leftAt = (k: number): Left[] => [
    ...doneOrder.slice(k).map((s) => ({ s, a: s.team_a!, b: s.team_b!, odds: outcomeOdds(0, 0) })),
    ...left,
  ];
  for (let k = 0; k < doneOrder.length; k++) {
    const c = chancesOnly(doneOrder.slice(0, k), leftAt(k), n, HISTORY_SAMPLES, seed + k);
    c.forEach((v, t) => history[t].push(v));
  }

  const teams: RoadTeam[] = Array.from({ length: n }, (_, t) => {
    const ks = setsOf[t];
    const k0 = ks[0];
    let next: RoadTeam["next"] = null;
    if (k0 !== undefined) {
      const l = left[k0];
      const isA = l.a === t;
      const won = (i: number) => { const [sa, sb] = l.odds[i].score; return isA ? sa > sb : sb > sa; };
      next = {
        series: l.s, vs: isA ? l.b : l.a, ifWin: cond(k0, won, t), ifLose: cond(k0, (i) => !won(i), t),
        byScore: l.odds.map((o, i) => ({ score: (isA ? o.score : [o.score[1], o.score[0]]) as Score, chance: cond(k0, (j) => j === i, t) })),
      };
    }
    const winOut = ks.length ? (wo[t].w > EPS ? wo[t].q / wo[t].w : 0) : null;
    let help: RoadTeam["help"] = null;
    if (winOut !== null && winOut < 1 - 1e-6 && winOut > 0) {
      left.forEach((l, k) => {
        if (l.a === t || l.b === t) return;
        [0, 1].forEach((side) => {
          const h = woHelp[t][k][side];
          if (h.w <= EPS) return;
          const c = h.q / h.w;
          if (c > winOut + 0.05 && (!help || c > help.chance)) help = { series: l.s, winner: side ? l.b : l.a, loser: side ? l.a : l.b, chance: c };
        });
      });
    }
    // no sets left: the results elsewhere it's waiting on
    let waits: RoadTeam["waits"] = null;
    if (!ks.length && q[t] > 1e-9 && q[t] < 1 - 1e-9) {
      left.forEach((l, k) => {
        if (waits || l.odds.length < 2) return;
        const cs = l.odds.map((_, i) => cond(k, (j) => j === i, t));
        const inn = l.odds.filter((_, i) => cs[i] > 1 - 1e-9).map((o) => o.score), out = l.odds.filter((_, i) => cs[i] < 1e-9).map((o) => o.score);
        if (run.exact && (inn.length || out.length)) waits = { series: l.s, a: l.a, b: l.b, in: inn, out };
        [0, 1].forEach((side) => {
          const c = cond(k, (i) => (side ? l.odds[i].score[1] > l.odds[i].score[0] : l.odds[i].score[0] > l.odds[i].score[1]), t);
          if (c > q[t] + 0.05 && (!help || c > help.chance)) help = { series: l.s, winner: side ? l.b : l.a, loser: side ? l.a : l.b, chance: c };
        });
      });
    }
    const chance = Math.min(1, Math.max(0, q[t]));
    const status: RoadTeam["status"] = surelyIn(t) || (run.exact && chance > 1 - 1e-9) ? "in" : surelyOut(t) || (run.exact && chance < 1e-9) ? "out" : "race";
    const r = rec(t);
    // the clinch number: counted exactly when every way was counted; else from points alone (a win is at
    // least 2 points, a loss 0; a team that could still reach as many points counts as a threat)
    let clinch: number | null = null;
    if (status === "race" && ks.length) {
      if (run.exact) {
        for (let k = ks.length; k >= 0 && !outAt[t].slice(k).some(Boolean); k--) clinch = k;
      } else {
        for (let k = 0; k <= ks.length && clinch === null; k++) {
          const mine = base.points[t] + 2 * k;
          if (Array.from({ length: n }, (_, u) => u).filter((u) => u !== t && maxPts[u] >= mine).length < FINALISTS) clinch = k;
        }
      }
      if (clinch === 0) clinch = null; // (that would be "in" already)
    }
    return {
      team: t, rank: now.indexOf(t) + 1, points: base.points[t], played: r.w + r.l, wins: r.w, losses: r.l, left: ks.length, maxPoints: maxPts[t],
      chance: status === "in" ? 1 : status === "out" ? 0 : chance, status,
      best: status === "out" ? Math.max(best[t], FINALISTS + 1) : best[t], worst: status === "in" ? Math.min(worst[t], FINALISTS) : worst[t],
      next, winOut, help, waits, history: [...history[t], status === "in" ? 1 : status === "out" ? 0 : chance], clinch,
    };
  });

  // what the next sets decide (each on its own, the others still open)
  const before = teams.map((t) => t.status);
  const stakes: Stake[] = left.slice(0, STAKES).map((l, k) => ({
    series: l.s, a: l.a, b: l.b, live: l.s.status === "live",
    outcomes: l.odds.map((o, i) => {
      const acc = byOut[k][i];
      const chance = acc.q.map((x) => (acc.w > EPS ? x / acc.w : 0));
      return {
        score: o.score, p: o.p, chance,
        clinch: run.exact ? chance.map((c, t) => (c > 1 - 1e-9 && before[t] !== "in" ? t : -1)).filter((t) => t >= 0) : [],
        out: run.exact ? chance.map((c, t) => (c < 1e-9 && before[t] !== "out" ? t : -1)).filter((t) => t >= 0) : [],
      };
    }),
  }));

  return {
    teams: teams.sort((x, y) => x.rank - y.rank), left: left.length, played: done.length, exact: run.exact, ways: run.count,
    stake: stakes[0] ?? null, stakes, historyCodes: doneOrder.map((s) => s.code), done: !left.length && group.length > 0,
  };
}

const pct = (x: number) => (x >= 0.995 && x < 1 ? "99%" : x > 0 && x < 0.005 ? "<1%" : `${Math.round(x * 100)}%`);
export const chanceText = pct;
const ord = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th"}`;
export const placeText = (best: number, worst: number) => (best === worst ? ord(best) : `${ord(best)}–${ord(worst)}`);

/** "Win M7" / "Win M7 2–0" / "Take a map in M7" / "Lose M7 0–2" / "End M7 2–1 or 1–2", from the team's side. */
export function scoresPhrase(code: string, scores: Score[]) {
  const k = new Set(scores.map(([x, y]) => `${x}-${y}`));
  const has = (...l: string[]) => l.length === k.size && l.every((x) => k.has(x));
  if (has("2-0", "2-1")) return `Win ${code}`;
  if (has("2-0")) return `Win ${code} 2–0`;
  if (has("2-1")) return `Win ${code} 2–1`;
  if (has("2-0", "2-1", "1-2")) return `Take a map in ${code}`;
  if (has("1-2", "0-2")) return `Lose ${code}`;
  if (has("0-2")) return `Lose ${code} 0–2`;
  if (has("1-2")) return `Lose ${code} 1–2`;
  if (has("2-1", "1-2", "0-2")) return `Anything but a 2–0 win in ${code}`;
  return `End ${code} ${scores.map(([x, y]) => `${x}–${y}`).join(" or ")}`;
}

/** One line on what a team needs, in words for the stream ("Win M7 → into the Grand Final"). */
export function needsText(t: RoadTeam, r: Road, name: (team: number) => string): string {
  if (t.status === "in") return t.best === t.worst ? `Into the Grand Final as ${ord(t.best)}` : "Into the Grand Final";
  if (t.status === "out") return "Can't reach the top " + FINALISTS;
  const nx = t.next;
  if (nx && r.exact) {
    const code = nx.series.code;
    const inn = nx.byScore.filter((b) => b.chance > 1 - 1e-9).map((b) => b.score);
    const out = nx.byScore.filter((b) => b.chance < 1e-9).map((b) => b.score);
    const parts = [inn.length ? `${scoresPhrase(code, inn)} → into the Grand Final` : "", out.length ? `${scoresPhrase(code, out)} → out` : ""].filter(Boolean);
    if (parts.length) return parts.join(" · ");
  }
  if (r.exact && t.winOut !== null && t.winOut > 1 - 1e-9) return t.left === 1 ? "Win the last set → in" : `Win all ${t.left} sets left → in`;
  if (r.exact && t.help && t.left) return `Win out, and needs ${name(t.help.winner)} to beat ${name(t.help.loser)} (${t.help.series.code})`;
  if (!t.left) {
    const w = t.waits;
    if (w) {
      // from side a's view: "needs Hawks to win M14 2–0"
      const team = w.in.length ? (w.in.every(([x, y]) => x > y) ? w.a : w.in.every(([x, y]) => y > x) ? w.b : null) : null;
      if (team !== null) {
        const mine = w.in.map(([x, y]) => (team === w.a ? [x, y] : [y, x]) as Score);
        return `Done on ${t.points} pts · needs ${name(team)} to ${scoresPhrase(w.series.code, mine).replace(/^Win /, "win ").replace(/^Take /, "take ")}`;
      }
    }
    if (t.help) return `Done on ${t.points} pts · needs ${name(t.help.winner)} to beat ${name(t.help.loser)} (${t.help.series.code})`;
    return `Done on ${t.points} pts · waiting on the other results`;
  }
  if (t.chance < 0.005) return "Needs almost everything to go its way";
  if (nx) return `Win ${nx.series.code}: ${pct(nx.ifWin)} · lose: ${pct(nx.ifLose)}`;
  return `${pct(t.chance)} chance`;
}

/** Short, under a chance bar: "In with 2 more wins" / "In if they win out" (null: no clinch number). */
export function clinchShort(t: RoadTeam): string | null {
  if (t.status !== "race" || t.clinch === null || !t.left) return null;
  return t.clinch >= t.left ? "In if they win out" : `In with ${t.clinch} more win${t.clinch === 1 ? "" : "s"}`;
}

/** "2 more wins → in for sure" (null: in, out, or its own results can't make sure). */
export function clinchText(t: RoadTeam): string | null {
  if (t.status !== "race" || t.clinch === null || !t.left) return null;
  if (t.clinch >= t.left) return t.left === 1 ? "Win the last set → in for sure" : `Win all ${t.left} left → in for sure`;
  return `${t.clinch} more win${t.clinch === 1 ? "" : "s"} of ${t.left} → in for sure`;
}

/** "Lahore win M4", "Lahore lose M4 0–2", "M4 ends 2–1 or 1–2": the condition, from `team`'s side. */
function ifClause(team: string, code: string, scores: Score[]) {
  const k = new Set(scores.map(([x, y]) => `${x}-${y}`));
  const has = (...l: string[]) => l.length === k.size && l.every((x) => k.has(x));
  if (has("2-0", "2-1")) return `${team} win ${code}`;
  if (has("2-0")) return `${team} win ${code} 2–0`;
  if (has("2-1")) return `${team} win ${code} 2–1`;
  if (has("2-0", "2-1", "1-2")) return `${team} take a map in ${code}`;
  if (has("1-2", "0-2")) return `${team} lose ${code}`;
  if (has("0-2")) return `${team} lose ${code} 0–2`;
  if (has("1-2")) return `${team} lose ${code} 1–2`;
  if (has("2-1", "1-2", "0-2")) return `${team} don't win ${code} 2–0`;
  return `${code} ends ${scores.map(([x, y]) => `${x}–${y}`).join(" or ")} for ${team}`;
}

export type ScenarioLine = { kind: "in" | "out" | "up" | "down" | "watch"; text: string; team: number };

/**
 * What one set decides, in sentences for the stream: who goes into the Grand Final or out with which
 * result (when every way was counted), else how far a win or a loss moves the two teams, and the team
 * watching that has most riding on it.
 */
export function stakeLines(s: Stake, r: Road, name: (t: number) => string): ScenarioLine[] {
  const code = s.series.code;
  const out: ScenarioLine[] = [];
  const view = (t: number, sc: Score): Score => (t === s.b ? [sc[1], sc[0]] : sc);
  const teamsHit = new Set<number>();
  for (const kind of ["in", "out"] as const) {
    const hit = new Map<number, Score[]>();
    for (const o of s.outcomes) for (const t of kind === "in" ? o.clinch : o.out) (hit.get(t) ?? hit.set(t, []).get(t)!).push(o.score);
    for (const [t, scores] of hit) {
      teamsHit.add(t);
      const end = kind === "in" ? "into the Grand Final" : "out";
      if (t === s.a || t === s.b) {
        out.push({ kind, team: t, text: `If ${ifClause(name(t), code, scores.map((sc) => view(t, sc)))}, they're ${end}.` });
      } else {
        const by = scores.every((sc) => sc[0] > sc[1]) ? s.a : scores.every((sc) => sc[1] > sc[0]) ? s.b : s.a;
        out.push({ kind, team: t, text: `If ${ifClause(name(by), code, scores.map((sc) => view(by, sc)))}, ${name(t)} are ${end}.` });
      }
    }
  }
  // the two teams playing: a win and a loss, in chances (when nothing is certain for them)
  for (const t of [s.a, s.b]) {
    const rt = r.teams.find((x) => x.team === t);
    if (!rt || rt.status !== "race" || teamsHit.has(t) || rt.next?.series.id !== s.series.id) continue;
    const { ifWin, ifLose } = rt.next;
    if (Math.abs(ifWin - ifLose) < 0.04) continue;
    out.push({ kind: "up", team: t, text: `A win takes ${name(t)} from ${chanceText(rt.chance)} to ${chanceText(ifWin)}; a loss drops them to ${chanceText(ifLose)}.` });
  }
  // the team watching with most riding on it
  const pA = s.outcomes.filter((o) => o.score[0] > o.score[1]), pB = s.outcomes.filter((o) => o.score[1] > o.score[0]);
  const avg = (l: OutcomeEffect[], t: number) => { const w = l.reduce((a, o) => a + o.p, 0); return w ? l.reduce((a, o) => a + o.p * o.chance[t], 0) / w : 0; };
  const watch = r.teams.filter((t) => t.team !== s.a && t.team !== s.b && t.status === "race" && !teamsHit.has(t.team))
    .map((t) => ({ t: t.team, a: avg(pA, t.team), b: avg(pB, t.team) })).sort((x, y) => Math.abs(y.a - y.b) - Math.abs(x.a - x.b))[0];
  if (watch && Math.abs(watch.a - watch.b) >= 0.06) {
    const fan = watch.a > watch.b ? s.a : s.b;
    out.push({ kind: "watch", team: watch.t, text: `${name(watch.t)} want ${name(fan)} to win: ${chanceText(Math.max(watch.a, watch.b))} if they do, ${chanceText(Math.min(watch.a, watch.b))} if not.` });
  }
  return out;
}
