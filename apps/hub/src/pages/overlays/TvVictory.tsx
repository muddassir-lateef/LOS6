// The venue TVs' victory takeover: the moment a set is won (its winning result is saved), every TV
// interrupts whatever it shows for VICTORY_SECS: the winner's own banner (its v2 video) with a camera
// flash, a shake, a lens flare, gold dust, light shafts, embers and bokeh, then VICTORY, the score, the
// players rising up with their photos, and what it means (into the Grand Final, the champions, or the points). Then the
// TV carries on. Each TV notices by itself (useVictory: the series going from undecided to decided),
// so it needs no dashboard or automation; Venue TVs → "Celebrate wins" switches it off per TV, and a
// takeover slide "victory:M7" plays it on purpose (Test the celebration).

import { motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { road } from "../../lib/road";
import { sideTeam, teamAt, type Series } from "../../lib/series";
import { decided } from "../../lib/seriesClock";
import type { PublishedTeam } from "../../lib/publishedTeams";
import { TeamCrest } from "../../lib/teamLogos";
import { faceOf } from "../../lib/people";
import { teamVideo, V2 } from "./Look";

export const VICTORY_SECS = 30;

/** A set just won (from undecided to decided while this page watched): its code, until when to celebrate. */
export function useVictory(series: Series[], on: boolean) {
  const seen = useRef<Map<string, boolean> | null>(null);
  const [v, setV] = useState<{ code: string; until: number } | null>(null);
  useEffect(() => {
    const now = new Map(series.map((s) => [s.id, decided(s) || (s.status === "done" && s.score_a !== s.score_b)]));
    const was = seen.current;
    seen.current = now;
    if (!was || !on) return; // the first look only remembers
    const won = series.find((s) => now.get(s.id) && was.get(s.id) === false);
    if (won) setV({ code: won.code, until: Date.now() + VICTORY_SECS * 1000 });
  }, [series, on]);
  useEffect(() => {
    if (!v) return;
    const t = setTimeout(() => setV(null), Math.max(0, v.until - Date.now()));
    return () => clearTimeout(t);
  }, [v]);
  return v;
}

// embers rising and out-of-focus lights: the same scatter every time (no flicker between renders)
const rnd = (i: number, k: number) => { const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };
const EMBERS = Array.from({ length: 46 }, (_, i) => ({ left: rnd(i, 1) * 100, delay: rnd(i, 2) * 8, dur: 5 + rnd(i, 3) * 6, size: 2 + rnd(i, 4) * 5, drift: (rnd(i, 5) - 0.5) * 220 }));
const BOKEH = Array.from({ length: 14 }, (_, i) => ({ x: rnd(i, 7) * 100, y: 10 + rnd(i, 8) * 80, r: 40 + rnd(i, 9) * 110, delay: rnd(i, 10) * 4 }));

/** A muted looping clip at a playback rate. */
function Clip({ src, className, rate }: { src: string; className: string; rate: number }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => { const v = ref.current; if (v) { v.playbackRate = rate; v.play().catch(() => {}); } }, [src, rate]);
  return <video ref={ref} className={className} src={src} muted autoPlay loop playsInline preload="auto" />;
}

