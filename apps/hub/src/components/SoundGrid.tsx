// Live → Sound: every scene's sound in one grid, instead of opening each scene's settings.
//   Rows      the LOS6 scenes, by the moment in the show (lib/sceneProfiles.ts SCENE_GROUPS)
//   Columns   how the scene comes on air (LOS6 Stinger / Fade / Cut; the Replay scene always cuts), how long its
//             sounds take to come up and go down (fade), the three roles (caster mics, game sound, music), then
//             every OBS audio input: follows its role, or always live / always muted on that scene, plus an
//             optional level (dB) it's set to when the scene goes on air
// The same settings as the scene pane's "Audio on this scene" (both change the shared hub config, so every
// dashboard sees it at once), applied on every cut to a scene (lib/actions.ts goToScene / applySceneAudio).
// Every change offers Undo; a change to the scene on air applies at once.

import { AlertTriangle, ListChecks, Play, RotateCcw, SlidersHorizontal, Volume2, VolumeX } from "lucide-react";
import { SceneHelp } from "./SceneHelp";
import { SoundPresets } from "./SoundPresets";
import { SourceSync } from "./SourceSync";
import { useMemo, useRef, useState } from "react";
import { applySceneAudio, goToScene, sceneLabel } from "../lib/actions";
import type { HubConfig } from "../lib/cameras";
import { levelsOf, useTick } from "../lib/meters";
import type { AudioInput, Obs } from "../lib/obs";
import {
  audioPlan, FADES, inputOverride, inputWanted, manualSources, REPLAY_LABEL, resetSceneSound, ROLE_LABEL, roleOf, ROLES, sceneAudio, sceneFade, sceneGroups, sceneSoundChanged,
  sceneTransition, sceneVolume, TRANSITION_LABEL, type AudioRole, type SceneTransition,
} from "../lib/sceneProfiles";
import { offerUndo } from "../lib/undo";

const AUDIO_KIND = /^(wasapi_|coreaudio_|pulse_|alsa_|jack_|sndio_|pipewire_audio|ffmpeg_source|vlc_source)/;
const DESKTOP = /wasapi_output_capture|pulse_output_capture|pipewire_audio_output_capture|coreaudio_output_capture/;
const GAME_SCENES = ["Game", "Team A · In game", "Team B · In game", "Full Camera"];
const DESK_SCENES = ["Casters", "Casters + Teams", "Wall View"];
const fadeText = (ms: number) => (ms ? `${ms / 1000} s` : "None");
const dbText = (db: number) => (db <= -100 ? "−∞" : `${db > 0 ? "+" : ""}${db.toFixed(db % 1 ? 1 : 0)}`);

/** The audio inputs worth showing: ours (comms, caster mic, game sound) and the user's own sound sources. */
export const gridInputs = (audio: AudioInput[]) =>
  audio.filter((a) => a.name.startsWith("LOS6 Comms") || a.name === "LOS6 Caster Mic" || a.name === "LOS6 Game Sound" || a.name === "LOS6 Music" || (!a.name.startsWith("LOS6") && AUDIO_KIND.test(a.kind)));

/** What going to a scene would do to each input right now, in plain words. */
export function sceneCheck(cfg: HubConfig, scene: string, audio: AudioInput[], program: string | null) {
  const { on, off } = audioPlan(cfg, scene, audio);
  const fade = sceneFade(cfg, scene);
  const fromReplay = sceneLabel(program) === REPLAY_LABEL;
  const how = scene === REPLAY_LABEL || fromReplay ? "cut" : sceneTransition(cfg, scene);
  const lines: string[] = [];
  for (const a of gridInputs(audio)) {
    const v = sceneVolume(cfg, scene, a.name);
    const lv = v !== undefined ? ` at ${dbText(v)} dB` : "";
    if (on.includes(a.name)) lines.push(`${a.name} comes up${lv}${fade ? ` (fades in over ${fadeText(fade)})` : ""}`);
    else if (off.includes(a.name)) lines.push(`${a.name} goes${fade ? ` (fades out over ${fadeText(fade)})` : " off"}`);
    else if (!a.muted) lines.push(`${a.name} stays live${v !== undefined && Math.abs(a.volumeDb - v) >= 0.25 ? `, moves to ${dbText(v)} dB` : ""}`);
  }
  if (cfg.autoAudio === false) lines.unshift("Mics follow scenes is OFF: the sound won't change by itself.");
  return { how: how === "cut" && (scene === REPLAY_LABEL || fromReplay) ? "Cut (always, to and from Replay)" : TRANSITION_LABEL[how], lines };
}

