// The fantasy league "My Team" (migrations 0079-0085): pick 3 players from different teams within 27 credits,
// one of them captain (×2). Prices come from Crowd scouting and move with it while the scouting report is
// open; locking the report (by hand, or the price lock date, whichever comes first) freezes them. Picks lock
// at the first match's scheduled start. A player scores their team's points × their price (team points: +3 a
// map won, +2 a series won, +1 more for a 2-0, +3 for beating a team the crowd rated higher). 50 Indy Coins
// for entering; 300/200/100 for the top 3, paid by hand or by the coin race's final whistle.
//   useFantasy()          everything, live: prices with how many picked each, the leaderboard, the state
//   submitFantasy()       enter or change your team (until the lock)
//   setFantasyOpen()      crew: open (freezing the prices) or close, with Undo
//   payFantasy()          crew: pay the top 3, with Undo
//   setPriceLock()        crew: move the price lock date (Crowd scouting locks then), with Undo
//   fantasyActions()      Copilot: read it, open or close it, move the price lock, pay out

import { useEffect, useState } from "react";
import { supabase } from "./auth";
import { readFailed } from "./net";
import { offerUndo } from "./undo";
import type { BroadcastAction } from "./actions";

export type FantasyPrice = { id: string; team: number; name: string; price: number; rating: number | null; owned: number; captained: number };
export type FantasyRow = { user_id: string; name: string; team_name: string | null; points: number; cost: number; over: boolean; at: string; picks: string[] | null; captain: string | null };
export type TeamPoints = Record<string, { points: number; maps: number; series: number; upsets: number }>;
export type Fantasy = {
  open: boolean; locked: boolean; lock_at: string | null; budget: number; picks: number; entry_coins: number; prizes: number[];
  priced_at: string | null; paid_at: string | null; entries: number;
  /** prices move while Crowd scouting is open; it locks by prices_lock_at at the latest, freezing them */
  prices_live: boolean; prices_lock_at: string | null; team_points: TeamPoints; prices: FantasyPrice[]; board: FantasyRow[];
};

export async function fantasyBoard(): Promise<Fantasy> {
  const { data, error } = await supabase.rpc("fantasy_board");
  if (error) throw error;
  return data as Fantasy;
}

/** The whole league, live: reloads when entries, the state or any result change. */
export function useFantasy() {
  const [f, setF] = useState<Fantasy | null>(null);
  useEffect(() => {
    let alive = true, t: ReturnType<typeof setTimeout> | null = null;
    const load = async () => {
      const { data, error } = await supabase.rpc("fantasy_board");
      if (readFailed(error, load) || !alive) return;
      setF(data as Fantasy);
    };
    const soon = () => { if (t) clearTimeout(t); t = setTimeout(() => void load(), 400); };
    const ch = supabase.channel("fantasy-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "*", schema: "public", table: "fantasy_entries" }, soon)
      .on("postgres_changes", { event: "*", schema: "public", table: "fantasy_state" }, soon)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "scout_state" }, soon)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "series" }, soon)
      .subscribe((s) => s === "SUBSCRIBED" && void load());
    return () => { alive = false; if (t) clearTimeout(t); supabase.removeChannel(ch); };
  }, []);
  return f;
}

export type FantasySubmit = { cost: number; coins: number; paid: boolean };
export async function submitFantasy(picks: string[], captain: string, name: string): Promise<FantasySubmit> {
  const { data, error } = await supabase.rpc("fantasy_submit", { p_picks: picks, p_captain: captain, p_name: name });
  if (error) throw new Error(error.message);
  return data as FantasySubmit;
}

/** A player's points: their team's points × their price, ×2 for the captain. */
export const playerPoints = (f: Fantasy, p: FantasyPrice, captain?: string | null) => (f.team_points[String(p.team)]?.points ?? 0) * p.price * (p.id === captain ? 2 : 1);

/** Crew: open (the prices freeze now, unless people have entered already) or close. Undo puts it back. */
export async function setFantasyOpen(open: boolean, undo = true) {
  const { data, error } = await supabase.rpc("fantasy_open", { p_open: open });
  if (error) throw new Error(error.message);
  if (undo) offerUndo(open ? "Fantasy league opened" : "Fantasy league closed", () => { void setFantasyOpen(!open, false); });
  const r = data as { repriced: boolean; entries: number };
  return open ? `The fantasy league is open${r.repriced ? ": prices frozen from the crowd's ratings now" : ""}.` : "The fantasy league is closed: no new entries or changes.";
}

/** Crew: move the price lock (Crowd scouting locks then, freezing the prices; a time already gone locks it now). Undo puts the old one back. */
export async function setPriceLock(at: string | null, undo = true) {
  const { data, error } = await supabase.rpc("fantasy_set_price_lock", { p_at: at });
  if (error) throw new Error(error.message);
  const r = data as { was: string | null; scout_open: boolean };
  if (undo) offerUndo("Price lock moved", () => { void setPriceLock(r.was, false); });
  return at ? `Crowd scouting and the fantasy prices lock ${lockWhen(at)}${r.scout_open ? "" : " (already locked now)"}.` : "No price lock date: Crowd scouting stays open until you lock it.";
}

