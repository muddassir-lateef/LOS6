// The fighter select, in the style of 90s arcade fighters (Tekken 3): the chosen fighter's big VS pose on each side,
// a row of portrait tiles with the 1P and CPU (or opponent) cursors, and a command list in the middle with the
// moves as key caps and an animated preview (hover a move to watch it). Used for practice (Fight.tsx) and online
// rooms (Online.tsx).
import { useEffect, useState, type ReactNode } from "react";
import { FIGHTERS, MOVE_LIST, ROSTER } from "../../game/fight/fighters";
import { KEYS } from "../../game/fight/input";
import { spriteUrl, stripOf } from "../../game/fight/render";
import { STAGES } from "../../game/fight/stages";
import type { FighterId, Input } from "../../game/fight/types";
import { BASE } from "../../lib/site";

export type Pick = FighterId | "random";

const keyName = (c: string) => c.replace(/^Key/, "").replace(/^Digit/, "").replace("ArrowLeft", "←").replace("ArrowRight", "→").replace("ArrowUp", "↑").replace("ArrowDown", "↓");
const cap = (k: keyof Input) => keyName(KEYS[k]?.[0] ?? "?");

/** An input like "↓ + Special" or "Special + Heavy" as key caps (the player's own bindings). */
export function Keys({ input }: { input: string }) {
  const parts = input.split(" + ");
  if (parts.length === 1 && !["Special", "Heavy", "Light"].includes(parts[0])) return <span className="t3-tagword">{parts[0]}</span>;
  return (
    <span className="t3-keys">
      {parts.map((p, i) => {
        const k = p === "Special" ? cap("special") : p === "Heavy" ? cap("heavy") : p === "Light" ? cap("light") : p;
        const arrow = ["→", "←", "↓", "↑"].includes(p);
        return <span key={i} className="t3-combo">{i > 0 && <i>+</i>}<kbd className={arrow ? "arrow" : p === "Special" ? "sp" : ""}>{k}</kbd></span>;
      })}
    </span>
  );
}

/** A fighter's animation, playing on a loop (one sprite strip, stepped through with CSS). */
export function StripPreview({ id, anim, height = 220 }: { id: FighterId; anim: string; height?: number }) {
  const st = stripOf(id, anim);
  if (!st) return <div className="t3-preview" style={{ height }} />;
  const k = height / st.h, w = st.w * k;
  return (
    <div className="t3-preview" style={{ height }}>
      <div key={st.url} className="t3-strip" style={{
        width: w, height, backgroundImage: `url(${st.url})`, backgroundSize: `${st.n * w}px ${height}px`,
        ["--sw" as string]: `${-st.n * w}px`, animation: `t3-strip ${(st.n / st.fps).toFixed(2)}s steps(${st.n}) infinite`,
      }} />
    </div>
  );
}

function Side({ who, side, label, locked, waiting }: { who: Pick | null; side: "l" | "r"; label: string; locked?: boolean; waiting?: string }) {
  if (!who || who === "random") {
    return (
      <div className={`t3-side ${side}`}>
        <div className="t3-art t3-mystery">?</div>
        <div className="t3-name">{who === "random" ? "Random" : waiting ?? "…"}<small>{label}</small></div>
      </div>
    );
  }
  const d = FIGHTERS[who];
  return (
    <div className={`t3-side ${side}${locked ? " locked" : ""}`}>
      <img key={who} className="t3-art" src={spriteUrl(who, BASE, "vs")} alt="" />
      <div className="t3-name">{d.name}<small>{d.title} · {label}</small></div>
      {locked && <div className="t3-locked">READY</div>}
    </div>
  );
}

function CommandList({ who }: { who: FighterId }) {
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => setHover(null), [who]);
  const rows = MOVE_LIST[who] ?? [];
  const anim = hover !== null ? rows[hover]?.[3] ?? "idle" : "idle";
  return (
    <div className="t3-cmd">
      <StripPreview id={who} anim={anim} height={150} />
      <h3>Command list</h3>
      <ul>
        {rows.map(([input, name, what], i) => (
          <li key={i} className={hover === i ? "on" : ""} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
            <Keys input={input} />
            <span className="t3-move"><b>{name}</b><span>{what}</span></span>
          </li>
        ))}
      </ul>
      <p className="t3-hint">Hover a move to see it. Tap the direction just before Special.</p>
    </div>
  );
}

