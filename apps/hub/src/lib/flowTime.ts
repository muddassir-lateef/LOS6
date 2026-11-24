// Show flow → Timing: the set on air (or due) against the schedule, worked out from the real clock
// (series_clock: the series row starts with the drafts, each game has a start and an end) and the
// run sheet (lib/runOfShow). Each part of a set (drafts, every game, the gaps between games) is
// compared with this event's usual pace, so the crew sees minutes saved or lost as they happen,
// when the set is likely to finish (a range: the set can end early or go the distance), and
// what that means for the next set and the end of the day.

import { planAt, readPlan, seriesOf, type PlanItem, type PlanSlot } from "./runOfShow";
import type { Series } from "./series";
import type { ClockRow } from "./seriesClock";

const MIN = 60_000;
/** Used until the event has its own numbers. */
export const TYPICAL = { game: 40, gap: 10, draft: 15 };

export type Pace = { game: number; gap: number; draft: number; games: number; longest: number | null; fromEvent: boolean };

/**
 * The event's usual pace from every other timed set (not `except`, the one being measured, so it never
 * compares with itself; test sets "FN…" and mistaken starts left out).
 */
export function eventPace(clock: ClockRow[], series: Series[], except?: string): Pace {
  const real = new Set(series.filter((s) => !/^FN/i.test(s.code) && s.id !== except).map((s) => s.id));
  const by = new Map<string, ClockRow[]>();
  for (const r of clock) if (real.has(r.series_id)) by.set(r.series_id, [...(by.get(r.series_id) ?? []), r]);
  const games: number[] = [], gaps: number[] = [], drafts: number[] = [];
  for (const rows of by.values()) {
    const set = rows.find((r) => r.game === 0);
    const gs = rows.filter((r) => r.game > 0).sort((a, b) => a.game - b.game);
    gs.forEach((g, i) => {
      if (g.ended_at) { const d = (Date.parse(g.ended_at) - Date.parse(g.started_at)) / MIN; if (d >= 5 && d <= 150) games.push(d); }
      const nx = gs[i + 1];
      if (g.ended_at && nx) { const d = (Date.parse(nx.started_at) - Date.parse(g.ended_at)) / MIN; if (d >= 0 && d <= 90) gaps.push(d); }
    });
    const g1 = gs.find((g) => g.game === 1);
    if (set && g1) { const d = (Date.parse(g1.started_at) - Date.parse(set.started_at)) / MIN; if (d >= 1 && d <= 120) drafts.push(d); }
  }
  const avg = (l: number[], d: number) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : d);
  return {
    game: avg(games, TYPICAL.game), gap: avg(gaps, TYPICAL.gap), draft: avg(drafts, TYPICAL.draft),
    games: games.length, longest: games.length ? Math.max(...games) : null, fromEvent: games.length + gaps.length + drafts.length > 0,
  };
}

export type Segment = {
  kind: "draft" | "game" | "gap";
  label: string;
  minutes: number;
  /** the usual length (this event's average) */
  usual: number;
  /** usual − actual, for a finished part: + = saved, − = lost */
  saved: number | null;
  running: boolean;
  since: number;
};

export type SetTiming = {
  code: string;
  slot: PlanSlot | null;
  /** when the set's clock started (the drafts), and how late against its slot (+ = late) */
  started: number | null;
  startLate: number | null;
  elapsed: number | null;
  segments: Segment[];
  /** saved (+) or lost (−) on the finished parts, against the usual pace */
  savedSoFar: number;
  /** what's running now */
  current: Segment | null;
  /** the likely finish: soonest (fewest games left) and latest (the set goes the distance) */
  finish: { early: number; late: number } | null;
  /** finish against the slot's end, in minutes: + = after it, − = before it */
  vsSlot: { early: number; late: number } | null;
  /** the next set on the schedule and when it's likely to start (late = minutes after its time) */
  next: { item: PlanItem; start: number; expected: number; late: number } | null;
  /** the last show item today, and when it's likely to end if the rest runs to plan */
  day: { end: number; expected: number; setsLeft: number } | null;
  pace: Pace;
};

