import { useEffect, useState } from "react";
import { useHubState } from "../../lib/state";
import "./overlays.css";

// All overlays render on a transparent 1920x1080 stage and scale to the
// browser source size, so they look the same at 720p or 1440p canvases.
function Stage({ children, solid }: { children: React.ReactNode; solid?: boolean }) {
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

export function ScoreboardOverlay() {
  const { state } = useHubState();
  const s = state.scoreboard;
  const wins = Math.ceil(s.bestOf / 2);
  const pips = (score: number, color: string) =>
    Array.from({ length: wins }, (_, i) => (
      <span key={i} className="ov-pip" style={{ background: i < score ? color : undefined }} />
    ));
  return (
    <Stage>
      <div className={`ov-score ${s.visible ? "in" : "out"}`}>
        <div className="ov-team a" style={{ ["--c" as any]: s.colorA }}>
          <span className="ov-team-name">{s.teamA}</span>
          <span className="ov-pips">{pips(s.scoreA, s.colorA)}</span>
          <span className="ov-team-score">{s.scoreA}</span>
        </div>
        <div className="ov-mid">
          <span className="ov-brand">LOS6</span>
          <span className="ov-sub">{s.title} · Bo{s.bestOf}</span>
        </div>
        <div className="ov-team b" style={{ ["--c" as any]: s.colorB }}>
          <span className="ov-team-score">{s.scoreB}</span>
          <span className="ov-pips">{pips(s.scoreB, s.colorB)}</span>
          <span className="ov-team-name">{s.teamB}</span>
        </div>
      </div>
    </Stage>
  );
}

export function LowerThirdOverlay() {
  const { state } = useHubState();
  const l = state.lowerThird;
  return (
    <Stage>
      <div className={`ov-lt ${l.visible ? "in" : "out"}`}>
        <div className="ov-lt-bar" />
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
  return (
    <Stage>
      <div className={`ov-casters ${c.visible ? "in" : "out"}`}>
        {c.names.filter(Boolean).map((n, i) => (
          <div key={i} className="ov-caster">
            <span className="ov-caster-mic">🎙</span>
            <span>{n}</span>
          </div>
        ))}
      </div>
    </Stage>
  );
}

const SCREEN_TEXT = {
  starting: { kicker: "Starting soon", fallback: "Starting soon" },
  brb: { kicker: "Be right back", fallback: "Be right back" },
  ending: { kicker: "Thanks for watching", fallback: "See you next time" },
};

export function ScreenOverlay() {
  const { state } = useHubState();
  const mode = (new URLSearchParams(location.search).get("mode") ?? "starting") as keyof typeof SCREEN_TEXT;
  const text = SCREEN_TEXT[mode] ?? SCREEN_TEXT.starting;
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
      <div className="ov-screen">
        <div className="ov-screen-glow" />
        <div className="ov-screen-brand">LOS6</div>
        <div className="ov-screen-kicker">{text.kicker}</div>
        <div className="ov-screen-title">{mode === "starting" ? cd.title || text.fallback : text.fallback}</div>
        {mmss && <div className="ov-screen-timer">{left === 0 ? "Any moment now" : mmss}</div>}
        <div className="ov-screen-sub">{cd.subtitle}</div>
      </div>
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
