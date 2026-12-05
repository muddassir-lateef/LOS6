// /teambook: the printed team books, A5, one per team (?team=2 for one), given to each team with a pen as their
// own notebook for the event. Print with scripts/print-teambooks.mjs (one PDF per team) or the Print button.
// Kept short for printing (20 pages for a team with 5 sets and the final):
//   · cover: the team badge, its name, the players' photos, LOS6
//   · inside cover: whose book it is, the team's sets (day, time, cabin), how the book works, the rules at the station
//   · the map guide: a page per map (lib/mapDetails.ts): the labelled picture, what's yours and what's nobody's, the
//     LOS6 version, the organisers' tips, and lines for the team's own strategy on it
//   · a page per set: what to look out for (free lines), QR codes to the set's map draft and civ draft with this
//     team's competitive intelligence (pages/Cabin.tsx ?series=&t=&draft=), the plan (who plays what, flank or
//     pocket, on each map, and what to open with), free lines
//   · notes pages only if needed to make the book a multiple of 4 pages (for folding), and a back cover
// Little to fill in: lines to write on. Public data only (teams, schedule, maps).

import { useEffect, useState } from "react";
import { installPaper } from "../components/Paper";
import { ADMIN_MAP, DRAFT_MAPS, SHOW_DRAFT_MAPS } from "../lib/cmPresets";
import { dayLong, EVENT } from "../lib/event";
import { useFace } from "../lib/faces";
import { mapDetail, STD_START } from "../lib/mapDetails";
import { MapFacts } from "../components/MapFacts";
import { MapTipsList } from "../components/MapTipsList";
import { TIPS_INTRO } from "../lib/mapTips";
import { INTEL_NOTE, TEAM_INTEL, type TeamIntel } from "../lib/teamIntel";
import { findMap, KIND_LABEL, MAP_POOL, mapIcon } from "../lib/maps";
import { MapCallouts } from "../components/MapCallouts";
import QRCode from "qrcode";
import { PUBLIC_SITE } from "../lib/site";
import type { PublishedTeam } from "../lib/publishedTeams";
import { isShowMatch, lahoreTime, sideTeam, teamAt, useSeries, useTeamsOrPlaceholders, type Series } from "../lib/series";
import { SHOW_BASE, useShowTeams } from "../lib/showTeams";
import { teamLogo, TeamCrest, teamSlug } from "../lib/teamLogos";
import "../styles/theme.css";
import "./teambook.css";

