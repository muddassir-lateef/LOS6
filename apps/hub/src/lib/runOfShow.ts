// Run of show: the Schedule tab's run sheet (schedule_items, migration 0019) read live against
// what's really happening. It links each match item to its series ("Match 2 — …" ↔ series label
// "Match 2", or the same start time), then says what's on now, what's next, and whether the show is
// on time: how late the set on air started or is running over, or how late the next set is.
// "Push back" moves the rest of the day later, the same as the Schedule tab's delay button (undoable).
// Times are Pakistan time; times before 06:00 belong to the night of the day before.

import { useCallback, useEffect, useState } from "react";
import type { BroadcastAction } from "./actions";
import { supabase } from "./auth";
import type { Series } from "./series";
import type { ClockRow } from "./seriesClock";
import { offerUndo } from "./undo";

export type PlanKind = "arrival" | "match" | "showmatch" | "meal" | "break" | "ceremony" | "broadcast" | "logistics" | "other";
export type PlanItem = { id: string; day: string; starts: string; ends: string | null; title: string; kind: PlanKind; done: boolean };

/** Minutes from 06:00 of the item's day, so 00:30 sorts after 23:00. */
export const planMins = (t: string) => { const [h, m] = t.split(":").map(Number); return (h < 6 ? h + 24 : h) * 60 + m; };
export const fromPlanMins = (n: number) => { const m = ((n % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
/** The real moment an item's time means (Pakistan time; before 06:00 = the next calendar day). */
export function planAt(day: string, t: string) {
  const d = new Date(`${day}T${t.slice(0, 5)}:00+05:00`);
  if (Number(t.slice(0, 2)) < 6) d.setTime(d.getTime() + 86_400_000);
  return d.getTime();
}
/** "9:30 pm" (Pakistan time) for a moment. */
export const pkTime = (ms: number) => new Date(ms).toLocaleTimeString("en-US", { timeZone: "Asia/Karachi", hour: "numeric", minute: "2-digit" }).toLowerCase();

/** Kinds that belong to the show (the run of show leaves out arrivals, meals' logistics etc. only when they're not breaks). */
const SHOW_KINDS: PlanKind[] = ["match", "showmatch", "break", "ceremony", "broadcast", "meal"];
/** Within this many minutes counts as on time. */
export const ON_TIME_MIN = 5;

/** The schedule, reloaded every minute and when someone pushes it back (crew and admins can read it). */
export function usePlan() {
  const [items, setItems] = useState<PlanItem[] | null>(null);
  const load = useCallback(async () => {
    const { data } = await supabase.from("schedule_items").select("id, day, starts, ends, title, kind, done").order("day").order("starts");
    if (data) setItems(data as PlanItem[]);
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(load, 60_000);
    addEventListener("los6:plan", load);
    addEventListener("focus", load);
    return () => { clearInterval(t); removeEventListener("los6:plan", load); removeEventListener("focus", load); };
  }, [load]);
  return items;
}

/**
 * The public part of the run sheet (schedule_public: matches, meals, ceremonies; no breaks, nothing
 * marked done) for the overlays, which aren't signed in. Reloaded every minute.
 */
export function usePublicPlan() {
  const [items, setItems] = useState<PlanItem[] | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => supabase.from("schedule_public").select("id, day, starts, ends, title, kind").order("day").order("starts")
      .then(({ data }) => { if (alive && data) setItems((data as Omit<PlanItem, "done">[]).map((i) => ({ ...i, done: false }))); });
    load();
    const t = setInterval(load, 60_000);
    return () => { alive = false; clearInterval(t); };
  }, []);
  return items;
}

/** The series a match item is about: by its title ("Match 2 — …"), else by the same start time. */
export function seriesOf(i: PlanItem, series: Series[]) {
  if (i.kind !== "match" && i.kind !== "showmatch") return null;
  const t = i.title.trim().toLowerCase();
  const byTitle = series.find((s) => { const l = s.label.trim().toLowerCase(); return t.startsWith(l) && !/\d/.test(t.charAt(l.length)); });
  if (byTitle) return byTitle;
  const at = planAt(i.day, i.starts);
  return series.find((s) => s.starts_at && Math.abs(Date.parse(s.starts_at) - at) < 120_000) ?? null;
}

export type PlanSlot = { item: PlanItem; start: number; end: number | null; series: Series | null };
export type Plan = {
  now: PlanSlot | null;
  next: PlanSlot | null;
  /** + = behind, − = ahead, in whole minutes; null = nothing to measure yet */
  late: number | null;
  /** what `late` is measured on, in words */
  basis: string;
  /** the set the lateness is about, and when it's now expected to start */
  match: PlanSlot | null;
  expected: number | null;
  /** a heads-up worth showing: a break ending soon or over, a set due */
  alert: { level: "warn" | "bad"; text: string } | null;
};

/** What's on, what's next and how late the show is, at `now`. */
export function readPlan(items: PlanItem[], series: Series[], clock: ClockRow[], now = Date.now()): Plan {
  const slots: PlanSlot[] = items.filter((i) => SHOW_KINDS.includes(i.kind)).map((i) => {
    const start = planAt(i.day, i.starts);
    let end = i.ends ? planAt(i.day, i.ends) : null;
    if (end !== null && end <= start) end += 86_400_000;
    return { item: i, start, end, series: seriesOf(i, series) };
  }).sort((a, b) => a.start - b.start);
  const matches = slots.filter((s) => s.series);
  const nowSlot = slots.filter((s) => !s.item.done && s.start <= now && (s.end ?? s.start + 60_000) > now)
    .sort((a, b) => (a.series ? -1 : 0) - (b.series ? -1 : 0) || b.start - a.start)[0] ?? null;
  const nextSlot = slots.find((s) => !s.item.done && s.start > now && s !== nowSlot) ?? null;

  const live = series.find((s) => s.status === "live") ?? null;
  // the set on air's slot, if it's today's (a set put on air for a test days early isn't "late")
  const liveSlot = live ? matches.find((m) => m.series!.id === live.id && Math.abs(now - m.start) < 12 * 3600_000) ?? null : null;
  const started = live ? clock.find((c) => c.series_id === live.id && c.game === 0)?.started_at ?? clock.filter((c) => c.series_id === live.id).map((c) => c.started_at).sort()[0] ?? null : null;
  const min = (ms: number) => Math.round(ms / 60_000);

  let late: number | null = null, basis = "", match: PlanSlot | null = null, expected: number | null = null;
  if (liveSlot && live) {
    match = liveSlot;
    if (started) {
      const startLate = min(Date.parse(started) - liveSlot.start);
      const over = liveSlot.end && now > liveSlot.end ? min(now - liveSlot.end) : 0;
      late = Math.max(startLate, over);
      basis = over > startLate ? `${live.code} was due to end at ${pkTime(liveSlot.end!)}` : `${live.code} started at ${pkTime(Date.parse(started))}, due ${pkTime(liveSlot.start)}`;
    } else {
      late = Math.max(0, min(now - liveSlot.start));
      basis = `${live.code} is due at ${pkTime(liveSlot.start)} and hasn't started`;
      expected = now > liveSlot.start ? now : liveSlot.start;
    }
  } else {
    // nothing on air: the next set not finished whose slot has come (or is next)
    const due = matches.find((m) => m.series!.status !== "done" && !m.item.done && (m.end ?? m.start) > now - 6 * 3600_000);
    if (due) {
      match = due;
      late = now > due.start ? min(now - due.start) : 0;
      basis = now > due.start ? `${due.series!.code} was due at ${pkTime(due.start)}` : `${due.series!.code} is at ${pkTime(due.start)}`;
      expected = Math.max(now, due.start);
    }
  }

  let alert: Plan["alert"] = null;
  const brk = nowSlot && (nowSlot.item.kind === "break" || nowSlot.item.kind === "meal") ? nowSlot : null;
  if (brk && brk.end && brk.end - now <= 5 * 60_000 && match && match.series?.status !== "live")
    alert = { level: "warn", text: `Break ends in ${Math.max(1, min(brk.end - now))} min: ${match.series!.code} at ${pkTime(match.start)}` };
  if (!liveSlot && match && late !== null && late >= ON_TIME_MIN)
    alert = { level: late >= 15 ? "bad" : "warn", text: `${match.series!.code} was due ${late} min ago` };
  else if (liveSlot && late !== null && late >= 15) alert = { level: "bad", text: `Running ${late} min behind` };
  return { now: nowSlot, next: nextSlot, late, basis, match, expected, alert };
}

export const lateText = (late: number | null) =>
  late === null ? "" : Math.abs(late) < ON_TIME_MIN ? "On time" : late > 0 ? `${late} min behind` : `${-late} min ahead`;

/** Plain words for Copilot (status.read what=schedule). */
export function planText(p: Plan) {
  const slot = (s: PlanSlot) => `${s.item.title} (${pkTime(s.start)}${s.end ? `–${pkTime(s.end)}` : ""})`;
  return [
    `Schedule: ${p.late === null ? "nothing to measure yet" : lateText(p.late)}${p.basis ? ` (${p.basis})` : ""}.`,
    p.now ? `Now: ${slot(p.now)}` : "Now: nothing scheduled",
    p.next ? `Next: ${slot(p.next)}` : "Next: nothing else scheduled",
    p.alert ? `Heads-up: ${p.alert.text}` : "",
    p.late !== null && p.late >= ON_TIME_MIN && p.match ? `To fix the times on the run sheet: schedule.delay minutes=${p.late} (pushes ${p.match.series?.code ?? "the next set"} and everything after it that day).` : "",
  ].filter(Boolean).join("\n");
}

/**
 * Pushes `from` and everything after it on its day by n minutes (negative = earlier), with Undo.
 * The Schedule tab's delay buttons and the run-of-show bar both use this.
 */
export async function shiftPlan(items: PlanItem[], from: PlanItem, n: number, onDone?: () => void) {
  const later = items.filter((i) => i.day === from.day && planMins(i.starts) >= planMins(from.starts));
  const was = later.map((i) => ({ id: i.id, starts: i.starts, ends: i.ends }));
  const put = async (rows: { id: string; starts: string; ends: string | null }[]) => {
    for (const w of rows) {
      const r = await supabase.from("schedule_items").update({ starts: w.starts, ends: w.ends, updated_at: new Date().toISOString() }).eq("id", w.id);
      if (r.error) throw new Error(r.error.message);
    }
    dispatchEvent(new Event("los6:plan"));
    onDone?.();
  };
  await put(later.map((i) => ({ id: i.id, starts: fromPlanMins(planMins(i.starts) + n), ends: i.ends ? fromPlanMins(planMins(i.ends) + n) : null })));
  const text = `${later.length} schedule item${later.length === 1 ? "" : "s"} from “${from.title}” moved ${Math.abs(n)} min ${n > 0 ? "later" : "earlier"}`;
  offerUndo(text, () => put(was));
  return text;
}

/** Copilot / Ctrl+K: push the rest of the day back when the show runs late. */
export function planActions(ctx: { series: Series[]; clock: ClockRow[] }): BroadcastAction[] {
  return [{
    id: "schedule.delay", label: "Running late: push the schedule back", risk: "sensitive",
    description: "Moves the next set (or the set on air) and everything after it that day later on the run sheet (Schedule tab), e.g. when the show runs 15 min behind. "
      + "minutes = how far (negative = earlier); empty = by how late the show is now. Undoable. Doesn't change anything on stream.",
    params: [{ name: "minutes", type: "number", description: "Minutes later (negative = earlier). Empty = how late the show is running now", optional: true }],
    preview: (a) => `Push the run sheet back ${a?.minutes ? `${a.minutes} min` : "by how late the show is running"}, from the next set on`,
    run: async (a) => {
      const { data } = await supabase.from("schedule_items").select("id, day, starts, ends, title, kind, done").order("day").order("starts");
      const items = (data ?? []) as PlanItem[];
      const p = readPlan(items, ctx.series, ctx.clock);
      const n = Math.round(Number(a?.minutes) || p.late || 0);
      if (!n) return "The show is on time: nothing to move.";
      if (!p.match) throw new Error("No set on the schedule to move from.");
      return shiftPlan(items, p.match.item, n);
    },
  }];
}
