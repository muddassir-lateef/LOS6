// Live → Sound: saved sound setups. Save every scene's sound (and the music's settings and the OBS faders) under a
// name, load it back later, mark one as the default ("Back to the default" then goes to it). See lib/soundPresets.ts.
import { Download, Save, Star, Trash2 } from "lucide-react";
import { useState } from "react";
import { applySceneAudio } from "../lib/actions";
import type { HubConfig, SoundPreset } from "../lib/cameras";
import { applyMusicDuck } from "../lib/music";
import type { Obs } from "../lib/obs";
import { deletePreset, loadPreset, matchesPreset, savePreset } from "../lib/soundPresets";
import { offerUndo } from "../lib/undo";

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function SoundPresets({ obs, config, setConfig }: { obs: Obs; config: HubConfig; setConfig: (c: HubConfig) => void }) {
  const on = obs.status === "connected";
  const [name, setName] = useState("");
  const [asDefault, setAsDefault] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const list = config.soundPresets ?? [];

  /** OBS follows a loaded setup: the faders, the music's lowering, the scene on air. */
  const toObs = async (cfg: HubConfig, p: SoundPreset | null) => {
    if (!on) return;
    const have = new Set(obs.info.audio.map((a) => a.name));
    for (const [n, db] of Object.entries(p?.faders ?? {})) if (have.has(n)) await obs.obs.call("SetInputVolume", { inputName: n, inputVolumeDb: db }).catch(() => {});
    await applyMusicDuck(obs.obs, cfg).catch(() => "");
    if (obs.info.program) await applySceneAudio(obs, cfg, obs.info.program).catch(() => {});
  };

  const save = () => {
    const n = name.trim();
    if (!n) return;
    const was = config;
    const next = savePreset(config, n, on ? obs.info.audio : null, asDefault);
    setConfig(next);
    setName(""); setAsDefault(false);
    setNote(`Saved “${n}”${asDefault ? " as the default" : ""}${on ? " with the OBS faders as they are now" : " (connect to OBS to save the faders too)"}.`);
    offerUndo(`Saved sound setup “${n}”`, () => setConfig(was));
  };
  const load = (p: SoundPreset) => {
    const was = config;
    const wasFaders = on ? Object.fromEntries(obs.info.audio.filter((a) => a.volumeDb > -100).map((a) => [a.name, a.volumeDb])) : {};
    const next = loadPreset(config, p);
    setConfig(next);
    void toObs(next, p);
    setNote(`Loaded “${p.name}”.`);
    offerUndo(`Loaded sound setup “${p.name}”`, () => { setConfig(was); void toObs(was, { ...p, faders: wasFaders }); });
  };
  const star = (p: SoundPreset) => {
    const was = config;
    const v = config.soundDefault === p.name ? "" : p.name;
    setConfig({ ...config, soundDefault: v });
    offerUndo(v ? `“${p.name}” is the default` : "Back to the hub's own defaults", () => setConfig(was));
  };
  const drop = (p: SoundPreset) => {
    const was = config;
    setConfig(deletePreset(config, p.name));
    offerUndo(`Deleted sound setup “${p.name}”`, () => setConfig(was));
  };

  return (
    <div className="sp-presets">
      <div className="sp-presets-head">
        <b>Saved sound setups</b>
        <span className="muted xs">Every scene's sound, the music's settings and the OBS faders. Kept through a tournament reset. The ★ one is what “Back to the default” goes to.</span>
      </div>
      {list.length > 0 && (
        <ul className="sp-presets-list">
          {list.map((p) => {
            const isDef = config.soundDefault === p.name;
            const now = matchesPreset(config, p);
            return (
              <li key={p.name} className={isDef ? "is-default" : ""}>
                <button className={`btn btn-ghost btn-icon btn-sm${isDef ? " is-on" : ""}`} aria-pressed={isDef} onClick={() => star(p)}
                  title={isDef ? "The default (click: back to the hub's own defaults)" : "Make this the default"} aria-label={`${p.name}: default`}><Star size={14} fill={isDef ? "currentColor" : "none"} /></button>
                <span className="sp-presets-name"><b>{p.name}</b> <span className="muted xs">{when(p.savedAt)}{p.faders ? ` · ${Object.keys(p.faders).length} faders` : ""}{now ? " · in use" : ""}</span></span>
                <button className="btn btn-sm" onClick={() => load(p)} title="Use these settings now (Undo to go back)"><Download size={14} /> Load</button>
                <button className="btn btn-ghost btn-sm" onClick={() => { setName(p.name); setAsDefault(isDef); }} title="Overwrite it with the settings as they are now: the name goes in the box, then Save">Update</button>
                <button className="btn btn-ghost btn-icon btn-sm" onClick={() => drop(p)} aria-label={`Delete ${p.name}`} title="Delete (Undo to bring it back)"><Trash2 size={14} /></button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="sp-presets-save">
        <input className="input" value={name} maxLength={40} placeholder="Name, e.g. Event day" aria-label="Name for the sound setup" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()} />
        <label className="xs"><input type="checkbox" checked={asDefault} onChange={(e) => setAsDefault(e.target.checked)} /> Make it the default</label>
        <button className="btn btn-primary btn-sm" disabled={!name.trim()} onClick={save}>
          <Save size={14} /> {list.some((p) => p.name === name.trim()) ? "Save over it" : "Save current settings"}
        </button>
      </div>
      {note && <p className="muted xs" role="status">{note}</p>}
    </div>
  );
}
