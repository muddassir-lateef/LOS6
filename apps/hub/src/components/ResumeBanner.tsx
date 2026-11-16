// "Resume after a reload": shown at the top of the dashboard when it reloaded (or the tab crashed)
// in the middle of something: a replay that left OBS on the Replay scene, or a Record form with
// unsaved changes. One click picks it up again. See lib/resume.ts.

import { History, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { HubConfig } from "../lib/cameras";
import type { Obs } from "../lib/obs";
import { sceneLabel } from "../lib/actions";
import { dropRecordDraft, finishPlayback, latestRecordDraft, notePlayback, readPlayback, REPLAY_ON_AIR } from "../lib/resume";
import type { useHubState } from "../lib/state";
import type { Go } from "./WaitingList";

type Hub = ReturnType<typeof useHubState>;

export function ResumeBanner({ obs, hub, config, go }: { obs: Obs; hub: Hub; config: HubConfig; go: Go }) {
  // read once, as the page opens: anything written after that is this page's own work
  const [play, setPlay] = useState(readPlayback);
  const [rec, setRec] = useState(latestRecordDraft);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const on = obs.status === "connected";
  const stuck = !!play && on && obs.info.program === REPLAY_ON_AIR;

  // OBS already moved on (someone cut away): nothing to resume, but tidy the LIVE tag
  useEffect(() => {
    if (!play || !on || !obs.info.program || stuck) return;
    notePlayback(null);
    setPlay(null);
    if (hub.state.replay.pip && hub.canEdit) hub.patch({ replay: { pip: false, corner: false } });
  }, [play, on, obs.info.program, stuck]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!stuck && !rec) return null;
  const back = async () => {
    setBusy(true);
    try {
      await finishPlayback(obs, config, play!.back);
      hub.patch({ replay: { pip: false, corner: false } });
      setPlay(null); setErr(null);
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };
  const leave = () => { notePlayback(null); setPlay(null); hub.patch({ replay: { pip: false, corner: false } }); };

  return (
    <section className="resume" role="status" aria-label="Resume after a reload">
      <History size={16} />
      <div className="resume-body">
        {stuck && (
          <div className="resume-row">
            <span>The dashboard reloaded during a replay (“{play!.label}”): OBS is still on the <b>Replay</b> scene.</span>
            <button className="btn btn-sm btn-primary" disabled={busy} onClick={back}>Back to {sceneLabel(play!.back)}</button>
            <button className="btn btn-sm btn-ghost" disabled={busy} onClick={leave}>Stay on Replay</button>
          </div>
        )}
        {rec && (
          <div className="resume-row">
            <span>You were recording <b>{rec.code} game {rec.game}</b> when the page reloaded. What you’d filled in is kept (not saved yet).</span>
            <button className="btn btn-sm btn-primary" onClick={() => { go("match", { series: rec.series, game: rec.game }); setRec(null); }}>Continue</button>
            <button className="btn btn-sm btn-ghost" onClick={() => { dropRecordDraft(rec.series, rec.game); setRec(null); }}>Throw it away</button>
          </div>
        )}
        {err && <p className="error-text xs" role="alert">{err}</p>}
      </div>
      <button className="btn btn-ghost btn-icon btn-sm" aria-label="Hide" onClick={() => { setRec(null); if (play && !stuck) setPlay(null); if (stuck) leave(); }}><X size={14} /></button>
    </section>
  );
}