type T = PublishedTeam;
// play runs past midnight: a set before 6 am belongs to the evening before
const day = (iso: string) => dayLong(new Date(Date.parse(iso) - 6 * 3600_000).toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" }));
const at = (iso: string) => { const t = lahoreTime(iso).replace(/^\w+ /, ""); return /^(12|[1-5])(:\d\d)? am$/.test(t) ? `${t} (late night)` : t; };
const RULES: [string, string][] = [
  ["15 min", "At your station 15 minutes before your set"],
  ["No help", "No stream, no casters, no outside help at the station"],
  ["5 min", "Up to 5 minutes of pauses per team per game, technical only"],
  ["Drop", "Everyone pauses, eyes off the map; the admin restores"],
  ["Imp", "Sling only once you're in the Imperial Age"],
  ["30 s", "Draft: 30 seconds a turn, no redo"],
];

export function TeamBookPage() {
  installPaper();
  useEffect(() => {
    const el = document.documentElement, before = el.getAttribute("data-theme");
    el.setAttribute("data-theme", "light");
    document.title = "LOS6 · Team books";
    return () => { if (before) el.setAttribute("data-theme", before); else el.removeAttribute("data-theme"); };
  }, []);
  const q = new URLSearchParams(location.search);
  const [which, setWhich] = useState<string>(q.get("team") ?? "all");
  const series = useSeries();
  const teams = useTeamsOrPlaceholders();
  const showTeams = useShowTeams();
  if (!series) return <div className="bk-loading">Loading…</div>;
  const list = which === "all" ? teams.map((_, i) => i) : which === "show" ? [SHOW_BASE, SHOW_BASE + 1] : [Number(which)].filter((i) => teamAt(teams, i));
  return (
    <div className="bk">
      <div className="bk-bar">
        <select value={which} onChange={(e) => setWhich(e.target.value)} aria-label="Which team">
          <option value="all">Every team ({teams.length} books)</option>
          {teams.map((t, i) => <option key={i} value={i}>{t.name}</option>)}
          <option value="show">Show match: both teams</option>
          {showTeams.map((t, i) => <option key={"s" + i} value={SHOW_BASE + i}>Show match: {t.name}</option>)}
        </select>
        <button onClick={() => print()}>Print</button>
        <span>A5. For one PDF per team: node scripts/print-teambooks.mjs</span>
      </div>
      {list.map((i) => <Book key={i} team={i} teams={teams} series={series} />)}
    </div>
  );
}

/** One team's book; team 100 or 101 is a show match team (lib/showTeams.ts): the show match's set and its own,
 *  older map pool (lib/cmPresets.ts SHOW_DRAFT_MAPS), so a shorter book. */
function Book({ team, teams, series }: { team: number; teams: T[]; series: Series[] }) {
  const show = team >= SHOW_BASE;
  const t = teamAt(teams, team) ?? { name: "Show team", color: "#6b5a45", players: [] };
  const sideIn = (s: Series) => (sideTeam(s, "a", series, teams.length) === team ? "a" : sideTeam(s, "b", series, teams.length) === team ? "b" : null);
  const sets = (show ? series.filter((s) => isShowMatch(s)) : series.filter((s) => s.stage !== "show" && (sideIn(s) || s.stage === "final"))).sort((a, b) => a.position - b.position);
  const vs = (s: Series) => { const sd = sideIn(s); return sd ? teamAt(teams, sideTeam(s, sd === "a" ? "b" : "a", series, teams.length)) : null; };
  const showMaps = [ADMIN_MAP, ...SHOW_DRAFT_MAPS];
  // pages in order (numbers after the cover), padded with notes to a multiple of 4 for a folded booklet
  const body: ((n: number) => React.ReactNode)[] = [
    (n) => <Inside key="in" t={t} sets={sets} vs={vs} cabin={(x) => (sideIn(x) === "a" ? "A" : sideIn(x) === "b" ? "B" : "A/B")} n={n} show={show} />,
    ...(show
      ? Array.from({ length: Math.ceil(showMaps.length / 5) }, (_, k) => (n: number) => <ShowMapsPage key={"sm" + k} t={t} maps={showMaps.slice(k * 5, k * 5 + 5)} n={n} />)
      : MAP_POOL.map((m) => (n: number) => <MapPage key={"m" + m.slug} t={t} slug={m.slug} n={n} />)),
  ];
  // know your opponents: the other five teams, on one page
  if (!show) {
    const others = TEAM_INTEL.filter((x) => x.team !== t.name);
    body.push((n) => <IntelPage key="intel" t={t} teams={others} n={n} />);
  }
  for (const x of sets) {
    const opp = vs(x);
    const games = Array.from({ length: x.best_of }, (_, i) => i + 1);
    body.push((n) => <SetPage key={x.id} t={t} s={x} opp={opp} side={sideIn(x)} games={games} n={n} />);
  }
  let notes = 0;
  while ((body.length + notes + 2) % 4) notes++; // + cover and back
  for (let k = 0; k < notes; k++) body.push((n) => <NotesPage key={"n" + k} t={t} n={n} />);
  return (
    <>
      <Cover t={t} show={show} />
      {body.map((f, i) => f(i + 2))}
      <Back t={t} show={show} />
    </>
  );
}

/** Know your opponents: the organisers' read on the other five teams (lib/teamIntel.ts), on one page. */
function IntelPage({ t, teams, n }: { t: T; teams: TeamIntel[]; n: number }) {
  return (
    <Page t={t} title="Know your opponents" n={n} cls="bk-intel">
      {<p className="bk-intel-lead"><b>Exclusive intel.</b> How each team plays, who to target, and the maps to push for or avoid.</p>}
      {teams.map((x) => (
        <article key={x.team} className="bk-intel-t">
          <header><TeamCrest name={x.team} className="bk-intel-crest" /><span><b>{x.team}</b><small>{x.players}</small></span></header>
          <ul>{x.points.map((p) => <li key={p.b}><b>{p.b}</b> {p.t}</li>)}</ul>
          {x.note && <p className="bk-intel-note">{x.note}</p>}
        </article>
      ))}
      <p className="mt-note bk-intel-foot">{INTEL_NOTE}</p>
    </Page>
  );
}

/** The show match's map guide: five maps a page (its pool has no map pack pages): picture, kind, what it's like,
 *  and two lines for the team's plan on it. */
function ShowMapsPage({ t, maps, n }: { t: T; maps: string[]; n: number }) {
  return (
    <Page t={t} title="The map guide" n={n} cls="bk-showmaps">
      {maps.map((name) => {
        const m = findMap(name);
        if (!m) return null;
        return (
          <article key={name} className="bk-map">
            <div className="bk-map-top">
              <img src={mapIcon(m.slug)} alt="" />
              <div>
                <span className={`bk-kind k-${m.kind}`}>{name === ADMIN_MAP ? "Game 1 · admin map" : KIND_LABEL[m.kind]}</span>
                <h3>{name}</h3>
                <p>{m.hook}</p>
                <ul>{m.facts.map((f) => <li key={f}>{f}</li>)}</ul>
              </div>
            </div>
            <div className="bk-lines bk-fill" />
          </article>
        );
      })}
    </Page>
  );
}

function Face({ p, size }: { p: T["players"][number]; size: string }) {
  const face = useFace({ id: p.user_id, url: p.avatar, name: p.name });
  const src = p.photo ?? face ?? p.avatar;
  return <span className="bk-face" style={{ width: size, height: size }}>{src ? <img src={src} alt="" /> : <b>{p.name.slice(0, 1)}</b>}</span>;
}

function Page({ t, title, n, children, cls }: { t: T; title: string; n: number; children: React.ReactNode; cls?: string }) {
  return (
    <section className={`bk-page bk-v${n % 5}${cls ? ` ${cls}` : ""}`} style={{ ["--team" as string]: t.color, ["--pp" as string]: `${(n * 137) % 300}px ${(n * 71) % 300}px` }}>
      <i className="bk-deco" aria-hidden />
      <header className="bk-head"><span><TeamCrest name={t.name} className="bk-head-crest" />{t.name}</span><span>{title}</span></header>
      <div className="bk-body">{children}</div>
      <footer className="bk-foot"><img src="/brand/logo-icon-96.webp" alt="" />{n}</footer>
    </section>
  );
}

function Cover({ t, show }: { t: T; show?: boolean }) {
  const badge = teamLogo(t.name, "badge") ?? teamLogo(t.name);
  return (
    <section className="bk-page bk-cover" style={{ ["--team" as string]: t.color }}>
      <div className="bk-cover-glow" />
      <img className="bk-cover-city" src="/brand/lahore/city.webp" alt="" />
      <div className="bk-cover-top"><img src="/brand/logo-full-512.webp" alt="League of Shaheens VI" /></div>
      <div className="bk-cover-mid">
        {badge && <img className="bk-cover-badge" src={badge} alt="" />}
        <span className="bk-cover-kick">{show ? "Show match · team book" : "Team book"}</span>
        <h1>{t.name}</h1>
        <div className="bk-cover-players">{t.players.map((p) => <span key={p.user_id}><Face p={p} size="17mm" /><b>{p.name}</b></span>)}</div>
      </div>
      <div className="bk-cover-foot">Age of Empires II · {show ? "4v4 show match" : "3v3"} · Lahore · {EVENT.days.length ? `${new Date(EVENT.days[0] + "T12:00:00").getDate()}–${dayLong(EVENT.days[EVENT.days.length - 1]).replace(/^\w+ /, "")}` : ""}</div>
    </section>
  );
}

function Inside({ t, sets, vs, cabin, n, show }: { t: T; sets: Series[]; vs: (s: Series) => T | null; cabin: (s: Series) => string; n: number; show?: boolean }) {
  return (
    <Page t={t} title="This book" n={n}>
      <div className="bk-owner"><span>This book belongs to</span><i /></div>
      <h2 className="bk-h">{show ? "Your match" : "Your sets"}</h2>
      <div className="bk-sets">
        {sets.map((s) => {
          const o = vs(s);
          return (
            <div key={s.id} className={`bk-set${s.stage === "final" ? " is-final" : ""}`}>
              <b>{s.code}</b>
              <span className="bk-set-vs">{o ? <><TeamCrest name={o.name} className="bk-set-crest" />{o.name}</> : <>The other finalist<small>if you make the Grand Final</small></>}</span>
              <span className="bk-set-when">{s.starts_at ? <>{day(s.starts_at)}<small>{at(s.starts_at)} · best of {s.best_of}</small></> : "–"}</span>
              <span className="bk-set-cab">Cabin<b>{cabin(s)}</b></span>
            </div>
          );
        })}
      </div>
      <h2 className="bk-h">How this book works</h2>
      <ol className="bk-howto">
        <li><b>The map guide</b>: what's on each map, and lines for your team's strategy on it. Fill it in as you practise.</li>
        <li><b>{show ? "The match page" : "A page per set"}</b>: before the draft, write what to look out for. Scan the QR codes for the map and civ drafts with their habits and civs left.</li>
        <li><b>The plan</b>: who plays which civ on each map, flank or pocket, and what you open with. Tell the crew your line-up.</li>
      </ol>
      <p className="bk-howto-tip">Short is fine ("Franks", "P", "scouts"). Write whatever helps: it's your book.</p>
      <h2 className="bk-h">At the station</h2>
      <div className="bk-rules">{RULES.map(([k, v]) => <div key={k}><b>{k}</b><span>{v}</span></div>)}</div>
      <p className="bk-keep">Your book: keep it closed when you're not using it. The cabin cameras film your desk.</p>
    </Page>
  );
}

/** One map, a page: the labelled picture, what kind of map, what's yours and what's nobody's, the LOS6 version, the
 *  organisers' tips, then lines for the team's own strategy on it. */
function MapPage({ t, slug, n }: { t: T; slug: string; n: number }) {
  const m = mapDetail(slug), pool = MAP_POOL.find((x) => x.slug === slug);
  if (!m || !pool) return null;
  const admin = pool.name === ADMIN_MAP;
  return (
    <Page t={t} title="The map guide" n={n} cls="bk-mappage">
      <div className="bk-mp-head">
        <span className={`bk-kind k-${pool.kind}`}>{admin ? "Game 1 · admin map" : KIND_LABEL[pool.kind]}</span>
        <h2>{m.name}</h2>
        {admin && <p className="bk-mp-intro"><b>Exclusive intel.</b> {TIPS_INTRO}</p>}
        <p>{pool.hook}{m.start !== STD_START ? ` · Start: ${m.start.replace(STD_START + "; ", "standard, plus ")}` : ""}</p>
      </div>
      <MapCallouts m={m} className="bk-mp-pic" />
      <div className="bk-mp-cols"><MapFacts m={m} headClass="bk-mp-h" skip={["Trees"]} /></div>
      <p className="bk-mp-los6"><b>{m.los6.by}</b> {m.los6.was} <b className="bk-mp-ours">Ours</b> {m.los6.ours}</p>
      {m.tips.length > 0 && <><h3 className="bk-mp-sub">Tips</h3><MapTipsList m={m} className="bk-mp-tips" /></>}
      <h3 className="bk-mp-sub">Our strategy here <small className="bk-h-sub">what you'll practise and play on this map</small></h3>
      <div className="bk-lines bk-fill" />
    </Page>
  );
}

function VsHead({ s, opp, t }: { s: Series; opp: T | null; t: T }) {
  return (
    <div className="bk-vs">
      <span><TeamCrest name={t.name} className="bk-vs-crest" /><b>{t.name}</b></span>
      <span className="bk-vs-mid"><em>{s.code}</em><img src="/brand/vs.webp" alt="vs" /><small>{s.starts_at ? `${day(s.starts_at)} · ${at(s.starts_at)}` : "Best of " + s.best_of}</small></span>
      <span>{opp ? <><TeamCrest name={opp.name} className="bk-vs-crest" /><b>{opp.name}</b></> : <b>The other finalist</b>}</span>
    </div>
  );
}

const Circles = ({ opts }: { opts: string[] }) => <span className="bk-circles">{opts.map((o) => <i key={o}>{o}</i>)}</span>;

/**
 * The draft order for each side of a set (lib/cmPresets.ts): Team A is aoe2cm's host. Map draft: A bans, B bans,
 * B picks, A picks. Civ draft: bans A B B A, then picks in a snake starting with A.
 */
const DRAFT_ORDER: Record<"a" | "b", string> = {
  a: "You're Team A: you ban first in both drafts and pick the first civ; they pick the first map.",
  b: "You're Team B: they ban first in both drafts and pick the first civ; you pick the first map.",
};

const Sub = ({ title, when }: { title: string; when?: string }) => <h2 className="bk-h">{title}{when && <small className="bk-h-sub">{when}</small>}</h2>;

/** A QR code as an image, in the book's ink. */
function useQr(url: string) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => { QRCode.toDataURL(url, { margin: 0, width: 300, color: { dark: "#2b1d12", light: "#00000000" } }).then(setSrc); }, [url]);
  return src;
}

