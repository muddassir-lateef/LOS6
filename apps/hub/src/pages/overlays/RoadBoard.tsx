// Standings → Road to the Grand Final (lib/road.ts): each team's chance of the Grand Final with how it
// got there (a line through every finished set), the places it can still finish, and what it needs in
// plain words; beside it, what the next set decides, result by result. Open layout, no boxes.

import { motion } from "motion/react";
import { useMemo } from "react";
import { FINALISTS, lahoreTime, sideName, type Series } from "../../lib/series";
import { chanceText, clinchShort, needsText, placeText, road, type Road, type RoadTeam, type Stake } from "../../lib/road";
import type { PublishedTeam } from "../../lib/publishedTeams";
import { TeamCrest } from "../../lib/teamLogos";
import { FitText } from "./Overlays";

/** The road, worked out once per change of results (it counts up to ~65,000 ways). */
export function useRoad(series: Series[], teamCount: number): Road {
  const key = JSON.stringify(series.filter((s) => s.stage === "group").map((s) => [s.id, s.status, s.score_a, s.score_b, s.team_a, s.team_b, s.position]));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => road(series, teamCount), [key, teamCount]);
}

export function RoadBoard({ series, teams, r }: { series: Series[]; teams: PublishedTeam[]; r: Road }) {
  const name = (t: number) => teams[t]?.name ?? `Team ${t + 1}`;
  const final = series.find((s) => s.stage === "final");
  // once the group stage is over: the playoff sets and the final, in running order ("Winner TB" until it's played)
  const ko = series.filter((s) => s.stage === "playoff" || s.stage === "final");
  return (
    <div className="bc-rd">
      <div className="bc-rd-table">
        <div className="bc-rd-row bc-rd-th">
          <span /><span>Team</span><span>Pts</span><span>Sets</span><span>Trend</span><span>Playoffs</span>
        </div>
        {r.teams.map((t, i) => (
          <TeamRow key={t.team} t={t} i={i} r={r} name={name} team={teams[t.team]} />
        ))}
      </div>

      <aside className="bc-rd-side">
        {r.stake ? <StakeView s={r.stake} r={r} name={name} teams={teams} /> : (
          <div className="bc-rd-stake">
            <div className="bc-rd-h">Group stage done</div>
            <p className="bc-rd-done">{ko.length ? "The playoffs" : `${r.teams.filter((t) => t.status === "in").map((t) => name(t.team)).join(" and ")} play the Grand Final.`}</p>
          </div>
        )}
        {(r.done ? ko : final ? [final] : []).map((s) => (
          <div key={s.id} className="bc-rd-final">
            {s.stage === "final" && <img src="/brand/medal-gold.webp" alt="" />}
            <div>
              <div className="bc-rd-h">{s.stage === "final" ? "Grand Final" : `${s.code} · ${s.label}`} · Best of {s.best_of}</div>
              <b>{sideName(s, "a", series, teams)} {s.status === "upcoming" ? "vs" : `${s.score_a}–${s.score_b}`} {sideName(s, "b", series, teams)}</b>
              {s.status === "upcoming" && s.starts_at ? <span>{lahoreTime(s.starts_at)}</span> : s.status === "live" ? <span>Live now</span> : null}
            </div>
          </div>
        ))}
      </aside>

      <div className="bc-rd-foot">
        {r.done ? "Final table" : <>{r.left} set{r.left === 1 ? "" : "s"} left · {r.exact ? `every one of the ${r.ways.toLocaleString("en-US")} ways the rest can go, counted` : `${r.ways.toLocaleString("en-US")} simulated ways the rest can go`} · every game a coin flip · top {FINALISTS} go to the playoffs</>}
      </div>
    </div>
  );
}

function TeamRow({ t, i, r, name, team }: { t: RoadTeam; i: number; r: Road; name: (t: number) => string; team: PublishedTeam | undefined }) {
  const needs = needsText(t, r, name);
  return (
    <motion.div className={`bc-rd-row is-${t.status}${i === FINALISTS - 1 ? " is-line" : ""}`} style={{ ["--c" as any]: team?.color }}
      initial={{ opacity: 0, x: -40 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 + i * 0.08 }}>
      <span className="bc-rd-pos">{t.rank}</span>
      <span className="bc-rd-team">
        <TeamCrest name={team?.name} className="bc-rd-crest" />
        <span className="bc-rd-names">
          <FitText text={team?.name ?? name(t.team)} className="bc-rd-name" max={36} min={22} />
          <small className="bc-rd-needs">{needs}</small>
        </span>
      </span>
      <span className="mono bc-rd-pts">{t.points}<small>max {t.maxPoints}</small></span>
      <span className="mono bc-rd-sets">{t.wins}–{t.losses}<small>{t.left ? `${t.left} left` : "done"} · {placeText(t.best, t.worst)}</small></span>
      <Spark h={t.history} />
      <span className="bc-rd-chance">
        {t.status === "in" ? <b className="bc-rd-chip in">In</b> : t.status === "out" ? <b className="bc-rd-chip out">Out</b> : <b className="mono">{chanceText(t.chance)}</b>}
        <span className="bc-rd-bar"><motion.i initial={{ width: 0 }} animate={{ width: `${Math.round(t.chance * 100)}%` }} transition={{ delay: 0.5 + i * 0.08, duration: 0.9, ease: [0.2, 0.8, 0.2, 1] }} /></span>
        {clinchShort(t) && <small className="bc-rd-clinch">{clinchShort(t)}</small>}
      </span>
    </motion.div>
  );
}