/** A time in Lahore, short: "Fri 27 Nov, 11:59 pm". */
export const lockWhen = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Karachi", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }) : "–");

/** Crew: pay the top 3 their Indy Coins (once). Undo takes them back. */
export async function payFantasy(undo = true) {
  const { data, error } = await supabase.rpc("fantasy_payout", { p_undo: false });
  if (error) throw new Error(error.message);
  const paid = (data as { paid: { name: string; coins: number; points: number }[] }).paid;
  if (undo) offerUndo("Fantasy prizes paid", () => { void supabase.rpc("fantasy_payout", { p_undo: true }); });
  return paid.length ? `Paid: ${paid.map((p, i) => `${i + 1}. ${p.name} ${p.coins} coins (${p.points} pts)`).join(", ")}.` : "Nobody has any points yet: nothing paid.";
}

export function fantasyActions(): BroadcastAction[] {
  return [
    { id: "fantasy.read", label: "Fantasy league", risk: "safe",
      description: "The fantasy league (My Team): open or closed, locked or not, how many entered, the most-picked players and their prices (credits, from the crowd's ratings), each team's points so far (a player scores their team's points × their price, the captain ×2), and the leaderboard top 10. Read-only.",
      run: async () => {
        const f = await fantasyBoard();
        const most = [...f.prices].sort((a, b) => b.owned - a.owned).slice(0, 6).map((p) => `${p.name} (${p.price} cr, picked by ${p.owned}, captain of ${p.captained})`);
        const top = f.board.slice(0, 10).map((r, i) => `${i + 1}. ${r.team_name ?? r.name} (${r.name}): ${r.points} pts, ${r.cost} cr${r.over ? " OVER BUDGET (prices moved; scores nothing until fixed)" : ""}`);
        return [
          `Fantasy league: ${f.open ? "OPEN" : "CLOSED"}${f.locked ? " · LOCKED (the tournament has started)" : f.lock_at ? ` · locks ${new Date(f.lock_at).toLocaleString("en-GB", { timeZone: "Asia/Karachi" })}` : ""} · ${f.entries} entries · budget ${f.budget} for ${f.picks} players · ${f.entry_coins} coins for entering · prizes ${f.prizes.join("/")}${f.paid_at ? " (paid)" : ""}`,
          f.prices_live ? `Prices move with Crowd scouting while it's open; locking Crowd scouting freezes them${f.prices_lock_at ? ` (it locks itself ${lockWhen(f.prices_lock_at)} at the latest)` : ""}.` : `Prices are frozen (Crowd scouting is locked)${f.priced_at ? ` since ${lockWhen(f.priced_at)}` : ""}.`,
          most.length ? `Most picked: ${most.join("; ")}` : "No prices yet (the league hasn't been opened).",
          top.length ? `Leaderboard:\n${top.join("\n")}` : "No entries yet.",
        ].join("\n");
      } } as BroadcastAction,
    { id: "fantasy.open", label: "Open or close the fantasy league", risk: "sensitive",
      description: "Open the fantasy league (anyone signed in can pick a team; prices follow the crowd's ratings until Crowd scouting locks, then freeze) or close it. Can be undone.",
      params: [{ name: "open", type: "boolean", description: "true = open, false = close" }],
      preview: (a) => (a?.open === false || a?.open === "false" ? "Close the fantasy league." : "Open the fantasy league (prices freeze from the crowd's ratings if nobody has entered yet)."),
      run: async (a) => setFantasyOpen(!(a?.open === false || a?.open === "false")) } as BroadcastAction,
    { id: "fantasy.pay", label: "Pay the fantasy prizes", risk: "sensitive",
      description: "Pay the fantasy league's top 3 their Indy Coins (300/200/100), once, at the end of the tournament. The coin race's final whistle does this by itself if nobody has. Can be undone.",
      preview: () => "Pay the top 3 of the fantasy league their Indy Coins.",
      run: async () => payFantasy() } as BroadcastAction,
    { id: "fantasy.pricelock", label: "Move the price lock", risk: "sensitive",
      description: "Move the price lock: the date and time (Lahore) when Crowd scouting locks itself and the fantasy prices freeze. Locking Crowd scouting by hand earlier freezes them too. A time already gone locks it now. Can be undone.",
      params: [{ name: "at", type: "string", description: "ISO date and time with offset, e.g. 2026-11-28T23:59:00+05:00" }],
      preview: (a) => `Move the price lock to ${lockWhen(String(a?.at ?? ""))}.`,
      run: async (a) => setPriceLock(String(a?.at)) } as BroadcastAction,
  ];
}
