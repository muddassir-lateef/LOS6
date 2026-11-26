// /scouting: the Crowd Scouting Report's totals, for anyone (no sign-in), live, in the spectator site's frame
// (PublicShell) with tabs (the tab is in the address, #players etc., so a link can open one):
//   Overview         headline numbers, the crowd's team order, the top 10 as a bar chart
//   Players          a scatter of any two skills (a dot per player in team colour), then every player, sortable
//   Skills           the top 5 at each skill, the specialists, the all-rounders
//   Teams            a heat map (teams × skills), then each team's four skills, strongest and weakest, its star
//   Talking points   how sure the crowd is (each player's average with the spread), split, players vs crowd,
//                    the best known, hidden gems
//   Crowd vs table   a slope chart: the crowd's team order against the real standings
//   Compare          two players or two teams side by side (ScoutCompare.tsx); #compare/p:<id>/t:<i>
// A team opens its own page (#team/<i>, ScoutCompare.tsx: against the field, who carries and who drags).
// Only totals: never anyone's own answers. Links to /scout while it's open.

import { ArrowLeftRight, ArrowRight, ClipboardList, Lock, Shuffle } from "lucide-react";
import { Compare, TeamDetail, TeamProfiles } from "./ScoutCompare";
import { useCaptains } from "../lib/captains";
import { Lines, PicMemes, RoastCtx, rotate, useRoast } from "../components/BanterKit";
import { teamJabs } from "../lib/jabs";
import { fieldRoasts, isUrdu, playerRoasts, teamRoasts, type PicMeme } from "../lib/roastBank";
import { roastInput, type RoastInput } from "../lib/roastInput";
import { useEffect, useMemo, useState } from "react";
import { PublicShell, PubTitle } from "../components/PublicShell";
import { useFace } from "../lib/faces";
import { usePublishedTeams, type PublishedTeam } from "../lib/publishedTeams";
import { SkillRadar } from "../components/SkillRadar";
import { crowdRanking, crowdTeamOrder, mostSplit, playersVsCrowd, SCOUT_TABS, scoutTabHref, SKILLS, teamGaps, useScoutResults, type ScoutPlayer, type ScoutResults, type ScoutTab, type Skill } from "../lib/scout";
import { standings, useSeries } from "../lib/series";
import { TeamCrest } from "../lib/teamLogos";
import "./scout.css";

type SortKey = Skill | "overall";
const TABS = SCOUT_TABS;
type Tab = Exclude<ScoutTab, "rate">;
const SKILL_TITLE: Record<Skill, string> = { strategy: "The tacticians", macro: "Economy machines", micro: "Army generals", teamwork: "Team players" };
const n1 = (v: number | null | undefined) => Number(v ?? 0).toFixed(1);
const skillsOf = (p: ScoutPlayer) => SKILLS.map((s) => ({ key: s.key, label: s.label, v: Number(p[s.key] ?? 0) }));
const shownOf = (r: ScoutResults) => r.players.filter((p) => p.shown && p.overall !== null);

function specialty(p: ScoutPlayer) {
  const sk = skillsOf(p).sort((a, b) => b.v - a.v);
  const rest = sk.slice(1).reduce((a, x) => a + x.v, 0) / 3;
  return { ...sk[0], gap: sk[0].v - rest };
}
const spread = (p: ScoutPlayer) => { const v = skillsOf(p).map((x) => x.v); const m = v.reduce((a, b) => a + b, 0) / 4; return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / 4); };

/** Where the page is: a tab, a team's page (#team/3) or a comparison (#compare/p:<id>/p:<id>). */
type Route = { tab: Tab; team: number | null; sel: string[] };
function readRoute(): Route {
  const [head, ...rest] = decodeURIComponent(location.hash.slice(1)).split("/");
  if (head === "team" && /^\d+$/.test(rest[0] ?? "")) return { tab: "teams", team: Number(rest[0]), sel: [] };
  if (head === "compare") return { tab: "compare", team: null, sel: rest.filter(Boolean).slice(0, 2) };
  return { tab: (TABS.find((t) => t.id === head)?.id ?? "overview") as Tab, team: null, sel: [] };
}
/** Page navigation: tabs replace the address; a team's page and a comparison are new entries (Back returns). */
export type Nav = { go: (t: Tab) => void; team: (t: number) => void; compare: (sel: string[], replace?: boolean) => void };
function useRoute(): [Route, Nav] {
  const [route, setRoute] = useState<Route>(readRoute);
  useEffect(() => { const on = () => setRoute(readRoute()); addEventListener("hashchange", on); return () => removeEventListener("hashchange", on); }, []);
  const set = (hash: string, push: boolean) => {
    if (push) history.pushState(null, "", hash || location.pathname); else history.replaceState(null, "", hash || location.pathname);
    setRoute(readRoute());
    scrollTo({ top: Math.min(scrollY, 300), behavior: "smooth" });
  };
  return [route, {
    go: (t) => set(t === "overview" ? "" : `#${t}`, false),
    team: (t) => set(`#team/${t}`, true),
    compare: (sel, replace) => set(`#compare/${sel.join("/")}`, !replace),
  }];
}