/**
 * p1: your fighter (or the one under your cursor); p2: the opponent's. active: whose cursor moves on the grid.
 * The parent owns the picks and the keys; this draws them.
 */
export function FighterSelect({ title, p1, p2, p1Label, p2Label, p1Locked, p2Locked, active, onHover, onPick, stage, onStage, stageLocked, p2Waiting, children, keyboard, onCancel }: {
  title: string; p1: Pick; p2: Pick | null; p1Label: string; p2Label: string; p1Locked?: boolean; p2Locked?: boolean;
  active: "p1" | "p2" | null; onHover: (id: Pick) => void; onPick: (id: Pick) => void;
  stage: string; onStage?: (s: string) => void; stageLocked?: boolean; p2Waiting?: string; children?: ReactNode;
  /** pick with the keyboard: ← → (or your move keys) to choose, Enter / Space / Light to pick, Esc / Heavy to take it back */
  keyboard?: boolean; onCancel?: () => void;
}) {
  useEffect(() => {
    if (!keyboard) return;
    const cells: Pick[] = [...ROSTER, "random"];
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.("input, textarea, select")) return;
      const is = (a: keyof typeof KEYS) => KEYS[a].includes(e.code);
      if (!active) { if (e.code === "Escape" || is("heavy")) { e.preventDefault(); onCancel?.(); } return; }
      const cur = active === "p2" ? (p2 ?? "random") : p1;
      const move = (d: number) => onHover(cells[(cells.indexOf(cur) + d + cells.length) % cells.length]);
      if (e.code === "ArrowRight" || is("right")) { e.preventDefault(); move(1); }
      else if (e.code === "ArrowLeft" || is("left")) { e.preventDefault(); move(-1); }
      else if (e.code === "Enter" || e.code === "Space" || is("light")) { e.preventDefault(); onPick(cur); }
      else if (e.code === "Escape" || is("heavy")) { e.preventDefault(); onCancel?.(); }
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [keyboard, active, p1, p2, onHover, onPick, onCancel]);
  const shown: FighterId = active === "p2" && p2 && p2 !== "random" ? p2 : p1 !== "random" ? p1 : "malik";
  return (
    <div className="t3-select" style={{ backgroundImage: `url(${BASE}/fight/menu/bg-select.webp)` }}>
      <h2 className="t3-title">{title}</h2>
      <div className="t3-main">
        <Side who={p1} side="l" label={p1Label} locked={p1Locked} />
        <CommandList who={shown} />
        <Side who={p2} side="r" label={p2Label} locked={p2Locked} waiting={p2Waiting} />
      </div>
      <div className="t3-grid">
        {[...ROSTER, "random" as const].map((id) => {
          const is1 = p1 === id, is2 = p2 === id;
          return (
            <button key={id} className={`t3-tile${is1 ? " p1" : ""}${is2 ? " p2" : ""}${active === "p1" && is1 ? " cur" : ""}${active === "p2" && is2 ? " cur2" : ""}`}
              onMouseEnter={() => active && onHover(id)} onClick={() => active && onPick(id)} disabled={!active}>
              {id === "random" ? <span className="t3-q">?</span> : <img src={spriteUrl(id, BASE, "face")} alt="" />}
              <span className="t3-tile-name">{id === "random" ? "Random" : FIGHTERS[id].name}</span>
              {is1 && <em className="t3-badge b1">1P</em>}
              {is2 && <em className="t3-badge b2">{p2Label.length <= 4 ? p2Label : "2P"}</em>}
            </button>
          );
        })}
      </div>
      <div className="t3-stages">
        <span>Stage</span>
        {[{ id: "random", name: "Random" }, ...STAGES].map((st) => (
          <button key={st.id} className={`ww-chip${stage === st.id ? " on" : ""}`} disabled={stageLocked || !onStage} onClick={() => onStage?.(st.id)}>{st.name}</button>
        ))}
      </div>
      <div className="t3-foot">{children}</div>
    </div>
  );
}
