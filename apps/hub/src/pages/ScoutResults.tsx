// /scouting: the Crowd Scouting Report's totals, for anyone (no sign-in), live, in tabs (the tab is in the
// address, #players etc., so a link can open one):
//   Overview         the headline numbers, the crowd's team order, the top 5
//   Players          every rated player, sortable by any skill, filtered by team
//   Skills           the top 5 at each skill, the specialists (one skill well above their others), the all-rounders
//   Teams            each team's four skills (the average of its players), strongest and weakest, its star
//   Talking points   who the crowd is split on, players vs crowd, the best known, hidden gems
//   Crowd vs table   the crowd's team order against the real standings (once sets are played)
// Only totals: never anyone's own answers. Links to /scout while it's open.

import { ArrowRight, ClipboardList, Lock } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useFace } from "../lib/faces";
import { usePublishedTeams, type PublishedTeam } from "../lib/publishedTeams";
import { crowdRanking, crowdTeamOrder, mostSplit, playersVsCrowd, SKILLS, teamGaps, useScoutResults, type ScoutPlayer, type ScoutResults, type Skill } from "../lib/scout";
import { standings, useSeries } from "../lib/series";
import { TeamCrest } from "../lib/teamLogos";
import "../styles/theme.css";
import "./scout.css";

type SortKey = Skill | "overall";
const TABS = [
  { id: "overview", label: "Overview" },
  { id: "players", label: "Players" },
  { id: "skills", label: "Skills" },
  { id: "teams", label: "Teams" },
  { id: "talk", label: "Talking points" },
  { id: "table", label: "Crowd vs table" },
] as const;
type Tab = (typeof TABS)[number]["id"];
const SKILL_TITLE: Record<Skill, string> = { strategy: "The tacticians", macro: "Economy machines", micro: "Micro masters", teamwork: "Team players" };
const n1 = (v: number | null | undefined) => Number(v ?? 0).toFixed(1);
const skillsOf = (p: ScoutPlayer) => SKILLS.map((s) => ({ key: s.key, label: s.label, v: Number(p[s.key] ?? 0) }));

/** One skill clearly above the player's other three: the gap from their average. */
function specialty(p: ScoutPlayer) {
  const sk = skillsOf(p).sort((a, b) => b.v - a.v);
  const rest = sk.slice(1).reduce((a, x) => a + x.v, 0) / 3;
  return { ...sk[0], gap: sk[0].v - rest };
}
/** How even the four skills are (lower = more all-round). */
const spread = (p: ScoutPlayer) => { const v = skillsOf(p).map((x) => x.v); const m = v.reduce((a, b) => a + b, 0) / 4; return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / 4); };

function useTab(): [Tab, (t: Tab) => void] {
  const read = () => (TABS.find((t) => `#${t.id}` === location.hash)?.id ?? "overview") as Tab;
  const [tab, setTab] = useState<Tab>(read);
  useEffect(() => { const on = () => setTab(read()); addEventListener("hashchange", on); return () => removeEventListener("hashchange", on); }, []);
  return [tab, (t) => { history.replaceState(null, "", t === "overview" ? location.pathname : `#${t}`); setTab(t); }];
}