/** The timing of the set on air (or the next one due), at `now`. */
export function setTiming(x: { items: PlanItem[]; series: Series[]; clock: ClockRow[]; now?: number }): SetTiming | null {
  const now = x.now ?? Date.now();
  const plan = readPlan(x.items, x.series, x.clock, now);
  const live = x.series.find((s) => s.status === "live") ?? null;
  const s = live ?? plan.match?.series ?? null;
  if (!s) return null;
  const pace = eventPace(x.clock, x.series, s.id);
  const slot = plan.match && plan.match.series?.id === s.id ? plan.match : null;
  const rows = x.clock.filter((r) => r.series_id === s.id);
  const setRow = rows.find((r) => r.game === 0) ?? null;
  const gs = rows.filter((r) => r.game > 0).sort((a, b) => a.game - b.game);
  const started = setRow ? Date.parse(setRow.started_at) : gs[0] ? Date.parse(gs[0].started_at) : null;
  const m = (ms: number) => ms / MIN;
  const need = Math.floor(s.best_of / 2) + 1;
  const decided = s.score_a >= need || s.score_b >= need;

  // the parts so far
  const segments: Segment[] = [];
  if (started !== null && setRow) {
    const g1 = gs.find((g) => g.game === 1);
    const end = g1 ? Date.parse(g1.started_at) : now;
    segments.push({ kind: "draft", label: "Drafts", minutes: m(end - started), usual: pace.draft, saved: g1 ? pace.draft - m(end - started) : null, running: !g1 && !!live, since: started });
  }
  gs.forEach((g, i) => {
    const st = Date.parse(g.started_at), en = g.ended_at ? Date.parse(g.ended_at) : null;
    segments.push({ kind: "game", label: `Game ${g.game}`, minutes: m((en ?? now) - st), usual: pace.game, saved: en ? pace.game - m(en - st) : null, running: !en, since: st });
    if (!en) return;
    const nx = gs[i + 1];
    if (nx) segments.push({ kind: "gap", label: `Before game ${nx.game}`, minutes: m(Date.parse(nx.started_at) - en), usual: pace.gap, saved: pace.gap - m(Date.parse(nx.started_at) - en), running: false, since: en });
    else if (live && !decided && g.game < s.best_of) segments.push({ kind: "gap", label: `Before game ${g.game + 1}`, minutes: m(now - en), usual: pace.gap, saved: null, running: true, since: en });
  });
  const savedSoFar = segments.reduce((a, g) => a + (g.saved ?? 0), 0);
  const current = segments.find((g) => g.running) ?? null;

  // What's left: the part running now runs to its usual length (or two more minutes if it's already
  // past it), then each game still to play is a changeover plus a game. Fewest games: one team wins
  // every game from here; most: the set goes the distance.
  let finish: SetTiming["finish"] = null;
  if (live && started !== null) {
    const fewest = decided ? 0 : need - Math.max(s.score_a, s.score_b);
    const most = decided ? 0 : s.best_of - (s.score_a + s.score_b);
    const left = (n: number) => {
      if (n <= 0) return now;
      let t = now;
      if (current) t += Math.max(2, current.usual - current.minutes) * MIN;
      // after the drafts or a changeover, the first of the n games is still to be played
      if (!current || current.kind !== "game") t += pace.game * MIN;
      for (let k = 1; k < n; k++) t += (pace.gap + pace.game) * MIN;
      return t;
    };
    finish = { early: left(fewest), late: left(most) };
  } else if (slot) {
    // not started yet: a whole set at the usual pace, from when it can start
    const from = Math.max(now, slot.start);
    const full = (n: number) => from + (pace.draft + n * pace.game + (n - 1) * pace.gap) * MIN;
    finish = { early: full(need), late: full(s.best_of) };
  }
  const vsSlot = finish && slot?.end ? { early: Math.round(m(finish.early - slot.end)), late: Math.round(m(finish.late - slot.end)) } : null;

  // the next set and the end of the day move by the likely overrun (the middle of the range; never earlier)
  const overrun = vsSlot ? Math.max(0, Math.round((vsSlot.early + vsSlot.late) / 2)) : 0;
  const show = x.items.filter((i) => ["match", "showmatch", "break", "ceremony", "meal"].includes(i.kind) && !i.done)
    .map((i) => { const start = planAt(i.day, i.starts); let end = i.ends ? planAt(i.day, i.ends) : null; if (end !== null && end <= start) end += 86_400_000; return { item: i, start, end }; })
    .sort((a, b) => a.start - b.start);
  const from = slot?.start ?? now;
  const today = slot?.item.day ?? null;
  // the next set the same day (a set days later isn't knocked on by this one)
  const nextSet = today ? show.find((p) => p.item.day === today && p.start > from && (p.item.kind === "match" || p.item.kind === "showmatch")) ?? null : null;
  const next = nextSet ? { item: nextSet.item, start: nextSet.start, expected: nextSet.start + overrun * MIN, late: overrun } : null;
  const rest = today ? show.filter((p) => p.item.day === today && p.start >= from) : [];
  const lastEnd = rest.length ? Math.max(...rest.map((p) => p.end ?? p.start)) : null;
  const day = lastEnd ? { end: lastEnd, expected: lastEnd + overrun * MIN, setsLeft: rest.filter((p) => (p.item.kind === "match" || p.item.kind === "showmatch") && p.start > from).length } : null;

  return {
    code: s.code, slot, started, startLate: started !== null && slot ? Math.round(m(started - slot.start)) : null,
    elapsed: started !== null ? m(now - started) : null, segments, savedSoFar, current, finish, vsSlot, next, day, pace,
  };
}

