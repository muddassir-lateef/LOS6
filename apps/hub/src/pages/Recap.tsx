// /recap: a day's recap, public and shareable (WhatsApp). Results with each series' games and MVP,
// the longest game, the clip of the day, the predictor of the day and the crowd's photos.
// ?day=YYYY-MM-DD picks the day (default: today's event day); ?day=all is the whole event (champions,
// final table, tournament MVP, Indy Coin champion, every day's results and picks). Built by lib/recap.ts.

import { Camera, Check, Clock, Copy, Crown, Film, ImageDown, Share2, Swords, Trophy } from "lucide-react";
import { drawResultCard, shareOrDownload } from "../lib/resultCard";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/auth";
import { dayLong, EVENT, eventDay } from "../lib/event";
import { photoUrl, usePhotos } from "../lib/photos";
import { predictorLine, useDayPredictors } from "../lib/predictors";
import { buildEventRecap, buildRecap, eventRecapText, recapText, type EventRecap } from "../lib/recap";
import { standings, useSeries, useTeamsOrPlaceholders, type Poll } from "../lib/series";
import { dayPredictors, type DayPredictor } from "../lib/predictors";
import { useLeaderboard, coinFmt } from "../lib/coins";
import { mvpTally } from "../lib/votes";
import { Medal } from "lucide-react";
import { useSeriesClock } from "../lib/seriesClock";
import { useSeriesGames } from "../lib/seriesGames";
import { minutes } from "../lib/stats";
import { TeamCrest } from "../lib/teamLogos";
import "../styles/theme.css";
import "./recap.css";
import { PollNudge } from "../components/PollNudge";
import { PublicShell } from "../components/PublicShell";
import { SITE_URL } from "../lib/site";

/** MVP and clip of the day polls (all of them: usePolls only keeps the latest 50). */
function useRecapPolls() {
  const [rows, setRows] = useState<Poll[]>([]);
  useEffect(() => {
    supabase.from("polls").select("*").not("purpose", "is", null).order("created_at").then(({ data }) => data && setRows(data as Poll[]));
  }, []);
  return rows;
}

