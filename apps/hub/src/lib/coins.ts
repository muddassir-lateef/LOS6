// Indie Coin on the client: the viewer's wallet, the public leaderboard and the
// winners of a settled prediction. All the coin rules live in the database
// (supabase/migrations/0032_indie_coins.sql); this only reads them.

import { useEffect, useState } from "react";
import { supabase } from "./auth";
import type { Poll } from "./series";

export const START_COINS = 1000;
export const MIN_STAKE = 10;
export const VOTE_REWARD = 10;
/** Right callers always get at least this multiple of their stake back. */
export const MIN_ODDS = 1.5;

export type Wallet = { coins: number; staked: number; rank: number | null; players: number };
export type LeaderRow = { rank: number; name: string; avatar_url: string | null; coins: number; right_calls: number; is_me: boolean };
export type Winner = { name: string; avatar_url: string | null; stake: number; payout: number };

export const coinFmt = (n: number) => Math.round(n).toLocaleString("en-US");

/** Total coins staked on a prediction, and per option. */
export function pot(p: Poll) {
  const per = p.options.map((_, i) => Number(p.pots?.[i] ?? 0));
  return { total: per.reduce((a, b) => a + b, 0), per };
}

/** What 1 coin on option i pays if it's right, as things stand (the pot keeps moving until it locks). */
export function oddsFor(p: Poll, i: number, extraStake = 0) {
  const { total, per } = pot(p);
  const on = per[i] + extraStake;
  if (!on) return null;
  return Math.max((total + extraStake) / on, MIN_ODDS);
}
export const oddsLabel = (x: number | null) => (x === null ? "—" : `${x >= 10 ? Math.round(x) : x.toFixed(1)}×`);

/**
 * Re-runs `load` now, whenever a poll changes (votes, locks and payouts all touch the
 * polls table) and every `ms` as a fallback.
 */
function usePollDriven(load: () => void, ms: number, deps: unknown[]) {
  useEffect(() => {
    load();
    const ch = supabase.channel("coins-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "*", schema: "public", table: "polls" }, () => load())
      .subscribe();
    const t = setInterval(load, ms);
    return () => { supabase.removeChannel(ch); clearInterval(t); };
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
