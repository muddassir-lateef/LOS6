// The tournament's series (best-of sets): results, standings and the bracket,
// read live by the overlays (public) and edited by admins in the Live tab.

import { useEffect, useState } from "react";
import { supabase } from "./auth";
import { readFailed, everyWhileShown } from "./net";
import { usePublishedTeams, type PublishedTeam } from "./publishedTeams";
import { serverNow } from "./serverTime";
import { SHOW_BASE, showTeam, SHOW_SIZE, useShowTeams } from "./showTeams";

/**
 * A team by its number: 0-5 are the published (tournament) teams, 100 and 101 the show match's
 * teams (lib/showTeams.ts). Use this instead of teams[i] wherever a series' side is looked up.
 */
export function teamAt(teams: PublishedTeam[], i: number | null | undefined): PublishedTeam | null {
  if (i === null || i === undefined) return null;
  return i >= SHOW_BASE ? showTeam(i) : teams[i] ?? null;
}
/**
 * The spectators' show match: a show-stage series whose sides are the show teams (not set, or 100/101).
 * A show-stage series between tournament teams (0-5) is an exhibition of the usual 3v3 kind.
 */
export const isShowMatch = (s: Pick<Series, "stage" | "team_a"> | null | undefined) => s?.stage === "show" && (s.team_a ?? SHOW_BASE) >= SHOW_BASE;
/** Players per team in a series: 4 in the show match (4v4), otherwise 3. */
export const teamSize = (s: Pick<Series, "stage" | "team_a"> | null | undefined) => (isShowMatch(s) ? SHOW_SIZE : 3);

export type Series = {
  id: string;
  code: string;
  label: string;
  stage: "group" | "playoff" | "final" | "show";
  team_a: number | null;
  team_b: number | null;
  seed_a: string | null;
  seed_b: string | null;
  best_of: number;
  score_a: number;
  score_b: number;
  status: "upcoming" | "live" | "done";
  starts_at: string | null;
  position: number;
  /** On the Grand Final's row: the order a one-game decider put teams level on everything in (lib/series standings). */
  tiebreak?: Tiebreak | null;
};
/** The decider's result: team numbers, the winner first. Only counts while exactly these teams are still level. */
export type Tiebreak = { order: number[] };

export const STAGE_LABEL: Record<Series["stage"], string> = { group: "Group stage", playoff: "Playoffs", final: "Grand final", show: "Show match" };

/** Live list of series, in running order. */
export function useSeries() {
  const [rows, setRows] = useState<Series[] | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      supabase.from("series").select("*").order("position").then(({ data, error }) => {
        if (readFailed(error, load)) return;
        if (alive && data) setRows(data as Series[]);
      });
    load();
    const ch = supabase.channel("series-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "*", schema: "public", table: "series" }, load)
      .subscribe((s) => s === "SUBSCRIBED" && load());
    return () => { alive = false; supabase.removeChannel(ch); };
  }, []);
  return rows;
}

export async function updateSeries(id: string, patch: Partial<Series>) {
  const { error } = await supabase.from("series").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) throw new Error(error.message);
}

/** A side's display name: the team, or its seed ("1st", "TBD") until it's known. */
export function sideName(s: Series, side: "a" | "b", all: Series[], teams: PublishedTeam[]) {
  const t = sideTeam(s, side, all, teams.length);
  return t !== null ? teamAt(teams, t)?.name ?? "TBD" : (side === "a" ? s.seed_a : s.seed_b) ?? "TBD";
}

/**
 * Puts a series on air: marks it live (any other live series goes back to upcoming,
 * keeping its score, never finished), locks in the teams its seeds resolved to, and
 * fills the scoreboard. Used by Show → Series and by Copilot.
 */
