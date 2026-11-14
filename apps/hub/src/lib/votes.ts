// Spectator votes built on polls (migration 0045: polls.purpose / series_id / ref):
//   * Series MVP: after a series, spectators pick the MVP from its six players (a normal
//     poll, so voting earns Indie Coins). The series MVP is the most-voted player; the
//     tournament MVP is whoever was series MVP most often (then most MVP votes overall).
//   * Clip of the day: the day's starred clips become a poll; the winner plays on stream.
// Opening one puts it on stream like any poll, and can be undone.

import { supabase } from "./auth";
import { fit, TEXT, untilFrom } from "./limits";
import type { PublishedTeam } from "./publishedTeams";
import { sideTeam, type Poll, type Series } from "./series";
import type { useHubState } from "./state";
import { offerUndo } from "./undo";

type Hub = ReturnType<typeof useHubState>;

/** The players of both teams in a series (as published). */
export function seriesPlayers(s: Series, all: Series[], teams: PublishedTeam[]) {
  const out: string[] = [];
  for (const side of ["a", "b"] as const) {
    const i = sideTeam(s, side, all, teams.length);
    if (i !== null) out.push(...(teams[i]?.players ?? []).map((p) => p.name));
  }
  return [...new Set(out)].slice(0, TEXT.pollOptions);
}

/** Opens a poll for this purpose, shows it on stream, and offers an undo. */
async function openPoll(hub: Hub, row: { question: string; options: string[]; purpose: "mvp" | "clip"; series_id?: string | null; ref: string[] }, undoText: string) {
  const closes_at = hub.state.timing.voteSecs > 0 ? new Date(Date.now() + hub.state.timing.voteSecs * 1000).toISOString() : null;
  const { data, error } = await supabase.from("polls").insert({ kind: "poll", status: "open", closes_at, ...row }).select("id").single();
  if (error) throw new Error(/polls_one_mvp_per_series/.test(error.message) ? "This series already has an MVP vote (Live → Match → Polls)." : error.message);
  const wasShown = { poll: hub.state.show.poll, pollUntil: hub.state.show.pollUntil };
  hub.patch({ show: { poll: data.id, pollUntil: untilFrom(hub.state.timing.pollSecs) } });
  offerUndo(undoText, async () => {
    hub.patch({ show: wasShown });
    const r = await supabase.from("polls").delete().eq("id", data.id);
    if (r.error) throw new Error(r.error.message);
  });
  return data.id as string;
}

export async function openMvpVote(hub: Hub, s: Series, all: Series[], teams: PublishedTeam[]) {
  const players = seriesPlayers(s, all, teams);
  if (players.length < 2) throw new Error(`${s.label}: the teams' players aren't known yet (publish the teams first).`);
  await openPoll(hub, { question: fit(`${s.label} MVP: who was the best player?`, TEXT.pollQuestion), options: players.map((p) => fit(p, TEXT.pollOption)), purpose: "mvp", series_id: s.id, ref: players }, `${s.label} MVP vote opened`);
  return `Opened the ${s.label} MVP vote (${players.join(", ")}) and put it on stream. Voters earn Indie Coins.`;
}

/** Most-voted option (null without votes). Ties: the first listed. */
export function topOption(p: Poll): { i: number; votes: number; total: number } | null {
  const counts = p.options.map((_, i) => Number(p.counts?.[i] ?? p.counts?.[String(i)] ?? 0));
  const total = counts.reduce((a, b) => a + b, 0);
  if (!total) return null;
  const votes = Math.max(...counts);
  return { i: counts.indexOf(votes), votes, total };
}

export type MvpRow = { player: string; titles: number; votes: number; series: string[] };
/** Each series' MVP (from its vote) and the tournament ranking. */
export function mvpTally(polls: Poll[], series: Series[]) {
  const perSeries: { series: Series; player: string; votes: number; total: number; poll: Poll }[] = [];
  const rows = new Map<string, MvpRow>();
  for (const p of polls) {
    if (p.purpose !== "mvp") continue;
    const s = series.find((x) => x.id === p.series_id);
    p.options.forEach((name, i) => {
      const v = Number(p.counts?.[i] ?? p.counts?.[String(i)] ?? 0);
      const player = p.ref?.[i] ?? name;
      const r = rows.get(player) ?? rows.set(player, { player, titles: 0, votes: 0, series: [] }).get(player)!;
      r.votes += v;
    });
    const top = topOption(p);
    if (s && top) {
      const player = p.ref?.[top.i] ?? p.options[top.i];
      perSeries.push({ series: s, player, votes: top.votes, total: top.total, poll: p });
      const r = rows.get(player)!;
      r.titles++; r.series.push(s.code);
    }
  }
  const ranking = [...rows.values()].filter((r) => r.votes).sort((a, b) => b.titles - a.titles || b.votes - a.votes);
  return { perSeries, ranking };
}

// ---------------------------------------------------------------- clip of the day

export type ClipLite = { id: string; label: string | null; created_at: string; starred: boolean; game: number | null; series_id: string | null };

/** Pakistan date of a timestamp, e.g. "2026-12-18". */
export const pkDay = (iso: string | number = Date.now()) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" });

/** The day's starred clips (newest 6), with option names that are unique and fit a poll. */
export function clipVoteOptions(clips: ClipLite[], day = pkDay()) {
  const list = clips.filter((c) => c.starred && pkDay(c.created_at) === day).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, TEXT.pollOptions).reverse();
  const used = new Set<string>();
  return list.map((c, i) => {
    let name = fit(c.label || `Clip ${i + 1}`, TEXT.pollOption);
    if (used.has(name)) name = fit(`${i + 1}. ${c.label || "Clip"}`, TEXT.pollOption);
    used.add(name);
    return { clip: c, name };
  });
}

export async function openClipVote(hub: Hub, clips: ClipLite[], day = pkDay()) {
  const opts = clipVoteOptions(clips, day);
  if (opts.length < 2) throw new Error(`Star at least 2 of today’s clips first (${opts.length} starred today).`);
  await openPoll(hub, { question: "Clip of the day: which moment was the best?", options: opts.map((o) => o.name), purpose: "clip", ref: opts.map((o) => o.clip.id) }, "Clip of the day vote opened");
  return `Opened the clip of the day vote with ${opts.length} starred clips and put it on stream. Voters earn Indie Coins.`;
}

/** The latest clip vote and its winning clip id (null without votes). */
export function clipWinner(polls: Poll[]) {
  const p = polls.filter((x) => x.purpose === "clip").sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  if (!p) return null;
  const top = topOption(p);
  return { poll: p, clipId: top ? p.ref?.[top.i] ?? null : null, name: top ? p.options[top.i] : null, votes: top?.votes ?? 0, total: top?.total ?? 0 };
}
