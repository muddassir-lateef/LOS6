import QRCode from "qrcode";
import { ask } from "../lib/confirm";
import { LayoutTemplate, RotateCcw, Save, Undo2, Trash2, Camera as CameraIcon, Copy, Download, ExternalLink, Film, Hammer, Headphones, Link2, Mic, MonitorPlay, Music, PackageOpen, Plus, QrCode, RefreshCw, Video, X } from "lucide-react";
import { useEffect, useState } from "react";
import { downloadVdoLinks } from "../lib/vdoLinks";
import { camInputName, ROOMS, casterMicPushUrl, commsPushUrl, monitorPushUrl, DEFAULT_CASTER_MIC, DEFAULT_COMMS, GAME_SOUND_INPUT, LOS6_CAMERAS, pushUrl, type Camera, type Comms, type HubConfig } from "../lib/cameras";
import { isFullAdmin, type Auth } from "../lib/auth";
import { TournamentReset } from "../components/TournamentReset";
import { applyLayout, captureLayout, clearLayout, loadLayout, saveLayout, type LayoutRow } from "../lib/layouts";
import type { Obs } from "../lib/obs";
import { addCasterMic, addDiscordComms, OVERLAY_URLS, removeLos6, setupObs, syncCameraSources } from "../lib/setup";
import { checkData, checkImages, type Issue } from "../lib/dataCheck";
import { usePublishedTeams } from "../lib/publishedTeams";
import { useSeries } from "../lib/series";
import { useSeriesGames } from "../lib/seriesGames";
import { ListChecks } from "lucide-react";
import { STINGER_CUT_MS } from "./overlays/Stinger";

const STINGER_NAME = "LOS6 Stinger";
const EXTRA_URLS = [
  { name: "Venue TV", path: "/tv" },
  { name: "Stinger preview", path: "/overlay/stinger" },
];
import { ConnectPanel } from "./Control";
import { offerUndo } from "../lib/undo";
import { applyMusicDuck, DEFAULT_MUSIC, DUCK_LABEL, MUSIC_INPUT } from "../lib/music";
import { GAME_SHOWN, MUSIC_GAME_DB } from "../lib/sceneProfiles";
import { sceneLabel } from "../lib/actions";

