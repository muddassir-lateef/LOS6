// Crowd scouting (/scouting), the deeper views:
//   TeamDetail     #team/<i>: a team against the field (its rank and gap at each skill), its three players
//                  on a strip per skill (who carries it, who drags it down), the summary
//   Compare        #compare/<a>/<b>: two players (p:<id>) or two teams (t:<i>) side by side, skill by skill
//   TeamProfiles   every team's four skills on one chart (a line per team)
// Only totals, like the rest of the page.

import { ArrowLeft, ArrowLeftRight, Shuffle, TrendingDown, TrendingUp } from "lucide-react";
import { useState } from "react";
import { standings, useSeries } from "../lib/series";
import type { PublishedTeam } from "../lib/publishedTeams";
import { crowdTeamOrder, SKILLS, type ScoutPlayer, type ScoutResults, type Skill } from "../lib/scout";
import { TeamCrest } from "../lib/teamLogos";
import { compareJabs, teamJabs, type Jab } from "../lib/jabs";
import { MemeCard } from "../components/MemeCard";
import { AiLines, AiMemes, memesAbout, rotate, Shareable, useBanterCtx } from "../components/BanterKit";
import type { BanterMeme } from "../lib/banter";

const n1 = (v: number | null | undefined) => Number(v ?? 0).toFixed(1);
const sign = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}`;
const ord = (n: number) => `${n}${["th", "st", "nd", "rd"][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? "th"}`;
const shownOf = (r: ScoutResults) => r.players.filter((p) => p.shown && p.overall !== null);
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
type Name = (t: number) => string;

/** A team's average at each skill (its rated players), and overall. */
export function teamStats(r: ScoutResults, t: number) {
  const ps = shownOf(r).filter((p) => p.team === t);
  const sk = Object.fromEntries(SKILLS.map((s) => [s.key, avg(ps.map((p) => Number(p[s.key])))])) as Record<Skill, number | null>;
  return { ps, sk, overall: avg(ps.map((p) => Number(p.overall))) };
}
function allTeams(r: ScoutResults, teams: PublishedTeam[]) {
  return teams.map((_, t) => ({ t, ...teamStats(r, t) })).filter((x) => x.ps.length);
}

// ---------------------------------------------------------------- one team
/** The crowd's banter: lines and meme cards, and a button for another set. */
function Banter({ jabs, spin, setSpin, center, teams, ai = [], aiShow = 3, memes = [] }: { jabs: Jab[]; spin: number; setSpin: (n: number) => void; center?: boolean; teams?: (string | null | undefined)[]; ai?: string[]; aiShow?: number; memes?: BanterMeme[] }) {
  if (!jabs.length && !ai.length && !memes.length) return null;
  // the AI's lines rotate with "Another one" too; the template ones fill in after them (and the memes)
  const aiNow = ai.length <= aiShow ? ai : Array.from({ length: aiShow }, (_, i) => ai[(spin * aiShow + i) % ai.length]);
  // the AI's picture memes replace the template jabs' memes when there are any
  const own = memes.length ? jabs.filter((j) => !j.meme) : jabs;
  const rest = ai.length ? own.filter((j) => j.meme).slice(0, 1).concat(own.filter((j) => !j.meme).slice(0, 1)) : own;
  return (
    <div className={`sr-jabs${center ? " sr-jabs-c" : ""}`}>
      <div className="sr-jabs-top"><span className="pub-title-kicker">From the crowd</span><button className="btn btn-ghost btn-sm sr-spin" onClick={() => setSpin(spin + 1)}><Shuffle size={13} /> Another one</button></div>
      <AiLines lines={aiNow} />
      <AiMemes memes={rotate(memes, 2, spin)} />
      {rest.map((j, i) => (
        <Shareable key={i + j.text} text={j.text}>
          {j.meme ? <MemeCard text={j.text} teams={teams} art={j.art} /> : <p className="sr-jab">{j.text}</p>}
        </Shareable>
      ))}
    </div>
  );
}

/** The AI's report card for a player: a grade and one line. */
function Card({ name }: { name: string }) {
  const c = useBanterCtx()?.report?.cards?.[name];
  if (!c) return null;
  return <Shareable text={`${name}: ${c.grade}. ${c.verdict}`} className="sr-card"><div className="sr-card-in"><span className="sr-grade">{c.grade}</span><span><b>{name}</b> {c.verdict}</span></div></Shareable>;
}

export function TeamDetail({ r, teams, t, name, back, compare, captain }: { r: ScoutResults; teams: PublishedTeam[]; t: number; name: Name; back: () => void; compare: (a: string) => void; captain?: string | null }) {
  const me = teamStats(r, t);
  const [spin, setSpin] = useState(0);
  const ai = useBanterCtx()?.banter;
  // the real table (live): where the team stands against what the crowd expected
  const series = useSeries() ?? [];
  const played = series.filter((s) => s.stage === "group" && s.status === "done" && (s.team_a === t || s.team_b === t)).length;
  const table = standings(series, teams.length);
  const row = table.find((x) => x.team === t);
  const field = allTeams(r, teams);
  const order = crowdTeamOrder(r).map((x) => x.team);
  const color = teams[t]?.color;
  const fieldAvg = (k: Skill) => avg(field.map((x) => x.sk[k]).filter((v): v is number => v !== null)) ?? 0;
  const rankAt = (k: Skill) => 1 + field.filter((x) => (x.sk[k] ?? 0) > (me.sk[k] ?? 0)).length;
  const fieldOverall = avg(field.map((x) => x.overall).filter((v): v is number => v !== null)) ?? 0;
  if (!me.ps.length) return (
    <div className="sr">
      <button className="btn btn-ghost btn-sm sr-back" onClick={back}><ArrowLeft size={14} /> All teams</button>
      <div className="psh-panel"><h3>{name(t)}</h3><p className="muted">Nobody has rated this team's players yet.</p></div>
    </div>
  );
  const gaps = SKILLS.map((s) => ({ ...s, v: me.sk[s.key] ?? 0, d: (me.sk[s.key] ?? 0) - fieldAvg(s.key), rank: rankAt(s.key) }));
  const best = [...gaps].sort((a, b) => b.d - a.d)[0], worst = [...gaps].sort((a, b) => a.d - b.d)[0];
  const players = [...me.ps].sort((a, b) => Number(b.overall) - Number(a.overall));
  const star = players[0], low = players[players.length - 1];
  // who drags the team's average down most at each skill: the furthest below the team's own average
  const drag = SKILLS.map((s) => {
    const m = me.sk[s.key] ?? 0;
    const p = [...me.ps].sort((a, b) => Number(a[s.key]) - Number(b[s.key]))[0];
    return { ...s, p, below: m - Number(p[s.key]) };
  }).filter((x) => x.below >= 0.5).sort((a, b) => b.below - a.below);
  const num = (sk: Record<Skill, number | null>) => Object.fromEntries(SKILLS.map((s) => [s.key, sk[s.key] ?? 0])) as Record<Skill, number>;
  const jabs = teamJabs({
    name: name(t), overall: me.overall ?? 0, sk: num(me.sk), crowdPlace: order.includes(t) ? order.indexOf(t) + 1 : null, teams: order.length,
    players: me.ps.map((p) => ({ name: p.name, overall: Number(p.overall), sk: Object.fromEntries(SKILLS.map((s) => [s.key, Number(p[s.key])])) as Record<Skill, number> })),
    skillRank: Object.fromEntries(SKILLS.map((s) => [s.key, rankAt(s.key)])) as Record<Skill, number>,
    fieldSk: Object.fromEntries(SKILLS.map((s) => [s.key, fieldAvg(s.key)])) as Record<Skill, number>,
    captain: me.ps.find((p) => p.id === captain)?.name ?? null,
    tablePlace: played ? table.findIndex((x) => x.team === t) + 1 : null, played, wins: row?.wins ?? 0, losses: row?.losses ?? 0,
  }, 4, spin);
  return (
    <div className="sr">
      <div className="sr-detail-top">
        <button className="btn btn-ghost btn-sm sr-back" onClick={back}><ArrowLeft size={14} /> All teams</button>
        <button className="btn btn-sm sr-cmp-btn" onClick={() => compare(`t:${t}`)}><ArrowLeftRight size={14} /> Compare with another team</button>
      </div>
      <section className="psh-panel tinted sr-team-hero" style={{ ["--c" as any]: color }}>
        <TeamCrest name={name(t)} className="sr-team-hero-crest" />
        <div>
          <span className="pub-title-kicker">{order.includes(t) ? `The crowd's ${ord(order.indexOf(t) + 1)} of ${order.length}` : "Not ranked yet"}</span>
          <h2>{name(t)}</h2>
          <p className="sr-team-hero-line"><b>{n1(me.overall)}</b> team rating · <span className={(me.overall ?? 0) >= fieldOverall ? "sr-up" : "sr-down"}>{sign((me.overall ?? 0) - fieldOverall)} vs the average team</span></p>
        </div>
      </section>

      <div className="sr-two">
        <section className="psh-panel">
          <h3>Against the field</h3>
          <p className="muted small">The team's average at each skill. The gold tick is the average team.</p>
          <div className="sr-field">
            {gaps.map((g) => (
              <div key={g.key} className="sr-field-row" style={{ ["--c" as any]: color }}>
                <span className="sr-field-l">{g.label}<small>{ord(g.rank)} of {field.length}</small></span>
                <span className="sr-field-track">
                  <span className="sr-field-fill" style={{ width: `${g.v * 10}%` }} />
                  <i className="sr-field-avg" style={{ left: `${fieldAvg(g.key) * 10}%` }} title={`Average team: ${fieldAvg(g.key).toFixed(1)}`} />
                </span>
                <b>{g.v.toFixed(1)}</b>
                <span className={`sr-field-d ${g.d >= 0 ? "sr-up" : "sr-down"}`}>{sign(g.d)}</span>
              </div>
            ))}
          </div>
        </section>
        <section className="psh-panel">
          <h3>The story</h3>
          <ul className="sr-story">
            <li><TrendingUp size={16} className="sr-up" /><span>{best.d >= 0 ? "Best at" : "Closest to the field at"} <b>{best.label.toLowerCase()}</b>: {best.v.toFixed(1)}, {ord(best.rank)} of {field.length} ({sign(best.d)} vs the average team).</span></li>
            {worst.key !== best.key && <li><TrendingDown size={16} className="sr-down" /><span>{worst.d < 0 ? "Weakest at" : "Smallest edge at"} <b>{worst.label.toLowerCase()}</b>: {worst.v.toFixed(1)}, {ord(worst.rank)} of {field.length} ({sign(worst.d)}).</span></li>}
            {(() => { const c = me.ps.find((p) => p.id === captain); return c ? <li><span className="sr-story-i" /><span>Captain <b>{c.name}</b>: {n1(c.overall)} overall, {ord(players.indexOf(c) + 1)} of {players.length} on the team in the crowd's eyes.</span></li> : null; })()}
            <li><span className="sr-story-i" /><span>The crowd's top player here: <b>{star.name}</b> ({n1(star.overall)} overall).</span></li>
            {players.length > 1 && <li><span className="sr-story-i" /><span>The lowest rated: <b>{low.name}</b> ({n1(low.overall)}), {(Number(star.overall) - Number(low.overall)).toFixed(1)} below {star.name}.</span></li>}
            {drag.slice(0, 2).map((d) => <li key={d.key}><span className="sr-story-i" /><span><b>{d.p.name}</b> pulls the team's <b>{d.label.toLowerCase()}</b> down: {n1(d.p[d.key])}, {d.below.toFixed(1)} under the team's {(me.sk[d.key] ?? 0).toFixed(1)}.</span></li>)}
          </ul>
          <Banter jabs={jabs} spin={spin} setSpin={setSpin} teams={[name(t)]} ai={[...(ai?.teams?.[name(t)] ?? []), ...players.flatMap((p) => ai?.players?.[p.name]?.slice(0, 1) ?? [])]} />
        </section>
      </div>

      {(() => {
        const memes = memesAbout(ai?.memes, [name(t), ...players.map((p) => p.name)]);
        return memes.length ? (
          <section className="psh-panel">
            <h3>Memes about {name(t)}</h3>
            <div className="sr-memewall"><AiMemes memes={memes} /></div>
          </section>
        ) : null;
      })()}
      <section className="psh-panel">
        <h3>The players, skill by skill</h3>
        <p className="muted small">Each player on a 1 to 10 line; the dashed line is the team's average. Furthest left pulls the team down, furthest right carries it.</p>
        <div className="sr-strips">
          {SKILLS.map((s) => {
            const m = me.sk[s.key] ?? 0;
            const sorted = [...me.ps].sort((a, b) => Number(a[s.key]) - Number(b[s.key]));
            // names close together go on different rows, so they never sit on top of each other
            const rows: number[] = [];
            sorted.forEach((p, i) => { rows[i] = i && Number(p[s.key]) - Number(sorted[i - 1][s.key]) < 1.6 ? (rows[i - 1] + 1) % 3 : 0; });
            return (
              <div key={s.key} className="sr-strip">
                <span className="sr-strip-l">{s.label}</span>
                <span className="sr-strip-track">
                  <i className="sr-strip-avg" style={{ left: `${((m - 1) / 9) * 100}%` }} />
                  {sorted.map((p, i) => (
                    <span key={p.id} className={`sr-strip-dot${i === 0 && sorted.length > 1 ? " is-low" : i === sorted.length - 1 && sorted.length > 1 ? " is-high" : ""}`} style={{ left: `${((Number(p[s.key]) - 1) / 9) * 100}%`, ["--c" as any]: color, ["--row" as any]: rows[i] }} title={`${p.name}: ${n1(p[s.key])}`}>
                      <em>{p.name} <b>{n1(p[s.key])}</b></em>
                    </span>
                  ))}
                </span>
              </div>
            );
          })}
        </div>
        <div className="sr-roster">
          {players.map((p) => (
            <div key={p.id} className="sr-roster-p">
              <b>{p.name}{p.id === captain && <span className="sr-cap" title="Captain">C</span>}</b>
              <span>{SKILLS.map((s) => <span key={s.key} className={Number(p[s.key]) < (me.sk[s.key] ?? 0) - 0.4 ? "sr-down" : Number(p[s.key]) > (me.sk[s.key] ?? 0) + 0.4 ? "sr-up" : ""}>{s.label.slice(0, 3)} {n1(p[s.key])}</span>)}</span>
              <button className="btn btn-ghost btn-sm" onClick={() => compare(`p:${p.id}`)}><ArrowLeftRight size={13} /> Compare</button>
            </div>
          ))}
        </div>
        <div className="sr-cards">{players.map((p) => <Card key={p.id} name={p.name} />)}</div>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------- compare two
type Side = { key: string; label: string; color?: string; overall: number | null; sk: Record<Skill, number | null>; sub: string; team?: string };
function sideOf(r: ScoutResults, teams: PublishedTeam[], name: Name, key: string | undefined): Side | null {
  if (!key) return null;
  if (key.startsWith("t:")) {
    const t = Number(key.slice(2));
    const s = teamStats(r, t);
    if (!teams[t]) return null;
    return { key, label: name(t), color: teams[t]?.color, overall: s.overall, sk: s.sk, sub: `${s.ps.length} rated player${s.ps.length === 1 ? "" : "s"}` };
  }
  const p = r.players.find((x) => x.id === key.slice(2));
  if (!p || !p.shown) return null;
  return { key, label: p.name, color: teams[p.team]?.color, overall: Number(p.overall), sk: Object.fromEntries(SKILLS.map((s) => [s.key, Number(p[s.key])])) as Record<Skill, number>, sub: `${name(p.team)} · ${p.n} rating${p.n === 1 ? "" : "s"}`, team: name(p.team) };
}

export function Compare({ r, teams, name, sel, setSel }: { r: ScoutResults; teams: PublishedTeam[]; name: Name; sel: string[]; setSel: (s: string[]) => void }) {
  const [spin, setSpin] = useState(0);
  const bc = useBanterCtx();
  const mode = sel[0]?.startsWith("t:") ? "teams" : "players";
  const shown = shownOf(r).sort((a, b) => a.name.localeCompare(b.name));
  const options = mode === "teams"
    ? teams.map((t, i) => ({ key: `t:${i}`, label: t.name })).filter((o) => teamStats(r, Number(o.key.slice(2))).ps.length)
    : shown.map((p) => ({ key: `p:${p.id}`, label: `${p.name} (${name(p.team)})` }));
  const a = sideOf(r, teams, name, sel[0]), b = sideOf(r, teams, name, sel[1]);
  const setMode = (m: "players" | "teams") => setSel(m === "teams" ? [options.length && mode === "teams" ? sel[0] : "t:0", "t:1"] : []);
  const pick = (i: 0 | 1, k: string) => { const n = [...sel]; n[i] = k; setSel(n.filter((x, j) => j < 2 && (x || j === 0)) as string[]); };
  const rows = a && b ? SKILLS.map((s) => ({ ...s, a: a.sk[s.key] ?? 0, b: b.sk[s.key] ?? 0 })) : [];
  const aWins = rows.filter((x) => x.a > x.b + 0.05).length, bWins = rows.filter((x) => x.b > x.a + 0.05).length;
  return (
    <div className="sr">
      <section className="psh-panel">
        <h3>Compare</h3>
        <p className="muted small">Pick two players or two teams to put side by side.</p>
        <div className="sr-chips">
          <button className={`chip ${mode === "players" ? "is-on" : ""}`} aria-pressed={mode === "players"} onClick={() => setMode("players")}>Players</button>
          <button className={`chip ${mode === "teams" ? "is-on" : ""}`} aria-pressed={mode === "teams"} onClick={() => setMode("teams")}>Teams</button>
        </div>
        <div className="sr-cmp-pick">
          {[0, 1].map((i) => (
            <select key={i} className="select" value={sel[i] ?? ""} onChange={(e) => pick(i as 0 | 1, e.target.value)} aria-label={i ? "Second" : "First"}>
              <option value="">{i ? "…and who?" : "Pick one"}</option>
              {options.filter((o) => o.key !== sel[1 - i]).map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
            </select>
          ))}
        </div>
      </section>
      {a && b ? (
        <section className="psh-panel sr-cmp">
          <div className="sr-cmp-head">
            <div style={{ ["--c" as any]: a.color }}><b>{a.label}</b><small>{a.sub}</small><span className="sr-cmp-ov">{n1(a.overall)}</span></div>
            <span className="sr-cmp-vs">vs</span>
            <div style={{ ["--c" as any]: b.color }}><b>{b.label}</b><small>{b.sub}</small><span className="sr-cmp-ov">{n1(b.overall)}</span></div>
          </div>
          <div className="sr-fly">
            {rows.map((x) => (
              <div key={x.key} className="sr-fly-row">
                <b className={x.a > x.b + 0.05 ? "is-win" : ""}>{x.a.toFixed(1)}</b>
                <span className="sr-fly-bar left" style={{ ["--c" as any]: a.color }}><i style={{ width: `${x.a * 10}%` }} /></span>
                <span className="sr-fly-l">{x.label}</span>
                <span className="sr-fly-bar" style={{ ["--c" as any]: b.color }}><i style={{ width: `${x.b * 10}%` }} /></span>
                <b className={x.b > x.a + 0.05 ? "is-win" : ""}>{x.b.toFixed(1)}</b>
              </div>
            ))}
          </div>
          <p className="sr-cmp-verdict">
            {aWins === bWins ? <>Level: {aWins} skill{aWins === 1 ? "" : "s"} each.</> : <><b>{aWins > bWins ? a.label : b.label}</b> leads in {Math.max(aWins, bWins)} of 4 skills</>}
            {" · "}overall {sign((a.overall ?? 0) - (b.overall ?? 0))} for {a.label}.
            {rows.length > 0 && (() => { const big = [...rows].sort((p, q) => Math.abs(q.a - q.b) - Math.abs(p.a - p.b))[0]; return Math.abs(big.a - big.b) >= 0.3 ? <> The biggest gap: <b>{big.label.toLowerCase()}</b> ({Math.abs(big.a - big.b).toFixed(1)} to {big.a > big.b ? a.label : b.label}).</> : null; })()}
          </p>
          {(() => {
            const side = (x: Side) => ({ name: x.label, overall: x.overall ?? 0, team: x.team, sk: Object.fromEntries(SKILLS.map((s) => [s.key, x.sk[s.key] ?? 0])) as Record<Skill, number> });
            const teamOf = (x: Side) => (x.key.startsWith("t:") ? x.label : x.team);
            // the AI's lines: the full report's matchup for two teams; each player's own lines for two players
            const match = a.key.startsWith("t:") ? (bc?.report?.matchups ?? []).find((m) => (m.a === a.label && m.b === b.label) || (m.a === b.label && m.b === a.label)) : undefined;
            const ai = a.key.startsWith("t:") ? match?.lines ?? [] : [...(bc?.banter?.players?.[a.label] ?? []), ...(bc?.banter?.players?.[b.label] ?? [])];
            // memes about both first (and the matchup's own), then about either
            const both = memesAbout(bc?.banter?.memes, [a.label, b.label], true);
            const memes = [...(match?.meme ? [match.meme] : []), ...both, ...memesAbout(bc?.banter?.memes, [a.label, b.label]).filter((m) => !both.includes(m))];
            return (
              <>
                <Banter jabs={compareJabs(side(a), side(b), 3, spin)} spin={spin} setSpin={setSpin} center teams={[teamOf(a), teamOf(b)]} ai={ai} aiShow={a.key.startsWith("t:") ? 3 : 2} memes={memes} />
                {!a.key.startsWith("t:") && <div className="sr-cards"><Card name={a.label} /><Card name={b.label} /></div>}
              </>
            );
          })()}
        </section>
      ) : <div className="psh-panel"><p className="muted">Pick two to compare.</p></div>}
    </div>
  );
}

// ---------------------------------------------------------------- every team's profile on one chart
export function TeamProfiles({ r, teams, name, open }: { r: ScoutResults; teams: PublishedTeam[]; name: Name; open: (t: number) => void }) {
  const field = allTeams(r, teams);
  const vals = field.flatMap((x) => SKILLS.map((s) => x.sk[s.key] ?? 0));
  const lo = Math.floor(Math.min(...vals, 10) - 0.5), hi = Math.ceil(Math.max(...vals, 1) + 0.3);
  const W = 640, H = 300, L = 40, R = 150, T = 16, B = 34;
  const sx = (i: number) => L + (i / (SKILLS.length - 1)) * (W - L - R);
  const sy = (v: number) => T + (1 - (v - lo) / Math.max(1, hi - lo)) * (H - T - B);
  // the end labels, nudged apart so none sits on top of another
  const ends = field.map((x) => ({ t: x.t, y: sy(x.sk[SKILLS[SKILLS.length - 1].key] ?? lo) })).sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 15) ends[i].y = ends[i - 1].y + 15;
  const labelY: Record<number, number> = Object.fromEntries(ends.map((e) => [e.t, e.y]));
  return (
    <div className="sr-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Each team's average at each skill">
        {Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).map((v) => <g key={v} className="sr-grid"><line x1={L} x2={W - R} y1={sy(v)} y2={sy(v)} /><text x={L - 8} y={sy(v) + 4} textAnchor="end">{v}</text></g>)}
        {SKILLS.map((s, i) => <text key={s.key} className="sr-axis" x={sx(i)} y={H - 10} textAnchor="middle">{s.label}</text>)}
        {field.map((x) => {
          const pts = SKILLS.map((s, i) => [sx(i), sy(x.sk[s.key] ?? lo)] as const);
          const last = [pts[pts.length - 1][0], labelY[x.t]] as const;
          return (
            <g key={x.t} className="sr-prof" onClick={() => open(x.t)} style={{ cursor: "pointer" }}>
              <polyline points={pts.map((p) => p.join(",")).join(" ")} fill="none" stroke={teams[x.t]?.color} strokeWidth={3} strokeLinejoin="round" />
              {pts.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r={4.5} fill={teams[x.t]?.color} stroke="#140d08" strokeWidth={1.5} />)}
              <text x={last[0] + 10} y={last[1] + 4} className="sr-row-l">{name(x.t)}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
