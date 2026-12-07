// Best caster vote in two rounds (migrations 0055, 0100): round 1 is the best caster, round 2 a separate vote for the
// runner-up with the best caster taken out. In each round everyone signed in votes once (and can change it while it's
// open) for anyone on the casting desk, never themselves. The crew opens, closes and reveals each round, and starts
// round 2 once round 1 is revealed (picking the best caster themselves if round 1 tied).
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

export type CasterRound = 1 | 2;
export type CasterState = { status: AwardStatus; round: CasterRound; best: string | null };

/** The vote's state, live: the round (1 best caster, 2 runner-up), whether it's closed, open or revealed, and
 *  round 1's winner once round 2 has started. */
export function useCasterState() {
  const [st, setSt] = useState<CasterState | null>(null);
  useEffect(() => {
    const load = () => supabase.from("caster_award").select("status, round, best").eq("id", 1).maybeSingle()
      .then(({ data, error }) => {
        if (readFailed(error, load)) return;
        const d = data as { status: AwardStatus; round: number | null; best: string | null } | null;
        setSt({ status: d?.status ?? "closed", round: d?.round === 2 ? 2 : 1, best: d?.best ?? null });
      });
    load();
    return live("caster_award", load);
  }, []);
  return st;
}
/** The current round's status (closed, open or revealed), live. */
export function useCasterAward() {
  return useCasterState()?.status ?? null;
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

/** A round's count (default: the current round): public once that round is revealed, the crew's any time. */
export function useCasterResults(status: AwardStatus | null, round?: CasterRound, key?: unknown) {
  const [rows, setRows] = useState<CasterResult[] | null>(null);
  useEffect(() => {
    const load = () => supabase.rpc("best_caster_results", round ? { p_round: round } : {}).then(({ data, error }) => { if (!readFailed(error, load)) setRows((data as CasterResult[] | null) ?? []); });
    load();
    return live("caster_votes", load);
  }, [status, round, key]);
  return rows;
}

/** The viewer's own vote in a round (the caster's user id), live. */
export function useMyCasterVote(userId: string | undefined, round: CasterRound = 1) {
  const [mine, setMine] = useState<string | null>(null);
  useEffect(() => {
    setMine(null);
    if (!userId) return;
    const load = () => supabase.from("caster_votes").select("caster").eq("voter", userId).eq("round", round).maybeSingle()
      .then(({ data, error }) => { if (!readFailed(error, load)) setMine((data as { caster: string } | null)?.caster ?? null); });
    load();
    return live("caster_votes", load);
  }, [userId, round]);
  return mine;
}

/**
 * Both awards from the two rounds, in casterPlaces' shape: `first` is round 1's winner (once revealed; from round 2
 * on, the one the crew took into it), `second` round 2's winner once revealed. A tie is never decided by name: `tie`
 * lists everyone level for the place in question (`tieFor` 1 or 2) and the crew decides. `shown`: anything public yet.
 */
export function useCasterWinners() {
  const st = useCasterState();
  const r1 = useCasterResults(st?.status ?? null, 1, st?.round);
  const r2 = useCasterResults(st?.status ?? null, 2, st?.round);
  const none = { first: null as CasterResult | null, second: null as CasterResult | null, tie: [] as CasterResult[], tieFor: null as 1 | 2 | null };
  if (!st) return { state: null, shown: false, round1: r1, round2: r2, ...none };
  const shown1 = st.round === 2 || st.status === "revealed";
  const shown2 = st.round === 2 && st.status === "revealed";
  if (!shown1) return { state: st, shown: false, round1: r1, round2: r2, ...none };
  if (st.round === 1) {
    const top = (r1 ?? []).filter((x) => x.votes > 0);
    if (top.length >= 2 && top[0].votes === top[1].votes) return { state: st, shown: true, round1: r1, round2: r2, ...none, tie: top.filter((x) => x.votes === top[0].votes), tieFor: 1 as const };
    return { state: st, shown: true, round1: r1, round2: r2, ...none, first: top[0] ?? null };
  }
  const first = (r1 ?? []).find((x) => x.user_id === st.best) ?? null;
  if (!shown2) return { state: st, shown: true, round1: r1, round2: r2, ...none, first };
  const top2 = (r2 ?? []).filter((x) => x.votes > 0);
  if (top2.length >= 2 && top2[0].votes === top2[1].votes) return { state: st, shown: true, round1: r1, round2: r2, ...none, first, tie: top2.filter((x) => x.votes === top2[0].votes), tieFor: 2 as const };
  return { state: st, shown: true, round1: r1, round2: r2, ...none, first, second: top2[0] ?? null };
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

const STATUS_TEXT: Record<CasterRound, Record<AwardStatus, string>> = {
  1: { closed: "Best caster vote closed", open: "Best caster vote opened", revealed: "Best caster revealed" },
  2: { closed: "Runner-up caster vote closed", open: "Runner-up caster vote opened", revealed: "Runner-up caster revealed" },
};
/** Crew: open, close or reveal the current round. Undo puts it back as it was. */
export async function setCasterAward(to: AwardStatus, was: AwardStatus, round: CasterRound = 1) {
  const { error } = await supabase.rpc("set_caster_award", { p_status: to });
  if (error) throw new Error(error.message);
  offerUndo(STATUS_TEXT[round][to], () => supabase.rpc("set_caster_award", { p_status: was }));
}
/** Crew: start round 2 (the runner-up vote, open) with `best` out of it. Undo goes back to round 1's revealed result. */
export async function startRunnerUpVote(best: { user_id: string; name: string }) {
  const { error } = await supabase.rpc("set_caster_round", { p_round: 2, p_best: best.user_id });
  if (error) throw new Error(error.message);
  offerUndo(`Runner-up caster vote opened (${best.name} is best caster)`, () => supabase.rpc("set_caster_round", { p_round: 1 }));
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
