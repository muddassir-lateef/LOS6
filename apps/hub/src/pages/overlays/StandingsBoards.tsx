// The Standings scene's newer views (lib/standingsViews.ts): Tonight's scenarios, What just changed,
// The race, the Results grid, a Team profile, Player leaders, the Draft meta, Records and Today. Same
// look as the Road board: open layout on the still background, thin gold rules, no boxes, no colour
// strips at the edges. The numbers come from lib/road.ts, lib/eventStats.ts and lib/matchup.ts.

import { motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "../../lib/auth";
import { civEmblem } from "../../lib/cmPresets";
import type { LiveDraft } from "../../lib/draft";
import { draftMeta, playerLeaders, records, resultsGrid, todaySets, type Leader } from "../../lib/eventStats";
import { findMap, mapIcon } from "../../lib/maps";
import { teamProfile, recText } from "../../lib/matchup";
import type { PublishedTeam } from "../../lib/publishedTeams";
import { chanceText, clinchText, needsText, road as roadOf, stakeLines, type Road } from "../../lib/road";
import { currentSeries, FINALISTS, lahoreTime, sideName, sideTeam, teamAt, type Poll, type Series } from "../../lib/series";
import type { ClockRow } from "../../lib/seriesClock";
import { useSeriesDrafts } from "../../lib/seriesDrafts";
import type { SeriesGame } from "../../lib/seriesGames";
import { minutes, useStats } from "../../lib/stats";
import { TeamCrest } from "../../lib/teamLogos";
import { FitText } from "./Overlays";
import "./boards.css";

type Base = { series: Series[]; teams: PublishedTeam[] };
const nameOf = (teams: PublishedTeam[]) => (t: number | null | undefined) => (t === null || t === undefined ? "?" : teams[t]?.name ?? `Team ${t + 1}`);
const pct = (x: number) => `${Math.round(x * 100)}%`;
const ord = (k: number) => `${k}${k % 10 === 1 && k % 100 !== 11 ? "st" : k % 10 === 2 && k % 100 !== 12 ? "nd" : k % 10 === 3 && k % 100 !== 13 ? "rd" : "th"}`;
const rise = (i: number, d = 0.12) => ({ initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, transition: { delay: d + i * 0.06, duration: 0.45 } });

function Empty({ title, sub }: { title: string; sub: string }) {
  return <div className="bd-empty"><b>{title}</b><span>{sub}</span></div>;
}

// ---------------------------------------------------------------- tonight's scenarios

export function ScenariosBoard({ series, teams, r }: Base & { r: Road }) {
  const name = nameOf(teams);
  if (r.done) return <Empty title="The group stage is over" sub={`${r.teams.filter((t) => t.status === "in").map((t) => name(t.team)).join(" and ")} play the Grand Final.`} />;
  if (!r.stakes.length) return <Empty title="No sets to decide yet" sub="Scenarios show once the group stage's sets have their teams." />;
  return (
    <div className="bd-sc">
      <div className="bd-sc-sets">
        {r.stakes.slice(0, 3).map((s, i) => {
          const lines = stakeLines(s, r, name).slice(0, 4);
          return (
            <motion.section key={s.series.id} className="bd-sc-set" {...rise(i, 0.15)}>
              <header className="bd-sc-head">
                <b className="bd-code">{s.series.code}</b>
                <span className="bd-vs-line">
                  <TeamCrest name={teams[s.a]?.name} className="bd-crest-s" /><span style={{ ["--c" as any]: teams[s.a]?.color }} className="bd-tn">{name(s.a)}</span>
                  <em>vs</em>
                  <span style={{ ["--c" as any]: teams[s.b]?.color }} className="bd-tn">{name(s.b)}</span><TeamCrest name={teams[s.b]?.name} className="bd-crest-s" />
                </span>
                <small>{s.live ? <><i className="bd-live" />On now{s.series.score_a || s.series.score_b ? ` · ${s.series.score_a}–${s.series.score_b}` : ""}</> : s.series.starts_at ? lahoreTime(s.series.starts_at) : ""}</small>
              </header>
              <ul className="bd-sc-lines">
                {lines.length ? lines.map((l, k) => <li key={k} className={`k-${l.kind}`}><i />{l.text}</li>)
                  : <li className="k-none"><i />Little changes in the race, whoever wins.</li>}
              </ul>
            </motion.section>
          );
        })}
      </div>
      <aside className="bd-sc-stand">
        <div className="bd-h">Where everyone stands</div>
        {r.teams.map((t, i) => (
          <motion.div key={t.team} className={`bd-sc-team is-${t.status}`} {...rise(i, 0.3)}>
            <TeamCrest name={teams[t.team]?.name} className="bd-crest-s" />
            <span className="bd-sc-who">
              <b>{name(t.team)}</b>
              <small>{t.status === "in" ? "Into the Grand Final" : t.status === "out" ? `Can't reach the top ${FINALISTS}` : clinchText(t) ?? needsText(t, r, name)}</small>
            </span>
            <span className="mono bd-sc-pct">{t.status === "in" ? "In" : t.status === "out" ? "Out" : chanceText(t.chance)}</span>
          </motion.div>
        ))}
      </aside>
    </div>
  );
}

// ---------------------------------------------------------------- what just changed

/** The group set finished last (by when its last game ended; else the latest in running order). */
function lastFinished(series: Series[], clock: ClockRow[]) {
  const done = series.filter((s) => s.stage === "group" && s.status === "done" && s.score_a !== s.score_b);
  const endOf = (s: Series) => Math.max(0, ...clock.filter((c) => c.series_id === s.id && c.ended_at).map((c) => Date.parse(c.ended_at!)));
  return [...done].sort((a, b) => endOf(b) - endOf(a) || b.position - a.position)[0] ?? null;
}

export function ChangedBoard({ series, teams, r, games, clock }: Base & { r: Road; games: SeriesGame[]; clock: ClockRow[] }) {
  const name = nameOf(teams);
  const last = lastFinished(series, clock);
  const key = JSON.stringify(series.filter((s) => s.stage === "group").map((s) => [s.id, s.status, s.score_a, s.score_b])) + (last?.id ?? "");
  // the road as it was before that set: it back to "still to play"
  const before = useMemo(() => (last ? roadOf(series.map((s) => (s.id === last.id ? { ...s, status: "upcoming" as const, score_a: 0, score_b: 0 } : s)), teams.length) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key, teams.length]);
  if (!last || !before) return <Empty title="No result yet" sub="This shows how every team's chance moved once the first set is finished." />;
  const n = teams.length;
  const a = sideTeam(last, "a", series, n), b = sideTeam(last, "b", series, n);
  const winner = last.score_a > last.score_b ? a : b;
  const maps = games.filter((g) => g.series_id === last.id && g.winner).sort((x, y) => x.game - y.game);
  const was = new Map(before.teams.map((t) => [t.team, t]));
  const rows = r.teams.map((t) => ({ t, b: was.get(t.team)!, d: t.chance - (was.get(t.team)?.chance ?? 0) }));
  const biggest = [...rows].sort((x, y) => Math.abs(y.d) - Math.abs(x.d))[0];
  const news = rows.flatMap(({ t, b: w }) => (t.status !== w?.status && t.status !== "race" ? [{ t: t.team, text: t.status === "in" ? `${name(t.team)} are into the Grand Final` : `${name(t.team)} can't reach the Grand Final any more` , up: t.status === "in" }] : []));
  return (
    <div className="bd-ch">
      <motion.div className="bd-ch-result" initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
        <span className={`bd-ch-side a${winner === a ? " won" : ""}`} style={{ ["--c" as any]: teams[a ?? 0]?.color }}>
          <FitText text={name(a)} className="bd-ch-name" max={40} min={22} /><TeamCrest name={teams[a ?? 0]?.name} className="bd-crest-m" />
        </span>
        <span className="bd-ch-score mono"><small>{last.code}</small>{last.score_a}–{last.score_b}</span>
        <span className={`bd-ch-side b${winner === b ? " won" : ""}`} style={{ ["--c" as any]: teams[b ?? 0]?.color }}>
          <TeamCrest name={teams[b ?? 0]?.name} className="bd-crest-m" /><FitText text={name(b)} className="bd-ch-name" max={40} min={22} />
        </span>
      </motion.div>
      <div className="bd-ch-maps">
        {maps.map((g) => <span key={g.game}>{g.map ?? `Game ${g.game}`}: <b>{name(g.winner === "a" ? a : b)}</b></span>)}
      </div>
      {news.length > 0 && <div className="bd-ch-news">{news.map((x) => <b key={x.t} className={x.up ? "up" : "down"}>{x.text}</b>)}</div>}
      <div className="bd-ch-rows">
        {rows.map(({ t, b: w, d }, i) => {
          const moved = (w?.rank ?? t.rank) - t.rank;
          return (
            <motion.div key={t.team} className={`bd-ch-row is-${t.status}${biggest && biggest.t.team === t.team && Math.abs(d) >= 0.02 ? " is-big" : ""}`} style={{ ["--c" as any]: teams[t.team]?.color }} {...rise(i, 0.35)}>
              <span className="bd-ch-pos">{t.rank}<i className={moved > 0 ? "up" : moved < 0 ? "down" : ""}>{moved > 0 ? `up ${moved}` : moved < 0 ? `down ${-moved}` : ""}</i></span>
              <TeamCrest name={teams[t.team]?.name} className="bd-crest-s" />
              <span className="bd-ch-tn"><b>{name(t.team)}</b>{biggest && biggest.t.team === t.team && Math.abs(d) >= 0.02 && <small>Biggest swing</small>}</span>
              <span className="bd-ch-track">
                <i className="was" style={{ width: pct(w?.chance ?? 0) }} />
                <motion.i className="now" initial={{ width: pct(w?.chance ?? 0) }} animate={{ width: pct(t.chance) }} transition={{ delay: 0.9 + i * 0.08, duration: 1.1, ease: [0.2, 0.8, 0.2, 1] }} />
              </span>
              <span className="mono bd-ch-nums">{t.status === "in" ? "In" : t.status === "out" ? "Out" : <>{chanceText(w?.chance ?? 0)}<em>→</em>{chanceText(t.chance)}</>}</span>
              <span className={`mono bd-ch-d ${Math.round(d * 100) > 0 ? "up" : Math.round(d * 100) < 0 ? "down" : ""}`}>{Math.round(d * 100) === 0 ? "±0" : `${d > 0 ? "+" : "−"}${Math.abs(Math.round(d * 100))}`}</span>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- the race (chart)

export function RaceBoard({ teams, r }: { teams: PublishedTeam[]; r: Road }) {
  const name = nameOf(teams);
  if (!r.played) return <Empty title="The race starts after the first set" sub="Every team's chance of the Grand Final, set by set, shows here as the group stage goes on." />;
  const W = 1340, H = 560, padL = 70, padR = 20, padT = 14, padB = 46;
  const L = r.played + 1;
  const xs = (k: number) => padL + (k * (W - padL - padR)) / Math.max(1, L - 1);
  const ys = (v: number) => padT + (1 - v) * (H - padT - padB);
  const labels = ["Start", ...r.historyCodes];
  const step = Math.ceil(labels.length / 16);
  // labels at the line ends, pushed apart so none overlap
  const ends = r.teams.map((t) => ({ t, y: ys(t.history[t.history.length - 1] ?? t.chance) })).sort((a, b) => a.y - b.y);
  const GAP = 52;
  for (let i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + GAP);
  const over = ends.length ? ends[ends.length - 1].y - (H - padB) : 0;
  if (over > 0) for (const e of ends) e.y -= over;
  for (let i = 0; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, padT + i * GAP);
  return (
    <div className="bd-race">
      <svg className="bd-race-svg" viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden>
        {[0, 0.25, 0.5, 0.75, 1].map((v) => (
          <g key={v}>
            <line x1={padL} x2={W - padR} y1={ys(v)} y2={ys(v)} className={v === 0.5 ? "mid" : "grid"} />
            <text x={padL - 14} y={ys(v) + 6} className="ylab">{Math.round(v * 100)}%</text>
          </g>
        ))}
        {labels.map((l, k) => (k % step === 0 || k === labels.length - 1) && <text key={k} x={xs(k)} y={H - 12} className="xlab">{l}</text>)}
        {r.teams.map((t, i) => {
          const pts = t.history.map((v, k) => `${xs(k)},${ys(v)}`).join(" ");
          const last = t.history.length - 1;
          return (
            <g key={t.team} style={{ ["--c" as any]: teams[t.team]?.color || "#d4ac5a" }} className={`line is-${t.status}`}>
              <motion.polyline points={pts} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.3 + i * 0.12, duration: 1.4, ease: "easeInOut" }} />
              <motion.circle cx={xs(last)} cy={ys(t.history[last])} r={7} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.5 + i * 0.12 }} />
            </g>
          );
        })}
      </svg>
      <div className="bd-race-labels">
        {ends.map(({ t, y }, i) => (
          <motion.div key={t.team} className={`bd-race-lab is-${t.status}`} style={{ top: y - 24, ["--c" as any]: teams[t.team]?.color }} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 1.6 + i * 0.08 }}>
            <TeamCrest name={teams[t.team]?.name} className="bd-crest-s" />
            <span className="bd-race-n"><b>{name(t.team)}</b><i /></span>
            <span className="mono">{t.status === "in" ? "In" : t.status === "out" ? "Out" : chanceText(t.chance)}</span>
          </motion.div>
        ))}
      </div>
      <div className="bd-foot">Each team's chance of the top {FINALISTS} after every set · every game a coin flip · {r.left} set{r.left === 1 ? "" : "s"} left</div>
    </div>
  );
}

// ---------------------------------------------------------------- results grid

export function GridBoard({ series, teams }: Base) {
  const n = teams.length;
  const name = nameOf(teams);
  const grid = resultsGrid(series, n);
  const pts = (t: number) => grid[t].reduce((a, c) => a + (c && c.won !== null ? (c.mine > c.theirs ? (c.theirs ? 2 : 3) : c.mine ? 1 : 0) : 0), 0);
  return (
    <div className="bd-grid" style={{ ["--n" as any]: n }}>
      <div className="bd-grid-row bd-grid-head">
        <span />
        {teams.map((t, j) => <span key={j} style={{ ["--c" as any]: t.color }} className="bd-grid-col"><TeamCrest name={t.name} className="bd-crest-s" /><i /></span>)}
        <span className="bd-grid-pts">Pts</span>
      </div>
      {teams.map((t, i) => (
        <motion.div key={i} className="bd-grid-row" {...rise(i, 0.15)}>
          <span className="bd-grid-team" style={{ ["--c" as any]: t.color }}><TeamCrest name={t.name} className="bd-crest-s" /><FitText text={name(i)} className="bd-grid-name" max={28} min={18} /></span>
          {grid[i].map((c, j) => (
            <span key={j} className={`bd-cell${i === j ? " self" : ""}${c ? ` s-${c.status}` : ""}${c?.won === true ? " w" : c?.won === false ? " l" : ""}`}>
              {i === j ? <i className="bd-cell-x" /> : !c ? "" : c.status === "upcoming" ? <><b>{c.series.code}</b><small>{c.series.starts_at ? lahoreTime(c.series.starts_at) : ""}</small></>
                : c.status === "live" ? <><b className="mono">{c.mine}–{c.theirs}</b><small><i className="bd-live" />Live</small></>
                : <><b className="mono">{c.mine}–{c.theirs}</b><small>{c.series.code}</small></>}
            </span>
          ))}
          <span className="bd-grid-pts mono">{pts(i)}</span>
        </motion.div>
      ))}
      <div className="bd-foot">Read across: the row team's score · green won, red lost · sets still to play show their match and time</div>
    </div>
  );
}

// ---------------------------------------------------------------- team profile

/** Whose profile: ?team=2 or a team name, else the hub's choice, else side A of the set on air (or next). */
export function profileTeam(series: Series[], teams: PublishedTeam[], chosen: number | null): number | null {
  const q = new URLSearchParams(location.search).get("team");
  if (q !== null) {
    const k = Number(q);
    if (Number.isInteger(k) && k >= 1 && k <= teams.length) return k - 1;
    const i = teams.findIndex((t) => t.name.toLowerCase().includes(q.toLowerCase()));
    if (i >= 0) return i;
  }
  if (chosen !== null && chosen >= 0 && chosen < teams.length) return chosen;
  const s = currentSeries(series);
  const a = s ? sideTeam(s, "a", series, teams.length) : null;
  return a !== null && a < teams.length ? a : teams.length ? 0 : null;
}

export function TeamBoard({ series, teams, r, games, clock, team }: Base & { r: Road; games: SeriesGame[]; clock: ClockRow[]; team: number | null }) {
  const stats = useStats();
  if (team === null) return <Empty title="No teams yet" sub="Team profiles show once the teams are published." />;
  const name = nameOf(teams);
  const n = teams.length;
  const p = teamProfile(team, { series, games, clock, teams, road: r });
  const rt = r.teams.find((t) => t.team === team);
  const role = (pl: string) => { const s = stats?.players.find((x) => x.player.trim().toLowerCase() === pl.trim().toLowerCase()); return !s ? null : s.pocket > s.flank ? "Pocket" : s.flank ? "Flank" : null; };
  const mine = series.filter((s) => s.stage !== "show" && (sideTeam(s, "a", series, n) === team || sideTeam(s, "b", series, n) === team)).sort((a, b) => a.position - b.position);
  const vs = (s: Series) => (sideTeam(s, "a", series, n) === team ? sideTeam(s, "b", series, n) : sideTeam(s, "a", series, n));
  const score = (s: Series) => (sideTeam(s, "a", series, n) === team ? [s.score_a, s.score_b] : [s.score_b, s.score_a]);
  const done = mine.filter((s) => s.status === "done"), todo = mine.filter((s) => s.status !== "done");
  const t = teams[team];
  return (
    <div className="bd-tp" style={{ ["--c" as any]: t?.color }}>
      <motion.section className="bd-tp-id" initial={{ opacity: 0, x: -40 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.5 }}>
        <TeamCrest name={t?.name} className="bd-tp-crest" />
        <i className="bd-tp-line" />
        <div className="bd-tp-place">{p.rank ? `${ord(p.rank)} · ` : ""}{p.points} pts · sets {p.sets.w}–{p.sets.l} · maps {p.maps.w}–{p.maps.l}</div>
        {rt && !r.done && (
          <div className="bd-tp-chance">
            {rt.status === "race" ? <b className="mono">{chanceText(rt.chance)}</b> : <b className={`bd-chip ${rt.status}`}>{rt.status === "in" ? "In" : "Out"}</b>}
            <small>{rt.status === "race" ? "Grand Final chance" : rt.status === "in" ? "Into the Grand Final" : `Can't reach the top ${FINALISTS}`}</small>
          </div>
        )}
        {rt && !r.done && rt.status === "race" && <div className="bd-tp-needs">{clinchText(rt) ?? needsText(rt, r, name)}</div>}
        {p.form.length > 0 && <div className="bd-form">{p.form.map((f, k) => <b key={k} className={f}>{f}</b>)}</div>}
      </motion.section>

      <motion.section className="bd-tp-mid" {...rise(0, 0.25)}>
        <div className="bd-h">Players</div>
        {p.players.length ? p.players.map((pl) => (
          <div key={pl.name} className="bd-tp-pl">
            <b>{pl.name}</b>
            <span className="mono">{pl.games ? `${pl.wins}–${pl.games - pl.wins}` : "–"}</span>
            <small>{pl.civ ? <><img src={civEmblem(pl.civ)} alt="" />{pl.civ}</> : "no games yet"}{role(pl.name) ? <em>{role(pl.name)}</em> : null}</small>
          </div>
        )) : <div className="bd-muted">No roster published</div>}
        <div className="bd-h">Their civs</div>
        <div className="bd-tp-civs">
          {p.civs.length ? p.civs.map((c) => <span key={c.name}><img src={civEmblem(c.name)} alt="" /><b>{c.name}</b><small className="mono">{recText(c)}</small></span>) : <span className="bd-muted">No games yet</span>}
        </div>
      </motion.section>

      <motion.section className="bd-tp-right" {...rise(1, 0.35)}>
        <div className="bd-h">Results</div>
        {done.length ? done.map((s) => {
          const [m, o] = score(s);
          return <div key={s.id} className="bd-tp-res"><b className="bd-code">{s.code}</b><span><TeamCrest name={teams[vs(s) ?? 0]?.name} className="bd-crest-xs" />{name(vs(s))}</span><span className={`mono ${m > o ? "w" : "l"}`}>{m}–{o}</span></div>;
        }) : <div className="bd-muted">No sets played yet</div>}
        {todo.length > 0 && <div className="bd-h">Still to play</div>}
        {todo.slice(0, 4).map((s) => (
          <div key={s.id} className="bd-tp-res todo"><b className="bd-code">{s.code}</b><span><TeamCrest name={teams[vs(s) ?? 0]?.name} className="bd-crest-xs" />{vs(s) === null ? "TBD" : name(vs(s))}</span><span>{s.status === "live" ? <><i className="bd-live" />Live</> : s.starts_at ? lahoreTime(s.starts_at) : ""}</span></div>
        ))}
        {p.mapRecs.length > 0 && <div className="bd-h">Maps</div>}
        <div className="bd-tp-maps">
          {p.mapRecs.slice(0, 4).map((m) => { const fm = findMap(m.name); return <span key={m.name}>{fm ? <img src={mapIcon(fm.slug)} alt="" /> : null}<b>{m.name}</b><small className="mono">{recText(m)}</small></span>; })}
        </div>
        {p.avgMinutes ? <div className="bd-tp-avg">Average game <b>{Math.round(p.avgMinutes)} min</b></div> : null}
      </motion.section>
    </div>
  );
}

// ---------------------------------------------------------------- player leaders

/** Finished MVP votes (the top pick of each). */
function useMvpPolls() {
  const [rows, setRows] = useState<Poll[]>([]);
  useEffect(() => {
    let alive = true;
    const load = () => supabase.from("polls").select("*").eq("purpose", "mvp").then(({ data }) => { if (alive && data) setRows(data as Poll[]); });
    load();
    const ch = supabase.channel("mvp-polls-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "*", schema: "public", table: "polls" }, load).subscribe();
    return () => { alive = false; supabase.removeChannel(ch); };
  }, []);
  return rows;
}

function LeaderRow({ l, i, teams, rank, sub }: { l: Leader; i: number; teams: PublishedTeam[]; rank?: number; sub?: string }) {
  return (
    <motion.div className="bd-ld" style={{ ["--c" as any]: l.team !== null ? teams[l.team]?.color : undefined }} {...rise(i, 0.2)}>
      {rank !== undefined && <span className="bd-ld-rank">{rank}</span>}
      <TeamCrest name={l.team !== null ? teams[l.team]?.name : null} className="bd-crest-xs" />
      <span className="bd-ld-who"><b>{l.name}</b>{(sub ?? l.note) && <small>{sub ?? l.note}</small>}</span>
      <span className="mono bd-ld-rec">{l.wins}–{l.games - l.wins}</span>
      <span className="bd-ld-bar"><span><i style={{ width: pct(l.rate) }} /></span><em className="mono">{pct(l.rate)}</em></span>
    </motion.div>
  );
}

export function PlayersBoard({ series, teams }: Base) {
  const stats = useStats();
  const mvp = useMvpPolls();
  const L = useMemo(() => (stats ? playerLeaders(stats, teams, mvp, series) : null), [stats, teams, mvp, series]);
  if (!stats || !L) return null;
  if (!L.most.length) return <Empty title="No games recorded yet" sub="Player leaders show once games are in the game log with their players." />;
  return (
    <div className="bd-pl">
      <section className="bd-col">
        <div className="bd-h">Most wins</div>
        {L.most.map((l, i) => <LeaderRow key={l.name} l={l} i={i} rank={i + 1} teams={teams} />)}
      </section>
      <section className="bd-col">
        <div className="bd-h">Best win rate{L.rateMin > 1 ? ` · ${L.rateMin}+ games` : ""}</div>
        {L.rate.map((l, i) => <LeaderRow key={l.name} l={l} i={i} rank={i + 1} teams={teams} />)}
        {!L.rate.length && <div className="bd-muted">Not enough games yet</div>}
      </section>
      <section className="bd-col narrow">
        <div className="bd-h">Best pocket</div>
        {L.pocket.length ? L.pocket.map((l, i) => <LeaderRow key={l.name} l={l} i={i} teams={teams} sub="as pocket" />) : <div className="bd-muted">Not enough games yet</div>}
        <div className="bd-h">Best flank</div>
        {L.flank.length ? L.flank.map((l, i) => <LeaderRow key={l.name} l={l} i={i} teams={teams} sub="as flank" />) : <div className="bd-muted">Not enough games yet</div>}
        <div className="bd-h">Set MVPs</div>
        {L.mvp.length ? L.mvp.slice(0, 3).map((m, i) => (
          <motion.div key={m.name} className="bd-mvp" style={{ ["--c" as any]: m.team !== null ? teams[m.team]?.color : undefined }} {...rise(i, 0.4)}>
            <TeamCrest name={m.team !== null ? teams[m.team]?.name : null} className="bd-crest-xs" />
            <b>{m.name}</b><small>{m.sets.join(", ")}</small><span className="mono">{m.times}×</span>
          </motion.div>
        )) : <div className="bd-muted">No MVP votes yet</div>}
      </section>
    </div>
  );
}

// ---------------------------------------------------------------- draft meta

export function DraftBoard({ games }: { games: SeriesGame[] }) {
  const stats = useStats();
  const rows = useSeriesDrafts();
  const meta = useMemo(() => {
    if (!stats || !rows) return null;
    const drafts = rows.filter((r) => !r.practice && !r.voided_at && r.result).map((r) => r.result as LiveDraft);
    return draftMeta(drafts, stats, games);
  }, [stats, rows, games]);
  if (!meta) return null;
  if (!meta.drafts && !meta.mapDrafts) return <Empty title="No finished drafts yet" sub="The draft meta shows once the first civ and map drafts are done." />;
  const picked = [...meta.civs].filter((c) => c.picks).sort((a, b) => b.picks - a.picks || b.played - a.played).slice(0, 6);
  const banned = [...meta.civs].filter((c) => c.bans).sort((a, b) => b.bans - a.bans || b.presence - a.presence).slice(0, 6);
  return (
    <div className="bd-dm">
      <section className="bd-col">
        <div className="bd-h">Most picked civs <b className="mono">{meta.drafts} draft{meta.drafts === 1 ? "" : "s"}</b></div>
        {picked.map((c, i) => (
          <motion.div key={c.civ} className="bd-dm-civ" {...rise(i, 0.2)}>
            <img src={civEmblem(c.civ)} alt="" /><b>{c.civ}</b>
            <span className="mono">{c.picks}×</span>
            <small>{c.played ? `won ${pct(c.wins / c.played)} of ${c.played}` : "not played yet"}</small>
          </motion.div>
        ))}
      </section>
      <section className="bd-col">
        <div className="bd-h">Most banned civs</div>
        {banned.map((c, i) => (
          <motion.div key={c.civ} className="bd-dm-civ ban" {...rise(i, 0.25)}>
            <img src={civEmblem(c.civ)} alt="" /><b>{c.civ}</b>
            <span className="mono">{c.bans}×</span>
            <small>picked or banned in {pct(c.presence)}</small>
          </motion.div>
        ))}
        {!banned.length && <div className="bd-muted">No bans yet</div>}
      </section>
      <section className="bd-col narrow">
        {meta.firstBans.length > 0 && <>
          <div className="bd-h">First ban</div>
          <div className="bd-dm-first">
            {meta.firstBans.map((c, i) => (
              <motion.span key={c.civ} {...rise(i, 0.35)}><img src={civEmblem(c.civ)} alt="" /><b>{c.civ}</b><small className="mono">{c.firstBans}×</small></motion.span>
            ))}
          </div>
        </>}
        <div className="bd-h">Maps <b className="mono">{meta.mapDrafts} draft{meta.mapDrafts === 1 ? "" : "s"}</b></div>
        {meta.maps.slice(0, 5).map((m, i) => {
          const fm = findMap(m.map);
          return (
            <motion.div key={m.map} className="bd-dm-map" {...rise(i, 0.4)}>
              {fm ? <img src={mapIcon(fm.slug)} alt="" /> : <i />}
              <b>{m.map}</b>
              <small><em>picked</em> {m.picks} <em>banned</em> {m.bans} <em>played</em> {m.played}</small>
            </motion.div>
          );
        })}
      </section>
    </div>
  );
}

// ---------------------------------------------------------------- records

export function RecordsBoard({ series, teams, games, clock }: Base & { games: SeriesGame[]; clock: ClockRow[] }) {
  const list = useMemo(() => records(series, games, clock, teams).slice(0, 9), [series, games, clock, teams]);
  if (!list.length) return <Empty title="No records yet" sub="Records show once games are played and timed (Start game / End game)." />;
  return (
    <div className={`bd-rec n${Math.min(list.length, 9)}`}>
      {list.map((x, i) => (
        <motion.div key={x.id} className="bd-rec-item" style={{ ["--c" as any]: x.team !== null && x.team !== undefined ? teams[x.team]?.color : undefined }} {...rise(i, 0.15)}>
          <small>{x.label}</small>
          <b className={x.value.length > 11 ? "long" : ""}>{x.value}</b>
          <span>{x.team !== null && x.team !== undefined && <TeamCrest name={teams[x.team]?.name} className="bd-crest-xs" />}{x.detail}</span>
        </motion.div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- today

export function useTodayTitle(series: Series[]) {
  const { day, sets } = todaySets(series);
  if (!day) return "Today";
  const d = new Date(`${day}T12:00:00+05:00`).toLocaleDateString("en-GB", { timeZone: "Asia/Karachi", weekday: "long", day: "numeric", month: "long" });
  const played = sets.filter((s) => s.status === "done").length;
  return `${d} · ${played} of ${sets.length} played`;
}

export function TodayBoard({ series, teams, games, clock }: Base & { games: SeriesGame[]; clock: ClockRow[] }) {
  const n = teams.length;
  const { sets } = todaySets(series);
  if (!sets.length) return <Empty title="No sets with times yet" sub="Today's results show once the sets have their start times." />;
  const ids = new Set(sets.map((s) => s.id));
  const dayGames = games.filter((g) => ids.has(g.series_id) && g.winner);
  const lens = clock.filter((c) => ids.has(c.series_id) && c.ended_at && c.game > 0).map((c) => (Date.parse(c.ended_at!) - Date.parse(c.started_at)) / 1000).filter((x) => x >= 60);
  const next = sets.find((s) => s.status === "upcoming");
  return (
    <div className="bd-td">
      {sets.slice(0, 7).map((s, i) => {
        const a = sideTeam(s, "a", series, n), b = sideTeam(s, "b", series, n);
        const done = s.status === "done";
        const wa = done && s.score_a > s.score_b, wb = done && s.score_b > s.score_a;
        return (
          <motion.div key={s.id} className={`bd-td-row s-${s.status}${s.id === next?.id ? " is-next" : ""}`} {...rise(i, 0.15)}>
            <span className="bd-td-time mono">{s.starts_at ? new Date(s.starts_at).toLocaleTimeString("en-GB", { timeZone: "Asia/Karachi", hour: "numeric", minute: "2-digit", hour12: true }).replace(":00", "") : ""}</span>
            <b className="bd-code">{s.code}</b>
            <span className={`bd-td-side a${wa ? " won" : ""}${wb ? " lost" : ""}`}><FitText text={sideName(s, "a", series, teams)} className="bd-td-name" max={30} min={18} /><TeamCrest name={teamAt(teams, a)?.name} className="bd-crest-s" /></span>
            <span className="bd-td-score mono">{s.status === "upcoming" ? <em>vs</em> : `${s.score_a}–${s.score_b}`}</span>
            <span className={`bd-td-side b${wb ? " won" : ""}${wa ? " lost" : ""}`}><TeamCrest name={teamAt(teams, b)?.name} className="bd-crest-s" /><FitText text={sideName(s, "b", series, teams)} className="bd-td-name" max={30} min={18} /></span>
            <span className="bd-td-st">{s.status === "live" ? <><i className="bd-live" />Live</> : done ? "Final" : s.id === next?.id ? "Up next" : s.stage === "final" ? "Grand Final" : s.stage === "show" ? "Show match" : ""}</span>
          </motion.div>
        );
      })}
      <div className="bd-foot">
        {dayGames.length} game{dayGames.length === 1 ? "" : "s"} played today
        {lens.length ? ` · average ${minutes(lens.reduce((x, y) => x + y, 0) / lens.length)} · longest ${minutes(Math.max(...lens))}` : ""}
      </div>
    </div>
  );
}

