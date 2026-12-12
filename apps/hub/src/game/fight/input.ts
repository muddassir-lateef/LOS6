// Reading the controls: two keyboard layouts (one per player, so two can share a keyboard at the venue) and
// gamepads (the first pad is player 1, the second player 2).
import { NO_INPUT, type Input } from "./types";

export const KEYS: [Record<keyof Input, string[]>, Record<keyof Input, string[]>] = [
  { left: ["KeyA"], right: ["KeyD"], up: ["KeyW"], down: ["KeyS"], light: ["KeyJ"], heavy: ["KeyK"], special: ["KeyL"] },
  { left: ["ArrowLeft"], right: ["ArrowRight"], up: ["ArrowUp"], down: ["ArrowDown"], light: ["Numpad1", "Comma"], heavy: ["Numpad2", "Period"], special: ["Numpad3", "Slash"] },
];

export class Controls {
  private down = new Set<string>();
  /** touch buttons held on a phone (player 1) */
  touch: Input = { ...NO_INPUT };
  /** when only one person plays, both keyboard layouts control player 1 */
  solo = true;

  private kd = (e: KeyboardEvent) => {
    if (e.code.startsWith("Arrow") || e.code === "Space") e.preventDefault();
    this.down.add(e.code);
  };
  private ku = (e: KeyboardEvent) => this.down.delete(e.code);
  private blur = () => this.down.clear();

  attach() {
    addEventListener("keydown", this.kd);
    addEventListener("keyup", this.ku);
    addEventListener("blur", this.blur);
  }
  detach() {
    removeEventListener("keydown", this.kd);
    removeEventListener("keyup", this.ku);
    removeEventListener("blur", this.blur);
  }

  read(player: 0 | 1): Input {
    const out: Input = { ...NO_INPUT };
    const layouts = this.solo && player === 0 ? [KEYS[0], KEYS[1]] : [KEYS[player]];
    for (const map of layouts) for (const k of Object.keys(map) as (keyof Input)[]) if (map[k].some((c) => this.down.has(c))) out[k] = true;
    if (player === 0) for (const k of Object.keys(out) as (keyof Input)[]) out[k] ||= this.touch[k];
    const pad = navigator.getGamepads?.()[player];
    if (pad) {
      const b = (i: number) => !!pad.buttons[i]?.pressed;
      const ax = pad.axes[0] ?? 0, ay = pad.axes[1] ?? 0;
      out.left ||= b(14) || ax < -0.5;
      out.right ||= b(15) || ax > 0.5;
      out.up ||= b(12) || ay < -0.6;
      out.down ||= b(13) || ay > 0.5;
      out.light ||= b(2); // X / Square
      out.heavy ||= b(3); // Y / Triangle
      out.special ||= b(1); // B / Circle
      out.up ||= b(0); // A / Cross jumps
    }
    return out;
  }
}
