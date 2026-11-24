// Show flow → Pre-show check: before a set goes on air, one list of green ticks: OBS, the scenes,
// the overlays, the casters' mics actually hearing sound, the team cameras, and this set's own
// things: the scoreboard shows it, its casters are named, its drafts exist, it's the set the
// schedule says is due. Shown in the Before step; folds up once everything is green.

import { CheckCircle2, ChevronDown, CircleAlert, ClipboardCheck, RefreshCw, XCircle } from "lucide-react";
import { useEffect, useState } from "react";
import type { HubConfig } from "../lib/cameras";
import { castersOf, useSeriesCasters } from "../lib/casting";
import { attachMeters, levelsOf, SILENT_DB, useTick } from "../lib/meters";
import type { Obs } from "../lib/obs";
import { readPlan, type PlanItem } from "../lib/runOfShow";
import { roleOf } from "../lib/sceneProfiles";
import type { Series } from "../lib/series";
import type { ClockRow } from "../lib/seriesClock";
import { draftSteps } from "../lib/seriesDrafts";
import type { useSeriesDraftPair } from "../lib/seriesGames";
import type { useHubState } from "../lib/state";
import { useReadyChecks, type Check } from "./ReadyCheck";

type Hub = ReturnType<typeof useHubState>;
const HEARD_MS = 15_000;

export function preShowChecks(x: {
  ready: Check[]; obs: Obs; config: HubConfig; hub: Hub; s: Series | null; names: { a: string; b: string };
  casters: string[] | null; pair: ReturnType<typeof useSeriesDraftPair> | null; plan: PlanItem[] | null; series: Series[]; clock: ClockRow[]; now: number;
}): Check[] {
  const pick = (k: string) => x.ready.find((c) => c.key === k);
  const base = ["obs", "scenes", "overlays", "cams"].map(pick).filter((c): c is Check => !!c);
  // the caster mics: not only there, but hearing something (OBS meters, ~20 a second)
  const on = x.obs.status === "connected";
  const levels = on ? levelsOf(x.obs) : new Map();
  const mics = on ? x.obs.info.audio.filter((a) => roleOf(x.config, a) === "casters") : [];
  const heard = mics.map((m) => ({ m, l: levels.get(m.name) })).filter(({ l }) => l && x.now - l.loudAt < HEARD_MS);
  const mic: Check = !on ? { key: "mic", label: "Casters' mics hear sound", level: "warn", note: "Needs OBS." }
    : !mics.length ? { key: "mic", label: "Casters' mics hear sound", level: "bad", note: pick("mics")?.note ?? "No caster mic in OBS." }
    : heard.length ? { key: "mic", label: "Casters' mics hear sound", level: "ok", note: `${heard.map(({ m, l }) => `${m.name} ${Math.round(l!.db)} dB`).join(", ")}${mics.some((m) => m.muted) ? " (one is muted now: the scene unmutes it)" : ""}.` }
    : { key: "mic", label: "Casters' mics hear sound", level: "warn", note: `Nothing above ${SILENT_DB} dB in the last ${HEARD_MS / 1000} s: ask the casters to say something (${mics.map((m) => m.name).join(", ")}).${levels.size ? "" : " The mics only report while they're in a scene on air."}` };

  const s = x.s;
  const own: Check[] = [];
  if (s) {
    const sb = x.hub.state.scoreboard;
    const same = (p: string, q: string) => p.trim().toLowerCase() === q.trim().toLowerCase();
    const onBoard = s.status === "live" && same(sb.teamA, x.names.a) && same(sb.teamB, x.names.b);
    own.push({ key: "board", label: `Scoreboard shows ${s.code}`, level: onBoard ? "ok" : "bad", note: onBoard ? `${x.names.a} vs ${x.names.b}, ${sb.scoreA}–${sb.scoreB}.` : `It shows ${sb.teamA} vs ${sb.teamB}: Put ${s.code} on air (the big button).` });
    own.push({ key: "casters", label: `Casters named for ${s.code}`, level: x.casters === null ? "warn" : x.casters.length ? "ok" : "warn",
      note: x.casters === null ? "Loading…" : x.casters.length ? `${x.casters.join(", ")} (their names go on stream).` : "Nobody yet: add them at /casting, or the caster names on stream stay as they are." });
    const steps = x.pair ? draftSteps(x.pair) : [];
    const missing = steps.filter((d) => d.state === "missing");
    own.push({ key: "drafts", label: "Map and civ drafts", level: !x.pair ? "warn" : missing.length === 0 ? "ok" : "warn",
      note: !x.pair ? "Loading…" : missing.length === 0 ? steps.map((d) => `${d.kind === "maps" ? "Maps" : "Civs"}: ${d.state === "done" ? "done" : d.state === "running" ? "running" : "loading"}`).join(" · ") : `Not started: ${missing.map((d) => (d.kind === "maps" ? "map draft" : "civ draft")).join(" and ")}. Start them at /draft and send the captains their links.` });
    if (x.plan) {
      const due = readPlan(x.plan, x.series, x.clock, x.now).match?.series ?? null;
      own.push({ key: "due", label: "The set the schedule says is due", level: !due || due.id === s.id ? "ok" : "warn",
        note: !due ? "Nothing on the schedule to compare." : due.id === s.id ? `${s.code} is the one due.` : `The schedule says ${due.code} is due, not ${s.code}. Put the right one on air, or carry on if it's swapped on purpose.` });
    }
  }
  return [...base.slice(0, 3), mic, ...base.slice(3), ...own];
}