/** Things worth a look: a scene with no caster mic, a game scene without the game, Desktop Audio forced on… */
function warnings(cfg: HubConfig, inputs: AudioInput[], transitions: string[]) {
  const w: string[] = [];
  if (cfg.autoAudio === false) w.push("Mics follow scenes is off (Settings): nothing here switches by itself until it's back on.");
  const casters = inputs.filter((a) => roleOf(cfg, a) === "casters");
  if (inputs.length && !casters.length) w.push("No input is tagged Caster mics: pick its role in the column header.");
  for (const s of DESK_SCENES) if (casters.length && !casters.some((a) => inputWanted(cfg, s, a))) w.push(`No caster mic is live on ${s}.`);
  const game = inputs.filter((a) => roleOf(cfg, a) === "game");
  for (const s of GAME_SCENES) {
    if (game.length && !game.some((a) => inputWanted(cfg, s, a))) w.push(`Game sound is off on ${s}.`);
    // music under a game is fine when it's a quiet bed; loud, it fights the casters and the game
    const loud = inputs.filter((a) => roleOf(cfg, a) === "music" && inputWanted(cfg, s, a) && (sceneVolume(cfg, s, a.name) ?? a.volumeDb) > -24);
    if (loud.length) w.push(`Music is loud under the game on ${s} (${loud.map((a) => a.name).join(", ")}): keep it around -30 dB or lower.`);
  }
  for (const a of inputs.filter((x) => DESKTOP.test(x.kind))) {
    const on = sceneGroups(cfg).flatMap((g) => g.scenes).filter((s) => inputOverride(cfg, s, a.name) === true);
    if (on.length) w.push(`${a.name} is set live on ${on.length} scene${on.length === 1 ? "" : "s"}: it would put Discord and system sounds on stream.`);
  }
  const wantsStinger = sceneGroups(cfg).flatMap((g) => g.scenes).some((s) => sceneTransition(cfg, s) === "stinger");
  if (transitions.length && wantsStinger && !transitions.some((t) => /stinger/i.test(t))) w.push("OBS has no LOS6 Stinger yet (Setup → Stinger transition): scenes set to it use OBS's current transition.");
  return w;
}