export function RecapPage() {
  const q = new URLSearchParams(location.search).get("day");
  const today = eventDay();
  const [day, setDay] = useState(q === "all" || (q && /^\d{4}-\d{2}-\d{2}$/.test(q)) ? q! : today);
  const whole = day === "all";
  const series = useSeries() ?? [];
  const teams = useTeamsOrPlaceholders();
  const games = useSeriesGames() ?? [];
  const clock = useSeriesClock() ?? [];
  const polls = useRecapPolls();
  const photos = usePhotos("approved", 300) ?? [];
  const { rows: predictors } = useDayPredictors(whole ? today : day, 5);
  const coins = useLeaderboard(5) ?? [];
  // each event day's predictors (for the whole-event view)
  const [perDay, setPerDay] = useState<Record<string, DayPredictor[]>>({});
  useEffect(() => {
    if (!whole) return;
    Promise.all(EVENT.days.map((d) => dayPredictors(d, 3).then((r) => [d, r] as const, () => [d, []] as const))).then((l) => setPerDay(Object.fromEntries(l)));
  }, [whole]);
  const [copied, setCopied] = useState(false);

  const days = useMemo(() => [...new Set([...EVENT.days, today, ...(whole ? [] : [day])])].sort(), [today, day, whole]);
  const dayNo = EVENT.days.indexOf(day) + 1;
  const dayName = (d: string) => { const n = EVENT.days.indexOf(d) + 1; return n ? `Day ${n}` : dayLong(d); };
  const title = whole ? "LOS6: the whole event" : `LOS6 ${dayNo ? `Day ${dayNo}` : dayLong(day)} recap`;
  useEffect(() => { document.title = title; }, [title]);
  const r = buildRecap(whole ? today : day, { series, teams, games, clock, polls, photos, predictors: predictors ?? [] });
  const ev: EventRecap | null = whole ? buildEventRecap([...new Set([...EVENT.days, today])].sort(), { series, teams, games, clock, polls, photos, predictors: [], coins, perDay },
    mvpTally(polls, series).ranking, series.some((s) => s.stage === "group" && s.status === "done") ? standings(series, teams.length) : []) : null;
  const url = `${SITE_URL}/recap?day=${day}`;

  const pick = (d: string) => { setDay(d); history.replaceState(null, "", `/recap?day=${d}`); };
  const share = async () => {
    const text = ev ? eventRecapText(ev, title, dayName, url) : recapText(r, title, url);
    if (navigator.share) { try { await navigator.share({ title, text }); return; } catch {} }
    await navigator.clipboard?.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const when = `${whole ? `${dayLong(EVENT.days[0])} – ${dayLong(EVENT.days[EVENT.days.length - 1])}` : dayLong(day)} · ${EVENT.city}`;
  return (
    <PublicShell kicker="Day recap" title={whole ? "The whole event" : dayNo ? `Day ${dayNo}` : dayLong(day)} sub={when}
      cta={<button className="btn btn-primary" onClick={share}>{copied ? <><Check size={16} /> Copied</> : <>{"share" in navigator ? <Share2 size={16} /> : <Copy size={16} />} Share the recap</>}</button>}>
    <div className="rc rc-in-shell">
      <nav className="rc-days" aria-label="Day">
        {days.map((d) => {
          const n = EVENT.days.indexOf(d) + 1;
          return <button key={d} aria-pressed={d === day} onClick={() => pick(d)}>{n ? `Day ${n}` : dayLong(d)}</button>;
        })}
        <button aria-pressed={whole} onClick={() => pick("all")}>Whole event</button>
      </nav>
      {ev ? <EventView ev={ev} dayName={dayName} pick={pick} /> : <>

      <section className="rc-sec">
        <h2><Swords size={16} /> Results</h2>
        {!r.series.length && <p className="rc-muted">{day > today ? "This day hasn’t happened yet." : "No games recorded on this day yet."}</p>}
        {r.series.map((x) => (
          <article key={x.s.id} className="rc-series">
            <div className="rc-score">
              <span className={`rc-team${x.winner === x.a ? " is-win" : ""}`}><TeamCrest name={x.a} className="rc-crest" />{x.a}</span>
              <b className="rc-num">{x.s.score_a}–{x.s.score_b}</b>
              <span className={`rc-team right${x.winner === x.b ? " is-win" : ""}`}><TeamCrest name={x.b} className="rc-crest" />{x.b}</span>
            </div>
            <div className="rc-meta">
              <span>{x.s.code} · {x.s.label} · Bo{x.s.best_of}</span>
              {x.mvp && <span className="rc-mvp"><Crown size={14} /> MVP <b>{x.mvp.player}</b> ({x.mvp.pct}%)</span>}
              {x.winner && <button className="rc-card-btn" title="A picture of this result to post" onClick={async () => {
                const col = (n: string) => teams.find((t) => t.name === n)?.color;
                await shareOrDownload(await drawResultCard(x, { a: col(x.a), b: col(x.b) }, dayNo ? `Day ${dayNo}` : undefined), `los6-${x.s.code.toLowerCase()}-result.png`, `${x.a} ${x.s.score_a}–${x.s.score_b} ${x.b}`);
              }}><ImageDown size={14} /> Picture</button>}
            </div>
            {x.games.length > 0 && (
              <ol className="rc-games">
                {x.games.map((g) => <li key={g.game}>Game {g.game}{g.map ? ` · ${g.map}` : ""} · <b>{g.winner}</b>{g.secs ? ` · ${minutes(g.secs)}` : ""}</li>)}
              </ol>
            )}
          </article>
        ))}
      </section>

      {(r.clip || r.predictor || r.longest) && (
        <section className="rc-sec rc-highlights">
          {r.predictor && (
            <div className="rc-hl">
              <Trophy size={18} />
              <div><small>Predictor of the day{r.predictor.crowned ? "" : " (so far)"}</small><b>{r.predictor.name}</b><span>{predictorLine(r.predictor)}{r.predictor.crowned && r.predictor.bonus ? ` · +${r.predictor.bonus} bonus` : ""}</span></div>
            </div>
          )}
          {r.clip && (
            <div className="rc-hl">
              <Film size={18} />
              <div><small>Clip of the day</small><b>{r.clip.label}</b><span>{r.clip.votes} of {r.clip.total} votes</span></div>
            </div>
          )}
          {r.longest && (
            <div className="rc-hl">
              <Clock size={18} />
              <div><small>Longest game</small><b>{minutes(r.longest.secs)}</b><span>{r.longest.label}</span></div>
            </div>
          )}
        </section>
      )}

      {r.photos.length > 0 && (
        <section className="rc-sec">
          <h2><Camera size={16} /> From the crowd</h2>
          <div className="rc-photos">
            {r.photos.slice(0, 24).map((p) => (
              <figure key={p.id}>
                <img src={photoUrl(p.path)} alt={p.caption ?? "Crowd photo"} loading="lazy" />
                {p.caption && <figcaption>{p.caption}</figcaption>}
              </figure>
            ))}
          </div>
        </section>
      )}
      </>}
      <footer className="rc-foot"><a href="/spectator">Follow live in the LOS6 app</a></footer>
    </div>
    </PublicShell>
  );
}

/** The whole event: champions, the group table, MVP, Indy Coins, each day's picks, results per day. */
function EventView({ ev, dayName, pick }: { ev: EventRecap; dayName: (d: string) => string; pick: (d: string) => void }) {
  return (
    <>
      {ev.champion && (
        <section className="rc-champ">
          <Trophy size={28} />
          <div><small>Champions</small><b>{ev.champion.team}</b><span>{ev.champion.final.s.label}: {ev.champion.final.a} {ev.champion.final.s.score_a}–{ev.champion.final.s.score_b} {ev.champion.final.b}</span></div>
          <TeamCrest name={ev.champion.team} className="rc-champ-crest" />
        </section>
      )}
      <section className="rc-sec rc-highlights">
        {ev.mvp && <div className="rc-hl"><Crown size={18} /><div><small>Tournament MVP</small><b>{ev.mvp.player}</b><span>Series MVP of {ev.mvp.series.join(", ") || "none yet"} · {ev.mvp.votes} votes</span></div></div>}
        {ev.coins[0] && <div className="rc-hl"><Medal size={18} /><div><small>Indy Coin champion</small><b>{ev.coins[0].name}</b><span>{coinFmt(ev.coins[0].coins)} coins · {ev.coins[0].right_calls} right calls</span></div></div>}
      </section>
      {ev.table.length > 0 && (
        <section className="rc-sec">
          <h2><Swords size={16} /> Group stage</h2>
          <ol className="rc-table">
            {ev.table.map((t, i) => <li key={t.team}><span className="rc-pos">{i + 1}</span><TeamCrest name={t.team} className="rc-crest" /><span className="rc-tname">{t.team}</span><span className="mono">{t.wins}–{t.losses}</span><b className="mono">{t.points} pts</b></li>)}
          </ol>
        </section>
      )}
      {(ev.dayPredictors.length > 0 || ev.clips.length > 0 || ev.coins.length > 1) && (
        <section className="rc-sec">
          <h2><Trophy size={16} /> Picks of each day</h2>
          <ul className="rc-picks">
            {ev.dayPredictors.map((p) => <li key={"p" + p.day}><b>{dayName(p.day)}</b> predictor of the day: {p.name} ({p.right_calls} right calls)</li>)}
            {ev.clips.map((c) => <li key={"c" + c.day}><b>{dayName(c.day)}</b> clip of the day: {c.label}</li>)}
            {ev.coins.slice(1).map((c, i) => <li key={"k" + i}><b>#{i + 2} Indy Coins</b>: {c.name} ({coinFmt(c.coins)})</li>)}
          </ul>
        </section>
      )}
      <section className="rc-sec">
        <h2><Clock size={16} /> Every result</h2>
        {!ev.days.length && <p className="rc-muted">No games recorded yet.</p>}
        {ev.days.map((d) => (
          <div key={d.day} className="rc-day">
            <button className="rc-daylink" onClick={() => pick(d.day)}>{dayName(d.day)} →</button>
            {d.recap.series.map((x) => <p key={x.s.id} className="rc-line">{x.s.code}: <b className={x.winner === x.a ? "" : "rc-dim"}>{x.a}</b> {x.s.score_a}–{x.s.score_b} <b className={x.winner === x.b ? "" : "rc-dim"}>{x.b}</b>{x.mvp ? <span className="rc-muted"> · MVP {x.mvp.player}</span> : null}</p>)}
          </div>
        ))}
      </section>
      {ev.photos.length > 0 && (
        <section className="rc-sec">
          <h2><Camera size={16} /> From the crowd</h2>
          <div className="rc-photos">{ev.photos.map((p) => <figure key={p.id}><img src={photoUrl(p.path)} alt={p.caption ?? "Crowd photo"} loading="lazy" />{p.caption && <figcaption>{p.caption}</figcaption>}</figure>)}</div>
        </section>
      )}
    </>
  );
}