/** A set's QR code: its map or civ draft with this team's competitive intelligence (pages/Cabin.tsx). */
function DraftQr({ s, t, kind }: { s: Series; t: T; kind: "maps" | "civs" }) {
  const qr = useQr(`${PUBLIC_SITE}/cabin?series=${s.code}&t=${teamSlug(t.name)}&draft=${kind}`);
  return (
    <div className="bk-qr">
      {qr ? <img src={qr} alt="" /> : <i />}
      <span><b>{kind === "maps" ? "Map draft" : "Civ draft"}</b><small>{kind === "maps" ? "Each map: their picks and bans, both records" : "Their favourite civs, their bans, what their picks lack"}</small></span>
    </div>
  );
}

/** A set on one page: what to look out for, the draft QR codes, the plan for each map, free lines. */
function SetPage({ t, s, opp, side, games, n }: { t: T; s: Series; opp: T | null; side: "a" | "b" | null; games: number[]; n: number }) {
  const players = t.players.length ? t.players : ([{ user_id: "1", name: "", avatar: null }, { user_id: "2", name: "", avatar: null }, { user_id: "3", name: "", avatar: null }] as T["players"]);
  return (
    <Page t={t} title={s.code} n={n} cls={`bk-setpage${s.best_of > 3 ? " is-bo5" : ""}`}>
      <VsHead s={s} opp={opp} t={t} />
      {side && <p className="bk-order">{DRAFT_ORDER[side]}</p>}
      <Sub title="Before the draft" when="what to look out for" />
      <div className="bk-lines bk-l3" />
      <Sub title="The drafts" when="scan on your phone: live, with their habits" />
      <div className="bk-qrs"><DraftQr s={s} t={t} kind="maps" /><DraftQr s={s} t={t} kind="civs" /></div>
      <Sub title="The plan" when="a civ for each player on each map · circle F (flank) or P (pocket)" />
      <table className="bk-plan">
        <thead>
          <tr><th>Map</th>{players.map((p) => <th key={p.user_id}><Face p={p} size="6mm" /><span>{p.name}</span></th>)}<th className="bk-plan-opp">We open with</th></tr>
        </thead>
        <tbody>
          {games.map((g) => (
            <tr key={g}>
              <th><em>G{g}</em>{g === 1 ? <b>Arabia</b> : <i className="bk-plan-map" />}</th>
              {players.map((p) => <td key={p.user_id}><i className="bk-plan-civ" /><Circles opts={["F", "P"]} /></td>)}
              <td className="bk-plan-opp"><i className="bk-plan-civ" /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <Sub title="Notes" />
      <div className="bk-lines bk-fill" />
    </Page>
  );
}

function NotesPage({ t, n }: { t: T; n: number }) {
  return <Page t={t} title="Notes" n={n} cls="bk-notes-page"><div className="bk-dots" /></Page>;
}

function Back({ t, show }: { t: T; show?: boolean }) {
  return (
    <section className="bk-page bk-cover bk-back" style={{ ["--team" as string]: t.color }}>
      <div className="bk-cover-glow" />
      <img className="bk-cover-city" src="/brand/lahore/fort.webp" alt="" />
      <div className="bk-back-mid">
        <img src="/brand/logo-full-512.webp" alt="" />
        <p>Play well, {t.name}.</p>
        <small>{show ? "League of Shaheens VI · the show match · 4v4" : `League of Shaheens VI · ${DRAFT_MAPS.length + 1} maps · 6 teams · one trophy`}</small>
      </div>
    </section>
  );
}