export function ScoutResultsPage() {
  const r = useScoutResults();
  const teams = usePublishedTeams() ?? [];
  const captains = useCaptains();
  const [route, nav] = useRoute();
  const series = useSeries();
  const roast = useMemo(() => (r && teams.length ? roastInput(r, teams.map((t) => t.name), captains, series ?? []) : null), [r, teams, captains, series]);
  const { tab } = route;
  const go = nav.go;
  const name = (t: number) => teams[t]?.name ?? `Team ${t + 1}`;
  const sub = r ? <>How {r.respondents} {r.respondents === 1 ? "person rates" : "people rate"} every player's <b>Strategy</b>, <b>Economy</b>, <b>Army</b> and <b>Teamwork</b>, from 1 (under 1000 Elo) to 10 (2000+). Totals only, live.</> : "Loading…";
  const cta = r?.open
    ? <a className="btn btn-primary" href="/scout"><ClipboardList size={16} /> Add your ratings <ArrowRight size={15} /></a>
    : r ? <span className="pub-countdown"><Lock size={15} /> Closed: the crowd's final ratings</span> : null;

  return (
    <RoastCtx.Provider value={roast}>
    <PublicShell kicker="What the crowd thinks" title="Crowd scouting" sub={sub} cta={cta} tabs={TABS} tab={tab} onTab={(t) => (t === "rate" ? (location.href = scoutTabHref(t)) : go(t))}>
      {!r ? <p className="muted">Loading…</p> : !r.respondents ? <div className="psh-panel"><p>No ratings yet. {r.open ? "Be the first: tap Add your ratings." : ""}</p></div> : (
        <div className="sr" role="tabpanel">
          {tab === "overview" && <Overview r={r} teams={teams} name={name} go={go} nav={nav} />}
          {tab === "players" && <Players r={r} teams={teams} name={name} nav={nav} />}
          {tab === "skills" && <Skills r={r} teams={teams} />}
          {tab === "teams" && route.team === null && <Teams r={r} teams={teams} name={name} nav={nav} />}
          {tab === "teams" && route.team !== null && <TeamDetail r={r} teams={teams} t={route.team} name={name} captain={captains?.get(route.team) ?? null} back={() => go("teams")} compare={(a) => nav.compare(a.startsWith("t:") ? [a, `t:${a === "t:0" ? 1 : 0}`] : [a])} />}
          {tab === "talk" && <Talk r={r} teams={teams} name={name} />}
          {tab === "roasts" && <Roasts teams={teams} name={name} />}
          {tab === "memes" && <Memes teams={teams} />}
          {tab === "table" && <VsTable r={r} teams={teams} name={name} />}
          {tab === "compare" && <Compare r={r} teams={teams} name={name} sel={route.sel.length ? route.sel : defaultPair(r)} setSel={(s) => nav.compare(s, true)} />}
        </div>
      )}
    </PublicShell>
    </RoastCtx.Provider>
  );
}

// ---------------------------------------------------------------- pieces

function Face({ p, teams, size = 42 }: { p: ScoutPlayer; teams: PublishedTeam[]; size?: number }) {
  const pl = teams[p.team]?.players.find((x) => x.user_id === p.id);
  const url = useFace({ id: p.id, url: pl?.photo ?? pl?.avatar, name: p.name });
  const style = { width: size, height: size, ["--c" as any]: teams[p.team]?.color };
  return url ? <img className="sc-face" src={url} alt="" width={size} height={size} referrerPolicy="no-referrer" style={style} /> : <span className="sc-face sc-ini" style={style}>{p.name.slice(0, 1).toUpperCase()}</span>;
}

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

/** A tooltip that follows the pointer over a chart. */
function useTip() {
  const [tip, setTip] = useState<{ x: number; y: number; html: React.ReactNode } | null>(null);
  const on = (e: React.PointerEvent, html: React.ReactNode) => { const b = (e.currentTarget as Element).closest(".sr-chart")!.getBoundingClientRect(); setTip({ x: e.clientX - b.left, y: e.clientY - b.top, html }); };
  const el = tip && <div className="sr-tip" style={{ left: tip.x, top: tip.y }}>{tip.html}</div>;
  return { on, off: () => setTip(null), el };
}

// ---------------------------------------------------------------- Overview
/** Before anything is picked: the crowd's top two players. */
function defaultPair(r: ScoutResults) { return crowdRanking(r).slice(0, 2).map((p) => `p:${p.id}`); }

