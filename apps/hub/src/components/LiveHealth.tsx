// Top bar, while OBS is connected: stream health ("Stream OK · 6.1 Mb/s", click for the list)
// and a warning when a mic that should be heard on the scene on air is muted or silent.
// Plus the level meter drawn under each channel in the Audio card.

import { Activity, CheckCircle2, CircleAlert, MicOff, X, XCircle } from "lucide-react";
import { useEffect, useState } from "react";
import type { HubConfig } from "../lib/cameras";
import { attachMeters, levelsOf, silentInputs, useTick } from "../lib/meters";
import type { Obs } from "../lib/obs";
import { ROLE_LABEL } from "../lib/sceneProfiles";
import { useStreamHealth } from "../lib/streamHealth";

export function StreamHealthPill({ obs }: { obs: Obs }) {
  const h = useStreamHealth(obs);
  const [open, setOpen] = useState(false);
  if (!h) return null;
  const pill = h.level === "ok" ? "pill-ok" : h.level === "warn" ? "pill-warn" : "pill-live";
  const text = h.level === "ok"
    ? (h.streaming ? `Stream OK${h.kbps !== null ? ` · ${(h.kbps / 1000).toFixed(1)} Mb/s` : ""}` : "PC OK")
    : h.lines.find((l) => l.level === "bad")?.label ?? h.lines.find((l) => l.level === "warn")?.label ?? "Check";
  return (
    <div className="ready">
      <button className={`pill ready-pill ${pill}`} onClick={() => setOpen((o) => !o)} aria-expanded={open} title="Stream health: PC, encoder, network, disk (from OBS, every few seconds)">
        <Activity size={13} /> {h.level === "ok" ? text : `${h.level === "bad" ? "Problem" : "Check"}: ${text}`}
      </button>
      {open && (
        <div className="ready-pop" role="dialog" aria-label="Stream health">
          <div className="ready-head">
            <b>Stream health</b>
            <span className="spacer" />
            <button className="btn btn-ghost btn-icon btn-sm" aria-label="Close" onClick={() => setOpen(false)}><X size={14} /></button>
          </div>
          <ul className="ready-list">
            {h.lines.map((c) => (
              <li key={c.key} className={`is-${c.level}`}>
                {c.level === "ok" ? <CheckCircle2 size={16} /> : c.level === "warn" ? <CircleAlert size={16} /> : <XCircle size={16} />}
                <span><b>{c.label}</b><small>{c.note}</small></span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** "Caster mic silent 40 s": a mic the scene on air wants live isn't being heard. */
export function MicWarning({ obs, config }: { obs: Obs; config: HubConfig }) {
  useEffect(() => { if (obs.status === "connected") attachMeters(obs); }, [obs, obs.status]);
  useTick(1000);
  const silent = silentInputs(obs, config);
  if (!silent.length) return null;
  const first = silent[0];
  const what = `${ROLE_LABEL[first.role]}${silent.length > 1 ? ` +${silent.length - 1}` : ""}`;
  return (
    <span className="pill pill-live mic-warn" role="status"
      title={silent.map((s) => (s.muted ? `${s.name} is muted, but this scene wants it live: unmute it in the Audio card (or click the scene again).` : `${s.name} has been silent for ${s.secs} s on a scene that wants it live: check the mic, its cable or the phone sending it.`)).join("\n")}>
      <MicOff size={13} /> {first.muted ? `${what} muted` : `${what} silent ${first.secs} s`}
    </span>
  );
}

/** A thin live level bar for one input (Audio card). */
export function LevelBar({ obs, name }: { obs: Obs; name: string }) {
  useTick(120);
  const l = levelsOf(obs).get(name);
  const db = l && Date.now() - l.at < 1500 ? l.db : -100;
  const w = Math.max(0, Math.min(100, ((db + 60) / 60) * 100));
  return (
    <div className="ch-meter" aria-hidden title={db <= -100 ? "No sound" : `${Math.round(db)} dB`}>
      <span style={{ width: `${w}%` }} className={db > -6 ? "is-hot" : db > -20 ? "is-good" : ""} />
    </div>
  );
}
