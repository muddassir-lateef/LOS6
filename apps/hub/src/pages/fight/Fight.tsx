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
import { Online, TossEntry } from "./Online";
import { Watch } from "./Watch";
import { Sounds } from "./Sounds";
import { FighterSelect, type Pick } from "./Select";
import { LandscapeButton, Settings, Touch, VsScreen } from "./ui";
import "./fight.css";

type Mode = { kind: "bot"; level: Level };
type Screen = { at: "menu" } | { at: "online" } | { at: "toss"; token: string } | { at: "watch"; room: string } | { at: "sounds" } | { at: "select"; mode: Mode } | { at: "fight"; mode: Mode; p1: FighterId; p2: FighterId; stage: string };

const ROSTER: FighterId[] = [...FIGHTER_ROSTER];

export function FightPage() {
  // a shared room link (?room=CODE) opens straight into online play
  const [screen, setScreen] = useState<Screen>(() => {
    const q = new URLSearchParams(location.search);
    // ?toss=<token>: a team's fighter in a toss fight; ?watch=<room>: the stream's spectator view
    if (q.get("toss")) return { at: "toss", token: q.get("toss")! };
    if (q.get("watch")) return { at: "watch", room: q.get("watch")! };
    if (q.has("sounds")) return { at: "sounds" };
    return q.has("room") ? { at: "online" } : { at: "menu" };
  });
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
      {screen.at === "toss" && <TossEntry audio={audio.current} token={screen.token} onExit={() => go({ at: "menu" })} />}
      {screen.at === "watch" && <Watch audio={audio.current} room={screen.room} />}
      {screen.at === "sounds" && <Sounds onExit={() => go({ at: "menu" })} />}
      {screen.at === "select" && (
        <Select mode={screen.mode} onBack={() => go({ at: "menu" })}
          onPick={(p1, p2, stage) => go({ at: "fight", mode: screen.mode, p1, p2, stage })} />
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

function Select({ mode, onPick, onBack }: { mode: Mode; onPick: (p1: FighterId, p2: FighterId, stage: string) => void; onBack: () => void }) {
  // like Tekken: first your fighter, then the CPU's (or Random)
  const [p1, setP1] = useState<Pick>(() => (localStorage.getItem("ww-p1") as FighterId) ?? "malik");
  const [p2, setP2] = useState<Pick | null>(null);
  const [phase, setPhase] = useState<"p1" | "p2">("p1");
  const [stage, setStage] = useState(() => localStorage.getItem("ww-stage") ?? "random");
  useEffect(() => { localStorage.setItem("ww-stage", stage); }, [stage]);
  const cells: Pick[] = [...ROSTER, "random"];
  const resolve = (x: Pick, not?: FighterId): FighterId => (x !== "random" ? x : (() => { const pool = ROSTER.filter((r) => r !== not); return pool[Math.floor(Math.random() * pool.length)]; })());
  const confirm = (id: Pick) => {
    if (phase === "p1") { const me = resolve(id); setP1(me); localStorage.setItem("ww-p1", me); setP2(ROSTER.find((r) => r !== me) ?? "indy"); setPhase("p2"); return; }
    const me = p1 as FighterId;
    onPick(me, resolve(id, me), stage);
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const cur = phase === "p1" ? p1 : p2 ?? "random";
      const move = (d: number) => { const n = cells[(cells.indexOf(cur) + d + cells.length) % cells.length]; (phase === "p1" ? setP1 : setP2)(n); };
      if (e.code === "ArrowRight") move(1);
      if (e.code === "ArrowLeft") move(-1);
      if (["KeyA", "Enter", "Space"].includes(e.code)) confirm(cur);
      if (["Escape", "KeyS"].includes(e.code)) { if (phase === "p2") { setPhase("p1"); setP2(null); } else onBack(); }
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  });
  return (
    <FighterSelect title={phase === "p1" ? "Select your fighter" : "Select your opponent"} p1={p1} p2={p2} p1Label="1P" p2Label="CPU"
      p1Locked={phase === "p2"} active={phase} onHover={(id) => (phase === "p1" ? setP1(id) : setP2(id))} onPick={confirm}
      stage={stage} onStage={setStage} p2Waiting="CPU">
      <span className="ww-hint">← → move · A / Enter pick · S / Esc back · Bot: {mode.level}</span>
      {phase === "p2" && <button className="ww-btn" onClick={() => { setPhase("p1"); setP2(null); }}>Change my fighter</button>}
      <button className="ww-btn" onClick={onBack}>Back</button>
    </FighterSelect>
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
          if (e.kind === "round") audio.announce(s.roundsToWin === 1 || (s.p[0].wins === s.roundsToWin - 1 && s.p[1].wins === s.roundsToWin - 1) ? "round-final" : s.round === 1 ? "round-1" : "round-2");
          if (e.kind === "fight") audio.announce("laro");
          if (e.kind === "ko") { audio.announce(e.who === undefined ? "time" : "ko"); audio.crowd("roar"); }
          if (e.kind === "hit" && e.big) audio.crowd(Math.random() < 0.5 ? "cheer" : "ooh");
          if (e.kind === "flash") audio.crowd("ooh");
        }
        { const rw = s.roundWinner; if (s.phase === "roundEnd" && s.phaseT === 20 && (rw === 0 || rw === 1) && s.p[rw].hp >= MAX_HP) audio.announce("perfect"); }
        if (s.phase === "matchEnd" && s.phaseT === 2) { audio.announce(`win-${s.p[s.matchWinner!].def}`); audio.victory(s.p[s.matchWinner!].def); }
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

