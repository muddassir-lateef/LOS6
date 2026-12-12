// Wehle Warriors: the LOS6 fighting game, at /fight. Practice against the bot, or play online (Online.tsx). The fight itself runs in src/game/fight; this page is the menus and the loop.
import { useEffect, useRef, useState } from "react";
import { FightAudio } from "../../game/fight/audio";
import { Bot, type Level } from "../../game/fight/bot";
import { FIGHTERS, MOVE_LIST, ROSTER as FIGHTER_ROSTER } from "../../game/fight/fighters";
import { Controls } from "../../game/fight/input";
import { preloadAll } from "../../game/fight/preload";
import { absorb, draw, H, newView, spriteUrl, W, type View } from "../../game/fight/render";
import { newGame, step } from "../../game/fight/sim";
import { randomStage, STAGES, stageById } from "../../game/fight/stages";
import { FPS, MAX_HP, type FighterId, type GameState, type Input } from "../../game/fight/types";
import { BASE } from "../../lib/site";
import { Online } from "./Online";
import { LandscapeButton, Settings, Touch } from "./ui";
import "./fight.css";

type Mode = { kind: "bot"; level: Level };
type Screen = { at: "menu" } | { at: "online" } | { at: "select"; mode: Mode } | { at: "fight"; mode: Mode; p1: FighterId; p2: FighterId; stage: string };

const ROSTER: FighterId[] = [...FIGHTER_ROSTER];

export function FightPage() {
  // a shared room link (?room=CODE) opens straight into online play
  const [screen, setScreen] = useState<Screen>(() => (new URLSearchParams(location.search).has("room") ? { at: "online" } : { at: "menu" }));
  const audio = useRef<FightAudio | null>(null);
  if (!audio.current) audio.current = new FightAudio(BASE);
  useEffect(() => { document.title = "Wehle Warriors · LOS6"; }, []);
  // nothing starts until every image and sound is in (a half-loaded fight would be missing fighters or sound)
  const [load, setLoad] = useState<{ done: number; total: number; failed: string[]; ready: boolean; tries: number }>({ done: 0, total: 0, failed: [], ready: false, tries: 0 });
  useEffect(() => {
    let alive = true;
    void preloadAll(BASE, (p) => { if (alive) setLoad((l) => ({ ...l, done: p.done, total: p.total })); }).then((failed) => {
      if (alive) setLoad((l) => ({ ...l, failed, ready: failed.length === 0 }));
    });
    return () => { alive = false; };
  }, [load.tries]);

  // browsers allow sound only after a click or key press: the first one starts it, with Malik's humming
  // the menu theme on every screen but the fight itself (the fight screens set the fight theme)
  useEffect(() => { if (screen.at !== "fight") audio.current!.scene("menu"); }, [screen.at]);
  const go = (s: Screen) => { void audio.current!.start().then(() => audio.current!.intro()); setScreen(s); };
  useEffect(() => {
    const first = () => { void audio.current!.start().then(() => audio.current!.intro()); };
    addEventListener("pointerdown", first, { once: true });
    addEventListener("keydown", first, { once: true });
    return () => { removeEventListener("pointerdown", first); removeEventListener("keydown", first); };
  }, []);

  if (!load.ready) return <Loading {...load} onRetry={() => setLoad((l) => ({ ...l, failed: [], done: 0, tries: l.tries + 1 }))} />;

  return (
    <div className="ww">
      {screen.at === "menu" && <Menu audio={audio.current} onPick={(mode) => go({ at: "select", mode })} onOnline={() => go({ at: "online" })} />}
      {screen.at === "online" && <Online audio={audio.current} onExit={() => go({ at: "menu" })} />}
      {screen.at === "select" && (
        <Select mode={screen.mode} onBack={() => go({ at: "menu" })}
          onPick={(p1, stage) => { const others = ROSTER.filter((r) => r !== p1); go({ at: "fight", mode: screen.mode, p1, p2: others[Math.floor(Math.random() * others.length)], stage }); }} />
      )}
      {screen.at === "fight" && (
        <Arena key={`${screen.p1}-${screen.p2}-${screen.stage}-${JSON.stringify(screen.mode)}`} audio={audio.current} mode={screen.mode} p1={screen.p1} p2={screen.p2} stage={screen.stage}
          onExit={() => go({ at: "menu" })} onSelect={() => go({ at: "select", mode: screen.mode })} />
      )}
    </div>
  );
}

function Loading({ done, total, failed, onRetry }: { done: number; total: number; failed: string[]; onRetry: () => void }) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  const finished = total > 0 && done >= total;
  return (
    <div className="ww">
      <div className="ww-menu">
        <div className="ww-logo">
          <span className="ww-logo-top">League of Shaheens</span>
          <h1>Wehle Warriors</h1>
        </div>
        <div className="ww-load">
          <div className="ww-load-bar"><span style={{ width: `${pct}%` }} /></div>
          {finished && failed.length ? (
            <>
              <p className="ww-load-text">{failed.length} file{failed.length === 1 ? "" : "s"} didn't load. The game needs everything to start.</p>
              <button className="ww-btn ww-btn-big" onClick={onRetry}>Retry</button>
            </>
          ) : (
            <p className="ww-load-text">{total ? `Loading the fighters, stages and sound… ${pct}%` : "Getting ready…"}</p>
          )}
        </div>
      </div>
    </div>
  );
}

