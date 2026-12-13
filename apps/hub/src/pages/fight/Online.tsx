// Online play: the lobby (quick match, or a room code to play a friend), the room (both pick a fighter, the host
// picks the stage), and the fight itself over rollback netcode (src/game/fight/rollback.ts, net.ts).
import { useEffect, useRef, useState } from "react";
import type { FightAudio } from "../../game/fight/audio";
import { FIGHTERS, ROSTER as FIGHTER_ROSTER } from "../../game/fight/fighters";
import { WatchFeed } from "../../game/fight/watch";
import { FighterSelect } from "./Select";
import { chooseSide, getTicket, reportWinner, tossDraftLink, type TossTicket } from "../../lib/tossFights";
import { Controls } from "../../game/fight/input";
import { Link, Matchmaker, newRoomCode, type Ctl } from "../../game/fight/net";
import { absorb, draw, H, newView, spriteUrl, W } from "../../game/fight/render";
import { MAX_ROLLBACK, RollbackSession } from "../../game/fight/rollback";
import { randomStage, STAGES, stageById } from "../../game/fight/stages";
import { FPS, MAX_HP, type FighterId } from "../../game/fight/types";
import { BASE, page } from "../../lib/site";
import { LandscapeButton, Settings, Touch, VsScreen } from "./ui";

const ROSTER: FighterId[] = [...FIGHTER_ROSTER];
type Start = Extract<Ctl, { t: "start" }>;

export function Online({ audio, onExit }: { audio: FightAudio; onExit: () => void }) {
  const [name, setName] = useState(() => localStorage.getItem("ww-name") || `Guest ${Math.floor(1000 + Math.random() * 9000)}`);
  const [code, setCode] = useState(() => new URLSearchParams(location.search).get("room")?.toUpperCase() ?? "");
  const [phase, setPhase] = useState<"home" | "searching" | "room">(code ? "room" : "home");
  const [room, setRoom] = useState<{ id: string; code?: string } | null>(code ? { id: `ww-r-${code}`, code } : null);
  const [waiting, setWaiting] = useState(0);
  const mm = useRef<Matchmaker | null>(null);
  useEffect(() => { localStorage.setItem("ww-name", name); }, [name]);
  useEffect(() => () => mm.current?.stop(), []);

  const quick = () => {
    setPhase("searching");
    mm.current = new Matchmaker(name, (id) => { setRoom({ id }); setPhase("room"); }, setWaiting);
    mm.current.start();
  };
  const cancel = () => { mm.current?.stop(); mm.current = null; setPhase("home"); };
  const host = () => { const c = newRoomCode(); setRoom({ id: `ww-r-${c}`, code: c }); setPhase("room"); };
  const join = () => { const c = code.trim().toUpperCase(); if (c.length === 4) { setRoom({ id: `ww-r-${c}`, code: c }); setPhase("room"); } };

  if (phase === "room" && room) return <Room key={room.id} audio={audio} roomId={room.id} code={room.code} name={name} onLeave={() => { setRoom(null); setPhase("home"); history.replaceState(null, "", location.pathname); }} />;

  return (
    <div className="ww-menu">
      <div className="ww-logo"><span className="ww-logo-top">Wehle Warriors</span><h1 style={{ fontSize: "clamp(40px,7vw,72px)" }}>Online</h1></div>
      {phase === "searching" ? (
        <div className="ww-modes">
          <p className="ww-status">Looking for an opponent… <span>{waiting > 1 ? `${waiting} people in the lobby` : "you're the only one waiting"}</span></p>
          <button className="ww-btn" onClick={cancel}>Cancel</button>
        </div>
      ) : (
        <div className="ww-modes">
          <label className="ww-field">Your name<input value={name} maxLength={20} onChange={(e) => setName(e.target.value)} /></label>
          <button className="ww-btn ww-btn-big" onClick={quick}>Quick match</button>
          <button className="ww-btn ww-btn-big" onClick={host}>Play a friend: make a room</button>
          <div className="ww-join">
            <input placeholder="Room code" value={code} maxLength={4} onChange={(e) => setCode(e.target.value.toUpperCase())} onKeyDown={(e) => e.key === "Enter" && join()} />
            <button className="ww-btn" onClick={join} disabled={code.trim().length !== 4}>Join</button>
          </div>
          <button className="ww-btn" onClick={onExit}>Back</button>
          <span className="ww-soon">Works on keyboard, gamepad or phone. A direct connection is made when your networks allow it.</span>
        </div>
      )}
    </div>
  );
}

