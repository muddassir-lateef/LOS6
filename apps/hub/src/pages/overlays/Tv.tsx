// Venue TV mode (/tv): a hands-off screen for the TVs at the venue. Rotates through
// what's on now and what's next, with the stinger playing between panels:
//
//   live       the score on air, and the match after it (only while a series is live)
//   draft      the map or civ draft running for the series on air (only while one runs)
//   today      today's matches with times and results
//   standings  the group table (top 2 to the Grand Final)
//   stats      civ & map stats from the game log (once a game is recorded)
//   coins      the Indy Coin leaderboard
//   poll       the poll or prediction on stream, with a QR code to vote
//   food       the next meal (or the one being served)
//   next       the countdown, while one is running
//   join       a big QR code to the hub
//
// Panels with nothing to show are skipped. The crew steers it from the dashboard
// (Live → Venue TV): announcements in the ticker, panels on/off, and "pin" to hold
// one panel (e.g. the score during the Grand Final).
//
// While a game is being played the TVs switch with a quiet fade, not the stinger (each TV can choose).
// Options (query string): ?rotate=15 seconds per panel · ?stinger=0 plain (1: always the stinger)
// crossfade · ?panels=live,join,... only these · ?join=<url for the QR code>
// · ?screen=2 which TV (its setup in Live → Graphics → Venue TVs) · ?slide=standings:grid one slide only
// · ?at=2026-12-17T15:00 pretend it's that time (to preview a match day)

import { featureOn } from "../../lib/features";
import { photoUrl, usePhotos, type Photo } from "../../lib/photos";
import { AnimatePresence, motion } from "motion/react";
import QRCode from "qrcode";
import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../../lib/auth";
import { readFailed } from "../../lib/net";
import { coinFmt, oddsFor, oddsLabel, pot, useLeaderboard } from "../../lib/coins";
import { dayLong, EVENT } from "../../lib/event";
import { FINALISTS, mmss, pollLeft, pollOpen, pollTotal, sideTeam, standings, usePolls, useSeries, useTeamsOrPlaceholders, winnerOf, type Poll, type Series, teamAt } from "../../lib/series";
import { TV_PANELS, useHubState, type HubState, type TvPanel } from "../../lib/state";
import { clampTiming } from "../../lib/limits";
import { TeamCrest } from "../../lib/teamLogos";
import { civEmblem } from "../../lib/cmPresets";
import { findMap, mapIcon, mapPic } from "../../lib/maps";
import { useOnAirDrafts, useSeriesGames } from "../../lib/seriesGames";
import type { DraftEntry, LiveDraft } from "../../lib/draft";
import { StatsBoard } from "./Broadcast";
import { BrandStage, Stage } from "./Overlays";
import { StingerFrame, useStingerClock } from "./Stinger";
import { useSeriesClock } from "../../lib/seriesClock";
import { page, PUBLIC_SITE } from "../../lib/site";
import { faceFor, useFace } from "../../lib/faces";
import { VictoryShow } from "./TvVictory";
import { useTvBeacon } from "../../lib/tvPresence";
import { mirrorSlide, overlayDef, panelSlide, parseSlide, pickScreen, slideLabel, screensOf, takeoverOn, currentTakeover, type TvSlide } from "../../lib/tvScreens";

/** The event day a moment belongs to, in Lahore (play runs past midnight, so before 6 am counts as the day before). */
function eventDay(t: Date | string) {
  const d = new Date(new Date(t).getTime() - 6 * 3600_000);
  return d.toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" }); // YYYY-MM-DD
}
const clock = (t: string | Date) =>
  new Date(t).toLocaleTimeString("en-GB", { timeZone: "Asia/Karachi", hour: "numeric", minute: "2-digit", hour12: true }).replace(":00", "").replace(" ", " ");
