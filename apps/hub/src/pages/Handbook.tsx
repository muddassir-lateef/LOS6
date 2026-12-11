// /handbook: the LOS6 handbook as A4 pages, printed to PDF (see scripts/print-handbook.sh,
// output public/LOS6-Handbook.pdf). Live public data only, the same as /public:
// schedule_public, published teams, series, meals_public, site_pages. Re-print after
// the schedule, teams or guide change. On screen it shows the pages stacked.

import QRCode from "qrcode";
import { Fragment, useEffect, useState } from "react";
import { Glyph } from "../components/Brand";
import { installPaper } from "../components/Paper";
import { supabase } from "../lib/auth";
import { readFailed } from "../lib/net";
import { EVENT } from "../lib/event";
import { DRAFTED_WORD, KIND_LABEL, MAP_POOL, mapIcon, mapPic } from "../lib/maps";
import { cad, KIND_NAME, PRIZES, prizeImage, prizeTotals, prizeValue, type Prize } from "../lib/prizes";
import { useSeries, useTeamsOrPlaceholders, type Series } from "../lib/series";
import { teamLogo } from "../lib/teamLogos";
import { usePublicMeals, type PublicMeal } from "./FoodGuide";
import { loadPages, type SitePage } from "./InfoPages";
import "../styles/theme.css";
import "./handbook.css";
import { PUBLIC_SITE } from "../lib/site";

const SITE = PUBLIC_SITE;
const V = EVENT.venue;
const VENUE_DIR = `https://www.google.com/maps/dir/?api=1&destination=${V.lat},${V.lng}`;
/** Google Maps directions for a meal: from the venue to the pin, or the place's own Maps link. */
const mealDir = (m: PublicMeal) =>
  m.lat != null && m.lng != null ? `https://www.google.com/maps/dir/?api=1&origin=${V.lat},${V.lng}&destination=${m.lat},${m.lng}` : m.map_url;
function DirBtn({ href, label = "Directions" }: { href: string; label?: string }) {
  return <a className="hb-dir" href={href} target="_blank" rel="noreferrer"><img src="/brand/pin-venue.webp" alt="" />{label} <span>↗</span></a>;
}
type Item = { id: string; day: string; starts: string; ends: string | null; kind: string; title: string; place: string | null };
type Teams = ReturnType<typeof useTeamsOrPlaceholders>;

