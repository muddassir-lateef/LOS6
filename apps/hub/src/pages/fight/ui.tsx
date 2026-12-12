// Shared bits of the fight page: the controls help and the phone buttons.
import { useState } from "react";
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
