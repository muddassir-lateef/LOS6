// Safe ranges for everything the crew (or Copilot) can tune on the broadcast.
// One place, used by the dashboard fields, the actions Copilot calls, and the
// overlays when they read the shared state. A value outside the range is pulled
// back into it, so a typo or a bad request can't make an overlay misbehave.

/** Timings, in seconds unless the name says otherwise. 0 = "until someone hides/locks it", where allowed. */
export const TIMING = {
  pollSecs:       { label: "Poll on stream for",      unit: "s",   min: 10, max: 900, def: 0, zero: "until hidden" },
  voteSecs:       { label: "Prediction voting closes after", unit: "s", min: 30, max: 1800, def: 0, zero: "until you lock it" },
  lowerThirdSecs: { label: "Lower third hides after", unit: "s",   min: 3,  max: 60,  def: 8, zero: "until hidden" },
  tvRotateSecs:   { label: "Venue TV: each panel for", unit: "s",  min: 8,  max: 120, def: 15 },
  countdownMins:  { label: "Countdown",               unit: "min", min: 1,  max: 180, def: 10 },
  replaySecs:     { label: "Replay length",           unit: "s",   min: 5,  max: 60,  def: 20 },
  civPrepSecs:    { label: "Civ draft: time for categories", unit: "s", min: 30, max: 900, def: 240, zero: "no limit" },
} as const;
export type TimingKey = keyof typeof TIMING;
export type Timing = Record<TimingKey, number>;
export const DEFAULT_TIMING = Object.fromEntries(Object.entries(TIMING).map(([k, v]) => [k, v.def])) as Timing;

/** Clamps a timing value into its range. 0 stays 0 where 0 means "until hidden/locked". */
export function clampTiming(key: TimingKey, v: unknown): number {
  const t = TIMING[key];
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return t.def;
  if (n <= 0 && "zero" in t) return 0;
  return Math.min(t.max, Math.max(t.min, n));
}
export const describeTiming = (key: TimingKey, v: number) => {
  const t = TIMING[key];
  return v === 0 && "zero" in t ? t.zero : `${v} ${t.unit}`;
};
export const rangeText = (key: TimingKey) => {
  const t = TIMING[key];
  return `${t.min}–${t.max} ${t.unit}${"zero" in t ? `, or 0 = ${t.zero}` : ""}`;
};

/** Longest text each overlay can show without running out of its box. */
export const TEXT = {
  pollQuestion: 90,
  pollOption: 28,
  pollOptions: 6,
  lowerThirdTitle: 48,
  lowerThirdSub: 64,
  tvMessage: 140,
} as const;
export const fit = (s: unknown, max: number) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** When something shown now for `secs` should disappear (null = stays until hidden). */
export const untilFrom = (secs: number) => (secs > 0 ? Date.now() + secs * 1000 : null);
