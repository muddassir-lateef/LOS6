// Predictor of the day (migration 0046): the best predictor of a day (Pakistan time): most
// right calls on predictions settled that day, then most coins won. The crew crowns them
// (a lower third on stream plus a bonus of Indy Coins), and undo takes the crown and the bonus
// back. Streak = right calls in a row (shown in the spectator app).

import { useEffect, useState } from "react";
import type { BroadcastAction } from "./actions";
import { supabase } from "./auth";
import { everyWhileShown } from "./net";
import { coinFmt } from "./coins";
import type { useHubState } from "./state";
import { offerUndo } from "./undo";
import { eventDay as pkDay } from "./event";

type Hub = ReturnType<typeof useHubState>;
export type DayPredictor = { rank: number; name: string; avatar_url: string | null; right_calls: number; calls: number; won: number; streak: number; crowned: boolean; bonus: number; is_me: boolean };
export const DEFAULT_BONUS = 250;

export async function dayPredictors(day = pkDay(), n = 10): Promise<DayPredictor[]> {
  const { data, error } = await supabase.rpc("day_predictors", { p_day: day, n });
  if (error) throw new Error(error.message);
  return (data ?? []) as DayPredictor[];
}

/** Live: re-reads when a poll changes (a prediction paid out) or a crown is given. */
export function useDayPredictors(day = pkDay(), n = 10) {
  const [rows, setRows] = useState<DayPredictor[] | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    // a failed read keeps what's shown (empty only if nothing came yet)
    const load = () => dayPredictors(day, n).then((r) => alive && setRows(r), () => alive && setRows((x) => x ?? []));
    load();
    const ch = supabase.channel("dp-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "polls" }, load).subscribe();
    const stop = everyWhileShown(load, 60_000);
    return () => { alive = false; supabase.removeChannel(ch); stop(); };
  }, [day, n, tick]);
  return { rows, reload: () => setTick((x) => x + 1) };
}

/** The viewer's streak of right calls in a row, and the days they were crowned. */
export function useMyStreak(userId: string | undefined, refreshKey: unknown = null) {
  const [s, setS] = useState<{ streak: number; crowned: string[] } | null>(null);
  useEffect(() => {
    if (!userId) return setS(null);
    supabase.rpc("my_streak").then(({ data }) => data && setS(data as { streak: number; crowned: string[] }));
  }, [userId, refreshKey]);
  return s;
}

export const predictorLine = (p: Pick<DayPredictor, "right_calls" | "calls" | "won">) =>
  `${p.right_calls} of ${p.calls} right · ${p.won >= 0 ? "+" : ""}${coinFmt(p.won)} coins`;

/**
 * Crowns the day's top predictor: bonus coins, and a lower third on stream (unless show is false).
 * Undo takes the crown and the bonus back and hides the lower third again.
 */
export async function crownPredictor(hub: Hub, day = pkDay(), bonus = DEFAULT_BONUS, show = true) {
  const { data, error } = await supabase.rpc("crown_predictor", { p_day: day, p_bonus: bonus });
  if (error) throw new Error(error.message);
  const r = data as { name: string; right_calls: number; won: number; bonus: number; streak: number };
  const prevLt = hub.state.lowerThird;
  if (show) {
    hub.patch({ lowerThird: { title: `Predictor of the day: ${r.name}`.slice(0, 60), subtitle: `${r.right_calls} right call${r.right_calls === 1 ? "" : "s"}${r.bonus ? ` · +${coinFmt(r.bonus)} Indy Coins bonus` : ""}`.slice(0, 80), visible: true, until: Date.now() + 12_000 } });
  }
  offerUndo(`Predictor of the day: ${r.name} crowned`, async () => {
    const { error } = await supabase.rpc("uncrown_predictor", { p_day: day });
    if (error) throw new Error(error.message);
    if (show) hub.patch({ lowerThird: { ...prevLt, visible: false, until: null } });
  });
  return `${r.name} is the predictor of ${day === pkDay() ? "the day" : day}: ${r.right_calls} right calls, ${r.won >= 0 ? "+" : ""}${coinFmt(r.won)} coins won${r.bonus ? `, +${coinFmt(r.bonus)} bonus paid` : ""}${show ? " (lower third on stream for 12 s)" : ""}.`;
}

export function predictorActions(hub: Hub): BroadcastAction[] {
  return [
    { id: "predictor.read", label: "Predictor of the day", risk: "safe",
      description: "Today's best predictors (most right calls on settled predictions, then coins won), each one's streak of right calls in a row, and who's crowned. Read-only.",
      params: [{ name: "day", type: "string", description: "YYYY-MM-DD (Pakistan). Empty = today", optional: true }],
      run: async (a) => {
        const day = /^\d{4}-\d{2}-\d{2}$/.test(String(a?.day ?? "")) ? String(a!.day) : pkDay();
        const rows = await dayPredictors(day, 8);
        if (!rows.length) return `Nobody has called a prediction right on ${day} yet.`;
        return rows.map((r) => `${r.rank}. ${r.name}: ${predictorLine(r)}, streak ${r.streak}${r.crowned ? ` (CROWNED, +${r.bonus} bonus)` : ""}`).join("\n");
      } } as BroadcastAction,
    { id: "predictor.crown", label: "Crown the predictor of the day", risk: "sensitive",
      description: `Crown the day's top predictor: pays them a bonus of Indy Coins (default ${DEFAULT_BONUS}, 0-1000) and shows a lower third on stream. Crowning again replaces the earlier crown. Can be undone (crown and bonus taken back).`,
      params: [
        { name: "bonus", type: "number", description: `Bonus Indy Coins (default ${DEFAULT_BONUS})`, optional: true, min: 0, max: 1000 },
        { name: "show", type: "boolean", description: "Show the lower third on stream (default true)", optional: true },
      ],
      preview: (a) => `Crown today's top predictor, pay them ${a?.bonus ?? DEFAULT_BONUS} bonus Indy Coins${a?.show === false ? "" : " and show it on stream"}.`,
      run: async (a) => crownPredictor(hub, pkDay(), a?.bonus === undefined || a?.bonus === "" ? DEFAULT_BONUS : Math.max(0, Math.min(1000, Math.round(Number(a.bonus)))), a?.show !== false && a?.show !== "false") } as BroadcastAction,
  ];
}
