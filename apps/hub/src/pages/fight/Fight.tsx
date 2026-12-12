// Wehle Warriors: the LOS6 fighting game, at /fight. Practice against the bot, or two players on one screen
// (one keyboard, or two gamepads). The fight itself runs in src/game/fight; this page is the menus and the loop.
import { useEffect, useRef, useState } from "react";
import { FightAudio } from "../../game/fight/audio";
import { Bot, type Level } from "../../game/fight/bot";
import { FIGHTERS } from "../../game/fight/fighters";
import { Controls } from "../../game/fight/input";
import { absorb, draw, H, loadSprites, newView, spriteUrl, W, type View } from "../../game/fight/render";
import { newGame, step } from "../../game/fight/sim";
import { randomStage, STAGES, stageById } from "../../game/fight/stages";
import { FPS, MAX_HP, type FighterId, type GameState, type Input } from "../../game/fight/types";
import { BASE } from "../../lib/site";
import "./fight.css";

type Mode = { kind: "bot"; level: Level } | { kind: "local" };
type Screen = { at: "menu" } | { at: "select"; mode: Mode } | { at: "fight"; mode: Mode; p1: FighterId; p2: FighterId; stage: string };

const ROSTER: FighterId[] = ["malik", "indy"];

export function FightPage() {
  const [screen, setScreen] = useState<Screen>({ at: "menu" });
  const audio = useRef<FightAudio | null>(null);
  if (!audio.current) audio.current = new FightAudio(BASE);
  useEffect(() => { document.title = "Wehle Warriors · LOS6"; for (const id of ROSTER) loadSprites(id, BASE); }, []);

  // browsers allow sound only after a click or key press: the first one starts it, with Malik's humming
  const go = (s: Screen) => { void audio.current!.start().then(() => audio.current!.intro()); setScreen(s); };
  useEffect(() => {
    const first = () => { void audio.current!.start().then(() => audio.current!.intro()); };
    addEventListener("pointerdown", first, { once: true });
    addEventListener("keydown", first, { once: true });
    return () => { removeEventListener("pointerdown", first); removeEventListener("keydown", first); };
  }, []);

  return (
    <div className="ww">
      {screen.at === "menu" && <Menu onPick={(mode) => go({ at: "select", mode })} />}
      {screen.at === "select" && (
        <Select mode={screen.mode} onBack={() => go({ at: "menu" })}
          onPick={(p1, stage) => go({ at: "fight", mode: screen.mode, p1, p2: ROSTER.find((r) => r !== p1)!, stage })} />
      )}
      {screen.at === "fight" && (
        <Arena key={`${screen.p1}-${screen.p2}-${screen.stage}-${JSON.stringify(screen.mode)}`} audio={audio.current} mode={screen.mode} p1={screen.p1} p2={screen.p2} stage={screen.stage}
          onExit={() => go({ at: "menu" })} onSelect={() => go({ at: "select", mode: screen.mode })} />
      )}
    </div>
  );
}

function Menu({ onPick }: { onPick: (m: Mode) => void }) {
  const [level, setLevel] = useState<Level>("normal");
  return (
    <div className="ww-menu">
      <div className="ww-logo">
        <span className="ww-logo-top">League of Shaheens</span>
        <h1>Wehle Warriors</h1>
        <span className="ww-logo-sub">“Hum saare din khelte rehte hain, aap wehle ho!”</span>
      </div>
      <div className="ww-modes">
        <div className="ww-mode">
          <button className="ww-btn ww-btn-big" onClick={() => onPick({ kind: "bot", level })}>Practice vs the bot</button>
          <div className="ww-levels">
            {(["dummy", "easy", "normal", "hard"] as const).map((l) => (
              <button key={l} className={`ww-chip${l === level ? " on" : ""}`} onClick={() => setLevel(l)}>{l}</button>
            ))}
          </div>
        </div>
        <button className="ww-btn ww-btn-big" onClick={() => onPick({ kind: "local" })}>Two players, one screen</button>
        <span className="ww-soon">Online matches and the leaderboard are coming next.</span>
      </div>
      <ControlsHelp />
    </div>
  );
}