export function ScoutResultsPage() {
  const r = useScoutResults();
  const teams = usePublishedTeams() ?? [];
  const [tab, go] = useTab();

  if (!r) return <div className="sc sr"><p className="muted">Loading…</p></div>;
  const name = (t: number) => teams[t]?.name ?? `Team ${t + 1}`;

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

      <nav className="sr-tabs" role="tablist" aria-label="Views">
        {TABS.map((t) => <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => go(t.id)}>{t.label}</button>)}
      </nav>

      {!r.respondents ? <p className="card card-pad">No ratings yet. {r.open ? "Be the first: tap Add your ratings." : ""}</p> : (
        <div role="tabpanel">
          {tab === "overview" && <Overview r={r} teams={teams} name={name} go={go} />}
          {tab === "players" && <Players r={r} teams={teams} name={name} />}
          {tab === "skills" && <Skills r={r} teams={teams} />}
          {tab === "teams" && <Teams r={r} teams={teams} name={name} />}
          {tab === "talk" && <Talk r={r} teams={teams} name={name} />}
          {tab === "table" && <VsTable r={r} teams={teams} name={name} />}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- pieces

function Face({ p, teams, size = 42 }: { p: ScoutPlayer; teams: PublishedTeam[]; size?: number }) {
  const pl = teams[p.team]?.players.find((x) => x.user_id === p.id);
  const url = useFace({ id: p.id, url: pl?.photo ?? pl?.avatar, name: p.name });
  const style = { width: size, height: size, ["--c" as any]: teams[p.team]?.color };
  return url ? <img className="sc-face" src={url} alt="" width={size} height={size} referrerPolicy="no-referrer" style={style} /> : <span className="sc-face sc-ini" style={style}>{p.name.slice(0, 1).toUpperCase()}</span>;
}

/** A compact line: rank, face, name and team, a value on the right. */
function Line({ p, teams, rank, value, sub }: { p: ScoutPlayer; teams: PublishedTeam[]; rank?: number; value: string; sub?: string }) {
  return (
    <div className="sr-li" style={{ ["--c" as any]: teams[p.team]?.color }}>
      {rank !== undefined && <span className="sr-n">{rank}</span>}
      <Face p={p} teams={teams} size={34} />
      <span className="sr-who"><b>{p.name}</b><small><TeamCrest name={teams[p.team]?.name} size={13} /> {sub ?? teams[p.team]?.name}</small></span>
      <b className="sr-li-val">{value}</b>
    </div>
  );
}

function TeamOrder({ r, teams, name }: { r: ScoutResults; teams: PublishedTeam[]; name: (t: number) => string }) {
  const order = crowdTeamOrder(r);
  const best = Math.max(1, ...order.map((t) => Number(t.rating)));
  return (
    <ol className="sr-teams">
      {order.map((t, i) => (
        <li key={t.team} style={{ ["--c" as any]: teams[t.team]?.color }}>
          <span className="sr-n">{i + 1}</span>
          <TeamCrest name={name(t.team)} size={30} />
          <span className="sr-team-name"><b>{name(t.team)}</b><small>{t.n} rated player{t.n === 1 ? "" : "s"}</small></span>
          <span className="sr-bar"><i style={{ width: `${(Number(t.rating) / best) * 100}%` }} /></span>
          <b className="sr-val">{n1(t.rating)}</b>
        </li>
      ))}
    </ol>
  );
}

// ---------------------------------------------------------------- Overview
function Overview({ r, teams, name, go }: { r: ScoutResults; teams: PublishedTeam[]; name: (t: number) => string; go: (t: Tab) => void }) {
  const top = crowdRanking(r);
  const ratings = r.players.reduce((a, p) => a + p.n, 0);
  const order = crowdTeamOrder(r);
  return (
    <>
      <div className="sr-stats">
        <div><b>{r.respondents}</b><span>{r.respondents === 1 ? "person" : "people"} answered</span></div>
        <div><b>{ratings}</b><span>player ratings</span></div>
        <div><b>{top[0] ? top[0].name : "–"}</b><span>the crowd's #1</span></div>
        <div><b>{order[0] ? name(order[0].team) : "–"}</b><span>the crowd's favourite team</span></div>
      </div>
      <section className="sr-sec">
        <h2>The crowd's team order</h2>
        <p className="muted small">Each team's average rating, from its rated players.</p>
        <TeamOrder r={r} teams={teams} name={name} />
      </section>
      <section className="sr-sec">
        <h2>The top 5</h2>
        <div className="sr-list">{top.slice(0, 5).map((p, i) => <Line key={p.id} p={p} teams={teams} rank={i + 1} value={n1(p.overall)} />)}</div>
        <button className="btn btn-ghost btn-sm sr-more" onClick={() => go("players")}>Every player <ArrowRight size={14} /></button>
      </section>
    </>
  );
}

// ---------------------------------------------------------------- Players
function Players({ r, teams, name }: { r: ScoutResults; teams: PublishedTeam[]; name: (t: number) => string }) {
  const [sort, setSort] = useState<SortKey>("overall");
  const [team, setTeam] = useState<number | null>(null);
  const players = useMemo(() => r.players.filter((p) => p.shown && p.overall !== null && (team === null || p.team === team)).sort((a, b) => Number(b[sort]) - Number(a[sort]) || Number(b.overall) - Number(a.overall)), [r, sort, team]);
  return (
    <section className="sr-sec">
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
  );
}

function PlayerRow({ p, rank, teams, sort }: { p: ScoutPlayer; rank: number; teams: PublishedTeam[]; sort: SortKey }) {
  return (
    <div className="sr-player" style={{ ["--c" as any]: teams[p.team]?.color }}>
      <span className="sr-n">{rank}</span>
      <Face p={p} teams={teams} />
      <span className="sr-who"><b>{p.name}</b><small><TeamCrest name={teams[p.team]?.name} size={14} /> {teams[p.team]?.name} · {p.n} rating{p.n === 1 ? "" : "s"}</small></span>
      <span className="sr-skills">
        {SKILLS.map((s) => (
          <span key={s.key} className={`sr-skill${sort === s.key ? " is-sort" : ""}`}>
            <em>{s.label}</em><span className="sr-bar"><i style={{ width: `${(Number(p[s.key]) / 10) * 100}%` }} /></span><b>{n1(p[s.key])}</b>
          </span>
        ))}
      </span>
      <b className={`sr-overall${sort === "overall" ? " is-sort" : ""}`}>{n1(p.overall)}<small>overall</small></b>
    </div>
  );
}

// ---------------------------------------------------------------- Skills
function Skills({ r, teams }: { r: ScoutResults; teams: PublishedTeam[] }) {
  const shown = r.players.filter((p) => p.shown && p.overall !== null);
  const specialists = shown.map((p) => ({ p, s: specialty(p) })).filter((x) => x.s.gap >= 0.75).sort((a, b) => b.s.gap - a.s.gap).slice(0, 6);
  const allRound = [...shown].filter((p) => Number(p.overall) >= 6).sort((a, b) => spread(a) - spread(b)).slice(0, 4);
  return (
    <>
      <div className="sr-grid">
        {SKILLS.map((s) => (
          <section key={s.key} className="sr-sec sr-card">
            <h2>{SKILL_TITLE[s.key]}</h2>
            <p className="muted small">The top 5 at {s.label.toLowerCase()}: {s.hint.toLowerCase()}.</p>
            <div className="sr-list">{[...shown].sort((a, b) => Number(b[s.key]) - Number(a[s.key])).slice(0, 5).map((p, i) => <Line key={p.id} p={p} teams={teams} rank={i + 1} value={n1(p[s.key])} />)}</div>
          </section>
        ))}
      </div>
      <section className="sr-sec">
        <h2>Specialists</h2>
        <p className="muted small">One skill well above their other three.</p>
        {specialists.length
          ? <div className="sr-list">{specialists.map(({ p, s }) => <Line key={p.id} p={p} teams={teams} value={`+${s.gap.toFixed(1)}`} sub={`${s.label} ${s.v.toFixed(1)}, the rest ${(s.v - s.gap).toFixed(1)} on average`} />)}</div>
          : <p className="muted small">Nobody stands out at just one skill yet.</p>}
      </section>
      <section className="sr-sec">
        <h2>All-rounders</h2>
        <p className="muted small">Good at everything: the most even four skills among those rated 6 or more.</p>
        {allRound.length
          ? <div className="sr-list">{allRound.map((p) => <Line key={p.id} p={p} teams={teams} value={n1(p.overall)} sub={skillsOf(p).map((x) => x.v.toFixed(1)).join(" · ")} />)}</div>
          : <p className="muted small">Not enough ratings yet.</p>}
      </section>
    </>
  );
}

// ---------------------------------------------------------------- Teams
function Teams({ r, teams, name }: { r: ScoutResults; teams: PublishedTeam[]; name: (t: number) => string }) {
  const order = crowdTeamOrder(r);
  const ids = [...order.map((t) => t.team), ...teams.map((_, i) => i).filter((i) => !order.some((t) => t.team === i))];
  return (
    <div className="sr-grid">
      {ids.map((t, i) => {
        const ps = r.players.filter((p) => p.team === t && p.shown && p.overall !== null);
        const avg = (k: Skill) => (ps.length ? ps.reduce((a, p) => a + Number(p[k]), 0) / ps.length : 0);
        const sk = SKILLS.map((s) => ({ ...s, v: avg(s.key) }));
        const strong = [...sk].sort((a, b) => b.v - a.v)[0], weak = [...sk].sort((a, b) => a.v - b.v)[0];
        const star = [...ps].sort((a, b) => Number(b.overall) - Number(a.overall))[0];
        return (
          <section key={t} className="sr-sec sr-card sr-teamcard" style={{ ["--c" as any]: teams[t]?.color }}>
            <h2><span className="sr-n">{order.some((o) => o.team === t) ? i + 1 : "–"}</span><TeamCrest name={name(t)} size={30} /> {name(t)}</h2>
            {ps.length ? (
              <>
                {sk.map((s) => (
                  <div key={s.key} className="sr-skill sr-skill-wide"><em>{s.label}</em><span className="sr-bar"><i style={{ width: `${s.v * 10}%` }} /></span><b>{s.v.toFixed(1)}</b></div>
                ))}
                <p className="small sr-note">Strongest at <b>{strong.label.toLowerCase()}</b>{strong.key !== weak.key ? <>, weakest at <b>{weak.label.toLowerCase()}</b></> : null}. Star: <b>{star.name}</b> ({n1(star.overall)}).</p>
              </>
            ) : <p className="muted small">No ratings for this team yet.</p>}
          </section>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- Talking points
function Talk({ r, teams, name }: { r: ScoutResults; teams: PublishedTeam[]; name: (t: number) => string }) {
  const shown = r.players.filter((p) => p.shown && p.overall !== null);
  const split = mostSplit(r, 4).filter((p) => Number(p.split) > 0);
  const pvc = playersVsCrowd(r, 4);
  const known = [...shown].sort((a, b) => b.n - a.n || Number(b.overall) - Number(a.overall)).slice(0, 5);
  const maxN = Math.max(1, ...shown.map((p) => p.n));
  const gems = [...shown].filter((p) => p.n <= Math.max(1, Math.ceil(maxN / 2)) && Number(p.overall) >= 7).sort((a, b) => Number(b.overall) - Number(a.overall)).slice(0, 4);
  return (
    <div className="sr-grid">
      <section className="sr-sec sr-card">
        <h2>The crowd is split on</h2>
        <p className="muted small">The widest spread of ratings: some rate them high, others low.</p>
        {split.length ? <div className="sr-list">{split.map((p) => <Line key={p.id} p={p} teams={teams} value={`±${n1(p.split)}`} sub={`${n1(p.overall)} on average`} />)}</div> : <p className="muted small">Everyone agrees so far.</p>}
      </section>
      <section className="sr-sec sr-card">
        <h2>Players vs the crowd</h2>
        <p className="muted small">Where the players rate someone differently from everyone else.</p>
        {pvc.length ? <div className="sr-list">{pvc.map(({ p, gap }) => <Line key={p.id} p={p} teams={teams} value={`${gap > 0 ? "+" : ""}${gap.toFixed(1)}`} sub={`players ${n1(p.by_players)} · crowd ${n1(p.crowd)}`} />)}</div> : <p className="muted small">Shows once both players and spectators have rated the same people.</p>}
      </section>
      <section className="sr-sec sr-card">
        <h2>The best known</h2>
        <p className="muted small">Rated by the most people.</p>
        <div className="sr-list">{known.map((p) => <Line key={p.id} p={p} teams={teams} value={`${p.n}`} sub={`${name(p.team)} · ${n1(p.overall)} overall`} />)}</div>
      </section>
      <section className="sr-sec sr-card">
        <h2>Hidden gems</h2>
        <p className="muted small">Fewer people know them, but those who do rate them 7 or more.</p>
        {gems.length ? <div className="sr-list">{gems.map((p) => <Line key={p.id} p={p} teams={teams} value={n1(p.overall)} sub={`${p.n} rating${p.n === 1 ? "" : "s"} · ${name(p.team)}`} />)}</div> : <p className="muted small">None yet.</p>}
      </section>
    </div>
  );
}

// ---------------------------------------------------------------- Crowd vs table
function VsTable({ r, teams, name }: { r: ScoutResults; teams: PublishedTeam[]; name: (t: number) => string }) {
  const series = useSeries() ?? [];
  const played = series.filter((s) => s.stage === "group" && s.status === "done").length;
  const table = standings(series, teams.length);
  const gaps = teamGaps(r, table.map((x) => x.team));
  const row = (t: number) => table.find((x) => x.team === t);
  return (
    <section className="sr-sec">
      <h2>Expectations vs reality</h2>
      <p className="muted small">{played ? `The real table after ${played} set${played === 1 ? "" : "s"}, against where the crowd put each team.` : "No sets played yet: once the group stage starts, this shows who's doing better or worse than the crowd expected."}</p>
      <div className="sr-vs">
        <div className="sr-vs-head"><span>Table</span><span>Team</span><span>Crowd</span></div>
        {gaps.map((g) => (
          <div key={g.team} className="sr-vs-row" style={{ ["--c" as any]: teams[g.team]?.color }}>
            <span className="sr-n">{g.place}</span>
            <span className="sr-team-name"><span className="sr-vs-team"><TeamCrest name={name(g.team)} size={24} /> <b>{name(g.team)}</b></span>
              <small>{row(g.team) ? `${row(g.team)!.points} pts · ${row(g.team)!.wins}–${row(g.team)!.losses}` : ""}
                {played > 0 && g.crowdPlace !== null && <span className={`sr-gap ${g.gap > 0 ? "up" : g.gap < 0 ? "down" : ""}`}> · {g.gap > 0 ? `▲ ${g.gap} better than expected` : g.gap < 0 ? `▼ ${-g.gap} worse than expected` : "as expected"}</span>}</small></span>
            <span className="sr-n">{g.crowdPlace ?? "–"}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
