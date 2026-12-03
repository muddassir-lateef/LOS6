// Live → the scene pane: everything about one scene in a panel on the right, so changing what a screen shows
// never means leaving Live. Opens when a scene is picked on the deck (or its gear), or from "Scene settings"
// in the Live bar (the scene on air). Three parts:
//   On screen      that scene's own settings (Standings: its views and rotation; Versus: the teams and the
//                  intro; Starting Soon: the countdown; Casters: the names…), passed in by Live
//   Audio          what's live when this scene is on air: caster mics / game sound / music by role, and any
//                  single input set to always live or always muted on this scene (lib/sceneProfiles.ts).
//                  Saved in the shared hub config (every dashboard, at once) and applied on every cut to it.
//   Mixer now      the OBS mixer, to fix a level on the spot
// A preview of the scene's overlay can be shown on demand.

import { Eye, Headset, Play, RotateCcw, Settings2, Volume2, VolumeX, X } from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { goToScene, sceneLabel } from "../lib/actions";
import type { HubConfig } from "../lib/cameras";
import type { Obs } from "../lib/obs";
import { COMMS_SCENES } from "../lib/setup";
import { inputOverride, inputWanted, ROLE_LABEL, roleOf, ROLES, sceneAudio, sceneInfo, type AudioRole } from "../lib/sceneProfiles";
import { SITE_URL } from "../lib/site";
import "./scenePane.css";

const AUDIO_KIND = /^(wasapi_|coreaudio_|pulse_|alsa_|jack_|sndio_|pipewire_audio|ffmpeg_source|vlc_source)/;

/** Opens the pane for a scene (from anywhere on the dashboard). */
export const openScenePane = (scene: string) => dispatchEvent(new CustomEvent("los6:scene-pane", { detail: scene }));

/** The overlay a scene shows, for the preview (scenes made of cameras or the game have none). */
const OVERLAY: Record<string, string> = {
  "Starting Soon": "screen?mode=starting", BRB: "screen?mode=brb", Ending: "screen?mode=ending", Versus: "versus", "Line-up": "lineup", Draft: "draft",
  Break: "break", Standings: "standings", Teams: "teams", Fantasy: "fantasy", Coins: "coins", Scouting: "scouting", "Map Pool": "mappool", Champions: "champions", Prizes: "prizes",
};

