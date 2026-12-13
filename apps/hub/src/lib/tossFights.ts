// The toss fight (supabase/migrations/0102_toss_fights.sql): before a set's draft, one player per team plays a
// Wehle Warriors match; the winner chooses host (Team A) or guest. The crew start it on the draft page; the fighters
// use links with a secret token (no login); the stream watches it at /fight?watch=<room>.
import { useEffect, useState } from "react";
import { supabase } from "./auth";
import { page } from "./site";

export interface TossFight {
  id: string;
  series_id: string;
  practice: boolean;
  team_a: string;
  team_b: string;
  room: string;
  status: "waiting" | "decided" | "chosen" | "void";
  winner: "a" | "b" | null;
  choice: "host" | "guest" | null;
  disputed: boolean;
  created_at: string;
}

/** What a fighter's link is for. */
export interface TossTicket {
  id: string;
  series_id: string;
  room: string;
  side: "a" | "b";
  team_a: string;
  team_b: string;
  status: TossFight["status"];
  winner: "a" | "b" | null;
  choice: "host" | "guest" | null;
  practice: boolean;
  /** the two fighters reported different winners: the crew settle it */
  disputed?: boolean;
}

export const fightLink = (token: string) => `${location.origin}${page("/fight")}?toss=${token}`;
export const watchLink = (room: string) => `${location.origin}${page("/fight")}?watch=${room}`;

/** The crew start a toss fight for a set. Returns the links for both fighters and the watch link. */
export async function startTossFight(seriesId: string, teamA: string, teamB: string, practice: boolean) {
  const { data, error } = await supabase.rpc("toss_fight_start", { p_series: seriesId, p_team_a: teamA, p_team_b: teamB, p_practice: practice });
  if (error) throw new Error(error.message);
  const d = data as { id: string; room: string; token_a: string; token_b: string };
  return { id: d.id, room: d.room, linkA: fightLink(d.token_a), linkB: fightLink(d.token_b), watch: watchLink(d.room) };
}

/** The crew's links again for a toss fight already started (the tokens are only readable by the crew). */
export async function tossFightLinks(f: TossFight) {
  const { data } = await supabase.from("toss_fight_tokens").select("side, token").eq("fight_id", f.id);
  const t = Object.fromEntries((data ?? []).map((r: { side: string; token: string }) => [r.side, r.token]));
  return { linkA: t.a ? fightLink(t.a) : "", linkB: t.b ? fightLink(t.b) : "", watch: watchLink(f.room) };
}

/** The crew settle it by hand (a no-show, a dispute, a technical problem). */
export async function settleTossFight(id: string, winner: "a" | "b", choice: "host" | "guest") {
  const { error } = await supabase.rpc("toss_fight_settle", { p_id: id, p_winner: winner, p_choice: choice });
  if (error) throw new Error(error.message);
}

/** Back to how it was (undo): the old row's state. */
export async function restoreTossFight(f: TossFight) {
  const { error } = await supabase.from("toss_fights").update({ status: f.status, winner: f.winner, choice: f.choice, disputed: f.disputed }).eq("id", f.id);
  if (error) throw new Error(error.message);
}

/** Cancel one (it stops counting). */
export async function voidTossFight(id: string) {
  const { error } = await supabase.from("toss_fights").update({ status: "void" }).eq("id", id);
  if (error) throw new Error(error.message);
}

// ---- the fighter's side (no login)
export async function getTicket(token: string): Promise<TossTicket | null> {
  const { data } = await supabase.rpc("toss_fight_get", { p_token: token });
  return (data as TossTicket) ?? null;
}
export async function reportWinner(token: string, winner: "a" | "b"): Promise<TossTicket | null> {
  const { data } = await supabase.rpc("toss_fight_report", { p_token: token, p_winner: winner });
  return (data as TossTicket) ?? null;
}
export async function chooseSide(token: string, choice: "host" | "guest"): Promise<TossTicket> {
  const { data, error } = await supabase.rpc("toss_fight_choose", { p_token: token, p_choice: choice });
  if (error) throw new Error(error.message);
  return data as TossTicket;
}

/** After the toss: the set's map draft once the crew have started it, to watch (/draft?d=<id>). Not as captain: the
 *  captains draft on their cabin's Action screen, and aoe2cm allows one device per captain seat, so a fighter's
 *  browser mustn't take it. Null until it exists. */
export async function tossDraftLink(t: TossTicket): Promise<string | null> {
  const { data } = await supabase.from("series_drafts").select("draft_id, host, created_at").eq("series_id", t.series_id).eq("kind", "maps")
    .eq("practice", t.practice).is("voided_at", null).order("created_at", { ascending: false }).limit(1);
  const d = data?.[0] as { draft_id: string; host: string } | undefined;
  if (!d) return null;
  return `${location.origin}${page("/draft")}?d=${d.draft_id}`;
}

/** The latest toss fight for a set (live): the draft page shows its progress. */
export function useTossFight(seriesId: string | null, practice: boolean): TossFight | null {
  const [row, setRow] = useState<TossFight | null>(null);
  useEffect(() => {
    if (!seriesId) { setRow(null); return; }
    let alive = true;
    const load = () => supabase.from("toss_fights").select("*").eq("series_id", seriesId).eq("practice", practice).neq("status", "void")
      .order("created_at", { ascending: false }).limit(1)
      .then(({ data }) => { if (alive) setRow((data?.[0] as TossFight) ?? null); });
    void load();
    const ch = supabase.channel(`toss-${seriesId}-${practice}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "toss_fights", filter: `series_id=eq.${seriesId}` }, () => void load())
      .subscribe();
    // realtime can miss a beat: check every few seconds too
    const poll = window.setInterval(load, 4000);
    return () => { alive = false; window.clearInterval(poll); void supabase.removeChannel(ch); };
  }, [seriesId, practice]);
  return row;
}

/** Who hosts, from a finished toss fight. */
export function tossResult(f: TossFight): { host: string; guest: string; winnerName: string } | null {
  if (f.status !== "chosen" || !f.winner || !f.choice) return null;
  const winnerName = f.winner === "a" ? f.team_a : f.team_b, loser = f.winner === "a" ? f.team_b : f.team_a;
  return f.choice === "host" ? { host: winnerName, guest: loser, winnerName } : { host: loser, guest: winnerName, winnerName };
}
