import { AnimatePresence, motion } from "motion/react";
import { swapSeat, teamInCabin, useCabinSwap } from "../../lib/cabinSwap";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { installPaper } from "../../components/Paper";
import { useHubState } from "../../lib/state";
import { LahoreStage, sceneParam, type LahoreScene } from "./Lahore";
import { TeamCrest } from "../../lib/teamLogos";
import { StingerFrame, useStingerClock } from "./Stinger";
import { useLook, V2, VideoBg } from "./Look";
import { PlayerCardLayer } from "./PlayerCardLayer";
import { useSeats } from "../../lib/seats";
import "./overlays.css";

installPaper();

/** Aged dark paper, gold skyline, corner pieces and faint flourishes: the branded full-stage background. */
export function BrandStage({ corners = true, skyline = true }: { corners?: boolean; skyline?: boolean }) {
  return (
    <>
      <div className="ov-paper" />
      <span className="ov-flourish" style={{ top: 120, left: 120, width: 520, transform: "rotate(-6deg)", ["--m" as any]: "url(/brand/flourish-gold-1.svg)" }} />
      <span className="ov-flourish" style={{ top: 160, right: 110, width: 460, transform: "rotate(5deg)", ["--m" as any]: "url(/brand/flourish-gold-4.svg)" }} />
      <span className="ov-flourish" style={{ bottom: 330, left: 220, width: 380, transform: "rotate(3deg)", ["--m" as any]: "url(/brand/flourish-gold-6.svg)" }} />
      <span className="ov-flourish" style={{ bottom: 360, right: 240, width: 400, transform: "rotate(-4deg)", ["--m" as any]: "url(/brand/flourish-gold-2.svg)" }} />
      {skyline && <span className="ov-skyline" />}
      {corners && (["tl", "tr", "bl", "br"] as const).map((k) => (
        <img key={k} className={`ov-corner ${k}`} src={`/brand/corner-${({ tl: "top-left", tr: "top-right", bl: "bottom-left", br: "bottom-right" } as const)[k]}.svg`} alt="" />
      ))}
    </>
  );
}

// All overlays render on a transparent 1920x1080 stage and scale to the
// browser source size, so they look the same at 720p or 1440p canvases.
export function Stage({ children, solid }: { children: React.ReactNode; solid?: boolean }) {
  const [fit, setFit] = useState({ scale: 1, x: 0, y: 0 });
  useEffect(() => {
    const fit = () => {
      const scale = Math.min(innerWidth / 1920, innerHeight / 1080);
      setFit({ scale, x: (innerWidth - 1920 * scale) / 2, y: (innerHeight - 1080 * scale) / 2 });
    };
    fit();
    addEventListener("resize", fit);
    return () => removeEventListener("resize", fit);
  }, []);
  return (
    <div className={`ov-root${solid ? " ov-solid" : ""}`}>
      <div className="ov-stage" style={{ transform: `translate(${fit.x}px, ${fit.y}px) scale(${fit.scale})` }}>
        {children}
      </div>
    </div>
  );
}

/**
 * One line of text that shrinks its font size (down to `min` px) until it fits its box, instead of
 * being cut off with dots. Re-fits when the text changes and once the fonts have loaded.
 */
/** One line of text that gets smaller (max -> min px) until it fits its box's width. */
export function FitText({ text, className, max, min }: { text: string; className: string; max: number; min: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [size, setSize] = useState(max);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      let px = max;
      el.style.fontSize = px + "px";
      while (px > min && el.scrollWidth > el.clientWidth + 0.5) { px -= 0.5; el.style.fontSize = px + "px"; }
      setSize(px);
    };
    fit();
    document.fonts?.ready.then(fit).catch(() => {});
  }, [text, max, min]);
  return <span ref={ref} className={className} style={{ fontSize: size }}>{text}</span>;
}

