// Crowd scouting's AI banter, on the page (server/banter.ts writes it, migrations 0075-0077 keep it).
//   useBanter()          the latest jabs and full report, live, plus the crew's switches and the cost so far
//   requestBanter()      asks the server for new jabs if something asked for them (a first submission, an
//                        edit when the crew allows it, a captain, a result). Sent with keepalive, so it still
//                        reaches the server when someone presses Save and closes the app at once.
//   generateBanter(m)    crew: "force" rewrites the jabs now, "report" writes the full report
//   setBanterSwitch()    crew: auto on/off, and whether edits (not just first submissions) count
// The results page asks too whenever a generation is owed (or one died half-way), so a write that was cut
// off is picked up by the next person who opens the page.

import { useEffect, useState } from "react";
import { supabase } from "./auth";
import { readFailed } from "./net";
import { offerUndo } from "./undo";
import type { BroadcastAction } from "./actions";

export type BanterMeme = { t: string; text: string[]; about?: string[] };
export type BanterData = { teams: Record<string, string[]>; players: Record<string, string[]>; field: string[]; memes?: BanterMeme[]; usd?: number };
export type BanterReport = { matchups: { a: string; b: string; lines: string[]; meme?: BanterMeme }[]; cards: Record<string, { grade: string; verdict: string }>; usd?: number };
type Row = {
  data: BanterData | null; report: BanterReport | null; status: string; pending: boolean; error: string | null;
  started_at: string | null; generated_at: string | null; report_at: string | null; cost_usd: number; runs: number;
};
type Switches = { banter_auto: boolean; banter_on_edits: boolean };

export function requestBanter() {
  try { void fetch("/api/banter", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: '{"mode":"auto"}' }).catch(() => {}); } catch { /* offline: the next visit asks again */ }
}

/** Crew only (the server checks): "force" = new jabs now, "report" = the full report. Resolves with the server's answer. */
export async function generateBanter(mode: "force" | "report"): Promise<{ status: string; error?: string; usd?: number; ms?: number }> {
  const { data } = await supabase.auth.getSession();
  const r = await fetch("/api/banter", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` },
    body: JSON.stringify({ mode }),
  });
  return r.json().catch(() => ({ status: "failed", error: `HTTP ${r.status}` }));
}

export async function setBanterSwitch(patch: Partial<Switches>) {
  const { error } = await supabase.from("scout_state").update(patch).eq("id", 1);
  if (error) throw error;
}

const STUCK = 3 * 60_000, RETRY = 5 * 60_000;

export function useBanter() {
  const [row, setRow] = useState<Row | null>(null);
  const [sw, setSw] = useState<Switches>({ banter_auto: true, banter_on_edits: false });
  useEffect(() => {
    let alive = true;
    const load = async () => {
      const [b, s] = await Promise.all([
        supabase.from("scout_banter").select("data, report, status, pending, error, started_at, generated_at, report_at, cost_usd, runs").eq("id", 1).maybeSingle(),
        supabase.from("scout_state").select("banter_auto, banter_on_edits").eq("id", 1).maybeSingle(),
      ]);
      if (readFailed(b.error, load) || !alive) return;
      const r = b.data as Row | null;
      const st = (s.data as Switches | null) ?? { banter_auto: true, banter_on_edits: false };
      setRow(r); setSw(st);
      if (!r || !st.banter_auto) return;
      const since = r.started_at ? Date.now() - Date.parse(r.started_at) : Infinity;
      // owed and nobody's on it, a run that died half-way, or a failure a while ago: ask
      if ((r.pending && r.status !== "running") || (r.status === "running" && since > STUCK) || (r.status === "failed" && since > RETRY)) requestBanter();
    };
    const ch = supabase.channel("scout-banter-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "scout_banter" }, () => void load())
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "scout_state" }, () => void load())
      .subscribe((x) => x === "SUBSCRIBED" && void load());
    return () => { alive = false; supabase.removeChannel(ch); };
  }, []);
  return {
    banter: row?.data ?? null, report: row?.report ?? null, generatedAt: row?.generated_at ?? null, reportAt: row?.report_at ?? null,
    writing: row?.status === "running", failed: row?.status === "failed" ? row.error : null, pending: !!row?.pending,
    cost: Number(row?.cost_usd ?? 0), runs: row?.runs ?? 0, ...sw,
  };
}

/** Crew: flip a switch, with Undo. */
export async function setBanterSwitches(patch: Partial<Switches>, before: Switches, undo = true) {
  await setBanterSwitch(patch);
  const what = "banter_auto" in patch
    ? (patch.banter_auto ? "AI banter: auto-writing on" : "AI banter: auto-writing off")
    : (patch.banter_on_edits ? "AI banter: edits count too" : "AI banter: first submissions only");
  if (undo) offerUndo(what, () => { void setBanterSwitches(Object.fromEntries(Object.keys(patch).map((k) => [k, before[k as keyof Switches]])), before, false); });
  return what;
}

export const usd = (n: number) => (n < 0.01 ? `$${n.toFixed(4)}` : `$${n.toFixed(3)}`);

/** Copilot: the AI banter's switches, and writing it now (crew). */
export function banterActions(): BroadcastAction[] {
  return [
    { id: "banter.settings", label: "AI banter switches", risk: "sensitive",
      description: "Crowd scouting's AI banter (the DeepSeek roasts on /scouting). auto = whether it rewrites itself when something new comes in (off = only when the crew writes it). edits = whether a person changing their answers counts (otherwise only first submissions, new captains and results). Can be undone.",
      params: [{ name: "auto", type: "boolean", description: "auto-writing on or off", optional: true }, { name: "edits", type: "boolean", description: "edits count too", optional: true }],
      preview: (a) => [a?.auto !== undefined && `Auto-writing ${String(a.auto) === "true" ? "on" : "off"}`, a?.edits !== undefined && `edits ${String(a.edits) === "true" ? "count" : "don't count"}`].filter(Boolean).join(", ") || "Nothing to change",
      run: async (a) => {
        const { data } = await supabase.from("scout_state").select("banter_auto, banter_on_edits").eq("id", 1).single();
        const patch: Partial<Switches> = {};
        if (a?.auto !== undefined) patch.banter_auto = String(a.auto) === "true";
        if (a?.edits !== undefined) patch.banter_on_edits = String(a.edits) === "true";
        if (!Object.keys(patch).length) return "Nothing to change.";
        return setBanterSwitches(patch, data as Switches);
      } } as BroadcastAction,
    { id: "banter.generate", label: "Write the AI banter now", risk: "sensitive",
      description: "Have the AI write Crowd scouting's banter now. what = 'jabs' (team, player and field roasts; about $0.003, 30 s) or 'report' (every team-vs-team matchup and a report card per player; about $0.006, 60 s).",
      params: [{ name: "what", type: "string", description: "jabs or report", enum: ["jabs", "report"] }],
      preview: (a) => (a?.what === "report" ? "Write the full report (matchups and report cards)." : "Rewrite the jabs now."),
      run: async (a) => {
        const r = await generateBanter(a?.what === "report" ? "report" : "force");
        return r.status === "done" ? `Done in ${Math.round((r.ms ?? 0) / 1000)} s, cost ${usd(r.usd ?? 0)}.` : `Didn't work: ${r.error ?? r.status}`;
      } } as BroadcastAction,
  ];
}
