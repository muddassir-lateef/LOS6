// /public (and /food): the shareable event page, no sign-in. Tabs for the schedule,
// teams, matches and standings, the map pool, the food plan and the guide. Reads
// only public data: schedule_public, published_teams, series, meals_public,
// site_pages. Always dark, with the Lahore scene from the broadcast up top.

import { BookOpen, CalendarDays, ChevronRight, Clock, Download, Flag, Gift, Map as MapIcon, Mic, Radio, Share2, Sparkles, Swords, Trophy, Tv, UtensilsCrossed } from "lucide-react";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { castersOf, useSeriesCasters, type CasterRow } from "../lib/casting";
import { Glyph } from "../components/Brand";
import { SiteNav } from "../components/SiteNav";
import { PaperBackdrop } from "../components/Paper";
import { supabase } from "../lib/auth";
import { readFailed } from "../lib/net";
import { EVENT } from "../lib/event";
import { DRAFTED_WORD, KIND_LABEL, MAP_POOL, mapIcon, mapPic, type PoolMap } from "../lib/maps";
import { MapDetailView } from "../components/MapDetailView";
import { FINALISTS, isShowMatch, sideTeam, standings, useSeries, useTeamsOrPlaceholders, winnerOf, type Series, teamAt } from "../lib/series";
import { SHOW_BASE, useShowTeams } from "../lib/showTeams";
import { cad, KIND_NAME, PRIZES, prizeImage, prizeTotals, prizeValue, type Prize } from "../lib/prizes";
import { TeamCrest, teamLogo } from "../lib/teamLogos";
import { FoodGuide } from "./FoodGuide";
import { InfoView } from "./InfoPages";
import { Avatar } from "./Portal";
import "../styles/theme.css";
import "./portal.css";
import "./spectator.css";
import "./food.css";
import "./public.css";
import { PollNudge } from "../components/PollNudge";
import { appPath, SITE_URL } from "../lib/site";
import { myTime, useMyTime } from "../lib/localTime";

type Tab = "schedule" | "teams" | "matches" | "prizes" | "maps" | "food" | "info";
const TABS: { id: Tab; label: string; glyph?: string; icon: typeof Trophy }[] = [
  { id: "schedule", label: "Schedule", glyph: "schedule", icon: CalendarDays },
  { id: "teams", label: "Teams", glyph: "teams", icon: Flag },
  { id: "matches", label: "Matches", glyph: "leaderboard", icon: Trophy },
  { id: "prizes", label: "Prizes", icon: Gift },
  { id: "maps", label: "Map pool", icon: MapIcon },
  { id: "food", label: "Food", glyph: "food", icon: UtensilsCrossed },
  { id: "info", label: "Event info", icon: BookOpen },
];
const START = new Date("2026-12-17T13:30:00+05:00"); // opening ceremony