export async function putOnScoreboard(
  s: Series, all: Series[], teams: PublishedTeam[],
  patch: (p: { scoreboard: Record<string, unknown>; casters?: { names: string[] } }) => void, current: { colorA: string; colorB: string },
) {
  const live = all.find((x) => x.status === "live");
  if (live && live.id !== s.id) await updateSeries(live.id, { status: "upcoming" });
  const ta = sideTeam(s, "a", all, teams.length), tb = sideTeam(s, "b", all, teams.length);
  // lock in the teams a seed resolved to, so later results can't move them
  await updateSeries(s.id, { status: "live", team_a: ta, team_b: tb });
  const A = teamAt(teams, ta), B = teamAt(teams, tb);
  // the casters set up for this series at /casting become the caster names on stream
  const { data: cast } = await supabase.from("series_casters_named").select("name, position").eq("series_id", s.id).order("position");
  const names = ((cast ?? []) as { name: string | null }[]).map((c) => c.name ?? "").filter(Boolean);
  patch({
    ...(names.length ? { casters: { names } } : {}),
    scoreboard: {
      teamA: A?.name ?? sideName(s, "a", all, teams), teamB: B?.name ?? sideName(s, "b", all, teams),
      colorA: A?.color ?? current.colorA, colorB: B?.color ?? current.colorB,
      scoreA: s.score_a, scoreB: s.score_b, bestOf: s.best_of,
      title: s.stage === "group" ? `${STAGE_LABEL.group} · ${s.label}` : s.label,
    },
  });
}

const FALLBACK_COLORS = ["#3b82f6", "#ef4444", "#22c55e", "#eab308", "#a855f7", "#f97316", "#14b8a6"];

/** Published teams, or Team A–F placeholders until teams are published. */
export function useTeamsOrPlaceholders(count = 6): PublishedTeam[] {
  useShowTeams(); // re-render when the show teams change (teamAt reads them)
  const teams = usePublishedTeams();
  if (teams?.length) return teams;
  return Array.from({ length: count }, (_, i) => ({ name: `Team ${String.fromCharCode(65 + i)}`, color: FALLBACK_COLORS[i], players: [] }));
}

export type StandingRow = { team: number; played: number; wins: number; losses: number; gw: number; gl: number; points: number; tie?: boolean };

/**
 * How many teams go through from the group stage: since 20 Dec 2026 the top 5 play the playoffs (tiebreaker 4th v 5th,
 * semi-finals 1st v its winner and 2nd v 3rd, all Bo3), then the Grand Final (Bo5) between the semi winners.
 */
export const FINALISTS = 5;

/** The playoff set (or the Grand Final) a set's winner goes on to: the one seeded "Winner <code>". */
export const nextFor = (s: Pick<Series, "code">, all: Series[]) =>
  all.find((x) => x.seed_a === `Winner ${s.code}` || x.seed_b === `Winner ${s.code}`) ?? null;

/** Rounds from the Grand Final: 0 for the final, 1 for a semi, 2 for the tiebreaker that feeds a semi. */
export function roundsToFinal(s: Series, all: Series[]): number {
  let n = 0;
  for (let x: Series | null = s; x && x.stage !== "final" && n < 10; x = nextFor(x, all)) n++;
  return n;
}

/**
 * Group-stage table (full round-robin, best of 3). Points per series: 2–0 win 3,
 * 2–1 win 2, a loss 0 (1–2 or 0–2: no point for losing). Ranking: points, then
 * head-to-head when exactly two teams are level, then map difference, then maps won.
 * Teams still level after all of that are separated only by a one-game decider (the Grand Final row's
 * `tiebreak`), never by anything hidden: until then they're marked `tie` and, if that tie decides a Grand
 * Final place, the final waits (tiebreakNeeded).
 */
export function standings(series: Series[], teamCount: number): StandingRow[] {
  const rows: StandingRow[] = Array.from({ length: teamCount }, (_, team) => ({ team, played: 0, wins: 0, losses: 0, gw: 0, gl: 0, points: 0 }));
  const beat = new Set<string>(); // "winner>loser"
  for (const s of series) {
    if (s.stage !== "group" || s.status !== "done" || s.team_a === null || s.team_b === null) continue;
    const a = rows[s.team_a], b = rows[s.team_b];
    if (!a || !b) continue;
    a.played++; b.played++;
    a.gw += s.score_a; a.gl += s.score_b; b.gw += s.score_b; b.gl += s.score_a;
    const [w, l, lostMaps] = s.score_a > s.score_b ? [a, b, s.score_b] : s.score_b > s.score_a ? [b, a, s.score_a] : [null, null, 0];
    if (w && l) {
      w.wins++; l.losses++;
      w.points += lostMaps ? 2 : 3;
      beat.add(`${w.team}>${l.team}`);
    }
  }
  const level = (p: number) => rows.filter((r) => r.points === p).length;
  const rules = (x: StandingRow, y: StandingRow) =>
    y.points - x.points ||
    (level(x.points) === 2 ? (beat.has(`${y.team}>${x.team}`) ? 1 : beat.has(`${x.team}>${y.team}`) ? -1 : 0) : 0) ||
    (y.gw - y.gl) - (x.gw - x.gl) || y.gw - x.gw;
  rows.sort((x, y) => rules(x, y) || x.team - y.team);
  // the groups still level on every rule; a decider orders one only if it was played between exactly those teams
  const decided = series.find((s) => s.stage === "final")?.tiebreak?.order ?? [];
  const out: StandingRow[] = [];
  for (let i = 0; i < rows.length;) {
    let j = i + 1;
    while (j < rows.length && rules(rows[i], rows[j]) === 0) j++;
    const group = rows.slice(i, j);
    const same = group.length > 1 && decided.length === group.length && group.every((r) => decided.includes(r.team));
    if (same) group.sort((x, y) => decided.indexOf(x.team) - decided.indexOf(y.team));
    out.push(...group.map((r) => ({ ...r, ...(group.length > 1 && !same ? { tie: true } : {}) })));
    i = j;
  }
  return out;
}