export function ScoreboardOverlay() {
  const { state } = useHubState();
  // ?a=…&b=… previews other team names without touching the live scoreboard
  const q = new URLSearchParams(location.search);
  const s = { ...state.scoreboard, teamA: q.get("a") ?? state.scoreboard.teamA, teamB: q.get("b") ?? state.scoreboard.teamB };
  const [stamp, setStamp] = useState<{ team: "a" | "b"; key: number } | null>(null);
  const prev = useRef<{ a: number; b: number } | null>(null);
  useEffect(() => {
    const p = prev.current;
    prev.current = { a: s.scoreA, b: s.scoreB };
    if (!p) return;
    const team = s.scoreA > p.a ? "a" : s.scoreB > p.b ? "b" : null;
    if (!team) return;
    setStamp({ team, key: Date.now() });
    const t = setTimeout(() => setStamp(null), 3200);
    return () => clearTimeout(t);
  }, [s.scoreA, s.scoreB]);
  const wins = Math.ceil(s.bestOf / 2);
  const pips = (score: number, color: string) =>
    Array.from({ length: wins }, (_, i) => (
      <span key={i} className="ov-pip" style={i < score ? { background: color, borderColor: "var(--gold-hi)" } : undefined} />
    ));
  return (
    <Stage>
      <div className={`ov-score ${s.visible ? "in" : "out"}`}>
        <div className="ov-team a" style={{ ["--c" as any]: s.colorA }}>
          <TeamCrest name={s.teamA} className="ov-team-crest" />
          <FitText className="ov-team-name" text={s.teamA} max={28} min={15} />
          <span className="ov-pips">{pips(s.scoreA, s.colorA)}</span>
          <span className="ov-team-score">{s.scoreA}</span>
        </div>
        <div className="ov-mid">
          <div className="ov-mid-in">
            <img className="ov-mid-crest" src="/brand/logo-icon-192.webp" alt="" />
            <FitText className="ov-sub" text={[s.title.trim(), `Bo${s.bestOf}`].filter(Boolean).join(" · ")} max={15} min={9} />
          </div>
        </div>
        <div className="ov-team b" style={{ ["--c" as any]: s.colorB }}>
          <span className="ov-team-score">{s.scoreB}</span>
          <span className="ov-pips">{pips(s.scoreB, s.colorB)}</span>
          <FitText className="ov-team-name" text={s.teamB} max={28} min={15} />
          <TeamCrest name={s.teamB} className="ov-team-crest" />
        </div>
      </div>
      <AnimatePresence>
        {stamp && s.visible && (
          <motion.img
            key={stamp.key} className={`ov-seal ${stamp.team}`} src="/brand/victory-seal.svg" alt=""
            initial={{ opacity: 0, scale: 2.6, rotate: -28 }}
            animate={{ opacity: 1, scale: 1, rotate: stamp.team === "a" ? -10 : 10 }}
            exit={{ opacity: 0, scale: 0.8, transition: { duration: 0.4 } }}
            transition={{ type: "spring", stiffness: 420, damping: 18 }}
          />
        )}
      </AnimatePresence>
    </Stage>
  );
}

/** The lower third is on screen ("hides after N s" is checked here, so it goes on time even if nobody has the dashboard open). */
function useLowerThirdOn(l: { visible: boolean; until: number | null }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!l.visible || !l.until) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [l.visible, l.until]);
  return l.visible && (!l.until || now < l.until);
}

export function LowerThirdOverlay() {
  const { state } = useHubState();
  const l = state.lowerThird;
  // a player card takes the lower third's place while it's up
  // ?card=Name previews one (Overlay gallery, checks)
  const preview = new URLSearchParams(location.search).get("card");
  const card = preview ? { name: preview, until: null, at: 1 } : state.show.playerCard;
  const cardOn = !!card && (!card.until || Date.now() < card.until);
  const on = useLowerThirdOn(l) && !cardOn;
  return (
    <Stage>
      <PlayerCardLayer card={card} />
      <div className={`ov-lt ${on ? "in" : "out"}`}>
        <img className="ov-lt-crest" src="/brand/logo-icon-192.webp" alt="" />
        <div className="ov-lt-body">
          <div className="ov-lt-title">{l.title}</div>
          {l.subtitle && <div className="ov-lt-sub">{l.subtitle}</div>}
        </div>
      </div>
    </Stage>
  );
}

