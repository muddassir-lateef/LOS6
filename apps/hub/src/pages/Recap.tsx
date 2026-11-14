// /recap: a day's recap, public and shareable (WhatsApp). Results with each series' games and MVP,
// the longest game, the clip of the day, the predictor of the day and the crowd's photos.
// ?day=YYYY-MM-DD picks the day (default: today's event day). Built by lib/recap.ts.

import { Camera, Check, Clock, Copy, Crown, Film, Share2, Swords, Trophy } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/auth";
import { dayLong, EVENT, eventDay } from "../lib/event";
import { photoUrl, usePhotos } from "../lib/photos";
import { predictorLine, useDayPredictors } from "../lib/predictors";
import { buildRecap, recapText } from "../lib/recap";
import { useSeries, useTeamsOrPlaceholders, type Poll } from "../lib/series";
import { useSeriesClock } from "../lib/seriesClock";
import { useSeriesGames } from "../lib/seriesGames";
import { minutes } from "../lib/stats";
import { TeamCrest } from "../lib/teamLogos";
import "../styles/theme.css";
import "./recap.css";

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
  const [day, setDay] = useState(q && /^\d{4}-\d{2}-\d{2}$/.test(q) ? q : today);
  const series = useSeries() ?? [];
  const teams = useTeamsOrPlaceholders();
  const games = useSeriesGames() ?? [];
  const clock = useSeriesClock() ?? [];
  const polls = useRecapPolls();
  const photos = usePhotos("approved", 300) ?? [];
  const { rows: predictors } = useDayPredictors(day, 5);
  const [copied, setCopied] = useState(false);

  const days = useMemo(() => [...new Set([...EVENT.days, today, day])].sort(), [today, day]);
  const dayNo = EVENT.days.indexOf(day) + 1;
  const title = `LOS6 ${dayNo ? `Day ${dayNo}` : dayLong(day)} recap`;
  useEffect(() => { document.title = title; }, [title]);
  const r = buildRecap(day, { series, teams, games, clock, polls, photos, predictors: predictors ?? [] });
  const url = `${location.origin}/recap?day=${day}`;

  const pick = (d: string) => { setDay(d); history.replaceState(null, "", `/recap?day=${d}`); };
  const share = async () => {
    const text = recapText(r, title, url);
    if (navigator.share) { try { await navigator.share({ title, text }); return; } catch {} }
    await navigator.clipboard?.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <main className="rc">
      <header className="rc-head">
        <img src="/brand/logo-icon-192.webp" alt="" className="rc-logo" />
        <div>
          <h1>{title}</h1>
          <p>{dayLong(day)} · {EVENT.city}</p>
        </div>
        <button className="rc-share" onClick={share}>{copied ? <><Check size={16} /> Copied</> : <>{"share" in navigator ? <Share2 size={16} /> : <Copy size={16} />} Share</>}</button>
      </header>
      <nav className="rc-days" aria-label="Day">
        {days.map((d) => {
          const n = EVENT.days.indexOf(d) + 1;
          return <button key={d} aria-pressed={d === day} onClick={() => pick(d)}>{n ? `Day ${n}` : dayLong(d)}</button>;
        })}
      </nav>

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
      <footer className="rc-foot">League of Shaheens VI · <a href="/spectator">Follow live in the LOS6 app</a></footer>
    </main>
  );
}
