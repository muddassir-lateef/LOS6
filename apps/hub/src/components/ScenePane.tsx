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

import { Eye, Headset, Play, Plus, Star, RotateCcw, Save, Settings2, Volume2, VolumeX, X } from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { goToScene, sceneLabel } from "../lib/actions";
import { CASTER_MIC_INPUT, commsSourceName, GAME_SOUND_INPUT, MUSIC_INPUT, type HubConfig } from "../lib/cameras";
import { savePreset } from "../lib/soundPresets";
import type { AudioInput, Obs } from "../lib/obs";
import { COMMS_SCENES } from "../lib/setup";
import { inputOverride, isSilentSource, listedSources, manualSources, recommendedSources, sceneSources, resetSceneSound, ROLE_LABEL, ROLES, sceneAudio, sceneInfo, sceneSoundChanged, sceneVolume, type AudioRole } from "../lib/sceneProfiles";
import { SITE_URL } from "../lib/site";
import "./scenePane.css";


/** What kind of source, in plain words. */
const kindLabel = (k: string) => (/input_capture|coreaudio_input|pulse_input|alsa_input/.test(k) ? "mic / input" : /output_capture/.test(k) ? "desktop / app sound" : /browser/.test(k) ? "browser source" : /ffmpeg|vlc/.test(k) ? "media" : k ? k.replace(/_/g, " ") : "");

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
  const comms = COMMS_SCENES[scene];
  // every source OBS has (but the replay players); without OBS, the hub's own three (their names are known)
  const inputs: AudioInput[] = on ? listedSources(obs.info.audio)
    : [MUSIC_INPUT, CASTER_MIC_INPUT, GAME_SOUND_INPUT].map((name) => ({ name, kind: "", muted: false, volumeDb: -20 }));
  const list = manualSources(config, scene);
  // what's on the scene's list: added by hand, else its default list. Exactly what will be live, nothing left out.
  const added = sceneSources(config, scene, inputs);
  const recommended = recommendedSources(config, scene, inputs);
  const save = (next: HubConfig) => {
    setConfig(next);
    // the scene on air: its audio changes now
    if (onAir && next.autoAudio !== false) import("../lib/actions").then((m) => m.applySceneAudio(obs, next, scene)).catch(() => {});
  };
  const setRole = (r: AudioRole, v: boolean) => save({ ...config, sceneAudio: { ...config.sceneAudio, [scene]: { ...config.sceneAudio?.[scene], [r]: v } } });
  /** The list as it stands (its default list until the first change makes it this scene's own). */
  const base = () => list ?? added;
  const fader = (n: string) => obs.info.audio.find((a) => a.name === n)?.volumeDb;
  /** Adds sources to this scene (it's then set up by hand), each live at a level: the music's usual one, else its fader now. */
  const add = (names: string[]) => {
    const sv = { ...config.sceneVolumes?.[scene] };
    for (const n of names) if (sv[n] === undefined && n !== MUSIC_INPUT) { const f = fader(n); if (f !== undefined && f > -100) sv[n] = Math.round(f * 2) / 2; }
    const next = { ...config, sceneManual: { ...config.sceneManual, [scene]: [...new Set([...base(), ...names])] }, sceneVolumes: { ...config.sceneVolumes, [scene]: sv } };
    save(next);
    // into the OBS scene too, if it isn't there (sound-only sources; anything with a picture is placed by hand)
    if (on) import("../lib/sceneSync").then((m) => m.syncSources(obs.obs, next, scene, false)).then((r) => {
      const added = r.log.filter((l) => l.includes("added"));
      setSaved([added.length ? `Added to the ${scene} scene in OBS: ${added.map((l) => l.split("added ")[1]).join(", ")}.` : "", r.byHand.length ? `Not in the ${scene} scene in OBS and has a picture, so add it there by hand: ${r.byHand.map((l) => l.split(": ").slice(1).join(": ")).join(", ")}.` : ""].filter(Boolean).join(" ") || null);
    }).catch(() => {});
  };
  const remove = (n: string) => {
    const si = { ...config.sceneInputs?.[scene] }; delete si[n];
    const sv = { ...config.sceneVolumes?.[scene] }; delete sv[n];
    save({ ...config, sceneManual: { ...config.sceneManual, [scene]: base().filter((x) => x !== n) }, sceneInputs: { ...config.sceneInputs, [scene]: si }, sceneVolumes: { ...config.sceneVolumes, [scene]: sv } });
  };
  const setLive = (n: string, live: boolean) => save({ ...config, sceneManual: { ...config.sceneManual, [scene]: base() }, sceneInputs: { ...config.sceneInputs, [scene]: { ...config.sceneInputs?.[scene], [n]: live } } });
  /** This scene's level for a source (null: leave its fader alone), saved and set at once if it's on air. */
  const setLevel = (name: string, db: number | null) => {
    const cur = { ...config.sceneVolumes?.[scene] };
    if (db === null) delete cur[name]; else cur[name] = db;
    save({ ...config, sceneManual: { ...config.sceneManual, [scene]: base() }, sceneVolumes: { ...config.sceneVolumes, [scene]: cur } });
    if (onAir && db !== null) obs.obs.call("SetInputVolume", { inputName: name, inputVolumeDb: db }).catch(() => {});
  };
  const reset = () => save(resetSceneSound(config, scene));
  const changed = sceneSoundChanged(config, scene);
  const [saved, setSaved] = useState<string | null>(null);
  useEffect(() => { setSaved(null); setFind(""); }, [scene]);
  const saveAll = () => {
    const name = config.soundDefault || "My scene sound";
    setConfig(savePreset(config, name, on ? obs.info.audio : null, true));
    setSaved(`Saved every scene's sound as “${name}” (the default). Kept through a tournament reset; load or rename it in Live → Sound.`);
  };
  const label = (n: string) => (n === MUSIC_INPUT ? "Music" : n);
  const [find, setFind] = useState("");
  const [silentOpen, setSilentOpen] = useState(false);
  const notAdded = inputs.filter((a) => !added.includes(a.name));
  const match = (n: string) => !find.trim() || n.toLowerCase().includes(find.trim().toLowerCase());
  const recRows = notAdded.filter((a) => recommended.includes(a.name) && match(a.name));
  const soundRows = notAdded.filter((a) => !recommended.includes(a.name) && !isSilentSource(a.name) && match(a.name));
  const silentRows = notAdded.filter((a) => !recommended.includes(a.name) && isSilentSource(a.name) && match(a.name));
  const addRow = (a: AudioInput, rec: boolean) => (
    <li key={a.name} className={rec ? "is-rec" : ""}>
      <span className="sp-pane-in" title={a.name}>{rec && <Star size={12} fill="currentColor" />} {label(a.name)}</span>
      <span className="muted xs">{rec ? "recommended" : kindLabel(a.kind)}</span>
      <button className={`btn btn-sm${rec ? " btn-primary" : ""}`} onClick={() => add([a.name])} aria-label={`Add ${a.name} to ${scene}`}><Plus size={13} /> Add</button>
    </li>
  );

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
          <h3>Sources on this scene</h3>
          {!auto && <p className="small sp-pane-warn">Mics follow scenes is off (Scenes card): this is saved, but nothing switches by itself until it's on again.</p>}
          <p className="muted xs">
            Add the sound sources {scene} uses, then set each one just for this scene: live or muted, and its level. When {scene} goes on air
            only these play; every other source is muted. Saved for every dashboard as you go.
          </p>
          {!list && <p className="small sp-pane-auto">{scene}'s default list (from the roles). Change anything and it becomes this scene's own list.</p>}
          {!added.length && <p className="small sp-pane-warn">Nothing on the list: {scene} goes on air silent. Add a source below.</p>}
          {added.length > 0 && (
            <ul className="sp-pane-levels">
              {added.map((n) => {
                const live = inputOverride(config, scene, n) ?? true;
                const v = sceneVolume(config, scene, n);
                const own = config.sceneVolumes?.[scene]?.[n] !== undefined;
                const missing = !inputs.some((a) => a.name === n);
                return (
                  <li key={n} className={live ? "is-set" : ""}>
                    <button className={`btn btn-ghost btn-icon btn-sm`} aria-pressed={live} disabled={!canSetUp} onClick={() => setLive(n, !live)}
                      title={live ? "Live on this scene (click: muted here)" : "Muted on this scene (click: live)"} aria-label={`${n}: ${live ? "live" : "muted"}`}>
                      {live ? <Volume2 size={14} /> : <VolumeX size={14} />}
                    </button>
                    <span className="sp-pane-in" title={missing ? `${n} isn't in OBS right now` : n}>{label(n)}{missing && <span className="muted xs"> (not in OBS)</span>}</span>
                    {v === undefined ? (
                      <button className="btn btn-ghost btn-sm" disabled={!canSetUp} onClick={() => setLevel(n, Math.round(fader(n) ?? -20))} title="Its fader is left where it is: click to give it a level on this scene">Set a level</button>
                    ) : (
                      <span className="sp-pane-lv">
                        <input type="range" min={-60} max={0} step={0.5} value={v} disabled={!canSetUp || !live} aria-label={`${n} level on ${scene}`} onChange={(e) => setLevel(n, Number(e.target.value))} />
                        <span className="mono xs sp-pane-db">{v.toFixed(1)} dB{n === MUSIC_INPUT && !own ? " (usual)" : ""}</span>
                      </span>
                    )}
                    <button className="btn btn-ghost btn-icon btn-sm" disabled={!canSetUp} onClick={() => remove(n)} aria-label={`Remove ${n} from ${scene}`} title="Take it off this scene (muted here)"><X size={14} /></button>
                  </li>
                );
              })}
            </ul>
          )}
          {canSetUp && notAdded.length > 0 && (
            <div className="sp-pane-add">
              <div className="sp-pane-add-head"><b className="xs">Add a source</b>{notAdded.length > 6 && <input className="input" value={find} placeholder="Find…" aria-label="Find a source" onChange={(e) => setFind(e.target.value)} />}</div>
              {recRows.length > 1 && <button className="btn btn-ghost btn-sm" onClick={() => add(recRows.map((a) => a.name))}><Star size={13} /> Add all recommended ({recRows.length})</button>}
              <ul className="sp-pane-addlist">
                {recRows.map((a) => addRow(a, true))}
                {soundRows.map((a) => addRow(a, false))}
              </ul>
              {silentRows.length > 0 && (
                <>
                  <button className="btn btn-ghost btn-sm linkish" onClick={() => setSilentOpen(!silentOpen)}>{silentOpen ? "Hide" : "Show"} cameras and graphics ({silentRows.length}, no sound of their own)</button>
                  {silentOpen && <ul className="sp-pane-addlist">{silentRows.map((a) => addRow(a, false))}</ul>}
                </>
              )}
            </div>
          )}
          {comms && !added.includes(commsSourceName(config, comms)) && <p className="muted xs"><Headset size={12} /> Team {comms}'s comms belong to this scene: add “{commsSourceName(config, comms)}” to hear them.</p>}
          {!list && (
            <details className="sp-pane-autoplan">
              <summary className="xs">Change the default list by role</summary>
              <div className="sp-pane-roles">
                {ROLES.map((r) => (
                  <button key={r} className={`btn btn-sm toggle ${want[r] ? "btn-on" : ""}`} aria-pressed={want[r]} disabled={!canSetUp} onClick={() => setRole(r, !want[r])}>
                    <span className="dot" /> {ROLE_LABEL[r]} {want[r] ? "live" : "muted"}
                  </button>
                ))}
              </div>
            </details>
          )}
          {!on && <p className="muted xs">Connect to OBS to see every source (only the hub's own three are listed now) and the mixer.</p>}
          <div className="sp-pane-saveall">
            {canSetUp && changed && <button className="btn btn-ghost btn-sm" onClick={reset}><RotateCcw size={14} /> Back to {config.soundDefault ? `“${config.soundDefault}”` : "the default"}</button>}
            {canSetUp && <button className="btn btn-primary btn-sm" onClick={saveAll} title="Saves every scene's sound (and the OBS faders) as your default sound setup, kept through a tournament reset"><Save size={14} /> Save sound for all scenes</button>}
          </div>
          {saved && <p className="muted xs" role="status">{saved}</p>}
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
