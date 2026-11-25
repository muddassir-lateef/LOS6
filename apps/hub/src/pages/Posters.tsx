// /posters: ready-to-share images made from the live public data (schedule, teams,
// standings, prizes, food, map pool). Each poster is a fixed-size HTML card,
// previewed scaled down; "Download" turns it into a PNG in the browser (html-to-image).
// Two sizes: 4:5 feed posts (1080×1350) and 9:16 stories / WhatsApp status (1080×1920).
// ?poster=<id> shows one poster at full size; ?render=<id> shows the generated PNG (for checks).

import { getFontEmbedCSS, toPng } from "html-to-image";
import { Download, Images, Loader2, Swords, Trophy, UtensilsCrossed } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../lib/auth";
import { readFailed } from "../lib/net";
import { EVENT } from "../lib/event";
import { KIND_LABEL, MAP_POOL, mapIcon } from "../lib/maps";
import { cad, PRIZES, prizeImage, prizeTotals, prizeUnits, prizeValue, type PrizePool } from "../lib/prizes";
import { castersOf, runOrder, useSeriesCasters, type CasterRow } from "../lib/casting";
import { usePrizePools } from "../lib/prizePools";
import { COMEBACK, FINAL_JACKPOT, HOUSE_BONUS, MIN_STAKE, PREDICTOR_BONUS, START_COINS, VOTE_REWARD } from "../lib/coinRules";
import { PUBLIC_SITE, PUBLIC_SITE_HOST } from "../lib/site";
import QRCode from "qrcode";
import { FINALISTS, isShowMatch, sideTeam, standings, useSeries, useTeamsOrPlaceholders, type Series, teamAt } from "../lib/series";
import { SHOW_SIZE, showTeamsNow, useShowTeams, type ShowTeam } from "../lib/showTeams";
import { teamLogo } from "../lib/teamLogos";
import { fantasyBoard, type Fantasy } from "../lib/fantasy";
import { usePublicMeals, type PublicMeal } from "./FoodGuide";
import "../styles/theme.css";
import "./posters.css";

type Size = "post" | "story" | "wide";
const SIZES: Record<Size, { w: number; h: number; label: string }> = {
  post: { w: 1080, h: 1350, label: "Post 4:5" },
  story: { w: 1080, h: 1920, label: "Story 9:16" },
  wide: { w: 1920, h: 1080, label: "Landscape 16:9" },
};
type Item = { id: string; day: string; starts: string; ends: string | null; kind: string; title: string; place: string | null };
type Teams = ReturnType<typeof useTeamsOrPlaceholders>;
type Data = { series: Series[]; teams: Teams; items: Item[]; meals: PublicMeal[]; casters: CasterRow[]; qr: string; fantasy: Fantasy | null; qrFantasy: string };
// hiRes: downloaded at 2x (2160 px wide) so faces stay sharp when shared on WhatsApp and zoomed in
type Poster = { id: string; name: string; group: string; scene?: "full" | "dim"; hiRes?: boolean; render: (d: Data, size: Size) => React.ReactNode };

