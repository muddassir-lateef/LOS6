// /showmatch-guide: the show match players' guide, printed to PDF (scripts/print-guides.sh, output
// public/LOS6-Show-Match-Guide.pdf) to send to the eight players. What the show match is, when and
// where, both teams with their photos and captains (so each team knows who it's up against), how the
// evening runs, how the captains' draft works (with a grid to plan the 12 civs), the positions, the
// rules that matter in the game, and the casters. Live public data only: series, show teams,
// schedule_public, series_casters_named. Re-print after the show teams, the time or the casters change.

import { useEffect, useState } from "react";
import { installPaper } from "../components/Paper";
import { castersOf, useSeriesCasters } from "../lib/casting";
import { ADMIN_MAP, civPicks, SHOW_DRAFT_MAPS } from "../lib/cmPresets";
import { EVENT } from "../lib/event";
import { supabase } from "../lib/auth";
import { findMap, mapIcon } from "../lib/maps";
import { readFailed } from "../lib/net";
import { isShowMatch, sideTeam, teamAt, useSeries, useTeamsOrPlaceholders } from "../lib/series";
import { SHOW_SIZE, useShowTeams, type ShowTeam } from "../lib/showTeams";
import { PUBLIC_SITE, PUBLIC_SITE_HOST } from "../lib/site";
import { Page, Title, useQr } from "./Handbook";
import "../styles/theme.css";
import "./handbook.css";
import "./showguide.css";