export function CastersOverlay() {
  const { state } = useHubState();
  const c = state.casters;
  // the names share the bottom of the screen with the lower third: they step down while it's up
  const lt = useLowerThirdOn(state.lowerThird);
  return (
    <Stage>
      <div className={`ov-casters ${c.visible && !lt ? "in" : "out"}`}>
        {c.names.filter(Boolean).map((n, i) => (
          <div key={i} className="ov-caster">
            <span className="ov-caster-mic" aria-hidden="true" />
            <span>{n}</span>
          </div>
        ))}
      </div>
    </Stage>
  );
}

const SCREEN_TEXT = {
  starting: { kicker: "Starting soon", fallback: "League of Shaheens VI" },
  brb: { kicker: "Short break", fallback: "Be right back" },
  ending: { kicker: "Thanks for watching", fallback: "See you next time" },
};
// each screen gets its own Lahore scene behind it
const SCREEN_SCENE: Record<keyof typeof SCREEN_TEXT, LahoreScene> = { starting: "road", brb: "oldcity", ending: "fort" };
// v2: a video loop per screen
const SCREEN_VIDEO: Record<keyof typeof SCREEN_TEXT, string> = { starting: V2.gate, brb: V2.badshahi, ending: V2.feather };

export function ScreenOverlay() {
  const { state } = useHubState();
  const mode = (new URLSearchParams(location.search).get("mode") ?? "starting") as keyof typeof SCREEN_TEXT;
  const text = SCREEN_TEXT[mode] ?? SCREEN_TEXT.starting;
  const look = useLook(state);
  const cd = state.countdown;
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);
  const left = cd.endsAt && mode !== "ending" ? Math.max(0, cd.endsAt - now) : null;
  const mmss = left === null ? null : `${Math.floor(left / 60000)}:${String(Math.floor((left % 60000) / 1000)).padStart(2, "0")}`;
  return (
    <Stage solid>
      {look === "v2" ? <VideoBg src={SCREEN_VIDEO[mode] ?? V2.gate} dim={0.15} /> : <LahoreStage scene={sceneParam(SCREEN_SCENE[mode] ?? "road")} />}
      <div className="ov-screen-scrim" />
      {/* art on the left: the logo framed in the ivory Mughal arch, or the Badshahi card while on a break */}
      {mode === "brb" && look === "v1" ? (
        <motion.img className="ov-screen-card" src="/brand/lahore/mosque-card.webp" alt=""
          initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: [0, -8, 0] }}
          transition={{ opacity: { duration: 0.9 }, y: { duration: 8, repeat: Infinity, ease: "easeInOut" } }} />
      ) : (
        <motion.div className="ov-screen-arch" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 1 }}>
          <img className="ov-screen-arch-frame" src="/brand/lahore/arch-ivory.webp" alt="" />
          <motion.img
            className="ov-screen-logo" src="/brand/logo-full.svg" alt="League of Shaheens VI"
            initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, scale: [1, 1.025, 1], y: 0 }}
            transition={{ opacity: { duration: 0.8, delay: 0.3 }, y: { duration: 0.8, delay: 0.3 }, scale: { duration: 6, repeat: Infinity, ease: "easeInOut" } }}
          />
        </motion.div>
      )}
      <div className="ov-screen">
        <div className="ov-screen-kicker">{text.kicker}</div>
        <div className="ov-screen-title">{mode === "starting" ? cd.title || text.fallback : text.fallback}</div>
        <div className="ov-screen-rule" />
        {mmss && <div className="ov-screen-timer">{left === 0 ? "Any moment now" : mmss}</div>}
        {/* the countdown line is about the next match: not for the closing screen */}
        {mode !== "ending" && cd.subtitle && <div className="ov-screen-sub">{cd.subtitle}</div>}
      </div>
      <div className="ov-screen-place">Lahore, Pakistan · Age of Empires Pakistan</div>
    </Stage>
  );
}