// The room: picking fighters and the stage, then the fight, then rematches.
function Room({ audio, roomId, code, name, onLeave, toss }: { audio: FightAudio; roomId: string; code?: string; name: string; onLeave: () => void; toss?: TossCtx }) {
  const link = useRef<Link | null>(null);
  const [, redraw] = useState(0);
  const [mine, setMine] = useState<{ fighter: FighterId; ready: boolean }>({ fighter: "malik", ready: false });
  const [theirs, setTheirs] = useState<{ fighter: FighterId; ready: boolean } | null>(null);
  const [stage, setStage] = useState("random");
  const [start, setStart] = useState<Start | null>(null);
  const [left, setLeft] = useState(false);
  const mineRef = useRef(mine); mineRef.current = mine;
  const stageRef = useRef(stage); stageRef.current = stage;

  // (re)take the link's messages whenever we're in the room (the fight borrows them while it runs)
  const wire = (l: Link) => {
    l.onChange = () => {
      redraw((n) => n + 1);
      // tell a newcomer what we've picked
      l.send({ t: "pick", fighter: mineRef.current.fighter, ready: mineRef.current.ready, stage: l.host ? stageRef.current : undefined });
    };
    l.onCtl = (m) => {
      if (m.t === "pick") { setTheirs({ fighter: m.fighter as FighterId, ready: m.ready }); if (m.stage && !l.host) setStage(m.stage); }
      if (m.t === "start") setStart(m);
      if (m.t === "bye") setLeft(true);
      redraw((n) => n + 1);
    };
  };
  useEffect(() => {
    const l = new Link(roomId, name);
    link.current = l;
    wire(l);
    l.open();
    return () => l.close();
  }, [roomId, name]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!start && link.current) wire(link.current); }, [start]); // eslint-disable-line react-hooks/exhaustive-deps

  // my picks go to the other player as they change
  useEffect(() => { const l = link.current; if (l) l.send({ t: "pick", fighter: mine.fighter, ready: mine.ready, stage: l.host ? stage : undefined }); }, [mine, stage]);

  // both ready: the host starts the match
  useEffect(() => {
    const l = link.current;
    if (!l?.host || start || !mine.ready || !theirs?.ready || !l.opponent) return;
    const oneWay = l.rtt / 2 / (1000 / FPS);
    const delay = Math.max(1, Math.min(7, Math.ceil(oneWay) - (MAX_ROLLBACK - 4)));
    const st = stage === "random" ? randomStage().id : stage;
    // the input delay: as low as the connection allows (1 frame on the same router / local network)
    const lan = l.mode === "direct" && l.rtt < 15;
    const m: Start = { t: "start", p1: mine.fighter, p2: theirs.fighter, stage: st, delay: lan ? 1 : Math.max(2, delay), in: 1200, rounds: toss ? 1 : undefined };
    l.send(m);
    setStart(m);
  }, [mine, theirs, stage, start]);

  const l = link.current;
  if (start && l) {
    return <OnlineFight key={JSON.stringify(start)} audio={audio} link={l} start={start} name={name} toss={toss}
      onRematch={() => { setStart(null); setMine((p) => ({ ...p, ready: false })); setTheirs((t) => (t ? { ...t, ready: false } : t)); }}
      onLeave={onLeave} />;
  }

  const share = code ? `${location.origin}${page("/fight")}?room=${code}` : "";
  // a toss fight where both fighters opened the same team's link: the results would be nonsense, so stop here
  if (toss && l?.opponent && l.opponent.name === toss.team) {
    return (
      <div className="ww-select">
        <h2>Toss fight</h2>
        <p className="ww-toss-banner">You both opened <b>{toss.team}</b>'s link</p>
        <p className="ww-status">Each team needs its own link. The {toss.other} fighter should open <b>{toss.other}</b>'s link from the crew (draft page → Toss fight).</p>
        <button className="ww-btn" onClick={onLeave}>Leave</button>
      </div>
    );
  }
  if (l?.opponent && !l.full) {
    return (
      <FighterSelect title={toss ? `Toss fight · ${toss.team} vs ${toss.other}` : "Select your fighter"}
        p1={mine.fighter} p2={theirs?.fighter ?? null} p1Label={toss?.team ?? name} p2Label={l.opponent.name}
        p1Locked={mine.ready} p2Locked={!!theirs?.ready} active={mine.ready ? null : "p1"} p2Waiting={l.opponent.name}
        onHover={(id) => id !== "random" && setMine({ fighter: id, ready: false })}
        onPick={(id) => { const f = id === "random" ? ROSTER[Math.floor(Math.random() * ROSTER.length)] : id; setMine({ fighter: f, ready: true }); }}
        keyboard onCancel={() => setMine((p) => ({ ...p, ready: false }))}
        stage={stage} onStage={l.host ? setStage : undefined} stageLocked={!l.host || mine.ready}>
        {toss && <span className="ww-status">The winner chooses <b>host</b> (bans first, first civ) or <b>guest</b> (picks the first map).</span>}
        <Conn link={l} />
        <button className={`ww-btn ww-btn-big${mine.ready ? " ww-ready" : ""}`} disabled={l.mode === "connecting"} onClick={() => setMine((p) => ({ ...p, ready: !p.ready }))}>
          {l.mode === "connecting" ? "Connecting…" : mine.ready ? (theirs?.ready ? "Starting…" : "Ready! Waiting for them…") : "Ready"}
        </button>
        <span className="ww-hint">{theirs?.ready ? `${l.opponent.name} is ready.` : `${l.opponent.name} is choosing.`}{!l.host ? " The host picks the stage." : ""}</span>
        <button className="ww-btn" onClick={onLeave}>Leave</button>
      </FighterSelect>
    );
  }
  return (
    <div className="ww-select">
      <h2>{toss ? "Toss fight" : code ? `Room ${code}` : "Match found"}</h2>
      {toss && <p className="ww-toss-banner">You fight for <b>{toss.team}</b> vs {toss.other}</p>}
      {toss && <p className="ww-status">The winner chooses to be the <b>host</b> (bans first, first civ) or the <b>guest</b> (picks the first map).</p>}
      {l?.full && <p className="ww-status">This room already has two players.</p>}
      {left && <p className="ww-status">Your opponent left.</p>}
      {!l?.opponent ? (
        <div className="ww-modes">
          <p className="ww-status">Waiting for your opponent to join…</p>
          {code && (
            <div className="ww-share">
              <span>Send them this link, or the code <b>{code}</b>:</span>
              <input readOnly value={share} onFocus={(e) => e.currentTarget.select()} />
              <button className="ww-btn" onClick={() => navigator.clipboard?.writeText(share)}>Copy link</button>
            </div>
          )}
        </div>
      ) : (
        null
      )}
      <button className="ww-btn" onClick={onLeave}>Leave</button>
    </div>
  );
}

