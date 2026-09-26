import { useEffect, useRef, useState } from "react";
import type { Auth } from "../lib/auth";
import { camInputName, useConfig, type HubConfig } from "../lib/cameras";
import { screenshot, useObs, SCENE_PREFIX, type Obs } from "../lib/obs";
import { SLOT_USAGE } from "../lib/setup";
import { useHubState } from "../lib/state";
import { UserMenu } from "./Portal";
import { Setup } from "./Setup";
import { Users } from "./Users";
import "./control.css";

type Hub = ReturnType<typeof useHubState>;

type Tab = "live" | "setup" | "users";

export function Control({ auth }: { auth: Auth }) {
  const obs = useObs();
  const hub = useHubState(auth.session?.access_token);
  const [config, setConfig] = useConfig();
  const [tab, setTab] = useState<Tab>("live");

  // Auto-connect with saved settings.
  useEffect(() => {
    obs.connect(config.obs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="app">
      <TopBar obs={obs} hub={hub} tab={tab} setTab={setTab} auth={auth} />
      {tab !== "users" && obs.status !== "connected" && (
        <div className="grid">
          <ConnectPanel obs={obs} config={config} setConfig={setConfig} />
        </div>
      )}
      {tab === "live" && obs.status === "connected" && <Live obs={obs} hub={hub} config={config} />}
      {tab === "setup" && <Setup obs={obs} config={config} setConfig={setConfig} />}
      {tab === "users" && <Users auth={auth} />}
    </div>
  );
}

function TopBar({ obs, hub, tab, setTab, auth }: { obs: Obs; hub: Hub; tab: Tab; setTab: (t: Tab) => void; auth: Auth }) {
  const { info, status } = obs;
  const call = obs.obs.call.bind(obs.obs);
  const toggleStream = async () => {
    if (info.streaming && !confirm("Stop the stream?")) return;
    await call(info.streaming ? "StopStream" : "StartStream");
  };
  const toggleRecord = async () => {
    if (info.recording && !confirm("Stop recording?")) return;
    await call(info.recording ? "StopRecord" : "StartRecord");
  };
  return (
    <div className="top">
      <span className="brand">LOS6<small>Broadcast Hub</small></span>
      <div className="tabs" role="tablist">
        <button className={tab === "live" ? "active" : ""} onClick={() => setTab("live")}>Live</button>
        <button className={tab === "setup" ? "active" : ""} onClick={() => setTab("setup")}>Setup</button>
        <button className={tab === "users" ? "active" : ""} onClick={() => setTab("users")}>Users</button>
        <a href="/spectator"><button>Spectator view</button></a>
      </div>
      <span className="spacer" />
      {info.streaming && (
        <span className="pill live-pill"><span className="dot" />LIVE {info.streamTime ?? ""}</span>
      )}
      <span className="pill">
        <span className={`dot ${status === "connected" ? "ok" : status === "connecting" ? "warn" : "bad"}`} />
        OBS {status}
      </span>
      <span className="pill" title="Overlay sync server (dev server)">
        <span className={`dot ${!hub.connected ? "bad" : hub.canEdit ? "ok" : "warn"}`} />
        Overlays {!hub.connected ? "offline" : hub.canEdit ? "synced" : hub.checking ? "checking…" : "read-only"}
      </span>
      {status === "connected" && (
        <>
          <button className={info.studioMode ? "on" : ""} onClick={() => call("SetStudioModeEnabled", { studioModeEnabled: !info.studioMode })}>
            Studio mode {info.studioMode ? "on" : "off"}
          </button>
          <button className={info.recording ? "danger" : ""} onClick={toggleRecord}>{info.recording ? "■ Stop rec" : "● Record"}</button>
          <button className={info.streaming ? "danger" : "primary"} onClick={toggleStream}>{info.streaming ? "■ End stream" : "Go live"}</button>
        </>
      )}
      <UserMenu auth={auth} />
    </div>
  );
}

export function ConnectPanel({ obs, config, setConfig }: { obs: Obs; config: HubConfig; setConfig: (c: HubConfig) => void }) {
  const [c, setC] = useState(config.obs);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setConfig({ ...config, obs: c });
    obs.connect(c);
  };
  return (
    <section className="panel">
      <h2>Connect to OBS</h2>
      <p className="muted small" style={{ marginTop: 0 }}>
        In OBS: <b>Tools → WebSocket Server Settings</b> → tick <b>Enable WebSocket server</b>, then copy the port and password from <b>Show Connect Info</b>.
        Use <code>localhost</code> if OBS runs on this computer, otherwise the OBS PC’s LAN IP.
      </p>
      <form className="connect-form" onSubmit={submit}>
        <label>Host<input value={c.host} onChange={(e) => setC({ ...c, host: e.target.value })} /></label>
        <label>Port<input type="number" value={c.port} onChange={(e) => setC({ ...c, port: Number(e.target.value) })} style={{ width: 100 }} /></label>
        <label>Password<input type="password" value={c.password} onChange={(e) => setC({ ...c, password: e.target.value })} /></label>
        <button className="primary" disabled={obs.status === "connecting"}>{obs.status === "connecting" ? "Connecting…" : "Connect"}</button>
        {obs.status === "connected" && <button type="button" onClick={obs.disconnect}>Disconnect</button>}
      </form>
      {obs.error && <p className="error small">{obs.error}</p>}
    </section>
  );
}

function Live({ obs, hub, config }: { obs: Obs; hub: Hub; config: HubConfig }) {
  const { info } = obs;
  const call = obs.obs.call.bind(obs.obs);

  // LOS6 scenes first, then anything else the user has in OBS.
  const scenes = [...info.scenes.filter((s) => s.startsWith(SCENE_PREFIX)), ...info.scenes.filter((s) => !s.startsWith(SCENE_PREFIX))];

  const pick = (scene: string) =>
    info.studioMode ? call("SetCurrentPreviewScene", { sceneName: scene }) : call("SetCurrentProgramScene", { sceneName: scene });

  const transition = async (name?: string) => {
    if (name) await call("SetCurrentSceneTransition", { transitionName: name });
    if (info.studioMode) await call("TriggerStudioModeTransition");
  };

  // Keyboard: 1-9 pick scene, Space/Enter = take (studio mode).
  const latest = useRef({ scenes, pick, transition });
  latest.current = { scenes, pick, transition };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select")) return;
      if (/^[1-9]$/.test(e.key)) {
        const s = latest.current.scenes[Number(e.key) - 1];
        if (s) latest.current.pick(s);
      } else if ((e.key === " " || e.key === "Enter") && !t.closest("button")) {
        e.preventDefault();
        latest.current.transition();
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  const hasLos6 = info.slots.length > 0;

  return (
    <div className="grid">
      <Monitors obs={obs} onTake={transition} />

      <section className="panel">
        <h2>
          Scenes
          <span className="hint kbd-help">
            <kbd>1</kbd>–<kbd>9</kbd> {info.studioMode ? "to preview" : "to go live"}
            {info.studioMode && <> · <kbd>Space</kbd> to take</>}
          </span>
        </h2>
        {!hasLos6 && (
          <p className="muted small" style={{ marginTop: 0 }}>
            No LOS6 scenes in OBS yet. Open the <b>Setup</b> tab and click <b>Build LOS6 scenes in OBS</b>.
          </p>
        )}
        <div className="scenes">
          {scenes.map((s, i) => {
            const isProg = s === info.program;
            const isPrev = info.studioMode && s === info.preview && !isProg;
            return (
              <button key={s} className={`scene-btn ${isProg ? "program" : isPrev ? "preview" : ""}`} onClick={() => pick(s)}>
                {i < 9 && <span className="key">{i + 1}</span>}
                {s.startsWith(SCENE_PREFIX) ? s.slice(SCENE_PREFIX.length) : s}
                {isProg && <span className="state">ON AIR</span>}
                {isPrev && <span className="state">PREVIEW</span>}
              </button>
            );
          })}
        </div>
      </section>

      {hasLos6 && <Cameras obs={obs} config={config} />}
      <OverlayControls hub={hub} />
      <Mixer obs={obs} />
    </div>
  );
}

function usePoll(fn: () => Promise<void>, ms: number, deps: unknown[]) {
  useEffect(() => {
    let stop = false;
    let t: ReturnType<typeof setTimeout>;
    const loop = async () => {
      try {
        await fn();
      } finally {
        if (!stop) t = setTimeout(loop, ms);
      }
    };
    loop();
    return () => {
      stop = true;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

function Monitors({ obs, onTake }: { obs: Obs; onTake: (t?: string) => void }) {
  const { info } = obs;
  const [prog, setProg] = useState<string | null>(null);
  const [prev, setPrev] = useState<string | null>(null);
  usePoll(async () => {
    if (info.program) setProg(await screenshot(obs.obs, info.program, 640));
    if (info.studioMode && info.preview) setPrev(await screenshot(obs.obs, info.preview, 640));
  }, 700, [info.program, info.preview, info.studioMode]);

  const label = (s: string | null) => (s?.startsWith(SCENE_PREFIX) ? s.slice(SCENE_PREFIX.length) : s);

  return (
    <section className="panel">
      <div className="monitors">
        <div className="monitor preview">
          {info.studioMode ? (
            <>
              {prev && <img src={prev} alt="" />}
              <span className="tag">PREVIEW</span>
              <span className="name">{label(info.preview)}</span>
            </>
          ) : (
            <div className="empty">
              <div>
                <b>Studio mode is off</b>
                <div className="small">Scene buttons cut straight to air. Turn studio mode on to preview first.</div>
              </div>
            </div>
          )}
        </div>
        <div className="xfade">
          {info.studioMode ? (
            <>
              {info.transitions.map((t) => (
                <button key={t} className={t === info.transition ? "primary" : ""} onClick={() => onTake(t)}>
                  {t.toUpperCase()}
                </button>
              ))}
              <span className="muted small" style={{ textAlign: "center" }}>take to air</span>
            </>
          ) : (
            <>
              <span className="muted small" style={{ textAlign: "center" }}>Transition</span>
              {info.transitions.map((t) => (
                <button key={t} className={t === info.transition ? "primary" : ""} onClick={() => obs.obs.call("SetCurrentSceneTransition", { transitionName: t })}>
                  {t}
                </button>
              ))}
            </>
          )}
        </div>
        <div className="monitor program">
          {prog && <img src={prog} alt="" />}
          <span className="tag">PROGRAM</span>
          <span className="name">{label(info.program)}</span>
        </div>
      </div>
    </section>
  );
}

const camLabel = (source: string) => source.replace(/^LOS6 Cam · /, "").replace(/^LOS6 /, "");

function Cameras({ obs, config }: { obs: Obs; config: HubConfig }) {
  const { info } = obs;
  const [thumbs, setThumbs] = useState<Record<string, string | null>>({});
  const names = config.cameras.map(camInputName);
  usePoll(async () => {
    const next: Record<string, string | null> = {};
    for (const n of names) next[n] = await screenshot(obs.obs, n, 240);
    setThumbs(next);
  }, 2000, [names.join("|")]);

  const choose = async (scene: string, itemId: number) => {
    const slot = info.slots.find((s) => s.scene === scene);
    if (!slot) return;
    // Show the new one first, then hide the rest: no empty frame in between.
    await obs.obs.call("SetSceneItemEnabled", { sceneName: scene, sceneItemId: itemId, sceneItemEnabled: true });
    for (const it of slot.items) {
      if (it.id !== itemId && it.enabled) {
        await obs.obs.call("SetSceneItemEnabled", { sceneName: scene, sceneItemId: it.id, sceneItemEnabled: false });
      }
    }
  };

  return (
    <section className="panel">
      <h2>Camera slots <span className="hint muted">pick which camera fills each spot; changes are live in every scene that uses the slot</span></h2>
      <div className="slots">
        {info.slots.map((slot) => (
          <div key={slot.scene} className="slot">
            <div>
              <div className="slot-name">{slot.label}</div>
              <div className="slot-used">{SLOT_USAGE[slot.label]?.join(" · ") ?? "custom slot"}</div>
            </div>
            <div className="chips">
              {slot.items.map((it) => (
                <button key={it.id} className={it.enabled ? "sel" : ""} onClick={() => choose(slot.scene, it.id)}>
                  {camLabel(it.source)}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      <h2 style={{ marginTop: 16 }}>Cameras</h2>
      <div className="cams">
        {config.cameras.map((c) => {
          const n = camInputName(c);
          const img = thumbs[n];
          return (
            <div key={c.id} className="cam">
              <div className="thumb">{img ? <img src={img} alt="" /> : img === null ? "not in OBS" : "…"}</div>
              <div className="meta">
                <span className={`dot ${img ? "ok" : img === null ? "bad" : ""}`} />
                {c.name}
                <span className="kind">{c.kind === "vdo" ? "VDO.Ninja" : "test"}</span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** Text input that only publishes on Enter / blur, so half-typed names never hit the stream. */
function Field({ label, value, onCommit, width }: { label: string; value: string; onCommit: (v: string) => void; width?: number }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const commit = () => v !== value && onCommit(v);
  return (
    <label style={width ? { width } : undefined}>
      {label}
      <input value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && commit()} />
    </label>
  );
}

function OverlayControls({ hub }: { hub: Hub }) {
  const { state, patch } = hub;
  const s = state.scoreboard;
  const l = state.lowerThird;
  const c = state.casters;
  const cd = state.countdown;
  const [lt, setLt] = useState({ title: l.title, subtitle: l.subtitle });
  const [mins, setMins] = useState(10);
  useEffect(() => setLt({ title: l.title, subtitle: l.subtitle }), [l.title, l.subtitle]);

  const bump = (side: "A" | "B", d: number) => {
    const key = side === "A" ? "scoreA" : "scoreB";
    patch({ scoreboard: { [key]: Math.max(0, s[key] + d) } });
  };

  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);
  const left = cd.endsAt ? Math.max(0, cd.endsAt - now) : null;

  return (
    <section className="panel">
      <h2>Overlays</h2>
      {hub.connected && !hub.canEdit && !hub.checking && (
        <p className="error small" style={{ marginTop: 0 }}>
          The overlay server didn’t accept your admin session, so changes here won’t reach the stream. Try signing out and back in.
        </p>
      )}
      <div className="ov-grid">
        <div className="ov-card">
          <header>
            Scoreboard
            <button className={s.visible ? "on" : ""} onClick={() => patch({ scoreboard: { visible: !s.visible } })}>
              {s.visible ? "Visible" : "Hidden"}
            </button>
          </header>
          {(["A", "B"] as const).map((side) => (
            <div key={side} className="score-row">
              <input type="color" value={side === "A" ? s.colorA : s.colorB}
                onChange={(e) => patch({ scoreboard: { [side === "A" ? "colorA" : "colorB"]: e.target.value } })} />
              <Field label="" value={side === "A" ? s.teamA : s.teamB} onCommit={(v) => patch({ scoreboard: { [side === "A" ? "teamA" : "teamB"]: v } })} />
              <button onClick={() => bump(side, -1)} aria-label={`Team ${side} score down`}>−</button>
              <span className="n">{side === "A" ? s.scoreA : s.scoreB}</span>
              <button onClick={() => bump(side, 1)} aria-label={`Team ${side} score up`}>+</button>
            </div>
          ))}
          <div className="row">
            <Field label="Title" value={s.title} onCommit={(v) => patch({ scoreboard: { title: v } })} />
            <label>Best of
              <select value={s.bestOf} onChange={(e) => patch({ scoreboard: { bestOf: Number(e.target.value) } })}>
                {[1, 3, 5, 7].map((n) => <option key={n}>{n}</option>)}
              </select>
            </label>
            <button onClick={() => patch({ scoreboard: { teamA: s.teamB, teamB: s.teamA, scoreA: s.scoreB, scoreB: s.scoreA, colorA: s.colorB, colorB: s.colorA } })}>Swap</button>
            <button onClick={() => patch({ scoreboard: { scoreA: 0, scoreB: 0 } })}>Reset</button>
          </div>
        </div>

        <div className="ov-card">
          <header>
            Lower third
            <button className={l.visible ? "on" : ""} onClick={() => patch({ lowerThird: { visible: !l.visible } })}>
              {l.visible ? "Showing" : "Hidden"}
            </button>
          </header>
          <label>Title<input value={lt.title} onChange={(e) => setLt({ ...lt, title: e.target.value })} /></label>
          <label>Subtitle<input value={lt.subtitle} onChange={(e) => setLt({ ...lt, subtitle: e.target.value })} /></label>
          <div className="row">
            <button className="primary" onClick={() => patch({ lowerThird: { ...lt, visible: true } })}>Show</button>
            <button onClick={() => patch({ lowerThird: { visible: false } })}>Hide</button>
            <button onClick={() => {
              patch({ lowerThird: { ...lt, visible: true } });
              setTimeout(() => patch({ lowerThird: { visible: false } }), 8000);
            }}>Show for 8 s</button>
          </div>
        </div>

        <div className="ov-card">
          <header>
            Caster names
            <button className={c.visible ? "on" : ""} onClick={() => patch({ casters: { visible: !c.visible } })}>
              {c.visible ? "Visible" : "Hidden"}
            </button>
          </header>
          <div className="two">
            {[0, 1].map((i) => (
              <Field key={i} label={`Caster ${i + 1}`} value={c.names[i] ?? ""}
                onCommit={(v) => { const names = [...c.names]; names[i] = v; patch({ casters: { names } }); }} />
            ))}
          </div>
          <p className="muted small" style={{ margin: 0 }}>Shown on the Casters scene.</p>
        </div>

        <div className="ov-card">
          <header>
            Countdown · Starting Soon / BRB
            <span className="muted" style={{ marginLeft: "auto", fontFamily: "JetBrains Mono, monospace" }}>
              {left === null ? "—" : `${Math.floor(left / 60000)}:${String(Math.floor((left % 60000) / 1000)).padStart(2, "0")}`}
            </span>
          </header>
          <Field label="Headline (Starting Soon)" value={cd.title} onCommit={(v) => patch({ countdown: { title: v } })} />
          <Field label="Subtitle" value={cd.subtitle} onCommit={(v) => patch({ countdown: { subtitle: v } })} />
          <div className="row">
            <label style={{ width: 90 }}>Minutes<input type="number" min={1} value={mins} onChange={(e) => setMins(Number(e.target.value))} /></label>
            <button className="primary" onClick={() => patch({ countdown: { endsAt: Date.now() + mins * 60000 } })}>Start</button>
            <button onClick={() => cd.endsAt && patch({ countdown: { endsAt: cd.endsAt + 60000 } })}>+1 min</button>
            <button onClick={() => patch({ countdown: { endsAt: null } })}>Clear</button>
          </div>
        </div>
      </div>
    </section>
  );
}

function Mixer({ obs }: { obs: Obs }) {
  const { info } = obs;
  if (!info.audio.length) return null;
  return (
    <section className="panel">
      <h2>Audio</h2>
      <div className="mixer">
        {info.audio.map((a) => (
          <div key={a.name} className="ch">
            <span className="nm" title={a.name}>{a.name}</span>
            <button className={a.muted ? "muted-btn" : ""} onClick={() => obs.obs.call("SetInputMute", { inputName: a.name, inputMuted: !a.muted })}>
              {a.muted ? "Muted" : "Live"}
            </button>
            <input type="range" min={-60} max={0} step={0.5} value={Math.max(-60, a.volumeDb)} aria-label={`${a.name} volume`}
              onChange={(e) => obs.obs.call("SetInputVolume", { inputName: a.name, inputVolumeDb: Number(e.target.value) })} />
            <span className="db">{a.volumeDb <= -100 ? "-∞" : a.volumeDb.toFixed(1)} dB</span>
          </div>
        ))}
      </div>
    </section>
  );
}
