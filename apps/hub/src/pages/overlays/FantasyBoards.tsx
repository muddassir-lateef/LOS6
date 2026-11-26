// The Fantasy scene's views: the fantasy league "My Team" on stream (lib/fantasy.ts, lib/standingsViews.ts):
//   FlBoard     Leaderboard   the top fantasy teams: name, manager, their three players (captain starred), points
//   FlPicked    Most picked   who the managers picked most (and made captain), with the price
//   FlScorers   Top scorers   the players scoring the most fantasy points (team points × price) and their value
//   FlPrices    Rate list     every player's price, team by team
//   FlJoin      How to play   the rules in four lines, a QR code to /fantasy and when picks lock
// Same language as the other boards: open layout, thin gold rules, no boxes; a team's colour is a ring or a
// short underline.

import { motion } from "motion/react";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { playerPoints, useFantasy, type Fantasy, type FantasyPrice } from "../../lib/fantasy";
import { useFace } from "../../lib/faces";
import type { PublishedTeam } from "../../lib/publishedTeams";
import { PUBLIC_SITE, PUBLIC_SITE_HOST } from "../../lib/site";
import { TeamCrest } from "../../lib/teamLogos";
import "./fantasyBoards.css";

const rise = (i: number, d = 0.12) => ({ initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, transition: { delay: d + i * 0.06, duration: 0.45 } });
const Empty = ({ title, sub }: { title: string; sub: string }) => <div className="bd-empty"><b>{title}</b><span>{sub}</span></div>;
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Karachi", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }) : "");

function Face({ p, teams, size = 56, cap = false }: { p: Pick<FantasyPrice, "id" | "name" | "team">; teams: PublishedTeam[]; size?: number; cap?: boolean }) {
  const pl = teams[p.team]?.players.find((x) => x.user_id === p.id);
  const url = useFace({ id: p.id, url: pl?.photo ?? pl?.avatar, name: p.name });
  return (
    <span className={`fl-ov-face${cap ? " is-cap" : ""}`} style={{ width: size, height: size, ["--c" as any]: teams[p.team]?.color ?? "#d4ac5a" }}>
      {url ? <img src={url} alt="" /> : <i>{p.name.slice(0, 1).toUpperCase()}</i>}
      {cap && <b aria-label="captain">C</b>}
    </span>
  );
}

/** Nothing to show until the league has prices (the crew opened it). */
function useLeague() {
  const f = useFantasy();
  return f && f.prices.length ? f : f ? null : undefined;
}
const notOpen = <Empty title="The fantasy league opens soon" sub={`Pick 3 players at ${PUBLIC_SITE_HOST}/fantasy once it's open.`} />;

export function FlBoard({ teams }: { teams: PublishedTeam[] }) {
  const f = useLeague();
  if (f === undefined) return null;
  if (!f) return notOpen;
  const rows = f.board.filter((r) => !r.over).slice(0, 8);
  if (!rows.length) return <Empty title="No teams yet" sub={`Be the first: ${PUBLIC_SITE_HOST}/fantasy`} />;
  const byId = new Map(f.prices.map((p) => [p.id, p]));
  return (
    <div className="fl-ov">
      <div className="bd-h">{f.locked ? "Points from every map played" : "Teams so far · points start at the first match"} <b>{f.entries} teams</b></div>
      {rows.map((r, i) => (
        <motion.div key={r.user_id} className="fl-ov-row" {...rise(i)}>
          <span className="bd-ld-rank">{i + 1}</span>
          <span className="fl-ov-who"><b>{r.team_name ?? `${r.name}'s team`}</b><small>{r.name}</small></span>
          <span className="fl-ov-picks">
            {(r.picks ?? []).map((id) => { const p = byId.get(id); return p ? <span key={id} className="fl-ov-pick"><Face p={p} teams={teams} size={52} cap={id === r.captain} /><small>{p.name}</small></span> : null; })}
          </span>
          <span className="fl-ov-pts">{r.points}<small>pts</small></span>
        </motion.div>
      ))}
    </div>
  );
}

