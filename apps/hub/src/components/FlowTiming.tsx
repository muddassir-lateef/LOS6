// Show flow → Timing (lib/flowTime.ts): the set's clock, what's running now against its usual
// length, minutes saved or lost on each part, the likely finish against the slot, and the knock-on
// for the next set and the end of the day. Ticks every second.

import { Timer } from "lucide-react";
import { useEffect, useState } from "react";
import { clockText, dur, savedText, setTiming, vsText } from "../lib/flowTime";
import { pkTime, type PlanItem } from "../lib/runOfShow";
import type { Series } from "../lib/series";
import type { ClockRow } from "../lib/seriesClock";

export function FlowTiming({ items, series, clock }: { items: PlanItem[] | null; series: Series[]; clock: ClockRow[] }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const t = setTiming({ items: items ?? [], series, clock, now });
  if (!t) return null;
  const tone = (n: number) => (Math.abs(n) < 1 ? "" : n > 0 ? "is-good" : "is-bad");
  const cur = t.current;
  const over = cur ? cur.minutes > cur.usual : false;
  // the headline: will the set fit its slot?
  const verdict = !t.vsSlot ? null
    : t.vsSlot.late <= 2 ? { cls: "is-good", text: t.vsSlot.late < -2 ? `Should end ${-t.vsSlot.late} min early or more` : "Should end on time" }
    : t.vsSlot.early > 2 ? { cls: "is-bad", text: `Will run over: ${t.vsSlot.early === t.vsSlot.late ? `${t.vsSlot.late} min` : `${Math.max(0, t.vsSlot.early)}–${t.vsSlot.late} min`}` }
    : { cls: "is-warn", text: `Runs over only if it goes the distance (up to ${t.vsSlot.late} min)` };

  return (
    <section className="card flow-time" aria-label="Timing">
      <div className="flow-time-head">
        <span className="flow-row-l"><Timer size={14} /> Timing · {t.code}</span>
        {verdict && <span className={`flow-time-verdict ${verdict.cls}`}>{verdict.text}</span>}
      </div>

      <div className="flow-time-tiles">
        {t.started === null && t.slot ? (
          // before the set: a countdown to its slot (or how long it's overdue)
          <div className={`flow-tile${now > t.slot.start ? " is-bad" : ""}`}>
            <small>{now > t.slot.start ? "Overdue" : "Starts in"}</small>
            <b className="mono">{clockText(Math.abs(t.slot.start - now) / 60_000)}</b>
            <span>{now > t.slot.start ? `was due ${pkTime(t.slot.start)}` : `at ${pkTime(t.slot.start)}`}</span>
          </div>
        ) : (
        <div className={`flow-tile${over ? " is-bad" : ""}`}>
          <small>{cur ? (cur.kind === "gap" ? `Changeover · ${cur.label.toLowerCase()}` : cur.label) : "Set over"}</small>
          <b className="mono">{cur ? clockText(cur.minutes) : "–"}</b>
          {cur && <>
            <span className="flow-bar"><i style={{ width: `${Math.min(100, (cur.minutes / cur.usual) * 100)}%` }} /></span>
            <span>{over ? `${dur(cur.minutes - cur.usual)} past the usual ${dur(cur.usual)}` : `usual ${dur(cur.usual)} · ${dur(cur.usual - cur.minutes)} to go`}</span>
          </>}
        </div>
        )}
        <div className="flow-tile">
          <small>Set clock</small>
          <b className="mono">{t.elapsed !== null ? clockText(t.elapsed) : "–"}</b>
          <span>{t.started === null ? (t.slot ? `due ${pkTime(t.slot.start)}` : "not started")
            : t.startLate !== null ? `started ${pkTime(t.started)} · ${vsText(t.startLate)}` : `started ${pkTime(t.started)}`}</span>
        </div>
        <div className={`flow-tile ${tone(t.savedSoFar)}`}>
          <small>Against the usual pace</small>
          <b>{savedText(t.savedSoFar)}</b>
          <span>{t.segments.some((g) => g.saved !== null) ? "on the parts finished so far" : "nothing finished yet"}</span>
        </div>
        <div className={`flow-tile ${verdict?.cls ?? ""}`}>
          <small>Likely finish</small>
          <b>{t.finish ? (Math.abs(t.finish.late - t.finish.early) < 60_000 ? pkTime(t.finish.late) : `${pkTime(t.finish.early)}–${pkTime(t.finish.late)}`) : "–"}</b>
          <span>{t.slot?.end ? `slot ends ${pkTime(t.slot.end)}` : "no end time on the schedule"}</span>
        </div>
      </div>

      {t.segments.length > 0 && (
        <ol className="flow-segs" aria-label="This set so far">
          {t.segments.map((g) => (
            <li key={g.label + g.since} className={g.running ? "is-running" : ""}>
              <span className="flow-seg-l">{g.label}</span>
              <span className="mono">{g.running ? clockText(g.minutes) : dur(g.minutes)}</span>
              <span className="muted">usual {dur(g.usual)}</span>
              <span className={`flow-seg-d ${g.saved === null ? "" : tone(g.saved)}`}>{g.saved === null ? "running" : savedText(g.saved)}</span>
            </li>
          ))}
        </ol>
      )}

      {(t.next || t.day) && (
        <div className="flow-knock">
          {t.next && <span className={t.next.late >= 3 ? "is-bad" : ""}><b>Next: {t.next.item.title.split(" — ")[0]}</b> due {pkTime(t.next.start)}{t.next.late >= 3 ? ` → likely ${pkTime(t.next.expected)} (${t.next.late} min late)` : " · on track"}</span>}
          {t.day && <span className={t.day.expected - t.day.end >= 3 * 60_000 ? "is-bad" : ""}><b>Today ends</b> {pkTime(t.day.end)}{t.day.expected - t.day.end >= 3 * 60_000 ? ` → likely ${pkTime(t.day.expected)}` : ""} · {t.day.setsLeft} set{t.day.setsLeft === 1 ? "" : "s"} after this</span>}
        </div>
      )}
      <p className="muted xs flow-time-foot">
        Usual pace {t.pace.fromEvent ? `from the other sets so far (${t.pace.games} game${t.pace.games === 1 ? "" : "s"} timed; typical numbers fill any gap)` : "(typical numbers until another set has been timed)"}: game {dur(t.pace.game)}, changeover {dur(t.pace.gap)}, drafts {dur(t.pace.draft)}{t.pace.longest ? ` · longest game ${dur(t.pace.longest)}` : ""}. The likely finish counts the games still possible: the soonest if one team wins every game from here, the latest if the set goes the distance.
      </p>
    </section>
  );
}
