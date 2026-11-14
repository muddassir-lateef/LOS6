// Settings: every switch that changes how the dashboard or the show behaves, in one sheet,
// split into "this dashboard" (only here) and "everyone" (shared). The same switches still sit
// where they're used (½ speed and the corner in Replays, Mics follow scenes in Scenes, the
// clock in Graphics): this is just one place to find and check them all. Changes can be undone.

import { ExternalLink, Settings, X } from "lucide-react";
import { useEffect } from "react";
import type { HubConfig } from "../lib/cameras";
import { CLOCK_CORNERS, type useHubState } from "../lib/state";
import type { ThemeMode } from "../lib/theme";
import { offerUndo } from "../lib/undo";
import { FEATURES, featureOn } from "../lib/features";

type Hub = ReturnType<typeof useHubState>;

export function SettingsSheet({ open, onClose, hub, config, setConfig, eventDay, setEventDay, slow, setSlow, pipOn, setPip, theme, setTheme, goSetup }: {
  open: boolean; onClose: () => void; hub: Hub; config: HubConfig; setConfig: (c: HubConfig) => void;
  eventDay: boolean; setEventDay: (v: boolean) => void; slow: boolean; setSlow: (v: boolean) => void;
  pipOn: boolean; setPip: (v: boolean) => void; theme: ThemeMode; setTheme: (t: ThemeMode) => void; goSetup: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [open, onClose]);
  if (!open) return null;

  const flip = (label: string, now: boolean, set: (v: boolean) => void) => {
    set(!now);
    offerUndo(`${label} ${now ? "off" : "on"}`, () => set(now));
  };
  const auto = config.autoAudio !== false;
  const clock = hub.state.show.clock;
  const mic = config.casterMic?.source === "vdo" ? "VDO.Ninja (phone or laptop)" : "Plugged into the OBS PC";

  const Row = ({ label, hint, on, onChange }: { label: string; hint: string; on: boolean; onChange: () => void }) => (
    <label className="set-row">
      <span><b>{label}</b><small>{hint}</small></span>
      <input type="checkbox" role="switch" checked={on} onChange={onChange} />
    </label>
  );

  return (
    <div className="set-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="set-sheet" role="dialog" aria-label="Settings">
        <div className="set-head">
          <h2><Settings size={18} /> Settings</h2>
          <button className="btn btn-ghost btn-icon btn-sm" aria-label="Close" onClick={onClose}><X size={16} /></button>
        </div>

        <h3>This dashboard</h3>
        <p className="muted xs">Only here: other people’s dashboards keep their own.</p>
        <Row label="Event-day mode" hint="Hides Setup, Sign-ups, Teams, Venue plan and Event info from the menu." on={eventDay} onChange={() => flip("Event-day mode", eventDay, setEventDay)} />
        <Row label="½ speed replays" hint="Instant replays and Play on air run in slow motion. Shift+R is always slow." on={slow} onChange={() => flip("½ speed replays", slow, setSlow)} />
        <div className="set-row">
          <span><b>Look</b><small>Light, dark, or follow this device.</small></span>
          <div className="seg" role="group" aria-label="Look">
            {(["light", "dark", "system"] as ThemeMode[]).map((t) => <button key={t} aria-pressed={theme === t} onClick={() => setTheme(t)}>{t === "system" ? "Device" : t[0].toUpperCase() + t.slice(1)}</button>)}
          </div>
        </div>

        <h3>Everyone</h3>
        <p className="muted xs">Shared: changing these changes them for the whole crew and the stream.</p>
        <Row label="Mics follow scenes" hint="Switching a scene also turns the caster mics, game sound and music on or off (Live → Scenes)." on={auto}
          onChange={() => { const was = config; setConfig({ ...config, autoAudio: !auto }); offerUndo(`Mics follow scenes ${auto ? "off" : "on"}`, () => setConfig(was)); }} />
        <Row label="Live game in the corner" hint="While a replay plays, the live game stays in the top-right corner." on={pipOn} onChange={() => setPip(!pipOn)} />
        <div className="set-row">
          <span><b>Clock on stream</b><small>The small Pakistan-time clock on every scene.</small></span>
          <div className="seg" role="group" aria-label="Clock corner">
            {CLOCK_CORNERS.map((o) => (
              <button key={o.id} aria-pressed={clock === o.id} onClick={() => { const was = clock; hub.patch({ show: { clock: o.id } }); offerUndo(`Clock: ${o.label}`, () => hub.patch({ show: { clock: was } })); }}>{o.label}</button>
            ))}
          </div>
        </div>
        <div className="set-row">
          <span><b>Caster mic</b><small>{mic}</small></span>
          <button className="btn btn-sm" onClick={() => { onClose(); goSetup(); }}><ExternalLink size={14} /> Change in Setup</button>
        </div>

        <h3>Features</h3>
        <p className="muted xs">What this event uses. Switched off, a feature’s cards, buttons, reminders, Copilot tools and screens go away everywhere (dashboard, app, TVs, break screen). Nothing is deleted: switch it back on any time.</p>
        {FEATURES.map((f) => (
          <Row key={f.key} label={f.label} hint={f.hint} on={featureOn(hub.state, f.key)}
            onChange={() => { const was = hub.state.features; const on = featureOn(hub.state, f.key); hub.patch({ features: { [f.key]: !on } }); offerUndo(`${f.label} ${on ? "off" : "on"}`, () => hub.patch({ features: was })); }} />
        ))}
        <p className="muted xs" style={{ marginTop: 14 }}><button className="btn btn-sm btn-ghost" onClick={() => { onClose(); dispatchEvent(new Event("los6:tour")); }}>Take the dashboard tour again</button></p>
      </aside>
    </div>
  );
}
