// The Crowd Scouting Report (migrations 0071, 0073): anyone signed in taps the players they know and
// rates each from 1 to 10 on Strategy, Economy, Army and Teamwork (the ones not tapped aren't rated). One switch opens and
// locks it (dashboard → Graphics → Crowd scouting, or Copilot). Only totals are shown (a player's from
// scout_state.min_ratings ratings: 1, so from the first answer). The crowd's team order is
// each team's average rating. The totals feed the crowd views on stream.

import { useEffect, useState } from "react";
import type { BroadcastAction } from "./actions";
import { supabase } from "./auth";
import { readFailed } from "./net";
import { offerUndo } from "./undo";

export const SKILLS = [
  { key: "strategy", label: "Strategy", hint: "Game plan, build orders, reading the opponent" },
  { key: "macro", label: "Economy", hint: "Villagers, production, booming, never idle" },
  { key: "micro", label: "Army", hint: "Army control: fights, unit control, raids" },
  { key: "teamwork", label: "Teamwork", hint: "Calls, helping allies, playing for the team" },
] as const;
export type Skill = (typeof SKILLS)[number]["key"];

/** Crowd scouting is one page to a visitor: the form (/scout, "Rate players") and the results (/scouting) share these tabs. */
export const SCOUT_TABS = [
  { id: "rate", label: "Rate players", glyph: "polls" },
  { id: "overview", label: "Overview", glyph: "leaderboard" },
  { id: "roasts", label: "Roasts" },
  { id: "memes", label: "Memes" },
  { id: "players", label: "Players", glyph: "teams" },
  { id: "skills", label: "Skills" },
  { id: "teams", label: "Teams" },
  { id: "talk", label: "Talking points" },
  { id: "table", label: "Crowd vs table" },
  { id: "compare", label: "Compare" },
] as const;
export type ScoutTab = (typeof SCOUT_TABS)[number]["id"];
/** Where a tab lives: the form on /scout, everything else on /scouting. */
export const scoutTabHref = (t: ScoutTab) => (t === "rate" ? "/scout" : t === "overview" ? "/scouting" : `/scouting#${t}`);

export type ScoutState = { open: boolean; coins: number; min_ratings: number; answers_at: string | null; updated_at: string };
export type ScoutPlayer = {
  id: string; team: number; name: string; n: number; n_crowd: number; n_players: number; shown: boolean;
  strategy: number | null; macro: number | null; micro: number | null; teamwork: number | null;
  overall: number | null; split: number | null; crowd: number | null; by_players: number | null;
};
/** A team in the crowd's eyes: the average overall of its players with enough ratings (n of them). */
export type ScoutTeam = { team: number; n: number; rating: number };
export type ScoutResults = { open: boolean; coins: number; min: number; respondents: number; by_players: number; players: ScoutPlayer[]; teams: ScoutTeam[] };
export type Rating = Record<Skill, number>;
export type MyScout = { ratings: Record<string, Rating>; submittedAt: string | null; paid: boolean };

/** The switch (open or locked), live. */
export function useScoutState() {
  const [st, setSt] = useState<ScoutState | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => supabase.from("scout_state").select("*").eq("id", 1).maybeSingle().then(({ data, error }) => { if (!readFailed(error, load) && alive && data) setSt(data as ScoutState); });
    const ch = supabase.channel("scout-state-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "scout_state" }, load)
      .subscribe((s) => s === "SUBSCRIBED" && load());
    return () => { alive = false; supabase.removeChannel(ch); };
  }, []);
  return st;
}

export async function scoutResults(): Promise<ScoutResults> {
  const { data, error } = await supabase.rpc("scout_results");
  if (error) throw new Error(error.message);
  return data as ScoutResults;
}