export function PreShowCheck({ obs, hub, config, s, names, pair, plan, series, clock }: {
  obs: Obs; hub: Hub; config: HubConfig; s: Series | null; names: { a: string; b: string };
  pair: ReturnType<typeof useSeriesDraftPair> | null; plan: PlanItem[] | null; series: Series[]; clock: ClockRow[];
}) {
  const { checks: ready, refresh } = useReadyChecks(obs, hub, config, 30_000);
  const rows = useSeriesCasters();
  useEffect(() => { if (obs.status === "connected") attachMeters(obs); }, [obs, obs.status]);
  useTick(1000);
  const casters = rows === null || !s ? null : castersOf(rows, s.id).map((c) => c.name);
  const checks = preShowChecks({ ready, obs, config, hub, s, names, casters, pair, plan, series, clock, now: Date.now() });
  const good = checks.filter((c) => c.level === "ok").length;
  const bad = checks.some((c) => c.level === "bad");
  const [open, setOpen] = useState<boolean | null>(null);
  const shown = open ?? good < checks.length;
  return (
    <section className={`card flow-pre${bad ? " is-bad" : good === checks.length ? " is-ok" : " is-warn"}`} aria-label="Pre-show check">
      <button className="flow-pre-head" onClick={() => setOpen(!shown)} aria-expanded={shown}>
        <span className="flow-row-l"><ClipboardCheck size={14} /> Pre-show check</span>
        <b>{good === checks.length ? "All set" : `${good} of ${checks.length} ready`}</b>
        <span className="spacer" />
        <ChevronDown size={16} className={shown ? "is-open" : ""} />
      </button>
      {shown && (
        <>
          <ul className="ready-list flow-pre-list">
            {checks.map((c) => (
              <li key={c.key} className={`is-${c.level}`}>
                {c.level === "ok" ? <CheckCircle2 size={16} /> : c.level === "warn" ? <CircleAlert size={16} /> : <XCircle size={16} />}
                <span><b>{c.label}</b><small>{c.note}</small></span>
              </li>
            ))}
          </ul>
          <button className="btn btn-sm btn-ghost" onClick={refresh}><RefreshCw size={13} /> Check again</button>
        </>
      )}
    </section>
  );
}
