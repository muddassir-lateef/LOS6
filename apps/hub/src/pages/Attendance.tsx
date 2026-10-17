// "Who's there when": a compact view (per-day headcount + hourly curve, and one
// row per person across the days) with a toggle to the detailed per-day timeline.

import { CalendarDays, Mic } from "lucide-react";
import { useMemo, useState } from "react";
import { displayName } from "../lib/auth";
import { dayLong, dayShort, defaultHours, EVENT, minutesOfDay } from "../lib/event";
import type { RegistrationRow } from "../lib/registration";
import { CountUp } from "../components/Motion";

type View = "compact" | "timeline";
const VIEW_KEY = "los6.attendanceView";

const who = (r: RegistrationRow) => (r.profile ? displayName(r.profile as any) : "Unknown");
const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;

// Shared clock: 10:00 to 03:00 next day, in minutes (times before 06:00 count as after midnight).
const T0 = minutesOfDay("10:00");
const T1 = minutesOfDay("03:00");
const HOURS = Array.from({ length: (T1 - T0) / 60 }, (_, i) => T0 + i * 60); // start of each hour bin
const hourLabel = (m: number, long = false) => {
  const h = Math.floor(m / 60) % 24;
  return long ? `${h % 12 || 12} ${h < 12 ? "am" : "pm"}` : `${h % 12 || 12}${h < 12 ? "a" : "p"}`;
};
const short = (t: string) => hourLabel(minutesOfDay(t)) + (t.endsWith(":30") ? "½" : "");

type Present = { r: RegistrationRow; from: number; to: number; allDay: boolean };

function presentOn(rows: RegistrationRow[], day: string): Present[] {
  const def = defaultHours(day);
  return rows
    .map((r) => ({ r, d: r.days.find((x) => x.date === day) }))
    .filter((x): x is { r: RegistrationRow; d: NonNullable<typeof x.d> } => !!x.d)
    .map(({ r, d }) => ({ r, from: minutesOfDay(d.from), to: minutesOfDay(d.to), allDay: d.from === def.from && d.to === def.to }))
    .sort((a, b) => (a.r.attend_as === b.r.attend_as ? a.from - b.from || who(a.r).localeCompare(who(b.r)) : a.r.attend_as === "player" ? -1 : 1));
}

export function Attendance({ rows }: { rows: RegistrationRow[] }) {
  const [view, setView] = useState<View>(() => {
    try {
      return (localStorage.getItem(VIEW_KEY) as View) || "compact";
    } catch {
      return "compact";
    }
  });
  const choose = (v: View) => {
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {}
  };

  return (
    <section className="card">
      <div className="card-head">
        <h2 className="card-title"><CalendarDays size={16} /> Who’s there when</h2>
        <span className="spacer" />
        <div className="seg" role="group" aria-label="View">
          <button aria-pressed={view === "compact"} onClick={() => choose("compact")}>Compact</button>
          <button aria-pressed={view === "timeline"} onClick={() => choose("timeline")}>Timeline</button>
        </div>
      </div>
      <div className="card-body stack">
        {view === "compact" ? <Compact rows={rows} /> : <Timeline rows={rows} />}
        <p className="muted xs at-legend">
          <span className="at-key player" /> Players <span className="at-key spectator" /> Spectators <span className="at-sep">·</span> <Mic size={11} /> can cast
        </p>
      </div>
    </section>
  );
}

/* ------------------------------ compact ------------------------------ */