/** Stand-in for a camera or the game feed: obviously live (clock + sweep) so switching is easy to see. */
export function Placeholder() {
  const q = new URLSearchParams(location.search);
  const label = q.get("label") ?? "Camera";
  const hint = q.get("hint");
  const color = q.get("color") ?? "#334155";
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 100);
    return () => clearInterval(t);
  }, []);
  return (
    <Stage solid>
      <div className="ph" style={{ ["--c" as any]: color }}>
        <div className="ph-sweep" />
        <div className="ph-label">{label}</div>
        <div className="ph-clock">{now.toLocaleTimeString([], { hour12: false })}.{Math.floor(now.getMilliseconds() / 100)}</div>
        <div className="ph-hint">{hint ?? "Test camera · switch to VDO.Ninja in the hub’s Setup tab"}</div>
      </div>
    </Stage>
  );
}

/** Branded background behind layouts with framed cameras (Casters + Teams, Wall View). */
export function BackdropOverlay() {
  const { state } = useHubState();
  // no corner pieces here: the camera frames on top of it wear them, and doubled up they clash
  return (
    <Stage solid>
      {useLook(state) === "v2" ? <VideoBg src={V2.beams} dim={0.4} /> : <BrandStage corners={false} />}
      <img className="ov-backdrop-crest" src="/brand/logo-icon.svg" alt="" />
    </Stage>
  );
}

/** "Listening to Team X" badge, shown on the scenes that carry that team's comms. */
export function CommsOverlay() {
  const { state } = useHubState();
  const team = new URLSearchParams(location.search).get("team") === "B" ? "B" : "A";
  const s = state.scoreboard;
  const name = team === "A" ? s.teamA : s.teamB;
  const color = team === "A" ? s.colorA : s.colorB;
  return (
    <Stage>
      <div className="ov-comms" style={{ ["--c" as any]: color }}>
        <span className="ov-comms-eq" aria-hidden="true"><i /><i /><i /><i /></span>
        <span className="ov-comms-label">Team comms</span>
        <span className="ov-comms-team">{name}</span>
      </div>
    </Stage>
  );
}


/**
 * Frame drawn over a camera inside its framed group scene. It's laid out on the
 * full 1920x1080 stage but shown scaled down (a PiP is ~25-50% size), so lines
 * and text are drawn heavy to still read at small sizes.
 */
export function FrameOverlay() {
  const q = new URLSearchParams(location.search);
  if (q.get("wide")) return <WideFrame />;
  if (q.get("wall")) return <WallSeam />;
  if (q.get("side") === "A" || q.get("side") === "B" || q.get("thin")) return <SideFrame />;
  return q.get("seat") ? <SeatFrame seat={q.get("seat")!.toUpperCase()} /> : <CamFrame />;
}

/**
 * A team's small camera along the bottom of the game scenes (?side=A): just the thin gold line round it, no
 * team name. It's shown at an eighth of the screen, so a name would eat the little room the picture has
 * (and the camera's side of the screen already says whose it is).
 */
function SideFrame() {
  return (
    <Stage>
      <div className="fr fr-seat"><div className="fr-seat-line" /></div>
    </Stage>
  );
}

/**
 * The frame round the two wall cams side by side (?wide=1, the Wall slot, Wall View): the picture is 32:9, so it
 * fills a band through the middle of its 16:9 spot. A double gold edge with a soft shade inside, and the LOS6
 * corner pieces on the band's corners.
 */
