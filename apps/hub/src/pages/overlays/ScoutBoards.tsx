// The Crowd Scouting Report on stream (lib/scout.ts):
//   ExpectBoard  (Standings → "Crowd vs table")  the crowd's team order against the real table, a line
//                per team from where the crowd put it to where it is
//   CrowdBoard   (Teams → "Crowd ratings")  the crowd's top-rated players with Strategy, Macro, Micro and
//                Teamwork, their tier, where the crowd is split, and players vs crowd
// Same language as the other boards: open layout, thin gold rules, no boxes.

import { motion } from "motion/react";
import { useFace } from "../../lib/faces";
import type { PublishedTeam } from "../../lib/publishedTeams";
import { crowdRanking, crowdTeamOrder, mostSplit, playersVsCrowd, SKILLS, teamGaps, tierLetter, useScoutResults, type ScoutPlayer } from "../../lib/scout";
import { standings, type Series } from "../../lib/series";
import { TeamCrest } from "../../lib/teamLogos";

const rise = (i: number, d = 0.12) => ({ initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, transition: { delay: d + i * 0.06, duration: 0.45 } });
const Empty = ({ title, sub }: { title: string; sub: string }) => <div className="bd-empty"><b>{title}</b><span>{sub}</span></div>;
const ROW = 104;

export function ExpectBoard({ series, teams }: { series: Series[]; teams: PublishedTeam[] }) {
  const r = useScoutResults();
  if (!r) return null;
  const crowd = crowdTeamOrder(r);
  if (!crowd.length) return <Empty title="The crowd hasn't spoken yet" sub="Once people rank the teams in the Crowd Scouting Report, their order shows here against the table." />;
  const table = standings(series, teams.length).map((x) => x.team);
  const played = series.filter((s) => s.stage === "group" && s.status === "done").length;
  const gaps = teamGaps(r, table);
  const name = (t: number) => teams[t]?.name ?? `Team ${t + 1}`;
  const color = (t: number) => teams[t]?.color ?? "#d4ac5a";
  const crowdIdx = (t: number) => crowd.findIndex((c) => c.team === t);
  const h = Math.max(crowd.length, table.length) * ROW;
  return (
    <div className="bd-ex">
      <div className="bd-ex-cols">
        <section className="bd-ex-col">
          <div className="bd-h">The crowd expected <b>{r.respondents} answers</b></div>
          {crowd.map((c, i) => (
            <motion.div key={c.team} className="bd-ex-row" style={{ ["--c" as any]: color(c.team) }} {...rise(i)}>
              <span className="bd-ex-n">{i + 1}</span><TeamCrest name={name(c.team)} className="bd-ex-crest" />
              <span className="bd-ex-who"><b>{name(c.team)}</b><small>average place {c.avg_place.toFixed(1)}{c.firsts ? ` · ${c.firsts} picked them 1st` : ""}</small></span>
            </motion.div>
          ))}
        </section>
        <svg className="bd-ex-lines" viewBox={`0 0 300 ${h}`} preserveAspectRatio="none" style={{ height: h }} aria-hidden="true">
          {table.map((t, i) => {
            const from = crowdIdx(t);
            if (from < 0) return null;
            const y1 = from * ROW + ROW / 2, y2 = i * ROW + ROW / 2;
            return <motion.path key={t} d={`M0 ${y1} C150 ${y1} 150 ${y2} 300 ${y2}`} stroke={color(t)} strokeWidth={from === i ? 3 : 6} fill="none" strokeLinecap="round" opacity={played ? 0.95 : 0.35}
              initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.5 + i * 0.08, duration: 0.8 }} />;
          })}
        </svg>
        <section className="bd-ex-col">
          <div className="bd-h">The table now <b>{played ? `${played} sets played` : "nothing played yet"}</b></div>
          {gaps.map((g, i) => (
            <motion.div key={g.team} className="bd-ex-row" style={{ ["--c" as any]: color(g.team) }} {...rise(i, 0.4)}>
              <span className="bd-ex-n">{g.place}</span><TeamCrest name={name(g.team)} className="bd-ex-crest" />
              <span className="bd-ex-who"><b>{name(g.team)}</b><small>{!played || g.crowdPlace === null ? "" : g.gap > 0 ? `${g.gap} above what the crowd expected` : g.gap < 0 ? `${-g.gap} below what the crowd expected` : "right where the crowd put them"}</small></span>
              {played > 0 && g.gap !== 0 && <span className={`bd-ex-gap ${g.gap > 0 ? "up" : "down"}`}>{g.gap > 0 ? "▲" : "▼"}{Math.abs(g.gap)}</span>}
            </motion.div>
          ))}
        </section>
      </div>
    </div>
  );
}

