// /booklet: the printed team booklets, A5, one per team (or ?team=2 for one). Print the night before each day
// (Control → Printouts → Team booklets, then Print: A5, or A4 "2 pages per sheet" and cut). Each booklet:
//   · cover: the team, its players, its sets (when, who, which cabin), the rules that matter at the station
//   · a page per opponent: their record so far from the game log and the drafts (what they draft, ban, play
//     and win with; each player's civs and flank / pocket), and room for the team's own notes
//   · a page per set: the drafts (ours / theirs, filled in by hand right after the draft, or printed if it's done),
//     a grid of who plays which civ where on each map, the result and the plan for the next game
//   · a notes page
// Public data only (published teams, series, finished drafts, the game log), the same as the stream shows.
// "Fill in what's known" prints the drafts and games already played; off, every set page is blank.

import { useEffect, useMemo, useState } from "react";
import { installPaper } from "../components/Paper";
import { dayLong } from "../lib/event";
import { lahoreTime, sideTeam, teamAt, useSeries, useTeamsOrPlaceholders, type Series } from "../lib/series";
import { useSeriesDrafts, type SeriesDraft } from "../lib/seriesDrafts";
import { useSeriesGames, type SeriesGame, type Side } from "../lib/seriesGames";
import { scouting, seriesSheet, type Scouting } from "../lib/teamSheets";
import type { LiveDraft } from "../lib/draft";
import "../styles/theme.css";
import "./booklet.css";

type Teams = ReturnType<typeof useTeamsOrPlaceholders>;

const RULES = [
  "Be at your station 15 minutes before your set.",
  "No stream, no casters, no outside help at your station.",
  "Pauses: up to 5 minutes per team per game, for technical problems only.",
  "A drop: everyone pauses at once, eyes off the map; the admin restores the game.",
  "Sling only once you are in the Imperial Age.",
  "Draft: 30 seconds a turn, no redo. Plan with your team before you start.",
  "Before each game, tell the crew who plays which civ and who is pocket.",
];