function WideFrame() {
  return (
    <Stage>
      <div className="fr fr-wide">
        <div className="fr-wide-edge" />
        {(["tl", "tr", "bl", "br"] as const).map((k) => (
          <img key={k} className={`fr-corner fr-${k}`} src={`/brand/corner-${({ tl: "top-left", tr: "top-right", bl: "bottom-left", br: "bottom-right" } as const)[k]}.svg`} alt="" />
        ))}
      </div>
    </Stage>
  );
}

/**
 * Wall View's labels, round the wide picture of both cabins (the picture's band is x 38–1882, y 281–799): a small
 * "Live from the cabins" title, each team's crest and name above its own side, the LOS6 mark on the join, and the
 * series score below. Open and clean: text and crests on the backdrop, no boxes.
 */
/**
 * The event's music (LOS6 Music, lib/music.ts): plays ?src= (the LOS6 trailer's music) on a seamless loop, nothing
 * to see. Through the Web Audio API (fetched, decoded, looped), which OBS's browser plays by itself; an <audio>
 * element can be held back there. If the sound can't start yet, it keeps trying.
 */
export function MusicOverlay() {
  const src = new URLSearchParams(location.search).get("src") ?? "";
  useEffect(() => {
    if (!src) return;
    let alive = true, ctx: AudioContext | null = null, node: AudioBufferSourceNode | null = null;
    const start = async () => {
      try {
        ctx = new AudioContext();
        const buf = await ctx.decodeAudioData(await (await fetch(src)).arrayBuffer());
        if (!alive) return;
        node = ctx.createBufferSource();
        node.buffer = buf;
        node.loop = true;
        node.connect(ctx.destination);
        node.start();
      } catch { if (alive) setTimeout(start, 5000); } // offline or not served yet: try again
    };
    void start();
    // a browser that suspends sound until it's allowed: keep asking
    const t = setInterval(() => { if (ctx?.state === "suspended") ctx.resume().catch(() => {}); }, 2000);
    return () => { alive = false; clearInterval(t); try { node?.stop(); } catch { /* not started */ } ctx?.close().catch(() => {}); };
  }, [src]);
  return <></>;
}

export function WallViewOverlay() {
  const { state } = useHubState();
  const s = state.scoreboard;
  const side = (t: "A" | "B") => {
    const name = t === "A" ? s.teamA : s.teamB;
    return (
      <div className={`wv-team ${t === "A" ? "is-a" : "is-b"}`} style={{ ["--c" as any]: t === "A" ? s.colorA : s.colorB }}>
        <TeamCrest name={name} className="wv-crest" />
        <div className="wv-who"><small>Cabin {t}</small><FitText text={name} className="wv-name" max={58} min={30} /></div>
      </div>
    );
  };
  return (
    <Stage>
      <div className="wv">
        <div className="wv-kicker"><i />Live from the cabins<i /></div>
        {side("A")}
        {side("B")}
        <img className="wv-mark" src="/brand/logo-icon.svg" alt="" />
        <div className="wv-score">
          <b>{s.scoreA}</b>
          <span><small>{s.title}</small>Best of {s.bestOf}</span>
          <b>{s.scoreB}</b>
        </div>
      </div>
    </Stage>
  );
}

/**
 * The frame round the joined wall cams (?wall=1, the Wall slot): one frame round the one picture, and each
 * team's name low on its own side (the picture is big enough here). The join itself is soft (MockCam.tsx).
 */
function WallSeam() {
  const { state } = useHubState();
  const s = state.scoreboard;
  return (
    <Stage>
      <div className="fr fr-wall">
        <div className="fr-border" />
        {(["tl", "tr", "bl", "br"] as const).map((k) => (
          <img key={k} className={`fr-corner fr-${k}`} src={`/brand/corner-${({ tl: "top-left", tr: "top-right", bl: "bottom-left", br: "bottom-right" } as const)[k]}.svg`} alt="" />
        ))}
        {(["A", "B"] as const).map((t) => {
          const name = t === "A" ? s.teamA : s.teamB;
          return name ? (
            <div key={t} className={`fr-wall-name ${t === "A" ? "is-a" : "is-b"}`} style={{ ["--c" as any]: t === "A" ? s.colorA : s.colorB }}>
              <i /><FitText text={name} className="fr-wall-text" max={64} min={36} />
            </div>
          ) : null;
        })}
      </div>
    </Stage>
  );
}

