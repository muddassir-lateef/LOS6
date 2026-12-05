// /teambook: the printed team books, A5, one per team (?team=2 for one), given to each team with a pen as their
// own notebook for the event. Print with scripts/print-teambooks.sh (one PDF per team) or the Print button.
//   · cover: the team badge, its name, the players' photos, LOS6
//   · inside cover: whose book it is, the team's sets (day, time, cabin), the rules at the station
//   · the map guide: every map, its picture, what it's like and what it does with hunt (lib/intel.ts MAP_NOTES),
//     and a few lines
//   · how to use it: three steps, one page
//   · per set, in the order the set happens:
//       1. Before the draft: maps we want / would ban; must-have, nice-to-have and avoid civs; our bans, theirs expected
//       2. After the draft: what got drafted (maps, both teams' civs, bans), then who plays what, flank or pocket, on
//          each map, and what we expect them to play there
//       3. After each game: won or lost, what they played, what decided it, one change for the next game
//   · notes pages (to make the book a multiple of 4 pages, for folding) and a back cover
// Mostly ticks and circles: little to write. Public data only (teams, schedule, maps).

import { useEffect, useState } from "react";
import { installPaper } from "../components/Paper";
import { ADMIN_MAP, DRAFT_MAPS } from "../lib/cmPresets";
import { dayLong, EVENT } from "../lib/event";
import { useFace } from "../lib/faces";
import { mapDetail } from "../lib/mapDetails";
import { MapFacts } from "../components/MapFacts";
import { MapCallouts } from "../components/MapCallouts";
import { findMap, KIND_LABEL, MAP_POOL, mapIcon } from "../lib/maps";
import type { PublishedTeam } from "../lib/publishedTeams";
import { lahoreTime, sideTeam, teamAt, useSeries, useTeamsOrPlaceholders, type Series } from "../lib/series";
import { teamLogo, TeamCrest } from "../lib/teamLogos";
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
  if (!series) return <div className="bk-loading">Loading…</div>;
  const list = which === "all" ? teams.map((_, i) => i) : [Number(which)].filter((i) => teams[i]);
  return (
    <div className="bk">
      <div className="bk-bar">
        <select value={which} onChange={(e) => setWhich(e.target.value)} aria-label="Which team">
          <option value="all">Every team ({teams.length} books)</option>
          {teams.map((t, i) => <option key={i} value={i}>{t.name}</option>)}
        </select>
        <button onClick={() => print()}>Print</button>
        <span>A5. For one PDF per team: node scripts/print-teambooks.mjs</span>
      </div>
      {list.map((i) => <Book key={i} team={i} teams={teams} series={series} />)}
    </div>
  );
}