/** The chance after every finished set: a thin line, 50% marked, the last point a dot. */
function Spark({ h }: { h: number[] }) {
  const W = 150, H = 44, pad = 4;
  const pts = (h.length === 1 ? [h[0], h[0]] : h).map((v, k, l) => [pad + (k * (W - pad * 2)) / Math.max(1, l.length - 1), H - pad - v * (H - pad * 2)] as const);
  const last = pts[pts.length - 1];
  return (
    <svg className="bc-rd-spark" viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden>
      <line x1={pad} x2={W - pad} y1={H / 2} y2={H / 2} className="bc-rd-mid" />
      <polyline points={pts.map((p) => p.join(",")).join(" ")} />
      <circle cx={last[0]} cy={last[1]} r={4} />
    </svg>
  );
}

function StakeView({ s, r, name, teams }: { s: Stake; r: Road; name: (t: number) => string; teams: PublishedTeam[] }) {
  const before = new Map(r.teams.map((t) => [t.team, t.chance]));
  const label = (score: [number, number]) => (score[0] > score[1] ? { by: name(s.a), sc: `${score[0]}–${score[1]}` } : { by: name(s.b), sc: `${score[1]}–${score[0]}` });
  return (
    <div className="bc-rd-stake">
      <div className="bc-rd-h">{s.live ? "On now" : "Next up"} · {s.series.code} · what's at stake</div>
      <div className="bc-rd-vs">
        <span style={{ ["--c" as any]: teams[s.a]?.color }}><TeamCrest name={teams[s.a]?.name} className="bc-rd-vs-crest" /><FitText text={name(s.a)} className="bc-rd-vs-name" max={26} min={16} /></span>
        <em>vs</em>
        <span style={{ ["--c" as any]: teams[s.b]?.color }}><TeamCrest name={teams[s.b]?.name} className="bc-rd-vs-crest" /><FitText text={name(s.b)} className="bc-rd-vs-name" max={26} min={16} /></span>
      </div>
      {s.live && (s.series.score_a || s.series.score_b) ? <div className="bc-rd-now mono">{s.series.score_a}–{s.series.score_b} now</div> : null}
      <ul className="bc-rd-outs">
        {s.outcomes.map((o, k) => {
          // the news this result makes: who's in, who's out; else the two teams' chances after it
          const moves = [
            ...o.clinch.map((t) => ({ t, text: `${name(t)} into the playoffs`, cls: "up" })),
            ...o.out.map((t) => ({ t, text: `${name(t)} out`, cls: "down" })),
          ];
          const big = r.teams.filter((t) => t.status === "race" && !o.clinch.includes(t.team) && !o.out.includes(t.team))
            .map((t) => ({ t: t.team, d: o.chance[t.team] - (before.get(t.team) ?? 0), c: o.chance[t.team] }))
            .sort((x, y) => Math.abs(y.d) - Math.abs(x.d)).slice(0, Math.max(0, 2 - moves.length)).filter((x) => Math.abs(x.d) >= 0.03);
          return (
            <motion.li key={k} initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.6 + k * 0.1 }}>
              <span className="bc-rd-score"><b className="mono">{label(o.score).sc}</b><small>{label(o.score).by}</small></span>
              <span className="bc-rd-eff">
                {moves.map((m) => <b key={m.text} className={m.cls}>{m.text}</b>)}
                {big.map((m) => <span key={m.t}>{name(m.t)} <b className={m.d > 0 ? "up" : "down"}>{chanceText(before.get(m.t) ?? 0)} → {chanceText(m.c)}</b></span>)}
                {!moves.length && !big.length && <span className="muted">Little changes</span>}
              </span>
            </motion.li>
          );
        })}
      </ul>
    </div>
  );
}
