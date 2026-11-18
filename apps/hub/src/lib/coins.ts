// Indy Coin on the client: the viewer's wallet, the public leaderboard and the
// winners of a settled prediction. All the coin rules live in the database
// (supabase/migrations/0032_indie_coins.sql); this only reads them.

import { useEffect, useState } from "react";
import { supabase } from "./auth";
import { everyWhileShown } from "./net";
import type { Poll } from "./series";

import { COMEBACK, FINAL_JACKPOT, HOUSE_BONUS, MIN_STAKE, START_COINS, VOTE_REWARD } from "./coinRules";
export { COMEBACK, FINAL_JACKPOT, HOUSE_BONUS, MIN_STAKE, START_COINS, VOTE_REWARD };

export type Wallet = { coins: number; staked: number; rank: number | null; players: number };
export type LeaderRow = { rank: number; name: string; avatar_url: string | null; coins: number; right_calls: number; is_me: boolean };
export type Winner = { name: string; avatar_url: string | null; stake: number; payout: number };

export const coinFmt = (n: number) => Math.round(n).toLocaleString("en-US");

/** Total coins staked on a prediction, and per option. */
export function pot(p: Poll) {
  const per = p.options.map((_, i) => Number(p.pots?.[i] ?? 0));
  return { total: per.reduce((a, b) => a + b, 0), per };
}

/** The house's top-up on a prediction (100, or the Grand Final jackpot). */
export const houseBonus = (p: Poll) => p.house_bonus ?? 0;

/**
 * What 1 coin on option i pays if it's right, as things stand (the pot keeps moving until it locks):
 * a share of the whole pot by stake, plus a share of the house top-up of at most 1 more per coin
 * (the database's rule, migration 0054).
 */
export function oddsFor(p: Poll, i: number, extraStake = 0) {
  const { total, per } = pot(p);
  const on = per[i] + extraStake;
  if (!on) return null;
  return (total + extraStake) / on + Math.min(1, houseBonus(p) / on);
}
export const oddsLabel = (x: number | null) => (x === null ? "—" : `${x >= 10 ? Math.round(x) : x.toFixed(1)}×`);

/**
 * Re-runs `load` now, after polls change (votes, locks and payouts all touch the polls table) and
 * every `ms` as a fallback. A burst of changes (everyone voting in a 3-minute window rewrites the
 * poll's counts each time) becomes one reload per screen, 2 to 6 s later at a random moment, so a
 * hall full of phones doesn't hit the server at once. The viewer's own vote refreshes directly.
 */
function usePollDriven(load: () => void, ms: number, deps: unknown[]) {
  useEffect(() => {
    load();
    let pending: ReturnType<typeof setTimeout> | null = null;
    const soon = () => {
      if (pending) return;
      pending = setTimeout(() => { pending = null; load(); }, 2000 + Math.random() * 4000);
    };
    const ch = supabase.channel("coins-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "*", schema: "public", table: "polls" }, soon)
      .subscribe();
    const stop = everyWhileShown(load, ms);
    return () => { supabase.removeChannel(ch); stop(); if (pending) clearTimeout(pending); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

/** The signed-in viewer's coins. `refresh` after voting to update straight away. */
export function useWallet(userId: string | undefined) {
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const load = () => {
    if (!userId) return;
    supabase.rpc("my_coins").then(({ data }) => data && setWallet(data as Wallet));
  };
  usePollDriven(load, 30_000, [userId]);
  // comeback coins: once a day the database tops anyone under 100 back up (does nothing otherwise)
  useEffect(() => {
    if (!userId) return;
    supabase.rpc("claim_comeback").then(({ data }) => { if (Number(data) > 0) load(); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);
  return { wallet, refresh: load };
}

/** Top holders. Public, so overlays and the venue TV can show it. */
export function useLeaderboard(n = 10, ms = 20_000) {
  const [rows, setRows] = useState<LeaderRow[] | null>(null);
  usePollDriven(() => {
    supabase.rpc("coin_leaderboard", { n }).then(({ data }) => data && setRows(data as LeaderRow[]));
  }, ms, [n]);
  return rows;
}

/** The biggest winners of a settled prediction (empty until it's settled). */
export function usePollWinners(poll: Poll | null | undefined, n = 5) {
  const [rows, setRows] = useState<Winner[]>([]);
  const id = poll?.kind === "predict" && poll.answer !== null ? poll.id : null;
  useEffect(() => {
    if (!id) return setRows([]);
    let alive = true;
    supabase.rpc("poll_winners", { p_poll: id, n }).then(({ data }) => alive && data && setRows(data as Winner[]));
    return () => { alive = false; };
  }, [id, n, poll?.answer]);
  return rows;
}

/** The most recent settled prediction (for "last result" panels). */
export const lastSettled = (polls: Poll[]) => polls.find((p) => p.kind === "predict" && p.answer !== null) ?? null;
