// The "Next step" bar at the top of Live: one big button for the obvious next move (lib/nextStep.ts)
// and up to two extras. Each runs the same action Copilot and Ctrl+K use, so it asks first
// where that action does, and the undo bar can take it back.

import { featureOn, toolOn } from "../lib/features";
import { ask } from "../lib/confirm";
import { ArrowRight, Footprints } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { readPlan, usePlan } from "../lib/runOfShow";
import { broadcastActions, sceneLabel, showActions, type BroadcastAction, type ReplayControls } from "../lib/actions";
import type { HubConfig } from "../lib/cameras";
import { gameActions } from "../lib/gameActions";
import { nextStep, type Step } from "../lib/nextStep";
import { SCENE_PREFIX, type Obs } from "../lib/obs";
import { usePolls, useSeries, useTeamsOrPlaceholders } from "../lib/series";
import { useSeriesClock } from "../lib/seriesClock";
import { useSeriesDraftPair, useSeriesGames } from "../lib/seriesGames";
import { draftsBlock, draftSteps } from "../lib/seriesDrafts";
import type { useHubState } from "../lib/state";
import { HelpLink } from "./HelpDrawer";

type Hub = ReturnType<typeof useHubState>;

export function NextStep({ obs, hub, config, hl, onRecord }: {
  obs: Obs; hub: Hub; config: HubConfig; hl: ReplayControls; onRecord: (seriesId: string, game: number) => void;
}) {
  const series = useSeries();
  const teams = useTeamsOrPlaceholders();
  const polls = usePolls() ?? [];
  const games = useSeriesGames() ?? [];
  const clock = useSeriesClock() ?? [];
  const block = draftsBlock(draftSteps(useSeriesDraftPair(series?.find((s) => s.status === "live")?.id ?? null)));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const plan = usePlan();
  // the "Do the next step" key (Settings → Keyboard shortcuts) presses the big button
  const press = useRef<() => void>(() => {});
  useEffect(() => {
    const on = () => press.current();
    addEventListener("los6:nextstep", on);
    return () => removeEventListener("los6:nextstep", on);
  }, []);
  if (!series) return null;
  const on = obs.status === "connected";
  const n = nextStep({
    series, clock, games, polls, clips: hl.items ?? [], mvp: featureOn(hub.state, "mvp"),
    program: on ? sceneLabel(obs.info.program) : null,
    scenes: on ? obs.info.scenes.filter((s) => s.startsWith(SCENE_PREFIX)).map(sceneLabel) : undefined,
    late: plan?.length ? readPlan(plan, series, clock).late : null,
    draftsBlock: block,
  });

  const run = async (st: Step) => {
    setMsg(null);
    if (st.id === "record") {
      const s = series.find((x) => x.code === st.args?.series);
      return s && onRecord(s.id, Number(st.args?.game));
    }
    const catalog: BroadcastAction[] = [
      ...(on ? broadcastActions({ obs, hub, config, replay: hl }) : []),
      ...showActions({ hub, series, teams, polls }),
      ...gameActions({ hub, series, teams, games, polls, clock }),
    ];
    const a = catalog.filter((x) => toolOn(hub.state, x.id)).find((x) => x.id === st.id);
    if (!a) return setMsg(st.obs ? "Connect OBS for that." : "That isn't available here.");
    if (a.risk === "sensitive" && !(await ask(`${a.preview?.(st.args ?? {}) ?? a.label}\n\nGo ahead?`))) return;
    setBusy(true);
    try {
      const r = await a.run(st.args ?? {});
      setMsg(typeof r === "string" ? r : null);
    } catch (e) {
      setMsg((e as Error).message);
    }
    setBusy(false);
  };
  press.current = () => { if (n.primary && !busy) void run(n.primary); };

  return (
    <section className="next-step" aria-label="Next step">
      <span className="next-step-icon"><Footprints size={16} /></span>
      <div className="next-step-text">
        <b>Next step <HelpLink slug="dashboard" label="Next step" /></b>
        <span className="muted small">{n.why}</span>
        {msg && <span className="muted xs">{msg}</span>}
      </div>
      <div className="next-step-actions">
        {n.extra.map((e) => (
          <button key={e.label} className="btn btn-sm" disabled={busy} onClick={() => run(e)}>{e.label}</button>
        ))}
        {n.primary && (
          <button className="btn btn-primary" disabled={busy} onClick={() => run(n.primary!)}>{n.primary.label} <ArrowRight size={15} /></button>
        )}
      </div>
    </section>
  );
}