export function SoundGrid({ obs, config, setConfig }: { obs: Obs; config: HubConfig; setConfig: (c: HubConfig) => void }) {
  const on = obs.status === "connected";
  useTick(400); // the level meters
  const inputs = useMemo(() => (on ? gridInputs(obs.info.audio) : []), [on, obs.info.audio]);
  const levels = on ? levelsOf(obs) : new Map();
  const program = on ? sceneLabel(obs.info.program) : "";
  const [check, setCheck] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const warn = warnings(config, inputs, on ? obs.info.transitions : []);

  /** Save a change for everyone, with Undo; the scene on air gets its new sound at once. */
  const change = (next: HubConfig, text: string, scenes: string[]) => {
    const was = config;
    setConfig(next);
    if (on && scenes.includes(program)) void applySceneAudio(obs, next, program);
    offerUndo(text, () => { setConfig(was); if (on && scenes.includes(program)) void applySceneAudio(obs, was, program); });
  };
  const groups = sceneGroups(config);
  const all = groups.flatMap((g) => g.scenes);

  const setRole = (scene: string, r: AudioRole, v: boolean) =>
    change({ ...config, sceneAudio: { ...config.sceneAudio, [scene]: { ...config.sceneAudio?.[scene], [r]: v } } }, `${scene}: ${ROLE_LABEL[r]} ${v ? "live" : "muted"}`, [scene]);
  const setCell = (scenes: string[], input: string, v: "role" | "live" | "muted") => {
    const si = { ...config.sceneInputs };
    for (const s of scenes) { const cur = { ...si[s] }; if (v === "role") delete cur[input]; else cur[input] = v === "live"; si[s] = cur; }
    change({ ...config, sceneInputs: si }, `${scenes.length === 1 ? scenes[0] : "Every scene"}: ${input} ${v === "role" ? "follows its role" : `always ${v}`}`, scenes);
  };
  const setLevel = (scenes: string[], input: string, db: number | null) => {
    const sv = { ...config.sceneVolumes };
    for (const s of scenes) { const cur = { ...sv[s] }; if (db === null) delete cur[input]; else cur[input] = db; sv[s] = cur; }
    change({ ...config, sceneVolumes: sv }, `${scenes.length === 1 ? scenes[0] : "Every scene"}: ${input} ${db === null ? "level left alone" : `at ${dbText(db)} dB`}`, scenes);
  };
  const setFade = (scenes: string[], ms: number) =>
    change({ ...config, sceneFades: { ...config.sceneFades, ...Object.fromEntries(scenes.map((s) => [s, ms])) } }, `${scenes.length === 1 ? scenes[0] : "Every scene"}: fade ${fadeText(ms)}`, []);
  const setTransition = (scenes: string[], t: SceneTransition) =>
    change({ ...config, sceneTransitions: { ...config.sceneTransitions, ...Object.fromEntries(scenes.filter((s) => s !== REPLAY_LABEL).map((s) => [s, t])) } }, `${scenes.length === 1 ? scenes[0] : "Every scene"}: ${TRANSITION_LABEL[t]}`, []);
  const setInputRole = (input: string, r: AudioRole | "none") =>
    change({ ...config, audioRoles: { ...config.audioRoles, [input]: r } }, `${input} is ${r === "none" ? "left alone" : ROLE_LABEL[r].toLowerCase()}`, all);
  const resetScene = (scene: string) => change(resetSceneSound(config, scene), `${scene}: back to ${config.soundDefault ? `“${config.soundDefault}”` : "the defaults"}`, [scene]);
  const changed = (s: string) => sceneSoundChanged(config, s);

  const go = (s: string) => { setErr(null); goToScene(obs, config, s).catch((e) => setErr((e as Error).message)); };
  const checked = check && on ? sceneCheck(config, check, obs.info.audio, obs.info.program) : null;

  return (
    <section className="card sg">
      <div className="card-head">
        <h2 className="card-title"><SlidersHorizontal size={16} /> Sound and transitions, every scene</h2>
      </div>
      <div className="card-body stack">
        <p className="muted xs">
          One row per scene: how it comes on air, how fast its sounds change, which are live and at what level. Saved for every dashboard and used on
          every cut to that scene. A cell <b>follows its role</b> (faint) unless you set it <b>always live</b> or <b>always muted</b> there (click to cycle).
          A level is optional: empty leaves that fader where it is. To and from <b>Replay</b> it's always a plain cut (replays need it).
        </p>
        <SoundPresets obs={obs} config={config} setConfig={setConfig} />
        <SourceSync obs={obs} config={config} />
        {!on && <p className="small sp-pane-warn">Connect to OBS (On air) to see every audio input. The roles, fades and transitions can be set now.</p>}
        {warn.length > 0 && (
          <ul className="sg-warn" aria-label="Worth a look">
            {warn.map((w) => <li key={w}><AlertTriangle size={13} /> {w}</li>)}
          </ul>
        )}
        {err && <p className="error-text small" role="alert">{err}</p>}
        {checked && (
          <div className="sg-check" role="status">
            <b>If {check} goes on air now:</b> {checked.how}.
            <ul>{checked.lines.length ? checked.lines.map((l) => <li key={l}>{l}</li>) : <li>No sound changes.</li>}</ul>
            <button className="btn btn-ghost btn-sm" onClick={() => setCheck(null)}>Close</button>
          </div>
        )}

        <div className="sg-wrap">
          <table className="sg-table">
            <thead>
              <tr>
                <th className="sg-scene">Scene</th>
                <th>
                  <span className="sg-hl">Transition</span>
                  <select className="select sg-bulk" value="" aria-label="Transition on every scene" onChange={(e) => e.target.value && setTransition(all, e.target.value as SceneTransition)}>
                    <option value="">All…</option>
                    {(["stinger", "fade", "cut"] as SceneTransition[]).map((t) => <option key={t} value={t}>{TRANSITION_LABEL[t]}</option>)}
                  </select>
                </th>
                <th>
                  <span className="sg-hl">Fade</span>
                  <select className="select sg-bulk" value="" aria-label="Fade on every scene" onChange={(e) => e.target.value !== "" && setFade(all, Number(e.target.value))}>
                    <option value="">All…</option>
                    {FADES.map((f) => <option key={f} value={f}>{fadeText(f)}</option>)}
                  </select>
                </th>
                {ROLES.map((r) => <th key={r} className="sg-role"><span className="sg-hl">{ROLE_LABEL[r]}</span><small className="muted">role</small></th>)}
                {inputs.map((a) => {
                  const r = roleOf(config, a);
                  const lv = levels.get(a.name);
                  const pct = lv ? Math.max(0, Math.min(100, ((lv.db + 60) / 60) * 100)) : 0;
                  return (
                    <th key={a.name} className="sg-in">
                      <span className="sg-hl" title={a.name}>{a.muted ? <VolumeX size={12} /> : <Volume2 size={12} />} {a.name}</span>
                      <span className="sg-meter" title={`Now: ${a.muted ? "muted" : `${dbText(a.volumeDb)} dB`}`}><span style={{ width: `${a.muted ? 0 : pct}%` }} /></span>
                      <select className="select sg-bulk" value={r} aria-label={`${a.name}: role`} onChange={(e) => setInputRole(a.name, e.target.value as AudioRole | "none")}>
                        {ROLES.map((x) => <option key={x} value={x}>{ROLE_LABEL[x]}</option>)}
                        <option value="none">Leave alone</option>
                      </select>
                      <select className="select sg-bulk" value="" aria-label={`${a.name} on every scene`}
                        onChange={(e) => { const v = e.target.value; if (v === "clear") setLevel(all, a.name, null); else if (v) setCell(all, a.name, v as "role" | "live" | "muted"); }}>
                        <option value="">Every scene…</option>
                        <option value="role">Follow its role</option>
                        <option value="live">Always live</option>
                        <option value="muted">Always muted</option>
                        <option value="clear">Clear its levels</option>
                      </select>
                    </th>
                  );
                })}
              </tr>
            </thead>
            {groups.map((g) => (
              <tbody key={g.title}>
                <tr className="sg-group"><th colSpan={6 + inputs.length}>{g.title} <span className="muted xs">{g.hint}</span></th></tr>
                {g.scenes.map((s) => {
                  const want = sceneAudio(config, s);
                  const isReplay = s === REPLAY_LABEL;
                  return (
                    <tr key={s} className={program === s ? "is-air" : ""}>
                      <th className="sg-scene">
                        <span className="sg-sname">{s}<SceneHelp scene={s} />{program === s && <span className="pill pill-live">On air</span>}</span>
                        <span className="sg-acts">
                          {on && program !== s && !isReplay && <button className="btn btn-ghost btn-icon btn-sm" title={`Put ${s} on air`} aria-label={`Put ${s} on air`} onClick={() => go(s)}><Play size={13} /></button>}
                          {on && <button className="btn btn-ghost btn-icon btn-sm" title="What would change if it went on air now" aria-label={`Check ${s}`} onClick={() => setCheck(s)}><ListChecks size={13} /></button>}
                          {changed(s) && <button className="btn btn-ghost btn-icon btn-sm" title={config.soundDefault ? `Back to “${config.soundDefault}”` : "Back to the defaults"} aria-label={`Reset ${s}`} onClick={() => resetScene(s)}><RotateCcw size={13} /></button>}
                        </span>
                      </th>
                      <td>
                        {isReplay ? <span className="muted xs" title="Replays always cut in and out">Cut (always)</span> : (
                          <select className="select sg-sel" value={sceneTransition(config, s)} aria-label={`${s}: transition`} onChange={(e) => setTransition([s], e.target.value as SceneTransition)}>
                            {(["stinger", "fade", "cut"] as SceneTransition[]).map((t) => <option key={t} value={t}>{TRANSITION_LABEL[t]}</option>)}
                          </select>
                        )}
                      </td>
                      <td>
                        <select className="select sg-sel" value={sceneFade(config, s)} aria-label={`${s}: fade`} onChange={(e) => setFade([s], Number(e.target.value))}>
                          {FADES.map((f) => <option key={f} value={f}>{fadeText(f)}</option>)}
                        </select>
                      </td>
                      {manualSources(config, s) ? (
                        <td colSpan={ROLES.length}><span className="muted xs" title="Its sources are added by hand in its settings (the gear on the Scenes card): only those play">Set up by hand</span></td>
                      ) : ROLES.map((r) => (
                        <td key={r}>
                          <button className={`sg-role-btn${want[r] ? " is-on" : ""}`} aria-pressed={want[r]} title={`${ROLE_LABEL[r]} on ${s}: ${want[r] ? "live" : "muted"} (click to switch)`} onClick={() => setRole(s, r, !want[r])}>
                            {want[r] ? "Live" : "Off"}
                          </button>
                        </td>
                      ))}
                      {inputs.map((a) => {
                        const o = inputOverride(config, s, a.name);
                        const live = inputWanted(config, s, a);
                        const v = sceneVolume(config, s, a.name);
                        const next = o === undefined ? "live" : o ? "muted" : "role";
                        return (
                          <td key={a.name} className={`sg-cell${o !== undefined ? " is-set" : ""}`}>
                            <button className={`sg-state ${live === null ? "is-none" : live ? "is-live" : "is-off"}`}
                              title={`${a.name} on ${s}: ${o === undefined ? (live === null ? "left alone" : `follows its role (${live ? "live" : "muted"})`) : `always ${o ? "live" : "muted"}`}. Click: ${next === "role" ? "follow its role" : `always ${next}`}`}
                              onClick={() => setCell([s], a.name, next)}>
                              {live === null ? "·" : live ? <Volume2 size={13} /> : <VolumeX size={13} />}
                            </button>
                            <LevelInput value={v} label={`${a.name} level on ${s} (dB)`} onCommit={(db) => setLevel([s], a.name, db)} />
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            ))}
          </table>
        </div>
      </div>
    </section>
  );
}

/** A level in dB, or empty (leave the fader alone). Saved on Enter or when leaving the box. */
function LevelInput({ value, label, onCommit }: { value: number | undefined; label: string; onCommit: (db: number | null) => void }) {
  const [text, setText] = useState<string | null>(null);
  const cancel = useRef(false);
  const shown = text ?? (value === undefined ? "" : String(value));
  const commit = () => {
    if (cancel.current) { cancel.current = false; setText(null); return; }
    if (text === null) return;
    const t = text.trim().replace(/db$/i, "").replace("−", "-");
    setText(null);
    if (t === "") { if (value !== undefined) onCommit(null); return; }
    const n = Math.round(Number(t) * 2) / 2;
    if (!Number.isFinite(n)) return;
    const db = Math.max(-60, Math.min(10, n));
    if (db !== value) onCommit(db);
  };
  return (
    <input className="sg-db" inputMode="decimal" placeholder="dB" value={shown} aria-label={label} title={`${label}: empty = leave the fader where it is`}
      onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") { cancel.current = true; (e.target as HTMLInputElement).blur(); } }} />
  );
}