function Compact({ rows }: { rows: RegistrationRow[] }) {
  const days = useMemo(
    () =>
      EVENT.days.map((day) => {
        const here = presentOn(rows, day);
        const bins = HOURS.map((h) => {
          const at = here.filter((p) => p.from < h + 60 && p.to > h); // overlaps this hour
          return { h, players: at.filter((p) => p.r.attend_as === "player").length, spectators: at.filter((p) => p.r.attend_as !== "player").length };
        });
        return { day, here, bins };
      }),
    [rows],
  );
  // one scale for all four cards, so days compare at a glance
  const max = Math.max(1, ...days.flatMap((d) => d.bins.map((b) => b.players + b.spectators)));

  // everyone once, players first
  const people = useMemo(
    () => [...rows].filter((r) => r.days.length).sort((a, b) => (a.attend_as === b.attend_as ? who(a).localeCompare(who(b)) : a.attend_as === "player" ? -1 : 1)),
    [rows],
  );

  if (!people.length) return <p className="muted small">No sign-ups yet.</p>;

  return (
    <>
      <div className="at-days">
        {days.map(({ day, here, bins }) => {
          const players = here.filter((p) => p.r.attend_as === "player").length;
          const peak = Math.max(0, ...bins.map((b) => b.players + b.spectators));
          const peakHours = bins.filter((b) => b.players + b.spectators === peak && peak > 0);
          return (
            <div key={day} className="at-day">
              <div className="at-day-head">
                <b>{dayShort(day)}</b>
              </div>
              <div className="at-hero">
                <span className="at-hero-n mono"><CountUp value={here.length} /></span>
                <span className="at-hero-l">on site</span>
              </div>
              <p className="muted xs at-break">
                {plural(players, "player")} · {plural(here.length - players, "spectator")} · {plural(here.filter((p) => p.r.can_cast).length, "caster")}
              </p>
              <HourChart bins={bins} max={max} label={`Headcount by hour, ${dayLong(day)}`} />
              {peak > 0 && (
                <p className="muted xs">
                  Peak <b className="at-peak">{peak}</b> · {hourLabel(peakHours[0].h, true)}–{hourLabel(peakHours[peakHours.length - 1].h + 60, true)}
                </p>
              )}
            </div>
          );
        })}
      </div>

      <div className="tbl-wrap">
        <table className="tbl at-grid">
          <thead>
            <tr>
              <th>Name</th>
              {EVENT.days.map((d) => <th key={d} className="at-col">{dayShort(d)}</th>)}
            </tr>
          </thead>
          <tbody>
            {people.map((r) => (
              <tr key={r.user_id}>
                <td className="at-name">
                  <span className={`at-dot ${r.attend_as === "player" ? "player" : "spectator"}`} aria-label={r.attend_as} />
                  <b>{who(r)}</b>
                  {r.can_cast && <Mic size={12} aria-label="can cast" className="at-mic" />}
                </td>
                {EVENT.days.map((day) => {
                  const d = r.days.find((x) => x.date === day);
                  if (!d) return <td key={day} className="at-col"><span className="at-none">—</span></td>;
                  const def = defaultHours(day);
                  const allDay = d.from === def.from && d.to === def.to;
                  const kind = r.attend_as === "player" ? "player" : "spectator";
                  return (
                    <td key={day} className="at-col">
                      <span className={`at-chip ${kind} ${allDay ? "full" : "part"}`} title={`${who(r)} · ${dayShort(day)} · ${d.from}–${d.to}`}>
                        {allDay ? "All day" : `${short(d.from)}–${short(d.to)}`}
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** Stacked hourly bars (players under spectators), with a hover readout. */
function HourChart({ bins, max, label }: { bins: { h: number; players: number; spectators: number }[]; max: number; label: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const b = hover != null ? bins[hover] : null;
  return (
    <div className="at-chart" role="img" aria-label={label}>
      <div className="at-bars" onMouseLeave={() => setHover(null)}>
        {bins.map((bin, i) => {
          const total = bin.players + bin.spectators;
          return (
            <div key={bin.h} className={`at-col-bar ${hover === i ? "is-hover" : ""}`} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={0}
              aria-label={`${hourLabel(bin.h, true)}: ${bin.players} players, ${bin.spectators} spectators`}>
              <div className="at-stack" style={{ height: `${(total / max) * 100}%` }}>
                {bin.spectators > 0 && <span className="at-seg spectator" style={{ flexGrow: bin.spectators }} />}
                {bin.players > 0 && <span className="at-seg player" style={{ flexGrow: bin.players }} />}
              </div>
            </div>
          );
        })}
      </div>
      <div className="at-axis" aria-hidden="true">
        {bins.map((bin, i) => <span key={bin.h}>{i % 4 === 0 ? hourLabel(bin.h) : ""}</span>)}
      </div>
      {b && (
        <div className="at-tip" style={{ left: `${((hover! + 0.5) / bins.length) * 100}%` }}>
          <b>{hourLabel(b.h, true)}–{hourLabel(b.h + 60, true)}</b>
          <span><i className="at-key player" /> {b.players} player{b.players === 1 ? "" : "s"}</span>
          <span><i className="at-key spectator" /> {b.spectators} spectator{b.spectators === 1 ? "" : "s"}</span>
        </div>
      )}
    </div>
  );
}

/* ------------------------------ timeline (detailed) ------------------------------ */

function Timeline({ rows }: { rows: RegistrationRow[] }) {
  const ticks = [...HOURS, T1];
  return (
    <>
      {EVENT.days.map((day) => {
        const here = presentOn(rows, day);
        const nPlayers = here.filter((x) => x.r.attend_as === "player").length;
        return (
          <div key={day} className="su-day">
            <div className="su-day-head">
              <b>{dayLong(day)}</b>
              <span className="pill">{plural(nPlayers, "player")}</span>
              <span className="pill">{plural(here.length - nPlayers, "spectator")}</span>
              <span className="pill">{plural(here.filter((x) => x.r.can_cast).length, "caster")}</span>
            </div>
            {here.length === 0 ? (
              <p className="muted small">Nobody yet.</p>
            ) : (
              <div className="su-tl">
                <div className="su-tl-axis" aria-hidden="true">
                  <span />
                  <div className="su-tl-hours">
                    {ticks.map((m) => <span key={m} style={{ left: `${((m - T0) / (T1 - T0)) * 100}%` }}>{hourLabel(m)}</span>)}
                  </div>
                </div>
                {here.map(({ r, from, to, allDay }) => {
                  const a = Math.max(T0, from);
                  const b = Math.min(T1, to);
                  return (
                    <div key={r.user_id} className="su-tl-row">
                      <span className="su-tl-name" title={who(r)}>
                        {who(r)}{r.can_cast && <Mic size={12} aria-label="can cast" />}
                      </span>
                      <div className="su-tl-track">
                        <span className={`su-tl-bar ${r.attend_as}`} style={{ left: `${((a - T0) / (T1 - T0)) * 100}%`, width: `${Math.max(1, ((b - a) / (T1 - T0)) * 100)}%` }}
                          title={`${who(r)}: ${allDay ? "all day" : `${hourLabel(from, true)}–${hourLabel(to, true)}`}`} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}