/**
 * A player webcam's frame in the player-cam strip (?seat=A1): the player sitting there, from the
 * line-up (lib/seats.ts). Shown at about an eighth of full size, so everything is drawn huge and plain:
 * a thin gold line round the picture, a dark fade along the bottom with the name.
 */
function SeatFrame({ seat }: { seat: string }) {
  const { seats } = useSeats();
  const s = seats.find((x) => x.seat === seat);
  return (
    <Stage>
      <div className="fr fr-seat" style={{ ["--c" as any]: s?.color ?? "#8e1b1b" }}>
        <div className="fr-seat-line" />
        {s?.name && <div className="fr-seat-name"><i /><FitText text={s.name} className="fr-seat-text" max={200} min={120} /></div>}
      </div>
    </Stage>
  );
}

function CamFrame() {
  const { state } = useHubState();
  const q = new URLSearchParams(location.search);
  const team = q.get("team");
  const s = state.scoreboard;
  const color = team === "A" ? s.colorA : team === "B" ? s.colorB : "#8e1b1b";
  const label = team === "A" ? s.teamA : team === "B" ? s.teamB : q.get("label");
  return (
    <Stage>
      <div className="fr" style={{ ["--c" as any]: color }}>
        <div className="fr-border" />
        {(["tl", "tr", "bl", "br"] as const).map((k) => (
          <img key={k} className={`fr-corner fr-${k}`} src={`/brand/corner-${({ tl: "top-left", tr: "top-right", bl: "bottom-left", br: "bottom-right" } as const)[k]}.svg`} alt="" />
        ))}
        {/* a long team name gets smaller rather than running into the corner pieces */}
        {label && <div className="fr-tab"><span className="fr-tab-bar" /><FitText text={label} className="fr-tab-text" max={84} min={44} /></div>}
      </div>
    </Stage>
  );
}


/**
 * The name on a single-camera scene ("Cam · …", lib/setup.ts): bottom centre, in the casters' name plate style, sliding
 * in each time the scene goes on air. Says who or what you're looking at: a seat's player (from the line-up) with their
 * team, a cabin's team, the casters' names, the crowd. ?cam= the camera's id, ?seat=, ?room=, ?name= its name.
 * Steps down while the lower third is up (they share the bottom of the screen), like the casters' names.
 */
