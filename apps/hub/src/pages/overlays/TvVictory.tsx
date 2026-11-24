// The venue TVs' victory takeover: the moment a set is won (its winning result is saved), every TV
// interrupts whatever it shows for VICTORY_SECS: white flashes, light rays and a shockwave in the
// winner's colour, the crest crashing in, VICTORY, the score, the players rising up with their photos,
// gold sparks falling, and what it means (into the Grand Final, the champions, or the points). Then the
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

// gold sparks: the same scatter every time (no flicker between renders)
const SPARKS = Array.from({ length: 56 }, (_, i) => {
  const r = (k: number) => { const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };
  return { left: r(1) * 100, delay: r(2) * 6, dur: 3.5 + r(3) * 3.5, size: 5 + r(4) * 9, drift: (r(5) - 0.5) * 160, hue: r(6) > 0.7 ? "c" : "g" };
});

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
  return (
    <div className={`tvv${champion ? " is-champ" : ""}`} style={{ ["--c" as any]: W.color || "#d4ac5a" }}>
      <div className="tvv-bg" />
      <div className="tvv-rays" />
      <div className="tvv-rays r2" />
      <div className="tvv-ring" />
      <div className="tvv-ring d2" />
      <div className="tvv-flash" />
      <div className="tvv-sparks">{SPARKS.map((p, i) => <i key={i} className={p.hue} style={{ left: `${p.left}%`, width: p.size, height: p.size * 1.6, animationDelay: `${1 + p.delay}s`, animationDuration: `${p.dur}s`, ["--dx" as any]: `${p.drift}px` }} />)}</div>

      <motion.div className="tvv-kicker" initial={{ opacity: 0, letterSpacing: "1.2em" }} animate={{ opacity: 1, letterSpacing: "0.42em" }} transition={{ delay: 0.9, duration: 1.2 }}>
        {s.stage === "final" ? "The Grand Final" : s.stage === "show" ? "The show match" : `${s.code} · group stage`}
      </motion.div>
      <motion.div className="tvv-crest" initial={{ scale: 3.2, opacity: 0, filter: "blur(18px)" }} animate={{ scale: 1, opacity: 1, filter: "blur(0px)" }} transition={{ delay: 0.25, duration: 0.7, ease: [0.2, 1.4, 0.4, 1] }}>
        <TeamCrest name={W.name} className="tvv-crest-img" />
      </motion.div>
      <motion.h1 className="tvv-title" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 1.05, duration: 0.55, ease: [0.2, 1.5, 0.4, 1] }}>
        {champion ? "Champions" : "Victory"}
      </motion.h1>
      <motion.div className="tvv-team" initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 1.6, duration: 0.6 }}>{W.name}</motion.div>
      <motion.div className="tvv-score" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 2.1, duration: 0.6 }}>
        <b className="mono">{score}</b><span>over</span><TeamCrest name={L?.name} className="tvv-l-crest" /><span className="tvv-l">{L?.name ?? "?"}</span>
      </motion.div>
      <div className="tvv-players">
        {W.players.map((p, i) => {
          const f = faceOf(p);
          return (
            <motion.figure key={p.user_id || p.name} initial={{ y: 160, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 2.6 + i * 0.22, duration: 0.6, ease: [0.2, 1.2, 0.4, 1] }}>
              {p.photo ? <img className="cut" src={p.photo} alt="" /> : f ? <img className="round" src={f} alt="" referrerPolicy="no-referrer" /> : <span className="init">{p.name.slice(0, 1).toUpperCase()}</span>}
              <figcaption>{p.name}</figcaption>
            </motion.figure>
          );
        })}
      </div>
      {note && <motion.div className="tvv-note" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 3.6 + W.players.length * 0.2, duration: 0.6 }}>{note}</motion.div>}
    </div>
  );
}