function Conn({ link }: { link: Link }) {
  const ms = Math.round(link.rtt);
  const label = link.mode === "direct" ? "direct" : link.mode === "relay" ? "relay" : "connecting";
  return <span className={`ww-conn ${ms < 90 ? "good" : ms < 180 ? "ok" : "bad"}`}>{ms} ms · {label}</span>;
}

// The fight, over rollback netcode.
/** A toss fight's fighter: their link's token and which team they fight for. */
export interface TossCtx { token: string; side: "a" | "b"; team?: string; other?: string }

function OnlineFight({ audio, link, start, name, onRematch, onLeave, toss }: { audio: FightAudio; link: Link; start: Start; name: string; onRematch: () => void; onLeave: () => void; toss?: TossCtx }) {
  const [tossWon, setTossWon] = useState<boolean | null>(null);
  const [ticket, setTicket] = useState<TossTicket | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [over, setOver] = useState(false);
  const [gone, setGone] = useState(false);
  // the VS screen while the match counts in (online the game doesn't wait for it: both sides start together)
  const [vs, setVs] = useState(true);
  // the move list and settings: online the match can't pause, so this sits over the fight while it keeps going
  const [menu, setMenu] = useState(false);
  useEffect(() => { const t = setTimeout(() => setVs(false), 2400); return () => clearTimeout(t); }, []);
  const [wantRematch, setWantRematch] = useState<{ me: boolean; them: boolean }>({ me: false, them: false });
  const [info, setInfo] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [subs] = useState(() => localStorage.getItem("ww-subs") !== "off");
  const controls = useRef(new Controls());

  useEffect(() => {
    const me: 0 | 1 = link.host ? 0 : 1;
    const ses = new RollbackSession(start.p1 as FighterId, start.p2 as FighterId, me, start.delay, start.rounds);
    if (import.meta.env.DEV) (window as unknown as { __wwo: RollbackSession }).__wwo = ses; // for testing
    const names: [string, string] = link.host ? [name, link.opponent?.name ?? "Opponent"] : [link.opponent?.name ?? "Opponent", name];
    // the host feeds spectators (the stream's watch view) every frame's final inputs
    const feed = link.host ? new WatchFeed(link.room, { p1: start.p1, p2: start.p2, stage: start.stage, names, rounds: start.rounds, id: Math.floor(performance.timeOrigin + performance.now()) }, () => ses.history) : null;
    let fedAt = 0;
    const st = stageById(start.stage);
    audio.setStageLoops(st.loops);
    const view = newView(BASE, names, subs, st);
    const c = controls.current;
    c.attach();
    link.onInput = (m) => { ses.addRemote(m.f, m.b, m.cf, m.a); ses.compareCheck(m.ck); };
    // nobody sends inputs while waiting in the room: the clocks start now, or a long wait would look like a disconnect
    link.lastInput = link.lastHeard = Date.now();
    link.onCtl = (m) => {
      if (m.t === "bye" && !(toss && ended)) setGone(true);
      if (m.t === "rematch") setWantRematch((w) => ({ ...w, them: true }));
    };
    const ctx = canvas.current!.getContext("2d")!;
    // start together: the host waits the full lead time, the guest a little less (the message took half the lag)
    const t0 = performance.now() + (link.host ? start.in : Math.max(0, start.in - link.rtt / 2));
    let raf = 0, last = 0, acc = 0, ended = false, skip = 0, lastInfo = 0, lastSent = -1, resend = 0, stalledSince = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (now < t0) { draw(ctx, ses.state, view); return; }
      if (!last) last = now;
      acc += Math.min(250, now - last);
      last = now;
      const rttFrames = link.rtt / (1000 / FPS);
      while (acc >= 1000 / FPS) {
        acc -= 1000 / FPS;
        // too far ahead of the opponent: wait for their inputs (or ease off a frame to stay in step). While waiting,
        // keep resending ours: if both sides wait at once and the last packets were lost, neither would ever move again
        if (!ses.canAdvance()) {
          if (lastSent >= 0 && ++resend % 3 === 0) link.sendInput({ t: "i", f: lastSent, b: ses.recentLocal(lastSent), cf: ses.frame, a: ses.confirmed });
          if (!stalledSince) stalledSince = now;
          continue;
        }
        stalledSince = 0;
        if (ses.advantage(rttFrames) > 2 && ++skip % 6 === 0) continue;
        const f = ses.addLocal(c.read(0));
        lastSent = f;
        link.sendInput({ t: "i", f, b: ses.recentLocal(f), cf: ses.frame, ck: ses.latestCheck(), a: ses.confirmed });
        const events = ses.advance();
        const s = ses.state;
        for (const e of events) {
          audio.handle(e, s);
          if (e.kind === "round") audio.announce(s.roundsToWin === 1 || (s.p[0].wins === s.roundsToWin - 1 && s.p[1].wins === s.roundsToWin - 1) ? "round-final" : s.round === 1 ? "round-1" : "round-2");
          if (e.kind === "fight") audio.announce("laro");
          if (e.kind === "ko") { audio.announce(e.who === undefined ? "time" : "ko"); audio.crowd("roar"); }
          if (e.kind === "hit" && e.big) audio.crowd(Math.random() < 0.5 ? "cheer" : "ooh");
          if (e.kind === "flash") audio.crowd("ooh");
        }
        { const rw = s.roundWinner; if (s.phase === "roundEnd" && s.phaseT === 20 && (rw === 0 || rw === 1) && s.p[rw].hp >= MAX_HP) audio.announce("perfect"); }
        if (s.phase === "matchEnd" && s.phaseT === 2) { audio.announce(`win-${s.p[s.matchWinner!].def}`); audio.victory(s.p[s.matchWinner!].def); }
        absorb(view, s, events, audio.length);
        if (s.phase === "matchEnd" && s.phaseT > 120 && !ended) {
          ended = true; setOver(true);
          // a toss fight: tell the draft who won (both fighters report; the first report counts)
          if (toss && s.matchWinner !== null && s.matchWinner !== undefined) {
            const won = s.matchWinner === me;
            const side = won ? toss.side : toss.side === "a" ? "b" : "a";
            void reportWinner(toss.token, side).then((t) => t && setTicket(t));
            setTossWon(won);
          }
        }
      }
      if (feed && now - fedAt > 100) { fedAt = now; feed.tick(); }
      draw(ctx, ses.state, view);
      if (now - lastInfo > 500) {
        lastInfo = now;
        setInfo(`${Math.round(link.rtt)} ms · ${link.mode}${ses.desync !== null ? " · out of sync!" : ""}`);
        // their inputs stopped: say so after a second, give up after 15 (or if even their pings stop)
        setWaiting(!!stalledSince && now - stalledSince > 1000);
        // only while the game is actually stuck waiting for them: a running game means they're still there
        if (!ended && stalledSince && (Date.now() - link.lastInput > 15000 || Date.now() - link.lastHeard > 8000)) setGone(true);
      }
    };
    raf = requestAnimationFrame(loop);
    audio.startLoops();
    audio.scene("fight");
    return () => { cancelAnimationFrame(raf); c.detach(); audio.stopLoops(); audio.scene("menu"); link.onInput = () => {}; feed?.close(); };
  }, [audio, link, start, name, subs]); // eslint-disable-line react-hooks/exhaustive-deps

  // both asked for a rematch: back to the room to pick again (the host starts it)
  useEffect(() => { if (wantRematch.me && wantRematch.them) onRematch(); }, [wantRematch, onRematch]);

  return (
    <div className="ww-arena">
      <canvas ref={canvas} width={W} height={H} className="ww-canvas" />
      <div className="ww-topbar">
        <span className="ww-conn-pill">{info}</span>
        <LandscapeButton />
        <button className="ww-icon" onClick={() => setMenu((m) => !m)} title="Move list and settings (the match keeps going)">☰</button>
      </div>
      {menu && <div className="ww-pause ww-pause-live"><Settings audio={audio} fighter={(link.host ? start.p1 : start.p2) as FighterId} onClose={() => setMenu(false)} /></div>}
      <Touch controls={controls.current} />
      {vs && <VsScreen p1={start.p1 as FighterId} p2={start.p2 as FighterId} onSkip={() => setVs(false)} />}
      {waiting && !over && !gone && <div className="ww-waiting">Waiting for your opponent…</div>}
      {(over || gone) && (
        <div className="ww-pause">
          <h2>{toss && tossWon !== null ? (tossWon ? "You won the toss fight!" : "You lost the toss fight") : gone ? "Opponent left" : "Match over"}</h2>
          {toss && tossWon !== null && <TossChoice toss={toss} won={!!tossWon} ticket={ticket} onTicket={setTicket} />}
          {!gone && !toss && (
            <button className="ww-btn ww-btn-big" disabled={wantRematch.me} onClick={() => { setWantRematch((w) => ({ ...w, me: true })); link.send({ t: "rematch" }); }}>
              {wantRematch.me ? (wantRematch.them ? "Starting…" : "Waiting for them…") : wantRematch.them ? "They want a rematch! Accept" : "Rematch"}
            </button>
          )}
          <button className="ww-btn" onClick={onLeave}>Leave</button>
        </div>
      )}
    </div>
  );
}

