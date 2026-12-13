// Shared bits of the fight page: the controls help and the phone buttons.
import { useEffect, useState } from "react";
import type { FightAudio, MixBus } from "../../game/fight/audio";
import { FIGHTERS, MOVE_LIST } from "../../game/fight/fighters";
import { spriteUrl } from "../../game/fight/render";
import { BASE } from "../../lib/site";
import { KEYS, PAD, resetControls, setKey, setPad, type Controls, type PadAction } from "../../game/fight/input";
import type { FighterId, Input } from "../../game/fight/types";

export function ControlsHelp() {
  return (
    <div className="ww-help">
      <table>
        <thead><tr><th /><th>Keyboard</th><th>Gamepad</th></tr></thead>
        <tbody>
          <tr><td>Move · jump · crouch</td><td>Arrow keys</td><td>Stick / D-pad, A to jump</td></tr>
          <tr><td>Light</td><td>{KEYS.light.map(keyName).join(" / ")}</td><td>{PAD_NAMES[PAD.light]}</td></tr>
          <tr><td>Heavy</td><td>{KEYS.heavy.map(keyName).join(" / ")}</td><td>{PAD_NAMES[PAD.heavy]}</td></tr>
          <tr><td>Special</td><td>{KEYS.special.map(keyName).join(" / ")}</td><td>{PAD_NAMES[PAD.special]}</td></tr>
        </tbody>
      </table>
      <p>
        <b>Special</b>, <b>forward + Special</b> and <b>down + Special</b> (and for Zaryab <b>back + Special</b>) are different moves: just tap the direction a moment before Special, no need to hold it. One projectile at a time; a Light or Heavy that
        touches can be <b>cancelled into a special</b> for a combo. <b>Super</b>: Special + Heavy, costs one stock of the
        power meter (it holds three). <b>Run</b>: tap forward twice. <b>Backstep</b>: tap back twice. <b>Short hop</b>: tap up.
        <b>Roll</b>: Light + Heavy (add back to roll away). <b>Anti-air</b>: Light + Special. <b>Throw</b>: up close, toward or back + Heavy (break one: press Light or Heavy as you're grabbed). <b>Taunt</b>: T.
        <b>Block</b>: hold back; crouch to block low attacks, stand to block jump-ins.
      </p>
    </div>
  );
}

// On a phone: a d-pad on the left, the three buttons on the right (player 1).
export function Touch({ controls }: { controls: Controls }) {
  const [show] = useState(() => matchMedia("(pointer: coarse)").matches);
  if (!show) return null;
  const hold = (k: keyof Input) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); (e.target as HTMLElement).setPointerCapture(e.pointerId); controls.touch[k] = true; },
    onPointerUp: () => { controls.touch[k] = false; },
    onPointerCancel: () => { controls.touch[k] = false; },
  });
  return (
    <div className="ww-touch">
      <div className="ww-dpad">
        <button {...hold("up")} className="u">▲</button>
        <button {...hold("left")} className="l">◀</button>
        <button {...hold("right")} className="r">▶</button>
        <button {...hold("down")} className="d">▼</button>
      </div>
      <div className="ww-abtn">
        <button {...hold("light")}>L</button>
        <button {...hold("heavy")}>H</button>
        <button {...hold("special")} className="sp">S</button>
      </div>
    </div>
  );
}