/**
 * The teams that need a decider for a Grand Final place: level on every rule across the cut (FINALISTS), once the
 * group stage is over. `places`: how many of them go through. Null when the finalists are settled.
 */
export function tiebreakNeeded(series: Series[], teamCount: number): { teams: number[]; places: number } | null {
  const group = series.filter((s) => s.stage === "group");
  if (!group.length || group.some((s) => s.status !== "done")) return null;
  const t = standings(series, teamCount);
  if (!t[FINALISTS - 1]?.tie || !t[FINALISTS]?.tie) return null;
  // the level group around the cut: same points, maps and wins as the last finalist
  const same = (r: StandingRow) => r.tie && r.points === t[FINALISTS - 1].points && r.gw === t[FINALISTS - 1].gw && r.gl === t[FINALISTS - 1].gl;
  const at = t.findIndex(same);
  const teams = t.filter(same).map((r) => r.team);
  return teams.length > 1 && at < FINALISTS && teams.includes(t[FINALISTS].team) ? { teams, places: FINALISTS - at } : null;
}

export const winnerOf = (s: Series): number | null =>
  s.status !== "done" ? null : s.score_a > s.score_b ? s.team_a : s.score_b > s.score_a ? s.team_b : null;

/**
 * Who plays on one side of a series: the team set on it, or what its seed
 * resolves to ("2nd" once the group stage is over, "Winner SF1" once SF1 is done).
 */
export function sideTeam(s: Series, side: "a" | "b", all: Series[], teamCount: number): number | null {
  const set = side === "a" ? s.team_a : s.team_b;
  if (set !== null) return set;
  // the show match: always show team 1 against show team 2
  if (s.stage === "show") return SHOW_BASE + (side === "a" ? 0 : 1);
  const seed = (side === "a" ? s.seed_a : s.seed_b) ?? "";
  const place = /^(\d)(st|nd|rd|th)$/.exec(seed);
  if (place) {
    const group = all.filter((x) => x.stage === "group");
    if (!group.length || group.some((x) => x.status !== "done")) return null;
    if (tiebreakNeeded(all, teamCount)) return null; // a Grand Final place waits for the decider
    return standings(all, teamCount)[Number(place[1]) - 1]?.team ?? null;
  }
  const win = /^Winner (\w+)$/.exec(seed);
  if (win) {
    const from = all.find((x) => x.code === win[1]);
    return from ? winnerOf({ ...from, team_a: sideTeam(from, "a", all, teamCount), team_b: sideTeam(from, "b", all, teamCount) }) : null;
  }
  return null;
}

/** The series on air, else the next one to play. */
export function currentSeries(all: Series[]) {
  return all.find((s) => s.status === "live") ?? all.find((s) => s.status === "upcoming") ?? null;
}

/** The next series after the one on air (for "Up next"). */
export function nextSeries(all: Series[]) {
  return all.find((s) => s.status === "upcoming") ?? null;
}

/** Head-to-head between two teams in finished series. */
export function headToHead(all: Series[], a: number, b: number, teamCount: number) {
  let wa = 0, wb = 0;
  for (const s of all) {
    if (s.status !== "done") continue;
    const ta = sideTeam(s, "a", all, teamCount), tb = sideTeam(s, "b", all, teamCount);
    const w = winnerOf({ ...s, team_a: ta, team_b: tb });
    if (!((ta === a && tb === b) || (ta === b && tb === a))) continue;
    if (w === a) wa++; else if (w === b) wb++;
  }
  return { a: wa, b: wb };
}

