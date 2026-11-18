// Prize pools (migration 0058): which item goes to the top-9 draft, the wheel, the best caster, the
// runner-up caster or the coin champion. Admins set it in Dashboard → Prizes → Prize pools; everything
// that shows prizes (the ceremony, the stream, the posters) reads it through prizeUnits().

import { useEffect, useState } from "react";
import { supabase } from "./auth";
import { readFailed } from "./net";
import { POOL_NAME, setPoolChoices, type PoolChoice } from "./prizes";
import { offerUndo } from "./undo";

/** Loads the admins' choices (live) into lib/prizes.ts; true once loaded. Call it where prizes show. */
export function usePrizePools() {
  const [ready, setReady] = useState(false);
  const [, setTick] = useState(0);
  useEffect(() => {
    const load = () => supabase.from("prize_pools").select("unit, pool").then(({ data, error }) => {
      if (readFailed(error, load)) return;
      setPoolChoices(Object.fromEntries(((data ?? []) as { unit: string; pool: PoolChoice }[]).map((r) => [r.unit, r.pool])));
      setReady(true);
      setTick((t) => t + 1); // re-render with the new pools
    });
    load();
    const ch = supabase.channel("prize_pools-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "*", schema: "public", table: "prize_pools" }, load)
      .subscribe((s) => s === "SUBSCRIBED" && load());
    return () => { supabase.removeChannel(ch); };
  }, []);
  return ready;
}

/** Admins: move one unit to a pool (undo puts it back). */
export async function setUnitPool(unit: string, pool: PoolChoice, was: PoolChoice, name: string) {
  const { error } = await supabase.from("prize_pools").upsert({ unit, pool, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
  offerUndo(`${name}: ${POOL_NAME[pool]}`, () => supabase.from("prize_pools").upsert({ unit, pool: was, updated_at: new Date().toISOString() }));
}
