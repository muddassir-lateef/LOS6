// YouTube chapters for each day's stream, from the series timer (series_clock.stream_tc:
// where in the stream each draft and game started). Paste the text into the VOD's
// description: YouTube needs the first line at 0:00 and at least three chapters.

import type { PublishedTeam } from "./publishedTeams";
import { sideName, type Series } from "./series";
import type { ClockRow } from "./seriesClock";
import { pkDay } from "./votes";

const secs = (tc: string) => tc.split(":").map(Number).reduce((a, n) => a * 60 + (Number.isFinite(n) ? n : 0), 0);
const fmt = (s: number) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(x).padStart(2, "0")}` : `${m}:${String(x).padStart(2, "0")}`;
};

export type ChapterDay = { day: string; label: string; lines: string[]; count: number; text: string };

export function vodChapters(clock: ClockRow[], series: Series[], teams: PublishedTeam[]): ChapterDay[] {
  const byDay = new Map<string, { at: number; title: string }[]>();
  for (const r of clock) {
    if (!r.stream_tc) continue;
    const s = series.find((x) => x.id === r.series_id);
    if (!s) continue;
    const vs = `${sideName(s, "a", series, teams)} vs ${sideName(s, "b", series, teams)}`;
    const title = r.game === 0 ? `${s.label}: ${vs} (draft)` : `${s.label} Game ${r.game}: ${vs}`;
    const day = pkDay(r.started_at);
    (byDay.get(day) ?? byDay.set(day, []).get(day)!).push({ at: secs(r.stream_tc), title });
  }
  return [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, rows]) => {
    rows.sort((a, b) => a.at - b.at);
    // chapters need 10 s between them: drop one that starts within 10 s of the previous
    const kept = rows.filter((r, i) => i === 0 || r.at - rows[i - 1].at >= 10);
    const lines = [...(kept[0]?.at >= 10 ? ["0:00 Pre-show"] : []), ...kept.map((r, i) => `${i === 0 && r.at < 10 ? "0:00" : fmt(r.at)} ${r.title}`)];
    const label = new Date(day + "T12:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short" });
    return { day, label, lines, count: kept.length, text: lines.join("\n") };
  });
}