const ampm = (t: string) => { const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`; };
const lateKey = (t: string) => ((h) => (h < 6 ? h + 24 : h))(Number(t.slice(0, 2))) * 60 + Number(t.slice(3, 5));
const dayLong = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
const dayShort = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short" });
const clock = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Karachi", hour: "numeric", minute: "2-digit", hour12: true }).replace(":00", "");
const evDay = (iso: string) => new Date(+new Date(iso) - 6 * 3600e3).toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" });
const city = (n: string) => n.split(" ")[0];

function sideOf(s: Series, k: "a" | "b", d: Data) {
  const i = sideTeam(s, k, d.series, d.teams.length);
  const t = teamAt(d.teams, i);
  return t ? { i, name: t.name, color: t.color } : { i: null, name: (k === "a" ? s.seed_a : s.seed_b) ?? "TBD", color: "#8a6a3a" };
}
function Crest({ name, size }: { name: string; size: number }) {
  const src = teamLogo(name);
  return src ? <img className="ps-crest" src={src} alt="" style={{ width: size, height: size }} /> : <span className="ps-seed" style={{ width: size, height: size, fontSize: size * 0.32 }}>{name}</span>;
}

// ------------------------------------------------------------------ the posters

/** The units of one prize pool (lib/prizes.ts), most valuable first. */
const poolOf = (pool: PrizePool) => prizeUnits().filter((u) => u.pool === pool);
const AWARDS: { pool: PrizePool; title: string; how: string }[] = [
  { pool: "caster", title: "Best caster", how: "Voted by every signed-up player and spectator" },
  { pool: "caster2", title: "Runner-up caster", how: "Second in the same vote" },
  { pool: "coin", title: "Coin champion", how: "Most Indy Coins at the final whistle" },
];
function Thumb({ u }: { u: ReturnType<typeof prizeUnits>[number] }) {
  return (
    <div className="ps-thumb" style={{ ["--t" as any]: u.prize.tint }}>
      <img src={prizeImage(u.prize.slug)} alt="" />
      <b>{u.prize.brand} {u.prize.name}</b>
    </div>
  );
}
/** A show team on its poster: the four cut-out photos (feathered at the bottom), the names, the captain. */
function ShowSide({ t }: { t: ShowTeam }) {
  const ps = Array.from({ length: SHOW_SIZE }, (_, i) => t.players[i] ?? null);
  return (
    <div className="ps-sm-team" style={{ ["--c" as any]: t.color }}>
      <div className="ps-sm-faces">
        {ps.map((p, i) => (
          <figure key={p?.user_id ?? i} className={p && t.captain === p.user_id ? "is-cap" : undefined}>
            {p?.photo ? <img className="cut" src={p.photo} alt="" crossOrigin="anonymous" /> : p?.avatar ? <img className="round" src={p.avatar} alt="" crossOrigin="anonymous" referrerPolicy="no-referrer" /> : <span className="ps-sm-init">{p ? p.name.slice(0, 1).toUpperCase() : "?"}</span>}
            <figcaption>{p?.name ?? "To be picked"}{p && t.captain === p.user_id && <small>Captain</small>}</figcaption>
          </figure>
        ))}
      </div>
      <b className="ps-sm-name">{t.name}</b>
    </div>
  );
}
function PoolBlock({ title, sub, pool }: { title: string; sub: string; pool: PrizePool }) {
  return (
    <div className="ps-poolblock">
      <div className="ps-poolhead"><b>{title}</b><span>{sub}</span></div>
      <div className="ps-pool">{poolOf(pool).map((u) => <Thumb key={u.unit} u={u} />)}</div>
    </div>
  );
}

const POSTERS: Poster[] = [
  {
    id: "event", name: "Event announcement", group: "Event", scene: "full",
    render: (d) => {
      const players = d.teams.reduce((a, t) => a + t.players.length, 0);
      return (
        <div className="ps-hero">
          <img className="ps-hero-logo" src="/brand/logo-full-512.webp" alt="" />
          <div className="ps-kicker big">Age of Empires II · 3v3 LAN</div>
          <div className="ps-hero-date">17–20 December 2026</div>
          <div className="ps-hero-venue">{EVENT.venue.name} · Lahore</div>
          <div className="ps-chips">
            <span><b>6</b> teams</span><span><b>{players || 18}</b> players</span><span><b>16</b> matches</span><span><b>{cad(prizeTotals().value).replace(/\.\d+$/, "")}</b> in prizes</span>
          </div>
        </div>
      );
    },
  },
  {
    // the show match: spectators on stage, the two teams of four with their photos and captains
    id: "showmatch", name: "Show match", group: "Event", scene: "dim", hiRes: true,
    render: (d) => {
      const s = d.series.find((x) => isShowMatch(x));
      if (!s) return null;
      const show = showTeamsNow();
      const side = (k: "a" | "b") => { const i = sideTeam(s, k, d.series, d.teams.length) ?? (k === "a" ? 100 : 101); return (i >= 100 ? show[i - 100] : null) ?? show[k === "a" ? 0 : 1]; };
      const A = side("a"), B = side("b");
      if (!A || !B) return null;
      const when = s.starts_at ? `${new Date(s.starts_at).toLocaleDateString("en-GB", { timeZone: "Asia/Karachi", weekday: "long", day: "numeric", month: "long" })} · ${clock(s.starts_at)}` : "Time to be confirmed";
      return (
        <div className="ps-sm">
          <div className="ps-kicker big">{when}</div>
          <h1 className="ps-sm-title">The Show Match</h1>
          <div className="ps-sm-sub">Spectators take the stage · 4v4 · best of {s.best_of}</div>
          <div className="ps-sm-row">
            <ShowSide t={A} />
            <em className="ps-sm-vs">VS</em>
            <ShowSide t={B} />
          </div>
          <div className="ps-chips"><span>Captains' draft</span><span>Live on stream</span><span>{EVENT.venue.name}</span></div>
        </div>
      );
    },
  },
  {
    // the fantasy league: a price ladder of real players (the dearest to the cheapest, one per team), the
    // rules in six numbers, when picks lock, and a QR code to /fantasy
    id: "fantasy", name: "Fantasy league", group: "Event", hiRes: true,
    render: (d) => {
      const f = d.fantasy;
      const budget = f?.budget ?? 27, entry = f?.entry_coins ?? 50, prizes = f?.prizes ?? [300, 200, 100];
      const players = d.teams.flatMap((t, ti) => t.players.map((p) => ({ ...p, ti, color: t.color })));
      // four players across the price range, each from a different team
      const priced = [...(f?.prices ?? [])].sort((a, b) => b.price - a.price);
      const ladder: typeof priced = [];
      for (const want of [0, 1 / 3, 2 / 3, 1]) {
        const target = priced.length ? priced[0].price - want * (priced[0].price - priced[priced.length - 1].price) : 0;
        const pick = [...priced].filter((p) => !ladder.some((q) => q.team === p.team)).sort((a, b) => Math.abs(a.price - target) - Math.abs(b.price - target))[0];
        if (pick) ladder.push(pick);
      }
      const lock = f?.lock_at ? `${new Date(f.lock_at).toLocaleDateString("en-GB", { timeZone: "Asia/Karachi", weekday: "short", day: "numeric", month: "short" })}, ${clock(f.lock_at)}` : "the first match";
      return (
        <div className="ps-fl">
          <Head kicker="Apni Team · the LOS6 fantasy league" title="Pick Your Team" small />
          {ladder.length > 0 && (
            <div className="ps-fl-ladder">
              {ladder.map((p) => {
                const pl = players.find((x) => x.user_id === p.id);
                const img = pl?.photo ?? pl?.avatar;
                return (
                  <div key={p.id} className="ps-fl-pl" style={{ ["--c" as any]: pl?.color ?? "#d4ac5a" }}>
                    <span className="ps-fl-face">{img ? <img src={img} alt="" crossOrigin="anonymous" referrerPolicy="no-referrer" /> : <i>{p.name.slice(0, 1)}</i>}</span>
                    <b>{p.name}</b>
                    <em>{p.price}<small> cr</small></em>
                  </div>
                );
              })}
            </div>
          )}
          <div className="ps-rules ps-fl-rules">
            <div><b>3</b><span>players, each from a different team</span></div>
            <div><b>{budget}</b><span>credits to spend: prices from Crowd scouting</span></div>
            <div><b>×2</b><span>your captain's points</span></div>
            <div><b>×cr</b><span>a player scores team points × their price</span></div>
            <div><b>+{entry}</b><span>Indy Coins just for entering</span></div>
            <div><b>{prizes[0]}</b><span>Indy Coins for 1st · {prizes.slice(1).join(" / ")} for 2nd and 3rd</span></div>
          </div>
          <div className="ps-fl-go">
            {d.qrFantasy && <img className="ps-qr" src={d.qrFantasy} alt="" />}
            <div><span>Name your team and pick before</span><b>{lock}</b><i>{PUBLIC_SITE_HOST}/fantasy</i></div>
          </div>
        </div>
      );
    },
  },
  {
    // the fantasy league explained: the four steps and a worked example with real prices
    id: "fantasy-how", name: "Fantasy league: how it works", group: "Event",
    render: (d) => {
      const f = d.fantasy;
      const budget = f?.budget ?? 27, entry = f?.entry_coins ?? 50, prizes = f?.prizes ?? [300, 200, 100];
      const top = Math.max(...(f?.prices.map((p) => p.price) ?? [15])), low = Math.min(...(f?.prices.map((p) => p.price) ?? [3]));
      const lock = f?.lock_at ? `${new Date(f.lock_at).toLocaleDateString("en-GB", { timeZone: "Asia/Karachi", weekday: "short", day: "numeric", month: "short" })}, ${clock(f.lock_at)}` : "the first match";
      return (
        <>
          <Head kicker="Apni Team · the LOS6 fantasy league" title="How It Works" small />
          <ol className="ps-steps ps-flh-steps">
            <li><b>1</b><span><strong>Pick 3 players</strong>Each from a <em>different team</em>, within <em>{budget} credits</em>. Prices come from Crowd scouting: {top} for the crowd's best, {low} for the lowest.</span></li>
            <li><b>2</b><span><strong>Name it, pick a captain</strong>Give your team a name and make one player captain: their points count <em>double</em>.</span></li>
            <li><b>3</b><span><strong>Points = team points × price</strong>Your player's team earns <em>+3</em> a map won, <em>+2</em> a series won, <em>+1</em> more for a 2–0, <em>+3</em> for beating a team the crowd rated higher.</span></li>
            <li><b>4</b><span><strong>Locks {lock}</strong>Change your team as often as you like until the first match. Every team is public.</span></li>
          </ol>
          <div className="ps-flh-ex">
            <div><small>Captain, 12 credits</small><span>team wins 2–0</span><b>(6+2+1) × 12 × 2 = 216</b></div>
            <div><small>Bargain pick, 4 credits</small><span>team wins 2–1, an upset</span><b>(6+2+3) × 4 = 44</b></div>
          </div>
          <p className="ps-note">+{entry} Indy Coins for entering · {prizes.join(" / ")} for the top 3 · {PUBLIC_SITE_HOST}/fantasy</p>
        </>
      );
    },
  },
  {
    // the rate list: every player's price from Crowd scouting, by team, dearest first
    id: "fantasy-prices", name: "Fantasy league: the rate list", group: "Event", hiRes: true,
    render: (d) => {
      const f = d.fantasy;
      if (!f?.prices.length) return <><Head kicker="Apni Team" title="The Rate List" small /><p className="ps-note">Prices come out when the fantasy league opens.</p></>;
      const players = d.teams.flatMap((t) => t.players);
      const teamIdx = [...new Set(f.prices.map((p) => p.team))].sort((a, b) => a - b);
      return (
        <>
          <Head kicker="Apni Team · prices from Crowd scouting" title="The Rate List" small />
          <div className="ps-rl">
            {teamIdx.map((ti) => {
              const t = d.teams[ti];
              return (
                <div key={ti} className="ps-rl-team" style={{ ["--c" as any]: t?.color ?? "#d4ac5a" }}>
                  <div className="ps-rl-head">{t && <Crest name={t.name} size={44} />}<b>{t?.name ?? `Team ${ti + 1}`}</b></div>
                  {f.prices.filter((p) => p.team === ti).sort((a, b) => b.price - a.price).map((p) => {
                    const pl = players.find((x) => x.user_id === p.id);
                    const img = pl?.photo ?? pl?.avatar;
                    return (
                      <div key={p.id} className="ps-rl-row">
                        <span className="ps-rl-face">{img ? <img src={img} alt="" crossOrigin="anonymous" referrerPolicy="no-referrer" /> : <i>{p.name.slice(0, 1)}</i>}</span>
                        <span className="ps-rl-name"><b>{p.name}</b><small>{p.rating !== null ? `Crowd ${p.rating.toFixed(1)}` : "Not rated"}</small></span>
                        <em>{p.price}</em>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
          <p className="ps-note">{f.prices_live && f.prices_lock_at ? <>Prices move with Crowd scouting until <b>{new Date(f.prices_lock_at).toLocaleDateString("en-GB", { timeZone: "Asia/Karachi", weekday: "short", day: "numeric", month: "short" })}</b> · </> : null}Pick 3 from different teams within <b>{f.budget} credits</b> · captain ×2 · {PUBLIC_SITE_HOST}/fantasy</p>
        </>
      );
    },
  },
  {
    id: "schedule", name: "Schedule at a glance", group: "Schedule",
    render: (d) => (
      <>
        <Head kicker="Four days · 15 group matches · 1 Grand Final" title="The Schedule" />
        <div className="ps-week">
          {EVENT.days.map((day, n) => {
            const list = d.series.filter((s) => s.starts_at && evDay(s.starts_at) === day && s.stage !== "show");
            return (
              <div key={day} className="ps-week-day">
                <div className="ps-week-date"><b>{dayShort(day)}</b><span>{Number(day.slice(8))}</span><i>Day {n + 1}</i></div>
                <div className="ps-week-list">
                  {list.map((s) => {
                    const a = sideOf(s, "a", d), b = sideOf(s, "b", d);
                    return (
                      <div key={s.id} className={`ps-mini${s.stage === "final" ? " is-final" : ""}`}>
                        <span className="ps-mini-time">{clock(s.starts_at!)}</span>
                        <Crest name={a.name} size={64} />
                        {s.stage === "final" ? <Trophy size={30} className="ps-mini-vs" /> : <Swords size={26} className="ps-mini-vs" />}
                        <Crest name={b.name} size={64} />
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </>
    ),
  },
  ...EVENT.days.map((day, n): Poster => ({
    id: `day-${n + 1}`, name: `Day ${n + 1}: ${dayShort(day)}`, group: "Schedule",
    render: (d) => {
      const list = d.items.filter((i) => i.day === day).sort((a, b) => lateKey(a.starts) - lateKey(b.starts));
      return (
        <>
          <Head kicker={`Match day ${n + 1} · Lahore time`} title={dayLong(day)} small />
          <div className="ps-day">
            {list.map((i) => {
              const m = /^Match (\d+)/.exec(i.title);
              const s = m ? d.series.find((x) => x.code === `M${m[1]}`) : /^Grand Final/i.test(i.title) ? d.series.find((x) => x.stage === "final") : undefined;
              if (s) {
                const a = sideOf(s, "a", d), b = sideOf(s, "b", d);
                return (
                  <div key={i.id} className={`ps-fx${s.stage === "final" ? " is-final" : ""}`}>
                    <div className="ps-fx-time"><b>{ampm(i.starts)}</b><span>{s.stage === "final" ? "Grand Final" : s.label} · Bo{s.best_of}</span></div>
                    <div className="ps-fx-team"><Crest name={a.name} size={96} /><b>{teamLogo(a.name) ? city(a.name) : `${a.name} place`}</b></div>
                    {s.status === "done" || s.status === "live" ? <div className="ps-fx-score">{s.score_a}–{s.score_b}</div> : <img className="ps-fx-vs" src={s.stage === "final" ? "/brand/trophy.svg" : "/brand/crossed-swords.webp"} alt="" />}
                    <div className="ps-fx-team r"><b>{teamLogo(b.name) ? city(b.name) : `${b.name} place`}</b><Crest name={b.name} size={96} /></div>
                  </div>
                );
              }
              return (
                <div key={i.id} className={`ps-ev k-${i.kind}`}>
                  <b>{ampm(i.starts)}</b>
                  {i.kind === "meal" ? <UtensilsCrossed size={26} /> : <span className="ps-ev-dot" />}
                  <span>{i.title}</span>
                </div>
              );
            })}
          </div>
        </>
      );
    },
  })),
  // one schedule per team (for each team to share): their group matches in time order, then the Grand Final
  ...Array.from({ length: 6 }, (_, ti): Poster => ({
    id: `schedule-team-${ti + 1}`, name: `Team ${ti + 1} schedule`, group: "Schedule",
    render: (d) => {
      const t = d.teams[ti];
      if (!t) return null;
      const games = d.series.filter((s) => s.stage === "group" && (s.team_a === ti || s.team_b === ti) && s.starts_at)
        .sort((x, y) => +new Date(x.starts_at!) - +new Date(y.starts_at!));
      const gf = d.series.find((s) => s.stage === "final");
      const when = (iso: string) => `${dayShort(evDay(iso))} ${Number(evDay(iso).slice(8))} Dec`;
      return (
        <div className="ps-tsched" style={{ ["--c" as any]: t.color }}>
          <div className="ps-tsched-head">
            <Crest name={t.name} size={150} />
            <div><div className="ps-kicker">Match schedule · Lahore time</div><h1>{t.name}</h1></div>
          </div>
          <div className="ps-day">
            {games.map((s) => {
              const oi = s.team_a === ti ? s.team_b : s.team_a, opp = oi !== null ? d.teams[oi] : undefined;
              const score = s.status === "done" || s.status === "live" ? (s.team_a === ti ? `${s.score_a}–${s.score_b}` : `${s.score_b}–${s.score_a}`) : null;
              return (
                <div key={s.id} className="ps-fx ps-tfx">
                  <div className="ps-fx-time"><b>{clock(s.starts_at!)}</b><span>{when(s.starts_at!)} · Bo{s.best_of}</span></div>
                  <div className="ps-tfx-opp"><i>vs</i>{opp && <Crest name={opp.name} size={92} />}<b>{opp?.name ?? "TBD"}</b>{score && <em>{score}</em>}</div>
                </div>
              );
            })}
            {gf?.starts_at && (
              <div className="ps-fx ps-tfx is-final">
                <div className="ps-fx-time"><b>{clock(gf.starts_at)}</b><span>{when(gf.starts_at)} · Bo{gf.best_of}</span></div>
                <div className="ps-tfx-opp"><img className="ps-tfx-cup" src="/brand/trophy.svg" alt="" /><b>Grand Final</b><span>if in the top 2</span></div>
              </div>
            )}
          </div>
        </div>
      );
    },
  })),
  {
    id: "teams", name: "All six teams", group: "Teams",
    render: (d) => (
      <>
        <Head kicker="Six teams of three" title="The Teams" />
        <div className="ps-teams">
          {d.teams.map((t, i) => (
            <div key={i} className="ps-team" style={{ ["--c" as any]: t.color }}>
              {teamLogo(t.name, "badge") && <img className="ps-team-badge" src={teamLogo(t.name, "badge")!} alt="" />}
              <b>{t.name}</b>
              <span>{t.players.map((p) => p.name).join(" · ")}</span>
            </div>
          ))}
        </div>
      </>
    ),
  },
  {
    id: "roster", name: "All teams with players", group: "Teams", hiRes: true,
    render: (d) => (
      <>
        <Head kicker="Six teams · eighteen players" title="The Line-ups" small />
        <div className="ps-roster">
          {d.teams.map((t, i) => (
            <div key={i} className="ps-ros" style={{ ["--c" as any]: t.color }}>
              <div className="ps-ros-head">
                <Crest name={t.name} size={62} />
                <b>{t.name}</b>
              </div>
              <div className="ps-ros-players">
                {t.players.map((p) => (
                  <div key={p.user_id} className={p.photo ? "has-photo" : ""}>
                    <span className="ps-ros-fig">
                      <img src={p.photo ?? p.avatar ?? "/brand/logo-icon-96.webp"} alt="" crossOrigin="anonymous" />
                    </span>
                    <i>{p.name}</i>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </>
    ),
  },
  ...Array.from({ length: 6 }, (_, ti): Poster => ({
    id: `team-${ti + 1}`, name: `Team ${ti + 1}`, group: "Teams",
    render: (d) => {
      const t = d.teams[ti];
      if (!t) return null;
      const games = d.series.filter((s) => s.stage === "group" && (s.team_a === ti || s.team_b === ti));
      return (
        <div className="ps-one" style={{ ["--c" as any]: t.color }}>
          <div className="ps-kicker">Meet the team</div>
          {teamLogo(t.name, "badge") && <img className="ps-one-badge" src={teamLogo(t.name, "badge")!} alt="" />}
          <h1 className="ps-one-name">{t.name}</h1>
          <div className="ps-one-players">
            {t.players.map((p) => (
              <div key={p.user_id}><img src={p.photo ?? p.avatar ?? "/brand/logo-icon-96.webp"} alt="" crossOrigin="anonymous" /><b>{p.name}</b></div>
            ))}
          </div>
          <div className="ps-one-games">
            {games.map((s) => {
              const opp = d.teams[s.team_a === ti ? s.team_b! : s.team_a!];
              return (
                <div key={s.id}>
                  <span>{s.starts_at ? `${dayShort(evDay(s.starts_at))} ${clock(s.starts_at)}` : "TBD"}</span>
                  {opp && <Crest name={opp.name} size={58} />}
                  <i>vs {opp ? city(opp.name) : "TBD"}</i>
                </div>
              );
            })}
          </div>
        </div>
      );
    },
  })),
  {
    id: "standings", name: "Standings (live)", group: "Matches",
    render: (d) => {
      const rows = standings(d.series, d.teams.length);
      const group = d.series.filter((s) => s.stage === "group");
      const played = group.filter((s) => s.status === "done").length;
      return (
        <>
          <Head kicker={played ? `After ${played} of ${group.length} matches` : "Before the first match"} title="Standings" />
          <div className="ps-table">
            <div className="ps-tr th"><span>#</span><span>Team</span><span>W–L</span><span>Maps</span><span>Pts</span></div>
            {rows.map((r, i) => {
              const t = d.teams[r.team];
              return (
                <div key={r.team} className={`ps-tr${i < FINALISTS ? " is-in" : ""}`} style={{ ["--c" as any]: t?.color }}>
                  <span className="ps-pos">{i + 1}</span>
                  <span className="ps-tname">{t && <Crest name={t.name} size={64} />}<b>{t?.name}</b></span>
                  <span>{r.wins}–{r.losses}</span>
                  <span>{r.gw}–{r.gl}</span>
                  <b className="ps-pts">{r.points}</b>
                </div>
              );
            })}
          </div>
          <p className="ps-note">Top {FINALISTS} play the Grand Final · Sunday 10 pm · best of 5</p>
        </>
      );
    },
  },
  {
    id: "final", name: "Grand Final", group: "Matches", scene: "full",
    render: (d) => {
      const gf = d.series.find((s) => s.stage === "final");
      if (!gf) return null;
      const a = sideOf(gf, "a", d), b = sideOf(gf, "b", d);
      return (
        <div className="ps-gf">
          <div className="ps-kicker big">Sunday 20 December · 10 pm</div>
          <h1 className="ps-gf-title">Grand Final</h1>
          <div className="ps-gf-row">
            <div className="ps-gf-team" style={{ ["--c" as any]: a.color }}><Crest name={a.name} size={250} /><b>{a.i === null ? `${a.name} place` : a.name}</b></div>
            <img className="ps-gf-trophy" src="/brand/trophy.svg" alt="" />
            <div className="ps-gf-team" style={{ ["--c" as any]: b.color }}><Crest name={b.name} size={250} /><b>{b.i === null ? `${b.name} place` : b.name}</b></div>
          </div>
          <div className="ps-chips"><span>Best of 5</span><span>Live on stream</span><span>{EVENT.venue.name}</span></div>
        </div>
      );
    },
  },
  {
    id: "prizes", name: "Prizes: highlights", group: "Prizes",
    render: () => {
      const t = prizeTotals();
      const top = [...PRIZES].sort((a, b) => prizeValue(b) - prizeValue(a)).slice(0, 6);
      return (
        <>
          <Head kicker="Donated by the community" title="The Prizes" />
          <div className="ps-prize-total"><b>{cad(t.value)}</b><span>{t.count} prizes · estimated value</span></div>
          <div className="ps-prizes">
            {top.map((p) => (
              <div key={p.slug} className="ps-prize" style={{ ["--t" as any]: p.tint }}>
                <div className="ps-prize-stage"><img src={prizeImage(p.slug)} alt="" />{p.qty > 1 && <i>×{p.qty}</i>}</div>
                <b>{p.brand} {p.name}</b>
                <span>{cad(p.each)} · by {p.donor}</span>
              </div>
            ))}
          </div>
          <p className="ps-note">…and {t.count - top.reduce((a, p) => a + p.qty, 0)} more. Handed out across the tournament:<br />most to players, some to spectators.</p>
        </>
      );
    },
  },
  {
    id: "prizes-all", name: "Prizes: full list", group: "Prizes",
    render: () => {
      const t = prizeTotals();
      const all = [...PRIZES].sort((a, b) => prizeValue(b) - prizeValue(a));
      return (
        <>
          <Head kicker={`${t.count} prizes · ${cad(t.value)}`} title="Every Prize" />
          <div className="ps-plist">
            {all.map((p) => (
              <div key={p.slug} className="ps-pl" style={{ ["--t" as any]: p.tint }}>
                <div className="ps-pl-img"><img src={prizeImage(p.slug)} alt="" /></div>
                <div className="ps-pl-text"><b>{p.brand} {p.name}{p.qty > 1 ? ` ×${p.qty}` : ""}</b><span>{cad(p.each)}{p.qty > 1 ? " each" : ""} <i>· by {p.donor}</i></span></div>
              </div>
            ))}
          </div>
          <p className="ps-note">Handed out across the tournament: most to players, some to spectators.</p>
        </>
      );
    },
  },
  // ---------------------------------------------------------------- prizes: how they're shared
  {
    id: "prize-plan", name: "How the prizes are shared", group: "Prizes",
    render: () => {
      const sum = (pool: PrizePool) => poolOf(pool).reduce((a, u) => a + u.prize.each, 0);
      return (
        <>
          <Head kicker="Every prize, and how it's won" title="Who Wins What" small />
          <div className="ps-split compact">
            <PoolBlock title="The prize draft" sub={`Top 3 teams · ${poolOf("draft").length} prizes · ${cad(sum("draft")).replace(/\.\d+$/, "")}`} pool="draft" />
            <div className="ps-awards-row">
              {AWARDS.map((a) => {
                const u = poolOf(a.pool)[0];
                return u ? (
                  <div key={a.pool} className="ps-award">
                    <small>{a.title}</small>
                    <img src={prizeImage(u.prize.slug)} alt="" />
                    <b>{u.prize.brand} {u.prize.name}</b>
                  </div>
                ) : null;
              })}
            </div>
            <PoolBlock title="The prize wheel" sub={`The other 9 players · ${poolOf("wheel").length} prizes`} pool="wheel" />
          </div>
          <p className="ps-note">Champions pick first in the draft, then runners-up, then 3rd place. The wheel is weighted by placing and games won.</p>
        </>
      );
    },
  },
  {
    id: "prize-draft", name: "The prize draft", group: "Prizes",
    render: () => (
      <>
        <Head kicker="Top 3 teams · one prize each" title="The Prize Draft" />
        <ol className="ps-steps">
          <li><b>1</b><span><strong>Champions pick first</strong>Picks 1 to 3: the winning team takes first choice of every prize below.</span></li>
          <li><b>2</b><span><strong>Then the runners-up</strong>Picks 4 to 6, from what's left.</span></li>
          <li><b>3</b><span><strong>Then 3rd place</strong>Picks 7 to 9. In each team, the most MVP votes picks first.</span></li>
        </ol>
        <div className="ps-pool big">{poolOf("draft").map((u) => <Thumb key={u.unit} u={u} />)}</div>
        <p className="ps-note">Live on stream at the prize ceremony: every pick is announced as it happens.</p>
      </>
    ),
  },
  {
    id: "prize-wheel", name: "The prize wheel", group: "Prizes",
    render: () => (
      <>
        <Head kicker="The other 9 players · weighted draw" title="The Prize Wheel" />
        <div className="ps-tickets">
          <div><b>3</b><span>tickets<br />4th place</span></div>
          <div><b>2</b><span>tickets<br />5th place</span></div>
          <div><b>1</b><span>ticket<br />6th place</span></div>
          <div className="plus"><b>+1</b><span>per game<br />your team won</span></div>
        </div>
        <ol className="ps-steps">
          <li><b>1</b><span><strong>Spin</strong>Every player of the teams placed 4th to 6th is on the wheel; more tickets, bigger slice.</span></li>
          <li><b>2</b><span><strong>Pick</strong>The name it lands on chooses one of the prizes below, then leaves the wheel.</span></li>
          <li><b>3</b><span><strong>Fair and on record</strong>The server picks each spin and keeps the record: no quiet re-spins.</span></li>
        </ol>
        <div className="ps-pool">{poolOf("wheel").map((u) => <Thumb key={u.unit} u={u} />)}</div>
      </>
    ),
  },
  {
    id: "awards", name: "The awards", group: "Prizes",
    render: () => (
      <>
        <Head kicker="Not just for the winners" title="The Awards" />
        <div className="ps-award-list">
          {AWARDS.map((a) => {
            const u = poolOf(a.pool)[0];
            return u ? (
              <div key={a.pool} className="ps-award-line">
                <img src={prizeImage(u.prize.slug)} alt="" />
                <span><small>{a.title}</small><b>{u.prize.brand} {u.prize.name}</b><em>{a.how}</em></span>
              </div>
            ) : null;
          })}
        </div>
        <p className="ps-note">The best caster vote opens after the Grand Final in the LOS6 app.</p>
      </>
    ),
  },
  // ---------------------------------------------------------------- Indy Coin
  {
    id: "indy-coin", name: "Indy Coin: how it works", group: "Indy Coin",
    render: () => (
      <>
        <div className="ps-coin-hero">
          <img src="/brand/coin-512.webp" alt="" />
          <div><div className="ps-kicker">Named after Indy pindy</div><h1>Indy Coin</h1><p>Predict the games, back your calls, climb the board. Just for fun: never real money.</p></div>
        </div>
        <div className="ps-rules">
          <div><b>{START_COINS.toLocaleString()}</b><span>to start, for everyone</span></div>
          <div><b>+{VOTE_REWARD}</b><span>for voting in a poll</span></div>
          <div><b>{MIN_STAKE}+</b><span>to stake on a prediction</span></div>
          <div><b>+{HOUSE_BONUS}</b><span>from the house, shared by the winners of every prediction</span></div>
          <div><b>{FINAL_JACKPOT.toLocaleString()}</b><span>house jackpot on Grand Final predictions</span></div>
          <div><b>+{PREDICTOR_BONUS}</b><span>predictor of the day bonus</span></div>
          <div><b>{COMEBACK}</b><span>comeback coins: never below {COMEBACK} at the start of a day</span></div>
          <div><b>Lock</b><span>predictions close when the game starts</span></div>
        </div>
        <p className="ps-note">Right callers split the whole pot by stake. Players can’t stake on their own series. The most Indy Coins at the final whistle wins a prize.</p>
      </>
    ),
  },
  {
    id: "indy-payout", name: "Indy Coin: a payout, step by step", group: "Indy Coin",
    render: () => (
      <>
        <Head kicker="Indy Coin · worked example" title="How a Payout Works" small />
        <div className="ps-example">
          <div className="ps-ex-pot"><span>The pot</span><b>1,000</b><i>600 on Lions · 400 on Falcons</i></div>
          <div className="ps-ex-arrow">Falcons win</div>
          <ol className="ps-steps">
            <li><b>1</b><span><strong>Your share of the pot</strong>You staked 100 of the 400 on Falcons: a quarter. A quarter of 1,000 is <em>250</em>.</span></li>
            <li><b>2</b><span><strong>Plus the house top-up</strong>The house adds {HOUSE_BONUS}; your quarter of it is <em>25</em> (never more than your stake again).</span></li>
            <li><b>3</b><span><strong>You get back</strong><em>275</em> for your 100. Backing the underdog pays; backing a heavy favourite pays little.</span></li>
          </ol>
        </div>
        <p className="ps-note">Wrong call? The stake is gone. Nobody right? Nobody is paid. Change your call or stake any time until it locks.</p>
      </>
    ),
  },
  {
    id: "indy-race", name: "Indy Coin: the coin champion", group: "Indy Coin",
    render: () => {
      const u = poolOf("coin")[0];
      return (
        <>
          <Head kicker="Indy Coin · the race" title="The Coin Champion" />
          {u && <div className="ps-race-prize"><img src={prizeImage(u.prize.slug)} alt="" /><span><small>The prize</small><b>{u.prize.brand} {u.prize.name}</b></span></div>}
          <ol className="ps-steps">
            <li><b>1</b><span><strong>Most Indy Coins wins</strong>At the final whistle, after the last Grand Final prediction is paid out, the coins freeze.</span></li>
            <li><b>2</b><span><strong>Who can win</strong>Everyone signed up for LOS6, players and spectators, except the crew who run the predictions.</span></li>
            <li><b>3</b><span><strong>Ties</strong>More right calls wins; still level, whoever got there first.</span></li>
            <li><b>4</b><span><strong>Leading?</strong>Sit tight or keep playing: nothing takes coins away. Behind? The {FINAL_JACKPOT.toLocaleString()} Grand Final jackpot gives everyone a shot.</span></li>
          </ol>
        </>
      );
    },
  },
  // ---------------------------------------------------------------- roles
  {
    id: "role-player", name: "Players: your match day", group: "Roles",
    render: () => (
      <>
        <Head kicker="For the 18 players" title="Your Match Day" small />
        <ol className="ps-steps">
          <li><b>1</b><span><strong>Draft before you sit down</strong>Your captain drafts during the match before yours. 30 seconds a turn; a wrong click or a random civ stands, even if both teams agree.</span></li>
          <li><b>2</b><span><strong>At your station 15 minutes early</strong>Log in, plug in your gear, check your settings. Tell the crew who plays which civ.</span></li>
          <li><b>3</b><span><strong>Sling only in Imperial</strong>Send resources to a teammate only once you are in the Imperial Age.</span></li>
          <li><b>4</b><span><strong>A drop? Everyone pauses</strong>Hands off, eyes off the map; the admin restores the game.</span></li>
          <li><b>5</b><span><strong>No stream at the stations</strong>No casters, no outside help. The admins have the final word.</span></li>
        </ol>
      </>
    ),
  },
  {
    id: "role-spectator", name: "Spectators: how to join in", group: "Roles",
    render: (d) => (
      <>
        <Head kicker="At the venue or online" title="Watching LOS6" small />
        <div className="ps-join">
          {d.qr && <img className="ps-qr" src={d.qr} alt="" />}
          <ol className="ps-steps">
            <li><b>1</b><span><strong>Follow it live</strong>Scores, standings and the schedule at {PUBLIC_SITE_HOST}/public.</span></li>
            <li><b>2</b><span><strong>Sign up as a spectator</strong>Then vote in polls on stream, predict games with Indy Coins and share crowd photos to the venue TVs.</span></li>
            <li><b>3</b><span><strong>Pick the best caster</strong>One vote each at the end; the top two win prizes.</span></li>
          </ol>
        </div>
      </>
    ),
  },
  {
    id: "role-coin", name: "Indy Coin players: tips", group: "Roles",
    render: () => (
      <>
        <div className="ps-coin-hero">
          <img src="/brand/coin-512.webp" alt="" />
          <div><div className="ps-kicker">Indy Coin · playing to win</div><h1>Beat the Board</h1><p>Five habits of the coin champion.</p></div>
        </div>
        <ol className="ps-steps">
          <li><b>1</b><span><strong>Be quick</strong>A prediction is open for about 3 minutes and locks when the game starts. Turn on the pop-ups.</span></li>
          <li><b>2</b><span><strong>Back the underdog</strong>Right callers split the whole pot by stake: a right call against the crowd pays far more.</span></li>
          <li><b>3</b><span><strong>Vote in every poll</strong>+{VOTE_REWARD} each time, no right answer needed.</span></li>
          <li><b>4</b><span><strong>Save some for Sunday</strong>Grand Final predictions carry a {FINAL_JACKPOT.toLocaleString()} house jackpot.</span></li>
          <li><b>5</b><span><strong>Never out</strong>Below {COMEBACK}? You're topped back up to {COMEBACK} once a day.</span></li>
        </ol>
      </>
    ),
  },
  // ---------------------------------------------------------------- casting and joining
  {
    id: "casters", name: "Who's on the mic", group: "Casting",
    render: (d) => {
      const list = runOrder(d.series).filter((s) => castersOf(d.casters, s.id).length);
      return (
        <>
          <Head kicker="The casting desk" title="On the Mic" />
          {list.length === 0 ? <p className="ps-note">The casters will be announced soon.</p> : (
            <div className="ps-cast">
              {list.slice(0, 16).map((s) => (
                <div key={s.id} className="ps-cast-row">
                  <span className="ps-cast-code">{s.code}</span>
                  <span className="ps-cast-match">{sideOf(s, "a", d).name} <i>vs</i> {sideOf(s, "b", d).name}{s.starts_at ? <small> · {dayShort(evDay(s.starts_at))} {clock(s.starts_at)}</small> : null}</span>
                  <b>{castersOf(d.casters, s.id).map((c) => c.name).join(" & ")}</b>
                </div>
              ))}
            </div>
          )}
          <p className="ps-note">Vote for the best caster of LOS6 in the app after the Grand Final.</p>
        </>
      );
    },
  },
  {
    id: "join", name: "Join, predict, vote", group: "Event",
    render: (d) => (
      <>
        <Head kicker="Be part of it, at the venue or online" title="Join the Hub" />
        <div className="ps-join">
          {d.qr && <img className="ps-qr" src={d.qr} alt="" />}
          <ol className="ps-steps">
            <li><b>1</b><span><strong>Scan or open {PUBLIC_SITE_HOST}</strong>Sign in with Discord and sign up as a player or spectator.</span></li>
            <li><b>2</b><span><strong>Predict every game</strong>Stake your Indy Coins before each game starts; climb the board.</span></li>
            <li><b>3</b><span><strong>Vote</strong>Polls on stream, and the best caster of LOS6 at the end.</span></li>
          </ol>
        </div>
      </>
    ),
  },
  {
    id: "food", name: "Food plan", group: "Food",
    render: (d) => {
      const dated = d.meals.filter((m) => m.day && m.at);
      const days = [...new Set(dated.map((m) => m.day!))].sort();
      return (
        <>
          <Head kicker="Every meal, where and when" title="The Food Plan" />
          <div className="ps-food">
            {days.map((day) => (
              <div key={day} className="ps-food-day">
                <div className="ps-week-date"><b>{dayShort(day)}</b><span>{Number(day.slice(8))}</span></div>
                <div className="ps-food-meals">
                  {dated.filter((m) => m.day === day).map((m) => (
                    <div key={m.id} className="ps-meal">
                      <span>{ampm(m.at!)}</span>
                      <b>{m.vendor ?? m.title}</b>
                      <i>{m.vendor ? m.title : m.sponsor ? `Sponsored by ${m.sponsor}` : m.public_note ?? m.place ?? ""}</i>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <p className="ps-note">Tea, water and snacks through the night<br />Map and directions: <b>aoepak.com/los6/food</b></p>
        </>
      );
    },
  },
  {
    id: "maps", name: "Map pool", group: "Maps",
    render: () => {
      const [admin, ...rest] = MAP_POOL;
      return (
        <>
          <Head kicker="Arabia is the admin pick · eight more are drafted" title="The Map Pool" />
          <div className="ps-maps-hero"><img src={mapIcon(admin.slug)} alt="" /><div><span className="ps-kicker">Admin pick</span><b>{admin.name}</b><i>{admin.hook}</i></div></div>
          <div className="ps-maps">
            {rest.map((m) => (
              <div key={m.slug} className={`ps-map k-${m.kind}`}><img src={mapIcon(m.slug)} alt="" /><b>{m.name}</b><span>{KIND_LABEL[m.kind]}</span></div>
            ))}
          </div>
          <p className="ps-note">Captains ban and pick on aoe2cm before every match</p>
        </>
      );
    },
  },
];

function Head({ kicker, title, small }: { kicker: string; title: string; small?: boolean }) {
  return (
    <div className="ps-head">
      <div className="ps-kicker">{kicker}</div>
      <h1 className={small ? "small" : undefined}>{title}</h1>
      <img className="ps-orn" src="/brand/header-2.svg" alt="" />
    </div>
  );
}

/** One poster at full size: scene, frame, brand line, content, footer. */
function PosterCard({ p, d, size, innerRef }: { p: Poster; d: Data; size: Size; innerRef?: React.Ref<HTMLDivElement> }) {
  const { w, h } = SIZES[size];
  return (
    <div ref={innerRef} className={`ps ps-${size} scene-${p.scene ?? "dim"}`} style={{ width: w, height: h }}>
      <div className="ps-sky" />
      <img className="ps-mosque" src="/brand/lahore/mosque.webp" alt="" />
      <img className="ps-fort" src="/brand/lahore/fort.webp" alt="" />
      <div className="ps-haze" />
      <img className="ps-city" src="/brand/lahore/city.webp" alt="" />
      <div className="ps-scrim" />
      <div className="ps-motes">{Array.from({ length: 26 }, (_, i) => <i key={i} style={{ left: `${(i * 37 + 11) % 100}%`, top: `${(i * 53) % 90}%`, opacity: 0.25 + ((i * 7) % 6) / 10 }} />)}</div>
      <div className="ps-frame" />
      <img className="ps-corner tl" src="/brand/corner-top-left.svg" alt="" />
      <img className="ps-corner tr" src="/brand/corner-top-right.svg" alt="" />
      <img className="ps-corner bl" src="/brand/corner-bottom-left.svg" alt="" />
      <img className="ps-corner br" src="/brand/corner-bottom-right.svg" alt="" />
      <header className="ps-brand"><img src="/brand/logo-icon-96.webp" alt="" /><span>League of Shaheens VI</span></header>
      <main className="ps-body">{p.render(d, size)}</main>
      <footer className="ps-foot">17–20 Dec 2026 · {EVENT.venue.name}, Lahore · <b>aoepak.com/los6/public</b></footer>
    </div>
  );
}

// ------------------------------------------------------------------ page

function useData(): Data | null {
  const series = useSeries();
  const teams = useTeamsOrPlaceholders(6);
  const { meals } = usePublicMeals();
  const [items, setItems] = useState<Item[] | null>(null);
  useEffect(() => {
    const load = () => supabase.from("schedule_public").select("*").order("day").order("starts").then(({ data, error }) => { if (!readFailed(error, load)) setItems((data as Item[]) ?? []); });
    load();
  }, []);
  const casters = useSeriesCasters();
  useShowTeams(); // the show match poster's two teams
  const pools = usePrizePools(); // the admins' prize pools, before any prize poster renders
  // the join poster's QR code: the public hub page
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => { QRCode.toDataURL(`${PUBLIC_SITE}`, { margin: 1, width: 420, color: { dark: "#1a110b", light: "#f6ecd8" } }).then(setQr, () => setQr("")); }, []);
  // the fantasy poster: the league's prices (public) and a QR code to /fantasy
  const [fantasy, setFantasy] = useState<Fantasy | null | undefined>(undefined);
  const [qrFantasy, setQrFantasy] = useState<string | null>(null);
  useEffect(() => {
    fantasyBoard().then(setFantasy, () => setFantasy(null));
    QRCode.toDataURL(`${PUBLIC_SITE}/fantasy`, { margin: 1, width: 420, color: { dark: "#1a110b", light: "#f6ecd8" } }).then(setQrFantasy, () => setQrFantasy(""));
  }, []);
  return useMemo(() => (series && items && meals && casters && qr !== null && pools && fantasy !== undefined && qrFantasy !== null ? { series, teams, items, meals, casters, qr, fantasy, qrFantasy } : null), [series, teams, items, meals, casters, qr, pools, fantasy, qrFantasy]);
}

const named = (p: Poster, d: Data) => {
  if (p.id.startsWith("team-")) return d.teams[Number(p.id.slice(5)) - 1]?.name ?? p.name;
  if (p.id.startsWith("schedule-team-")) { const t = d.teams[Number(p.id.slice(14)) - 1]; return t ? `${t.name} schedule` : p.name; }
  return p.name;
};
let fontCss: Promise<string> | null = null;
async function png(node: HTMLElement, pixelRatio = 1) {
  await document.fonts.ready;
  // every photo fully loaded first, or a slow one comes out blank
  await Promise.all([...node.querySelectorAll("img")].map((i) => i.decode().catch(() => {})));
  fontCss ??= getFontEmbedCSS(node);
  return toPng(node, { pixelRatio, cacheBust: true, fontEmbedCSS: await fontCss, imagePlaceholder: "data:image/gif;base64,R0lGODlhAQABAAAAACw=" });
}

export function PostersPage() {
  const d = useData();
  const q = new URLSearchParams(location.search);
  const [size, setSize] = useState<Size>(() => { const s = q.get("size"); return s === "story" || s === "wide" ? s : "post"; });
  const [busy, setBusy] = useState<string | null>(null);
  const refs = useRef(new Map<string, HTMLDivElement>());
  useEffect(() => { document.title = "LOS6 Posters"; }, []);

  if (!d) return <div className="psp"><p className="psp-loading"><Loader2 className="spin" size={18} /> Loading the latest data…</p></div>;
  const only = q.get("poster") ?? q.get("render");
  if (only) {
    const p = POSTERS.find((x) => x.id === only);
    return p ? <Single p={p} d={d} size={size} asPng={q.has("render")} /> : <p>No poster “{only}”.</p>;
  }

  const save = async (p: Poster) => {
    const node = refs.current.get(p.id);
    if (!node) return;
    setBusy(p.id);
    try {
      const url = await png(node, p.hiRes ? 2 : 1);
      const a = document.createElement("a");
      a.href = url;
      a.download = `LOS6-${named(p, d).replace(/[^A-Za-z0-9]+/g, "-")}-${size}.png`;
      a.click();
    } catch (e) {
      alert(`Couldn't make that image: ${(e as Error).message ?? e}`);
    } finally {
      setBusy(null);
    }
  };
  const saveAll = async () => { for (const p of POSTERS) await save(p); };
  const groups = [...new Set(POSTERS.map((p) => p.group))];
  const scale = (size === "wide" ? Math.min(480, window.innerWidth - 32) : 300) / SIZES[size].w;

  return (
    <div className="psp">
      <header className="psp-head">
        <img src="/brand/logo-icon-96.webp" alt="" width={44} height={44} />
        <div><h1>Posters</h1><p>Made from the live schedule, teams, standings, prizes and food plan. Download and share.</p></div>
        <div className="psp-actions">
          <div className="psp-size" role="tablist">
            {(Object.keys(SIZES) as Size[]).map((s) => <button key={s} role="tab" aria-selected={size === s} onClick={() => setSize(s)}>{SIZES[s].label}</button>)}
          </div>
          <button className="psp-btn gold" onClick={saveAll} disabled={!!busy}><Images size={16} /> Download all</button>
        </div>
      </header>
      {groups.map((g) => (
        <section key={g} className="psp-group">
          <h2>{g}</h2>
          <div className="psp-grid" style={{ gridTemplateColumns: `repeat(auto-fill, ${Math.round(SIZES[size].w * scale)}px)` }}>
            {POSTERS.filter((p) => p.group === g).map((p) => (
              <figure key={p.id} className="psp-card">
                <div className="psp-frame" style={{ width: SIZES[size].w * scale, height: SIZES[size].h * scale }}>
                  <div style={{ transform: `scale(${scale})`, transformOrigin: "0 0" }}>
                    <PosterCard p={p} d={d} size={size} innerRef={(el) => { if (el) refs.current.set(p.id, el); }} />
                  </div>
                </div>
                <figcaption>
                  <span>{named(p, d)}</span>
                  <button className="psp-btn" onClick={() => save(p)} disabled={!!busy}>
                    {busy === p.id ? <Loader2 className="spin" size={15} /> : <Download size={15} />} PNG
                  </button>
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function Single({ p, d, size, asPng }: { p: Poster; d: Data; size: Size; asPng: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!asPng || !ref.current) return;
    const t = setTimeout(() => ref.current && png(ref.current, p.hiRes ? 2 : 1).then(setSrc, (e) => setErr(String(e?.message ?? e))), 800);
    return () => clearTimeout(t);
  }, [asPng]);
  if (asPng && src) return <img src={src} alt="" style={{ display: "block" }} />;
  return <div className="psp-single">{err && <p>{err}</p>}<PosterCard p={p} d={d} size={size} innerRef={ref} /></div>;
}
