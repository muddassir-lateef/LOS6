// /scouting: the Crowd Scouting Report's totals, for anyone (no sign-in), live. The crowd's team order
// (each team's average rating), every rated player's Strategy, Macro, Micro, Teamwork and overall (sort
// by any of them, filter by team), who the crowd is split on, and where the players see someone
// differently from the crowd. Only totals: never anyone's own answers. Links to /scout while it's open.

import { ArrowRight, ClipboardList, Lock } from "lucide-react";
import { useMemo, useState } from "react";
import { useFace } from "../lib/faces";
import { usePublishedTeams, type PublishedTeam } from "../lib/publishedTeams";
import { crowdTeamOrder, mostSplit, playersVsCrowd, SKILLS, useScoutResults, type ScoutPlayer, type Skill } from "../lib/scout";
import { TeamCrest } from "../lib/teamLogos";
import "../styles/theme.css";
import "./scout.css";

type SortKey = Skill | "overall";

export function ScoutResultsPage() {
  const r = useScoutResults();
  const teams = usePublishedTeams() ?? [];
  const [sort, setSort] = useState<SortKey>("overall");
  const [team, setTeam] = useState<number | null>(null);
  const name = (t: number) => teams[t]?.name ?? `Team ${t + 1}`;
  const players = useMemo(() => (r ? r.players.filter((p) => p.shown && p.overall !== null && (team === null || p.team === team)).sort((a, b) => Number(b[sort]) - Number(a[sort]) || Number(b.overall) - Number(a.overall)) : []), [r, sort, team]);

  if (!r) return <div className="sc sr"><p className="muted">Loading…</p></div>;
  const order = crowdTeamOrder(r);
  const split = mostSplit(r, 3);
  const pvc = playersVsCrowd(r, 3);
  const best = Math.max(1, ...order.map((t) => Number(t.rating)));

  return (
    <div className="sc sr">
      <header className="sc-hero">
        <span className="sc-kicker">League of Shaheens VI</span>
        <h1>What the crowd thinks</h1>
        <p>The Crowd Scouting Report: how {r.respondents} {r.respondents === 1 ? "person rates" : "people rate"} every player's Strategy, Macro, Micro and Teamwork, from 1 (under 1000 Elo) to 10 (2000+). Totals only, live.</p>
        {r.open
          ? <a className="btn btn-primary sr-cta" href="/scout"><ClipboardList size={16} /> Add your ratings <ArrowRight size={15} /></a>
          : <p className="sc-locked"><Lock size={15} /> The report is closed: these are the crowd's final ratings.</p>}
      </header>

      {!r.respondents ? <p className="card card-pad">No ratings yet. {r.open ? "Be the first: tap Add your ratings." : ""}</p> : (
        <>
          {order.length > 0 && (
            <section className="sr-sec">
              <h2>The crowd's team order</h2>
              <p className="muted small">Each team's average rating, from its rated players.</p>
              <ol className="sr-teams">
                {order.map((t, i) => (
                  <li key={t.team} style={{ ["--c" as any]: teams[t.team]?.color }}>
                    <span className="sr-n">{i + 1}</span>
                    <TeamCrest name={name(t.team)} size={30} />
                    <span className="sr-team-name"><b>{name(t.team)}</b><small>{t.n} rated player{t.n === 1 ? "" : "s"}</small></span>
                    <span className="sr-bar"><i style={{ width: `${(Number(t.rating) / best) * 100}%` }} /></span>
                    <b className="sr-val">{Number(t.rating).toFixed(1)}</b>
                  </li>
                ))}
              </ol>
            </section>
          )}

          <section className="sr-sec">
            <h2>Every player</h2>
            <div className="sr-filters">
              <div className="sr-chips" role="group" aria-label="Sort by">
                <span className="muted xs">Sort</span>
                {(["overall", ...SKILLS.map((s) => s.key)] as SortKey[]).map((k) => (
                  <button key={k} className={`chip ${sort === k ? "is-on" : ""}`} aria-pressed={sort === k} onClick={() => setSort(k)}>{k === "overall" ? "Overall" : SKILLS.find((s) => s.key === k)!.label}</button>
                ))}
              </div>
              <div className="sr-chips" role="group" aria-label="Team">
                <span className="muted xs">Team</span>
                <button className={`chip ${team === null ? "is-on" : ""}`} aria-pressed={team === null} onClick={() => setTeam(null)}>All</button>
                {teams.map((t, i) => <button key={i} className={`chip ${team === i ? "is-on" : ""}`} aria-pressed={team === i} onClick={() => setTeam(i)}>{t.name}</button>)}
              </div>
            </div>
            <div className="sr-players">
              {players.map((p, i) => <PlayerRow key={p.id} p={p} rank={i + 1} teams={teams} sort={sort} />)}
              {!players.length && <p className="muted small">Nobody rated yet{team !== null ? ` in ${name(team)}` : ""}.</p>}
            </div>
          </section>

          {(split.length > 0 || pvc.length > 0) && (
            <section className="sr-sec sr-two">
              {split.length > 0 && (
                <div>
                  <h2>The crowd is split on</h2>
                  <p className="muted small">The widest spread of ratings: some rate them high, others low.</p>
                  {split.map((p) => <p key={p.id} className="sr-line"><TeamCrest name={name(p.team)} size={20} /><b>{p.name}</b><span className="muted">{Number(p.overall).toFixed(1)} average, ± {Number(p.split).toFixed(1)}</span></p>)}
                </div>
              )}
              {pvc.length > 0 && (
                <div>
                  <h2>Players vs the crowd</h2>
                  <p className="muted small">Where the players rate someone differently from everyone else.</p>
                  {pvc.map(({ p, gap }) => <p key={p.id} className="sr-line"><TeamCrest name={name(p.team)} size={20} /><b>{p.name}</b><span className="muted">players {Number(p.by_players).toFixed(1)} · crowd {Number(p.crowd).toFixed(1)} ({gap > 0 ? "+" : ""}{gap.toFixed(1)})</span></p>)}
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}

function PlayerRow({ p, rank, teams, sort }: { p: ScoutPlayer; rank: number; teams: PublishedTeam[]; sort: SortKey }) {
  const pl = teams[p.team]?.players.find((x) => x.user_id === p.id);
  const url = useFace({ id: p.id, url: pl?.photo ?? pl?.avatar, name: p.name });
  const color = teams[p.team]?.color;
  return (
    <div className="sr-player" style={{ ["--c" as any]: color }}>
      <span className="sr-n">{rank}</span>
      {url ? <img className="sc-face" src={url} alt="" width={42} height={42} referrerPolicy="no-referrer" style={{ width: 42, height: 42 }} /> : <span className="sc-face sc-ini" style={{ width: 42, height: 42 }}>{p.name.slice(0, 1).toUpperCase()}</span>}
      <span className="sr-who"><b>{p.name}</b><small><TeamCrest name={teams[p.team]?.name} size={14} /> {teams[p.team]?.name} · {p.n} rating{p.n === 1 ? "" : "s"}</small></span>
      <span className="sr-skills">
        {SKILLS.map((s) => (
          <span key={s.key} className={`sr-skill${sort === s.key ? " is-sort" : ""}`}>
            <em>{s.label}</em><span className="sr-bar"><i style={{ width: `${(Number(p[s.key]) / 10) * 100}%` }} /></span><b>{Number(p[s.key]).toFixed(1)}</b>
          </span>
        ))}
      </span>
      <b className={`sr-overall${sort === "overall" ? " is-sort" : ""}`}>{Number(p.overall).toFixed(1)}<small>overall</small></b>
    </div>
  );
}
