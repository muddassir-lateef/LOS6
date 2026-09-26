import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { camInputName, pushUrl, viewUrl, type Camera, type HubConfig } from "../lib/cameras";
import type { Obs } from "../lib/obs";
import { OVERLAY_URLS, setupObs } from "../lib/setup";
import { ConnectPanel } from "./Control";

export function Setup({ obs, config, setConfig }: { obs: Obs; config: HubConfig; setConfig: (c: HubConfig) => void }) {
  const [log, setLog] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const connected = obs.status === "connected";
  const hasBuild = obs.info.slots.length > 0;
  const lanHint = /^(localhost|127\.)/.test(new URL(config.overlayBase).hostname);

  const setCam = (i: number, p: Partial<Camera>) =>
    setConfig({ ...config, cameras: config.cameras.map((c, j) => (j === i ? { ...c, ...p } : c)) });

  const addCam = () => {
    const n = config.cameras.length + 1;
    const colors = ["#0891b2", "#be185d", "#4d7c0f", "#9333ea", "#c2410c"];
    setConfig({
      ...config,
      cameras: [...config.cameras, { id: `cam${Date.now()}`, name: `Camera ${n}`, kind: "test", streamId: `los6_cam${n}`, color: colors[n % colors.length] }],
    });
  };

  const build = async () => {
    if (hasBuild && !confirm("Rebuild all LOS6 scenes in OBS? Your other scenes stay untouched; camera feeds reconnect.")) return;
    setBusy(true);
    setLog([]);
    try {
      await setupObs(obs.obs, config, (s) => setLog((l) => [...l, s]));
      await obs.refreshAll();
    } catch (e: any) {
      setLog((l) => [...l, `✖ ${e?.message ?? e}`]);
    } finally {
      setBusy(false);
    }
  };

  // Push new URLs into existing camera sources without rebuilding scenes.
  const applyCams = async () => {
    setBusy(true);
    const out: string[] = [];
    const { inputs } = await obs.obs.call("GetInputList");
    const existing = new Set((inputs as { inputName: string }[]).map((i) => i.inputName));
    for (const c of config.cameras) {
      const name = camInputName(c);
      if (!existing.has(name)) {
        out.push(`• ${c.name}: not in OBS yet (rebuild to add it)`);
        continue;
      }
      await obs.obs.call("SetInputSettings", { inputName: name, inputSettings: { url: viewUrl(c, config) } });
      out.push(`✔ ${c.name} → ${c.kind === "vdo" ? `VDO.Ninja “${c.streamId}”` : "test pattern"}`);
    }
    setLog(out);
    setBusy(false);
  };

  return (
    <div className="grid">
      {connected && <ConnectPanel obs={obs} config={config} setConfig={setConfig} />}

      <section className="panel">
        <h2>Cameras</h2>
        <p className="muted small" style={{ marginTop: 0 }}>
          <b>Test</b> cameras show a moving colour pattern so you can try every layout with no hardware.
          Switch one to <b>VDO.Ninja</b>, open its link below on a phone, then click <b>Update camera sources</b>.
        </p>
        <table className="cam-table">
          <thead>
            <tr><th style={{ width: 44 }}></th><th>Name</th><th style={{ width: 140 }}>Type</th><th>VDO.Ninja stream id</th><th style={{ width: 40 }}></th></tr>
          </thead>
          <tbody>
            {config.cameras.map((c, i) => (
              <tr key={c.id}>
                <td><input type="color" value={c.color} onChange={(e) => setCam(i, { color: e.target.value })} aria-label="Test colour" /></td>
                <td><input value={c.name} onChange={(e) => setCam(i, { name: e.target.value })} /></td>
                <td>
                  <select value={c.kind} onChange={(e) => setCam(i, { kind: e.target.value as Camera["kind"] })}>
                    <option value="test">Test pattern</option>
                    <option value="vdo">VDO.Ninja</option>
                  </select>
                </td>
                <td><input value={c.streamId} onChange={(e) => setCam(i, { streamId: e.target.value.replace(/[^\w-]/g, "") })} /></td>
                <td>
                  <button aria-label={`Remove ${c.name}`} onClick={() => setConfig({ ...config, cameras: config.cameras.filter((_, j) => j !== i) })}>✕</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="row" style={{ marginTop: 10 }}>
          <button onClick={addCam}>+ Add camera</button>
          <label style={{ minWidth: 220 }}>
            VDO.Ninja room password (optional)
            <input value={config.vdoPassword} onChange={(e) => setConfig({ ...config, vdoPassword: e.target.value })} placeholder="stops strangers viewing your cams" />
          </label>
        </div>
      </section>

      <section className="panel">
        <h2>Build OBS scenes</h2>
        <label style={{ maxWidth: 520 }}>
          Overlay base URL: the address OBS uses to load overlays from this app
          <input value={config.overlayBase} onChange={(e) => setConfig({ ...config, overlayBase: e.target.value.replace(/\/$/, "") })} />
        </label>
        {lanHint && (
          <p className="muted small">
            <code>localhost</code> only works if OBS runs on <i>this</i> computer. If OBS is on another PC, use this machine’s LAN address (e.g. <code>http://192.168.1.20:5173</code>).
          </p>
        )}
        <p className="muted small">
          Creates 6 camera slots and 9 scenes (Starting Soon, Casters, Casters + Teams, Game, Game + PiP, Pod Cam, Both Pods, BRB, Ending).
          Only things named <b>LOS6…</b> are touched. Your own sources placed inside a slot (e.g. game capture in <b>LOS6 [slot] Game</b>) are kept.
        </p>
        <div className="row">
          <button className="primary" disabled={!connected || busy} onClick={build}>{hasBuild ? "Rebuild LOS6 scenes in OBS" : "Build LOS6 scenes in OBS"}</button>
          <button disabled={!connected || busy || !hasBuild} onClick={applyCams}>Update camera sources</button>
          {!connected && <span className="muted small">Connect to OBS first.</span>}
        </div>
        {log.length > 0 && <div className="log" style={{ marginTop: 10 }}>{log.join("\n")}</div>}
      </section>

      <CameraLinks config={config} />

      <section className="panel">
        <h2>Overlay URLs <span className="hint muted">OBS browser sources: 1920×1080, or open on a TV</span></h2>
        {OVERLAY_URLS.map((o) => (
          <div key={o.name} className="url-row">
            <span style={{ width: 200, fontWeight: 600 }}>{o.name.replace("LOS6 Overlay · ", "")}</span>
            <span className="url">{config.overlayBase + o.path}</span>
            <button onClick={() => navigator.clipboard?.writeText(config.overlayBase + o.path)}>Copy</button>
            <a href={o.path} target="_blank" rel="noreferrer"><button>Open</button></a>
          </div>
        ))}
      </section>
    </div>
  );
}

function CameraLinks({ config }: { config: HubConfig }) {
  const vdo = config.cameras.filter((c) => c.kind === "vdo");
  const [qr, setQr] = useState<Record<string, string>>({});
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const out: Record<string, string> = {};
      for (const c of vdo) out[c.id] = await QRCode.toDataURL(pushUrl(c, config), { margin: 1, width: 192 });
      if (!cancelled) setQr(out);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vdo.map((c) => c.id + c.streamId + c.name).join(), config.vdoPassword]);

  if (!vdo.length) return null;
  return (
    <section className="panel">
      <h2>Camera links <span className="hint muted">scan on the phone that will be the camera, allow camera access, tap Start</span></h2>
      <div className="links">
        {vdo.map((c) => (
          <div key={c.id} className="link-card">
            {qr[c.id] ? <img src={qr[c.id]} alt={`QR code for ${c.name}`} /> : <div style={{ width: 96, height: 96 }} />}
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700 }}>{c.name}</div>
              <code>{pushUrl(c, config)}</code>
              <div style={{ marginTop: 6 }}><button onClick={() => navigator.clipboard?.writeText(pushUrl(c, config))}>Copy link</button></div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
