// Best caster vote (migration 0055): everyone signed in votes once (and can change it while it's
// open) for the best caster; candidates are everyone on the casting desk; nobody votes for
// themselves. The crew opens, closes and reveals it; the top two win (best caster, runner-up).
// Also the coin champion (migration 0054), for the Champions scene.

import { useEffect, useState } from "react";
import { supabase } from "./auth";
import { everyWhileShown, readFailed } from "./net";
import { offerUndo } from "./undo";

export type AwardStatus = "closed" | "open" | "revealed";
export type Candidate = { user_id: string; name: string; avatar_url: string | null; series: number };
export type CasterResult = { user_id: string; name: string; avatar_url: string | null; votes: number };

const live = (table: string, load: () => void) => {
  const ch = supabase.channel(`${table}-` + Math.random().toString(36).slice(2))
    .on("postgres_changes", { event: "*", schema: "public", table }, load)
    .subscribe((s) => s === "SUBSCRIBED" && load());
  return () => { supabase.removeChannel(ch); };
};

/** Whether the vote is closed, open or revealed, live. */
export function useCasterAward() {
  const [status, setStatus] = useState<AwardStatus | null>(null);
  useEffect(() => {
    const load = () => supabase.from("caster_award").select("status").eq("id", 1).maybeSingle()
      .then(({ data, error }) => { if (!readFailed(error, load)) setStatus(((data as { status: AwardStatus } | null)?.status) ?? "closed"); });
    load();
    return live("caster_award", load);
  }, []);
  return status;
}

export function useCandidates() {
  const [rows, setRows] = useState<Candidate[] | null>(null);
  useEffect(() => {
    const load = () => supabase.rpc("caster_candidates").then(({ data, error }) => { if (!readFailed(error, load)) setRows((data as Candidate[] | null) ?? []); });
    load();
    return live("series_casters", load);
  }, []);
  return rows;
}

/** The count: everyone once revealed, the crew any time (empty otherwise). */
export function useCasterResults(status: AwardStatus | null) {
  const [rows, setRows] = useState<CasterResult[] | null>(null);
  useEffect(() => {
    const load = () => supabase.rpc("best_caster_results").then(({ data, error }) => { if (!readFailed(error, load)) setRows((data as CasterResult[] | null) ?? []); });
    load();
    return live("caster_votes", load);
  }, [status]);
  return rows;
}

/** The viewer's own vote (the caster's user id), live. */
export function useMyCasterVote(userId: string | undefined) {
  const [mine, setMine] = useState<string | null>(null);
  useEffect(() => {
    if (!userId) return;
    const load = () => supabase.from("caster_votes").select("caster").eq("voter", userId).maybeSingle()
      .then(({ data, error }) => { if (!readFailed(error, load)) setMine((data as { caster: string } | null)?.caster ?? null); });
    load();
    return live("caster_votes", load);
  }, [userId]);
  return mine;
}

/**
 * Best caster and runner-up from the count. A tie is never decided by name: `tie` lists everyone
 * level for the place in question (`tieFor` 1 or 2), and the crew decides who gets which award.
 */
export function casterPlaces(results: CasterResult[] | null | undefined) {
  const r = (results ?? []).filter((x) => x.votes > 0);
  if (r.length >= 2 && r[0].votes === r[1].votes) {
    return { first: null, second: null, tie: r.filter((x) => x.votes === r[0].votes), tieFor: 1 as const };
  }
  if (r.length >= 3 && r[1].votes === r[2].votes) {
    return { first: r[0], second: null, tie: r.filter((x) => x.votes === r[1].votes), tieFor: 2 as const };
  }
  return { first: r[0] ?? null, second: r[1] ?? null, tie: [] as CasterResult[], tieFor: null };
}

export async function voteCaster(casterId: string) {
  const { error } = await supabase.rpc("vote_best_caster", { p_caster: casterId });
  if (error) throw new Error(error.message);
}

const STATUS_TEXT: Record<AwardStatus, string> = { closed: "Best caster vote closed", open: "Best caster vote opened", revealed: "Best caster revealed" };
/** Crew: open, close or reveal. Undo puts it back as it was. */
export async function setCasterAward(to: AwardStatus, was: AwardStatus) {
  const { error } = await supabase.rpc("set_caster_award", { p_status: to });
  if (error) throw new Error(error.message);
  offerUndo(STATUS_TEXT[to], () => supabase.rpc("set_caster_award", { p_status: was }));
}

/**
 * The coin champion and whether the race is over. Public. Before the final whistle: whoever leads the
 * prize race now; after it: the champion stored when the whistle blew (later sign-up or role changes
 * can't move it), with their account (user_id) for the Prizes tab.
 */
export function useCoinChampion() {
  const [champ, setChamp] = useState<{ user_id: string | null; name: string; avatar_url: string | null; coins: number; right_calls: number } | null>(null);
  const [final, setFinal] = useState(false);
  useEffect(() => {
    const load = async () => {
      const race = (await supabase.from("coin_race").select("frozen_at, champion_user, champion_name, champion_coins").eq("id", 1).maybeSingle()).data as
        { frozen_at: string | null; champion_user: string | null; champion_name: string | null; champion_coins: number | null } | null;
      const { data } = await supabase.rpc("coin_standings", { n: 50 });
      const rows = (data ?? []) as { prize_rank: number | null; name: string; avatar_url: string | null; coins: number; right_calls: number }[];
      setFinal(!!race?.frozen_at);
      if (race?.frozen_at) {
        const r = rows.find((x) => x.name === race.champion_name);
        setChamp(race.champion_name ? { user_id: race.champion_user, name: race.champion_name, avatar_url: r?.avatar_url ?? null, coins: race.champion_coins ?? 0, right_calls: r?.right_calls ?? 0 } : null);
      } else {
        const top = rows.find((x) => x.prize_rank === 1);
        setChamp(top ? { ...top, user_id: null } : null);
      }
    };
    load();
    const stop = everyWhileShown(load, 30_000);
    const off = live("coin_race", load);
    return () => { stop(); off(); };
  }, []);
  return { champ, final };
}