export function FlPicked({ teams }: { teams: PublishedTeam[] }) {
  const f = useLeague();
  if (f === undefined) return null;
  if (!f) return notOpen;
  const total = Math.max(1, f.entries);
  const most = [...f.prices].filter((p) => p.owned).sort((a, b) => b.owned - a.owned || b.captained - a.captained).slice(0, 8);
  if (!most.length) return <Empty title="No picks yet" sub={`Pick your three at ${PUBLIC_SITE_HOST}/fantasy`} />;
  const caps = [...f.prices].filter((p) => p.captained).sort((a, b) => b.captained - a.captained).slice(0, 4);
  return (
    <div className="fl-ov fl-ov-two">
      <section>
        <div className="bd-h">Picked by <b>of {f.entries} teams</b></div>
        {most.map((p, i) => (
          <motion.div key={p.id} className="fl-ov-bar" {...rise(i)} style={{ ["--c" as any]: teams[p.team]?.color }}>
            <Face p={p} teams={teams} size={48} />
            <span className="fl-ov-who"><b>{p.name}</b><small>{teams[p.team]?.name} · {p.price} credits</small></span>
            <span className="fl-ov-track"><motion.i initial={{ width: 0 }} animate={{ width: `${(p.owned / total) * 100}%` }} transition={{ delay: 0.3 + i * 0.06, duration: 0.7 }} /></span>
            <span className="fl-ov-pct">{Math.round((p.owned / total) * 100)}%</span>
          </motion.div>
        ))}
      </section>
      <section>
        <div className="bd-h">Favourite captains</div>
        {caps.length ? caps.map((p, i) => (
          <motion.div key={p.id} className="fl-ov-cap" {...rise(i, 0.4)}>
            <Face p={p} teams={teams} size={64} cap />
            <span className="fl-ov-who"><b>{p.name}</b><small>captain of {p.captained} team{p.captained === 1 ? "" : "s"} · points ×2</small></span>
          </motion.div>
        )) : <div className="bd-muted">No captains yet</div>}
      </section>
    </div>
  );
}

export function FlScorers({ teams }: { teams: PublishedTeam[] }) {
  const f = useLeague();
  if (f === undefined) return null;
  if (!f) return notOpen;
  const scored = f.prices.map((p) => ({ p, pts: playerPoints(f, p) })).filter((x) => x.pts > 0).sort((a, b) => b.pts - a.pts).slice(0, 8);
  if (!scored.length) return <Empty title="No fantasy points yet" sub="A player scores their team's points × their price: +3 a map won, +2 a set won, +1 more for a 2–0, +3 for beating a team the crowd rated higher." />;
  const value = [...scored].sort((a, b) => b.pts / b.p.price - a.pts / a.p.price).slice(0, 3);
  return (
    <div className="fl-ov fl-ov-two">
      <section>
        <div className="bd-h">Fantasy points <b>team points × price</b></div>
        {scored.map(({ p, pts }, i) => (
          <motion.div key={p.id} className="fl-ov-bar" {...rise(i)} style={{ ["--c" as any]: teams[p.team]?.color }}>
            <Face p={p} teams={teams} size={48} />
            <span className="fl-ov-who"><b>{p.name}</b><small>{teams[p.team]?.name} · {p.price} credits · {Math.round((p.owned / Math.max(1, f.entries)) * 100)}% picked</small></span>
            <span className="fl-ov-track"><motion.i initial={{ width: 0 }} animate={{ width: `${(pts / scored[0].pts) * 100}%` }} transition={{ delay: 0.3 + i * 0.06, duration: 0.7 }} /></span>
            <span className="fl-ov-pct">{pts}</span>
          </motion.div>
        ))}
      </section>
      <section>
        <div className="bd-h">Best value <b>points per credit</b></div>
        {value.map(({ p, pts }, i) => (
          <motion.div key={p.id} className="fl-ov-cap" {...rise(i, 0.4)}>
            <Face p={p} teams={teams} size={64} />
            <span className="fl-ov-who"><b>{p.name}</b><small>{(pts / p.price).toFixed(1)} points per credit · {p.price} credits</small></span>
          </motion.div>
        ))}
      </section>
    </div>
  );
}

