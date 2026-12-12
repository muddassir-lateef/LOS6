// Shared bits of the fight page: the controls help and the phone buttons.
import { useEffect, useState } from "react";
import type { Controls } from "../../game/fight/input";
import type { Input } from "../../game/fight/types";

export function ControlsHelp() {
  return (
    <div className="ww-help">
      <table>
        <thead><tr><th /><th>Keyboard</th><th>Gamepad</th></tr></thead>
        <tbody>
          <tr><td>Move · jump · crouch</td><td>Arrow keys</td><td>Stick / D-pad, A to jump</td></tr>
          <tr><td>Light</td><td>A</td><td>X</td></tr>
          <tr><td>Heavy</td><td>S</td><td>Y</td></tr>
          <tr><td>Special</td><td>D</td><td>B</td></tr>
        </tbody>
      </table>
      <p>
        <b>Special</b>, <b>forward + Special</b> and <b>down + Special</b> are three different moves. <b>Super</b>: Special + Heavy
        together when the meter is full. <b>Taunt</b>: Light + Heavy (fills the meter, but you're open). <b>Block</b>: hold back; crouch to
        block low attacks, stand to block jump-ins.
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