function Face({ p, teams }: { p: ScoutPlayer; teams: PublishedTeam[] }) {
  const pl = teams[p.team]?.players.find((x) => x.user_id === p.id);
  const url = useFace({ id: p.id, url: pl?.photo ?? pl?.avatar, name: p.name });
  return url ? <img className="bd-cr-face" src={url} alt="" /> : <span className="bd-cr-face bd-cr-ini">{p.name.slice(0, 1).toUpperCase()}</span>;
}

export function CrowdBoard({ teams }: { teams: PublishedTeam[] }) {
  const r = useScoutResults();
  if (!r) return null;
  const top = crowdRanking(r).slice(0, 7);
  if (!top.length) return <Empty title="Not enough ratings yet" sub={`A player's crowd rating shows once ${r.min} people have rated them in the Crowd Scouting Report (${r.respondents} so far).`} />;
  const split = mostSplit(r, 3);
  const pvc = playersVsCrowd(r, 3);
  const name = (t: number) => teams[t]?.name ?? `Team ${t + 1}`;
  return (
    <div className="bd-cr">
      <section className="bd-col">
        <div className="bd-h">The crowd's top players <b>out of 10 · {r.respondents} answers</b></div>
        <div className="bd-cr-row bd-cr-head"><span /><span /><span /><span className="bd-cr-skills">{SKILLS.map((s) => <em key={s.key}>{s.label}</em>)}</span><span>Overall</span><span>Tier</span></div>
        {top.map((p, i) => (
          <motion.div key={p.id} className="bd-cr-row" style={{ ["--c" as any]: teams[p.team]?.color }} {...rise(i)}>
            <span className="bd-ld-rank">{i + 1}</span>
            <Face p={p} teams={teams} />
            <span className="bd-ld-who"><b>{p.name}</b><small>{name(p.team)} · {p.n} ratings</small></span>
            <span className="bd-cr-skills">
              {SKILLS.map((s) => {
                const v = p[s.key] ?? 0;
                return <span key={s.key} className="bd-cr-skill"><span className="bd-cr-track"><i style={{ width: `${v * 10}%` }} /></span><b>{v.toFixed(1)}</b></span>;
              })}
            </span>
            <span className="bd-cr-overall">{p.overall?.toFixed(1)}</span>
            <span className={`bd-cr-tier t-${tierLetter(p.tier) ?? "none"}`}>{tierLetter(p.tier) ?? "·"}</span>
          </motion.div>
        ))}
      </section>
      <section className="bd-col narrow">
        <div className="bd-h">The crowd is split</div>
        {split.length ? split.map((p, i) => (
          <motion.div key={p.id} className="bd-cr-side" style={{ ["--c" as any]: teams[p.team]?.color }} {...rise(i, 0.4)}>
            <TeamCrest name={name(p.team)} className="bd-crest-xs" /><b>{p.name}</b><small>{p.overall?.toFixed(1)} average, ± {p.split?.toFixed(1)}</small>
          </motion.div>
        )) : <div className="bd-muted">Not enough ratings yet</div>}
        <div className="bd-h">Players vs the crowd</div>
        {pvc.length ? pvc.map(({ p, gap }, i) => (
          <motion.div key={p.id} className="bd-cr-side" style={{ ["--c" as any]: teams[p.team]?.color }} {...rise(i, 0.55)}>
            <TeamCrest name={name(p.team)} className="bd-crest-xs" /><b>{p.name}</b><small>players {p.by_players?.toFixed(1)} · crowd {p.crowd?.toFixed(1)}</small>
            <span className={`bd-ex-gap ${gap > 0 ? "up" : "down"}`}>{gap > 0 ? "+" : ""}{gap.toFixed(1)}</span>
          </motion.div>
        )) : <div className="bd-muted">Shows once enough players and spectators have both rated someone</div>}
      </section>
    </div>
  );
}
