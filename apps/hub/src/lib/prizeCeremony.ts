// The prize ceremony (migration 0057; dashboard → Prizes; overlay /overlay/prizes).
//
//   Fixed awards: best caster (Void v2), runner-up caster (G733), coin champion (Kumara).
//   Prize draft: the top 3 teams' players pick from the draft items in order: champions,
//     runners-up, 3rd place. Inside a team, the player with the most MVP votes over the whole event
//     picks first (then the most MVP awards, then the roster order): see mvpVotes / draftTurn.
//   Weighted wheel: the other 9 players (teams 4th to 6th). Tickets: 4th place 3, 5th 2, 6th 1,
//     plus one per game their team won. The server picks (weighted) and records each spin; the
//     winner then picks one of the wheel items. Someone already drawn leaves the wheel.
// Which item goes where is lib/prizes.ts (`pool`).

import { useEffect, useState } from "react";
import { supabase } from "./auth";
import { readFailed } from "./net";
import { PRIZES, prizeUnits, type Prize, type PrizePool } from "./prizes";
import type { PublishedTeam } from "./publishedTeams";
import { roundsToFinal, sideTeam, standings, winnerOf, type Poll, type Series } from "./series";
import { offerUndo } from "./undo";

export type Award = { unit: string; user_id: string | null; winner: string; category: PrizePool; pick_no: number | null; awarded_at: string };
export type Spin = { id: number; entries: WheelEntry[]; winner_user: string | null; winner: string; created_at: string };
export type WheelEntry = { user_id: string; name: string; tickets: number };
export type Placed = { place: number; team: number; name: string; color: string; players: PublishedTeam["players"]; gamesWon: number };

const live = (table: string, load: () => void) => {
  const ch = supabase.channel(`${table}-` + Math.random().toString(36).slice(2))
    .on("postgres_changes", { event: "*", schema: "public", table }, load)
    .subscribe((s) => s === "SUBSCRIBED" && load());
  return () => { supabase.removeChannel(ch); };
};

export function useAwards() {
  const [rows, setRows] = useState<Award[] | null>(null);
  useEffect(() => {
    const load = () => supabase.from("prize_awards").select("*").order("awarded_at").then(({ data, error }) => !readFailed(error, load) && data && setRows(data as Award[]));
    load();
    return live("prize_awards", load);
  }, []);
  return rows;
}

/** The latest spin of the wheel (the overlay spins to it when it changes). undefined until loaded. */
export function useLatestSpin() {
  const [spin, setSpin] = useState<Spin | null | undefined>(undefined);
  useEffect(() => {
    const load = () => supabase.from("prize_spins").select("*").order("id", { ascending: false }).limit(1).maybeSingle().then(({ data, error }) => { if (!readFailed(error, load)) setSpin((data as Spin | null) ?? null); });
    load();
    return live("prize_spins", load);
  }, []);
  return spin;
}

export const unitPrize = (unit: string): Prize | undefined => PRIZES.find((p) => p.slug === unit.split("#")[0]);
export const poolUnits = (pool: PrizePool) => prizeUnits().filter((u) => u.pool === pool);

export async function award(unit: string, winner: { user_id: string | null; name: string }, category: PrizePool, pick_no: number | null = null) {
  const { error } = await supabase.from("prize_awards").insert({ unit, user_id: winner.user_id, winner: winner.name, category, pick_no });
  if (error) throw new Error(/prize_awards_one_per_player/.test(error.message) ? `${winner.name} already has a prize from the draft or the wheel.` : /duplicate key/.test(error.message) ? "That item is already taken." : error.message);
  const p = unitPrize(unit);
  offerUndo(`${winner.name} gets the ${p?.name ?? unit}`, () => supabase.from("prize_awards").delete().eq("unit", unit));
}

/** The server picks who the wheel lands on (weighted by tickets) and keeps the record. */
export async function spinWheel(entries: WheelEntry[]) {
  const { data, error } = await supabase.rpc("prize_spin", { p_entries: entries });
  if (error) throw new Error(error.message);
  return data as WheelEntry & { spin: number };
}

/**
 * Final placings: the further a team got, the higher it places. The Grand Final's winner, then its loser, then the
 * semi-final losers, then the tiebreaker's loser, then the teams that didn't reach the playoffs; teams that went out
 * in the same round keep their group-table order (so a semi loser that was 2nd in the group finishes 3rd).
 * Before the final is done the list is provisional: teams still in it first, in group order.
 */