/** Once the toss is settled: a button to the set's map draft as soon as the crew start it. */
function GoToDraft({ ticket }: { ticket: TossTicket }) {
  const [url, setUrl] = useState<string | null>(null);
  // on a cabin's Action screen the screen itself switches to the draft (as the captain): no jump from here
  const inCabin = new URLSearchParams(location.search).get("cabin") === "1";
  useEffect(() => {
    let alive = true;
    const look = () => void tossDraftLink(ticket).then((u) => { if (alive && u) setUrl(u); });
    look();
    const t = window.setInterval(look, 3000);
    return () => { alive = false; window.clearInterval(t); };
  }, [ticket]);
  // the draft exists: off to it (the button is there if the browser blocks the jump)
  useEffect(() => { if (url && !inCabin) { const t = window.setTimeout(() => location.assign(url), 1500); return () => window.clearTimeout(t); } }, [url, inCabin]);
  if (inCabin) return <p className="ww-status">{url ? "The map draft is starting: this screen switches to it now." : "This screen switches to the map draft as soon as the crew start it."}</p>;
  return url
    ? <><p className="ww-status">The map draft is ready: taking you there to watch. Your captain drafts on your cabin's Action screen.</p><a className="ww-btn ww-btn-big" href={url}>Watch the map draft</a></>
    : <p className="ww-hint">Waiting for the map draft to start… you'll be taken there automatically.</p>;
}