export function CamLabelOverlay() {
  const { state } = useHubState();
  const { seats } = useSeats();
  const swapped = useCabinSwap(); // teams in swapped cabins: this camera shows the other team
  const q = new URLSearchParams(location.search);
  const id = q.get("cam") ?? "", seat = swapSeat((q.get("seat") ?? "").toUpperCase(), swapped), room = q.get("room") ?? "", camName = q.get("name") ?? "";
  const s = state.scoreboard;
  const lt = useLowerThirdOn(state.lowerThird);
  const [onAir, setOnAir] = useState(0);
  useEffect(() => {
    const on = (e: Event) => (e as CustomEvent<{ active: boolean }>).detail?.active && setOnAir(Date.now());
    addEventListener("obsSourceActiveChanged", on);
    return () => removeEventListener("obsSourceActiveChanged", on);
  }, []);
  const cabin = /Cabin ([AB])/.exec(room)?.[1] as "A" | "B" | undefined;
  const team = (c: "A" | "B") => { const t = teamInCabin(c, swapped); return { name: t === "A" ? s.teamA : s.teamB, color: t === "A" ? s.colorA : s.colorB }; };
  let kicker = "", title = "", color: string | null = null, mic = false;
  if (seat) {
    const x = seats.find((v) => v.seat === seat);
    title = x?.name || `Seat ${seat}`; kicker = x?.team || (cabin ? team(cabin).name : "") || `Cabin ${seat[0]}`; color = x?.color ?? (cabin ? team(cabin).color : null);
  } else if (id === "wall" || room === "Both cabins") {
    kicker = "Live from the cabins"; title = [s.teamA, s.teamB].filter(Boolean).join("  ·  ") || "Both cabins";
  } else if (cabin) {
    const t = team(cabin);
    title = t.name || `Cabin ${cabin}`; color = t.color;
    kicker = /back/i.test(id + camName) ? `Cabin ${cabin} · In the room` : `Cabin ${cabin}`;
  } else if (id === "casters" || /cast/i.test(room)) {
    title = state.casters.names.filter(Boolean).join("  &  ") || "The casters"; kicker = "On the desk"; mic = true;
  } else if (id === "crowd") { kicker = "Live"; title = "The crowd"; }
  else if (id === "roaming") { kicker = "Live"; title = "Around the venue"; }
  else if (id === "room3" || /room 3/i.test(room)) { kicker = "Room 3"; title = "Warm-up room"; }
  else { const parts = camName.split(" · "); title = parts[parts.length - 1] || camName; kicker = parts.length > 1 ? parts[0] : "Live"; }
  const ease = [0.22, 1, 0.36, 1] as const;
  return (
    <Stage>
      <div className={`ov-camlabel ${lt ? "out" : "in"}`}>
        <AnimatePresence mode="wait">
          <motion.div key={`${onAir}|${title}`} className="ov-camlabel-wrap"
            initial={{ opacity: 0, y: 40, scaleX: 0.6 }} animate={{ opacity: 1, y: 0, scaleX: 1, transition: { delay: 0.35, duration: 0.55, ease } }}
            exit={{ opacity: 0, y: 20, transition: { duration: 0.2 } }}>
          <div className="ov-caster ov-camlabel-plate" style={color ? { ["--c" as any]: color } : undefined}>
            {mic ? <span className="ov-caster-mic" aria-hidden="true" /> : color ? <i className="ov-camlabel-dot" /> : <span className="ov-camlabel-live" />}
            <span className="ov-camlabel-text">
              {kicker && <small>{kicker}</small>}
              <FitText text={title} className="ov-camlabel-title" max={40} min={26} />
            </span>
          </div>
          </motion.div>
        </AnimatePresence>
      </div>
    </Stage>
  );
}

/**
 * Badge over a highlight clip playing on the Replay scene: always top left (clear of the live corner,
 * top right), sliding in each time the scene goes on air. The corner gets a LIVE tag once OBS has
 * shrunk the live scene there (state.replay.pip, lib/replayPip.ts).
 */