function ControlsHelp() {
  return (
    <div className="ww-help">
      <table>
        <thead><tr><th /><th>Player 1</th><th>Player 2</th><th>Gamepad</th></tr></thead>
        <tbody>
          <tr><td>Move · jump · crouch</td><td>W A S D</td><td>Arrow keys</td><td>Stick / D-pad, A to jump</td></tr>
          <tr><td>Light</td><td>J</td><td>1 or ,</td><td>X</td></tr>
          <tr><td>Heavy</td><td>K</td><td>2 or .</td><td>Y</td></tr>
          <tr><td>Special</td><td>L</td><td>3 or /</td><td>B</td></tr>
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

function Select({ mode, onPick, onBack }: { mode: Mode; onPick: (p1: FighterId, stage: string) => void; onBack: () => void }) {
  const [hover, setHover] = useState<FighterId>("malik");
  const [stage, setStage] = useState(() => localStorage.getItem("ww-stage") ?? "random");
  useEffect(() => { localStorage.setItem("ww-stage", stage); }, [stage]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (["KeyA", "KeyD", "ArrowLeft", "ArrowRight"].includes(e.code)) setHover((h) => (h === "malik" ? "indy" : "malik"));
      if (["KeyJ", "Enter", "Space"].includes(e.code)) onPick(hover, stage);
      if (e.code === "Escape") onBack();
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [hover, stage, onPick, onBack]);
  const d = FIGHTERS[hover];
  const moves: [string, string, string][] = hover === "malik"
    ? [["Special", "Bakri le gaya koi", "throws a goat"], ["→ + Special", "Tarzan swing", "a flying kick from the vine; block it standing"], ["↓ + Special", "Machar", "a cloud of mosquitoes"], ["Super", "Mera naam badal dena!", "a rush; if it lands, a flurry"], ["Passive", "Bimari itni jaldi nahi jaati", "gets back up once a match"]]
    : [["Special", "Indy Coin", "bouncing coins; block them low"], ["→ + Special", "Haan, tu aa na zara", "a handshake… that's a grab"], ["↓ + Special", "Paida hi is ke liye", "takes 2 hits, pays them back"], ["Super", "You poor person!", "a goat stampede"]];
  return (
    <div className="ww-select">
      <h2>{mode.kind === "local" ? "Player 1, choose your fighter" : "Choose your fighter"}</h2>
      <div className="ww-cards">
        {ROSTER.map((id) => (
          <button key={id} className={`ww-card${hover === id ? " on" : ""}`} onMouseEnter={() => setHover(id)} onFocus={() => setHover(id)} onClick={() => onPick(id, stage)}>
            <span className="ww-card-name">{FIGHTERS[id].name}</span>
            <span className="ww-card-title">{FIGHTERS[id].title}</span>
            <span className="ww-card-swatch" style={{ background: `linear-gradient(135deg, ${FIGHTERS[id].colors.body}, ${FIGHTERS[id].colors.trim})` }} />
            <img className="ww-card-img" src={spriteUrl(id, BASE, "card")} alt="" onError={(e) => { e.currentTarget.style.display = "none"; }} />
          </button>
        ))}
      </div>
      <div className="ww-stages">
        <span>Stage</span>
        {[{ id: "random", name: "Random" }, ...STAGES].map((st) => (
          <button key={st.id} className={`ww-chip${stage === st.id ? " on" : ""}`} onClick={() => setStage(st.id)}>{st.name}</button>
        ))}
      </div>
      <div className="ww-moves">
        <h3>{d.name}: {d.title}</h3>
        <ul>{moves.map(([k, n, w]) => <li key={k}><span className="ww-key">{k}</span><b>{n}</b> <span>{w}</span></li>)}</ul>
      </div>
      <p className="ww-hint">{mode.kind === "local" ? "Player 2 gets the other fighter. " : ""}A / D to switch, J or Enter to pick, Esc to go back.</p>
      <button className="ww-btn" onClick={onBack}>Back</button>
    </div>
  );
}

function Arena({ audio, mode, p1, p2, stage, onExit, onSelect }: { audio: FightAudio; mode: Mode; p1: FighterId; p2: FighterId; stage: string; onExit: () => void; onSelect: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [paused, setPaused] = useState(false);
  const [over, setOver] = useState(false);
  const [muted, setMuted] = useState(false);
  const [subs, setSubs] = useState(() => localStorage.getItem("ww-subs") !== "off");
  const viewRef = useRef<View | null>(null);
  useEffect(() => { localStorage.setItem("ww-subs", subs ? "on" : "off"); if (viewRef.current) viewRef.current.subtitles = subs; }, [subs]);
  const [round, setRound] = useState(0); // bump to restart
  const pausedRef = useRef(false);
  const controls = useRef<Controls | null>(null);
  if (!controls.current) controls.current = new Controls();

  useEffect(() => { pausedRef.current = paused; }, [paused]);
  useEffect(() => { audio.setMuted(muted); if (!muted && !paused) audio.startLoops(); }, [audio, muted]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (paused) audio.stopLoops(); else if (!muted) audio.startLoops(); }, [audio, paused]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const c = controls.current!;
    c.solo = mode.kind === "bot";
    c.attach();
    const esc = (e: KeyboardEvent) => { if (e.code === "Escape" || e.code === "KeyP") setPaused((p) => !p); };
    addEventListener("keydown", esc);
    const bot = mode.kind === "bot" ? new Bot(1, mode.level) : null;
    const names: [string, string] = mode.kind === "bot" ? ["You", `Bot · ${mode.level}`] : ["Player 1", "Player 2"];
    // "random" picks a new stage for every match, rematches included
    const st = stage === "random" ? randomStage() : stageById(stage);
    audio.setStageLoops(st.loops);
    const view = newView(BASE, names, localStorage.getItem("ww-subs") !== "off", st);
    viewRef.current = view;
    const s: GameState = newGame(p1, p2);
    if (import.meta.env.DEV) (window as unknown as { __ww: GameState }).__ww = s; // for testing in the browser
    const ctx = canvas.current!.getContext("2d")!;
    let raf = 0, last = performance.now(), acc = 0, ended = false;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      acc += Math.min(250, now - last);
      last = now;
      if (pausedRef.current) { acc = 0; draw(ctx, s, view); return; }
      while (acc >= 1000 / FPS) {
        acc -= 1000 / FPS;
        const i0 = c.read(0);
        const i1: Input = bot ? bot.think(s) : c.read(1);
        step(s, i0, i1);
        for (const e of s.events) {
          if (e.kind === "sfx" && e.sfx) audio.sfx(e.sfx);
          if (e.kind === "line" && e.line) audio.line(e.line, e.who ?? 0);
          // the announcer and the crowd
          if (e.kind === "round") audio.announce(s.p[0].wins === 1 && s.p[1].wins === 1 ? "round-final" : s.round === 1 ? "round-1" : "round-2");
          if (e.kind === "fight") audio.announce("laro");
          if (e.kind === "ko") { audio.announce(e.who === undefined ? "time" : "ko"); audio.crowd("roar"); }
          if (e.kind === "hit" && e.big) audio.crowd(Math.random() < 0.5 ? "cheer" : "ooh");
          if (e.kind === "flash") audio.crowd("ooh");
        }
        { const rw = s.roundWinner; if (s.phase === "roundEnd" && s.phaseT === 20 && (rw === 0 || rw === 1) && s.p[rw].hp >= MAX_HP) audio.announce("perfect"); }
        if (s.phase === "matchEnd" && s.phaseT === 2) audio.announce(`win-${s.p[s.matchWinner!].def}`);
        absorb(view, s, s.events, audio.length);
        if (s.phase === "matchEnd" && s.phaseT > 120 && !ended) { ended = true; setOver(true); }
      }
      draw(ctx, s, view);
    };
    raf = requestAnimationFrame(frame);
    audio.startLoops();
    return () => { cancelAnimationFrame(raf); c.detach(); removeEventListener("keydown", esc); audio.stopLoops(); };
  }, [audio, mode, p1, p2, stage, round]);

  const restart = () => { setOver(false); setPaused(false); setRound((r) => r + 1); };

  return (
    <div className="ww-arena">
      <canvas ref={canvas} width={W} height={H} className="ww-canvas" />
      <div className="ww-topbar">
        <button className="ww-icon" onClick={() => setPaused(true)} title="Pause (Esc)">❚❚</button>
        <button className="ww-icon" onClick={() => setMuted((m) => !m)} title="Sound">{muted ? "🔇" : "🔊"}</button>
        <button className={`ww-icon ww-cc${subs ? " on" : ""}`} onClick={() => setSubs((v) => !v)} title="Subtitles">CC</button>
      </div>
      <Touch controls={controls.current} />
      {(paused || over) && (
        <div className="ww-pause">
          <h2>{over ? "Match over" : "Paused"}</h2>
          {!over && <button className="ww-btn ww-btn-big" onClick={() => setPaused(false)}>Resume</button>}
          <button className="ww-btn ww-btn-big" onClick={restart}>{over ? "Rematch" : "Restart"}</button>
          <button className="ww-btn" onClick={onSelect}>Change fighter</button>
          <button className="ww-btn" onClick={onExit}>Main menu</button>
          {!over && <ControlsHelp />}
        </div>
      )}
    </div>
  );
}

// On a phone: a d-pad on the left, the three buttons on the right (player 1).
function Touch({ controls }: { controls: Controls }) {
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