// On a phone held upright: play sideways anyway. Android can go full screen and lock the screen to landscape;
// where that isn't allowed (iPhones), the fight is turned 90° on screen instead (body.ww-force-land, fight.css).
export function LandscapeButton() {
  const touch = typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;
  const [portrait, setPortrait] = useState(() => matchMedia("(orientation: portrait)").matches);
  const [forced, setForced] = useState(() => localStorage.getItem("ww-land") === "on");
  useEffect(() => {
    const mq = matchMedia("(orientation: portrait)");
    const on = () => setPortrait(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  useEffect(() => {
    document.body.classList.toggle("ww-force-land", forced);
    localStorage.setItem("ww-land", forced ? "on" : "off");
    return () => document.body.classList.remove("ww-force-land");
  }, [forced]);
  if (!touch || (!portrait && !forced)) return null;
  const toggle = async () => {
    if (forced) { setForced(false); return; }
    try {
      // the real thing where the phone allows it
      await document.documentElement.requestFullscreen?.();
      await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.("landscape");
      if (matchMedia("(orientation: landscape)").matches) return;
    } catch { /* not allowed here: turn it on screen instead */ }
    setForced(true);
  };
  return (
    <button className={`ww-icon ww-land${forced ? " on" : ""}`} onClick={toggle} title={forced ? "Back to upright" : "Play sideways"}>
      {forced ? "▯" : "▭"}
    </button>
  );
}

// ---------------------------------------------------------------- settings: the sound mixer, the controls, the move list
const ACTIONS: [keyof Input, string][] = [["left", "Left"], ["right", "Right"], ["up", "Jump"], ["down", "Crouch"], ["light", "Light"], ["heavy", "Heavy"], ["special", "Special"], ["taunt", "Taunt"]];
const PAD_ACTIONS: [PadAction, string][] = [["light", "Light"], ["heavy", "Heavy"], ["special", "Special"], ["taunt", "Taunt"], ["up", "Jump"]];
const keyName = (c: string) => c.replace(/^Key/, "").replace(/^Digit/, "").replace("Arrow", "").replace("Left", "←").replace("Right", "→").replace("Up", "↑").replace("Down", "↓") || c;
const PAD_NAMES = ["A / ✕", "B / ○", "X / □", "Y / △", "LB", "RB", "LT", "RT", "Back", "Start", "L3", "R3", "D↑", "D↓", "D←", "D→"];

export function Settings({ audio, fighter, onClose }: { audio: FightAudio; fighter?: FighterId; onClose?: () => void }) {
  const [tab, setTab] = useState<"sound" | "controls" | "moves">(fighter ? "moves" : "sound");
  return (
    <div className="ww-settings">
      <div className="ww-tabs">
        {(["moves", "sound", "controls"] as const).map((t) => (
          <button key={t} className={`ww-chip${tab === t ? " on" : ""}`} onClick={() => setTab(t)}>{t === "moves" ? "Move list" : t === "sound" ? "Sound" : "Controls"}</button>
        ))}
        {onClose && <button className="ww-chip" onClick={onClose}>Close</button>}
      </div>
      {tab === "sound" && <Mixer audio={audio} />}
      {tab === "controls" && <ControlsSetup />}
      {tab === "moves" && <MoveLists first={fighter} />}
    </div>
  );
}

function Mixer({ audio }: { audio: FightAudio }) {
  const [mix, setMix] = useState({ ...audio.mix });
  const set = (b: MixBus, v: number) => { audio.setVolume(b, v); setMix({ ...audio.mix }); if (b === "sfx") audio.sfx("hit"); };
  return (
    <div className="ww-mixer">
      {([["music", "Music"], ["sfx", "Sound effects"], ["voice", "Voices and announcer"]] as [MixBus, string][]).map(([b, label]) => (
        <label key={b}>
          <span>{label}</span>
          <input type="range" min={0} max={100} value={Math.round(mix[b] * 100)} onChange={(e) => set(b, +e.target.value / 100)} />
          <b>{Math.round(mix[b] * 100)}</b>
        </label>
      ))}
    </div>
  );
}

function ControlsSetup() {
  const [, bump] = useState(0);
  const [wait, setWait] = useState<{ kind: "key"; a: keyof Input } | { kind: "pad"; a: PadAction } | null>(null);
  useEffect(() => {
    if (!wait) return;
    if (wait.kind === "key") {
      const k = (e: KeyboardEvent) => { e.preventDefault(); e.stopPropagation(); if (e.code !== "Escape") setKey(wait.a, e.code); setWait(null); bump((n) => n + 1); };
      addEventListener("keydown", k, { capture: true });
      return () => removeEventListener("keydown", k, { capture: true });
    }
    // a gamepad button: watch for the first new press
    let raf = 0;
    const before = new Set<number>();
    const pad0 = [...(navigator.getGamepads?.() ?? [])].find(Boolean);
    pad0?.buttons.forEach((b, i) => b.pressed && before.add(i));
    const poll = () => {
      const pad = [...(navigator.getGamepads?.() ?? [])].find(Boolean);
      const i = pad?.buttons.findIndex((b, n) => b.pressed && !before.has(n)) ?? -1;
      if (i >= 0) { setPad(wait.a, i); setWait(null); bump((n) => n + 1); return; }
      raf = requestAnimationFrame(poll);
    };
    raf = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(raf);
  }, [wait]);
  return (
    <div className="ww-binds">
      <table>
        <thead><tr><th /><th>Keyboard</th><th>Gamepad</th></tr></thead>
        <tbody>
          {ACTIONS.map(([a, label]) => {
            const pad = PAD_ACTIONS.find(([p]) => p === a);
            return (
              <tr key={a}>
                <td>{label}</td>
                <td><button className={`ww-bind${wait?.kind === "key" && wait.a === a ? " on" : ""}`} onClick={() => setWait({ kind: "key", a })}>
                  {wait?.kind === "key" && wait.a === a ? "press a key…" : KEYS[a].map(keyName).join(" / ")}</button></td>
                {pad ? (
                  <td><button className={`ww-bind${wait?.kind === "pad" && wait.a === pad[0] ? " on" : ""}`} onClick={() => setWait({ kind: "pad", a: pad[0] })}>
                    {wait?.kind === "pad" && wait.a === pad[0] ? "press a button…" : PAD_NAMES[PAD[pad[0]]] ?? `#${PAD[pad[0]]}`}</button></td>
                ) : <td className="ww-dim">stick / D-pad</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
      <button className="ww-btn" onClick={() => { resetControls(); bump((n) => n + 1); }}>Reset to default</button>
      <p className="ww-dim">Click a binding, then press the new key or gamepad button. Esc cancels.</p>
    </div>
  );
}

function MoveLists({ first }: { first?: FighterId }) {
  const [who, setWho] = useState<FighterId>(first ?? "malik");
  return (
    <div className="ww-movelist">
      <div className="ww-tabs">
        {(Object.keys(MOVE_LIST) as FighterId[]).map((id) => (
          <button key={id} className={`ww-chip${who === id ? " on" : ""}`} onClick={() => setWho(id)}>{FIGHTERS[id].name}</button>
        ))}
      </div>
      <ul className="ww-moves-ul">{MOVE_LIST[who].map(([k, n, w]) => <li key={k}><span className="ww-key">{k}</span><b>{n}</b> <span>{w}</span></li>)}</ul>
      <ControlsHelp />
    </div>
  );
}

/** Before each fight: the two fighters' VS poses over the split blue/red background. */
export function VsScreen({ p1, p2, onSkip }: { p1: FighterId; p2: FighterId; onSkip: () => void }) {
  useEffect(() => {
    const k = () => onSkip();
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [onSkip]);
  return (
    <div className="ww-vs" style={{ backgroundImage: `url(${BASE}/fight/menu/bg-vs.webp)` }} onClick={onSkip}>
      <div className="ww-vs-side l">
        <img src={spriteUrl(p1, BASE, "vs")} alt="" />
        <span className="ww-vs-name">{FIGHTERS[p1].name}<small>{FIGHTERS[p1].title}</small></span>
      </div>
      <span className="ww-vs-mark">VS</span>
      <div className="ww-vs-side r">
        <img src={spriteUrl(p2, BASE, "vs")} alt="" />
        <span className="ww-vs-name">{FIGHTERS[p2].name}<small>{FIGHTERS[p2].title}</small></span>
      </div>
    </div>
  );
}