export function ReplayOverlay() {
  const { state } = useHubState();
  const r = state.replay;
  const q = new URLSearchParams(location.search);
  const pip = !!r.pip || q.has("pip");
  // the badge comes in each time OBS puts this scene on air (and again for each new clip's title)
  const [onAir, setOnAir] = useState(0);
  useEffect(() => {
    const on = (e: Event) => (e as CustomEvent<{ active: boolean }>).detail?.active && setOnAir(Date.now());
    addEventListener("obsSourceActiveChanged", on);
    return () => removeEventListener("obsSourceActiveChanged", on);
  }, []);
  const ease = [0.22, 1, 0.36, 1] as const;
  return (
    <Stage>
      <AnimatePresence>
        {pip && !r.out && (
          <motion.div key="pip" className="rp-pip" exit={{ opacity: 0, transition: { duration: 0.15 } }}>
            <motion.span className="rp-pip-tag" initial={{ opacity: 0, y: 14, clipPath: "inset(0 100% 0 0)" }}
              animate={{ opacity: 1, y: 0, clipPath: "inset(0 0% 0 0)", transition: { duration: 0.4, ease } }}>
              <motion.span className="rp-pip-dot" initial={{ scale: 0 }} animate={{ scale: [0, 1.6, 1], transition: { delay: 0.2, duration: 0.45 } }} />{r.cam === "casters" ? "Casters" : "Live"}
            </motion.span>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence mode="wait">
        {!r.out && (
          <motion.div key={onAir} className="rp is-left" exit={{ opacity: 0, x: -40, transition: { duration: 0.2, ease: "easeIn" } }}>
            <motion.div className={`rp-bug${r.reel ? " is-reel" : ""}`} initial={{ opacity: 0, x: -70, clipPath: "inset(0 100% 0 0)" }}
              animate={{ opacity: 1, x: 0, clipPath: "inset(0 0% 0 0%)", transition: { delay: 0.15, duration: 0.45, ease } }}>
              <span className="rp-dot" />{r.reel || "Replay"}{r.reel && r.of && <small className="rp-of">{r.of}</small>}
            </motion.div>
            <AnimatePresence mode="wait">
              {(r.label || r.sub) && (
                <motion.div key={`${r.label}|${r.sub}|${r.by ?? ""}|${r.meta ?? ""}`} className="rp-info" initial={{ opacity: 0, x: -40, clipPath: "inset(0 100% 0 0)" }}
                  animate={{ opacity: 1, x: 0, clipPath: "inset(0 0% 0 0)", transition: { delay: 0.32, duration: 0.45, ease } }} exit={{ opacity: 0, x: -20, transition: { duration: 0.15 } }}>
                  {r.label && <div className="rp-label">{r.label}</div>}
                  {r.by && <div className="rp-by">{r.by}</div>}
                  {r.sub && <div className="rp-sub">{r.sub}</div>}
                  {r.meta && <div className="rp-sub rp-meta">{r.meta}</div>}
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>
    </Stage>
  );
}

/**
 * Stinger transition. /overlay/stinger plays it on a loop (preview);
 * ?t=<ms> renders a single frame (used to export the OBS video).
 */
export function StingerOverlay() {
  const q = new URLSearchParams(location.search);
  const [fixed, setFixed] = useState<number | null>(q.has("t") ? Number(q.get("t")) : null);
  // the exporter steps through frames with window.__setStingerT(ms)
  useEffect(() => { (window as any).__setStingerT = setFixed; }, []);
  const t = useStingerClock({ playing: fixed === null, loop: true });
  const at = fixed ?? t;
  return <Stage>{at >= 0 && <StingerFrame t={at} />}</Stage>;
}

/**
 * A small Pakistan-time clock that sits on top of every scene (OBS setup adds it),
 * so anything seen on the stream or in the recording can be matched to a real time.
 * Deliberately quiet: no panel, small type, soft shadow.
 * The crew picks the corner (or off) in Live → Graphics; ?corner=tl|tr|bl|br overrides it.
 */
export function ClockOverlay() {
  const { state } = useHubState();
  const corner = new URLSearchParams(location.search).get("corner") ?? state.show.clock;
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    // tick on the second boundary so it never looks a second late
    let t: ReturnType<typeof setTimeout>;
    const tick = () => { setNow(new Date()); t = setTimeout(tick, 1000 - (Date.now() % 1000) + 5); };
    tick();
    return () => clearTimeout(t);
  }, []);
  if (!["tl", "tr", "bl", "br"].includes(corner)) return <></>;
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Karachi", hour: "numeric", minute: "2-digit", second: "2-digit", hour12: true })
      .formatToParts(now).map((p) => [p.type, p.value]),
  );
  return (
    <Stage>
      <div className={`ov-clock is-${corner}`} aria-label="Pakistan time">
        <span className="ov-clock-hm">{parts.hour}:{parts.minute}</span>
        <span className="ov-clock-s">{parts.second}</span>
        <span className="ov-clock-z">{(parts.dayPeriod ?? "").toUpperCase()} PKT</span>
      </div>
    </Stage>
  );
}
