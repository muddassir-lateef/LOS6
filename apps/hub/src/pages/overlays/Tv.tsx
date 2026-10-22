// Venue TV mode (/tv): a hands-off screen for the TVs at the venue. Rotates
// through what's playing now, a QR code to join the hub, the schedule and the
// next-match countdown, with the stinger playing between panels. Announcements
// typed in the dashboard (Live → Venue TV) scroll along the bottom.
//
// Options (query string): ?rotate=15 seconds per panel · ?stinger=0 plain
// crossfade · ?panels=live,join,schedule,next · ?join=<url for the QR code>

import { AnimatePresence, motion } from "motion/react";
import QRCode from "qrcode";
import { useEffect, useMemo, useState } from "react";
import { dayLong, EVENT } from "../../lib/event";
import { useHubState, type HubState } from "../../lib/state";
import { BrandStage, Stage } from "./Overlays";
import { StingerFrame, useStingerClock } from "./Stinger";

type Panel = "live" | "join" | "schedule" | "next";
const ALL: Panel[] = ["live", "join", "schedule", "next"];

/** The event day a moment belongs to (play runs past midnight, so before 6 am counts as the day before). */
function eventDay(now: Date) {
  const d = new Date(now.getTime() - 6 * 3600_000);
  return d.toLocaleDateString("en-CA"); // YYYY-MM-DD in local time
}

const hourLabel = (t: string) => {
  const h = Number(t.split(":")[0]);
  return `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`;
};

function useNow(ms = 1000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export function TvScreen() {
  const q = new URLSearchParams(location.search);
  const rotateMs = Math.max(5, Number(q.get("rotate") ?? 15)) * 1000;
  const useStinger = q.get("stinger") !== "0";
  const wanted = (q.get("panels")?.split(",").filter((p): p is Panel => (ALL as string[]).includes(p)) ?? ALL);
  const joinUrl = q.get("join") ?? location.origin;

  const { state, connected } = useHubState();
  const now = useNow(1000);
  const countdownLive = !!state.countdown.endsAt && state.countdown.endsAt > now.getTime();
  const panels = wanted.filter((p) => p !== "next" || countdownLive);

  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const advance = () => setIdx((i) => i + 1);
  const t = useStingerClock({ playing, onCut: advance, onDone: () => setPlaying(false) });
  useEffect(() => {
    if (panels.length < 2) return;
    const timer = setInterval(() => (useStinger ? setPlaying(true) : advance()), rotateMs);
    return () => clearInterval(timer);
  }, [panels.length, rotateMs, useStinger]);
  const panel = panels.length ? panels[idx % panels.length] : "join";

  return (
    <Stage solid>
      <BrandStage corners={false} />
      <div className="tv-frame" />
      <TvHeader now={now} />
      <div className="tv-body">
        <AnimatePresence mode="wait">
          <motion.div
            key={panel + (useStinger ? "" : idx)}
            className="tv-panel"
            initial={{ opacity: 0, y: useStinger ? 0 : 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: useStinger ? 0 : 0.35 } }}
            transition={{ duration: useStinger ? 0.01 : 0.5 }}
          >
            {panel === "live" && <LivePanel state={state} connected={connected} />}
            {panel === "join" && <JoinPanel url={joinUrl} />}
            {panel === "schedule" && <SchedulePanel now={now} />}
            {panel === "next" && <NextPanel state={state} now={now} />}
          </motion.div>
        </AnimatePresence>
      </div>
      <Ticker message={state.tv.message} />
      {t >= 0 && <StingerFrame t={t} />}
    </Stage>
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

function LivePanel({ state, connected }: { state: HubState; connected: boolean }) {
  const s = state.scoreboard;
  const wins = Math.ceil(s.bestOf / 2);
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
          <span className="tv-team-bar" />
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
          <span className="tv-team-bar" />
          <span className="tv-team-name" style={fit(s.teamB)}>{s.teamB}</span>
          {pips(s.scoreB, s.colorB)}
        </div>
      </div>
    </div>
  );
}

function JoinPanel({ url }: { url: string }) {
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    QRCode.toDataURL(url, { margin: 1, width: 560, color: { dark: "#1a110b", light: "#f8f3e9" } }).then(setQr).catch(() => setQr(null));
  }, [url]);
  return (
    <div className="tv-join">
      <div className="tv-qr">{qr && <img src={qr} alt={`QR code for ${url}`} />}</div>
      <div className="tv-join-text">
        <Kicker>On your phone</Kicker>
        <h2 className="tv-h2">Follow LOS6 live</h2>
        <ul className="tv-join-list">
          <li>Live scores for every match</li>
          <li>Predict games with Indie Coins</li>
          <li>Vote in polls and climb the ranks</li>
        </ul>
        <div className="tv-url mono">{url.replace(/^https?:\/\//, "")}</div>
      </div>
    </div>
  );
}

function SchedulePanel({ now }: { now: Date }) {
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
      <p className="tv-note">4v4 Age of Empires II · {EVENT.venue.name}, {EVENT.city}</p>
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

function Ticker({ message }: { message: string }) {
  const items = useMemo(
    () => (message.trim() ? [message.trim()] : ["Scan the QR code to follow every match live", `${EVENT.venue.name} · ${EVENT.city}`, "Age of Empires Pakistan · 4v4 LAN", "Predict the games with Indie Coins"]),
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