function Overview({ r, teams, name, go, nav }: { r: ScoutResults; teams: PublishedTeam[]; name: (t: number) => string; go: (t: Tab) => void; nav: Nav }) {
  const top = crowdRanking(r);
  const ratings = r.players.reduce((a, p) => a + p.n, 0);
  const order = crowdTeamOrder(r);
  const best = Math.max(1, ...order.map((t) => Number(t.rating)));
  return (
    <>
      <div className="sr-stats">
        <div><b>{r.respondents}</b><span>{r.respondents === 1 ? "person" : "people"} answered</span></div>
        <div><b>{ratings}</b><span>player ratings</span></div>
        <div><b>{top[0]?.name ?? "–"}</b><span>the crowd's #1</span></div>
        <div><b>{order[0] ? name(order[0].team) : "–"}</b><span>the crowd's favourite</span></div>
      </div>
      <div className="sr-two">
        <section className="psh-panel">
          <h3>The crowd's team order</h3>
          <p className="muted small">Each team's average player rating. Tap a team for its page.</p>
          <ol className="sr-teams">
            {order.map((t, i) => (
              <li key={t.team} className="sr-click" role="link" tabIndex={0} onClick={() => nav.team(t.team)} onKeyDown={(e) => e.key === "Enter" && nav.team(t.team)} style={{ ["--c" as any]: teams[t.team]?.color }}>
                <span className="sr-n">{i + 1}</span>
                <TeamCrest name={name(t.team)} size={30} />
                <span className="sr-team-name"><b>{name(t.team)}</b><small>{t.n} rated player{t.n === 1 ? "" : "s"}</small></span>
                <span className="sr-bar"><i style={{ width: `${(Number(t.rating) / best) * 100}%` }} /></span>
                <b className="sr-val">{n1(t.rating)}</b>
              </li>
            ))}
          </ol>
        </section>
        <section className="psh-panel">
          <h3>The top 10</h3>
          <p className="muted small">Overall rating: the average of the four skills.</p>
          <TopBars players={top.slice(0, 10)} teams={teams} />
          <button className="btn btn-ghost btn-sm sr-more" onClick={() => go("players")}>Every player <ArrowRight size={14} /></button>
        </section>
      </div>
      <FieldRoast n={3} />
    </>
  );
}