export type Coming = { item: PlanItem; series: Series | null; start: number; expected: number; late: number };

/**
 * What's coming up today, each with when it's now likely to start: the set on air pushes everything
 * after it back by its likely overrun (the middle of its finish range), and a set that's overdue and
 * not started yet pushes itself and everything after it back to now. Never earlier than planned.
 * Works from the public run sheet too (schedule_public: no breaks, nothing marked done).
 */
export function comingUp(x: { items: PlanItem[]; series: Series[]; clock: ClockRow[]; now?: number }, max = 4): Coming[] {
  const now = x.now ?? Date.now();
  const kinds = ["match", "showmatch", "break", "ceremony", "meal"];
  const all = x.items.filter((i) => kinds.includes(i.kind) && !i.done)
    .map((i) => { const start = planAt(i.day, i.starts); let end = i.ends ? planAt(i.day, i.ends) : null; if (end !== null && end <= start) end += 86_400_000; return { item: i, start, end, series: seriesOf(i, x.series) }; })
    .filter((p) => !(p.series && p.series.status === "done"))
    .sort((a, b) => a.start - b.start);
  const live = x.series.find((s) => s.status === "live") ?? null;
  const t = setTiming({ items: x.items, series: x.series, clock: x.clock, now });
  // the set on air (or due) and how far it pushes the rest
  const anchor = all.find((p) => p.series && t && p.series.code === t.code) ?? null;
  let delay = 0;
  if (t?.vsSlot && live && anchor) delay = Math.max(0, Math.round((t.vsSlot.early + t.vsSlot.late) / 2));
  else if (anchor && !live && now > anchor.start) delay = Math.round((now - anchor.start) / MIN);
  const day = anchor?.item.day ?? all.find((p) => (p.end ?? p.start) > now)?.item.day ?? null;
  if (!day) return [];
  // the set due (not on air yet) comes first: likely now if it's overdue
  const first: Coming[] = anchor && !live ? [{ item: anchor.item, series: anchor.series, start: anchor.start, expected: Math.max(now, anchor.start), late: delay }] : [];
  return [...first, ...all
    .filter((p) => p.item.day === day && p !== anchor && (p.end ?? p.start + 60 * MIN) > now && (!anchor || p.start > anchor.start))
    .map((p) => ({ item: p.item, series: p.series, start: p.start, expected: p.start + delay * MIN, late: delay }))].slice(0, max);
}

/** "12 min" / "1 h 05" */
export const dur = (min: number) => { const t = Math.max(0, Math.round(min)); return t < 60 ? `${t} min` : `${Math.floor(t / 60)} h ${String(t % 60).padStart(2, "0")}`; };
/** "4:05" (m:ss) or "1:04:05" for a running timer */
export const clockText = (min: number) => { const s = Math.max(0, Math.floor(min * 60)); const h = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60; return h ? `${h}:${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}` : `${mm}:${String(ss).padStart(2, "0")}`; };
/** "6 min saved" / "4 min lost" / "on pace" */
export const savedText = (n: number) => (Math.abs(n) < 1 ? "on pace" : n > 0 ? `${Math.round(n)} min saved` : `${Math.round(-n)} min lost`);
/** "15 min late" / "5 min early" / "on time" for a minutes difference (+ = late) */
export const vsText = (n: number) => (Math.abs(n) < 3 ? "on time" : n > 0 ? `${n} min late` : `${-n} min early`);