const hourLabel = (t: string) => {
  const h = Number(t.split(":")[0]);
  return `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`;
};
const inWords = (ms: number) => {
  const m = Math.round(ms / 60000);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ""}`.trim();
};

// ?at=… shifts the clock (Lahore time) to preview a match day before the event.
const AT = new URLSearchParams(location.search).get("at");
const SHIFT = AT && !Number.isNaN(Date.parse(AT + "+05:00")) ? Date.parse(AT + "+05:00") - Date.now() : 0;
function useNow(ms = 1000) {
  const [now, setNow] = useState(() => new Date(Date.now() + SHIFT));
  useEffect(() => {
    const t = setInterval(() => setNow(new Date(Date.now() + SHIFT)), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

type Meal = { id: string; day: string | null; at: string | null; ends: string | null; title: string; place: string | null; vendor: string | null; menu: string | null };
/** Meals from the public view (no costs or contacts), refreshed every 5 minutes. */
function useMeals() {
  const [meals, setMeals] = useState<Meal[]>([]);
  useEffect(() => {
    const load = () => supabase.from("meals_public").select("id,day,at,ends,title,place,vendor,menu").then(({ data, error }) => !readFailed(error, load) && data && setMeals(data as Meal[]));
    load();
    const t = setInterval(load, 300_000);
    return () => clearInterval(t);
  }, []);
  return meals;
}
const mealAt = (m: Meal, t: string) => new Date(`${m.day}T${t.slice(0, 5)}:00+05:00`);
/** The meal being served, or the next one within 3 hours. */
function nextMeal(meals: Meal[], now: Date) {
  const dated = meals.filter((m) => m.day && m.at).map((m) => {
    const start = mealAt(m, m.at!);
    const end = m.ends ? mealAt(m, m.ends) : new Date(start.getTime() + 90 * 60000);
    return { m, start, end: end < start ? new Date(end.getTime() + 86400_000) : end };
  }).sort((a, b) => +a.start - +b.start);
  const hit = dated.find((x) => x.end > now && +x.start - +now < 3 * 3600_000);
  if (!hit) return null;
  return { ...hit, options: dated.filter((x) => +x.start === +hit.start).map((x) => x.m) };
}

export function TvScreen() {
  const q = new URLSearchParams(location.search);
  const rotateParam = q.get("rotate");
  const only = q.get("panels")?.split(",").filter((p): p is TvPanel => (TV_PANELS as readonly string[]).includes(p));
  const joinUrl = q.get("join") ?? PUBLIC_SITE;

  const { state, connected } = useHubState();
  // which TV this is (?screen=2, its id or its name) and its own setup (Live → Graphics → Venue TVs)
  const screen = pickScreen(screensOf(state.tv), q.get("screen"));
  // ?rotate= wins (for one TV); then this TV's seconds; then the crew's usual (Timing → Venue TV)
  const baseSecs = rotateParam ? clampTiming("tvRotateSecs", rotateParam) : screen.secs > 0 ? screen.secs : clampTiming("tvRotateSecs", state.timing.tvRotateSecs);
  const now = useNow(1000);
  const series = useSeries() ?? [];
  const teams = useTeamsOrPlaceholders();
  const polls = usePolls() ?? [];
  const board = useLeaderboard(8);
  const meals = useMeals();
  const liveSeries = series.find((s) => s.status === "live") ?? null;
  const drafts = useOnAirDrafts(liveSeries?.id ?? null);
  // while a game is being played the room is watching it: no stinger (a quiet fade), unless the TV asks for it
  const liveClock = useSeriesClock(liveSeries?.id ?? null);
  const gameOn = !!liveSeries && (liveClock ?? []).some((r) => r.series_id === liveSeries.id && r.game > 0 && !r.ended_at);
  const quiet = gameOn && !screen.stingerInGames;
  const useStinger = q.get("stinger") === "0" ? false : q.get("stinger") === "1" ? true : screen.stinger && !quiet;
  const anyGame = (useSeriesGames() ?? []).some((g) => g.winner);
  const photos = usePhotos("approved", 24) ?? [];

  const today = eventDay(now);
  const todays = series.filter((s) => s.starts_at && eventDay(s.starts_at) === today);
  const onAirPoll = (!state.show.pollUntil || Date.now() < state.show.pollUntil ? polls.find((p) => p.id === state.show.poll) : null) ?? null;
  const meal = nextMeal(meals, now);
  const countdownLive = !!state.countdown.endsAt && state.countdown.endsAt > now.getTime();
  const has: Record<TvPanel, boolean> = {
    live: series.some((s) => s.status === "live"), // between shows the scoreboard still holds the last match
    draft: !!drafts.running,
    stats: anyGame,
    today: true, // falls back to the four days when there are no matches today
    standings: series.some((s) => s.stage === "group" && s.status !== "upcoming"),
    coins: !!board?.length,
    poll: !!onAirPoll,
    food: !!meal,
    next: countdownLive,
    photos: photos.length > 0 && featureOn(state, "photos"),
    join: true,
  };
  const off = new Set(state.tv.off ?? []);
  const playable = (sl: TvSlide) => sl.kind !== "panel" || (has[sl.panel] && !off.has(sl.panel));
  const list = (only ? only.map(panelSlide) : screen.slides).filter(playable);

  // what's on: a takeover, else the old "pin" (every TV), else this TV's mode
  // a takeover (a TV with Celebrate wins off skips the victory showcase)
  const tk = takeoverOn(state.tv.takeover, screen.id, now.getTime()) ? currentTakeover(state.tv.takeover, now.getTime())!.slide : null;
  const takeover = tk && tk.kind === "victory" && screen.celebrate === false ? null : tk;
  const pinned = state.tv.pin && has[state.tv.pin] ? panelSlide(state.tv.pin) : null;
  const held = screen.mode === "hold" ? (screen.slides.find((x) => x.id === screen.hold && playable(x)) ?? list[0] ?? null) : null;
  const mirrored = screen.mode === "mirror" ? mirrorSlide(state.show.onAir, state.show.standingsView, state.show.teamsView, state.show.fantasyView, state.show.coinsView, state.show.scoutView) : null;
  // ?slide=standings:grid (or food, text:Hello|World…) previews one slide, e.g. from the Overlay gallery
  const forced = useMemo(() => (q.get("slide") ? parseSlide(q.get("slide")!) : null), []);
  // a set won: the ready-made automation "Set won → victory takeover on the TVs" puts it on as a takeover
  const fixed = forced ?? takeover ?? pinned ?? held ?? mirrored;

  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const advance = () => setIdx((i) => i + 1);
  const t = useStingerClock({ playing, onCut: advance, onDone: () => setPlaying(false) });
  const current: TvSlide = fixed ?? (list.length ? list[idx % list.length] : panelSlide("join"));
  const next: TvSlide | null = !fixed && list.length > 1 ? list[(idx + 1) % list.length] : null;
  const secs = (fixed ? baseSecs : current.secs || baseSecs) * 1000;
  useEffect(() => {
    if (fixed || list.length < 2) return;
    const timer = setTimeout(() => (useStinger ? setPlaying(true) : advance()), secs);
    return () => clearTimeout(timer);
  }, [idx, list.length, secs, useStinger, !!fixed]);

  // A new poll going on stream jumps the queue once, so the room sees it straight away.
  const lastPoll = useRef(state.show.poll);
  useEffect(() => {
    const at = list.findIndex((x) => x.kind === "panel" && x.panel === "poll");
    if (state.show.poll && state.show.poll !== lastPoll.current && at >= 0) setIdx(at);
    lastPoll.current = state.show.poll;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.show.poll, list.some((x) => x.kind === "panel" && x.panel === "poll")]);

  const nameOf = (s: Series, side: "a" | "b") => {
    const i = sideTeam(s, side, series, teams.length);
    return teamAt(teams, i) ?? { name: (side === "a" ? s.seed_a : s.seed_b) ?? "TBD", color: "#6b5a45", players: [] };
  };
  // be counted as this TV on the dashboard (status line, Ready list, Venue TVs), with what it shows
  useTvBeacon(screen.id, screen.name, slideLabel(current));
  const look = screen.look === "auto" ? null : screen.look;
  const ticker = screen.ticker === "off" ? null : screen.ticker === "own" ? screen.message : state.tv.message;
  // overlay scenes play in frames; the current one and the next (loaded early, so the switch is instant)
  const frames = [current, next].filter((x): x is TvSlide & { kind: "overlay" } => !!x && x.kind === "overlay");
  const full = current.kind === "overlay" || current.kind === "victory";

  return (
    <Stage solid>
      <div className="tv-zoom" data-transition={useStinger ? "stinger" : quiet ? "quiet" : "fade"} style={screen.zoom && screen.zoom < 100 ? { transform: `scale(${screen.zoom / 100})` } : undefined}>
        <BrandStage corners={false} />
        {frames.map((f) => <OverlayFrame key={f.id + f.overlay} slide={f} look={look} shown={f.id === current.id} />)}
        {current.kind === "victory" && <VictoryShow key={current.id} code={current.series} series={series} teams={teams} />}
        {!full && <div className="tv-frame" />}
        {!full && screen.header && <TvHeader now={now} />}
        {!full && (
          <div className="tv-body">
            <AnimatePresence mode="wait">
              <motion.div
                key={current.id + (useStinger ? "" : idx)}
                className="tv-panel"
                initial={{ opacity: 0, y: useStinger || quiet ? 0 : 24 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, transition: { duration: useStinger ? 0 : quiet ? 0.7 : 0.35 } }}
                transition={{ duration: useStinger ? 0.01 : quiet ? 0.9 : 0.5 }}
              >
                {current.kind === "panel" && (() => {
                  const panel = current.panel;
                  return (
                    <>
                      {panel === "live" && <LivePanel state={state} connected={connected} series={series} nameOf={nameOf} />}
                      {panel === "today" && (todays.length ? <TodayPanel rows={todays} nameOf={nameOf} now={now} /> : <DaysPanel now={now} />)}
                      {panel === "draft" && drafts.running && <DraftPanel d={drafts.running.draft} names={{ host: state.scoreboard.teamA, guest: state.scoreboard.teamB }} />}
                      {panel === "standings" && <StandingsPanel series={series} teams={teams} />}
                      {panel === "stats" && <div className="tv-stats"><Kicker>Civs &amp; maps · every game so far</Kicker><StatsBoard compact /></div>}
                      {panel === "coins" && <CoinsPanel rows={board ?? []} url={joinUrl} />}
                      {panel === "poll" && onAirPoll && <PollPanel p={onAirPoll} url={joinUrl} />}
                      {panel === "food" && meal && <FoodPanel meal={meal} now={now} />}
                      {panel === "next" && <NextPanel state={state} now={now} />}
                      {panel === "photos" && <PhotosPanel photos={photos} url={joinUrl} />}
                      {panel === "join" && <JoinPanel url={joinUrl} />}
                    </>
                  );
                })()}
                {current.kind === "text" && <TextSlide title={current.title} sub={current.sub} />}
                {current.kind === "qr" && <QrSlide title={current.title} url={current.url} />}
              </motion.div>
            </AnimatePresence>
          </div>
        )}
        {/* over an overlay scene only a real announcement scrolls (the usual lines would cover its footer) */}
        {ticker !== null && (!full || ticker.trim()) && <div className={full ? "tv-tick-low" : undefined}><Ticker message={ticker} /></div>}
        {t >= 0 && <StingerFrame t={t} />}
      </div>
    </Stage>
  );
}

/** An overlay scene of the stream as a slide, in a frame (with the moving background under it, as in OBS). */
function OverlayFrame({ slide, look, shown }: { slide: TvSlide & { kind: "overlay" }; look: string | null; shown: boolean }) {
  const def = overlayDef(slide.overlay);
  if (!def) return null;
  const url = (path: string) => page(path + (look ? `${path.includes("?") ? "&" : "?"}look=${look}` : ""));
  return (
    <div className={`tv-ovl${shown ? " is-shown" : ""}`} aria-hidden={!shown}>
      {def.bg && <iframe className="tv-ovl-bg" src={url("/overlay/backdrop3d")} title="" tabIndex={-1} />}
      <iframe src={url(def.path)} title={def.label} tabIndex={-1} />
    </div>
  );
}

/** A custom slide: big words (an announcement on its own page). */
function TextSlide({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="tv-text">
      <h2 className="tv-text-title">{title}</h2>
      {sub && <p className="tv-text-sub">{sub}</p>}
    </div>
  );
}

/** A custom slide: a QR code to any link, with a title. */
function QrSlide({ title, url }: { title: string; url: string }) {
  const qr = useQr(url, 560);
  return (
    <div className="tv-join">
      <div className="tv-qr">{qr && <img src={qr} alt={`QR code for ${url}`} />}</div>
      <div className="tv-join-text">
        <Kicker>Scan with your phone</Kicker>
        <h2 className="tv-h2">{title}</h2>
        <div className="tv-url mono">{url.replace(/^https?:\/\//, "")}</div>
      </div>
    </div>
  );
}

/** Approved crowd photos: up to six, a different set each time the panel comes round. */
function PhotosPanel({ photos, url }: { photos: Photo[]; url: string }) {
  const [start] = useState(() => Math.floor(Math.random() * Math.max(1, photos.length)));
  const shown = Array.from({ length: Math.min(6, photos.length) }, (_, i) => photos[(start + i) % photos.length]);
  return (
    <div className="tv-photos">
      <Kicker>From the crowd · share yours in the app ({url.replace(/^https?:\/\//, "")})</Kicker>
      <div className={`tv-photo-grid n${shown.length}`}>
        {shown.map((p) => (
          <figure key={p.id}>
            <img src={photoUrl(p.path)} alt={p.caption ?? "Crowd photo"} />
            {p.caption && <figcaption>{p.caption}</figcaption>}
          </figure>
        ))}
      </div>
    </div>
  );
}

/** The draft running right now: each team's picks and bans, and whose turn it is. */
function DraftPanel({ d, names }: { d: LiveDraft; names: { host: string; guest: string } }) {
  const now = d.turns[d.next];
  const art = (e: DraftEntry) => (d.isMaps ? (findMap(e.name) ? mapPic(findMap(e.name)!.slug) : null) : civEmblem(e.name));
  const side = (who: "host" | "guest") => {
    const mine = d.entries.filter((e) => e.side === who);
    const picks = mine.filter((e) => e.action === "pick" || e.action === "steal");
    const bans = mine.filter((e) => e.action === "ban" || e.action === "snipe");
    return (
      <div className={`tv-draft-side${now?.side === who && !d.done ? " is-turn" : ""}`}>
        <div className="tv-draft-team"><TeamCrest name={names[who]} className="tv-draft-crest" />{names[who]}</div>
        <div className="tv-draft-picks">{picks.map((e, i) => <span key={i}>{art(e) && <img src={art(e)!} alt="" />}{e.name}</span>)}</div>
        {bans.length > 0 && <div className="tv-draft-bans">{bans.map((e, i) => <span key={i}>{e.name}</span>)}</div>}
      </div>
    );
  };
  return (
    <div className="tv-draft">
      <Kicker>{d.isMaps ? "Map draft" : "Civ draft"} live · turn {Math.min(d.next + 1, d.turns.length)} of {d.turns.length}</Kicker>
      <div className="tv-draft-grid">{side("host")}{side("guest")}</div>
      {now && now.side !== "none" && <div className="tv-draft-now"><b>{names[now.side as "host" | "guest"]}</b> {now.action === "pick" ? "picks" : "bans"} a {d.isMaps ? "map" : "civ"}…</div>}
    </div>
  );
}

function TvHeader({ now }: { now: Date }) {
  const today = eventDay(now);
  const i = EVENT.days.indexOf(today);
  const first = new Date(EVENT.days[0] + "T00:00:00");
  const daysTo = Math.ceil((first.getTime() - new Date(today + "T00:00:00").getTime()) / 86400_000);
  const status =
    i >= 0 ? `Day ${i + 1} of ${EVENT.days.length} · ${dayLong(today)}` : daysTo > 0 ? `${daysTo} day${daysTo === 1 ? "" : "s"} to go · ${dayLong(EVENT.days[0])}` : "Thank you for coming";
  return (
    <header className="tv-head">
      <img className="tv-head-crest" src="/brand/logo-icon-192.webp" alt="" />
      <div className="tv-head-text">
        <div className="tv-head-title">League of Shaheens VI</div>
        <div className="tv-head-sub">{status} · {EVENT.venue.name}, {EVENT.city}</div>
      </div>
      <div className="tv-clock mono">
        {now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
        <small>{String(now.getSeconds()).padStart(2, "0")}</small>
      </div>
    </header>
  );
}

function Kicker({ children }: { children: React.ReactNode }) {
  return (
    <div className="tv-kicker">
      <span className="tv-kicker-rule" />
      {children}
      <span className="tv-kicker-rule" />
    </div>
  );
}

function useQr(url: string, width: number) {
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    QRCode.toDataURL(url, { margin: 1, width, color: { dark: "#1a110b", light: "#f8f3e9" } }).then(setQr).catch(() => setQr(null));
  }, [url, width]);
  return qr;
}

type NameOf = (s: Series, side: "a" | "b") => { name: string; color: string };

function LivePanel({ state, connected, series, nameOf }: { state: HubState; connected: boolean; series: Series[]; nameOf: NameOf }) {
  const s = state.scoreboard;
  const wins = Math.ceil(s.bestOf / 2);
  const live = series.find((x) => x.status === "live");
  const up = series.find((x) => x.status === "upcoming" && x.id !== live?.id);
  const pips = (score: number, color: string) => (
    <div className="tv-pips">
      {Array.from({ length: wins }, (_, i) => <i key={i} style={i < score ? { background: color, borderColor: "#f0d48f" } : undefined} />)}
    </div>
  );
  const fit = (name: string) => ({ fontSize: name.length <= 10 ? 88 : name.length <= 16 ? 72 : 58 });
  return (
    <div className="tv-live">
      <Kicker>{connected ? <><span className="tv-dot" /> Now playing</> : "Now playing"} · {s.title} · Best of {s.bestOf}</Kicker>
      <div className="tv-match">
        <div className="tv-team" style={{ ["--c" as any]: s.colorA }}>
          <TeamCrest name={s.teamA} className="tv-team-crest" />
          <span className="tv-team-name" style={fit(s.teamA)}>{s.teamA}</span>
          {pips(s.scoreA, s.colorA)}
        </div>
        <div className="tv-score mono">
          <img className="tv-swords" src="/brand/crossed-swords.webp" alt="" />
          <motion.span key={"a" + s.scoreA} initial={{ scale: 1.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>{s.scoreA}</motion.span>
          <i>:</i>
          <motion.span key={"b" + s.scoreB} initial={{ scale: 1.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>{s.scoreB}</motion.span>
        </div>
        <div className="tv-team b" style={{ ["--c" as any]: s.colorB }}>
          <TeamCrest name={s.teamB} className="tv-team-crest" />
          <span className="tv-team-name" style={fit(s.teamB)}>{s.teamB}</span>
          {pips(s.scoreB, s.colorB)}
        </div>
      </div>
      {up && (
        <div className="tv-upnext">
          <span className="tv-upnext-tag">Up next</span>
          <b>{up.label}</b>
          <span>{nameOf(up, "a").name} <i>vs</i> {nameOf(up, "b").name}</span>
          {up.starts_at && <span className="mono">{clock(up.starts_at)}</span>}
        </div>
      )}
    </div>
  );
}

function TodayPanel({ rows, nameOf, now }: { rows: Series[]; nameOf: NameOf; now: Date }) {
  return (
    <div className="tv-today">
      <Kicker>Today’s matches</Kicker>
      <div className="tv-today-list">
        {rows.map((s) => {
          const a = nameOf(s, "a"), b = nameOf(s, "b");
          const w = winnerOf(s);
          const due = s.status === "upcoming" && s.starts_at ? +new Date(s.starts_at) - +now : null;
          return (
            <div key={s.id} className={`tv-today-row is-${s.status}`}>
              <span className="tv-today-time mono">{s.starts_at ? clock(s.starts_at) : ""}</span>
              <span className="tv-today-code">{s.code}<small>Bo{s.best_of}</small></span>
              <span className={`tv-today-team${s.status === "done" && w !== null && w === s.team_a ? " is-win" : ""}`} style={{ ["--c" as any]: a.color }}>{a.name}</span>
              <span className="tv-today-score mono">{s.status === "upcoming" ? "vs" : `${s.score_a} – ${s.score_b}`}</span>
              <span className={`tv-today-team b${s.status === "done" && w !== null && w === s.team_b ? " is-win" : ""}`} style={{ ["--c" as any]: b.color }}>{b.name}</span>
              <span className="tv-today-state">{s.status === "live" ? <><span className="tv-dot" /> Live</> : s.status === "done" ? "Result" : due !== null && due <= 0 ? "Starting" : due !== null && due < 45 * 60000 ? "Soon" : ""}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function DaysPanel({ now }: { now: Date }) {
  const today = eventDay(now);
  return (
    <div className="tv-schedule">
      <Kicker>Schedule</Kicker>
      <div className="tv-days">
        {EVENT.days.map((d, i) => {
          const when = d === today ? "today" : d < today ? "past" : "future";
          const start = i === 0 ? EVENT.firstDayStart : EVENT.dayStart;
          return (
            <div key={d} className={`tv-day is-${when}`}>
              {when === "today" && <span className="tv-day-today">Today</span>}
              <span className="tv-day-n">Day {i + 1}</span>
              <span className="tv-day-date">{new Date(d + "T12:00:00").toLocaleDateString("en-GB", { weekday: "long" })}</span>
              <span className="tv-day-big">{Number(d.slice(8))}</span>
              <span className="tv-day-month">{new Date(d + "T12:00:00").toLocaleDateString("en-GB", { month: "long" })}</span>
              <span className="tv-day-time">From {hourLabel(start)} until late</span>
            </div>
          );
        })}
      </div>
      <p className="tv-note">3v3 Age of Empires II · Round robin, then a Best of 5 Grand Final · {EVENT.venue.name}, {EVENT.city}</p>
    </div>
  );
}

function StandingsPanel({ series, teams }: { series: Series[]; teams: { name: string; color: string }[] }) {
  const rows = standings(series, teams.length);
  const group = series.filter((s) => s.stage === "group");
  const played = group.filter((s) => s.status === "done").length;
  return (
    <div className="tv-standings">
      <Kicker>Standings · {played} of {group.length} played</Kicker>
      <div className="tv-st">
        <div className="tv-st-row tv-st-head"><span>#</span><span>Team</span><span>W–L</span><span>Maps</span><span>Pts</span></div>
        {rows.map((r, i) => (
          <div key={r.team} className={`tv-st-row${i < FINALISTS ? " is-through" : ""}`} style={{ ["--c" as any]: teams[r.team]?.color }}>
            <span className="tv-st-pos">{i + 1}</span>
            <span className="tv-st-name"><TeamCrest name={teams[r.team]?.name} className="tv-st-crest" />{teams[r.team]?.name}</span>
            <span className="mono">{r.wins}–{r.losses}</span>
            <span className="mono">{r.gw}–{r.gl}</span>
            <span className="mono tv-st-pts">{r.points}</span>
          </div>
        ))}
      </div>
      <p className="tv-note">Top {FINALISTS} go to the playoffs · Grand Final best of 5</p>
    </div>
  );
}

function CoinsPanel({ rows, url }: { rows: { rank: number; name: string; avatar_url: string | null; coins: number }[]; url: string }) {
  useFace({}); // re-render when the uploaded photos load
  const qr = useQr(url + "/spectator#ranks", 300);
  return (
    <div className="tv-coins">
      <div className="tv-coins-main">
        <Kicker><img className="tv-coin-ic" src="/brand/coin-96.webp" alt="" /> Indy Coin leaderboard</Kicker>
        <div className="tv-coins-list">
          {rows.map((r, i) => (
            <div key={r.name + i} className={`tv-coin-row${r.rank <= 3 ? ` m${r.rank}` : ""}`}>
              <span className="tv-coin-rank">{r.rank}</span>
              {faceFor({ url: r.avatar_url, name: r.name }) ? <img className="tv-coin-av tv-coin-photo" src={faceFor({ url: r.avatar_url, name: r.name })!} alt="" /> : r.avatar_url ? <img className="tv-coin-av" src={r.avatar_url} alt="" /> : <span className="tv-coin-av">{r.name.slice(0, 1)}</span>}
              <span className="tv-coin-name">{r.name}</span>
              <b className="mono">{coinFmt(r.coins)}</b>
            </div>
          ))}
        </div>
      </div>
      <div className="tv-coins-side">
        {qr && <img className="tv-coins-qr" src={qr} alt="" />}
        <p>Predict the games on your phone. Everyone starts with 1,000 coins.</p>
      </div>
    </div>
  );
}

function PollPanel({ p, url }: { p: Poll; url: string }) {
  const qr = useQr(url + "/spectator#" + (p.kind === "predict" ? "predict" : "polls"), 320);
  const total = pollTotal(p);
  const coins = p.kind === "predict" ? pot(p) : null;
  const open = pollOpen(p);
  const left = pollLeft(p);
  return (
    <div className="tv-poll">
      <div className="tv-poll-main">
        <Kicker>{p.kind === "predict" ? "Prediction" : "Poll"} · {open ? (left !== null ? `Vote now · ${mmss(left)} left` : "Vote now") : p.answer !== null ? "Result" : "Votes locked"}</Kicker>
        <h2 className="tv-h2 tv-poll-q">{p.question}</h2>
        <div className="tv-poll-opts">
          {p.options.map((o, i) => {
            const pct = total ? Math.round(((p.counts?.[i] ?? 0) / total) * 100) : 0;
            return (
              <div key={i} className={`tv-poll-opt${p.answer === i ? " is-answer" : p.answer !== null ? " is-dim" : ""}`}>
                <motion.span className="tv-poll-fill" animate={{ width: `${pct}%` }} transition={{ type: "spring", stiffness: 80, damping: 18 }} />
                <span className="tv-poll-o">{o}{p.answer === i ? " ✓" : ""}</span>
                {coins && p.answer === null && <span className="tv-poll-odds mono">pays {oddsLabel(oddsFor(p, i))}</span>}
                <span className="mono">{pct}%</span>
              </div>
            );
          })}
        </div>
        <p className="tv-poll-foot">{total} vote{total === 1 ? "" : "s"}{coins ? ` · ${coinFmt(coins.total)} Indy Coins in the pot` : ""}</p>
      </div>
      {open && qr && (
        <div className="tv-poll-side">
          <img className="tv-coins-qr" src={qr} alt="" />
          <p>Scan to vote</p>
        </div>
      )}
    </div>
  );
}

function FoodPanel({ meal, now }: { meal: NonNullable<ReturnType<typeof nextMeal>>; now: Date }) {
  const serving = meal.start <= now;
  const where = meal.options.map((m) => m.vendor ?? m.place).filter(Boolean).join(" or ");
  const menu = meal.options.map((m) => m.menu).filter(Boolean).join(" · ");
  return (
    <div className="tv-food">
      <Kicker>{serving ? "Serving now" : `Next meal · in ${inWords(+meal.start - +now)}`}</Kicker>
      <h2 className="tv-h2">{meal.m.title}</h2>
      <div className="tv-food-time mono">{clock(meal.start)}{meal.m.ends ? ` – ${clock(meal.end)}` : ""}</div>
      {where && <p className="tv-food-where">{where}</p>}
      {menu && <p className="tv-note">{menu}</p>}
    </div>
  );
}

function NextPanel({ state, now }: { state: HubState; now: Date }) {
  const cd = state.countdown;
  const left = Math.max(0, (cd.endsAt ?? 0) - now.getTime());
  const mmss = `${Math.floor(left / 60000)}:${String(Math.floor((left % 60000) / 1000)).padStart(2, "0")}`;
  return (
    <div className="tv-next">
      <Kicker>Next match</Kicker>
      <h2 className="tv-h2">{cd.title}</h2>
      <div className="tv-timer mono">{left === 0 ? "Any moment now" : mmss}</div>
      {cd.subtitle && <p className="tv-note">{cd.subtitle}</p>}
    </div>
  );
}

function JoinPanel({ url }: { url: string }) {
  const qr = useQr(url, 560);
  return (
    <div className="tv-join">
      <div className="tv-qr">{qr && <img src={qr} alt={`QR code for ${url}`} />}</div>
      <div className="tv-join-text">
        <Kicker>On your phone</Kicker>
        <h2 className="tv-h2">Follow LOS6 live</h2>
        <ul className="tv-join-list">
          <li>Live scores for every match</li>
          <li>Predict games with Indy Coins</li>
          <li>Vote in polls and climb the ranks</li>
        </ul>
        <div className="tv-url mono">{url.replace(/^https?:\/\//, "")}</div>
      </div>
    </div>
  );
}

function Ticker({ message }: { message: string }) {
  const items = useMemo(
    () => (message.trim() ? [message.trim()] : ["Scan the QR code to follow every match live", `${EVENT.venue.name} · ${EVENT.city}`, "Age of Empires II · 3v3 LAN", "Predict the games with Indy Coins"]),
    [message],
  );
  const line = [...items, ...items].join("   ◆   ");
  return (
    <div className={`tv-ticker${message.trim() ? " is-message" : ""}`}>
      {message.trim() && <span className="tv-ticker-tag">Announcement</span>}
      <div className="tv-ticker-track">
        <span key={line}>{line}   ◆   {line}</span>
      </div>
    </div>
  );
}