/** Horizontal bars, 0–10, the player's name on the left and the value at the end. */
function TopBars({ players, teams }: { players: ScoutPlayer[]; teams: PublishedTeam[] }) {
  return (
    <div className="sr-hbars" role="img" aria-label="The top players' ratings">
      {players.map((p, i) => (
        <div key={p.id} className="sr-hbar" style={{ ["--c" as any]: teams[p.team]?.color }} title={`${p.name}: ${n1(p.overall)} (${p.n} rating${p.n === 1 ? "" : "s"})`}>
          <span className="sr-hbar-l"><i>{i + 1}</i>{p.name}</span>
          <span className="sr-hbar-track"><span className="sr-hbar-fill" style={{ width: `${(Number(p.overall) / 10) * 100}%` }} /></span>
          <b>{n1(p.overall)}</b>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- Players
function Players({ r, teams, name, nav }: { r: ScoutResults; teams: PublishedTeam[]; name: (t: number) => string; nav: Nav }) {
  const [sort, setSort] = useState<SortKey>("overall");
  const [team, setTeam] = useState<number | null>(null);
  const [x, setX] = useState<Skill>("micro");
  const [y, setY] = useState<Skill>("strategy");
  const all = shownOf(r);
  const players = useMemo(() => all.filter((p) => team === null || p.team === team).sort((a, b) => Number(b[sort]) - Number(a[sort]) || Number(b.overall) - Number(a.overall)), [r, sort, team]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <PubTitle kicker="Sort and filter" title="Every player" />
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
        {players.map((p, i) => <PlayerRow key={p.id} p={p} rank={i + 1} teams={teams} sort={sort} onCompare={() => nav.compare([`p:${p.id}`, ...defaultPair(r).filter((x) => x !== `p:${p.id}`).slice(0, 1)])} />)}
        {!players.length && <p className="muted small">Nobody rated yet{team !== null ? ` in ${name(team)}` : ""}.</p>}
      </div>
      <section className="psh-panel">
        <h3>Skill map</h3>
        <p className="muted small">Each dot is a player, in their team's colour. Pick the two skills to compare: top right is strong at both.</p>
        <div className="sr-chips">
          <span className="muted xs">Across</span>
          {SKILLS.map((s) => <button key={s.key} className={`chip ${x === s.key ? "is-on" : ""}`} aria-pressed={x === s.key} onClick={() => setX(s.key)} disabled={y === s.key}>{s.label}</button>)}
        </div>
        <div className="sr-chips">
          <span className="muted xs">Up</span>
          {SKILLS.map((s) => <button key={s.key} className={`chip ${y === s.key ? "is-on" : ""}`} aria-pressed={y === s.key} onClick={() => setY(s.key)} disabled={x === s.key}>{s.label}</button>)}
        </div>
        <Scatter players={all} teams={teams} x={x} y={y} highlight={team} />
        <TeamKey teams={teams} />
      </section>
    </>
  );
}

function TeamKey({ teams }: { teams: PublishedTeam[] }) {
  return <div className="sr-key">{teams.map((t, i) => <span key={i}><i style={{ background: t.color }} />{t.name}</span>)}</div>;
}

/** A scatter of two skills, 1–10 each, a dot per player; the highlighted team's dots stay bright. */
function Scatter({ players, teams, x, y, highlight }: { players: ScoutPlayer[]; teams: PublishedTeam[]; x: Skill; y: Skill; highlight: number | null }) {
  const W = 640, H = 400, L = 44, R = 16, T = 14, B = 40;
  const sx = (v: number) => L + ((v - 1) / 9) * (W - L - R), sy = (v: number) => H - B - ((v - 1) / 9) * (H - T - B);
  const tip = useTip();
  const label = (k: Skill) => SKILLS.find((s) => s.key === k)!.label;
  // the five best on x + y get their names next to their dots
  const named = new Set([...players].sort((a, b) => Number(b[x]) + Number(b[y]) - Number(a[x]) - Number(a[y])).slice(0, 5).map((p) => p.id));
  return (
    <div className="sr-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Players by ${label(x)} (across) and ${label(y)} (up)`}>
        {[1, 4, 7, 10].map((v) => (
          <g key={v} className="sr-grid">
            <line x1={sx(v)} x2={sx(v)} y1={T} y2={H - B} /><line x1={L} x2={W - R} y1={sy(v)} y2={sy(v)} />
            <text x={sx(v)} y={H - B + 18} textAnchor="middle">{v}</text>
            <text x={L - 10} y={sy(v) + 4} textAnchor="end">{v}</text>
          </g>
        ))}
        <text className="sr-axis" x={(L + W - R) / 2} y={H - 4} textAnchor="middle">{label(x)} →</text>
        <text className="sr-axis" x={12} y={(T + H - B) / 2} textAnchor="middle" transform={`rotate(-90 12 ${(T + H - B) / 2})`}>{label(y)} →</text>
        {players.map((p) => {
          const cx = sx(Number(p[x])), cy = sy(Number(p[y]));
          const dim = highlight !== null && p.team !== highlight;
          return (
            <g key={p.id} className={`sr-dot${dim ? " is-dim" : ""}`} onPointerMove={(e) => tip.on(e, <><b>{p.name}</b><span>{teams[p.team]?.name}</span><span>{label(x)} {n1(p[x])} · {label(y)} {n1(p[y])}</span></>)} onPointerLeave={tip.off}>
              <circle cx={cx} cy={cy} r={16} fill="transparent" />
              <circle cx={cx} cy={cy} r={7} fill={teams[p.team]?.color} stroke="#140d08" strokeWidth={2} />
              {named.has(p.id) && !dim && <text x={cx + 11} y={cy + 4} className="sr-dot-l">{p.name}</text>}
            </g>
          );
        })}
      </svg>
      {tip.el}
    </div>
  );
}

// short skill names for when the four columns are tight
const SHORT: Record<Skill, string> = { strategy: "Strat", macro: "Eco", micro: "Army", teamwork: "Team" };

function PlayerRow({ p, rank, teams, sort, onCompare }: { p: ScoutPlayer; rank: number; teams: PublishedTeam[]; sort: SortKey; onCompare?: () => void }) {
  return (
    <div className="sr-player" style={{ ["--c" as any]: teams[p.team]?.color }}>
      <span className="sr-n">{rank}</span>
      <Face p={p} teams={teams} />
      <span className="sr-who"><b>{p.name}</b><small><TeamCrest name={teams[p.team]?.name} size={14} /> {teams[p.team]?.name} · {p.n} rating{p.n === 1 ? "" : "s"}</small></span>
      <span className="sr-skills sr-skills2">
        <SkillRadar size={72} shapes={[{ values: p, color: teams[p.team]?.color ?? "#e2bb67" }]} />
        <span className="sr-skill-cols">
          {SKILLS.map((s) => (
            <span key={s.key} className={`sr-skill2${sort === s.key ? " is-sort" : ""}`}>
              <em title={s.label}><span className="sk-full">{s.label}</span><span className="sk-short">{SHORT[s.key]}</span></em><b>{n1(p[s.key])}</b><span className="sr-bar"><i style={{ width: `${(Number(p[s.key]) / 10) * 100}%` }} /></span>
            </span>
          ))}
        </span>
      </span>
      <b className={`sr-overall${sort === "overall" ? " is-sort" : ""}`}>{n1(p.overall)}<small>overall</small></b>
      {onCompare && <button className="btn btn-ghost btn-sm sr-row-cmp" onClick={onCompare} aria-label={`Compare ${p.name}`}><ArrowLeftRight size={13} /> Compare</button>}
    </div>
  );
}

// ---------------------------------------------------------------- Skills
function Skills({ r, teams }: { r: ScoutResults; teams: PublishedTeam[] }) {
  const shown = shownOf(r);
  const specialists = shown.map((p) => ({ p, s: specialty(p) })).filter((x) => x.s.gap >= 0.75).sort((a, b) => b.s.gap - a.s.gap).slice(0, 6);
  const allRound = [...shown].filter((p) => Number(p.overall) >= 6).sort((a, b) => spread(a) - spread(b)).slice(0, 4);
  return (
    <>
      <div className="sr-two">
        {SKILLS.map((s) => (
          <section key={s.key} className="psh-panel">
            <h3>{SKILL_TITLE[s.key]}</h3>
            <p className="muted small">The top 5 at {s.label.toLowerCase()}: {s.hint.toLowerCase()}.</p>
            <TopBars players={[...shown].sort((a, b) => Number(b[s.key]) - Number(a[s.key])).slice(0, 5).map((p) => ({ ...p, overall: p[s.key] }))} teams={teams} />
          </section>
        ))}
      </div>
      <div className="sr-two">
        <section className="psh-panel">
          <h3>Specialists</h3>
          <p className="muted small">One skill well above their other three.</p>
          {specialists.length
            ? <div className="sr-list">{specialists.map(({ p, s }) => <Line key={p.id} p={p} teams={teams} value={`+${s.gap.toFixed(1)}`} sub={`${s.label} ${s.v.toFixed(1)}, the rest ${(s.v - s.gap).toFixed(1)}`} />)}</div>
            : <p className="muted small">Nobody stands out at just one skill yet.</p>}
        </section>
        <section className="psh-panel">
          <h3>All-rounders</h3>
          <p className="muted small">The most even four skills, among those rated 6 or more.</p>
          {allRound.length
            ? <div className="sr-list">{allRound.map((p) => <Line key={p.id} p={p} teams={teams} value={n1(p.overall)} sub={skillsOf(p).map((x) => x.v.toFixed(1)).join(" · ")} />)}</div>
            : <p className="muted small">Not enough ratings yet.</p>}
        </section>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- Teams
function teamSkills(r: ScoutResults, t: number) {
  const ps = shownOf(r).filter((p) => p.team === t);
  const avg = (k: Skill) => (ps.length ? ps.reduce((a, p) => a + Number(p[k]), 0) / ps.length : null);
  return { ps, sk: SKILLS.map((s) => ({ ...s, v: avg(s.key) })) };
}

function Teams({ r, teams, name, nav }: { r: ScoutResults; teams: PublishedTeam[]; name: (t: number) => string; nav: Nav }) {
  const order = crowdTeamOrder(r);
  const ids = [...order.map((t) => t.team), ...teams.map((_, i) => i).filter((i) => !order.some((t) => t.team === i))];
  const vals = ids.flatMap((t) => teamSkills(r, t).sk.map((s) => s.v).filter((v): v is number => v !== null));
  const lo = Math.min(...vals, 10), hi = Math.max(...vals, 1);
  const shade = (v: number) => (hi > lo ? (v - lo) / (hi - lo) : 0.5);
  return (
    <>
      <section className="psh-panel">
        <h3>Teams at a glance</h3>
        <p className="muted small">Each team's average at each skill. Brighter gold is stronger (from {lo.toFixed(1)} to {hi.toFixed(1)}). Tap a team for its page.</p>
        <div className="sr-heat" role="table" aria-label="Teams by skill">
          <div className="sr-heat-row sr-heat-head" role="row"><span role="columnheader" />{SKILLS.map((s) => <span key={s.key} role="columnheader">{s.label}</span>)}</div>
          {ids.map((t) => (
            <div key={t} className="sr-heat-row sr-click" role="row" tabIndex={0} onClick={() => nav.team(t)} onKeyDown={(e) => e.key === "Enter" && nav.team(t)}>
              <span className="sr-heat-team" role="rowheader"><TeamCrest name={name(t)} size={22} /><b>{name(t)}</b></span>
              {teamSkills(r, t).sk.map((s) => (
                <span key={s.key} role="cell" className="sr-heat-cell" style={s.v === null ? undefined : { ["--a" as any]: (0.12 + shade(s.v) * 0.78).toFixed(2), color: shade(s.v) > 0.55 ? "#1a110b" : undefined }} title={`${name(t)} · ${s.label}: ${s.v === null ? "no ratings" : s.v.toFixed(1)}`}>
                  {s.v === null ? "–" : s.v.toFixed(1)}
                </span>
              ))}
            </div>
          ))}
        </div>
      </section>
      <section className="psh-panel">
        <h3>Team profiles</h3>
        <p className="muted small">A line per team across the four skills: where it rises, the team is strong. Tap a line for the team's page.</p>
        <TeamProfiles r={r} teams={teams} name={name} open={nav.team} />
      </section>
      <div className="sr-two sr-three">
        {ids.map((t, i) => {
          const { ps, sk } = teamSkills(r, t);
          const set = sk.filter((s) => s.v !== null) as (typeof sk[number] & { v: number })[];
          const strong = [...set].sort((a, b) => b.v - a.v)[0], weak = [...set].sort((a, b) => a.v - b.v)[0];
          const star = [...ps].sort((a, b) => Number(b.overall) - Number(a.overall))[0];
          return (
            <section key={t} className="psh-panel tinted sr-click" role="link" tabIndex={0} onClick={() => nav.team(t)} onKeyDown={(e) => e.key === "Enter" && nav.team(t)} style={{ ["--c" as any]: teams[t]?.color }}>
              <h3 className="sr-team-h"><span className="sr-n">{order.some((o) => o.team === t) ? i + 1 : "–"}</span><TeamCrest name={name(t)} size={34} /> {name(t)}</h3>
              {ps.length ? (
                <>
                  {set.map((s) => <div key={s.key} className="sr-skill sr-skill-wide"><em>{s.label}</em><span className="sr-bar"><i style={{ width: `${s.v * 10}%` }} /></span><b>{s.v.toFixed(1)}</b></div>)}
                  <p className="small sr-note">Strongest at <b>{strong.label.toLowerCase()}</b>{strong.key !== weak.key ? <>, weakest at <b>{weak.label.toLowerCase()}</b></> : null}. Star: <b>{star.name}</b> ({n1(star.overall)}).</p>
                </>
              ) : <p className="muted small">No ratings for this team yet.</p>}
            </section>
          );
        })}
      </div>
    </>
  );
}

// ---------------------------------------------------------------- Talking points
function Talk({ r, teams, name }: { r: ScoutResults; teams: PublishedTeam[]; name: (t: number) => string }) {
  const shown = shownOf(r);
  const split = mostSplit(r, 4).filter((p) => Number(p.split) > 0);
  const pvc = playersVsCrowd(r, 4);
  const known = [...shown].sort((a, b) => b.n - a.n || Number(b.overall) - Number(a.overall)).slice(0, 5);
  const maxN = Math.max(1, ...shown.map((p) => p.n));
  const gems = [...shown].filter((p) => p.n <= Math.max(1, Math.ceil(maxN / 2)) && Number(p.overall) >= 7).sort((a, b) => Number(b.overall) - Number(a.overall)).slice(0, 4);
  return (
    <>
      <section className="psh-panel">
        <h3>How sure is the crowd?</h3>
        <p className="muted small">Each player's average (the dot) and how far apart the ratings are (the line): a long line means the crowd disagrees.</p>
        <Agreement players={[...shown].sort((a, b) => Number(b.overall) - Number(a.overall)).slice(0, 14)} teams={teams} />
      </section>
      <div className="sr-two">
        <section className="psh-panel">
          <h3>The crowd is split on</h3>
          <p className="muted small">Some rate them high, others low.</p>
          {split.length ? <div className="sr-list">{split.map((p) => <Line key={p.id} p={p} teams={teams} value={`±${n1(p.split)}`} sub={`${n1(p.overall)} on average`} />)}</div> : <p className="muted small">Everyone agrees so far.</p>}
        </section>
        <section className="psh-panel">
          <h3>Players vs the crowd</h3>
          <p className="muted small">Where the players rate someone differently from everyone else.</p>
          {pvc.length ? <div className="sr-list">{pvc.map(({ p, gap }) => <Line key={p.id} p={p} teams={teams} value={`${gap > 0 ? "+" : ""}${gap.toFixed(1)}`} sub={`players ${n1(p.by_players)} · crowd ${n1(p.crowd)}`} />)}</div> : <p className="muted small">Shows once both players and spectators have rated the same people.</p>}
        </section>
        <section className="psh-panel">
          <h3>The best known</h3>
          <p className="muted small">Rated by the most people.</p>
          <div className="sr-list">{known.map((p) => <Line key={p.id} p={p} teams={teams} value={`${p.n}`} sub={`${name(p.team)} · ${n1(p.overall)} overall`} />)}</div>
        </section>
        <section className="psh-panel">
          <h3>Hidden gems</h3>
          <p className="muted small">Fewer people know them, but those who do rate them 7 or more.</p>
          {gems.length ? <div className="sr-list">{gems.map((p) => <Line key={p.id} p={p} teams={teams} value={n1(p.overall)} sub={`${p.n} rating${p.n === 1 ? "" : "s"} · ${name(p.team)}`} />)}</div> : <p className="muted small">None yet.</p>}
        </section>
      </div>
    </>
  );
}

/** The team filter for Roasts and Memes. */
function TeamChips({ teams, team, setTeam }: { teams: PublishedTeam[]; team: number | null; setTeam: (t: number | null) => void }) {
  return (
    <div className="sr-chips" role="group" aria-label="Team">
      <button className={`chip ${team === null ? "is-on" : ""}`} aria-pressed={team === null} onClick={() => setTeam(null)}>Everyone</button>
      {teams.map((t, i) => <button key={i} className={`chip ${team === i ? "is-on" : ""}`} aria-pressed={team === i} onClick={() => setTeam(i)}>{t.name}</button>)}
    </div>
  );
}

/** A team's roasts: the jabs (lib/jabs.ts) and the bank's lines, then each player's. */
function teamRoastLines(x: RoastInput, t: number, spin: number) {
  const bank = teamRoasts(x.teams[t], spin, 1, x).lines.map((l) => l.text);
  const key = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "").slice(0, 22);
  const seen = new Set(bank.map(key));
  const own = teamJabs(x.teams[t], 99, spin).filter((j) => !j.meme).map((j) => j.text).filter(isUrdu).filter((l) => !seen.has(key(l)));
  return [...new Set([...bank.slice(0, 6), ...own.slice(0, 4), ...bank.slice(6)])];
}

/** Every roast: the whole field, then team by team with their players. "Another round" deals new wordings. */
function Roasts({ teams, name }: { teams: PublishedTeam[]; name: (t: number) => string }) {
  const x = useRoast();
  const [team, setTeam] = useState<number | null>(null);
  const [spin, setSpin] = useState(0);
  if (!x) return null;
  const list = team === null ? teams.map((_, i) => i) : [team];
  const field = fieldRoasts(x.teams, x.players, spin, 1).lines.map((l) => l.text);
  return (
    <>
      <section className="psh-panel">
        <div className="sr-jabs-top"><h3>Roasts</h3><button className="btn btn-ghost btn-sm sr-spin" onClick={() => setSpin(spin + 1)}><Shuffle size={13} /> Another round</button></div>
        <p className="muted small">Made from the crowd's ratings and the real results; they change as the numbers do. Share any line to WhatsApp.</p>
        <TeamChips teams={teams} team={team} setTeam={setTeam} />
      </section>
      {team === null && field.length > 0 && <section className="psh-panel sr-jabs"><Lines lines={field} title="The whole field" /></section>}
      {list.map((t) => {
        if (!x.byTeam[t]?.length) return null;
        const ps = [...x.byTeam[t]].sort((p, q) => q.overall - p.overall);
        return (
          <section key={t} className="psh-panel tinted sr-jabs" style={{ ["--c" as any]: teams[t]?.color }}>
            <h3 className="sr-roast-h"><TeamCrest name={name(t)} size={28} /> {name(t)}</h3>
            <Lines lines={teamRoastLines(x, t, spin)} />
            {ps.map((p) => <Lines key={p.name} title={p.name} lines={playerRoasts(p, x.players, x.byTeam[t], spin, 1, x.teams).lines.map((l) => l.text).slice(0, 4)} />)}
          </section>
        );
      })}
    </>
  );
}

/** A team's picture memes: its own, then its players'. */
function teamMemes(x: RoastInput, t: number, spin: number): PicMeme[] {
  return [...teamRoasts(x.teams[t], spin, 1, x, 2).memes, ...x.byTeam[t].flatMap((p) => playerRoasts(p, x.players, x.byTeam[t], spin, 1, x.teams, 2).memes)];
}

/** Every picture meme, by team. "New memes" deals another set. */
function Memes({ teams }: { teams: PublishedTeam[] }) {
  const x = useRoast();
  const [team, setTeam] = useState<number | null>(null);
  const [spin, setSpin] = useState(0);
  if (!x) return null;
  const pick = team === null
    ? [...fieldRoasts(x.teams, x.players, spin).memes, ...teams.flatMap((_, t) => (x.byTeam[t]?.length ? teamMemes(x, t, spin).slice(0, 5) : []))]
    : teamMemes(x, team, spin);
  return (
    <>
      <section className="psh-panel">
        <div className="sr-jabs-top"><h3>Memes</h3><button className="btn btn-ghost btn-sm sr-spin" onClick={() => setSpin(spin + 1)}><Shuffle size={13} /> New memes</button></div>
        <p className="muted small">Made from the crowd's ratings and the real results; they change as the numbers do. Tap Picture to send one to WhatsApp.</p>
        <TeamChips teams={teams} team={team} setTeam={setTeam} />
      </section>
      <section className="psh-panel">
        {pick.length ? <div className="sr-memewall"><PicMemes memes={pick} /></div> : <p className="muted">No memes yet.</p>}
      </section>
    </>
  );
}

/** The overview's taste of the roasts: three lines and two memes about the whole field. */
function FieldRoast({ n }: { n: number }) {
  const x = useRoast();
  const [spin, setSpin] = useState(0);
  if (!x) return null;
  const f = fieldRoasts(x.teams, x.players, spin);
  const memes = [...f.memes, ...x.teams.flatMap((_, t) => (x.byTeam[t]?.length ? teamRoasts(x.teams[t], spin, 1, x).memes.slice(0, 1) : []))];
  if (!f.lines.length && !memes.length) return null;
  return (
    <section className="psh-panel sr-jabs">
      <div className="sr-jabs-top"><span className="pub-title-kicker">The crowd's roast</span><button className="btn btn-ghost btn-sm sr-spin" onClick={() => setSpin(spin + 1)}><Shuffle size={13} /> Another one</button></div>
      <Lines lines={f.lines.map((l) => l.text).slice(0, n)} />
      <div className="sr-memewall"><PicMemes memes={rotate(memes, 2, spin)} /></div>
    </section>
  );
}

/** A dot plot on 1–10: the average, with a line ± the spread. */
function Agreement({ players, teams }: { players: ScoutPlayer[]; teams: PublishedTeam[] }) {
  const W = 640, ROW = 30, L = 118, R = 20, T = 8, H = T + players.length * ROW + 26;
  const sx = (v: number) => L + ((Math.min(10, Math.max(1, v)) - 1) / 9) * (W - L - R);
  const tip = useTip();
  return (
    <div className="sr-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Each player's average rating and the spread of ratings">
        {[1, 4, 7, 10].map((v) => <g key={v} className="sr-grid"><line x1={sx(v)} x2={sx(v)} y1={T} y2={H - 24} /><text x={sx(v)} y={H - 8} textAnchor="middle">{v}</text></g>)}
        {players.map((p, i) => {
          const y = T + i * ROW + ROW / 2, m = Number(p.overall), s = Number(p.split ?? 0), c = teams[p.team]?.color;
          return (
            <g key={p.id} className="sr-dot" onPointerMove={(e) => tip.on(e, <><b>{p.name}</b><span>{n1(m)} average · ±{n1(s)}</span><span>{p.n} rating{p.n === 1 ? "" : "s"}</span></>)} onPointerLeave={tip.off}>
              <rect x={0} y={y - ROW / 2} width={W} height={ROW} fill="transparent" />
              <text x={L - 12} y={y + 4} textAnchor="end" className="sr-row-l">{p.name}</text>
              <line x1={sx(m - s)} x2={sx(m + s)} y1={y} y2={y} stroke={c} strokeWidth={4} strokeLinecap="round" opacity={0.55} />
              <circle cx={sx(m)} cy={y} r={6.5} fill={c} stroke="#140d08" strokeWidth={2} />
            </g>
          );
        })}
      </svg>
      {tip.el}
    </div>
  );
}

// ---------------------------------------------------------------- Crowd vs table
function VsTable({ r, teams, name }: { r: ScoutResults; teams: PublishedTeam[]; name: (t: number) => string }) {
  const series = useSeries() ?? [];
  const played = series.filter((s) => s.stage === "group" && s.status === "done").length;
  const table = standings(series, teams.length);
  const gaps = teamGaps(r, table.map((x) => x.team));
  const crowd = crowdTeamOrder(r).map((t) => t.team);
  const row = (t: number) => table.find((x) => x.team === t);
  const W = 640, ROW = 52, T = 34, H = T + Math.max(crowd.length, gaps.length) * ROW + 8, X1 = 200, X2 = W - 200;
  const y = (i: number) => T + i * ROW + ROW / 2;
  return (
    <>
      <section className="psh-panel">
        <h3>Expectations vs reality</h3>
        <p className="muted small">{played ? `Left: where the crowd put each team. Right: the real table after ${played} set${played === 1 ? "" : "s"}. A line going up means better than expected.` : "Left: where the crowd put each team. Right: the table, which fills in once the group stage starts."}</p>
        <div className="sr-chart">
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="The crowd's team order joined to the real table">
            <text className="sr-axis" x={X1} y={18} textAnchor="end">The crowd</text>
            <text className="sr-axis" x={X2} y={18}>The table</text>
            {gaps.map((g, i) => {
              const from = crowd.indexOf(g.team);
              if (from < 0) return null;
              return <line key={g.team} x1={X1 + 8} y1={y(from)} x2={X2 - 8} y2={y(i)} stroke={teams[g.team]?.color} strokeWidth={from === i ? 3 : 5} strokeLinecap="round" opacity={played ? 0.9 : 0.4} />;
            })}
            {crowd.map((t, i) => <text key={t} x={X1 - 6} y={y(i) + 5} textAnchor="end" className="sr-row-l">{name(t)} <tspan className="sr-row-n">{i + 1}</tspan></text>)}
            {gaps.map((g, i) => <text key={g.team} x={X2 + 6} y={y(i) + 5} className="sr-row-l"><tspan className="sr-row-n">{i + 1}</tspan> {name(g.team)}</text>)}
          </svg>
        </div>
      </section>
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
    </>
  );
}
