// The run-of-show bar at the top of Live: on time or how late, what's on now and what's next
// (from the Schedule tab), a heads-up before a break runs over, and "Push back N min" to move the
// rest of the day's run sheet when the show runs late (undoable). Hidden when nothing is scheduled
// in the next few hours.

import { AlarmClock, CalendarClock, ChevronRight } from "lucide-react";
import { useState } from "react";
import { useSeries } from "../lib/series";
import { useSeriesClock } from "../lib/seriesClock";
import { lateText, ON_TIME_MIN, pkTime, readPlan, shiftPlan, usePlan } from "../lib/runOfShow";
import { useTick } from "../lib/meters";
import { ask } from "../lib/confirm";
import { HelpLink } from "./HelpDrawer";

const AHEAD_MS = 4 * 3600_000;

export function RunOfShow() {
  useTick(15_000);
  const items = usePlan();
  const series = useSeries() ?? [];
  const clock = useSeriesClock() ?? [];
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!items?.length) return null;
  const now = Date.now();
  const p = readPlan(items, series, clock, now);
  if (!p.now && !(p.next && p.next.start - now < AHEAD_MS) && p.late === null) return null;
  const late = p.late ?? 0;
  const tone = p.late === null || Math.abs(late) < ON_TIME_MIN ? "ok" : late >= 15 ? "bad" : late > 0 ? "warn" : "ok";
  const toSchedule = () => dispatchEvent(new CustomEvent("los6:tab", { detail: "schedule" }));
  const push = async () => {
    if (!p.match || !(await ask(`Push ${p.match.item.title} and everything after it today ${late} min later on the run sheet?\n\nOnly the Schedule times move; nothing changes on stream. Undo puts them back.`, { ok: `Push back ${late} min` }))) return;
    setBusy(true);
    try { await shiftPlan(items, p.match.item, late); setErr(null); } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };
  const nextAt = p.next ? (p.match && p.next.item.id === p.match.item.id && p.expected && p.expected > p.next.start ? p.expected : p.next.start) : null;

  return (
    <section className={`ros is-${tone}`} aria-label="Run of show">
      <span className="ros-head"><CalendarClock size={15} /> <b>Run of show</b><HelpLink slug="dashboard" label="Run of show" /></span>
      {p.late !== null && <span className={`pill ros-late ${tone === "ok" ? "pill-ok" : tone === "bad" ? "pill-live" : "pill-warn"}`} title={p.basis}>{lateText(p.late)}</span>}
      {p.now && <span className="ros-item"><span className="muted">Now</span> {p.now.item.title}{p.now.end && <span className="muted"> · until {pkTime(p.now.end)}</span>}</span>}
      {p.next && <span className="ros-item"><span className="muted">Next</span> {p.next.item.title} <span className="muted">· {pkTime(p.next.start)}{nextAt && nextAt - p.next.start >= ON_TIME_MIN * 60_000 ? `, now ~${pkTime(nextAt)}` : ""}</span></span>}
      {p.alert && <span className={`ros-alert is-${p.alert.level}`} role="status"><AlarmClock size={13} /> {p.alert.text}</span>}
      <span className="spacer" />
      {late >= ON_TIME_MIN && p.match && <button className="btn btn-sm" disabled={busy} onClick={push} title="Move this set and everything after it today later on the run sheet (Schedule tab). Undoable.">Push back {late} min</button>}
      <button className="btn btn-sm btn-ghost" onClick={toSchedule} title="Open the Schedule tab">Schedule <ChevronRight size={13} /></button>
      {err && <p className="error-text xs" role="alert">{err}</p>}
    </section>
  );
}
