// Standings → Head to head (lib/matchup.ts): the two teams of the set on air (or the next one) side by
// side: place and points, sets and maps, form, their civs and maps, how long their games run, what the
// Grand Final race needs from them, and every earlier meeting map by map. Open layout, no boxes.

import { motion } from "motion/react";
import { civEmblem } from "../../lib/cmPresets";
import { chanceText, type Road } from "../../lib/road";
import { matchup, recText, type Profile } from "../../lib/matchup";
import { currentSeries, sideTeam, type Series } from "../../lib/series";
import type { ClockRow } from "../../lib/seriesClock";
import type { SeriesGame } from "../../lib/seriesGames";
import type { PublishedTeam } from "../../lib/publishedTeams";
import { TeamCrest } from "../../lib/teamLogos";
import { FitText } from "./Overlays";
import { useRoastInput } from "../../lib/roastInput";
import { TeamScout } from "./ScoutViz";

const ord = (k: number) => `${k}${k === 1 ? "st" : k === 2 ? "nd" : k === 3 ? "rd" : "th"}`;

/** Which set the Head to head is about: ?set=M7, else the one on air, else the next. */
export function h2hSet(series: Series[]) {
  const q = new URLSearchParams(location.search).get("set");
  return (q && series.find((s) => s.code.toLowerCase() === q.toLowerCase())) || currentSeries(series);
}

export function HeadToHeadBoard({ s, series, teams, games, clock, road }: { s: Series | null; series: Series[]; teams: PublishedTeam[]; games: SeriesGame[]; clock: ClockRow[]; road: Road }) {
  const n = teams.length;
  const scout = useRoastInput(); // the crowd's ratings: each team against the field, each player
  const a = s ? sideTeam(s, "a", series, n) : null, b = s ? sideTeam(s, "b", series, n) : null;
  if (!s || a === null || b === null || a >= n || b >= n) return <div className="bc-h2h-empty">Head to head shows once the next set's teams are known.</div>;
  const m = matchup({ a, b, series, games, clock, teams, road: s.stage === "group" ? road : null, except: s.id });
  const name = (t: number) => teams[t]?.name ?? `Team ${t + 1}`;
  const lines: [string, (p: Profile) => React.ReactNode][] = [
    ["Place", (p) => (p.rank ? `${ord(p.rank)} · ${p.points} pts` : "–")],
    ["Sets", (p) => `${p.sets.w}–${p.sets.l}`],
    ["Maps", (p) => `${p.maps.w}–${p.maps.l}`],
    ["Form", (p) => (p.form.length ? <span className="bc-h2h-form">{p.form.map((f, k) => <b key={k} className={f}>{f}</b>)}</span> : "–")],
    ["Average game", (p) => (p.avgMinutes ? `${Math.round(p.avgMinutes)} min` : "–")],
    ...(s.stage === "group" && !road.done ? [["Grand Final chance", (p: Profile) => (p.chance === null ? "–" : chanceText(p.chance))] as [string, (p: Profile) => React.ReactNode]] : []),
  ];
  return (
    <div className="bc-h2h">
      {[m.a, m.b].map((p, k) => (
        <motion.div key={p.team} className={`bc-h2h-team ${k ? "b" : "a"}`} style={{ ["--c" as any]: teams[p.team]?.color }}
          initial={{ opacity: 0, x: k ? 60 : -60 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.15 + k * 0.1, duration: 0.5 }}>
          <TeamCrest name={name(p.team)} className="bc-h2h-crest" />
          <FitText text={name(p.team)} className="bc-h2h-name" max={44} min={26} />
          {p.needs && <div className="bc-h2h-needs">{p.needs}</div>}
          <div className="bc-h2h-civs">
            {p.civs.length ? p.civs.map((c) => (
              <span key={c.name} className="bc-h2h-civ"><img src={civEmblem(c.name)} alt="" /><b>{c.name}</b><small className="mono">{recText(c)}</small></span>
            )) : <span className="muted">No games yet</span>}
          </div>
          {p.bestCiv && <div className="bc-h2h-best">Best civ: <b>{p.bestCiv.name}</b> {recText(p.bestCiv)}</div>}
          {p.players.length > 0 && (
            <ul className="bc-h2h-players">
              {p.players.map((pl) => (
                <li key={pl.name}><b>{pl.name}{(() => { const sp = scout?.players.find((q) => q.name.toLowerCase() === pl.name.toLowerCase()); return sp ? <em className="bc-h2h-crowd" title="The crowd's rating">{sp.overall.toFixed(1)}</em> : null; })()}</b><span className="mono">{pl.games ? `${pl.wins}–${pl.games - pl.wins}` : "–"}</span><small>{pl.civ ? <><img src={civEmblem(pl.civ)} alt="" />{pl.civ}</> : "no games yet"}</small></li>
              ))}
            </ul>
          )}
          <TeamScout x={scout} team={p.team} color={teams[p.team]?.color ?? "#d4ac5a"} side={k ? "b" : "a"} />
        </motion.div>
      ))}

      <motion.div className="bc-h2h-mid" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4 }}>
        {lines.map(([label, f]) => (
          <div key={label} className="bc-h2h-line"><span className="mono">{f(m.a)}</span><small>{label}</small><span className="mono">{f(m.b)}</span></div>
        ))}
        {m.sharedMaps.slice(0, 3).map((x) => (
          <div key={x.map} className="bc-h2h-line"><span className="mono">{recText(x.a)}</span><small>On {x.map}</small><span className="mono">{recText(x.b)}</span></div>
        ))}
      </motion.div>

      <motion.div className="bc-h2h-meet" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.7 }}>
        <div className="bc-h2h-h">Earlier meetings</div>
        {m.meetings.length ? m.meetings.map((x) => (
          <div key={x.series.id} className="bc-h2h-mt">
            <b>{x.series.code}</b>
            <span>{x.winner !== null ? `${name(x.winner)} won ${Math.max(...x.score)}–${Math.min(...x.score)}` : x.score.join("–")}</span>
            <small>{x.maps.map((g) => `${g.map ?? "?"}: ${g.winner !== null ? name(g.winner) : "?"}`).join(" · ")}</small>
          </div>
        )) : <div className="bc-h2h-mt"><span>First meeting at LOS6</span></div>}
      </motion.div>
    </div>
  );
}