export function placements(series: Series[], teams: PublishedTeam[]): { list: Placed[]; final: boolean } {
  const rows = standings(series, teams.length);
  const gw = new Map(rows.map((r) => [r.team, r.gw]));
  const group = rows.map((r) => r.team);
  const ko = series.filter((s) => s.stage === "playoff" || s.stage === "final");
  const out = new Map<number, number>(); // team → rounds from the final of the set it lost (0: lost the final)
  const inKo = new Set<number>();
  for (const s of ko) {
    const a = sideTeam(s, "a", series, teams.length), b = sideTeam(s, "b", series, teams.length);
    for (const t of [a, b]) if (t !== null) inKo.add(t);
    const w = winnerOf({ ...s, team_a: a, team_b: b });
    if (w !== null && a !== null && b !== null) out.set(w === a ? b : a, roundsToFinal(s, series));
  }
  const key = (t: number) => out.get(t) ?? (inKo.has(t) ? -1 : Infinity);
  const order = [...group].sort((x, y) => key(x) - key(y) || group.indexOf(x) - group.indexOf(y));
  const gf = ko.find((s) => s.stage === "final");
  const final = !!gf && winnerOf({ ...gf, team_a: sideTeam(gf, "a", series, teams.length), team_b: sideTeam(gf, "b", series, teams.length) }) !== null;
  const list = order.map((t, i) => ({ place: i + 1, team: t, name: teams[t]?.name ?? `Team ${t + 1}`, color: teams[t]?.color ?? "#888", players: teams[t]?.players ?? [], gamesWon: gw.get(t) ?? 0 }));
  return { list, final };
}

/** Tickets on the wheel: 4th place 3, 5th 2, 6th 1, plus one per game their team won. */
export const ticketsFor = (place: number, gamesWon: number) => Math.max(1, 7 - place) + gamesWon;

/** Who's on the wheel now: players of teams placed 4th and below, minus anyone who already has a draft or wheel item. */
export function wheelEntries(list: Placed[], awards: Award[]): WheelEntry[] {
  const done = new Set(awards.filter((a) => a.category === "draft" || a.category === "wheel").map((a) => a.user_id));
  return list.filter((t) => t.place >= 4).flatMap((t) => t.players.filter((p) => !done.has(p.user_id)).map((p) => ({ user_id: p.user_id, name: p.name, tickets: ticketsFor(t.place, t.gamesWon) })));
}

/** Every MVP vote of the event (not just the latest polls), live. */
export function useMvpPolls() {
  const [rows, setRows] = useState<Poll[] | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => supabase.from("polls").select("*").eq("purpose", "mvp").then(({ data, error }) => { if (!readFailed(error, load) && alive && data) setRows(data as Poll[]); });
    const off = live("polls", load);
    return () => { alive = false; off(); };
  }, []);
  return rows;
}

export type MvpScore = { votes: number; wins: number };
const norm = (s: string) => s.trim().toLowerCase();
/**
 * Every player's MVP votes over the event: the votes they got in every finished MVP vote (open
 * ones don't count yet), and how many of those votes they won. Keyed by name, lower case.
 */
export function mvpVotes(polls: Poll[]): Map<string, MvpScore> {
  const out = new Map<string, MvpScore>();
  for (const p of polls) {
    if (p.purpose !== "mvp" || p.status === "open" || p.status === "draft") continue;
    const counts = p.options.map((_, i) => Number(p.counts?.[i] ?? 0));
    const top = Math.max(0, ...counts);
    p.options.forEach((o, i) => {
      const who = norm(p.ref?.[i] ?? o);
      const r = out.get(who) ?? { votes: 0, wins: 0 };
      r.votes += counts[i];
      if (top > 0 && counts[i] === top && counts.indexOf(top) === i) r.wins++;
      out.set(who, r);
    });
  }
  return out;
}
export const mvpOf = (mvp: Map<string, MvpScore>, name: string): MvpScore => mvp.get(norm(name)) ?? { votes: 0, wins: 0 };

/**
 * The draft: whose turn (the first of the top 3 teams with someone still to pick), the pick number,
 * and that team's players still to pick, in order: most MVP votes first, then most MVP awards, then
 * the roster order. The first of them picks now.
 */
export function draftTurn(list: Placed[], awards: Award[], mvp: Map<string, MvpScore> = new Map()) {
  const picked = new Set(awards.filter((a) => a.category === "draft").map((a) => a.user_id));
  const team = list.slice(0, 3).find((t) => t.players.some((p) => !picked.has(p.user_id))) ?? null;
  const waiting = team ? team.players.filter((p) => !picked.has(p.user_id)) : [];
  const rank = (p: (typeof waiting)[number]) => mvpOf(mvp, p.name);
  const ordered = waiting.map((p, i) => ({ p, i })).sort((a, b) => rank(b.p).votes - rank(a.p).votes || rank(b.p).wins - rank(a.p).wins || a.i - b.i).map((x) => x.p);
  return { team, waiting: ordered, pick: awards.filter((a) => a.category === "draft").length + 1 };
}