function Menu({ audio, onPick, onOnline }: { audio: FightAudio; onPick: (m: Mode) => void; onOnline: () => void }) {
  const [level, setLevel] = useState<Level>("normal");
  const [settings, setSettings] = useState(false);
  return (
    <div className="ww-menu ww-bg" style={{ backgroundImage: `url(${BASE}/fight/menu/bg-title.webp)` }}>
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
        <button className="ww-btn ww-btn-big" onClick={onOnline}>Play online</button>
        <button className="ww-btn" onClick={() => setSettings(true)}>Settings · Move list</button>
      </div>
      {settings && <div className="ww-pause"><Settings audio={audio} onClose={() => setSettings(false)} /></div>}
    </div>
  );
}

function Select({ mode, onPick, onBack }: { mode: Mode; onPick: (p1: FighterId, stage: string) => void; onBack: () => void }) {
  const [hover, setHover] = useState<FighterId>("malik");
  const [stage, setStage] = useState(() => localStorage.getItem("ww-stage") ?? "random");
  useEffect(() => { localStorage.setItem("ww-stage", stage); }, [stage]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (["ArrowLeft", "ArrowRight"].includes(e.code)) setHover((h) => ROSTER[(ROSTER.indexOf(h) + (e.code === "ArrowRight" ? 1 : ROSTER.length - 1)) % ROSTER.length]);
      if (["KeyA", "Enter", "Space"].includes(e.code)) onPick(hover, stage);
      if (e.code === "Escape") onBack();
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [hover, stage, onPick, onBack]);
  const d = FIGHTERS[hover];
  const moves = MOVE_LIST[hover];
  return (
    <div className="ww-select ww-bg" style={{ backgroundImage: `url(${BASE}/fight/menu/bg-select.webp)` }}>
      <h2>Choose your fighter</h2>
      <div className="ww-cards">
        {ROSTER.map((id) => (
          <button key={id} className={`ww-card${hover === id ? " on" : ""}`} onMouseEnter={() => setHover(id)} onFocus={() => setHover(id)} onClick={() => onPick(id, stage)}>
            <span className="ww-card-name">{FIGHTERS[id].name}</span>
            <span className="ww-card-title">{FIGHTERS[id].title}</span>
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
      <p className="ww-hint">← → to switch, A or Enter to pick, Esc to go back.</p>
      <button className="ww-btn" onClick={onBack}>Back</button>
    </div>
  );
}

function Arena({ audio, mode, p1, p2, stage, onExit, onSelect }: { audio: FightAudio; mode: Mode; p1: FighterId; p2: FighterId; stage: string; onExit: () => void; onSelect: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [paused, setPaused] = useState(false);
  const [over, setOver] = useState(false);
  // the VS screen before the fight: the sim waits until it's gone
  const [vs, setVs] = useState(true);
  const vsRef = useRef(true);
  useEffect(() => { vsRef.current = vs; }, [vs]);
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
    c.attach();
    const esc = (e: KeyboardEvent) => { if (e.code === "Escape" || e.code === "KeyP") setPaused((p) => !p); };
    addEventListener("keydown", esc);
    const bot = new Bot(1, mode.level);
    const names: [string, string] = ["You", `Bot · ${mode.level}`];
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
      if (pausedRef.current || vsRef.current) { acc = 0; draw(ctx, s, view); return; }
      while (acc >= 1000 / FPS) {
        acc -= 1000 / FPS;
        const i0 = c.read(0);
        const i1: Input = bot.think(s);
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
        if (s.phase === "matchEnd" && s.phaseT === 2) { audio.announce(`win-${s.p[s.matchWinner!].def}`); audio.victory(); }
        absorb(view, s, s.events, audio.length);
        if (s.phase === "matchEnd" && s.phaseT > 120 && !ended) { ended = true; setOver(true); }
      }
      draw(ctx, s, view);
    };
    raf = requestAnimationFrame(frame);
    audio.startLoops();
    audio.scene("fight");
    setVs(true);
    const vsTimer = setTimeout(() => setVs(false), 2600);
    return () => { clearTimeout(vsTimer); cancelAnimationFrame(raf); c.detach(); removeEventListener("keydown", esc); audio.stopLoops(); };
  }, [audio, mode, p1, p2, stage, round]);

  const restart = () => { setOver(false); setPaused(false); setRound((r) => r + 1); };

  return (
    <div className="ww-arena">
      <canvas ref={canvas} width={W} height={H} className="ww-canvas" />
      <div className="ww-topbar">
        <LandscapeButton />
        <button className="ww-icon" onClick={() => setPaused(true)} title="Pause (Esc)">❚❚</button>
        <button className="ww-icon" onClick={() => setMuted((m) => !m)} title="Sound">{muted ? "🔇" : "🔊"}</button>
        <button className={`ww-icon ww-cc${subs ? " on" : ""}`} onClick={() => setSubs((v) => !v)} title="Subtitles">CC</button>
      </div>
      <Touch controls={controls.current} />
      {vs && <VsScreen p1={p1} p2={p2} onSkip={() => setVs(false)} />}
      {(paused || over) && (
        <div className="ww-pause">
          <h2>{over ? "Match over" : "Paused"}</h2>
          {!over && <button className="ww-btn ww-btn-big" onClick={() => setPaused(false)}>Resume</button>}
          <button className="ww-btn ww-btn-big" onClick={restart}>{over ? "Rematch" : "Restart"}</button>
          <button className="ww-btn" onClick={onSelect}>Change fighter</button>
          <button className="ww-btn" onClick={onExit}>Main menu</button>
          {!over && <Settings audio={audio} fighter={p1} />}
        </div>
      )}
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