// play runs past midnight: a set before 6 am belongs to the evening before (as on the day sheets)
const day = (iso: string) => dayLong(new Date(Date.parse(iso) - 6 * 3600_000).toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" }));
const at = (iso: string) => { const t = lahoreTime(iso).replace(/^\w+ /, ""); return /^(12|[1-5])(:\d\d)? am$/.test(t) ? `${t} (late night)` : t; };
const official = (drafts: SeriesDraft[], s: Series, kind: "maps" | "civs") =>
  (drafts.find((d) => d.series_id === s.id && d.kind === kind && !d.practice && !d.voided_at)?.result ?? null) as LiveDraft | null;

export function BookletPage() {
  installPaper();
  useEffect(() => {
    const el = document.documentElement, before = el.getAttribute("data-theme");
    el.setAttribute("data-theme", "light");
    document.title = "LOS6 · Team booklets";
    return () => { if (before) el.setAttribute("data-theme", before); else el.removeAttribute("data-theme"); };
  }, []);
  const q = new URLSearchParams(location.search);
  const [which, setWhich] = useState<string>(q.get("team") ?? "all");
  const [known, setKnown] = useState(q.get("blank") !== "1");
  const series = useSeries();
  const teams = useTeamsOrPlaceholders();
  const drafts = useSeriesDrafts();
  const games = useSeriesGames();
  if (!series || !drafts || !games) return <div className="tb-loading">Loading the sets, drafts and games…</div>;
  const list = which === "all" ? teams.map((_, i) => i) : [Number(which)].filter((i) => teams[i]);

  return (
    <div className="tb">
      <div className="tb-bar">
        <select value={which} onChange={(e) => setWhich(e.target.value)} aria-label="Which team">
          <option value="all">Every team ({teams.length} booklets)</option>
          {teams.map((t, i) => <option key={i} value={i}>{t.name}</option>)}
        </select>
        <label><input type="checkbox" checked={known} onChange={(e) => setKnown(e.target.checked)} /> Fill in what's known (drafts and games already played)</label>
        <button onClick={() => print()}>Print</button>
        <span>A5 paper, or A4 with "2 pages per sheet", then fold or cut.</span>
      </div>
      {list.map((t) => <Booklet key={t} team={t} teams={teams} series={series} drafts={drafts} games={games} known={known} />)}
    </div>
  );
}

function Booklet({ team, teams, series, drafts, games, known }: { team: number; teams: Teams; series: Series[]; drafts: SeriesDraft[]; games: SeriesGame[]; known: boolean }) {
  const t = teams[team];
  const sideIn = (s: Series): Side | null => (sideTeam(s, "a", series, teams.length) === team ? "a" : sideTeam(s, "b", series, teams.length) === team ? "b" : null);
  const mine = series.filter((s) => s.stage !== "show" && (sideIn(s) || (s.stage === "final" && (s.team_a === null || s.team_b === null)))).sort((a, b) => a.position - b.position);
  const vs = (s: Series) => { const sd = sideIn(s); if (!sd) return null; return sideTeam(s, sd === "a" ? "b" : "a", series, teams.length); };
  const opponents = [...new Set(mine.map(vs).filter((x): x is number => x !== null && x !== team && x < teams.length))];
  const scout = useMemo(() => new Map(opponents.map((o) => [o, scouting(o, series, drafts, games, (s) => (sideTeam(s, "a", series, teams.length) === o ? "a" : sideTeam(s, "b", series, teams.length) === o ? "b" : null))])), [opponents.join(","), series, drafts, games]);
  let n = 0;
  const page = () => ++n;
  return (
    <>
      <Cover team={t} sets={mine} vsName={(s) => { const o = vs(s); return o !== null ? teamAt(teams, o)?.name ?? "?" : "the other finalist"; }} cabin={(s) => (sideIn(s) === "a" ? "A" : sideIn(s) === "b" ? "B" : "A or B")} n={page()} />
      {opponents.map((o) => <ScoutPage key={o} us={t.name} them={teams[o]} sc={scout.get(o)!} teams={teams} n={page()} />)}
      {mine.map((s) => <SetPage key={s.id} s={s} us={t} side={sideIn(s)} themName={(() => { const o = vs(s); return o !== null ? teamAt(teams, o)?.name ?? "?" : "the other finalist"; })()} maps={known ? official(drafts, s, "maps") : null} civs={known ? official(drafts, s, "civs") : null} games={known ? games : []} n={page()} />)}
      <NotesPage team={t.name} n={page()} />
    </>
  );
}

function Page({ team, section, n, children }: { team: string; section: string; n: number; children: React.ReactNode }) {
  return (
    <section className="tb-page">
      <header className="tb-head"><span><img src="/brand/logo-icon-96.webp" alt="" /> LOS6 · {team}</span><span>{section}</span></header>
      <div className="tb-body">{children}</div>
      <footer className="tb-foot">{n}</footer>
    </section>
  );
}

function Cover({ team, sets, vsName, cabin, n }: { team: Teams[number]; sets: Series[]; vsName: (s: Series) => string; cabin: (s: Series) => string; n: number }) {
  return (
    <section className="tb-page tb-cover">
      <div className="tb-cover-top">
        <img src="/brand/logo-icon-96.webp" alt="" />
        <span>League of Shaheens VI</span>
        <b>Team booklet</b>
      </div>
      <h1 style={{ ["--c" as string]: team.color }}>{team.name}</h1>
      <p className="tb-players">{team.players.map((p) => p.name).join(" · ") || "Players"}</p>
      <h3>Your sets</h3>
      <table className="tb-sets">
        <tbody>
          {sets.map((s) => (
            <tr key={s.id}>
              <td><b>{s.code}</b></td>
              <td>vs {vsName(s)}<small>{s.stage === "final" ? "Grand Final · best of 5" : `best of ${s.best_of}`}</small></td>
              <td>{s.starts_at ? <>{day(s.starts_at)}<small>{at(s.starts_at)}</small></> : "–"}</td>
              <td>Cabin {cabin(s)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3>At the station</h3>
      <ul className="tb-rules">{RULES.map((r) => <li key={r}>{r}</li>)}</ul>
      <p className="tb-private">This booklet is yours: keep it closed when you're not using it. The cameras in the cabin film your desk.</p>
      <footer className="tb-foot">{n}</footer>
    </section>
  );
}

const Tally = ({ rows, empty, max = 8 }: { rows: { name: string; n: number }[]; empty: string; max?: number }) =>
  rows.length ? <span className="tb-tally">{rows.slice(0, max).map((r) => <span key={r.name}>{r.name}{r.n > 1 ? <b> ×{r.n}</b> : null}</span>)}</span> : <span className="tb-none">{empty}</span>;

function ScoutPage({ us, them, sc, teams, n }: { us: string; them: Teams[number]; sc: Scouting; teams: Teams; n: number }) {
  const any = sc.sets.length > 0;
  return (
    <Page team={us} section={`Scouting · ${them.name}`} n={n}>
      <h2 className="tb-title">{them.name}</h2>
      <p className="tb-sub">{them.players.map((p) => p.name).join(" · ")}</p>
      {any ? (
        <>
          <dl className="tb-dl">
            <dt>Sets</dt>
            <dd>{sc.sets.map((x) => <span key={x.code}>{x.code} {x.won === null ? "in progress" : x.won ? "won" : "lost"} {x.score}{x.maps.length ? ` (${x.maps.map((m) => `${m.map ?? "?"} ${m.won ? "W" : "L"}`).join(", ")})` : ""}</span>)}</dd>
            <dt>Civs drafted</dt><dd><Tally rows={sc.picks} empty="No finished civ draft yet" /></dd>
            <dt>Civs banned</dt><dd><Tally rows={sc.bans} empty="–" /></dd>
            <dt>Played, won</dt><dd>{sc.played.length ? <span className="tb-tally">{sc.played.slice(0, 8).map((c) => <span key={c.civ}>{c.civ} <b>{c.wins}/{c.games}</b></span>)}</span> : <span className="tb-none">No games recorded yet</span>}</dd>
            <dt>Maps picked</dt><dd><Tally rows={sc.mapPicks} empty="–" /></dd>
            <dt>Maps banned</dt><dd><Tally rows={sc.mapBans} empty="–" /></dd>
          </dl>
          {sc.players.length > 0 && (
            <table className="tb-pl">
              <thead><tr><th>Player</th><th>Civs played</th><th>Flank</th><th>Pocket</th></tr></thead>
              <tbody>{sc.players.map((p) => <tr key={p.name}><td><b>{p.name}</b></td><td>{p.top.map((c) => `${c.name}${c.n > 1 ? ` ×${c.n}` : ""}`).join(", ")}</td><td>{p.flank || "–"}</td><td>{p.pocket || "–"}</td></tr>)}</tbody>
            </table>
          )}
        </>
      ) : <p className="tb-none tb-gap">They haven't played yet. Watch their first set and write down what they draft and who plays where.</p>}
      <h3>Our notes on {them.name}</h3>
      <div className="tb-lines" />
    </Page>
  );
}

function SetPage({ s, us, side, themName, maps, civs, games, n }: { s: Series; us: Teams[number]; side: Side | null; themName: string; maps: LiveDraft | null; civs: LiveDraft | null; games: SeriesGame[]; n: number }) {
  const sd: Side = side ?? "a";
  const sh = seriesSheet(s, sd, maps, civs, games);
  const picks = s.best_of * 3;
  const ours = Array.from({ length: picks }, (_, i) => sh.ours[i]?.civ ?? "");
  const theirs = Array.from({ length: picks }, (_, i) => sh.theirs[i]?.civ ?? "");
  const players = us.players.length ? us.players.map((p) => p.name) : ["Player 1", "Player 2", "Player 3"];
  const gameRow = (g: number) => {
    const done = games.find((x) => x.series_id === s.id && x.game === g && x.winner);
    const civOf = (p: string) => done?.civs.find((c) => c.side === sd && c.player === p);
    return (
      <tr key={g}>
        <th>G{g}</th>
        <td className="tb-w">{done?.map ?? (g === 1 ? "Arabia" : "")}</td>
        {players.map((p) => { const c = civOf(p); return <td key={p}>{c ? <>{c.civ}<small>{c.position ?? ""}</small></> : <span className="tb-fp">F · P</span>}</td>; })}
        <td className="tb-res">{done ? (done.winner === sd ? "W" : "L") : <span className="tb-fp">W · L</span>}</td>
      </tr>
    );
  };
  return (
    <Page team={us.name} section={`${s.code} · vs ${themName}`} n={n}>
      <h2 className="tb-title">{s.code} · vs {themName}</h2>
      <p className="tb-sub">{s.stage === "final" ? "Grand Final · " : ""}Best of {s.best_of}{s.starts_at ? ` · ${day(s.starts_at)}, ${at(s.starts_at)}` : ""}{side ? ` · Cabin ${side === "a" ? "A" : "B"} (${side === "a" ? "you ban first in both drafts" : "they ban first in both drafts"})` : ""}</p>

      <h3>Map draft <small>game 1 is Arabia</small></h3>
      <div className="tb-row2">
        <div><span className="tb-lab">We banned</span><span className="tb-fill">{sh.mapBans.ours.join(", ")}</span></div>
        <div><span className="tb-lab">They banned</span><span className="tb-fill">{sh.mapBans.theirs.join(", ")}</span></div>
        <div><span className="tb-lab">We picked</span><span className="tb-fill">{sh.maps.filter((m) => m.by === sd).map((m) => m.map).join(", ")}</span></div>
        <div><span className="tb-lab">They picked</span><span className="tb-fill">{sh.maps.filter((m) => m.by !== sd && m.by !== "admin").map((m) => m.map).join(", ")}</span></div>
      </div>

      <h3>Civ draft <small>bans: ours <span className="tb-fill tb-inline">{sh.bans.ours.join(", ")}</span> theirs <span className="tb-fill tb-inline">{sh.bans.theirs.join(", ")}</span></small></h3>
      <div className="tb-civs">
        <span className="tb-lab">Ours</span><div className={`tb-boxes n${picks}`}>{ours.map((c, i) => <span key={i}>{c}</span>)}</div>
        <span className="tb-lab">Theirs</span><div className={`tb-boxes n${picks}`}>{theirs.map((c, i) => <span key={i}>{c}</span>)}</div>
      </div>

      <h3>Who plays what <small>civ, and F (flank) or P (pocket)</small></h3>
      <table className="tb-grid">
        <thead><tr><th /><th>Map</th>{players.map((p) => <th key={p}>{p}</th>)}<th>Result</th></tr></thead>
        <tbody>{Array.from({ length: s.best_of }, (_, i) => gameRow(i + 1))}</tbody>
      </table>

      <h3>What worked, what didn't, the plan for the next game</h3>
      <div className="tb-lines" />
    </Page>
  );
}

function NotesPage({ team, n }: { team: string; n: number }) {
  return (
    <Page team={team} section="Notes" n={n}>
      <h2 className="tb-title">Notes</h2>
      <div className="tb-lines" />
    </Page>
  );
}