export function ScenePane({ scene, obs, config, setConfig, canSetUp, settings, note, mixer, onClose }: {
  scene: string; obs: Obs; config: HubConfig; setConfig: (c: HubConfig) => void; canSetUp: boolean;
  settings: React.ReactNode; note?: React.ReactNode; mixer: React.ReactNode; onClose: () => void;
}) {
  const on = obs.status === "connected";
  const onAir = on && sceneLabel(obs.info.program) === scene;
  const [err, setErr] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  useEffect(() => { setErr(null); }, [scene]);
  useEffect(() => { const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && !(e.target instanceof HTMLInputElement)) onClose(); }; addEventListener("keydown", esc); return () => removeEventListener("keydown", esc); }, [onClose]);

  const want = sceneAudio(config, scene);
  const auto = config.autoAudio !== false;
  const inputs = on ? obs.info.audio.filter((a) => a.name.startsWith("LOS6 Comms") || a.name === "LOS6 Caster Mic" || a.name === "LOS6 Game Sound" || a.name === "LOS6 Music" || (!a.name.startsWith("LOS6") && AUDIO_KIND.test(a.kind))) : [];
  const save = (next: HubConfig) => {
    setConfig(next);
    // the scene on air: its audio changes now
    if (onAir && next.autoAudio !== false) import("../lib/actions").then((m) => m.applySceneAudio(obs, next, scene)).catch(() => {});
  };
  const setRole = (r: AudioRole, v: boolean) => save({ ...config, sceneAudio: { ...config.sceneAudio, [scene]: { ...config.sceneAudio?.[scene], [r]: v } } });
  const setInput = (name: string, v: "role" | "live" | "muted") => {
    const cur = { ...config.sceneInputs?.[scene] };
    if (v === "role") delete cur[name]; else cur[name] = v === "live";
    save({ ...config, sceneInputs: { ...config.sceneInputs, [scene]: cur } });
  };
  const reset = () => {
    const { [scene]: _a, ...sa } = config.sceneAudio ?? {};
    const { [scene]: _b, ...si } = config.sceneInputs ?? {};
    save({ ...config, sceneAudio: sa, sceneInputs: si });
  };
  const changed = !!config.sceneAudio?.[scene] || Object.keys(config.sceneInputs?.[scene] ?? {}).length > 0;
  const comms = COMMS_SCENES[scene];

  // straight under <body>: an animated parent would otherwise pin the panel inside the page instead of the screen's edge
  return createPortal(
    <aside className="scene-pane" aria-label={`${scene}: settings`}>
      <header className="sp-pane-head">
        <Settings2 size={16} />
        <b>{scene}</b>
        {onAir ? <span className="pill pill-live">On air</span> : <span className="pill">Not on air</span>}
        <span className="spacer" />
        <button className="btn btn-ghost btn-icon btn-sm" onClick={onClose} aria-label="Close the scene settings" title="Close (Esc)"><X size={16} /></button>
      </header>
      <div className="sp-pane-body">
        {on && !onAir && (
          <button className="btn btn-primary btn-sm" onClick={() => goToScene(obs, config, scene).then(() => setErr(null), (e) => setErr((e as Error).message))}><Play size={14} /> Put {scene} on air</button>
        )}
        {err && <p className="error-text small" role="alert">{err}</p>}

        <p className="small sp-pane-what">{sceneInfo(scene)}</p>
        <section className="sp-pane-sec">
          <h3>On screen</h3>
          {note && <p className="muted xs">{note}</p>}
          {settings ? <div className="sp-pane-cards">{settings}</div> : !note && <p className="muted small">Nothing to set for this scene.</p>}
          {OVERLAY[scene] && (
            <>
              <button className="btn btn-ghost btn-sm" aria-pressed={preview} onClick={() => setPreview(!preview)}><Eye size={14} /> {preview ? "Hide the preview" : "Preview the graphic"}</button>
              {preview && (
                <div className="sp-pane-prev"><iframe title={`${scene} preview`} src={`${SITE_URL}/overlay/${OVERLAY[scene]}${OVERLAY[scene].includes("?") ? "&" : "?"}preview=1`} /></div>
              )}
            </>
          )}
        </section>

        <section className="sp-pane-sec">
          <h3>Audio on this scene</h3>
          {!auto && <p className="small sp-pane-warn">Mics follow scenes is off (Scenes card): this plan is saved, but nothing switches by itself until it's on again.</p>}
          <p className="muted xs">What's live when {scene} goes on air. Saved for every dashboard at once, and used on every cut to it. Levels, fades, the transition and every scene at once: <b>Live → Sound</b>.</p>
          <div className="sp-pane-roles">
            {ROLES.map((r) => (
              <button key={r} className={`btn btn-sm toggle ${want[r] ? "btn-on" : ""}`} aria-pressed={want[r]} disabled={!canSetUp} onClick={() => setRole(r, !want[r])}>
                <span className="dot" /> {ROLE_LABEL[r]} {want[r] ? "live" : "muted"}
              </button>
            ))}
          </div>
          {comms && <p className="muted xs"><Headset size={12} /> Team {comms}'s comms are part of this scene itself.</p>}
          {inputs.length > 0 && (
            <>
              <p className="muted xs">Each input, or an exception just for this scene:</p>
              <ul className="sp-pane-inputs">
                {inputs.map((a) => {
                  const o = inputOverride(config, scene, a.name);
                  const r = roleOf(config, a);
                  const live = inputWanted(config, scene, a);
                  return (
                    <li key={a.name} className={o !== undefined ? "is-set" : ""}>
                      <span className="sp-pane-in" title={a.name}>{live === null ? <span className="muted">·</span> : live ? <Volume2 size={13} /> : <VolumeX size={13} />} {a.name}</span>
                      <select className="select" value={o === undefined ? "role" : o ? "live" : "muted"} disabled={!canSetUp} aria-label={`${a.name} on ${scene}`} onChange={(e) => setInput(a.name, e.target.value as "role" | "live" | "muted")}>
                        <option value="role">{r === "none" ? "Leave alone" : `As ${ROLE_LABEL[r].toLowerCase()} (${want[r] ? "live" : "muted"})`}</option>
                        <option value="live">Always live here</option>
                        <option value="muted">Always muted here</option>
                      </select>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
          {!on && <p className="muted xs">Connect to OBS to set single inputs and see the mixer.</p>}
          {canSetUp && changed && <button className="btn btn-ghost btn-sm" onClick={reset}><RotateCcw size={14} /> Back to the default for {scene}</button>}
        </section>

        {on && (
          <section className="sp-pane-sec">
            <h3>Mixer now</h3>
            {mixer}
          </section>
        )}
      </div>
    </aside>,
    document.body,
  );
}