export function VictoryShow({ code, series, teams }: { code: string; series: Series[]; teams: PublishedTeam[] }) {
  const s = series.find((x) => x.code.toLowerCase() === code.toLowerCase()) ?? null;
  const n = teams.length;
  const info = useMemo(() => {
    if (!s) return null;
    const a = sideTeam(s, "a", series, n), b = sideTeam(s, "b", series, n);
    const aWon = s.score_a > s.score_b;
    const w = aWon ? a : b, l = aWon ? b : a;
    const W = teamAt(teams, w), L = teamAt(teams, l);
    let note = "";
    if (s.stage === "final") note = "Champions of LOS6";
    else if (s.stage === "show") note = "Winners of the show match";
    else if (w !== null && w < n) {
      const r = road(series, n);
      const t = r.teams.find((x) => x.team === w);
      const pts = (aWon ? s.score_b : s.score_a) ? 2 : 3;
      note = t?.status === "in" ? "Into the Grand Final!" : `+${pts} points · now ${t?.rank ?? "?"}${t?.rank === 1 ? "st" : t?.rank === 2 ? "nd" : t?.rank === 3 ? "rd" : "th"}${t && t.status === "race" ? ` · Grand Final chance ${Math.round(t.chance * 100)}%` : ""}`;
    }
    return { W, L, score: aWon ? `${s.score_a}–${s.score_b}` : `${s.score_b}–${s.score_a}`, note };
  }, [s, series, teams, n]);
  if (!s || !info?.W) return null;
  const { W, L, score, note } = info;
  const champion = s.stage === "final";
  const banner = teamVideo(W.name);
  return (
    <div className={`tvv${champion ? " is-champ" : ""}${banner ? " has-banner" : ""}`} style={{ ["--c" as any]: W.color || "#d4ac5a" }}>
      {/* the camera: a slow push in, a shake on each impact */}
      <div className="tvv-cam">
        {banner ? <Clip src={banner} className="tvv-banner" rate={0.9} /> : <Clip src={V2.hall} className="tvv-banner" rate={0.8} />}
        <div className="tvv-grade" />
        <Clip src={V2.burst} className="tvv-dust" rate={1} />
        <div className="tvv-shafts"><i /><i /><i /></div>
        <div className="tvv-leak l" /><div className="tvv-leak r" />
        <div className="tvv-embers">{EMBERS.map((e, i) => <i key={i} style={{ left: `${e.left}%`, width: e.size, height: e.size, animationDelay: `${0.6 + e.delay}s`, animationDuration: `${e.dur}s`, ["--dx" as any]: `${e.drift}px` }} />)}</div>
        <div className="tvv-bokeh">{BOKEH.map((b, i) => <i key={i} style={{ left: `${b.x}%`, top: `${b.y}%`, width: b.r, height: b.r, animationDelay: `${b.delay}s` }} />)}</div>
      </div>
      <div className="tvv-flare" />
      <div className="tvv-flash" />
      <div className="tvv-vignette" />
      <div className="tvv-grain" />

      {!banner && <motion.div className="tvv-crest" initial={{ scale: 2.4, opacity: 0, filter: "blur(16px)" }} animate={{ scale: 1, opacity: 1, filter: "blur(0px)" }} transition={{ delay: 0.25, duration: 0.8, ease: [0.2, 1.3, 0.4, 1] }}><TeamCrest name={W.name} className="tvv-crest-img" /></motion.div>}

      <div className="tvv-copy">
        <motion.div className="tvv-kicker" initial={{ opacity: 0, letterSpacing: "0.9em" }} animate={{ opacity: 1, letterSpacing: "0.38em" }} transition={{ delay: 0.8, duration: 1.4 }}>
          {s.stage === "final" ? "The Grand Final" : s.stage === "show" ? "The show match" : `${s.code} · group stage`}
        </motion.div>
        <motion.h1 className="tvv-title" initial={{ opacity: 0, scale: 1.25, filter: "blur(14px)" }} animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }} transition={{ delay: 0.95, duration: 0.7, ease: [0.16, 1, 0.3, 1] }}>
          {champion ? "Champions" : "Victory"}
        </motion.h1>
        <motion.div className="tvv-team" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.5, duration: 0.7 }}>{W.name}</motion.div>
        <motion.div className="tvv-score" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 2, duration: 0.7 }}>
          <b className="mono">{score}</b><span>over</span><TeamCrest name={L?.name} className="tvv-l-crest" /><span className="tvv-l">{L?.name ?? "?"}</span>
        </motion.div>
        {note && <motion.div className="tvv-note" initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 2.5, duration: 0.7 }}>{note}</motion.div>}
      </div>

      <div className="tvv-players">
        {W.players.map((p, i) => {
          const f = faceOf(p);
          return (
            <motion.figure key={p.user_id || p.name} initial={{ y: 120, opacity: 0, filter: "blur(10px)" }} animate={{ y: 0, opacity: 1, filter: "blur(0px)" }} transition={{ delay: 2.9 + i * 0.25, duration: 0.8, ease: [0.16, 1, 0.3, 1] }}>
              {p.photo ? <img className="cut" src={p.photo} alt="" /> : f ? <img className="round" src={f} alt="" referrerPolicy="no-referrer" /> : <span className="init">{p.name.slice(0, 1).toUpperCase()}</span>}
              <figcaption>{p.name}</figcaption>
            </motion.figure>
          );
        })}
      </div>
    </div>
  );
}