/** After a toss fight: the winner chooses host or guest; the loser sees what they chose. */
function TossChoice({ toss, won, ticket, onTicket }: { toss: TossCtx; won: boolean; ticket: TossTicket | null; onTicket: (t: TossTicket) => void }) {
  const [err, setErr] = useState<string | null>(null);
  // keep up with the result (the other side chooses, or the crew settle it)
  useEffect(() => {
    const t = window.setInterval(() => void getTicket(toss.token).then((x) => x && onTicket(x)), 2500);
    return () => window.clearInterval(t);
  }, [toss.token, onTicket]);
  const mine = toss.side === "a" ? ticket?.team_a : ticket?.team_b;
  const winner = ticket?.winner ? (ticket.winner === "a" ? ticket.team_a : ticket.team_b) : null;
  if (ticket?.status === "chosen") {
    const winnerHosts = ticket.choice === "host";
    const host = winnerHosts ? winner : winner === ticket.team_a ? ticket.team_b : ticket.team_a;
    return (
      <div className="ww-modes">
        <p className="ww-status"><b>{winner}</b> chose to be the <b>{ticket.choice}</b>: {host} hosts the draft{host === mine ? " (that's you)" : ""}.</p>
        <GoToDraft ticket={ticket} />
      </div>
    );
  }
  if (ticket?.disputed) return <p className="ww-status">The two games reported different winners, so the crew will settle it. Tell them who won.</p>;
  if (!won) return <p className="ww-status">{winner ?? "They"} won and is choosing host or guest…</p>;
  const pick = async (c: "host" | "guest") => { try { onTicket(await chooseSide(toss.token, c)); } catch (e) { setErr((e as Error).message); } };
  return (
    <div className="ww-modes">
      <p className="ww-status">Choose your side for the draft:</p>
      <button className="ww-btn ww-btn-big" onClick={() => pick("host")}>Host: ban first, pick the first civ</button>
      <button className="ww-btn ww-btn-big" onClick={() => pick("guest")}>Guest: pick the first map</button>
      {err && <p className="ww-status">{err}</p>}
    </div>
  );
}