type Item = { id: string; day: string; starts: string; ends: string | null; kind: string; title: string; place: string | null };
const ampm = (t: string) => { const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`; };
const lateKey = (t: string) => ((h) => (h < 6 ? h + 24 : h))(Number(t.slice(0, 2))) * 60 + Number(t.slice(3, 5));
const pk = (iso: string, o: Intl.DateTimeFormatOptions) => new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Karachi", ...o });
const timeOf = (iso: string) => pk(iso, { hour: "numeric", minute: "2-digit", hour12: true }).replace(":00", "");
const dayOf = (iso: string) => pk(iso, { weekday: "long", day: "numeric", month: "long" });

export function ShowMatchGuidePage() {
  installPaper();
  useEffect(() => {
    const el = document.documentElement, before = el.getAttribute("data-theme");
    el.setAttribute("data-theme", "light");
    document.title = "LOS6 Show Match Guide";
    return () => { if (before) el.setAttribute("data-theme", before); else el.removeAttribute("data-theme"); };
  }, []);
  const series = useSeries();
  const teams = useTeamsOrPlaceholders(6);
  useShowTeams();
  const casters = useSeriesCasters();
  const [items, setItems] = useState<Item[] | null>(null);
  useEffect(() => {
    const load = () => supabase.from("schedule_public").select("*").order("day").order("starts").then(({ data, error }) => { if (!readFailed(error, load)) setItems((data as Item[]) ?? []); });
    load();
  }, []);
  const qr = useQr(`${PUBLIC_SITE}/public`);
  const s = series?.find((x) => isShowMatch(x)) ?? null;
  const ready = !!(series && items && casters && qr);
  useEffect(() => { if (ready) document.documentElement.dataset.ready = "1"; }, [ready]);
  if (!ready) return <p className="hb-loading">Preparing the show match guide…</p>;
  if (!s) return <p className="hb-loading">There's no show match in the schedule yet.</p>;

  const A = teamAt(teams, sideTeam(s, "a", series!, teams.length) ?? 100) as ShowTeam;
  const B = teamAt(teams, sideTeam(s, "b", series!, teams.length) ?? 101) as ShowTeam;
  const day = s.starts_at ? new Date(new Date(s.starts_at).getTime() - 4 * 3600_000).toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" }) : null;
  const evening = (items ?? []).filter((i) => i.day === day).sort((a, b) => lateKey(a.starts) - lateKey(b.starts));
  const showItem = evening.find((i) => i.kind === "showmatch");
  const before = [...series!].filter((x) => x.position < s.position && x.stage !== "show").sort((a, b) => b.position - a.position)[0] ?? null;
  const desk = castersOf(casters!, s.id).map((c) => c.name);
  const picks = civPicks(s.best_of, SHOW_SIZE);
  const printed = new Date().toLocaleString("en-GB", { timeZone: "Asia/Karachi", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });
  const when = s.starts_at ? `${dayOf(s.starts_at)} · ${timeOf(s.starts_at)}` : "Time to be confirmed";

  return (
    <div className="hb sg">
      <button className="hb-print" onClick={() => print()}>Print / save as PDF</button>

      {/* 1: cover */}
      <Page n={1} section="Show match">
        <div className="sg-cover">
          <img className="sg-crest" src="/brand/logo-icon-384.webp" alt="" />
          <span className="hb-kicker">League of Shaheens VI · the players' guide</span>
          <h1 className="sg-h1">The Show Match</h1>
          <p className="sg-lead">Spectators take the stage: <b>4v4, best of {s.best_of}</b>, with a captains' map and civ draft, on stream with casters, like every LOS6 match.</p>
          <div className="sg-when">
            <b>{when}</b>
            <span>{EVENT.venue.name}, {EVENT.city}{showItem?.ends ? ` · until about ${ampm(showItem.ends)}` : ""}</span>
          </div>
          <div className="sg-vs">
            <TeamBadge t={A} side="Team A" />
            <em>vs</em>
            <TeamBadge t={B} side="Team B" />
          </div>
          <ul className="sg-points">
            <li><b>Be at your station by {s.starts_at ? timeOf(new Date(new Date(s.starts_at).getTime() - 15 * 60_000).toISOString()) : "15 minutes before"}</b>: 15 minutes before the start, to log in and set up.</li>
            <li><b>Your captain drafts earlier in the evening</b>{before ? ` (while ${before.code} is on)` : ""}: plan your civs with your team before then.</li>
            <li>It's a show match: it <b>doesn't count</b> in the standings, and show players can't bet Indy Coins on it. Everyone else predicts it.</li>
          </ul>
        </div>
      </Page>

      {/* 2: the two teams */}
      <Page n={2} section="The teams">
        <Title kicker={`${s.code === "SHOW" ? "Show match" : s.code} · 4v4 · best of ${s.best_of}`} title="The Two Teams" />
        <div className="sg-teams">
          {[A, B].map((t, k) => (
            <section key={k} className="sg-team" style={{ ["--c" as any]: t.color }}>
              <header><span className="sg-dot" /><b>{t.name}</b><small>{k ? "Team B · bans second, picks the first map" : "Team A · bans first in both drafts, picks the first civ"}</small></header>
              <div className="sg-players">
                {Array.from({ length: SHOW_SIZE }, (_, i) => t.players[i] ?? null).map((p, i) => (
                  <figure key={p?.user_id ?? i} className={p && t.captain === p.user_id ? "is-captain" : undefined}>
                    <div className="sg-photo"><Face p={p} /></div>
                    <figcaption><b>{p?.name ?? "To be picked"}</b>{p && t.captain === p.user_id && <small>Captain</small>}</figcaption>
                  </figure>
                ))}
              </div>
            </section>
          ))}
        </div>
        <div className="sg-strip">
          <div><span className="hb-kicker">On the casters' desk</span><b>{desk.length ? desk.join(" & ") : "To be announced"}</b></div>
          <div><span className="hb-kicker">Captains</span><b>{[A, B].map((t) => `${t.players.find((p) => p.user_id === t.captain)?.name ?? "?"} (${t.name})`).join(" · ")}</b></div>
        </div>
        <p className="hb-note center">The captain opens the draft for the team and tells the crew the line-up before each game. Get to know who you're up against: the other team's four are on the right.</p>
      </Page>

      {/* 3: the evening and the draft */}
      <Page n={3} section="The draft">
        <Title kicker="All times Lahore time" title="The Evening & the Draft" />
        <div className="sg-two">
          <div>
            <span className="hb-kicker">That evening</span>
            <ol className="sg-tl">
              {evening.filter((i) => lateKey(i.starts) >= 15 * 60).map((i) => (
                <li key={i.id} className={i.kind === "showmatch" ? "is-show" : undefined}>
                  <span className="sg-t">{ampm(i.starts)}</span>
                  <span>{i.kind === "showmatch" ? <b>The show match</b> : i.title}{before && i.title.startsWith(`Match ${before.code.slice(1)} `) ? <em> · your captain drafts</em> : null}</span>
                </li>
              ))}
            </ol>
            <span className="hb-kicker">Maps</span>
            <ul className="sg-list">
              <li><b>Game 1 is always {ADMIN_MAP}</b> (the admin map, not drafted).</li>
              <li>Map draft: <b>Team A bans, Team B bans, Team B picks, Team A picks</b>. The two picked maps are games 2 and 3.</li>
            </ul>
            <div className="sg-maps">
              {[ADMIN_MAP, ...SHOW_DRAFT_MAPS].map((m) => { const f = findMap(m); return <span key={m} className={m === ADMIN_MAP ? "is-admin" : undefined}>{f && <img src={mapIcon(f.slug)} alt="" />}{m}</span>; })}
            </div>
          </div>
          <div>
            <span className="hb-kicker">The civ draft</span>
            <ul className="sg-list">
              <li><b>Two bans each</b> (A, B, B, A), then <b>{picks} picks each</b>: a civ for every player in every game (4 players × {s.best_of} games). Picks go in a snake: A, B, B, A, A, B, B, A…</li>
              <li><b>Bans and picks are global</b>: a civ banned or taken by one team is gone for both. No mirror civs, and nobody plays the same civ twice.</li>
              <li><b>30 seconds a turn.</b> When time runs out the site picks at random, and that pick stands.</li>
              <li><b>A pick is final</b>, even if both teams agree to redo it. Plan with your team first.</li>
              <li>Your captain opens it from <b>Home</b> in the app (<b>Open as captain</b>), once the crew has started it. Everyone else can watch it live.</li>
            </ul>
            <span className="hb-kicker">Plan your {picks} civs</span>
            <table className="sg-plan">
              <thead><tr><th>Player</th>{Array.from({ length: s.best_of }, (_, g) => <th key={g}>Game {g + 1}{g === 0 ? ` · ${ADMIN_MAP}` : ""}</th>)}<th>Pocket?</th></tr></thead>
              <tbody>{Array.from({ length: SHOW_SIZE }, (_, i) => <tr key={i}><td />{Array.from({ length: s.best_of + 1 }, (_, g) => <td key={g} />)}</tr>)}</tbody>
            </table>
            <p className="sg-small">Bans: ________________ · ________________</p>
          </div>
        </div>
      </Page>

      {/* 4: in the game */}
      <Page n={4} section="In the game">
        <Title kicker="Play fair, play hard" title="In the Game" />
        <div className="sg-two">
          <div>
            <span className="hb-kicker">Before each game</span>
            <ul className="sg-list">
              <li>Your captain tells the crew <b>who plays which civ</b> and <b>who is pocket</b>: in a 4v4, <b>two flanks and two pockets</b> a team. That line-up goes on stream.</li>
              <li>Every player plays one of the team's drafted civs, a different one each game.</li>
              <li>The admin hosts the lobby; nobody launches until the admin says so.</li>
            </ul>
            <span className="hb-kicker">Settings</span>
            <ul className="sg-list">
              <li>Random Map, Dark Age start, standard resources, 200 population.</li>
              <li>Normal speed, map reveal Normal, team positions on, lock teams and lock speed on.</li>
            </ul>
            <span className="hb-kicker">During a game</span>
            <ul className="sg-list">
              <li><b>Sending resources</b> to a teammate only once <b>you</b> are in the Imperial Age.</li>
              <li><b>A drop:</b> everyone pauses; hands off, eyes off the map; the admin restores the game.</li>
              <li>Up to 5 minutes of pauses per team per game, for technical problems only.</li>
              <li>No outside help at your station, and no watching the stream.</li>
            </ul>
          </div>
          <div>
            <span className="hb-kicker">After each game</span>
            <ul className="sg-list">
              <li>The result goes on stream, and the crowd's predictions pay out.</li>
              <li>The first team to {Math.ceil(s.best_of / 2)} wins takes the show match.</li>
            </ul>
            <span className="hb-kicker">After the match</span>
            <ul className="sg-list">
              <li>The crowd votes the <b>MVP</b> of the match in the app.</li>
              <li>Short interviews at the desk, winners first. Then Match {series!.find((x) => x.position > s.position && x.stage !== "show")?.code.slice(1) ?? ""} follows{(() => { const n = series!.find((x) => x.position > s.position && x.stage !== "show"); return n?.starts_at ? ` at ${timeOf(n.starts_at)}` : ""; })()}.</li>
            </ul>
            <span className="hb-kicker">Flank or pocket?</span>
            <ul className="sg-list">
              <li><b>Flanks</b> (the two ends of each team) meet the enemy first: scouts, archers and towers early, and they hold the line while the pockets grow.</li>
              <li><b>Pockets</b> (the two in the middle) are safer: a faster Castle Age, a strong economy, then the cavalry or the big army that helps whichever flank is under attack.</li>
              <li>Talk: call your scout, ask for help early, and say when you go up an Age.</li>
            </ul>
            <span className="hb-kicker">Respect</span>
            <ul className="sg-list">
              <li>Be good to the other team, the casters and the crew. It's a show: have fun with it.</li>
              <li>The admins have the final word on anything the rules don't cover.</li>
            </ul>
          </div>
        </div>
        <div className="sg-qr">
          <img src={qr!} alt="" />
          <span>Follow it live, see the draft and the score: <b>{PUBLIC_SITE_HOST}/public</b>. Times can move on the day; the app always has the latest.<br /><i>Printed {printed}</i></span>
        </div>
      </Page>
    </div>
  );
}

type P = ShowTeam["players"][number];
/** Their uploaded photo, else the Discord picture (round), else the first letter: never a broken image. */
function Face({ p, round }: { p: P | null; round?: boolean }) {
  const [bad, setBad] = useState<string[]>([]);
  const src = [p?.photo ? "cut" : null, p?.avatar ? "round" : null].find((k) => k && !bad.includes(k)) ?? null;
  if (!p || !src) return <span className="sg-init">{p ? p.name.slice(0, 1).toUpperCase() : "?"}</span>;
  const url = src === "cut" ? p.photo! : p.avatar!;
  return <img className={round && src === "cut" ? "cut" : src} src={url} alt="" crossOrigin={src === "cut" ? "anonymous" : undefined} referrerPolicy="no-referrer" onError={() => setBad((b) => [...b, src])} />;
}

function TeamBadge({ t, side }: { t: ShowTeam; side: string }) {
  const cap = t.players.find((p) => p.user_id === t.captain);
  return (
    <div className="sg-badge" style={{ ["--c" as any]: t.color }}>
      <span className="sg-faces">{t.players.slice(0, SHOW_SIZE).map((p) => <Face key={p.user_id} p={p} round />)}</span>
      <b>{t.name}</b>
      <small>{side}{cap ? ` · captain ${cap.name}` : ""}</small>
    </div>
  );
}

