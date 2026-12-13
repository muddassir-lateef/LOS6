// The competitive intelligence's server data, live (migration 0094, server/intel.ts):
//   useLadder()   every LOS6 player's recent games outside the event; asks the server for a fresh build when it's
//                 older than six hours or a build ran out of time
//   useBrief()    the AI scouting brief for one team in one set; asks the server to rewrite it whenever `version`
//                 changes (the server only calls the AI when the facts really changed)
//   refreshLadder() / refreshBrief()   the same asks, for staff and Copilot

import { useEffect, useState } from "react";
import { supabase } from "./auth";
import type { Brief } from "./intelFacts";
import type { LadderData } from "./ladder";
import { readFailed } from "./net";

type IntelAnswer = { brief?: Brief | null; built_at?: string | null; error?: string; fresh?: boolean; building?: boolean; ok?: boolean; complete?: boolean };

async function ask(body: Record<string, unknown>): Promise<IntelAnswer> {
  const r = await fetch("/api/intel", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  if (!r) return { error: "No connection" };
  return (await r.json().catch(() => ({ error: `The server answered ${r.status}` }))) as IntelAnswer;
}
export const refreshLadder = (force = false) => ask({ do: "ladder", force });
export const refreshBrief = (series: string, team: number, opp: number, side: "a" | "b") => ask({ do: "brief", series, team, opp, side });

/** one live row of a single-row table */
function useRow<T>(table: string, select: string, match: Record<string, string | number> | null, key: string) {
  const [row, setRow] = useState<T | null>(null);
  useEffect(() => {
    if (!match) { setRow(null); return; }
    let alive = true;
    const load = () => {
      let q = supabase.from(table).select(select);
      for (const [k, v] of Object.entries(match)) q = q.eq(k, v);
      q.maybeSingle().then(({ data, error }) => { if (readFailed(error, load)) return; if (alive) setRow((data as T | null) ?? null); });
    };
    load();
    const ch = supabase.channel(`${table}-${key}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table }, load)
      .subscribe((s) => s === "SUBSCRIBED" && load());
    return () => { alive = false; supabase.removeChannel(ch); };
  }, [table, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return row;
}

let ladderAsked = false;
/** Every LOS6 player's ladder summary (null until loaded or if never built). */
export function useLadder(): LadderData | null {
  const row = useRow<{ data: LadderData; built_at: string | null }>("ladder_intel", "data, built_at", { id: 1 }, "1");
  const data = row?.data?.players ? row.data : null;
  useEffect(() => {
    if (!row || ladderAsked) return;
    const old = !row.built_at || Date.now() - Date.parse(row.built_at) > 6 * 3600_000 || !data?.complete;
    if (old) { ladderAsked = true; void refreshLadder(); }
  }, [row, data?.complete]);
  return data;
}

export type BriefRow = { brief: Brief | null; built_at: string | null; building_at: string | null; opp: number };

/**
 * The AI brief for `team` against `opp` in a set. `version` should change whenever the set's facts might have:
 * a draft finishing, a game recorded, any set ending. The server keeps it if nothing really changed.
 */
export function useBrief(seriesId: string | null, team: number | null, opp: number | null, side: "a" | "b", version: string) {
  const ok = !!seriesId && team !== null && opp !== null;
  const row = useRow<BriefRow>("intel_briefs", "brief, built_at, building_at, opp", ok ? { series_id: seriesId!, team: team! } : null, `${seriesId}-${team}`);
  const [err, setErr] = useState<string | null>(null);
  // asking: from the news until the server answers (a fresh brief comes back at once; a rewrite takes up to 2 minutes)
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!ok) return;
    let alive = true;
    setAsking(true);
    // a short wait: several screens and phones see the same news at once, and facts settle in a few seconds
    const t = setTimeout(() => {
      refreshBrief(seriesId!, team!, opp!, side).then((a) => { if (alive) { setErr(a.error ?? null); setAsking(false); } });
    }, 1500 + Math.random() * 2500);
    return () => { alive = false; clearTimeout(t); };
  }, [ok, seriesId, team, opp, side, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const brief = row && row.opp === opp ? row : null;
  const building = !!row?.building_at && Date.now() - Date.parse(row.building_at) < 150_000;
  return { brief: brief?.brief ?? null, builtAt: brief?.built_at ?? null, building: building || (asking && !err), error: err };
}

// ---------------------------------------------------------------- Copilot

/** Copilot (crew and admins): read a set's AI briefs or a player's ladder, or rebuild the ladder now. */
export function intelActions(): import("./actions").BroadcastAction[] {
  return [{
    id: "intel.read", label: "Competitive intelligence", risk: "safe",
    description: "The cabin screens' competitive intelligence. do=brief: the AI scouting briefs for a set (series = M1…M15, GF, SHOW), both teams; ladder: a player's recent games outside LOS6 (who = name; ratings, civs, LOS6 maps); refresh: fetch every player's recent games from aoe2companion again now (takes up to a minute; the briefs update after). Read-only apart from that rebuild.",
    params: [
      { name: "do", type: "string", description: "What to do", enum: ["brief", "ladder", "refresh"] },
      { name: "series", type: "string", description: "Set code for do=brief", optional: true },
      { name: "who", type: "string", description: "Player name for do=ladder", optional: true },
    ],
    run: async (a) => {
      const what = String(a?.do ?? "brief");
      if (what === "refresh") {
        const r = await refreshLadder(true);
        if (r.error) throw new Error(r.error);
        return r.ok ? `Ladder rebuilt${r.complete ? "" : " (part of it; the rest follows in a minute)"}.` : "The ladder was rebuilt in the last few minutes already.";
      }
      if (what === "ladder") {
        const { data } = await supabase.from("ladder_intel").select("data, built_at").eq("id", 1).maybeSingle();
        const d = data?.data as LadderData | undefined;
        const q = String(a?.who ?? "").trim().toLowerCase();
        const p = Object.values(d?.players ?? {}).filter((x) => x.name.toLowerCase().includes(q));
        if (!p.length) return q ? `No player matches "${q}".` : "No ladder data yet.";
        return p.slice(0, 4).map((x) => `${x.name}: team ${x.tg ?? "?"}, 1v1 ${x.solo ?? "?"}; ${x.games} team games in ${d!.days} days (${x.ranked} ranked). Civs: ${x.civs.slice(0, 6).map((c) => `${c.name} ${c.n}`).join(", ") || "-"}. LOS6 maps: ${x.pool.slice(0, 5).map((c) => `${c.name} ${c.n}`).join(", ") || "-"}.`).join("\n") + `\n(built ${d?.built ?? "never"})`;
      }
      const code = String(a?.series ?? "").trim().toUpperCase();
      const { data: s } = await supabase.from("series").select("id, code").eq("code", code).maybeSingle();
      if (!s) throw new Error(`No set ${code || "given"}.`);
      const { data: rows } = await supabase.from("intel_briefs").select("team, opp, brief, built_at").eq("series_id", s.id);
      const list = (rows ?? []) as { team: number; opp: number; brief: Brief | null; built_at: string | null }[];
      if (!list.length) return `No brief for ${code} yet: it's written when a cabin screen or a team book QR code opens that set.`;
      return list.map((r) => r.brief ? `Team ${r.team} vs ${r.opp} (${r.built_at}): ${r.brief.headline} ${r.brief.keys.map((k) => `${k.b}: ${k.t}`).join(" ")} Bans: ${r.brief.bans.map((b) => b.civ).join(", ") || "-"}. Push: ${r.brief.maps.push.map((m) => m.map).join(", ") || "-"}. Avoid: ${r.brief.maps.avoid.map((m) => m.map).join(", ") || "-"}.` : `Team ${r.team}: being written`).join("\n").slice(0, 6500);
    },
  }];
}