/** /fight?toss=<token>: a team's fighter in a toss fight goes straight into its room. */
export function TossEntry({ audio, token, onExit }: { audio: FightAudio; token: string; onExit: () => void }) {
  const [t, setT] = useState<TossTicket | null | "missing">(null);
  useEffect(() => { void getTicket(token).then((x) => setT(x ?? "missing")); }, [token]);
  if (t === null) return <div className="ww-select"><p className="ww-status">Opening the toss fight…</p></div>;
  if (t === "missing" || t.status === "void") return <div className="ww-select"><h2>Toss fight</h2><p className="ww-status">This link isn't valid any more. Ask the crew for a new one.</p><button className="ww-btn" onClick={onExit}>Main menu</button></div>;
  const team = t.side === "a" ? t.team_a : t.team_b, other = t.side === "a" ? t.team_b : t.team_a;
  if (t.status !== "waiting") return <div className="ww-select"><h2>Toss fight</h2><p className="ww-status">This toss fight is over: {(t.winner === "a" ? t.team_a : t.team_b)} won{t.choice ? ` and chose ${t.choice}` : ""}.</p>{t.status === "chosen" && <GoToDraft ticket={t} />}<button className="ww-btn" onClick={onExit}>Main menu</button></div>;
  return (
    <Room audio={audio} roomId={t.room} name={team} onLeave={onExit} toss={{ token, side: t.side, team, other }} />
  );
}
