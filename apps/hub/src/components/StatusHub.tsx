// The top bar's one status pill: "All good" / "2 to check" / "1 problem". Click it for everything:
// the connections (OBS, overlay sync), stream health (when OBS is connected) and the Ready for show
// list. Only real problems get a pill of their own next to it (overlays offline, a red stream,
// a mic that isn't heard: that one is MicWarning), so the bar stays calm when things are fine.

import { CheckCircle2, CircleAlert, ClipboardCheck, RefreshCw, X, XCircle } from "lucide-react";
import { useState } from "react";
import type { HubConfig } from "../lib/cameras";
import type { Obs } from "../lib/obs";
import type { useHubState } from "../lib/state";
import { useStreamHealth } from "../lib/streamHealth";
import { useReadyChecks } from "./ReadyCheck";
import { useDismiss } from "../lib/dismiss";

type Hub = ReturnType<typeof useHubState>;
type Level = "ok" | "warn" | "bad";
type Line = { key: string; label: string; level: Level; note: string };

const Icon = ({ l }: { l: Level }) => (l === "ok" ? <CheckCircle2 size={16} /> : l === "warn" ? <CircleAlert size={16} /> : <XCircle size={16} />);

export function StatusHub({ obs, hub, config }: { obs: Obs; hub: Hub; config: HubConfig }) {
  const [open, setOpen] = useState(false);
  const box = useDismiss<HTMLDivElement>(open, () => setOpen(false));
  const ready = useReadyChecks(obs, hub, config, open ? 30_000 : 60_000);
  const health = useStreamHealth(obs);
  const conn: Line[] = [
    { key: "obs", label: "OBS", level: obs.status === "connected" ? "ok" : obs.status === "connecting" ? "warn" : "bad",
      note: obs.status === "connected" ? "Connected: this dashboard controls OBS." : obs.status === "connecting" ? "Connecting…" : "Not connected. Live → On air → connect (not needed on a phone for Match and Graphics)." },
    { key: "sync", label: "Overlay sync", level: hub.canEdit ? "ok" : hub.connected ? "warn" : "bad",
      note: hub.canEdit ? "Overlays, TVs and other dashboards follow your changes." : hub.connected ? (hub.checking ? "Checking…" : "Read-only: sign in again.") : "Offline: check the internet. Changes won't reach the stream." },
  ];
  const all: Line[] = [...conn, ...(health?.lines ?? []).map((l) => ({ ...l, key: "h-" + l.key })), ...ready.checks.filter((c) => c.key !== "obs" && c.key !== "overlays")];
  const bad = all.filter((l) => l.level === "bad"), warn = all.filter((l) => l.level === "warn");
  const level: Level = bad.length ? "bad" : warn.length ? "warn" : "ok";
  const text = level === "ok" ? "All good" : bad.length ? `${bad.length} problem${bad.length === 1 ? "" : "s"}` : `${warn.length} to check`;
  const readyOk = ready.checks.filter((c) => c.level === "ok").length;
  // problems that deserve their own pill
  const loud: { key: string; text: string }[] = [
    ...(!hub.connected ? [{ key: "sync", text: "Overlays offline" }] : []),
    ...(health?.level === "bad" ? [{ key: "stream", text: `Stream: ${health.lines.find((l) => l.level === "bad")?.label ?? "problem"}` }] : []),
  ];

  const section = (title: string, lines: Line[], extra?: React.ReactNode) => (
    <>
      <div className="status-sec"><b>{title}</b>{extra}</div>
      <ul className="ready-list">
        {lines.map((c) => (
          <li key={c.key} className={`is-${c.level}`}><Icon l={c.level} /><span><b>{c.label}</b><small>{c.note}</small></span></li>
        ))}
      </ul>
    </>
  );

  return (
    <>
      <div className="ready" ref={box}>
        <button className={`pill ready-pill status-pill ${level === "ok" ? "pill-ok" : level === "warn" ? "pill-warn" : "pill-live"}`} onClick={() => setOpen((o) => !o)} aria-expanded={open}
          title="Status: connections, stream health and the Ready for show list">
          <ClipboardCheck size={13} /> {text}
          {health?.streaming && health.kbps !== null && level === "ok" && <span className="status-kbps">· {(health.kbps / 1000).toFixed(1)} Mb/s</span>}
        </button>
        {open && (
          <div className="ready-pop status-pop" role="dialog" aria-label="Status">
            <div className="ready-head">
              <b>Status</b>
              <span className="spacer" />
              <button className="btn btn-ghost btn-icon btn-sm" aria-label="Check again" title="Check again" onClick={ready.refresh}><RefreshCw size={14} /></button>
              <button className="btn btn-ghost btn-icon btn-sm" aria-label="Close" onClick={() => setOpen(false)}><X size={14} /></button>
            </div>
            {section("Connections", conn)}
            {health && section("Stream health", health.lines.map((l) => ({ ...l, key: "h-" + l.key })), <span className="muted xs">{health.streaming ? "streaming" : "not streaming"}</span>)}
            {section("Ready for show", ready.checks.filter((c) => c.key !== "obs" && c.key !== "overlays"), <span className="muted xs">{readyOk}/{ready.checks.length} ready</span>)}
          </div>
        )}
      </div>
      {loud.map((l) => <span key={l.key} className="pill pill-live" role="status">{l.text}</span>)}
    </>
  );
}