export function FlPrices({ teams }: { teams: PublishedTeam[] }) {
  const f = useLeague();
  if (f === undefined) return null;
  if (!f) return notOpen;
  const byTeam = teams.map((t, i) => ({ t, i, ps: f.prices.filter((p) => p.team === i).sort((a, b) => b.price - a.price) })).filter((x) => x.ps.length);
  return (
    <div className="fl-ov">
      <div className="bd-h">From the Crowd Scouting Report <b>{f.prices_live ? `prices move until Crowd scouting locks${f.prices_lock_at ? ` (${when(f.prices_lock_at)})` : ""}` : "final prices"} · budget {f.budget} for 3</b></div>
      <div className="fl-ov-rl">
        {byTeam.map(({ t, i, ps }, k) => (
          <motion.section key={i} className="fl-ov-rl-team" style={{ ["--c" as any]: t.color }} {...rise(k)}>
            <h3><TeamCrest name={t.name} className="bd-crest-xs" />{t.name}</h3>
            {ps.map((p) => (
              <div key={p.id} className="fl-ov-rl-p"><Face p={p} teams={teams} size={44} /><span>{p.name}</span><b>{p.price}</b></div>
            ))}
          </motion.section>
        ))}
      </div>
    </div>
  );
}

export function FlJoin({ teams }: { teams: PublishedTeam[] }) {
  const f = useFantasy();
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => { QRCode.toDataURL(`${PUBLIC_SITE}/fantasy`, { margin: 1, width: 360, color: { dark: "#1a120c", light: "#f6ecd8" } }).then(setQr, () => setQr(null)); }, []);
  const top = f ? [...f.prices].sort((a, b) => b.price - a.price).slice(0, 4) : [];
  return (
    <div className="fl-ov fl-ov-join">
      <section>
        <ol className="fl-ov-steps">
          {[
            ["Pick 3 players", `from 3 different teams, within ${f?.budget ?? 27} credits`],
            ["Make one your captain", "their points count double"],
            ["Name your team", "every team is public, live on the leaderboard"],
            ["Score with them", "a player scores their team's points × their price"],
          ].map(([a, b], i) => <motion.li key={i} {...rise(i)}><b>{a}</b><span>{b}</span></motion.li>)}
        </ol>
        <p className="fl-ov-note">{f?.locked ? "Teams are locked for the whole tournament." : f?.lock_at ? `Change your team until ${when(f.lock_at)} (the first match).` : ""} {f ? `${f.entry_coins} Indy Coins for entering · ${f.prizes.join(" / ")} for the top 3.` : ""}</p>
        {top.length > 0 && (
          <div className="fl-ov-ladder">
            {top.map((p) => <span key={p.id}><Face p={p} teams={teams} size={54} /><small>{p.name}</small><b>{p.price}</b></span>)}
            <em>the priciest players</em>
          </div>
        )}
      </section>
      <section className="fl-ov-qr">
        {qr && <img src={qr} alt="" />}
        <b>{PUBLIC_SITE_HOST}/fantasy</b>
        <span>{f ? `${f.entries} team${f.entries === 1 ? "" : "s"} so far` : ""}</span>
      </section>
    </div>
  );
}

/** For the scene's kicker line. */
export const fantasyKicker = (f: Fantasy | null) => (f ? `My Team · ${f.entries} team${f.entries === 1 ? "" : "s"}${f.locked ? "" : " · open"}` : "My Team");
