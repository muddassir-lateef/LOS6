// "Waiting for you": one small list in the top bar of things that need a person, each with a
// button that takes you there (or does it): crowd photos to approve, a game to record, an MVP
// vote to open, a prediction to pay out, the predictor of the day to crown, a mic that isn't heard.

import { Bell, X } from "lucide-react";
import { useState } from "react";
import type { HubConfig } from "../lib/cameras";
import { eventDay } from "../lib/event";
import { silentInputs, useTick } from "../lib/meters";
import type { Obs } from "../lib/obs";
import { usePhotos } from "../lib/photos";
import { useDayPredictors } from "../lib/predictors";
import { ROLE_LABEL } from "../lib/sceneProfiles";
import { usePolls, useSeries } from "../lib/series";
import { clockState, recordedGames, useSeriesClock } from "../lib/seriesClock";
import { useSeriesGames } from "../lib/seriesGames";
import { featureOn } from "../lib/features";
import { readPlan, usePlan } from "../lib/runOfShow";
import type { HubState } from "../lib/state";
import { useDismiss } from "../lib/dismiss";

export type Go = (where: "air" | "match" | "graphics", record?: { series: string; game: number }) => void;
type Item = { key: string; text: string; act: string; run: () => void; urgent?: boolean };

const LOCKED_TOO_LONG = 10 * 60_000;

export function WaitingList({ obs, config, go, features }: { obs: Obs; config: HubConfig; go: Go; features: Pick<HubState, "features"> }) {
  const [open, setOpen] = useState(false);
  const box = useDismiss<HTMLDivElement>(open, () => setOpen(false));
  useTick(5000);
  const photos = usePhotos("all", 200) ?? [];
  const series = useSeries() ?? [];
  const games = useSeriesGames() ?? [];
  const clock = useSeriesClock() ?? [];
  const polls = usePolls() ?? [];
  const { rows: preds } = useDayPredictors(eventDay(), 1);
  const plan = usePlan();
  const items: Item[] = [];
  const now = Date.now();

  for (const s of silentInputs(obs, config)) {
    items.push({ key: "mic-" + s.name, urgent: true, text: s.muted ? `${s.name} (${ROLE_LABEL[s.role]}) is muted on the scene on air` : `${s.name} (${ROLE_LABEL[s.role]}) silent for ${s.secs} s`, act: "Audio", run: () => go("air") });
  }
  const live = series.find((x) => x.status === "live") ?? null;
  if (live) {
    const st = clockState(clock, live, recordedGames(games, live.id));
    if (st.needsRecord !== null) items.push({ key: "rec", urgent: true, text: `${live.code} game ${st.needsRecord} isn't recorded yet`, act: `Record game ${st.needsRecord}`, run: () => go("match", { series: live.id, game: st.needsRecord! }) });
  }
  // the run of show: a break about to run over, a set that's late
  const ros = plan?.length ? readPlan(plan, series, clock, now) : null;
  if (ros?.alert) items.push({ key: "ros", urgent: ros.alert.level === "bad", text: ros.alert.text, act: "Schedule", run: () => dispatchEvent(new CustomEvent("los6:tab", { detail: "schedule" })) });
  const pending = photos.filter((p) => p.status === "pending").length;
  if (pending && featureOn(features, "photos")) items.push({ key: "photos", text: `${pending} crowd photo${pending === 1 ? "" : "s"} waiting for approval`, act: "Review", run: () => go("graphics") });
  const lastDone = [...series].filter((x) => x.status === "done").sort((a, b) => b.position - a.position)[0];
  if (featureOn(features, "mvp") && lastDone && !polls.some((p) => p.purpose === "mvp" && p.series_id === lastDone.id) && !live) {
    items.push({ key: "mvp", text: `${lastDone.code} is finished: its MVP vote isn't open`, act: "MVP votes", run: () => go("match") });
  }
  for (const p of polls) {
    if (p.kind !== "predict" || p.answer !== null || p.status === "open") continue;
    const since = Date.parse(p.closes_at ?? p.created_at);
    if (now - since > LOCKED_TOO_LONG && now - since < 6 * 3600_000) items.push({ key: "pay-" + p.id, text: `“${p.question}” is locked but not paid out`, act: "Polls", run: () => go("match") });
  }
  const hour = Number(new Date().toLocaleString("en-GB", { timeZone: "Asia/Karachi", hour: "2-digit", hour12: false }));
  if (featureOn(features, "predictor") && preds?.length && !preds[0].crowned && !live && (hour >= 21 || hour < 4)) {
    items.push({ key: "crown", text: `Predictor of the day not crowned yet (${preds[0].name} leads)`, act: "Crown", run: () => go("graphics") });
  }

  const urgent = items.some((i) => i.urgent);
  return (
    <div className="ready" ref={box}>
      <button className={`pill ready-pill ${items.length ? (urgent ? "pill-live" : "pill-warn") : ""}`} onClick={() => setOpen((o) => !o)} aria-expanded={open}
        title="Waiting for you: things that need someone" aria-label={`Waiting for you: ${items.length}`}>
        <Bell size={13} /> {items.length || ""}
      </button>
      {open && (
        <div className="ready-pop wait-pop" role="dialog" aria-label="Waiting for you">
          <div className="ready-head">
            <b>Waiting for you</b>
            <span className="spacer" />
            <button className="btn btn-ghost btn-icon btn-sm" aria-label="Close" onClick={() => setOpen(false)}><X size={14} /></button>
          </div>
          {items.length === 0 ? <p className="muted small">Nothing right now.</p> : (
            <ul className="wait-list">
              {items.map((i) => (
                <li key={i.key} className={i.urgent ? "is-urgent" : ""}>
                  <span>{i.text}</span>
                  <button className="btn btn-sm" onClick={() => { setOpen(false); i.run(); }}>{i.act}</button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
