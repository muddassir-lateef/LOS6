// Live → Sound: "Sync sources to OBS". Puts each scene's sound sources into its OBS scene and takes out the ones left
// off its list (sound-only sources; see lib/sceneSync.ts). Shows what it will do first.
import { RefreshCw } from "lucide-react";
import { useState } from "react";
import type { HubConfig } from "../lib/cameras";
import type { Obs } from "../lib/obs";
import { applySync, planSync, type SyncStep } from "../lib/sceneSync";

export function SourceSync({ obs, config }: { obs: Obs; config: HubConfig }) {
  const on = obs.status === "connected";
  const [plan, setPlan] = useState<{ steps: SyncStep[]; global: string[] } | null>(null);
  const [removeToo, setRemoveToo] = useState(true);
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<string | null>(null);
  const check = async () => {
    setBusy(true); setOut(null);
    try { setPlan(await planSync(obs.obs, config)); } catch (e) { setOut((e as Error).message); } finally { setBusy(false); }
  };
  const apply = async () => {
    if (!plan) return;
    setBusy(true);
    try {
      const log = await applySync(obs.obs, plan.steps, removeToo);
      setOut(log.length ? `Done: ${log.length} change${log.length === 1 ? "" : "s"}.` : "Nothing to change.");
      setPlan(null);
    } catch (e) { setOut((e as Error).message); } finally { setBusy(false); }
  };
  const adds = plan?.steps.reduce((n, s) => n + s.add.length, 0) ?? 0;
  const removes = plan?.steps.reduce((n, s) => n + s.remove.length, 0) ?? 0;
  return (
    <div className="sp-presets">
      <div className="sp-presets-head">
        <b>Sound sources in OBS</b>
        <span className="muted xs">A source only plays if it's inside the scene in OBS. Sync puts each scene's listed sources into it and takes out the ones left off (sound-only sources: cameras and graphics are never touched). A rebuild does this by itself.</span>
      </div>
      <div className="sp-presets-save">
        <button className="btn btn-sm" disabled={!on || busy} onClick={check} title={on ? "See what would change" : "Connect to OBS first"}><RefreshCw size={14} /> Sync sources to OBS…</button>
        {!on && <span className="muted xs">Connect to OBS first.</span>}
      </div>
      {plan && (
        <div className="sg-check" role="status">
          {plan.steps.length === 0 ? <b>Every scene in OBS already has exactly its listed sources.</b> : <b>{adds} to add, {removes} to take out:</b>}
          <ul>
            {plan.steps.map((s) => (
              <li key={s.scene}>
                <b>{s.scene}</b>
                {s.add.length > 0 && <> · add {s.add.join(", ")}</>}
                {s.remove.length > 0 && <> · take out {s.remove.map((r) => r.name).join(", ")}</>}
                {s.byHand.length > 0 && <span className="muted"> · has a picture, add it in OBS by hand: {s.byHand.join(", ")}</span>}
              </li>
            ))}
          </ul>
          {plan.global.length > 0 && <p className="muted xs">OBS global devices ({plan.global.join(", ")}) play on every scene: the lists mute and unmute them, nothing to add.</p>}
          {removes > 0 && <label className="xs"><input type="checkbox" checked={removeToo} onChange={(e) => setRemoveToo(e.target.checked)} /> Also take out the sources left off a list</label>}
          <div className="sp-presets-save">
            {plan.steps.length > 0 && <button className="btn btn-primary btn-sm" disabled={busy || (!adds && !(removeToo && removes))} onClick={apply}>Apply</button>}
            <button className="btn btn-ghost btn-sm" onClick={() => setPlan(null)}>Close</button>
          </div>
        </div>
      )}
      {out && <p className="muted xs" role="status">{out}</p>}
    </div>
  );
}