/** The totals, live: read again whenever someone sends answers or the switch changes (overlays, TVs, dashboard). */
export function useScoutResults() {
  const [r, setR] = useState<ScoutResults | null>(null);
  useEffect(() => {
    let alive = true;
    let t: ReturnType<typeof setTimeout> | undefined;
    const load = () => scoutResults().then((x) => alive && setR(x), () => {});
    const soon = () => { clearTimeout(t); t = setTimeout(load, 800); }; // a burst of answers: one read
    const ch = supabase.channel("scout-results-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "scout_state" }, soon)
      .subscribe((s) => s === "SUBSCRIBED" && load());
    return () => { alive = false; clearTimeout(t); supabase.removeChannel(ch); };
  }, []);
  return r;
}

/** Your own answers (to fill the form back in), and whether the coins were paid. */
export async function loadMyScout(me: string): Promise<MyScout> {
  const [resp, rat, paid] = await Promise.all([
    supabase.from("scout_responses").select("*").eq("user_id", me).maybeSingle(),
    supabase.from("scout_ratings").select("*").eq("user_id", me),
    supabase.from("coin_ledger").select("id").eq("user_id", me).eq("reason", "scout").limit(1),
  ]);
  if (resp.error) throw new Error(resp.error.message);
  const ratings: Record<string, Rating> = {};
  for (const x of (rat.data ?? []) as ({ player_id: string } & Rating)[]) ratings[x.player_id] = { strategy: Number(x.strategy), macro: Number(x.macro), micro: Number(x.micro), teamwork: Number(x.teamwork) };
  const r = resp.data as { submitted_at: string } | null;
  return { ratings, submittedAt: r?.submitted_at ?? null, paid: !!paid.data?.length };
}

export type SubmitResult = { rated: number; coins: number; paid: boolean; needs: "players" | null };
/** Coins need this many players placed on the lines. */
export const COINS_FROM = 3;
export async function submitScout(m: Pick<MyScout, "ratings">): Promise<SubmitResult> {
  const { data, error } = await supabase.rpc("scout_submit", {
    p_team_order: [],
    p_tiers: {},
    p_ratings: Object.entries(m.ratings).map(([player, r]) => ({ player, ...r })),
  });
  if (error) throw new Error(error.message);
  return data as SubmitResult;
}

/** Open or lock the form (crew). Undo puts it back. */
export async function setScoutOpen(open: boolean, me: string | null, undo = true) {
  const { error } = await supabase.from("scout_state").update({ open, updated_at: new Date().toISOString(), updated_by: me }).eq("id", 1);
  if (error) throw new Error(error.message);
  if (undo) offerUndo(open ? "Scouting report opened" : "Scouting report locked", () => { void setScoutOpen(!open, me, false); });
  return open ? "The scouting report is open: anyone signed in can fill it in, and the fantasy prices move with it." : "The scouting report is locked: answers and the fantasy prices are frozen.";
}

// ---------------------------------------------------------------- reading the totals

/** The crowd's ranking of the players: by overall rating (only those shown), best first. */
export const crowdRanking = (r: ScoutResults) => r.players.filter((p) => p.shown && p.overall !== null).sort((a, b) => Number(b.overall) - Number(a.overall));
/** The crowd's team order: the teams' average rating, best first. */
export const crowdTeamOrder = (r: ScoutResults) => [...r.teams].sort((a, b) => Number(b.rating) - Number(a.rating));
/** Where the crowd disagrees most: the widest spread of overall marks. */
export const mostSplit = (r: ScoutResults, n = 3) => r.players.filter((p) => p.shown && p.split !== null).sort((a, b) => b.split! - a.split!).slice(0, n);
/** Players and crowd see a player differently (both counted), biggest gap first. */
export const playersVsCrowd = (r: ScoutResults, n = 3) => r.players.filter((p) => p.crowd !== null && p.by_players !== null).map((p) => ({ p, gap: p.by_players! - p.crowd! })).sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap)).slice(0, n);

/**
 * Expectations vs reality for the teams: the crowd's place against the table's (from `table`, team
 * indexes best first). gap > 0: doing better than the crowd expected.
 */
export function teamGaps(r: ScoutResults, table: number[]) {
  const crowd = crowdTeamOrder(r).map((t) => t.team);
  return table.map((team, i) => ({ team, place: i + 1, crowdPlace: crowd.indexOf(team) + 1 || null, gap: crowd.includes(team) ? crowd.indexOf(team) - i : 0 }));
}

/** Copilot: read the totals, and open or lock the form (Allow first). */
export function scoutActions(me: string | null, names: (team: number) => string): BroadcastAction[] {
  return [
    { id: "scout.read", label: "Crowd scouting report", risk: "safe",
      description: "The Crowd Scouting Report: open or locked, how many filled it in (and how many were players), the crowd's team order (each team's average rating), the crowd's top-rated players with Strategy/Economy (macro)/Army (micro)/Teamwork (1-10), where the crowd is most split, and where the players see someone differently from the crowd. Only totals (never anyone's own answers). Read-only.",
      run: async () => {
        const r = await scoutResults();
        const top = crowdRanking(r).slice(0, 8).map((p, i) => `${i + 1}. ${p.name} (${names(p.team)}): ${p.overall} overall · strategy ${p.strategy} · economy ${p.macro} · army ${p.micro} · teamwork ${p.teamwork} (${p.n} ratings)`);
        const teams = crowdTeamOrder(r).map((t, i) => `${i + 1}. ${names(t.team)} (team rating ${t.rating}, from ${t.n} rated players)`);
        const split = mostSplit(r).map((p) => `${p.name} (spread ${p.split})`);
        const pvc = playersVsCrowd(r).map(({ p, gap }) => `${p.name}: players ${p.by_players}, crowd ${p.crowd} (${gap > 0 ? "+" : ""}${gap.toFixed(1)})`);
        return [
          `Scouting report: ${r.open ? "OPEN" : "LOCKED"} · ${r.respondents} answered (${r.by_players} players) · ${r.coins} Indy Coins for filling it in · numbers show from ${r.min} ratings.`,
          teams.length ? `Crowd's team order:\n${teams.join("\n")}` : "No team orders yet.",
          top.length ? `Crowd's top players:\n${top.join("\n")}` : "No player has enough ratings to show yet.",
          split.length ? `Most split: ${split.join(", ")}` : "",
          pvc.length ? `Players vs crowd: ${pvc.join("; ")}` : "",
        ].filter(Boolean).join("\n");
      } } as BroadcastAction,
    { id: "scout.open", label: "Open or lock the scouting report", risk: "sensitive",
      description: "Open the Crowd Scouting Report (anyone signed in can fill it in or change their answers) or lock it (answers frozen). Can be undone.",
      params: [{ name: "open", type: "boolean", description: "true = open, false = lock" }],
      preview: (a) => (a?.open === false || a?.open === "false" ? "Lock the scouting report (answers frozen)." : "Open the scouting report for everyone signed in."),
      run: async (a) => setScoutOpen(!(a?.open === false || a?.open === "false"), me) } as BroadcastAction,
  ];
}