export function Setup({ obs, config, setConfig, auth }: { obs: Obs; config: HubConfig; setConfig: (c: HubConfig) => void; auth: Auth }) {
  const [log, setLog] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<LayoutRow | null | undefined>(undefined); // undefined = loading
  const reloadSaved = () => loadLayout().then(setSaved).catch((e) => { setSaved(null); setLog([`✖ Couldn’t load saved layout: ${e.message}`]); });
  useEffect(() => {
    reloadSaved();
  }, []);
  const say = (s: string) => setLog((l) => [...l, s]);
  const connected = obs.status === "connected";
  const hasBuild = obs.info.slots.length > 0;
  // the address is being typed, so it can be half a URL: never let that crash the page
  const overlayHost = (() => { try { return new URL(config.overlayBase).hostname; } catch { return ""; } })();
  const lanHint = /^(localhost|127\.)/.test(overlayHost);
  const badBase = !overlayHost;

  /** A settings change with an undo back to how they were. */
  const change = (text: string, next: HubConfig) => {
    const prev = config;
    setConfig(next);
    offerUndo(text, () => setConfig(prev));
  };
  const setCam = (i: number, p: Partial<Camera>) =>
    setConfig({ ...config, cameras: config.cameras.map((c, j) => (j === i ? { ...c, ...p } : c)) });

  const addCam = () => {
    const n = config.cameras.length + 1;
    const colors = ["#0891b2", "#be185d", "#4d7c0f", "#9333ea", "#c2410c"];
    change("Camera added", {
      ...config,
      cameras: [...config.cameras, { id: `cam${Date.now()}`, name: `Camera ${n}`, kind: "test", streamId: `los6_cam${n}`, color: colors[n % colors.length], room: config.cameras.at(-1)?.room }],
    });
  };

  const build = async (opts: { skipConfirm?: boolean; useSaved?: boolean } = {}) => {
    if (hasBuild && !opts.skipConfirm && !(await ask(obs.info.streaming
      ? "You are LIVE. Rebuilding blanks the cameras and overlays on stream for a few seconds. Rebuild anyway?"
      : "Rebuild all LOS6 scenes in OBS? Your other scenes stay untouched; camera feeds reconnect."))) return;
    if (badBase) { setLog([`✖ The overlay address “${config.overlayBase}” isn’t a full web address. Use e.g. http://localhost:5173 or https://aoepak.com/los6`]); return; }
    setBusy(true);
    setLog([]);
    try {
      await setupObs(obs.obs, config, say);
      const layout = opts.useSaved === false ? null : await loadLayout();
      if (layout) await applyLayout(obs.obs, layout.data, say);
      else say("Using the default layout.");
      await obs.refreshAll();
    } catch (e: any) {
      setLog((l) => [...l, `✖ ${e?.message ?? e}`]);
    } finally {
      setBusy(false);
    }
  };

  const wipe = async () => {
    if (!(await ask("Delete every LOS6 scene and source from OBS? Your own scenes and sources stay. You can rebuild afterwards."))) return;
    setBusy(true);
    setLog([]);
    try {
      await removeLos6(obs.obs, (s) => setLog((l) => [...l, s]));
      setLog((l) => [...l, "Done. OBS has no LOS6 scenes now. Click Build to create them fresh."]);
      await obs.refreshAll();
      offerUndo("LOS6 scenes removed from OBS", () => build({ skipConfirm: true }));
    } catch (e: any) {
      setLog((l) => [...l, `✖ ${e?.message ?? e}`]);
    } finally {
      setBusy(false);
    }
  };

  // Push new URLs into existing camera sources without rebuilding scenes.
  // (The dashboard also does this automatically whenever the camera settings change.)
  const applyCams = async () => {
    setBusy(true);
    try {
      const { inputs } = await obs.obs.call("GetInputList");
      const existing = new Set((inputs as { inputName: string }[]).map((i) => i.inputName));
      const missing = config.cameras.filter((c) => !existing.has(camInputName(c))).map((c) => `• ${c.name}: not in OBS yet (rebuild to add it)`);
      const changed = await syncCameraSources(obs.obs, config);
      setLog([...(changed.length ? changed : ["✔ OBS already uses these camera links."]), ...missing]);
    } catch (e: any) {
      setLog([`✖ ${e?.message ?? e}`]);
    } finally {
      setBusy(false);
    }
  };

  const [micLog, setMicLog] = useState<string[]>([]);
  const addMic = async () => {
    setBusy(true);
    try { setMicLog(await addCasterMic(obs.obs, config)); }
    catch (e: any) { setMicLog([`✖ ${e?.message ?? e}`]); }
    finally { setBusy(false); }
  };
  const [discordLog, setDiscordLog] = useState<string[]>([]);
  const addDiscord = async () => {
    setBusy(true);
    try { setDiscordLog(await addDiscordComms(obs.obs, config)); }
    catch (e: any) { setDiscordLog([`✖ ${e?.message ?? e}`]); }
    finally { setBusy(false); }
  };
  const comms = config.comms?.length ? config.comms : DEFAULT_COMMS;
  const setComms = (team: Comms["team"], p: Partial<Comms>) =>
    setConfig({ ...config, comms: comms.map((c) => (c.team === team ? { ...c, ...p } : c)) });

  const loadKit = async () => {
    if (!(await ask("Replace the camera list with the LOS6 kit? 12 VDO.Ninja cameras: in each cabin the wall cam (its one room camera, at the far end of the glass) and a webcam on each player's monitor (A1–A3, B1–B3); then Room 3, the casters, and in the lounge the crowd Insta360 and the roaming cam. Team comms come from the A2 and B2 webcams. Then Rebuild in OBS."))) return;
    change("Camera list replaced with the LOS6 kit", { ...config, cameras: LOS6_CAMERAS, comms: DEFAULT_COMMS });
  };

  return (
    <>
      {connected && <ConnectPanel obs={obs} config={config} setConfig={setConfig} />}

      <section className="card">
        <div className="card-head"><h2 className="card-title"><CameraIcon size={16} /> Cameras</h2></div>
        <div className="card-body stack">
          <p className="muted small">
            <b>Test</b> cameras show a moving colour pattern so you can try every layout with no hardware.
            Switch one to <b>VDO.Ninja</b>, open its link below on a phone, then click <b>Update camera sources</b>.
          </p>
          <div className="tbl-wrap">
            <table className="tbl cam-tbl">
              <thead>
                <tr><th style={{ width: 52 }}>Colour</th><th>Name</th><th style={{ width: 140 }}>Room</th><th style={{ width: 150 }}>Type</th><th style={{ width: 130 }}>Quality</th><th style={{ width: 70 }}>Mic</th><th>VDO.Ninja stream id</th><th style={{ width: 48 }}></th></tr>
              </thead>
              <tbody>
                {config.cameras.map((c, i) => (
                  <tr key={c.id}>
                    <td data-label="Colour"><input type="color" className="input-color" value={c.color} onChange={(e) => setCam(i, { color: e.target.value })} aria-label={`${c.name} test colour`} /></td>
                    <td data-label="Name"><input className="input" value={c.name} aria-label="Camera name" onChange={(e) => setCam(i, { name: e.target.value })} /></td>
                    <td data-label="Room">
                      <select className="select" value={c.room ?? ""} aria-label={`${c.name} room`} onChange={(e) => setCam(i, { room: e.target.value || undefined })}>
                        <option value="">Other</option>
                        {[...new Set([...ROOMS, ...(c.room ? [c.room] : [])])].map((r) => <option key={r} value={r}>{r}</option>)}
                      </select>
                    </td>
                    <td data-label="Type">
                      <select className="select" value={c.kind} aria-label="Camera type" onChange={(e) => setCam(i, { kind: e.target.value as Camera["kind"] })}>
                        <option value="test">Sample picture (no camera)</option>
                        <option value="vdo">VDO.Ninja</option>
                        <option value="join">Two cameras joined</option>
                      </select>
                      {c.kind === "join" && (
                        <div className="cam-join">
                          {(["left", "right"] as const).map((side) => (
                            <label key={side}>{side === "left" ? "Left" : "Right"}
                              <select className="select" value={c.join?.[side] ?? ""} aria-label={`${c.name}: ${side} camera`}
                                onChange={(e) => setCam(i, { join: { left: c.join?.left ?? "", right: c.join?.right ?? "", ...c.join, [side]: e.target.value } })}>
                                <option value="">Pick…</option>
                                {config.cameras.filter((x) => x.kind !== "join").map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                              </select>
                            </label>
                          ))}
                          <label title="How wide the soft glow over the join is (% of the whole picture's width)">Glow width · {(c.join?.feather ?? 3).toFixed(2).replace(/\.?0+$/, "")}%
                            <input type="range" min="0" max="15" step="0.25" value={c.join?.feather ?? 3}
                              onChange={(e) => setCam(i, { join: { left: "", right: "", ...c.join, feather: Number(e.target.value) } })} />
                          </label>
                          <label title="How strong the glow's colour is (0: only the soft blur)">Glow strength · {Math.round((c.join?.glowStrength ?? 0.22) * 100)}%
                            <input type="range" min="0" max="1" step="0.01" value={c.join?.glowStrength ?? 0.22}
                              onChange={(e) => setCam(i, { join: { left: "", right: "", ...c.join, glowStrength: Number(e.target.value) } })} />
                          </label>
                          <label title="The glow's colour">Glow colour
                            <input type="color" className="input-color" value={c.join?.glowColor ?? "#f0be6e"}
                              onChange={(e) => setCam(i, { join: { left: "", right: "", ...c.join, glowColor: e.target.value } })} />
                          </label>
                        </div>
                      )}
                    </td>
                    <td data-label="Quality">
                      <select className="select" value={c.quality ?? "full"} aria-label={`${c.name} quality`} title="Light: 720p at 2 Mbps, for webcams shown small. Full: 1080p at 6 Mbps." onChange={(e) => setCam(i, { quality: e.target.value === "light" ? "light" : undefined })}>
                        <option value="full">Full 1080p</option>
                        <option value="light">Light 720p</option>
                      </select>
                    </td>
                    <td data-label="Mic">
                      <input type="checkbox" checked={c.mic !== false} aria-label={`${c.name} sends its mic`} title="Sends its mic (needed for a team's comms). Off: video only, so a cabin's webcams don't double the voices."
                        onChange={(e) => setCam(i, { mic: e.target.checked ? undefined : false })} />
                    </td>
                    <td data-label="VDO.Ninja stream id"><input className="input mono" value={c.streamId} aria-label="Stream id" onChange={(e) => setCam(i, { streamId: e.target.value.replace(/[^\w-]/g, "") })} /></td>
                    <td className="cam-tbl-x">
                      <button className="btn btn-ghost btn-icon btn-sm" aria-label={`Remove ${c.name}`} onClick={() => change(`Camera “${c.name}” removed`, { ...config, cameras: config.cameras.filter((_, j) => j !== i) })}>
                        <X size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="ov-row">
            <button className="btn" onClick={addCam}><Plus size={15} /> Add camera</button>
            <button className="btn btn-ghost" onClick={loadKit}><PackageOpen size={15} /> Load LOS6 camera kit</button>
            <label className="field" style={{ minWidth: 260, flex: 1, maxWidth: 380 }}>
              VDO.Ninja password
              <input key={config.vdoPassword} className="input mono" defaultValue={config.vdoPassword} placeholder="Keeps your cameras private"
                onBlur={async (e) => {
                  const v = e.target.value.trim();
                  if (v === config.vdoPassword) return;
                  if ((await ask("Change the camera password? Every camera drops off until its link is opened again."))) change("Camera password changed", { ...config, vdoPassword: v });
                  else e.target.value = config.vdoPassword;
                }} />
              <span className="muted xs">Unique to this hub, so your cameras never mix with anyone else’s. The camera links below include it; if you change it, re-open them on the cameras.</span>
            </label>
          </div>
        </div>
      </section>

      <section className="card">
        <div className="card-head"><h2 className="card-title"><Headphones size={16} /> Team comms</h2></div>
        <div className="card-body stack">
          <p className="muted small">
            Each team room’s voice comes in as a VDO.Ninja audio feed and plays only on that team’s scenes.
            Use the <b>room camera’s mic</b> (simplest), or a <b>separate device</b>, e.g. a laptop in the team’s Discord call that sends its audio.
            Camera video itself is always silent, so nothing doubles up.
          </p>
          <div className="tbl-wrap">
            <table className="tbl">
              <thead><tr><th style={{ width: 90 }}>Team</th><th style={{ width: 220 }}>Audio from</th><th>Camera / stream id</th></tr></thead>
              <tbody>
                {comms.map((cm) => (
                  <tr key={cm.team}>
                    <td><b>Team {cm.team}</b></td>
                    <td>
                      <select className="select" aria-label={`Team ${cm.team} comms source`} value={cm.source} onChange={(e) => setComms(cm.team, { source: e.target.value as Comms["source"] })}>
                        <option value="camera">Room camera mic</option>
                        <option value="custom">Separate device</option>
                        <option value="discord">Discord on the stream PC</option>
                      </select>
                    </td>
                    <td>
                      {cm.source === "camera" ? (
                        <>
                          <select className="select" aria-label={`Team ${cm.team} comms camera`} value={cm.cameraId} onChange={(e) => setComms(cm.team, { cameraId: e.target.value })}>
                            {config.cameras.map((c) => <option key={c.id} value={c.id}>{c.name}{c.mic === false ? " (mic off)" : ""}</option>)}
                          </select>
                          {config.cameras.find((c) => c.id === cm.cameraId)?.mic === false && <span className="error-text xs">This camera's mic is off (Cameras → Mic): the comms will be silent.</span>}
                        </>
                      ) : cm.source === "discord" ? (
                        <span className="muted small">“LOS6 Comms · Discord”: join Team {cm.team}’s voice channel in Discord on the stream PC.</span>
                      ) : (
                        <input className="input mono" aria-label={`Team ${cm.team} comms stream id`} value={cm.streamId} onChange={(e) => setComms(cm.team, { streamId: e.target.value.replace(/[^\w-]/g, "") })} />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {comms.some((c) => c.source === "discord") && (
            <div className="stack">
              <p className="muted small">
                One Discord capture on the stream PC, added to the Team A/B scenes on top of your current setup (no rebuild, nothing else changes).
                In Discord there: <b>mute your mic</b>, turn off Discord’s notification sounds, and join the voice channel of the team on air.
              </p>
              <div className="row">
                <button className="btn btn-sm" disabled={!connected || busy} onClick={addDiscord}>Add Discord capture to OBS</button>
                {!connected && <span className="muted xs">Connect to OBS first.</span>}
              </div>
              {discordLog.length > 0 && <pre className="mono xs">{discordLog.join("\n")}</pre>}
            </div>
          )}
        </div>
      </section>

      <section className="card">
        <div className="card-head"><h2 className="card-title"><Mic size={16} /> Caster mic &amp; game sound</h2></div>
        <div className="card-body stack">
          <div className="seg" role="group" aria-label="Where the caster mic comes from">
            {(["pc", "vdo"] as const).map((src) => (
              <button key={src} aria-pressed={(config.casterMic ?? DEFAULT_CASTER_MIC).source === src}
                onClick={() => (config.casterMic ?? DEFAULT_CASTER_MIC).source !== src
                  && change(`Caster mic: ${src === "pc" ? "plugged into the OBS PC" : "VDO.Ninja"}`, { ...config, casterMic: { ...(config.casterMic ?? DEFAULT_CASTER_MIC), source: src } })}>
                {src === "pc" ? "Plugged into the OBS PC" : "VDO.Ninja (phone or laptop)"}
              </button>
            ))}
          </div>
          {(config.casterMic ?? DEFAULT_CASTER_MIC).source === "pc" ? (
            <p className="muted small">
              <b>Best when the casters sit at the stream PC:</b> no delay, no Wi-Fi in the way. Plug the mic in (USB, or XLR through an audio interface),
              add it in OBS (Sources → + → Audio Input Capture), and check it’s tagged <b>Caster mics</b> in Live → Scenes → audio. It then turns on and off with the scenes by itself.
            </p>
          ) : (
            <>
              <p className="muted small">
                <b>For casters away from the stream PC.</b> Open the <b>Caster mic</b> link (in Camera links below) on a phone or laptop at the desk, pick the headset or desk mic, and tap Start.
                Then <b>Add caster mic to OBS</b> (below): “LOS6 Caster Mic” goes into every LOS6 scene on top of your current setup (no rebuild) and turns on and off with them, like a plugged-in mic.
                It arrives about 0.1–0.3 s late and needs good Wi-Fi (a cable for the laptop is better). The desk camera comes the same way, so they stay in sync.
              </p>
              <label className="field" style={{ maxWidth: 320 }}>
                Stream id
                <input className="input mono" value={(config.casterMic ?? DEFAULT_CASTER_MIC).streamId}
                  onChange={(e) => setConfig({ ...config, casterMic: { source: "vdo", streamId: e.target.value.replace(/[^\w-]/g, "") || DEFAULT_CASTER_MIC.streamId } })} />
              </label>
              <div className="row">
                <button className="btn btn-sm" disabled={!connected || busy} onClick={addMic}>Add caster mic to OBS</button>
                {!connected && <span className="muted xs">Connect to OBS first.</span>}
              </div>
              {micLog.length > 0 && <pre className="mono xs">{micLog.join("\n")}</pre>}
            </>
          )}
          <p className="muted small">
            <b>Game sound:</b> Rebuild adds <b>{GAME_SOUND_INPUT}</b>, which only hears CaptureAge (or the AoE2 window). Keep <b>Desktop Audio muted</b> all the time:
            it would put Discord and system sounds on stream. The window capture itself has no sound, so nothing doubles up. The Ready check warns if Desktop Audio is on.
            <br /><b>Linux:</b> the game capture works on X11 and Wayland (on Wayland, OBS asks once which window to share: pick CaptureAge).
            Game-only sound needs the <b>obs-pipewire-audio-capture</b> plugin (OBS has no app audio capture built in on Linux); install it, restart OBS, then Rebuild.
          </p>
        </div>
      </section>

      <MusicCard obs={obs} config={config} setConfig={setConfig} />

      <section className="card">
        <div className="card-head"><h2 className="card-title"><Hammer size={16} /> Build OBS scenes</h2></div>
        <div className="card-body stack">
          <label className="field" style={{ maxWidth: 520 }}>
            Overlay base URL: where OBS loads overlays from
            <input className="input mono" value={config.overlayBase} onChange={(e) => setConfig({ ...config, overlayBase: e.target.value.replace(/\/$/, "") })} />
            {badBase && <span className="error-text xs">Needs to start with http:// or https://</span>}
          </label>
          {lanHint && (
            <p className="muted small">
              <code>localhost</code> only works while the hub runs on the OBS computer itself. The online hub (<code>https://aoepak.com/los6</code>) works from any OBS PC.
            </p>
          )}
          <p className="muted small">
            Creates 6 camera slots and 18 scenes. <b>Team A</b> and <b>Team B</b> are the normal game cast with only that team’s comms audio on. The <b>Game</b> slot gets a <b>window capture</b> that picks the <b>CaptureAge</b> window automatically if it’s open (falls back to the AoE2 window; otherwise choose it in OBS), and the game’s sound.
            The <b>poll</b>, the <b>lower third</b> and the clock sit on top of <b>every</b> scene, and the <b>Replay</b> scene can keep the live game in its corner.
            Only things named <b>LOS6…</b> are touched, and your own sources inside a slot are kept.
          </p>
          <div className="row">
            <button className="btn btn-primary" disabled={!connected || busy} onClick={() => build()}>
              <Hammer size={15} /> {hasBuild ? "Rebuild LOS6 scenes in OBS" : "Build LOS6 scenes in OBS"}
            </button>
            <button className="btn" disabled={!connected || busy || !hasBuild} onClick={applyCams}><RefreshCw size={15} /> Update camera sources</button>
            <button className="btn btn-danger" disabled={!connected || busy || !hasBuild} onClick={wipe}><Trash2 size={15} /> Delete all LOS6 scenes</button>
            {!connected && <span className="muted small">Connect to OBS first.</span>}
          </div>
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <h2 className="card-title"><LayoutTemplate size={16} /> Layout</h2>
          <span className={`pill ${saved ? "pill-accent" : ""}`}>
            {saved === undefined ? "Loading…" : saved ? `Saved layout · ${new Date(saved.updated_at).toLocaleString()}` : "Default layout"}
          </span>
        </div>
        <div className="card-body stack">
          <p className="muted small">
            Fine-tune positions, sizes and crops right in OBS (drag and resize; <b>Alt</b>+drag an edge to crop), then <b>Save current layout</b>.
            Rebuilds put your saved layout back, including any of your own sources (logos etc.) you added to LOS6 scenes.
          </p>
          <div className="row">
            <button className="btn btn-primary" disabled={!connected || busy || !hasBuild} onClick={async () => {
              setBusy(true); setLog([]);
              try {
                const layout = await captureLayout(obs.obs);
                const prev = saved;
                await saveLayout(layout, auth.profile?.id);
                offerUndo("Layout saved", async () => { if (prev) await saveLayout(prev.data, auth.profile?.id); else await clearLayout(); await reloadSaved(); });
                const n = Object.values(layout.scenes).reduce((a, s) => a + s.items.length, 0);
                say(`✔ Saved layout: ${Object.keys(layout.scenes).length} scenes, ${n} items`);
                await reloadSaved();
              } catch (e: any) { say(`✖ ${e?.message ?? e}`); } finally { setBusy(false); }
            }}><Save size={15} /> Save current layout</button>
            <button className="btn" disabled={!connected || busy || !saved || !hasBuild} title="Snap OBS back to the saved layout (no rebuild, cameras stay connected)" onClick={async () => {
              setBusy(true); setLog([]);
              try { await applyLayout(obs.obs, saved!.data, say); } catch (e: any) { say(`✖ ${e?.message ?? e}`); } finally { setBusy(false); }
            }}><Undo2 size={15} /> Restore saved layout</button>
            <button className="btn btn-danger" disabled={busy || !saved} onClick={async () => {
              if (!(await ask(connected ? "Forget the saved layout and rebuild all LOS6 scenes with the default positions?" : "Forget the saved layout? (Connect to OBS and rebuild to apply the defaults.)"))) return;
              try {
                const prev = saved!;
                await clearLayout();
                await reloadSaved();
                offerUndo("Saved layout forgotten", async () => { await saveLayout(prev.data, auth.profile?.id); await reloadSaved(); if (obs.status === "connected") await applyLayout(obs.obs, prev.data, say); });
                if (connected) await build({ skipConfirm: true, useSaved: false });
                else setLog(["Saved layout forgotten."]);
              } catch (e: any) { say(`✖ ${e?.message ?? e}`); }
            }}><RotateCcw size={15} /> Reset to default</button>
          </div>
          {!connected && <p className="muted xs">Connect to OBS to save or restore.</p>}
        </div>
      </section>

      {log.length > 0 && <div className="log" role="log" aria-live="polite">{log.join("\n")}</div>}

      <MonitorSetup obs={obs} config={config} setConfig={setConfig} />

      <CameraLinks config={config} />

      <DataCheckCard />

      <StingerCard obs={obs} />

      <section className="card">
        <div className="card-head">
          <h2 className="card-title"><Link2 size={16} /> Overlay URLs</h2>
          <span className="muted xs">OBS browser sources at 1920×1080, or open on a TV</span>
          <span className="spacer" />
          <a className="btn btn-sm" href="/overlays" target="_blank" rel="noreferrer" title="Every overlay with a live preview, to check the look without OBS"><ExternalLink size={14} /> Overlay gallery</a>
        </div>
        <div className="card-body">
          {[...OVERLAY_URLS, ...EXTRA_URLS].map((o) => (
            <div key={o.name} className="url-row">
              <span className="url-row-name">{o.name.replace("LOS6 Overlay · ", "")}</span>
              <span className="url">{config.overlayBase + o.path}</span>
              <button className="btn btn-sm" onClick={() => navigator.clipboard?.writeText(config.overlayBase + o.path)}><Copy size={14} /> Copy</button>
              <a className="btn btn-sm btn-ghost" href={o.path} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Open</a>
            </div>
          ))}
        </div>
      </section>
      {isFullAdmin(auth.profile) && <TournamentReset />}
    </>
  );
}

/** The falcon-wing stinger: OBS can't create transitions over the websocket, so this walks through the one-time setup. */
/** Setup → Data check: what would look wrong on stream (teams, players, series, game log, pictures). */
function DataCheckCard() {
  const teams = usePublishedTeams();
  const series = useSeries();
  const games = useSeriesGames();
  const [imgs, setImgs] = useState<Issue[] | null>(null);
  const [busy, setBusy] = useState(false);
  const quick = series ? checkData({ teams, series, games: games ?? [] }) : [];
  const all = [...quick, ...(imgs ?? [])];
  const run = async () => { setBusy(true); setImgs(await checkImages(teams ?? [])); setBusy(false); };
  return (
    <section className="card">
      <div className="card-head">
        <h2 className="card-title"><ListChecks size={16} /> Data check</h2>
        <span className={`pill ${all.some((x) => x.level === "bad") ? "pill-live" : all.length ? "pill-warn" : "pill-ok"}`}>{all.length ? `${all.length} to fix` : "All good"}</span>
      </div>
      <div className="card-body stack">
        <p className="muted small">What would look wrong on stream: teams without a name, colour, crest or three players, a player in two teams, series without teams or with an odd best-of, game-log civs or maps the app doesn’t know. <b>Check pictures</b> also loads every civ, map and crest picture.</p>
        {all.length ? (
          <ul className="ready-list">
            {all.map((x, i) => <li key={i} className={`is-${x.level}`}><span><b>{x.text}</b><small>{x.fix}</small></span></li>)}
          </ul>
        ) : <p className="small">Everything checked looks right{imgs ? ", pictures included" : ""}.</p>}
        <div className="row">
          <button className="btn btn-sm" disabled={busy} onClick={run}><RefreshCw size={14} /> {busy ? "Checking pictures…" : imgs ? "Check pictures again" : "Check pictures"}</button>
          {imgs && !imgs.length && <span className="muted xs">All {""}pictures load.</span>}
        </div>
      </div>
    </section>
  );
}

function StingerCard({ obs }: { obs: Obs }) {
  const has = obs.info.transitions.includes(STINGER_NAME);
  const active = obs.info.transition === STINGER_NAME;
  const [msg, setMsg] = useState<string | null>(null);
  const use = async () => {
    try {
      await obs.obs.call("SetCurrentSceneTransition", { transitionName: STINGER_NAME });
      setMsg("Stinger is now the active transition.");
    } catch (e: any) {
      setMsg(e?.message ?? String(e));
    }
  };
  return (
    <section className="card">
      <div className="card-head">
        <h2 className="card-title"><Film size={16} /> Stinger transition</h2>
        <span className="spacer" />
        {active ? <span className="pill pill-ok">Active</span> : has ? <span className="pill">Added</span> : <span className="pill pill-warn">Not added yet</span>}
      </div>
      <div className="card-body stack">
        <p className="small">A falcon wing sweeps the LOS6 banner across the screen between scenes. One-time setup in OBS:</p>
        <ol className="small stinger-steps">
          <li><a href="/brand/los6-stinger.webm" download="los6-stinger.webm">Download los6-stinger.webm</a> and save it on the OBS PC.</li>
          <li>In OBS, <b>Scene Transitions</b> → <b>+</b> → <b>Stinger</b>, name it <code>{STINGER_NAME}</code>.</li>
          <li>Video file: the downloaded file. Transition point type: <b>Time (milliseconds)</b>, transition point <code>{STINGER_CUT_MS}</code>.</li>
          <li>Come back here and press <b>Use stinger</b> (or pick it in OBS).</li>
        </ol>
        <div className="row">
          <button className="btn btn-primary btn-sm" disabled={!has || active || obs.status !== "connected"} onClick={use}>Use stinger</button>
          <a className="btn btn-sm btn-ghost" href="/overlay/stinger" target="_blank" rel="noreferrer"><ExternalLink size={14} /> Preview</a>
          {msg && <span className="muted xs">{msg}</span>}
        </div>
      </div>
    </section>
  );
}

function CameraLinks({ config }: { config: HubConfig }) {
  const vdo = config.cameras.filter((c) => c.kind === "vdo");
  const commsDevices = (config.comms ?? []).filter((c) => c.source === "custom");
  const links = [
    ...vdo.map((c) => ({ id: c.id, title: c.name, hint: "Camera", url: pushUrl(c, config) })),
    ...commsDevices.map((c) => ({ id: "comms" + c.team, title: `Team ${c.team} comms`, hint: "Audio only: choose the mic, or the Discord output (Stereo Mix / virtual cable)", url: commsPushUrl(c, config) })),
    ...(config.casterMic?.source === "vdo" ? [{ id: "castermic", title: "Caster mic", hint: "Audio only: on a phone or laptop at the desk, pick the headset or desk mic", url: casterMicPushUrl(config) }] : []),
  ];
  const [qr, setQr] = useState<Record<string, string>>({});
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const out: Record<string, string> = {};
      for (const l of links) out[l.id] = await QRCode.toDataURL(l.url, { margin: 1, width: 208 });
      if (!cancelled) setQr(out);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [links.map((l) => l.id + l.url).join(), config.vdoPassword]);

  if (!links.length) return null;
  return (
    <section className="card">
      <div className="card-head">
        <h2 className="card-title"><QrCode size={16} /> Camera links</h2>
        <span className="muted xs">Open on the device that sends the feed: allow camera/mic access, tap Start</span>
        <button className="btn btn-sm" style={{ marginLeft: "auto" }} onClick={() => downloadVdoLinks(config)} title="Every VDO.Ninja link in one text file, grouped by room, with where each camera goes. The links carry the room password: crew only.">
          <Download size={14} /> Download all links (.txt)
        </button>
      </div>
      <div className="card-body">
        <div className="links">
          {links.map((l) => (
            <div key={l.id} className="link-card">
              {qr[l.id] ? <img src={qr[l.id]} alt={`QR code for ${l.title}`} /> : <div style={{ width: 104, height: 104 }} />}
              <div className="stack" style={{ gap: 6, minWidth: 0 }}>
                <b>{l.title}</b>
                <span className="muted xs">{l.hint}</span>
                <span className="url">{l.url}</span>
                <button className="btn btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => navigator.clipboard?.writeText(l.url)}><Copy size={14} /> Copy link</button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function MonitorSetup({ obs, config, setConfig }: { obs: Obs; config: HubConfig; setConfig: (c: HubConfig) => void }) {
  const m = config.monitor ?? { enabled: false, streamId: "los6_program" };
  const [vcam, setVcam] = useState<boolean | null>(null);
  const connected = obs.status === "connected";
  useEffect(() => {
    if (!connected) return;
    obs.obs.call("GetVirtualCamStatus").then((r) => setVcam(r.outputActive)).catch(() => setVcam(null));
    const on = (d: { outputActive: boolean }) => setVcam(d.outputActive);
    obs.obs.on("VirtualcamStateChanged" as any, on as any);
    return () => {
      obs.obs.off("VirtualcamStateChanged" as any, on as any);
    };
  }, [obs.obs, connected]);
  const url = monitorPushUrl({ ...config, monitor: m });

  return (
    <section className="card">
      <div className="card-head">
        <h2 className="card-title"><MonitorPlay size={16} /> Smooth program monitor</h2>
        <span className="muted xs">Optional: real 30 fps video in the dashboard instead of screenshots</span>
      </div>
      <div className="card-body stack">
        <ol className="muted small steps">
          <li>Start OBS’s Virtual Camera (it carries Program).</li>
          <li>On the <b>OBS PC</b>, open the link below in Chrome or Edge and leave that tab running (minimised is fine).</li>
          <li>Turn on <b>Use live monitor</b>. The On air monitor on the Live tab switches to live video.</li>
        </ol>
        <div className="row">
          <button className="btn" disabled={!connected || vcam === true} onClick={() => obs.obs.call("StartVirtualCam")}>
            <Video size={15} /> {vcam ? "Virtual Camera running" : "Start Virtual Camera"}
          </button>
          <button className={`btn ${m.enabled ? "btn-on" : ""}`} aria-pressed={m.enabled} onClick={() => setConfig({ ...config, monitor: { ...m, enabled: !m.enabled } })}>
            <span className="dot" /> {m.enabled ? "Using live monitor" : "Use live monitor"}
          </button>
        </div>
        <div className="url-row">
          <span className="url-row-name">OBS PC link</span>
          <span className="url">{url}</span>
          <button className="btn btn-sm" onClick={() => navigator.clipboard?.writeText(url)}><Copy size={14} /> Copy</button>
        </div>
      </div>
    </section>
  );
}

/**
 * Music for the whole event (lib/music.ts): "LOS6 Music" plays the LOS6 trailer's music on a loop in every scene
 * (each scene's sound settings say where it's live), going quieter while the casters talk. On/off takes effect on
 * Rebuild; the levels and the lowering apply at once.
 */
function MusicCard({ obs, config, setConfig }: { obs: Obs; config: HubConfig; setConfig: (c: HubConfig) => void }) {
  const m = { ...DEFAULT_MUSIC, ...config.music };
  const [note, setNote] = useState<string | null>(null);
  const on = obs.status === "connected";
  const save = (p: Partial<typeof m>, text: string, duckNow = false) => {
    const was = config;
    const next = { ...config, music: { ...m, ...p } };
    setConfig(next);
    offerUndo(text, () => { setConfig(was); if (duckNow && on) void applyMusicDuck(obs.obs, was).then(setNote, () => {}); });
    if (duckNow && on) applyMusicDuck(obs.obs, next).then(setNote, (e) => setNote((e as Error).message));
  };
  return (
    <section className="card">
      <div className="card-head"><h2 className="card-title"><Music size={16} /> Music</h2></div>
      <div className="card-body stack">
        <p className="muted small">
          <b>LOS6 Music</b> plays the LOS6 trailer's music on a loop, in every scene (from the hub: nothing to install on the OBS PC).
          Each scene's sound settings (Live → Sound) say where it's live and how loud: its normal level on Starting Soon, Break and the boards,
          a quiet bed under the game. Switching it on or off takes effect on <b>Rebuild</b>; the levels and the lowering apply at once.
        </p>
        <label className="row" style={{ gap: 8 }}>
          <input type="checkbox" checked={m.on !== false} onChange={(e) => save({ on: e.target.checked }, `Music ${e.target.checked ? "on" : "off"} (Rebuild to apply)`)} />
          <span><b>Music on</b></span>
        </label>
        <label className="field" style={{ maxWidth: 260 }}>
          Level · {m.volumeDb} dB <span className="muted xs">(Starting Soon, Break, the boards…)</span>
          <input type="range" min={-40} max={0} step={1} value={m.volumeDb ?? -14}
            onChange={(e) => { const v = Number(e.target.value); setConfig({ ...config, music: { ...m, volumeDb: v } }); if (on && !GAME_SHOWN.includes(sceneLabel(obs.info.program))) obs.obs.call("SetInputVolume", { inputName: MUSIC_INPUT, inputVolumeDb: v }).catch(() => {}); }} />
        </label>
        <label className="field" style={{ maxWidth: 260 }} title="Game, Team A/B · In game and Replay: the music stays on, just a quiet bed under the game">
          Level during games · {m.gameVolumeDb ?? MUSIC_GAME_DB} dB
          <input type="range" min={-50} max={-10} step={1} value={m.gameVolumeDb ?? MUSIC_GAME_DB}
            onChange={(e) => { const v = Number(e.target.value); setConfig({ ...config, music: { ...m, gameVolumeDb: v } }); if (on && GAME_SHOWN.includes(sceneLabel(obs.info.program))) obs.obs.call("SetInputVolume", { inputName: MUSIC_INPUT, inputVolumeDb: v }).catch(() => {}); }} />
        </label>
        <label className="row" style={{ gap: 8 }}>
          <input type="checkbox" checked={!!m.duck} onChange={(e) => save({ duck: e.target.checked }, `Music lowering under voices ${e.target.checked ? "on" : "off"}`, true)} />
          <span><b>Lower the music while the casters talk</b> <span className="muted small">(OBS listens to the caster mic and brings the music back about a second after they stop)</span></span>
        </label>
        {m.duck && (
          <label className="field" style={{ maxWidth: 260 }}>
            How much quieter
            <select className="select" value={m.duckAmount ?? "medium"} onChange={(e) => save({ duckAmount: e.target.value as typeof m.duckAmount }, "Music lowering changed", true)}>
              {Object.entries(DUCK_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
        )}
        {note && <p className="muted small" role="status">{note}</p>}
      </div>
    </section>
  );
}