const ampm = (t: string) => { const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`; };
const lateKey = (t: string) => ((h) => (h < 6 ? h + 24 : h))(Number(t.slice(0, 2))) * 60 + Number(t.slice(3, 5));
const dayLong = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
const dayShort = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short" });
const clock = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Karachi", weekday: "short", hour: "numeric", minute: "2-digit", hour12: true }).replace(":00", "");
/** "Lahore Samurai" -> "Lahore", for tight spots. */
const city = (name: string) => name.split(" ")[0];

export function useQr(url: string) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => { QRCode.toDataURL(url, { margin: 0, width: 360, color: { dark: "#2b1d12", light: "#00000000" } }).then(setSrc); }, [url]);
  return src;
}

export function HandbookPage() {
  installPaper();
  useEffect(() => {
    const el = document.documentElement, before = el.getAttribute("data-theme");
    el.setAttribute("data-theme", "light");
    document.title = "LOS6 Handbook";
    return () => { if (before) el.setAttribute("data-theme", before); else el.removeAttribute("data-theme"); };
  }, []);
  const series = useSeries();
  const teams = useTeamsOrPlaceholders(6);
  const { meals } = usePublicMeals();
  const [items, setItems] = useState<Item[] | null>(null);
  const [pages, setPages] = useState<SitePage[] | null>(null);
  useEffect(() => {
    const load = () => supabase.from("schedule_public").select("*").order("day").order("starts").then(({ data, error }) => { if (!readFailed(error, load)) setItems((data as Item[]) ?? []); });
    load();
    loadPages().then(setPages, () => setPages([]));
  }, []);
  const qrPublic = useQr(`${SITE}/public`);
  const qrFood = useQr(`${SITE}/food`);
  const ready = !!(series && items && meals && pages && qrPublic && qrFood);
  useEffect(() => { if (ready) document.documentElement.dataset.ready = "1"; }, [ready]);
  if (!ready) return <p className="hb-loading">Preparing the handbook…</p>;

  const page = (slug: string) => pages!.find((p) => p.slug === slug)?.body ?? "";
  const days = EVENT.days.concat("2026-12-21");
  const byDay = (d: string) => items!.filter((i) => i.day === d).sort((a, b) => lateKey(a.starts) - lateKey(b.starts));

  return (
    <div className="hb">
      <button className="hb-print" onClick={() => print()}>Print / save as PDF</button>
      <Cover />
      <Page n={2} section="Welcome"><Welcome teams={teams} qr={qrPublic!} /></Page>
      <Page n={3} section="Schedule">
        <Title kicker="All times Lahore time" title="The Schedule" />
        <div className="hb-sched">{days.slice(0, 4).map((d) => <Day key={d} day={d} list={byDay(d)} series={series!} teams={teams} />)}</div>
        <div className="hb-sched-mon"><Day day={days[4]} list={byDay(days[4])} series={series!} teams={teams} inline /></div>
      </Page>
      <Page n={4} section="Teams"><TeamsPage teams={teams} /></Page>
      <Page n={5} section="Format"><FormatPage series={series!} teams={teams} /></Page>
      <Page n={6} section="Prizes"><PrizesPage /></Page>
      <Page n={7} section="Prizes"><PrizesPage2 /></Page>
      <Page n={8} section="Map pool"><MapsPage /></Page>
      <Page n={9} section="Food"><FoodPage meals={meals!} qr={qrFood!} /></Page>
      <Page n={10} section="Before you come"><BringPage players={page("players")} info={page("info")} /></Page>
      <Page n={11} section="Rules"><RulesPage rules={page("rules")} part={0} /></Page>
      {sections(page("rules")).filter((s) => s.title).length > RULES_FIRST && <Page n={12} section="Rules"><RulesPage rules={page("rules")} part={1} /></Page>}
      <BackCover qr={qrPublic!} />
    </div>
  );
}

// ------------------------------------------------------------------ frame

type PageProps = { n: number; section: string; children: React.ReactNode };
export function Page({ n, section, children }: PageProps) {
  return (
    <section className="hb-page">
      <div className="hb-frame" />
      <img className="hb-orn tl" src="/brand/ornament-top-left.svg" alt="" />
      <img className="hb-orn tr" src="/brand/ornament-top-right.svg" alt="" />
      <img className="hb-orn bl" src="/brand/ornament-bottom-left.svg" alt="" />
      <img className="hb-orn br" src="/brand/ornament-bottom-right.svg" alt="" />
      <header className="hb-head">
        <span className="hb-head-l"><img src="/brand/logo-icon-96.webp" alt="" /> League of Shaheens VI</span>
        <span className="hb-head-r">{section}</span>
      </header>
      <div className="hb-body">{children}</div>
      <footer className="hb-foot"><span className="hb-foot-line" /><b>{n}</b><span className="hb-foot-line" /></footer>
    </section>
  );
}

export function Title({ kicker, title }: { kicker: string; title: string }) {
  return (
    <div className="hb-title">
      <span className="hb-kicker">{kicker}</span>
      <h2>{title}</h2>
      <img className="hb-title-orn" src="/brand/header-2.svg" alt="" />
    </div>
  );
}

export function Scene({ className }: { className?: string }) {
  return (
    <div className={`hb-scene ${className ?? ""}`}>
      <div className="hb-sky" />
      <img className="hb-mosque" src="/brand/lahore/mosque.webp" alt="" />
      <img className="hb-fort" src="/brand/lahore/fort.webp" alt="" />
      <div className="hb-haze" />
      <img className="hb-city" src="/brand/lahore/city.webp" alt="" />
      <div className="hb-motes">{Array.from({ length: 22 }, (_, i) => <i key={i} style={{ left: `${(i * 41) % 100}%`, top: `${30 + ((i * 23) % 45)}%`, opacity: 0.35 + ((i * 7) % 6) / 10 }} />)}</div>
    </div>
  );
}

// ------------------------------------------------------------------ cover

function Cover() {
  return (
    <section className="hb-page hb-cover">
      <Scene />
      <div className="hb-lantern l"><img src="/brand/lahore/lantern-2.webp" alt="" /></div>
      <div className="hb-lantern r"><img src="/brand/lahore/lantern-3.webp" alt="" /></div>
      <div className="hb-cover-frame" />
      <img className="hb-corner tl" src="/brand/corner-top-left.svg" alt="" />
      <img className="hb-corner tr" src="/brand/corner-top-right.svg" alt="" />
      <img className="hb-corner bl" src="/brand/corner-bottom-left.svg" alt="" />
      <img className="hb-corner br" src="/brand/corner-bottom-right.svg" alt="" />
      <img className="hb-cover-falcon" src="/brand/falcon-flight.svg" alt="" />
      <div className="hb-cover-text">
        <img className="hb-cover-logo" src="/brand/logo-full-512.webp" alt="League of Shaheens VI" />
        <span className="hb-cover-kicker">Age of Empires II · 3v3 LAN</span>
        <h1>The Handbook</h1>
        <img className="hb-cover-orn" src="/brand/header-2.svg" alt="" />
        <p className="hb-cover-date">17–20 December 2026</p>
        <p className="hb-cover-venue">{EVENT.venue.name} · Lahore</p>
      </div>
      <div className="hb-cover-foot">Schedule · Teams · Format · Prizes · Map pool · Food · Rules</div>
    </section>
  );
}

function BackCover({ qr }: { qr: string }) {
  return (
    <section className="hb-page hb-cover hb-back">
      <Scene />
      <div className="hb-cover-frame" />
      <img className="hb-corner tl" src="/brand/corner-top-left.svg" alt="" />
      <img className="hb-corner tr" src="/brand/corner-top-right.svg" alt="" />
      <img className="hb-corner bl" src="/brand/corner-bottom-left.svg" alt="" />
      <img className="hb-corner br" src="/brand/corner-bottom-right.svg" alt="" />
      <div className="hb-back-text">
        <img className="hb-back-icon" src="/brand/logo-icon-384.webp" alt="" />
        <h2>See you in Lahore</h2>
        <img className="hb-cover-orn" src="/brand/header-2.svg" alt="" />
        <a className="hb-back-qr" href={`${SITE}/public`}><img src={qr} alt="" /></a>
        <p>Live scores, standings, the schedule and the food map:</p>
        <p className="hb-back-url">aoepak.com/los6/public</p>
        <p className="hb-back-small">This handbook was made from the event hub. If anything changes, the page above has the latest.</p>
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ welcome

function Welcome({ teams, qr }: { teams: Teams; qr: string }) {
  const players = teams.reduce((a, t) => a + t.players.length, 0);
  const facts: [string, string, string][] = [
    ["schedule", "17–20 December", "Thursday to Sunday, matches every afternoon and late into the night"],
    ["accommodation", EVENT.venue.name, "Lahore. Check-in on Thursday at 11:30 am"],
    ["teams", `6 teams of 3`, `${players || 18} players, every team plays every other team once`],
    ["leaderboard", "15 + 1 matches", "Best of 3 in the group, best of 5 in the Grand Final"],
    ["live", "On stream", "Every match cast live, with a show match on Friday night"],
    ["food", "Every meal sorted", "Breakfast and dinner each day, tea and snacks through the night"],
  ];
  const contents = [["The Schedule", 3], ["The Teams", 4], ["Format & fixtures", 5], ["The Prizes", 6], ["The Map Pool", 8], ["The Food Plan", 9], ["Before you come", 10], ["Rules", 11]] as const;
  return (
    <>
      <Title kicker="Welcome to" title="League of Shaheens VI" />
      <p className="hb-lead">
        Four days, six teams, one trophy. The sixth League of Shaheens brings Pakistan's Age of Empires II community together in Lahore for
        a 3v3 LAN: a full round robin, a Grand Final on Sunday night, food from the city's best spots, and every game on stream.
        This handbook has everything you need: when to show up, who plays whom, the maps, the meals and the rules.
      </p>
      <div className="hb-facts">
        {facts.map(([g, b, s]) => (
          <div key={b} className="hb-fact">
            <Glyph name={g} size={30} className="hb-fact-g" />
            <b>{b}</b>
            <span>{s}</span>
          </div>
        ))}
      </div>
      <div className="hb-welcome-row">
        <div className="hb-contents">
          <h3>Inside</h3>
          <ol>{contents.map(([t, p]) => <li key={t}><span>{t}</span><i /><b>{p}</b></li>)}</ol>
        </div>
        <a className="hb-qr-card hb-qr-link" href={`${SITE}/public`}>
          <img src={qr} alt="" />
          <b>Follow it live</b>
          <span>Scores, standings and the schedule, updated as games finish</span>
          <span className="hb-url">aoepak.com/los6/public</span>
        </a>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ schedule

function matchSeries(i: Item, series: Series[]) {
  const m = /^Match (\d+)/.exec(i.title);
  if (m) return series.find((s) => s.code === `M${m[1]}`);
  if (/^Grand Final/i.test(i.title)) return series.find((s) => s.stage === "final");
  return undefined;
}

function Day({ day, list, series, teams, inline }: { day: string; list: Item[]; series: Series[]; teams: Teams; inline?: boolean }) {
  return (
    <div className={`hb-day${inline ? " inline" : ""}`}>
      <div className="hb-day-head">
        <span className="hb-day-n">{Number(day.slice(8))}</span>
        <span><b>{dayShort(day)}</b><span>{dayLong(day).split(" ").slice(1).join(" ")}</span></span>
      </div>
      <ol className="hb-tl">
        {list.map((i) => {
          const s = matchSeries(i, series);
          return (
            <li key={i.id} className={`hb-tl-row k-${i.kind}${s?.stage === "final" ? " is-final" : ""}`}>
              <span className="hb-tl-time">{ampm(i.starts)}</span>
              <span className="hb-tl-dot" />
              <div className="hb-tl-body">
                {s ? <Fixture s={s} teams={teams} /> : <><b>{i.title}</b>{i.place && i.kind !== "meal" && <span className="hb-tl-place">{i.place}</span>}</>}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function side(s: Series, k: "a" | "b", teams: Teams) {
  const i = k === "a" ? s.team_a : s.team_b;
  return i !== null && teams[i] ? teams[i].name : (k === "a" ? s.seed_a : s.seed_b) ?? "TBD";
}
function Fixture({ s, teams }: { s: Series; teams: Teams }) {
  const a = side(s, "a", teams), b = side(s, "b", teams);
  const crest = (n: string) => teamLogo(n) ? <img className="hb-fx-crest" src={teamLogo(n)!} alt="" /> : <span className="hb-fx-seed">{n}</span>;
  return (
    <div className="hb-fx">
      <span className="hb-fx-code">{s.stage === "final" ? "GF" : s.code}<i>Bo{s.best_of}</i></span>
      <span className="hb-fx-teams">
        {crest(a)}<span className="hb-fx-name">{teamLogo(a) ? city(a) : ""}</span>
        <img className="hb-fx-vs" src={s.stage === "final" ? "/brand/trophy.svg" : "/brand/crossed-swords.webp"} alt="vs" />
        <span className="hb-fx-name r">{teamLogo(b) ? city(b) : ""}</span>{crest(b)}
      </span>
    </div>
  );
}

// ------------------------------------------------------------------ teams

function TeamsPage({ teams }: { teams: Teams }) {
  return (
    <>
      <Title kicker="Six teams of three" title="The Teams" />
      <div className="hb-teams">
        {teams.map((t, i) => (
          <article key={t.name + i} className="hb-team" style={{ ["--c" as any]: t.color }}>
            <div className="hb-team-badge">{teamLogo(t.name, "badge") ? <img src={teamLogo(t.name, "badge")!} alt="" /> : <span>{t.name[0]}</span>}</div>
            <h3>{t.name}</h3>
            <ul>{t.players.map((p) => <li key={p.user_id}><img src={p.photo ?? p.avatar ?? "/brand/logo-icon-96.webp"} alt="" referrerPolicy="no-referrer" /><span>{p.name}</span></li>)}</ul>
            {!t.players.length && <p className="hb-muted">Announced soon</p>}
          </article>
        ))}
      </div>
    </>
  );
}

// ------------------------------------------------------------------ format

function FormatPage({ series, teams }: { series: Series[]; teams: Teams }) {
  const group = series.filter((s) => s.stage === "group");
  const gf = series.find((s) => s.stage === "final");
  const cell = (a: number, b: number) => group.find((s) => (s.team_a === a && s.team_b === b) || (s.team_a === b && s.team_b === a));
  return (
    <>
      <Title kicker="Full round robin, then the Grand Final" title="Format & Fixtures" />
      <div className="hb-steps">
        <div className="hb-step"><span className="hb-step-n">I</span><b>Group stage</b><span>Every team plays every other team once: 15 matches, each a best of 3 with map and civ drafts.</span></div>
        <div className="hb-step"><span className="hb-step-n">II</span><b>Points table</b><span>Wins and close losses both count. The table decides who reaches Sunday night.</span></div>
        <div className="hb-step gold"><span className="hb-step-n">III</span><b>Grand Final</b><span>The top 2 play a best of 5 on Sunday at 10 pm. 1st place is Team A: the first ban and the first civ.</span></div>
      </div>
      <div className="hb-points">
        {[["2–0", "3", "Clean win"], ["2–1", "2", "Win"], ["1–2", "1", "Close loss"], ["0–2", "0", "Loss"]].map(([r, p, l]) => (
          <div key={r} className="hb-pt"><span className="hb-pt-r">{r}</span><b>{p}</b><span>{p === "1" ? "point" : "points"}</span><i>{l}</i></div>
        ))}
      </div>
      <p className="hb-note">Teams level on points: head-to-head result (when exactly two are level), then map difference, then maps won.</p>
      <h3 className="hb-h3">Who plays whom, and when</h3>
      <div className="hb-grid" style={{ ["--n" as any]: teams.length }}>
        <span className="hb-grid-corner" />
        {teams.map((t, j) => <span key={j} className="hb-grid-top">{teamLogo(t.name) ? <img src={teamLogo(t.name)!} alt="" /> : null}<b>{city(t.name)}</b></span>)}
        {teams.map((t, i) => (
          <Fragment key={i}>
            <span className="hb-grid-side">{teamLogo(t.name) ? <img src={teamLogo(t.name)!} alt="" /> : null}<b>{city(t.name)}</b></span>
            {teams.map((_, j) => {
              if (i === j) return <span key={j} className="hb-grid-self"><img src="/brand/logo-icon-96.webp" alt="" /></span>;
              const s = cell(i, j);
              return <span key={j} className="hb-grid-cell">{s ? <><b>{s.code}</b><span>{s.starts_at ? clock(s.starts_at) : "TBD"}</span></> : "–"}</span>;
            })}
          </Fragment>
        ))}
      </div>
      {gf && (
        <div className="hb-gf">
          <img src="/brand/trophy.svg" alt="" />
          <div><span className="hb-kicker">Sunday 20 December · 10 pm · best of 5</span><b>Grand Final: 1st vs 2nd</b><span>Closing ceremony and the trophy right after</span></div>
          <img src="/brand/trophy.svg" alt="" />
        </div>
      )}
    </>
  );
}

// ------------------------------------------------------------------ maps

function MapsPage() {
  return (
    <>
      <Title kicker={`${DRAFTED_WORD[0].toUpperCase() + DRAFTED_WORD.slice(1)} maps, all drafted · game 1 is drawn at random from the last two`} title="The Map Pool" />
      <div className="hb-maps is-ten">
        {MAP_POOL.map((m) => (
          <article key={m.slug} className={`hb-map k-${m.kind}`}>
            <span className={`hb-map-kind k-${m.kind}`}>{KIND_LABEL[m.kind]}</span>
            <img className="hb-map-icon" src={mapPic(m.slug)} alt="" />
            <h3>{m.name}</h3>
            <p>{m.hook}</p>
            <ul>{m.facts.slice(0, 1).map((f) => <li key={f}>{f}</li>)}</ul>
          </article>
        ))}
      </div>
      <h3 className="hb-maps-how">How the map draft works</h3>
      <div className="hb-steps four">
        <div className="hb-step"><span className="hb-step-n">I</span><b>Ban</b><span>A coin toss at the draft makes one team Team A (in the final, 1st place). Each team bans a map, Team A first.</span></div>
        <div className="hb-step"><span className="hb-step-n">II</span><b>Pick</b><span>Team B picks a map, then Team A. In the Grand Final, two each: B, A, A, B.</span></div>
        <div className="hb-step"><span className="hb-step-n">III</span><b>Ban to two</b><span>A, B, B, A ban until two maps are left (A, B in the final). Equal bans for both teams.</span></div>
        <div className="hb-step gold"><span className="hb-step-n">IV</span><b>Game 1 drawn</b><span>The draft picks game 1 at random from the last two. After each game, the loser picks the next map.</span></div>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ food

function FoodPage({ meals, qr }: { meals: PublicMeal[]; qr: string }) {
  const dated = meals.filter((m) => m.day && m.at);
  const always = meals.filter((m) => !m.day);
  const days = [...new Set(dated.map((m) => m.day!))].sort();
  return (
    <>
      <Title kicker="Every meal, where and when" title="The Food Plan" />
      <div className="hb-food">
        {days.map((d) => (
          <div key={d} className="hb-food-day">
            <div className="hb-food-date"><b>{dayShort(d)}</b><span>{Number(d.slice(8))}</span></div>
            <div className="hb-food-meals">
              {dated.filter((m) => m.day === d).map((m) => (
                <div key={m.id} className="hb-meal">
                  {mealDir(m) && <DirBtn href={mealDir(m)!} />}
                  <span className="hb-meal-time">{ampm(m.at!)}{m.ends ? `–${ampm(m.ends)}` : ""}</span>
                  <b>{m.title}{m.vendor ? <> · <span className="hb-meal-vendor">{m.vendor}</span></> : null}</b>
                  {(m.place || m.menu || m.public_note || m.sponsor) && (
                    <span className="hb-meal-sub">
                      {[m.place, m.menu, m.public_note, m.sponsor ? `Sponsored by ${m.sponsor}` : null].filter(Boolean).join(" · ")}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <img className="hb-food-art" src="/brand/lahore/mosque-card.webp" alt="" />
      <div className="hb-food-row">
        {always.length > 0 && (
          <div className="hb-always">
            <Glyph name="food" size={28} />
            <div><b>All day, every day</b>{always.map((m) => <span key={m.id}>{m.title}</span>)}</div>
          </div>
        )}
        <a className="hb-qr-card small hb-qr-link" href={`${SITE}/food`}>
          <img src={qr} alt="" />
          <div><b>Map and directions</b><span>Every spot on one map, with Google Maps links</span><span className="hb-url">aoepak.com/los6/food</span></div>
        </a>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ guide pages

/** The guide's Markdown subset (## headings, - bullets, - [ ] boxes, > notes, **bold**, links), print style. */
export function inline(text: string) {
  const out: React.ReactNode[] = [];
  const re = /\*\*(.+?)\*\*|\*(.+?)\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;
  let last = 0, m: RegExpExecArray | null, i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1]) out.push(<b key={i++}>{m[1]}</b>);
    else if (m[2]) out.push(<em key={i++}>{m[2]}</em>);
    else out.push(<a key={i++} href={m[4]}>{m[3]}</a>);
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
export type Section = { title: string; lines: string[] };
export function sections(md: string): Section[] {
  const out: Section[] = [];
  for (const raw of md.split(/\r?\n/)) {
    const l = raw.trimEnd();
    if (/^> \*\*Draft/.test(l)) continue; // organiser notes, not for print
    if (/^#{1,2} /.test(l)) out.push({ title: l.replace(/^#+ /, ""), lines: [] });
    else if (l.trim()) (out.at(-1) ?? (out.push({ title: "", lines: [] }), out[0])).lines.push(l);
  }
  return out;
}
export function Md({ s, glyph }: { s: Section; glyph?: string }) {
  return (
    <div className="hb-md">
      {s.title && <h3>{glyph && <Glyph name={glyph} size={22} />}{inline(s.title)}</h3>}
      {s.lines.map((l, i) => {
        const b = /^\s*[-*]\s+(\[( |x|X)\]\s+)?(.*)$/.exec(l);
        if (b) return <p key={i} className={b[1] ? "hb-tick" : "hb-bullet"}>{inline(b[3])}</p>;
        if (l.startsWith("> ")) return <p key={i} className="hb-md-note">{inline(l.slice(2))}</p>;
        return <p key={i}>{inline(l)}</p>;
      })}
    </div>
  );
}

function BringPage({ players, info }: { players: string; info: string }) {
  const bring = sections(players);
  const intro = bring.find((s) => !s.title);
  const pick = sections(info).filter((s) => /where|getting there|questions/i.test(s.title));
  const glyphs: Record<string, string> = { Where: "accommodation", "Getting there": "transport", Questions: "polls" };
  return (
    <>
      <Title kicker="Pack this before you leave home" title="Before You Come" />
      {intro && <p className="hb-callout">{inline(intro.lines.join(" ").replace(/^> /, "").replace(/ Tick things off.*$/, ""))}</p>}
      <div className="hb-cols">
        <div className="hb-col">{bring.filter((s) => s.title).map((s) => <Md key={s.title} s={s} />)}</div>
        <div className="hb-col side">
          {pick.map((s) => <Md key={s.title} s={s} glyph={glyphs[s.title]} />)}
          <div className="hb-check-in">
            <span className="hb-kicker">Thursday 17 December</span>
            <b>Check-in 11:30 am</b>
            <span>PC and account setup until 1:30 pm. Opening ceremony at 1:30, first match at 2 pm.</span>
            <DirBtn href={VENUE_DIR} label={`Directions to ${V.name}`} />
          </div>
          <div className="hb-units">{["archer", "knight", "monk", "king"].map((u) => <img key={u} src={`/brand/unit-${u}.webp`} alt="" />)}</div>
        </div>
      </div>
    </>
  );
}

/** How many rule sections go on the first Rules page; the rest go on a second one. */
const RULES_FIRST = 3;
function RulesPage({ rules, part }: { rules: string; part: 0 | 1 }) {
  const all = sections(rules).filter((s) => s.title);
  const glyph = ["leaderboard", "casting", "live", "teams"];
  const two = all.length > RULES_FIRST;
  const list = !two ? all : part === 0 ? all.slice(0, RULES_FIRST) : all.slice(RULES_FIRST);
  const first = part === 0 ? 0 : RULES_FIRST;
  return (
    <>
      <Title kicker={part === 0 ? "Play fair, play hard" : "Play fair, play hard · continued"} title="The Rules" />
      {!two ? (
        <div className="hb-rules">
          {list.map((s, i) => <div key={s.title} className="hb-rule-card"><Md s={s} glyph={glyph[i % glyph.length]} /></div>)}
        </div>
      ) : (() => {
        // the first card full width, the rest into two columns, each card to the shorter one (by text length)
        const card = (s: Section, i: number) => <div key={s.title} className="hb-rule-card"><Md s={s} glyph={glyph[(first + i) % glyph.length]} /></div>;
        const cols: [Section, number][][] = [[], []], len = [0, 0];
        list.slice(1).forEach((s, i) => { const k = len[0] <= len[1] ? 0 : 1; cols[k].push([s, i + 1]); len[k] += 120 + s.lines.join(" ").length; });
        return (
          <div className="hb-rules flow">
            {list[0] && card(list[0], 0)}
            <div className="hb-rules-cols">{cols.map((c, k) => <div key={k}>{c.map(([s, i]) => card(s, i))}</div>)}</div>
          </div>
        );
      })()}
      {(!two || part === 1) && <div className="hb-seal-row">
        <img src="/brand/seal-oxblood.webp" alt="" />
        <span>Admins have the final word. Good luck, have fun, and may your villagers never idle.</span>
      </div>}
    </>
  );
}

// ------------------------------------------------------------------ prizes

const byValue = [...PRIZES].sort((a, b) => prizeValue(b) - prizeValue(a));

export function PrizeCard({ p, big }: { p: Prize; big?: boolean }) {
  return (
    <article className={`hb-prize${big ? " big" : ""}`} style={{ ["--t" as any]: p.tint }}>
      <div className="hb-prize-stage">
        <img src={prizeImage(p.slug)} alt="" onError={(e) => (e.currentTarget.style.visibility = "hidden")} />
        {p.qty > 1 && <span className="hb-prize-qty">×{p.qty}</span>}
      </div>
      <div className="hb-prize-text">
        <span className="hb-prize-brand">{p.brand} · {KIND_NAME[p.kind][0]}</span>
        <h3>{p.name}</h3>
        {p.facts.length > 0 && <ul>{p.facts.map((f) => <li key={f}>{f}</li>)}</ul>}
        <div className="hb-prize-foot">
          <b>{cad(p.each)}{p.qty > 1 ? " each" : ""}</b>
          <span>Donated by <i>{p.donor}</i></span>
        </div>
      </div>
    </article>
  );
}

function PrizesPage() {
  const t = prizeTotals();
  return (
    <>
      <Title kicker="Donated by the community" title="The Prizes" />
      <p className="hb-lead short">
        {t.count} prizes worth <b>{cad(t.value)}</b> at their original prices, all donated by members of the community.
        They are handed out across the whole tournament: most go to the players, and some go to the spectators.
      </p>
      <div className="hb-prize-stats">
        <div><b>{t.count}</b><span>prizes</span></div>
        <div className="gold"><b>{cad(t.value)}</b><span>estimated value</span></div>
        {t.kinds.map((k) => <div key={k.kind}><b>{k.count}</b><span>{KIND_NAME[k.kind][k.count === 1 ? 0 : 1]}</span></div>)}
      </div>
      <div className="hb-prizes big">{byValue.slice(0, 4).map((p) => <PrizeCard key={p.slug} p={p} big />)}</div>
    </>
  );
}

function PrizesPage2() {
  const t = prizeTotals();
  return (
    <>
      <Title kicker="Every prize, by value" title="The Showcase" />
      <div className="hb-prizes">{byValue.slice(4).map((p) => <PrizeCard key={p.slug} p={p} />)}</div>
      <div className="hb-donors one">
        <div className="hb-donor total">
          <span className="hb-kicker">In total</span>
          <b>{cad(t.value)}</b>
          <span>{t.count} prizes, donated by the community</span>
        </div>
      </div>
      <p className="hb-note center">Values are original retail prices in Canadian dollars (US prices converted).</p>
    </>
  );
}
