// /casters: the casters' tablet page. No sign-in (like the overlays), read-only: the match on
// air, the game timer, head-to-head, how each player has done, civ win rates, the series
// games so far, and big cues from the producer ("30 s to break"), sent from Live → Graphics
// → Caster cues or by Copilot. Keep it open on a tablet on the casters' desk.
// The cue strip under the score: the scene on air, what's running now against its usual length (or
// the break countdown), what's next and when it's likely to start, and the prediction that's open.
// Talking points: short lines worked out from the results, the game log and the Grand Final race.

import { featureOn, toolOn } from "../lib/features";
import { BellRing, Clock, Coins, Crown, Lightbulb, MonitorPlay, Swords, Timer, Trophy } from "lucide-react";
import { clockText, comingUp, dur, setTiming } from "../lib/flowTime";
import { pkTime, usePublicPlan } from "../lib/runOfShow";
import { talkingPoints } from "../lib/matchup";
import { useRoad } from "./overlays/RoadBoard";
import { useEffect, useState } from "react";
import { civEmblem } from "../lib/cmPresets";
import { headToHead, lahoreTime, nextSeries, pollLeft, pollOpen, pollTotal, sideTeam, usePolls, useSeries, useTeamsOrPlaceholders, type Series, teamAt } from "../lib/series";
import { clockState, elapsed, useSeriesClock } from "../lib/seriesClock";
import { useSeriesGames } from "../lib/seriesGames";
import { useHubState } from "../lib/state";
import { minutes, useStats, winRate } from "../lib/stats";
import { TeamCrest } from "../lib/teamLogos";
import { mvpTally } from "../lib/votes";
import "../styles/theme.css";
import "./casters.css";
import { PlayerCardDialog } from "../components/PlayerCard";
import { playerCard } from "../lib/players";
import { usePublishedTeams } from "../lib/publishedTeams";
import { Avatar } from "./Portal";

const FRESH_MS = 15_000;   // a new cue flashes this long
const OLD_MS = 180_000;    // and fades after this