function Book({ team, teams, series }: { team: number; teams: T[]; series: Series[] }) {
  const t = teams[team];
  const sideIn = (s: Series) => (sideTeam(s, "a", series, teams.length) === team ? "a" : sideTeam(s, "b", series, teams.length) === team ? "b" : null);
  const sets = series.filter((s) => s.stage !== "show" && (sideIn(s) || s.stage === "final")).sort((a, b) => a.position - b.position);
  const vs = (s: Series) => { const sd = sideIn(s); return sd ? teamAt(teams, sideTeam(s, sd === "a" ? "b" : "a", series, teams.length)) : null; };
  const drafted = MAP_POOL.filter((m) => m.name !== ADMIN_MAP);
  // pages in order (numbers after the cover), padded with notes to a multiple of 4 for a folded booklet
  const body: ((n: number) => React.ReactNode)[] = [
    (n) => <Inside key="in" t={t} sets={sets} vs={vs} cabin={(x) => (sideIn(x) === "a" ? "A" : sideIn(x) === "b" ? "B" : "A/B")} n={n} />,
    (n) => <HowTo key="how" t={t} n={n} />,
    ...MAP_POOL.map((m) => (n: number) => <MapPage key={"m" + m.slug} t={t} slug={m.slug} n={n} />),
  ];
  for (const x of sets) {
    const opp = vs(x);
    const games = Array.from({ length: x.best_of }, (_, i) => i + 1);
    body.push((n) => <BeforeDraft key={x.id + "1"} t={t} s={x} opp={opp} side={sideIn(x)} maps={drafted.map((m) => m.name)} n={n} />);
    body.push((n) => <AfterDraft key={x.id + "2"} t={t} s={x} opp={opp} n={n} />);
    for (let k = 0; k < games.length; k += 3) body.push((n) => <AfterGames key={x.id + "3" + k} t={t} s={x} opp={opp} games={games.slice(k, k + 3)} n={n} />);
  }
  let notes = 2;
  while ((body.length + notes + 2) % 4) notes++; // + cover and back
  for (let k = 0; k < notes; k++) body.push((n) => <NotesPage key={"n" + k} t={t} n={n} />);
  return (
    <>
      <Cover t={t} />
      {body.map((f, i) => f(i + 2))}
      <Back t={t} />
    </>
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

function Cover({ t }: { t: T }) {
  const badge = teamLogo(t.name, "badge") ?? teamLogo(t.name);
  return (
    <section className="bk-page bk-cover" style={{ ["--team" as string]: t.color }}>
      <div className="bk-cover-glow" />
      <img className="bk-cover-city" src="/brand/lahore/city.webp" alt="" />
      <div className="bk-cover-top"><img src="/brand/logo-full-512.webp" alt="League of Shaheens VI" /></div>
      <div className="bk-cover-mid">
        {badge && <img className="bk-cover-badge" src={badge} alt="" />}
        <span className="bk-cover-kick">Team book</span>
        <h1>{t.name}</h1>
        <div className="bk-cover-players">{t.players.map((p) => <span key={p.user_id}><Face p={p} size="17mm" /><b>{p.name}</b></span>)}</div>
      </div>
      <div className="bk-cover-foot">Age of Empires II · 3v3 · Lahore · {EVENT.days.length ? `${new Date(EVENT.days[0] + "T12:00:00").getDate()}–${dayLong(EVENT.days[EVENT.days.length - 1]).replace(/^\w+ /, "")}` : ""}</div>
    </section>
  );
}

function Inside({ t, sets, vs, cabin, n }: { t: T; sets: Series[]; vs: (s: Series) => T | null; cabin: (s: Series) => string; n: number }) {
  return (
    <Page t={t} title="This book" n={n}>
      <div className="bk-owner"><span>This book belongs to</span><i /></div>
      <h2 className="bk-h">Your sets</h2>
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
      <h2 className="bk-h">At the station</h2>
      <div className="bk-rules">{RULES.map(([k, v]) => <div key={k}><b>{k}</b><span>{v}</span></div>)}</div>
      <p className="bk-keep">Your book: keep it closed when you're not using it. The cabin cameras film your desk.</p>
    </Page>
  );
}

const Tick = ({ label }: { label: string }) => <span className="bk-tick"><i />{label}</span>;

/** One map, a full page: the annotated picture, what's by your base and on the map, the LOS6 version, your read. */
function MapPage({ t, slug, n }: { t: T; slug: string; n: number }) {
  const m = mapDetail(slug), pool = MAP_POOL.find((x) => x.slug === slug);
  if (!m || !pool) return null;
  const admin = pool.name === ADMIN_MAP;
  return (
    <Page t={t} title="The map guide" n={n} cls="bk-mappage">
      <div className="bk-mp-head">
        <span className={`bk-kind k-${pool.kind}`}>{admin ? "Game 1 · admin map" : KIND_LABEL[pool.kind]}</span>
        <h2>{m.name}</h2>
        <p>{pool.hook}</p>
      </div>
      <MapCallouts m={m} className="bk-mp-pic" />
      <p className="bk-mp-start"><b>Start</b> {m.start}</p>
      <div className="bk-mp-cols">
        <MapFacts m={m} headClass="bk-mp-h" />
      </div>
      <p className="bk-mp-los6"><span className="bk-mp-was"><b>{m.los6.by}</b> {m.los6.was}</span><b>Ours</b> {m.los6.ours}</p>
      {m.tips.length > 0 && <><h3 className="bk-mp-sub">Tips</h3><ul className="bk-mp-tips">{m.tips.map((x) => <li key={x}>{x}</li>)}</ul></>}
      <h3 className="bk-mp-sub">Our notes</h3>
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

/** The step banner at the top of a set's page: 1 Before the draft, 2 After the draft, 3 After each game. */
function Step({ k, title, when }: { k: 1 | 2 | 3; title: string; when: string }) {
  return (
    <div className="bk-step">
      <span className="bk-step-n">{k}</span>
      <span className="bk-step-t"><b>{title}</b><small>{when}</small></span>
      <span className="bk-step-dots">{[1, 2, 3].map((d) => <i key={d} className={d === k ? "on" : d < k ? "done" : ""} />)}</span>
    </div>
  );
}
const Slots = ({ n, cls }: { n: number; cls?: string }) => <span className={`bk-slots${cls ? ` ${cls}` : ""}`} style={{ gridTemplateColumns: `repeat(${Math.min(n, 5)}, 1fr)` }}>{Array.from({ length: n }, (_, i) => <i key={i} />)}</span>;
const Circles = ({ opts }: { opts: string[] }) => <span className="bk-circles">{opts.map((o) => <i key={o}>{o}</i>)}</span>;

/**
 * The draft order for each side of a set (lib/cmPresets.ts): Team A is aoe2cm's host. Map draft: A bans, B bans,
 * B picks, A picks. Civ draft: bans A B B A, then picks in a snake starting with A.
 */
const DRAFT_ORDER: Record<"a" | "b", string> = {
  a: "You're Team A: you ban first in both drafts and pick the first civ; they pick the first map.",
  b: "You're Team B: they ban first in both drafts and pick the first civ; you pick the first map.",
};

/** Step 1: what we want from the map and civ drafts. */
function BeforeDraft({ t, s, opp, side, maps, n }: { t: T; s: Series; opp: T | null; side: "a" | "b" | null; maps: string[]; n: number }) {
  return (
    <Page t={t} title={`${s.code} · 1 before the draft`} n={n}>
      <VsHead s={s} opp={opp} t={t} />
      <Step k={1} title="Before the draft" when={`Together, 5 minutes, before the captain drafts.${side ? ` ${DRAFT_ORDER[side]}` : ""}`} />
      <h2 className="bk-h">Map draft <small className="bk-h-sub">circle what you'd do with each map · game 1 is Arabia</small></h2>
      <div className="bk-mapgrid">
        {maps.map((m) => {
          const pm = findMap(m);
          return (
            <div key={m}>
              {pm && <img src={mapIcon(pm.slug)} alt="" />}
              <b>{m}</b>
              <Circles opts={["Want", "Ban"]} />
            </div>
          );
        })}
      </div>
      <div className="bk-row2">
        <div><span className="bk-lab">We'll pick</span><Slots n={s.best_of === 5 ? 2 : 1} /></div>
        <div><span className="bk-lab">They'll want</span><Slots n={2} /></div>
      </div>
      <h2 className="bk-h">Civ draft <small className="bk-h-sub">short names are fine</small></h2>
      <div className="bk-civplan">
        <div><span className="bk-lab">Must-have</span><Slots n={5} /></div>
        <div><span className="bk-lab">Nice to have</span><Slots n={5} /></div>
        <div><span className="bk-lab">Avoid</span><Slots n={4} /></div>
        <div className="bk-civplan-2">
          <span><span className="bk-lab">We ban</span><Slots n={2} /></span>
          <span><span className="bk-lab">They'll ban</span><Slots n={2} /></span>
        </div>
      </div>
    </Page>
  );
}

/** Step 2: what got drafted, then who plays what where (and what we expect from them there). */
function AfterDraft({ t, s, opp, n }: { t: T; s: Series; opp: T | null; n: number }) {
  const players = t.players.length ? t.players : ([{ user_id: "1", name: "", avatar: null }, { user_id: "2", name: "", avatar: null }, { user_id: "3", name: "", avatar: null }] as T["players"]);
  const picks = s.best_of * players.length;
  const games = Array.from({ length: s.best_of }, (_, i) => i + 1);
  return (
    <Page t={t} title={`${s.code} · 2 after the draft`} n={n} cls={s.best_of > 3 ? "is-bo5" : undefined}>
      <Step k={2} title="After the draft" when="3 minutes. Copy what got drafted, then decide who plays what. Tell the crew your line-up before each game." />
      <h2 className="bk-h">What got drafted</h2>
      <div className="bk-drafted">
        <div className="bk-maps-out">
          <span className="bk-lab">Maps</span>
          {games.map((g) => <span key={g} className="bk-mapslot"><em>G{g}</em>{g === 1 ? <b>Arabia</b> : <><i /><Circles opts={["us", "them"]} /></>}</span>)}
        </div>
        <div><span className="bk-lab">Our civs</span><Slots n={picks} cls="sm" /></div>
        <div><span className="bk-lab">Their civs</span><Slots n={picks} cls="sm" /></div>
        <div className="bk-civplan-2">
          <span><span className="bk-lab">Bans · ours</span><Slots n={2} cls="sm" /></span>
          <span><span className="bk-lab">Theirs</span><Slots n={2} cls="sm" /></span>
        </div>
      </div>
      <h2 className="bk-h">Who plays what <small className="bk-h-sub">a civ for each player on each map · circle F (flank) or P (pocket)</small></h2>
      <table className="bk-plan">
        <thead>
          <tr><th>Map</th>{players.map((p) => <th key={p.user_id}><Face p={p} size="7mm" /><span>{p.name}</span></th>)}<th className="bk-plan-opp">{opp ? `${opp.name.split(" ").slice(-1)[0]} will play` : "They'll play"}</th></tr>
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
      <h2 className="bk-h">Notes <small className="bk-h-sub">anything to remember for this set</small></h2>
      <div className="bk-lines bk-fill" />
    </Page>
  );
}

/** Step 3: one block per game: the result, what they played, what decided it, one change. */
function AfterGames({ t, s, opp, games, n }: { t: T; s: Series; opp: T | null; games: number[]; n: number }) {
  return (
    <Page t={t} title={`${s.code} · 3 after each game${games[0] > 1 ? " (cont.)" : ""}`} n={n}>
      {games[0] === 1 && <Step k={3} title="After each game" when="1 minute, while the next lobby is made. Circle, then write one line." />}
      {games.map((g) => (
        <article key={g} className="bk-game">
          <div className="bk-game-h">
            <b>Game {g}</b>
            <span className="bk-map-line">{g === 1 ? "Arabia" : <i />}</span>
            <span className="bk-wl"><i>W</i><i>L</i></span>
          </div>
          <div className="bk-game-row"><span className="bk-lab">{opp ? `${opp.name.split(" ").slice(-1)[0]} played` : "They played"}</span><Slots n={3} cls="sm" /><span className="bk-lab bk-mini">their pocket</span><Slots n={1} cls="sm" /></div>
          <div className="bk-game-row"><span className="bk-lab">It came down to</span><Circles opts={["Early fights", "Economy", "Army mix", "Map control", "Late game"]} /></div>
          <div className="bk-game-row bk-change"><span className="bk-lab">Next game we</span><i /></div>
          <div className="bk-lines bk-fill" />
        </article>
      ))}
    </Page>
  );
}

/** The one page that says how the book works. */
function HowTo({ t, n }: { t: T; n: number }) {
  const steps: [string, string, string][] = [
    ["Before the draft", "5 minutes, together", "Circle the maps you want and the ones you'd ban. Write your must-have civs, nice-to-haves, civs to avoid, and what you'll ban."],
    ["After the draft", "3 minutes", "Copy what got drafted: the maps and both teams' civs. Then fill the grid: a civ for each player on each map, flank or pocket, and what you think they'll play there."],
    ["After each game", "1 minute", "Circle won or lost, write the civs they played, circle what decided it, and one thing to do next game."],
  ];
  return (
    <Page t={t} title="How to use this book" n={n}>
      <p className="bk-lead">Every set has three pages, in the order the set happens. Ticks and circles first; a few words where it helps.</p>
      <div className="bk-how">
        {steps.map(([title, when, what], i) => (
          <div key={title} className="bk-how-s"><span className="bk-step-n">{i + 1}</span><div><b>{title}</b><small>{when}</small><p>{what}</p></div></div>
        ))}
      </div>
      <h2 className="bk-h">Marks</h2>
      <div className="bk-legend">
        <span><Circles opts={["Want"]} /> circle one</span>
        <span><span className="bk-slots sm" style={{ gridTemplateColumns: "1fr", width: "16mm" }}><i /></span> a word or a civ</span>
        <span><Tick label="" /> tick</span>
      </div>
      <h2 className="bk-h">Tips</h2>
      <ul className="bk-tips">
        <li><b>The cabin screen helps.</b> During the draft it shows their favourite civs and what they ban; before each game, their civs left and their usual pocket player. Copy what matters.</li>
        <li><b>Short is fine:</b> "Franks", "P", "rush". Nobody else reads this book.</li>
        <li><b>The map guide</b> (next pages) is for before the event: tick your read on each map once, and the map draft is quick.</li>
        <li><b>Tell the crew your line-up</b> before each game, as always. The book is for your team.</li>
        <li><b>Keep it closed</b> when you're not writing: the cabin cameras film the desk.</li>
      </ul>
    </Page>
  );
}

function NotesPage({ t, n }: { t: T; n: number }) {
  return <Page t={t} title="Notes" n={n} cls="bk-notes-page"><div className="bk-dots" /></Page>;
}

function Back({ t }: { t: T }) {
  return (
    <section className="bk-page bk-cover bk-back" style={{ ["--team" as string]: t.color }}>
      <div className="bk-cover-glow" />
      <img className="bk-cover-city" src="/brand/lahore/fort.webp" alt="" />
      <div className="bk-back-mid">
        <img src="/brand/logo-full-512.webp" alt="" />
        <p>Play well, {t.name}.</p>
        <small>League of Shaheens VI · {DRAFT_MAPS.length + 1} maps · 6 teams · one trophy</small>
      </div>
    </section>
  );
}