export const lahoreTime = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Karachi", weekday: "short", hour: "numeric", minute: "2-digit", hour12: true }).replace(":00", "");

// ---------- polls ----------

export type Poll = {
  id: string;
  kind: "poll" | "predict";
  question: string;
  options: string[];
  status: "draft" | "open" | "locked" | "closed";
  answer: number | null;
  counts: Record<string, number>;
  /** Indy Coins staked per option (predictions). */
  pots: Record<string, number>;
  /** Indy Coins the house adds to a prediction's pot for its right callers (migration 0054). */
  house_bonus?: number | null;
  /** Voting closes by itself at this time (null = until the crew locks it). */
  closes_at: string | null;
  /** voting window in seconds; the database sets closes_at from it when the poll opens (migration 0050) */
  vote_secs?: number | null;
  created_at: string;
  /** mvp: a series' MVP vote (ref = the players); clip: the clip of the day vote (ref = highlight ids, in option order). */
  purpose?: "mvp" | "clip" | null;
  series_id?: string | null;
  /** A prediction about one game of series_id (migration 0059): that game's result pays it out. */
  game?: number | null;
  ref?: string[] | null;
};

/** Live polls, newest first. */
export function usePolls() {
  const [rows, setRows] = useState<Poll[] | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      supabase.from("polls").select("*").order("created_at", { ascending: false }).limit(50).then(({ data, error }) => {
        if (readFailed(error, load)) return;
        if (alive && data) setRows(data as Poll[]);
      });
    load();
    const ch = supabase.channel("polls-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "*", schema: "public", table: "polls" }, load)
      .subscribe((s) => s === "SUBSCRIBED" && load());
    return () => { alive = false; supabase.removeChannel(ch); };
  }, []);
  return rows;
}

/** Voting is open: status open and its window (if any) hasn't run out. */
export const pollOpen = (p: Poll, now = serverNow()) => p.status === "open" && (!p.closes_at || now < Date.parse(p.closes_at));
/** Seconds of voting left (null = no window). */
export const pollLeft = (p: Poll, now = serverNow()) => (p.closes_at && p.status === "open" ? Math.max(0, Math.ceil((Date.parse(p.closes_at) - now) / 1000)) : null);
export const mmss = (secs: number) => `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;

export const pollTotal = (p: Poll) => Object.values(p.counts ?? {}).reduce((a, b) => a + b, 0);

/** The viewer's own votes (and Indy Coin stakes on predictions), by poll id. */
export function useMyVotes(userId: string | undefined) {
  const [votes, setVotes] = useState<Record<string, number>>({});
  const [stakes, setStakes] = useState<Record<string, number>>({});
  /** true once the viewer's votes have come back (so nothing asks them to vote on a poll they already did) */
  const [loaded, setLoaded] = useState(false);
  const load = () => {
    if (!userId) return;
    supabase.from("poll_votes").select("poll_id, choice, stake").eq("user_id", userId).then(({ data }) => {
      if (!data) return;
      setLoaded(true);
      setVotes(Object.fromEntries(data.map((v) => [v.poll_id, v.choice])));
      setStakes(Object.fromEntries(data.map((v) => [v.poll_id, v.stake])));
    });
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(load, [userId]);
  /** stake: Indy Coins on a prediction (ignored for plain polls). The database checks the balance. */
  const vote = async (pollId: string, choice: number, stake = 0) => {
    setVotes((v) => ({ ...v, [pollId]: choice }));
    setStakes((v) => ({ ...v, [pollId]: stake }));
    const { error } = await supabase.from("poll_votes").upsert({ poll_id: pollId, user_id: userId, choice, stake });
    if (error) { load(); throw new Error(error.message); }
  };
  return { votes, stakes, vote, loaded };
}

// ---------- donors ----------

/** Names for the "thank you" ticker (received, not private, not hidden by an admin). */
export function useStreamDonors(refreshMs = 60_000) {
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => {
    const load = () => supabase.rpc("stream_donors").then(({ data }) => data && setNames(data as string[]));
    load();
    return everyWhileShown(load, refreshMs);
  }, [refreshMs]);
  return names;
}