// ---- Lahore time helpers. Schedule rows use the event day: times before 6 am belong to the night before.
const ampm = (t: string) => { const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`; };
const realStart = (day: string, t: string) => {
  const d = new Date(`${day}T${t.slice(0, 5)}:00+05:00`);
  return Number(t.slice(0, 2)) < 6 ? new Date(+d + 864e5) : d;
};
const lateKey = (t: string) => ((h) => (h < 6 ? h + 24 : h))(Number(t.slice(0, 2))) * 60 + Number(t.slice(3, 5));
const dayTab = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short" });
const dayLong = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
const lahoreDay = (d = new Date()) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" });
const lahoreClock = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Karachi", weekday: "short", hour: "numeric", minute: "2-digit", hour12: true }).replace(":00", "");
function useNow(ms = 30_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}
const until = (ms: number) => {
  const m = Math.max(0, Math.round(ms / 60e3)), h = Math.floor(m / 60), d = Math.floor(h / 24);
  return d ? `${d} day${d === 1 ? "" : "s"} ${h % 24} h` : h ? `${h} h ${m % 60} min` : `${m} min`;
};

function useHashTab(fallback: Tab): [Tab, (t: Tab) => void] {
  const read = () => (TABS.find((t) => `#${t.id}` === location.hash)?.id ?? fallback);
  const [tab, setTab] = useState<Tab>(read);
  useEffect(() => {
    const on = () => setTab(read());
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const go = (t: Tab) => {
    history.replaceState(null, "", `${location.pathname}#${t}`);
    setTab(t);
    document.querySelector(".pub-tabs")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  return [tab, go];
}

export function PublicPage() {
  // always dark here (the scene is built for it), without touching the visitor's saved theme
  useEffect(() => {
    const el = document.documentElement, before = el.getAttribute("data-theme");
    el.setAttribute("data-theme", "dark");
    return () => { if (before) el.setAttribute("data-theme", before); else el.removeAttribute("data-theme"); };
  }, []);
  const [tab, go] = useHashTab(appPath().startsWith("/food") ? "food" : "schedule");
  const series = useSeries() ?? [];
  const teams = useTeamsOrPlaceholders(6);
  const casting = useSeriesCasters();
  const now = useNow();
  const [copied, setCopied] = useState(false);
  const live = series.find((s) => s.status === "live");
  const gf = series.find((s) => s.stage === "final");
  const champ = gf && gf.status === "done" ? winnerOf({ ...gf, team_a: sideTeam(gf, "a", series, teams.length), team_b: sideTeam(gf, "b", series, teams.length) }) : null;
  const players = teams.reduce((a, t) => a + t.players.length, 0);

  const openTeam = useOpenTeam(go);
  const share = async () => {
    const url = `${SITE_URL}/public${location.hash}`;
    try {
      if (navigator.share) await navigator.share({ title: "League of Shaheens VI", text: "LOS6: schedule, teams, matches, maps and food", url });
      else { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    } catch { /* share sheet closed */ }
  };

  return (
    <CastersCtx.Provider value={casting}>
    <OpenTeamCtx.Provider value={openTeam}>
    <div className="sp pub">
      <PaperBackdrop />
      <PollNudge />
      <SiteNav>
        <a className="btn btn-sm btn-ghost pub-pdf sn-hide-sm" href="/LOS6-Handbook.pdf" download><Download size={14} /> Handbook</a>
        <button className="btn btn-sm btn-ghost pub-share" onClick={share} aria-label="Share this page"><Share2 size={14} /> <span>{copied ? "Link copied" : "Share"}</span></button>
      </SiteNav>

      <div className="fp-hero-band">
      <section className="fp-hero pub-hero">
        <div className="fp-sky" />
        <img className="fp-mosque" src="/brand/lahore/mosque.webp" alt="" />
        <img className="fp-fort" src="/brand/lahore/fort.webp" alt="" />
        <div className="fp-haze" />
        <img className="fp-city" src="/brand/lahore/city.webp" alt="" />
        <div className="fp-fade" />
        <div className="fp-lantern l"><img src="/brand/lahore/lantern-2.webp" alt="" /></div>
        <div className="fp-lantern r"><img src="/brand/lahore/lantern-3.webp" alt="" /></div>
        <img className="pub-falcon" src="/brand/falcon-flight.svg" alt="" />
        <div className="fp-motes" aria-hidden="true">{Array.from({ length: 16 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${-(i * 1.7) % 9}s`, animationDuration: `${8 + (i % 5) * 2}s` }} />)}</div>
        <div className="fp-hero-text pub-hero-text">
          <img className="pub-logo" src="/brand/logo-full-512.webp" alt="League of Shaheens VI" />
          <div className="fp-kicker">Age of Empires II · 3v3 LAN · Lahore</div>
          <div className="fp-orn" aria-hidden="true" />
          <p className="fp-sub pub-sub"><b>17–20 December 2026</b> · {EVENT.venue.name}</p>
          <div className="fp-stats">
            <span><b>6</b> teams</span>
            {players > 0 && <span><b>{players}</b> players</span>}
            <span><b>16</b> matches</span>
            <span><b>{MAP_POOL.length}</b> maps</span>
          </div>
          {live ? (
            <button className="pub-live" onClick={() => go("matches")}><span className="fg-pulse" /> Live now · {liveLine(live, series, teams)}</button>
          ) : champ !== null && teams[champ] ? (
            <div className="pub-countdown"><Trophy size={15} /> Champions: <b>{teams[champ].name}</b></div>
          ) : now < START ? (
            <div className="pub-countdown"><Clock size={15} /> Starts in <b>{until(+START - +now)}</b></div>
          ) : null}
        </div>
      </section>
      </div>

      <nav className="pub-tabs" aria-label="Sections">
        <div className="pub-tabs-in" role="tablist">
          {TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} className="pub-tab" onClick={() => go(t.id)}>
              {t.glyph ? <Glyph name={t.glyph} size={20} /> : <t.icon size={18} />}
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </nav>

      <main className="sp-main pub-main">
        {tab === "schedule" && <ScheduleTab now={now} series={series} teams={teams} go={go} />}
        {tab === "teams" && <TeamsTab series={series} teams={teams} />}
        {tab === "matches" && <MatchesTab series={series} teams={teams} />}
        {tab === "prizes" && <PrizesTab />}
        {tab === "maps" && <MapsTab />}
        {tab === "food" && <><Title kicker="Every meal, where and when" title="The Food Plan" /><FoodGuide /></>}
        {tab === "info" && <><Title kicker="Times, venue, what to bring, the rules" title="Event info" /><InfoView /></>}

        <footer className="pub-foot">
          <img src="/brand/logo-icon-96.webp" alt="" width={46} height={46} />
          <b>League of Shaheens VI</b>
          <span>{EVENT.venue.name}, {EVENT.venue.city} · 17–20 December 2026</span>
          <span className="pub-foot-links"><a href="/LOS6-Handbook.pdf" download>Download the handbook (PDF)</a> · <a href="/">Open the LOS6 hub</a> · <button onClick={share}>Share this page</button></span>
        </footer>
      </main>
    </div>
    </OpenTeamCtx.Provider>
    </CastersCtx.Provider>
  );
}

/** The event sections a signed-in spectator gets in the app's Event tab: everything the public Home page
 *  has (schedule, matches, teams, prizes, map pool, food, event info), plus links to Crowd scouting and
 *  Day recap. The public site is a subset of the app, never the other way round. */
export type EventSection = Exclude<Tab, never>;
export const EVENT_SECTIONS: { id: Tab; label: string }[] = [
  { id: "schedule", label: "Schedule" }, { id: "matches", label: "Matches" }, { id: "teams", label: "Teams" },
  { id: "prizes", label: "Prizes" }, { id: "maps", label: "Map pool" }, { id: "food", label: "Food" }, { id: "info", label: "Event info" },
];
export function EventSections({ section, onSection }: { section: Tab; onSection: (t: Tab) => void }) {
  const series = useSeries() ?? [];
  const teams = useTeamsOrPlaceholders(6);
  const casting = useSeriesCasters();
  const now = useNow();
  const openTeam = useOpenTeam(onSection);
  return (
    <CastersCtx.Provider value={casting}>
    <OpenTeamCtx.Provider value={openTeam}>
      <div className="pub sp-event">
        <nav className="sp-event-tabs" aria-label="Event">
          {EVENT_SECTIONS.map((s) => <button key={s.id} className={`chip ${section === s.id ? "is-on" : ""}`} aria-pressed={section === s.id} onClick={() => onSection(s.id)}>{s.label}</button>)}
          <a className="chip" href="/scouting">Crowd scouting</a>
          <a className="chip" href="/fantasy">Fantasy league</a>
          <a className="chip" href="/recap">Day recap</a>
        </nav>
        <div className="pub-main sp-event-main">
          {section === "schedule" && <ScheduleTab now={now} series={series} teams={teams} go={onSection} />}
          {section === "teams" && <TeamsTab series={series} teams={teams} />}
          {section === "matches" && <MatchesTab series={series} teams={teams} />}
          {section === "prizes" && <PrizesTab />}
          {section === "maps" && <MapsTab />}
          {section === "food" && <><Title kicker="Every meal, where and when" title="The Food Plan" /><FoodGuide /></>}
          {section === "info" && <><Title kicker="Times, venue, what to bring, the rules" title="Event info" /><InfoView /></>}
        </div>
      </div>
    </OpenTeamCtx.Provider>
    </CastersCtx.Provider>
  );
}

type Teams = ReturnType<typeof useTeamsOrPlaceholders>;
const teamOf = (s: Series, side: "a" | "b", all: Series[], teams: Teams) => {
  const i = sideTeam(s, side, all, teams.length);
  const t = teamAt(teams, i);
  return t ? { i, name: t.name, color: t.color, players: t.players } : { i: null, name: (side === "a" ? s.seed_a : s.seed_b) ?? "TBD", color: "#6b5a48", players: [] as Teams[number]["players"] };
};
function liveLine(s: Series, all: Series[], teams: Teams) {
  const a = teamOf(s, "a", all, teams), b = teamOf(s, "b", all, teams);
  return `${a.name} ${s.score_a}–${s.score_b} ${b.name}`;
}

function Title({ kicker, title }: { kicker: string; title: string }) {
  return (
    <div className="pub-title">
      <span className="pub-title-kicker">{kicker}</span>
      <h2>{title}</h2>
      <span className="pub-title-orn" aria-hidden="true" />
    </div>
  );
}

// ------------------------------------------------------------------ schedule

type Item = { id: string; day: string; starts: string; ends: string | null; kind: string; title: string; place: string | null };

function ScheduleTab({ now, series, teams, go }: { now: Date; series: Series[]; teams: Teams; go: (t: Tab) => void }) {
  const [items, setItems] = useState<Item[] | null>(null);
  useEffect(() => {
    const load = () => supabase.from("schedule_public").select("*").order("day").order("starts").then(({ data, error }) => { if (!readFailed(error, load)) setItems((data as Item[]) ?? []); });
    load();
  }, []);
  const days = useMemo(() => [...new Set((items ?? []).map((i) => i.day))].filter((d) => d >= EVENT.days[0]), [items]);
  const today = lahoreDay(now);
  const [day, setDay] = useState<string | null>(null);
  const myTimes = useMyTime().show;
  useShowTeams(); // the show match's card reads its teams (lib/series teamAt), loaded here
  const shown = day ?? (days.includes(today) ? today : days[0]) ?? null;
  if (!items) return <p className="muted small">Loading the schedule…</p>;

  const list = items.filter((i) => i.day === shown).sort((a, b) => lateKey(a.starts) - lateKey(b.starts));
  const state = (i: Item) => {
    const s = realStart(i.day, i.starts);
    const e = i.ends ? realStart(i.day, i.ends) : new Date(+s + 30 * 60e3);
    const end = e <= s ? new Date(+e + 864e5) : e;
    return now >= end ? "done" : now >= s ? "now" : "later";
  };
  const seriesFor = (i: Item) => {
    const m = /^Match (\d+)/.exec(i.title);
    if (m) return series.find((s) => s.code === `M${m[1]}`);
    if (/^Grand Final/i.test(i.title)) return series.find((s) => s.stage === "final");
    // the spectators' 4v4 show match: its own card, with both show teams (hover a team for its players)
    if (i.kind === "showmatch") return series.find((s) => isShowMatch(s));
    return undefined;
  };

  return (
    <>
      <Title kicker="Lahore time (PKT)" title="Schedule" />
      <MyTimeSwitch />
      <div className="fg-days" role="tablist" aria-label="Day">
        {days.map((d) => (
          <button key={d} role="tab" aria-selected={d === shown} className="fg-day" onClick={() => setDay(d)}>
            <span className="fg-day-wd">{d === today ? "Today" : dayTab(d)}</span>
            <span className="fg-day-n">{Number(d.slice(8, 10))}</span>
            <span className="fg-day-dots" aria-hidden="true">{Array.from({ length: Math.min(4, items.filter((x) => x.day === d && x.kind === "match").length) }, (_, k) => <i key={k} />)}</span>
          </button>
        ))}
      </div>
      {shown && <h3 className="fg-day-title">{dayLong(shown)}</h3>}
      <ol className={`pub-tl${myTimes ? " has-my" : ""}`}>
        {list.map((i) => {
          const st = state(i);
          const s = seriesFor(i);
          return (
            <li key={i.id} className={`pub-tl-row k-${i.kind} is-${st}`}>
              <div className="pub-tl-time">
                <b>{ampm(i.starts)}{myTimes && <small> PKT</small>}</b>
                {i.ends && <span>to {ampm(i.ends)}</span>}
                <MyTime at={realStart(i.day, i.starts)} />
              </div>
              <span className="pub-tl-node">{kindIcon(i)}</span>
              <div className="pub-tl-body">
                {s ? <MatchCard s={s} all={series} teams={teams} compact /> : (
                  <div className={`pub-ev k-${i.kind}`}>
                    <b>{i.title}</b>
                    {i.place && <span className="muted xs">{i.place}</span>}
                    {i.kind === "meal" && <button className="pub-link" onClick={() => go("food")}>Food plan <ChevronRight size={13} /></button>}
                  </div>
                )}
                {st === "now" && <span className="pub-now"><span className="fg-pulse" /> Happening now</span>}
              </div>
            </li>
          );
        })}
      </ol>
    </>
  );
}

function kindIcon(i: Item) {
  if (i.kind === "match") return /final/i.test(i.title) ? <Trophy size={15} /> : <Swords size={15} />;
  if (i.kind === "meal") return <UtensilsCrossed size={15} />;
  if (i.kind === "ceremony") return <Sparkles size={15} />;
  if (i.kind === "showmatch") return <Tv size={15} />;
  if (i.kind === "broadcast") return <Radio size={15} />;
  return <Flag size={15} />;
}

/** Opens a team's card on the Teams tab (clicking a crest or a name anywhere on the page). */
const OpenTeamCtx = createContext<((i: number) => void) | null>(null);
function useOpenTeam(go: (t: Tab) => void) {
  return (i: number) => {
    go("teams");
    // once the Teams tab is drawn: bring that team's card into view and flash it
    setTimeout(() => {
      const el = document.getElementById(`pub-team-${i}`);
      if (!el) return;
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.classList.remove("is-flash"); void el.offsetWidth; el.classList.add("is-flash");
    }, 120);
  };
}

/** "8:30 am your time" under a Lahore time, for visitors abroad (lib/localTime.ts) */
function MyTime({ at, className }: { at: Date; className?: string }) {
  const { show } = useMyTime();
  return show ? <span className={className ?? "pub-my"} title="Your time (from this device's time zone)">{myTime(at)} your time</span> : null;
}

/** The switch for it, under "Lahore time" (abroad only) */
function MyTimeSwitch() {
  const { abroad, on, setOn, tzLabel } = useMyTime();
  if (!abroad) return null;
  return (
    <label className="pub-mytime">
      <input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} />
      <span>Also show my time · <b>{tzLabel}</b></span>
    </label>
  );
}

/** Who casts each series (lib/casting.ts), for the match cards. */
const CastersCtx = createContext<CasterRow[] | null>(null);

/** One series: both crests, names, score or time, status, and its casters. */
function MatchCard({ s, all, teams, compact }: { s: Series; all: Series[]; teams: Teams; compact?: boolean }) {
  const a = teamOf(s, "a", all, teams), b = teamOf(s, "b", all, teams);
  const cast = castersOf(useContext(CastersCtx), s.id);
  const openTeam = useContext(OpenTeamCtx);
  const { show: myTimes } = useMyTime();
  const w = s.status === "done" ? winnerOf({ ...s, team_a: a.i, team_b: b.i }) : null;
  // hovering (or focusing) a team shows who plays for it
  const roster = (t: typeof a) => t.players.length > 0 && (
    <span className="pub-mc-roster" role="tooltip">
      <b>{t.name}</b>
      {t.players.map((p) => <span key={p.user_id} className="pub-mc-player"><Avatar url={p.photo ?? p.avatar} name={p.name} size={30} /><span>{p.name}</span></span>)}
    </span>
  );
  const side = (t: typeof a, score: number, right?: boolean) => (
    <div className={`pub-mc-team${right ? " r" : ""}${w !== null ? (w === t.i ? " is-win" : " is-lose") : ""}`} style={{ ["--c" as any]: t.color }}>
      {roster(t)}
      {t.i !== null && t.i < SHOW_BASE && openTeam ? (
        <button type="button" className="pub-mc-open" onClick={() => openTeam(t.i!)} title={`See ${t.name}: players and record`}>
          {teamLogo(t.name) ? <TeamCrest name={t.name} className="pub-mc-crest" /> : t.players.length ? <LineupStrip players={t.players} /> : <span className="pub-mc-seed">{t.name.replace(/^team\s+/i, "").slice(0, 3)}</span>}
          <span className="pub-mc-name">{t.name}</span>
        </button>
      ) : <>
        {teamLogo(t.name) ? <TeamCrest name={t.name} className="pub-mc-crest" /> : t.players.length ? <LineupStrip players={t.players} /> : <span className="pub-mc-seed">{t.name.replace(/^team\s+/i, "").slice(0, 3)}</span>}
        <span className="pub-mc-name">{t.name}</span>
      </>}
      {s.status !== "upcoming" && <b className="pub-mc-score">{score}</b>}
    </div>
  );
  return (
    <div className={`pub-mc${s.stage === "final" ? " is-final" : ""}${s.status === "live" ? " is-live" : ""}${compact ? " compact" : ""}`}>
      <div className="pub-mc-head">
        <span>{s.label} · Best of {s.best_of}{isShowMatch(s) ? " · 4v4" : ""}</span>
        {s.status === "live" ? <span className="pub-mc-live"><span className="fg-pulse" /> Live</span> : s.status === "done" ? <span className="muted">Final score</span> : s.starts_at ? <span className="muted pub-mc-when">{lahoreClock(s.starts_at)}{myTimes && " PKT"}<MyTime at={new Date(s.starts_at)} className="pub-mc-my" /></span> : null}
      </div>
      <div className="pub-mc-body">
        {side(a, s.score_a)}
        <img className="pub-mc-vs" src={s.stage === "final" ? "/brand/trophy.svg" : "/brand/crossed-swords.webp"} alt="vs" />
        {side(b, s.score_b, true)}
      </div>
      {cast.length > 0 && <div className="pub-mc-cast"><Mic size={13} /> Cast by {cast.map((c) => c.name).join(" & ")}</div>}
    </div>
  );
}

/** A team without a crest (the show match's teams): its line-up's photos side by side, each fading into smoke at the
 *  sides and the bottom where the next one overlaps (as in the show match guide). A player without a cut-out photo
 *  is a round avatar. */
function LineupStrip({ players }: { players: Teams[number]["players"] }) {
  return (
    <span className="pub-mc-faces" aria-hidden>
      {players.slice(0, 4).map((p) => <StripFace key={p.user_id} url={p.photo ?? null} avatar={p.avatar ?? null} name={p.name} />)}
    </span>
  );
}
function StripFace({ url, avatar, name }: { url: string | null; avatar: string | null; name: string }) {
  const [bad, setBad] = useState(false);
  if (url && !bad) return <img className="cut" src={url} alt="" referrerPolicy="no-referrer" onError={() => setBad(true)} />;
  return avatar ? <img className="round" src={avatar} alt="" referrerPolicy="no-referrer" /> : <span className="init">{name.slice(0, 1).toUpperCase()}</span>;
}

// ------------------------------------------------------------------ teams

function TeamsTab({ series, teams }: { series: Series[]; teams: Teams }) {
  const rows = standings(series, teams.length);
  const rankOf = (i: number) => rows.findIndex((r) => r.team === i);
  const anyPlayed = rows.some((r) => r.played);
  if (!teams.some((t) => t.players.length)) return <><Title kicker="Six teams of three" title="The Teams" /><p className="muted small pub-empty">The teams will be announced soon.</p></>;
  return (
    <>
      <Title kicker="Six teams of three" title="The Teams" />
      <div className="pub-teams">
        {teams.map((t, i) => {
          const r = rows[rankOf(i)];
          return (
            <article key={t.name + i} id={`pub-team-${i}`} className="pub-team" style={{ ["--c" as any]: t.color }}>
              <img className="pub-team-orn tl" src="/brand/ornament-top-left.svg" alt="" />
              <img className="pub-team-orn tr" src="/brand/ornament-top-right.svg" alt="" />
              <div className="pub-team-badge">
                {teamLogo(t.name, "badge") ? <img src={teamLogo(t.name, "badge")!} alt="" /> : <span className="pub-team-letter">{t.name.slice(0, 1)}</span>}
              </div>
              <h3 className="pub-team-name">{t.name}</h3>
              {anyPlayed && r && <div className="pub-team-rec">{rankOf(i) + 1}{["st", "nd", "rd"][rankOf(i)] ?? "th"} · {r.points} pts · {r.wins}–{r.losses}</div>}
              <ul className="pub-team-players">
                {t.players.map((p) => <li key={p.user_id}><Avatar url={p.photo ?? p.avatar} name={p.name} size={56} /><span>{p.name}</span></li>)}
              </ul>
            </article>
          );
        })}
      </div>
    </>
  );
}

// ------------------------------------------------------------------ matches

function MatchesTab({ series, teams }: { series: Series[]; teams: Teams }) {
  const rows = standings(series, teams.length);
  const group = series.filter((s) => s.stage === "group");
  const played = group.filter((s) => s.status === "done").length;
  const gf = series.find((s) => s.stage === "final");
  const byDay = new Map<string, Series[]>();
  for (const s of group) {
    // after-midnight matches belong to the evening before
    const t = s.starts_at ? new Date(+new Date(s.starts_at) - 6 * 3600e3) : null;
    const d = t ? lahoreDay(t) : "tbd";
    byDay.set(d, [...(byDay.get(d) ?? []), s]);
  }
  const openTeam = useContext(OpenTeamCtx);
  const medal = ["/brand/medal-gold.webp", "/brand/medal-silver.webp", "/brand/medal-bronze.webp"];
  return (
    <>
      <Title kicker={`Group stage · ${played} of ${group.length} played`} title="Standings" />
      <div className="pub-table card">
        <div className="pub-tr pub-th"><span>#</span><span>Team</span><span>P</span><span>W–L</span><span className="pub-maps">Maps</span><span>Pts</span></div>
        {rows.map((r, i) => {
          const t = teams[r.team];
          return (
            <div key={r.team} className={`pub-tr${i < FINALISTS ? " is-in" : ""}`} style={{ ["--c" as any]: t?.color }}>
              <span className="pub-pos">{played && i < 3 ? <img src={medal[i]} alt={`${i + 1}`} /> : i + 1}</span>
              <span className="pub-tname">{openTeam && t ? <button type="button" className="pub-tname-open" onClick={() => openTeam(r.team)} title={`See ${t.name}`}><TeamCrest name={t?.name} className="pub-t-crest" /><span>{t?.name}</span></button> : <><TeamCrest name={t?.name} className="pub-t-crest" /><span>{t?.name}</span></>}</span>
              <span>{r.played}</span>
              <span>{r.wins}–{r.losses}</span>
              <span className="pub-maps">{r.gw}–{r.gl}</span>
              <b>{r.points}</b>
            </div>
          );
        })}
        <p className="pub-table-foot">Top {FINALISTS} play the Grand Final · 2–0 win 3 pts · 2–1 win 2 · a loss 0 · ties: head-to-head, then map difference, then a one-game decider</p>
      </div>

      {gf && (
        <>
          <Title kicker="Sunday 20 December · 10 pm" title="Grand Final" />
          <MatchCard s={gf} all={series} teams={teams} />
        </>
      )}

      <Title kicker="Every team plays every other team once" title="Fixtures & results" />
      {[...byDay.entries()].map(([d, list]) => (
        <section key={d} className="pub-fx-day">
          <h3 className="pub-fx-title">{d === "tbd" ? "Time to be confirmed" : dayLong(d)}</h3>
          <div className="pub-fx">{list.map((s) => <MatchCard key={s.id} s={s} all={series} teams={teams} compact />)}</div>
        </section>
      ))}
    </>
  );
}

// ------------------------------------------------------------------ map pool

function MapsTab() {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <>
      {open && <MapDetailView slug={open} onClose={() => setOpen(null)} />}
      <Title kicker={`${DRAFTED_WORD[0].toUpperCase() + DRAFTED_WORD.slice(1)} maps, all drafted`} title="The Map Pool" />
      <p className="pub-maps-note"><Swords size={15} /> Before each series, the captains ban and pick from these {DRAFTED_WORD} maps, then game 1 is drawn at random from the last two. After each game, the loser picks the next map.</p>
      <div className="pub-maps-grid is-ten">{MAP_POOL.map((m) => <MapCard key={m.slug} m={m} onOpen={() => setOpen(m.slug)} />)}</div>
    </>
  );
}

function MapCard({ m, onOpen }: { m: PoolMap; onOpen: () => void }) {
  return (
    <article className={`pub-map k-${m.kind}`}>
      <span className={`pub-map-kind k-${m.kind}`}>{KIND_LABEL[m.kind]}</span>
      <img className="pub-map-icon" src={mapPic(m.slug)} alt="" />
      <h3>{m.name}</h3>
      <p>{m.hook}</p>
      <ul>{m.facts.map((f) => <li key={f}>{f}</li>)}</ul>
      <button className="pub-map-more" onClick={onOpen}>Full details</button>
    </article>
  );
}

// ------------------------------------------------------------------ prizes

function PrizesTab() {
  const t = prizeTotals();
  const list = [...PRIZES].sort((a, b) => prizeValue(b) - prizeValue(a));
  return (
    <>
      <Title kicker="Donated by the community" title="The Prizes" />
      <p className="pub-prize-lead">
        {t.count} prizes worth <b>{cad(t.value)}</b> at their original prices. They are handed out across the whole tournament:
        most go to the players, and some go to the spectators.
      </p>
      <div className="pub-prize-stats">
        <div className="gold"><b>{cad(t.value)}</b><span>estimated value</span></div>
        <div><b>{t.count}</b><span>prizes</span></div>
        {t.kinds.map((k) => <div key={k.kind}><b>{k.count}</b><span>{KIND_NAME[k.kind][k.count === 1 ? 0 : 1]}</span></div>)}
      </div>
      <div className="pub-prizes">{list.map((p, i) => <PrizeCard key={p.slug} p={p} big={i < 4} />)}</div>
      <p className="muted xs pub-prize-note">Values are original retail prices in Canadian dollars (US prices converted).</p>
    </>
  );
}

function PrizeCard({ p, big }: { p: Prize; big?: boolean }) {
  return (
    <article className={`pub-prize${big ? " big" : ""}`} style={{ ["--t" as any]: p.tint }}>
      <div className="pub-prize-stage">
        <img src={prizeImage(p.slug)} alt={p.name} loading="lazy" onError={(e) => (e.currentTarget.style.visibility = "hidden")} />
        {p.qty > 1 && <span className="pub-prize-qty">×{p.qty}</span>}
      </div>
      <div className="pub-prize-text">
        <span className="pub-prize-brand">{p.brand} · {KIND_NAME[p.kind][0]}</span>
        <h3>{p.name}</h3>
        {p.facts.length > 0 && <ul>{p.facts.map((f) => <li key={f}>{f}</li>)}</ul>}
        <div className="pub-prize-foot">
          <b>{cad(p.each)}{p.qty > 1 ? " each" : ""}{p.discontinued && <small className="muted"> launch price, now discontinued</small>}</b>
          <span>Donated by <i>{p.donor}</i></span>
        </div>
      </div>
    </article>
  );
}
