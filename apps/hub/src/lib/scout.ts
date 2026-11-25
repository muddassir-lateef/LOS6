// The Crowd Scouting Report (migration 0071): anyone signed in rates the players (Strategy, Macro,
// Micro, Teamwork, 1-10), places them in tiers (S to D) and puts the teams in order. One switch
// opens and locks it (dashboard → Graphics → Crowd scouting, or Copilot). Only totals are shown,
// and a player's numbers only once enough people rated them (scout_state.min_ratings).
// The totals feed the crowd views on stream: expectations vs the real table, the crowd's ratings.

import { useEffect, useState } from "react";
import type { BroadcastAction } from "./actions";
import { supabase } from "./auth";
import { readFailed } from "./net";
import { offerUndo } from "./undo";

export const SKILLS = [
  { key: "strategy", label: "Strategy", hint: "Game plan, build orders, reading the opponent" },
  { key: "macro", label: "Macro", hint: "Economy, production, never idle" },
  { key: "micro", label: "Micro", hint: "Fights, unit control, raids" },
  { key: "teamwork", label: "Teamwork", hint: "Calls, helping allies, playing for the team" },
] as const;
export type Skill = (typeof SKILLS)[number]["key"];
export const TIERS = ["S", "A", "B", "C", "D"] as const;
export type Tier = (typeof TIERS)[number];

export type ScoutState = { open: boolean; coins: number; min_ratings: number; answers_at: string | null; updated_at: string };
export type ScoutPlayer = {
  id: string; team: number; name: string; n: number; n_crowd: number; n_players: number; tier_n: number; shown: boolean;
  tier: number | null; strategy: number | null; macro: number | null; micro: number | null; teamwork: number | null;
  overall: number | null; split: number | null; crowd: number | null; by_players: number | null;
};
export type ScoutTeam = { team: number; n: number; avg_place: number; firsts: number };
export type ScoutResults = { open: boolean; coins: number; min: number; respondents: number; by_players: number; players: ScoutPlayer[]; teams: ScoutTeam[] };
export type Rating = Record<Skill, number>;
export type MyScout = { teamOrder: number[]; tiers: Record<string, Tier>; ratings: Record<string, Rating>; submittedAt: string | null; paid: boolean };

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
  for (const x of (rat.data ?? []) as ({ player_id: string } & Rating)[]) ratings[x.player_id] = { strategy: x.strategy, macro: x.macro, micro: x.micro, teamwork: x.teamwork };
  const r = resp.data as { team_order: number[]; tiers: Record<string, Tier>; submitted_at: string } | null;
  return { teamOrder: r?.team_order ?? [], tiers: r?.tiers ?? {}, ratings, submittedAt: r?.submitted_at ?? null, paid: !!paid.data?.length };
}

export type SubmitResult = { rated: number; tiered: number; teams: number; coins: number; paid: boolean; needs: "teams" | "players" | null };
export async function submitScout(m: Pick<MyScout, "teamOrder" | "tiers" | "ratings">): Promise<SubmitResult> {
  const { data, error } = await supabase.rpc("scout_submit", {
    p_team_order: m.teamOrder,
    p_tiers: m.tiers,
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
  return open ? "The scouting report is open: anyone signed in can fill it in." : "The scouting report is locked: answers are frozen.";
}

// ---------------------------------------------------------------- reading the totals

/** S = 5 … D = 1 back to a letter (the nearest tier). */
export const tierLetter = (score: number | null) => (score === null ? null : TIERS[Math.min(4, Math.max(0, Math.round(5 - score)))]);
/** The crowd's ranking of the players: by overall rating (only those shown), best first. */
export const crowdRanking = (r: ScoutResults) => r.players.filter((p) => p.shown && p.overall !== null).sort((a, b) => b.overall! - a.overall! || (b.tier ?? 0) - (a.tier ?? 0));
/** The crowd's team order: average place, best first. */
export const crowdTeamOrder = (r: ScoutResults) => [...r.teams].sort((a, b) => a.avg_place - b.avg_place || b.firsts - a.firsts);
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
      description: "The Crowd Scouting Report: open or locked, how many filled it in (and how many were players), the crowd's team order (average place), the crowd's top-rated players with Strategy/Macro/Micro/Teamwork (1-10) and tier, where the crowd is most split, and where the players see someone differently from the crowd. Only totals (never anyone's own answers). Read-only.",
      run: async () => {
        const r = await scoutResults();
        const top = crowdRanking(r).slice(0, 8).map((p, i) => `${i + 1}. ${p.name} (${names(p.team)}): ${p.overall} overall · strategy ${p.strategy} · macro ${p.macro} · micro ${p.micro} · teamwork ${p.teamwork}${p.tier !== null ? ` · tier ${tierLetter(p.tier)}` : ""} (${p.n} ratings)`);
        const teams = crowdTeamOrder(r).map((t, i) => `${i + 1}. ${names(t.team)} (average place ${t.avg_place}, picked 1st by ${t.firsts})`);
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