export function CastersPage() {
  const { state, connected } = useHubState();
  const series = useSeries() ?? [];
  const teams = useTeamsOrPlaceholders();
  const published = usePublishedTeams();
  const live = series.find((s) => s.status === "live") ?? null;
  const next = nextSeries(series);
  const clock = useSeriesClock(live?.id ?? null);
  const games = (useSeriesGames(live?.id ?? null) ?? []).filter((g) => g.series_id === live?.id);
  const stats = useStats();
  const polls = usePolls() ?? [];
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  useEffect(() => { document.title = "LOS6 · Casters"; }, []);

  const sb = state.scoreboard;
  const cue = state.cue;
  const cueAge = cue.at ? now - cue.at : Infinity;
  const st = clockState(clock, live);
  // nothing on air: the next match (its teams and players), so the casters can prepare
  const focus = live ?? next;
  const ta = focus ? sideTeam(focus, "a", series, teams.length) : null, tb = focus ? sideTeam(focus, "b", series, teams.length) : null;
  const h2h = ta !== null && tb !== null ? headToHead(series.filter((s) => s.id !== focus?.id), ta, tb, teams.length) : null;
  const side = (i: number | null, fallback: string, color: string) => teamAt(teams, i) ?? { name: fallback, color, players: [] };
  const A = side(ta, sb.teamA, sb.colorA), B = side(tb, sb.teamB, sb.colorB);
  const [card, setCard] = useState<string | null>(null);
  const playerStat = (name: string) => stats?.players.find((p) => p.player.toLowerCase() === name.toLowerCase());
  const mvps = mvpTally(polls, series);
  // the cue strip and the talking points
  const plan = usePublicPlan();
  const allClock = useSeriesClock() ?? [];
  const allGames = useSeriesGames() ?? [];
  const road = useRoad(series, published?.length ?? teams.length);
  const timing = setTiming({ items: plan ?? [], series, clock: allClock, now });
  const coming = comingUp({ items: plan ?? [], series, clock: allClock, now }, 2).filter((c) => c.series?.id !== live?.id);
  const cd = state.countdown;
  const breakLeft = cd.endsAt && cd.endsAt > now ? cd.endsAt - now : null;
  const openPoll = [...polls].filter((p) => pollOpen(p, now)).sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null;
  const setupMap = games.filter((g) => !g.winner && g.map).sort((a, b) => a.game - b.game)[0]?.map ?? null;
  const points = focus && published?.length ? talkingPoints({
    s: focus, series, games: allGames, clock: allClock, teams: published, road, map: setupMap,
    running: st.running ? { game: st.running.game, minutes: (now - Date.parse(st.running.started_at)) / 60_000 } : null,
  }) : [];
  const cur = timing?.current ?? null;

  return (
    <div className="cst">
      {cue.text && (
        <div className={`cst-cue${cueAge < FRESH_MS ? " is-fresh" : cueAge > OLD_MS ? " is-old" : ""}`} role="alert">
          <BellRing size={28} /> <span>{cue.text}</span>
          <small>{cueAge < 60_000 ? "just now" : `${Math.floor(cueAge / 60_000)} min ago`}</small>
        </div>
      )}

      <header className="cst-top">
        <div className="cst-title">
          <b>{live ? live.label : next ? `Up next: ${next.label}` : "No match on air"}</b>
          <span>{live ? `Best of ${live.best_of}` : next ? `Best of ${next.best_of}${next.starts_at ? ` · ${lahoreTime(next.starts_at)}` : ""} · not on air yet` : ""}</span>
        </div>
        <div className="cst-score">
          <Team t={A} />
          <span className="cst-num mono">{live ? `${sb.scoreA} – ${sb.scoreB}` : "vs"}</span>
          <Team t={B} right />
        </div>
        <div className="cst-timer">
          {st.running ? <><Timer size={20} /> Game {st.running.game} <b className="mono">{elapsed(st.running.started_at, null, now)}</b></>
            : st.series && !st.series.ended_at ? <><Clock size={20} /> {st.last ? `Between games · game ${st.last.game} took ${elapsed(st.last.started_at, st.last.ended_at)}` : "Draft / before game 1"}</>
            : <><Clock size={20} /> {new Date(now).toLocaleTimeString("en-GB", { timeZone: "Asia/Karachi", hour: "2-digit", minute: "2-digit" })}</>}
        </div>
        {!connected && <span className="cst-off">Reconnecting…</span>}
      </header>

      <section className="cst-strip" aria-label="On air and next">
        <div className="cst-tile">
          <small><MonitorPlay size={14} /> On air</small>
          <b>{state.show.onAir || "–"}</b>
          <span>{state.show.onAir === "Replay" ? "a replay is playing" : state.show.onAir ? "the scene on stream" : "no dashboard running OBS"}</span>
        </div>
        <div className={`cst-tile${cur && cur.minutes > cur.usual ? " is-over" : ""}`}>
          <small><Timer size={14} /> Now</small>
          {breakLeft !== null ? <><b className="mono">{clockText(breakLeft / 60_000)}</b><span>break · {cd.title || "back soon"}</span></>
            : cur ? <><b className="mono">{clockText(cur.minutes)}</b><span>{cur.kind === "gap" ? "between games" : cur.label} · usual {dur(cur.usual)}{cur.minutes > cur.usual ? ` · ${dur(cur.minutes - cur.usual)} over` : ` · ${dur(cur.usual - cur.minutes)} to go`}</span></>
            : <><b>–</b><span>nothing running</span></>}
        </div>
        <div className="cst-tile">
          <small><Clock size={14} /> Next</small>
          {coming[0] ? <><b>{coming[0].series ? coming[0].series.code : coming[0].item.title}</b><span>{coming[0].late >= 3 ? `likely ${pkTime(coming[0].expected)} (due ${pkTime(coming[0].start)})` : `at ${pkTime(coming[0].start)}`}</span></>
            : timing?.finish ? <><b>Set ends</b><span>likely {pkTime(timing.finish.early)}{timing.finish.late - timing.finish.early > 60_000 ? `–${pkTime(timing.finish.late)}` : ""}</span></> : <><b>–</b><span>nothing else today</span></>}
        </div>
        <div className={`cst-tile${openPoll ? " is-live" : ""}`}>
          <small><Coins size={14} /> Prediction</small>
          {openPoll ? <><b>{openPoll.question}</b><span>{pollTotal(openPoll)} vote{pollTotal(openPoll) === 1 ? "" : "s"}{pollLeft(openPoll, now) !== null ? ` · closes in ${clockText((pollLeft(openPoll, now) ?? 0) / 60)}` : ""}</span></> : <><b>None open</b><span>it opens by itself when a game starts</span></>}
        </div>
      </section>

      <main className="cst-grid">
        {points.length > 0 && (
          <section className="cst-card cst-points">
            <h2><Lightbulb size={16} /> Talking points</h2>
            <ul>{points.slice(0, 7).map((p) => <li key={p}>{p}</li>)}</ul>
          </section>
        )}
        <section className="cst-card">
          <h2><Swords size={16} /> This series</h2>
          {h2h && <p className="cst-h2h">Earlier meetings: <b>{A.name} {h2h.a}</b> – <b>{h2h.b} {B.name}</b>{!h2h.a && !h2h.b ? " (first meeting)" : ""}</p>}
          <ol className="cst-games">
            {games.length ? games.map((g) => {
              const t = clock?.find((r) => r.game === g.game && r.ended_at);
              return (
                <li key={g.game}>
                  <b>G{g.game}</b> {g.map ?? "map not set"}
                  {g.winner && <span className="cst-win"><Crown size={13} /> {g.winner === "a" ? A.name : B.name}</span>}
                  {t && <span className="muted">{minutes((Date.parse(t.ended_at!) - Date.parse(t.started_at)) / 1000)}</span>}
                  <small>{g.civs.filter((c) => c.side === "a").map((c) => c.civ).join(", ")} vs {g.civs.filter((c) => c.side === "b").map((c) => c.civ).join(", ")}</small>
                </li>
              );
            }) : <li className="muted">No games recorded yet.</li>}
          </ol>
        </section>

        {[A, B].map((t, k) => (
          <section key={k} className="cst-card" style={{ ["--c" as any]: t.color }}>
            <h2><span className="cst-dot" /> {t.name}</h2>
            <ul className="cst-players">
              {t.players.length ? t.players.map((p) => {
                const s = playerStat(p.name);
                const best = s ? [...s.civs].sort((a, b) => b.wins - a.wins || b.games - a.games)[0] : null;
                return (
                  <li key={p.name}>
                    <button className="pc-open" onClick={() => setCard(p.name)} title={`${p.name}'s card`}><Avatar url={p.photo ?? p.avatar} name={p.name} size={56} /><b>{p.name}</b></button>
                    <span className="mono">{s ? `${s.wins}–${s.games - s.wins}` : "—"}</span>
                    <small>{s ? [best && `best ${best.civ}`, s.pocket > s.flank ? "pocket" : s.flank ? "flank" : ""].filter(Boolean).join(" · ") : "no games yet"}</small>
                  </li>
                );
              }) : <li className="muted">Players not published yet.</li>}
            </ul>
          </section>
        ))}

        <section className="cst-card">
          <h2><Trophy size={16} /> Civs so far</h2>
          <ol className="cst-civs">
            {(stats?.civs.filter((c) => c.played) ?? []).slice(0, 8).map((c) => (
              <li key={c.civ}><img src={civEmblem(c.civ)} alt="" /><span>{c.civ}</span><b className="mono">{winRate(c.wins, c.played)}%</b><small className="mono">{c.wins}–{c.played - c.wins}</small></li>
            ))}
            {!stats?.games && <li className="muted">No games recorded yet.</li>}
          </ol>
          {stats?.length && <p className="cst-len">Average game <b>{minutes(stats.length.avg)}</b> · longest <b>{minutes(stats.length.longest.secs)}</b>{stats.length.longest.map ? ` (${stats.length.longest.map})` : ""}</p>}
          {featureOn(state, "mvp") && mvps.perSeries.length > 0 && <p className="cst-len">Series MVPs: {mvps.perSeries.slice(-4).map((m) => `${m.series.code} ${m.player}`).join(" · ")}</p>}
        </section>
      </main>
      <PlayerCardDialog card={card ? playerCard(card, { stats, teams: published ?? [], polls, series }) : null} onClose={() => setCard(null)} />
    </div>
  );
}

function Team({ t, right }: { t: { name: string; color: string }; right?: boolean }) {
  return (
    <span className={`cst-team${right ? " right" : ""}`} style={{ ["--c" as any]: t.color }}>
      <TeamCrest name={t.name} className="cst-crest" /> {t.name}
    </span>
  );
}

