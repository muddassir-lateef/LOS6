// /fight?watch=<room>: watching an online fight (the toss fight on the stream: add it to OBS as a browser source).
// It replays the players' final inputs through the same simulation, about 1.5 s behind live so it never stutters,
// with the fight's sound. No buttons on screen; a click turns the sound on where the browser asks for one.
import { useEffect, useRef, useState } from "react";
import type { FightAudio } from "../../game/fight/audio";
import { FIGHTERS } from "../../game/fight/fighters";
import { absorb, draw, H, newView, W } from "../../game/fight/render";
import { unpack } from "../../game/fight/rollback";
import { newGame, step } from "../../game/fight/sim";
import { stageById } from "../../game/fight/stages";
import { FPS, MAX_HP, type FighterId, type GameState } from "../../game/fight/types";
import { WatchClient, type WatchStart } from "../../game/fight/watch";
import { BASE } from "../../lib/site";
import { VsScreen } from "./ui";

const BEHIND = 90; // frames kept in hand (1.5 s): smooth playback whatever the network does

export function Watch({ audio, room }: { audio: FightAudio; room: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [match, setMatch] = useState<WatchStart | null>(null);
  const [vs, setVs] = useState(false);
  const [needClick, setNeedClick] = useState(true);
  const clientRef = useRef<WatchClient | null>(null);

  // one connection for the page; each new match (a rematch) arrives through onStart
  useEffect(() => {
    const client = new WatchClient(room);
    clientRef.current = client;
    client.onStart = (s) => { setMatch(s); setVs(true); window.setTimeout(() => setVs(false), 2600); };
    // OBS's browser source plays sound without a click; a normal browser needs one (the click below)
    void audio.start();
    return () => client.close();
  }, [room, audio]);

  // one match: replay it
  useEffect(() => {
    if (!match) return;
    const client = clientRef.current!;
    const s: GameState = newGame(match.p1 as FighterId, match.p2 as FighterId, match.rounds);
    const st = stageById(match.stage);
    audio.setStageLoops(st.loops);
    const view = newView(BASE, match.names, true, st);
    const ctx = canvas.current!.getContext("2d")!;
    let raf = 0, last = 0, acc = 0, f = 0, started = false;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (!last) last = now;
      acc += Math.min(250, now - last);
      last = now;
      const have = client.start?.id === match.id ? client.frames : 0;
      // wait until there's a cushion; then play at normal speed, a little faster if we fall too far behind
      if (!started && have > BEHIND) started = true;
      if (started) {
        const speed = have - f > BEHIND * 2.5 ? 2 : 1;
        while (acc >= 1000 / FPS) {
          acc -= 1000 / FPS;
          for (let k = 0; k < speed && f < have; k++) {
            step(s, unpack(client.inputs[f * 2]), unpack(client.inputs[f * 2 + 1]));
            f++;
            for (const e of s.events) {
              if (e.kind === "sfx" && e.sfx) audio.sfx(e.sfx);
              if (e.kind === "line" && e.line) audio.line(e.line, e.who ?? 0);
              if (e.kind === "round") audio.announce(s.roundsToWin === 1 || (s.p[0].wins === s.roundsToWin - 1 && s.p[1].wins === s.roundsToWin - 1) ? "round-final" : s.round === 1 ? "round-1" : "round-2");
              if (e.kind === "fight") audio.announce("laro");
              if (e.kind === "ko") { audio.announce(e.who === undefined ? "time" : "ko"); audio.crowd("roar"); }
              if (e.kind === "hit" && e.big) audio.crowd(Math.random() < 0.5 ? "cheer" : "ooh");
              if (e.kind === "flash") audio.crowd("ooh");
            }
            { const rw = s.roundWinner; if (s.phase === "roundEnd" && s.phaseT === 20 && (rw === 0 || rw === 1) && s.p[rw].hp >= MAX_HP) audio.announce("perfect"); }
            if (s.phase === "matchEnd" && s.phaseT === 2) { audio.announce(`win-${s.p[s.matchWinner!].def}`); audio.victory(s.p[s.matchWinner!].def); }
            absorb(view, s, s.events, audio.length);
          }
        }
      } else acc = 0;
      draw(ctx, s, view);
    };
    raf = requestAnimationFrame(loop);
    audio.startLoops();
    audio.scene("fight");
    return () => { cancelAnimationFrame(raf); audio.stopLoops(); };
  }, [match, room, audio]);

  return (
    <div className="ww-arena ww-watch" style={match ? undefined : { backgroundImage: `url(${BASE}/fight/menu/bg-title.webp)`, backgroundSize: "cover", backgroundPosition: "center" }} onClick={() => { if (needClick) { setNeedClick(false); void audio.start(); } }}>
      <canvas ref={canvas} width={W} height={H} className="ww-canvas" />
      {!match && <div className="ww-waiting">Waiting for the fight to start…</div>}
      {match && vs && <VsScreen p1={match.p1 as FighterId} p2={match.p2 as FighterId} onSkip={() => setVs(false)} />}
      {match && <div className="ww-watch-tag">LIVE · {FIGHTERS[match.p1 as FighterId]?.name} ({match.names[0]}) vs {FIGHTERS[match.p2 as FighterId]?.name} ({match.names[1]})</div>}
    </div>
  );
}
