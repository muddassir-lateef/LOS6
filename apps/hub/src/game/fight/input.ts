// Reading the controls: the arrow keys move, A / S / D attack (light / heavy / special), or a gamepad, or the
// phone buttons. One player per device (online, or against the bot).
import { NO_INPUT, type Input } from "./types";

export const DEFAULT_KEYS: Record<keyof Input, string[]> = {
  left: ["ArrowLeft"], right: ["ArrowRight"], up: ["ArrowUp"], down: ["ArrowDown"],
  light: ["KeyA"], heavy: ["KeyS"], special: ["KeyD"], taunt: ["KeyT"],
};
/** Gamepad buttons (standard layout numbers) for the attacks; the stick and D-pad always move. */
export const DEFAULT_PAD = { light: 2, heavy: 3, special: 1, taunt: 8, up: 0 } as const;
export type PadAction = keyof typeof DEFAULT_PAD;

const load = <T,>(key: string, d: T): T => { try { return { ...d, ...JSON.parse(localStorage.getItem(key) || "{}") }; } catch { return d; } };
/** The keys in use (the settings screen can change them; saved in the browser). */
export const KEYS: Record<keyof Input, string[]> = load("ww-keys", DEFAULT_KEYS);
export const PAD: Record<PadAction, number> = load("ww-pad", { ...DEFAULT_PAD });
export function setKey(action: keyof Input, code: string) {
  // a key does one thing: take it off any other action first
  for (const k of Object.keys(KEYS) as (keyof Input)[]) KEYS[k] = KEYS[k].filter((c) => c !== code);
  KEYS[action] = [code];
  localStorage.setItem("ww-keys", JSON.stringify(KEYS));
}
export function setPad(action: PadAction, button: number) {
  PAD[action] = button;
  localStorage.setItem("ww-pad", JSON.stringify(PAD));
}
export function resetControls() {
  Object.assign(KEYS, structuredClone(DEFAULT_KEYS)); Object.assign(PAD, DEFAULT_PAD);
  localStorage.removeItem("ww-keys"); localStorage.removeItem("ww-pad");
}

export class Controls {
  private down = new Set<string>();
  /** touch buttons held on a phone (player 1) */
  touch: Input = { ...NO_INPUT };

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
    if (player !== 0) return out;
    for (const k of Object.keys(KEYS) as (keyof Input)[]) if (KEYS[k].some((c) => this.down.has(c))) out[k] = true;
    for (const k of Object.keys(out) as (keyof Input)[]) out[k] ||= this.touch[k];
    const pad = [...(navigator.getGamepads?.() ?? [])].find(Boolean);
    if (pad) {
      const b = (i: number) => !!pad.buttons[i]?.pressed;
      const ax = pad.axes[0] ?? 0, ay = pad.axes[1] ?? 0;
      out.left ||= b(14) || ax < -0.5;
      out.right ||= b(15) || ax > 0.5;
      out.up ||= b(12) || ay < -0.6;
      out.down ||= b(13) || ay > 0.5;
      out.light ||= b(PAD.light); // X / Square by default
      out.heavy ||= b(PAD.heavy); // Y / Triangle
      out.special ||= b(PAD.special); // B / Circle
      out.taunt ||= b(PAD.taunt); // Back / Select
      out.up ||= b(PAD.up); // A / Cross jumps
    }
    return out;
  }
}
