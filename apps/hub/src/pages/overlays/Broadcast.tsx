// Broadcast scenes beyond the basics: versus intro, civ draft, break screen,
// standings/bracket, live poll, champions reveal and the 3D backdrop.
// The three.js parts load lazily from ./three so the plain overlays stay light.

import { AnimatePresence, motion } from "motion/react";
import QRCode from "qrcode";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { draftId, useAoeDraft, type DraftEntry, type LiveDraft } from "../../lib/draft";
import {
  currentSeries, headToHead, lahoreTime, nextSeries, pollLeft, pollOpen, pollTotal, sideTeam, STAGE_LABEL, standings, usePolls, useSeries,
  useStreamDonors, useTeamsOrPlaceholders, winnerOf, FINALISTS, type Poll, type Series, type StandingRow,
} from "../../lib/series";
import type { PublishedTeam } from "../../lib/publishedTeams";
import { TeamCrest, teamLogo } from "../../lib/teamLogos";
import { findMap, KIND_LABEL, MAP_POOL, mapIcon, type PoolMap } from "../../lib/maps";
import { useHubState } from "../../lib/state";
import { coinFmt, lastSettled, oddsFor, oddsLabel, pot, useLeaderboard, usePollWinners, type LeaderRow } from "../../lib/coins";
import { LahoreStage, sceneParam, Torch } from "./Lahore";
import { BrandStage, Stage } from "./Overlays";
import "./broadcast.css";

const VersusBanners = lazy(() => import("./three/Banners").then((m) => ({ default: m.VersusBanners })));
const StandingsTowers = lazy(() => import("./three/Towers").then((m) => ({ default: m.StandingsTowers })));

const NEUTRAL = "#6b5a45";

/**
 * A key that changes whenever the hub asks to replay (hubKey) and whenever OBS
 * puts this browser source on air, so the intro plays each time the scene is cut to.
 */
function usePlayKey(hubKey: number) {
  const [active, setActive] = useState(0);
  useEffect(() => {
    const on = (e: Event) => (e as CustomEvent<{ active: boolean }>).detail?.active && setActive(Date.now());
    addEventListener("obsSourceActiveChanged", on);
    return () => removeEventListener("obsSourceActiveChanged", on);
  }, []);
  return Math.max(hubKey, active) || 1;
}

function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

const mmss = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;

type Side = { team: number | null; name: string; color: string; players: PublishedTeam["players"] };

/** Both sides of a series, resolved to teams where known. */
function sidesOf(s: Series, all: Series[], teams: PublishedTeam[]): [Side, Side] {
  const one = (side: "a" | "b"): Side => {
    const t = sideTeam(s, side, all, teams.length);
    const team = t !== null ? teams[t] : undefined;
    return team
      ? { team: t, name: team.name, color: team.color, players: team.players }
      : { team: null, name: (side === "a" ? s.seed_a : s.seed_b) ?? "TBD", color: NEUTRAL, players: [] };
  };
  return [one("a"), one("b")];
}

const findTeam = (teams: PublishedTeam[], name: string) => teams.findIndex((t) => t.name.trim().toLowerCase() === name.trim().toLowerCase());

function Kicker({ children }: { children: React.ReactNode }) {
  return <div className="bc-kicker"><span className="bc-rule" />{children}<span className="bc-rule r" /></div>;
}

function Avatar({ url, name, size = 64 }: { url: string | null; name: string; size?: number }) {
  return url
    ? <img className="bc-avatar" src={url} alt="" width={size} height={size} />
    : <span className="bc-avatar bc-avatar-x" style={{ width: size, height: size, fontSize: size * 0.42 }}>{name.slice(0, 1).toUpperCase()}</span>;
}

// ---------------------------------------------------------------- 3D backdrop

/**
 * Shared background under the break, standings and draft scenes. Plays the video
 * clips listed in /brand/backdrop/clips.json one after another with a slow
 * crossfade; with no clips it cycles through the Lahore scenes (?scene= pins one).
 */
export function Backdrop3DOverlay() {
  const [clips, setClips] = useState<string[] | null>(null);
  useEffect(() => {
    fetch("/brand/backdrop/clips.json", { cache: "no-store" })
      .then((r) => r.json())
      .then((list: unknown) => setClips(Array.isArray(list) ? list.filter((x): x is string => typeof x === "string").map((f) => `/brand/backdrop/${f}`) : []))
      .catch(() => setClips([]));
  }, []);
  return (
    <Stage solid>
      {clips?.length ? <ClipLoop clips={clips} /> : <LahoreStage scene={sceneParam("cycle")} />}
    </Stage>
  );
}

const FADE_S = 1.6;

/** Two stacked <video>s: the next clip starts underneath and fades in before the current one ends. */
function ClipLoop({ clips }: { clips: string[] }) {
  const rate = Number(new URLSearchParams(location.search).get("rate") ?? 0.75); // slower = calmer
  const refs = [useRef<HTMLVideoElement>(null), useRef<HTMLVideoElement>(null)];
  const [front, setFront] = useState(0);
  const idx = useRef(0);
  useEffect(() => {
    const [a, b] = refs.map((r) => r.current!);
    const start = (v: HTMLVideoElement, i: number) => {
      v.src = clips[i % clips.length];
      v.playbackRate = rate;
      v.play().catch(() => {});
    };
    start(a, 0);
    let cur = 0;
    let fading = false;
    const tick = () => {
      const v = cur === 0 ? a : b;
      const other = cur === 0 ? b : a;
      if (!fading && v.duration && v.currentTime > v.duration - FADE_S * rate - 0.1) {
        fading = true;
        idx.current++;
        start(other, idx.current);
        cur = 1 - cur;
        setFront(cur);
        setTimeout(() => { fading = false; }, FADE_S * 1000 + 200);
      }
    };
    const t = setInterval(tick, 100);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clips.join("|"), rate]);
  return (
    <>
      {refs.map((r, i) => (
        <video key={i} ref={r} className="bc-clip" muted playsInline preload="auto"
          style={{ opacity: front === i ? 1 : 0, transition: `opacity ${FADE_S}s ease`, zIndex: front === i ? 1 : 0 }} />
      ))}
    </>
  );
}

// ---------------------------------------------------------------- versus intro

export function VersusOverlay() {
  const { state } = useHubState();
  const s = state.scoreboard;
  const teams = useTeamsOrPlaceholders();
  const series = useSeries() ?? [];
  const key = usePlayKey(state.show.introKey);
  const live = currentSeries(series);
  // ?a=…&b=… previews a matchup without touching the live scoreboard
  const q = new URLSearchParams(location.search);
  const nameA = q.get("a") ?? s.teamA, nameB = q.get("b") ?? s.teamB;
  const ia = findTeam(teams, nameA), ib = findTeam(teams, nameB);
  const rows = standings(series, teams.length);
  const rec = (i: number) => {
    const at = rows.findIndex((r) => r.team === i);
    const r = rows[at];
    return r && r.played ? `${r.points} pts · ${r.wins}–${r.losses} · ${ordinal(at + 1)}` : null;
  };
  const h2h = ia >= 0 && ib >= 0 ? headToHead(series, ia, ib, teams.length) : { a: 0, b: 0 };
  const side = (name: string, color: string, i: number) => ({ name, color, players: i >= 0 ? teams[i].players : [], record: i >= 0 ? rec(i) : null });
  const A = side(ia >= 0 ? teams[ia].name : nameA, ia >= 0 && q.has("a") ? teams[ia].color : s.colorA, ia);
  const B = side(ib >= 0 ? teams[ib].name : nameB, ib >= 0 && q.has("b") ? teams[ib].color : s.colorB, ib);
  const stage = live ? `${live.stage === "group" ? `${STAGE_LABEL.group} · ${live.label}` : live.label}` : s.title;

  return (
    <Stage solid>
      <BrandStage corners={false} />
      <Suspense fallback={null}><VersusBanners colorA={A.color} colorB={B.color} logoA={teamLogo(A.name)} logoB={teamLogo(B.name)} playKey={key} /></Suspense>
      <div className="bc-vs" key={key}>
        <motion.div className="bc-vs-kicker" initial={{ opacity: 0, y: -30 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2, duration: 0.6 }}>
          <Kicker>{stage} · Best of {s.bestOf}</Kicker>
        </motion.div>
        {[A, B].map((t, i) => (
          <motion.div key={i} className={`bc-vs-team ${i ? "b" : "a"}`} style={{ ["--c" as any]: t.color }}
            initial={{ opacity: 0, x: i ? 160 : -160 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.9 + i * 0.15, type: "spring", stiffness: 140, damping: 18 }}>
            <div className="bc-vs-name" style={{ fontSize: t.name.length > 16 ? 58 : t.name.length > 11 ? 70 : 84 }}>{t.name}</div>
            {t.record && <div className="bc-vs-rec">{t.record}</div>}
            {t.players.length > 0 && (
              <div className="bc-vs-players">
                {t.players.map((p, j) => (
                  <motion.div key={p.user_id} className="bc-vs-player" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.5 + i * 0.2 + j * 0.08 }}>
                    <Avatar url={p.avatar} name={p.name} size={72} />
                    <span>{p.name}</span>
                  </motion.div>
                ))}
              </div>
            )}
          </motion.div>
        ))}
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.4, duration: 0.8 }}>
          <Torch n={3} style={{ left: 735, top: 405, height: 220 }} />
          <Torch n={3} flip style={{ left: 1105, top: 405, height: 220 }} />
        </motion.div>
        <motion.img className="bc-vs-mark" src="/brand/vs.webp" alt="VS"
          initial={{ opacity: 0, scale: 3, rotate: -20 }} animate={{ opacity: 1, scale: 1, rotate: 0 }} transition={{ delay: 1.2, type: "spring", stiffness: 260, damping: 14 }} />
        {(h2h.a > 0 || h2h.b > 0) && (
          <motion.div className="bc-vs-h2h" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 2.4 }}>
            Head to head <b>{h2h.a} – {h2h.b}</b>
          </motion.div>
        )}
      </div>
    </Stage>
  );
}

const ordinal = (n: number) => {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${n}${teen ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th"}`;
};

// ---------------------------------------------------------------- civ draft

export function DraftOverlay() {
  const { state } = useHubState();
  const s = state.scoreboard;
  // ?draft=<link or id> overrides the hub (to check a draft in a normal browser)
  const id = draftId(new URLSearchParams(location.search).get("draft") ?? state.draft.id);
  const { draft, error } = useAoeDraft(id);
  const series = useSeries() ?? [];
  const live = currentSeries(series);
  // host/guest → the scoreboard's A (left) and B (right)
  const left = state.draft.hostIsA ? "host" : "guest";
  const sideName = (side: "host" | "guest") => (side === left ? s.teamA : s.teamB);

  return (
    <Stage>
      <div className="bc-draft">
        <div className="bc-scrim" />
        <header className="bc-draft-head">
          <Kicker>{draft?.isMaps ? "Map draft" : "Civ draft"}{live ? ` · ${live.label}` : ""}</Kicker>
        </header>
        {(["host", "guest"] as const).map((side) => (
          <DraftColumn key={side} draft={draft ?? EMPTY_DRAFT} side={side} right={side !== left} name={sideName(side)} color={side === left ? s.colorA : s.colorB} />
        ))}
        <DraftStatus draft={draft ?? EMPTY_DRAFT} nameOf={sideName}
          message={draft ? undefined : id ? error ?? "Loading the draft…" : "Draft starts soon"} />
      </div>
    </Stage>
  );
}

/** Shown before the link is in: both teams with empty pick slots, so the scene never looks bare. */
const EMPTY_DRAFT: LiveDraft = {
  title: "", host: "", guest: "", entries: [], next: 0, done: false, isMaps: false,
  turns: Array.from({ length: 20 }, (_, i) => ({ side: i % 2 ? "guest" : "host", action: i < 8 ? "ban" : "pick", hidden: false })),
};

function DraftColumn({ draft, side, right, name, color }: { draft: LiveDraft; side: "host" | "guest"; right: boolean; name: string; color: string }) {
  const mine = draft.entries.filter((e) => e.side === side);
  // a snipe/steal by this side removes one of the other side's picks
  const picks = mine.filter((e) => e.action === "pick" || e.action === "steal");
  const bans = mine.filter((e) => e.action === "ban" || e.action === "snipe");
  const turnsLeft = draft.turns.slice(draft.next).filter((t) => t.side === side && t.action === "pick").length;
  const bansLeft = draft.turns.slice(draft.next).filter((t) => t.side === side && (t.action === "ban" || t.action === "snipe")).length;
  const yourTurn = draft !== EMPTY_DRAFT && !draft.done && draft.turns[draft.next]?.side === side;
  return (
    <section className={`bc-dcol ${right ? "r" : "l"}${yourTurn ? " is-turn" : ""}`} style={{ ["--c" as any]: color }}>
      <div className="bc-dcol-name"><span className="bc-dcol-bar" />{name}</div>
      <div className="bc-dlabel">Picks</div>
      <div className="bc-dpicks">
        <AnimatePresence>
          {picks.map((e, i) => <DraftCard key={i + (e.option ?? "")} e={e} />)}
        </AnimatePresence>
        {Array.from({ length: turnsLeft }, (_, i) => <div key={"e" + i} className="bc-dcard is-empty" />)}
      </div>
      {bans.length + bansLeft > 0 && (
        <>
          <div className="bc-dlabel">Bans</div>
          <div className="bc-dbans">
            <AnimatePresence>
              {bans.map((e, i) => <DraftCard key={i + (e.option ?? "")} e={e} small />)}
            </AnimatePresence>
            {Array.from({ length: bansLeft }, (_, i) => <div key={"b" + i} className="bc-dcard is-empty is-ban-slot" />)}
          </div>
        </>
      )}
    </section>
  );
}

function DraftCard({ e, small }: { e: DraftEntry; small?: boolean }) {
  return (
    <motion.div className={`bc-dcard${small ? " is-ban" : ""}`} layout
      initial={{ opacity: 0, scale: 1.6, rotateY: 90 }} animate={{ opacity: 1, scale: 1, rotateY: 0 }} transition={{ type: "spring", stiffness: 220, damping: 18 }}>
      {findMap(e.name) ? <img src={mapIcon(findMap(e.name)!.slug)} alt="" /> : e.image ? <img src={e.image} alt="" /> : <span className="bc-dcard-q">?</span>}
      <span className="bc-dcard-name">{e.name}</span>
      {e.random && <span className="bc-dcard-tag">Random</span>}
      {e.action === "snipe" && <span className="bc-dcard-tag">Sniped</span>}
    </motion.div>
  );
}

function DraftStatus({ draft, nameOf, message }: { draft: LiveDraft; nameOf: (s: "host" | "guest") => string; message?: string }) {
  const t = draft.turns[draft.next];
  const verb = { pick: "picks", ban: "bans", snipe: "snipes", steal: "steals", other: "plays" } as const;
  return (
    <div className="bc-dstatus">
      <div className="bc-dstatus-now">
        {message ?? (draft.done ? "Draft complete" : t ? <><b>{nameOf(t.side as "host" | "guest")}</b> {verb[t.action]}{t.hidden ? " (hidden)" : ""}</> : "Starting…")}
      </div>
      {!message && (
        <div className="bc-dsteps">
          {draft.turns.map((x, i) => (
            <i key={i} className={`${x.side} ${x.action}${i < draft.next ? " done" : i === draft.next && !draft.done ? " now" : ""}`} />
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- break screen

export function BreakOverlay() {
  const { state } = useHubState();
  const teams = useTeamsOrPlaceholders();
  const series = useSeries() ?? [];
  const donors = useStreamDonors();
  const now = useNow(250);
  const next = nextSeries(series);
  const cd = state.countdown;
  const left = cd.endsAt ? Math.max(0, cd.endsAt - now) : null;
  const sides = next ? sidesOf(next, series, teams) : null;

  return (
    <Stage>
      <div className="bc-break">
        <div className="bc-scrim" />
        <header className="bc-brand">
          <img src="/brand/logo-icon-192.webp" alt="" />
          <div>
            <div className="bc-brand-title">League of Shaheens VI</div>
            <div className="bc-brand-sub">{cd.subtitle || "Short break · grab a chai"}</div>
          </div>
        </header>

        <section className="bc-panel bc-next">
          <Kicker>Up next</Kicker>
          {next && sides ? (
            <>
              <div className="bc-next-label">{next.stage === "group" ? `${STAGE_LABEL.group} · ${next.label}` : next.label} · Best of {next.best_of}</div>
              <div className="bc-next-teams">
                {sides.map((t, i) => (
                  <div key={i} className="bc-next-team" style={{ ["--c" as any]: t.color }}>
                    <span className="bc-next-bar" />
                    <span className="bc-next-crest"><TeamCrest name={t.name} /></span>
                    <span className="bc-next-name">{t.name}</span>
                    <span className="bc-next-players">{t.players.map((p) => p.name).join(" · ")}</span>
                  </div>
                ))}
                <img className="bc-next-vs" src="/brand/crossed-swords.webp" alt="vs" />
              </div>
            </>
          ) : (
            <div className="bc-next-label">{cd.title}</div>
          )}
          <div className={`bc-timer${left === null ? " is-sched" : ""}`}>
            {left !== null ? (left === 0 ? "Any moment now" : <><small>Starts in</small>{mmss(left)}</>) : next?.starts_at ? <><small>Scheduled</small>{lahoreTime(next.starts_at)}</> : null}
          </div>
        </section>

        <div className="bc-cam-tag"><span className="bc-live-dot" /> Live from {`GG Gaming Zone`}</div>

        <section className="bc-panel bc-mini">
          <MiniStandings rows={standings(series, teams.length)} teams={teams} />
        </section>

        <DonorTicker names={donors} />
      </div>
    </Stage>
  );
}

function MiniStandings({ rows, teams }: { rows: StandingRow[]; teams: PublishedTeam[] }) {
  return (
    <>
      <div className="bc-mini-head"><span>Standings</span><span>Pts</span><span>W–L</span></div>
      {rows.map((r, i) => (
        <motion.div key={r.team} layout className="bc-mini-row" style={{ ["--c" as any]: teams[r.team]?.color, height: Math.min(47, Math.floor(220 / rows.length)) }}>
          <span className="bc-mini-pos">{i + 1}</span>
          <span className="bc-mini-name"><i /><TeamCrest name={teams[r.team]?.name} className="bc-mini-crest" />{teams[r.team]?.name}</span>
          <span className="mono bc-mini-pts">{r.points}</span>
          <span className="mono">{r.wins}–{r.losses}</span>
        </motion.div>
      ))}
    </>
  );
}

function DonorTicker({ names }: { names: string[] }) {
  const items = names.length ? names : ["Every rupee in the Event fund goes to the venue, seats and equipment"];
  const line = items.join("   ◆   ");
  // longer lists scroll at the same speed: duration grows with the text
  const dur = Math.max(30, line.length * 0.28);
  return (
    <div className="bc-ticker">
      <span className="bc-ticker-tag">{names.length ? "Thank you, Event fund supporters" : "Event fund"}</span>
      <div className="bc-ticker-track">
        <span key={line} style={{ animationDuration: `${dur}s` }}>{line}   ◆   {line}   ◆   </span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- map pool

/**
 * The map pool: Arabia (admin pick) plus the eight drafted maps. During a map draft
 * on aoe2cm (the draft link set in the hub) bans and picks show live on the cards.
 */
export function MapPoolOverlay() {
  const { state } = useHubState();
  const s = state.scoreboard;
  const id = draftId(new URLSearchParams(location.search).get("draft") ?? state.draft.id);
  const { draft } = useAoeDraft(id);
  const left = state.draft.hostIsA ? "host" : "guest";
  const marks = new Map<string, { action: "pick" | "ban"; team: string; color: string }>();
  // ?demo shows a made-up ban and pick, to check the stamps without a live draft
  if (new URLSearchParams(location.search).has("demo")) {
    marks.set("hideout", { action: "ban", team: s.teamA, color: s.colorA });
    marks.set("black-forest", { action: "pick", team: s.teamB, color: s.colorB });
  }
  if (draft?.isMaps) {
    for (const e of draft.entries) {
      const m = findMap(e.name);
      if (!m) continue;
      const team = e.side === left ? s.teamA : s.teamB, color = e.side === left ? s.colorA : s.colorB;
      if (e.action === "ban" || e.action === "snipe") marks.set(m.slug, { action: "ban", team, color });
      else if (e.action === "pick" || e.action === "steal") marks.set(m.slug, { action: "pick", team, color });
    }
  }
  const admin = MAP_POOL[0];
  const drafted = MAP_POOL.slice(1);
  const card = (m: PoolMap, i: number) => {
    const mk = marks.get(m.slug);
    return (
      <motion.div key={m.slug} className={`bc-mp-card k-${m.kind}${mk ? ` is-${mk.action}` : ""}`} style={{ ["--c" as any]: mk?.color }}
        initial={{ opacity: 0, y: 40, scale: 0.94 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ delay: 0.5 + i * 0.08, type: "spring", stiffness: 120, damping: 16 }}>
        <span className="bc-mp-kind">{KIND_LABEL[m.kind]}</span>
        <img className="bc-mp-icon" src={mapIcon(m.slug)} alt="" />
        <div className="bc-mp-name">{m.name}</div>
        <div className="bc-mp-hook">{m.hook}</div>
        <AnimatePresence>
          {mk && (
            <motion.div key={mk.action} className="bc-mp-stamp" initial={{ opacity: 0, scale: 2.2, rotate: -18 }} animate={{ opacity: 1, scale: 1, rotate: -8 }} transition={{ type: "spring", stiffness: 260, damping: 15 }}>
              <b>{mk.action === "ban" ? "Banned" : "Picked"}</b><span>{mk.team}</span>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    );
  };
  return (
    <Stage>
      <div className="bc-mp">
        <div className="bc-scrim" />
        <header className="bc-st-head">
          <Kicker>{draft?.isMaps ? `Map draft · ${draft.done ? "done" : "live"}` : "League of Shaheens VI"}</Kicker>
          <h1 className="bc-st-title">The Map Pool</h1>
        </header>
        <Torch n={2} flip style={{ left: 300, top: 34, height: 200 }} />
        <Torch n={2} style={{ left: 1549, top: 34, height: 200 }} />
        <motion.section className="bc-mp-admin" initial={{ opacity: 0, x: -60 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.2, duration: 0.7 }}>
          <span className="bc-mp-kind">Admin pick</span>
          <img className="bc-mp-icon big" src={mapIcon(admin.slug)} alt="" />
          <div className="bc-mp-name big">{admin.name}</div>
          <div className="bc-mp-hook">{admin.hook}</div>
          <ul className="bc-mp-facts">{admin.facts.map((f) => <li key={f}>{f}</li>)}</ul>
        </motion.section>
        <section className="bc-mp-grid">{drafted.map(card)}</section>
        <div className="bc-mp-foot">The other maps are drafted on aoe2cm: bans first, then picks</div>
      </div>
    </Stage>
  );
}

// ---------------------------------------------------------------- standings & bracket

export function StandingsOverlay() {
  const { state } = useHubState();
  const teams = useTeamsOrPlaceholders();
  const series = useSeries() ?? [];
  const q = new URLSearchParams(location.search).get("view");
  const view = (q === "table" || q === "bracket" || q === "towers" || q === "coins" ? q : null) ?? state.show.standingsView;
  const demo = new URLSearchParams(location.search).has("demo");
  const rows = standings(series, teams.length);
  const group = series.filter((s) => s.stage === "group");
  const played = group.filter((s) => s.status === "done").length;

  return (
    <Stage>
      <div className="bc-st">
        <div className="bc-scrim" />
        <header className="bc-st-head">
          <Kicker>{view === "bracket" ? "Race to the Grand Final" : view === "coins" ? "Predictions & polls" : `Group stage · ${played} of ${group.length} played`}</Kicker>
          <h1 className="bc-st-title">{view === "bracket" ? "Road to the final" : view === "coins" ? "Indie Coin leaderboard" : "Standings"}</h1>
        </header>
        <Torch n={2} flip style={{ left: 300, top: 34, height: 200 }} />
        <Torch n={2} style={{ left: 1549, top: 34, height: 200 }} />
        <AnimatePresence mode="wait">
          <motion.div key={view} initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }} transition={{ duration: 0.45 }}>
            {view === "table" && <StandingsTable rows={rows} teams={teams} series={series} />}
            {view === "bracket" && <Bracket series={series} teams={teams} rows={rows} />}
            {view === "towers" && <Towers rows={rows} teams={teams} />}
            {view === "coins" && <CoinBoard demo={demo} />}
          </motion.div>
        </AnimatePresence>
      </div>
    </Stage>
  );
}

function StandingsTable({ rows, teams, series }: { rows: StandingRow[]; teams: PublishedTeam[]; series: Series[] }) {
  // last results per team, newest last
  const form = (t: number) =>
    series.filter((s) => s.stage === "group" && s.status === "done" && (s.team_a === t || s.team_b === t)).map((s) => (winnerOf(s) === t ? "W" : "L")).slice(-4);
  return (
    <div className="bc-panel bc-table">
      <div className="bc-tr bc-th"><span>#</span><span>Team</span><span>Played</span><span>W–L</span><span>Maps</span><span>Points</span><span>Form</span></div>
      {rows.map((r, i) => (
        <motion.div key={r.team} layout className={`bc-tr${i < FINALISTS ? " is-through" : ""}`} style={{ ["--c" as any]: teams[r.team]?.color }}
          initial={{ opacity: 0, x: -40 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 + i * 0.08 }}>
          <span className="bc-pos">{i + 1}</span>
          <span className="bc-tname"><i /><TeamCrest name={teams[r.team]?.name} className="bc-t-crest" />{teams[r.team]?.name}</span>
          <span className="mono">{r.played}</span>
          <span className="mono">{r.wins}–{r.losses}</span>
          <span className="mono">{r.gw}–{r.gl}</span>
          <span className="mono bc-w">{r.points}</span>
          <span className="bc-form">{form(r.team).map((f, j) => <b key={j} className={f}>{f}</b>)}</span>
        </motion.div>
      ))}
      <div className="bc-table-foot">Top {FINALISTS} go to the Grand Final · 2–0 win 3 pts, 2–1 win 2, 1–2 loss 1</div>
    </div>
  );
}

function Bracket({ series, teams, rows }: { series: Series[]; teams: PublishedTeam[]; rows: StandingRow[] }) {
  const semis = series.filter((s) => s.stage === "semi");
  const final = series.find((s) => s.stage === "final");
  const card = (s: Series) => {
    const sides = sidesOf(s, series, teams);
    const w = winnerOf({ ...s, team_a: sides[0].team, team_b: sides[1].team });
    return (
      <div className={`bc-bk-card${s.status === "live" ? " is-live" : ""}`}>
        <div className="bc-bk-label">{s.label}{s.status === "live" ? <span className="bc-live-dot" /> : s.starts_at && s.status === "upcoming" ? ` · ${lahoreTime(s.starts_at)}` : ""}</div>
        {sides.map((t, i) => (
          <div key={i} className={`bc-bk-team${w !== null && w === t.team ? " is-win" : w !== null ? " is-out" : ""}`} style={{ ["--c" as any]: t.color }}>
            <i /><span className="bc-bk-crest"><TeamCrest name={t.name} /></span><span>{t.name}</span><b className="mono">{s.status === "upcoming" ? "" : i ? s.score_b : s.score_a}</b>
          </div>
        ))}
      </div>
    );
  };
  // no semi-finals (round-robin straight to the final): the race for the two final spots
  if (!semis.length) {
    const group = series.filter((s) => s.stage === "group");
    const left = group.filter((s) => s.status !== "done").length;
    const second = rows[FINALISTS - 1]?.points ?? 0;
    return (
      <div className="bc-race">
        <div className="bc-panel bc-race-list">
          <div className="bc-bk-label">Race to the Grand Final · {left ? `${left} match${left === 1 ? "" : "es"} left` : "group stage done"}</div>
          {rows.map((r, i) => {
            const t = teams[r.team];
            const tag = i < FINALISTS ? (left ? "In a final spot" : "Finalist") : left ? (second - r.points ? `${second - r.points} pts behind` : "Level on points") : "Out";
            return (
              <div key={r.team} className={`bc-race-row${i < FINALISTS ? " is-in" : ""}`} style={{ ["--c" as any]: t?.color }}>
                <span className="bc-pos">{i + 1}</span>
                <TeamCrest name={t?.name} className="bc-race-crest" />
                <span className="bc-race-name">{t?.name}</span>
                <span className="bc-race-tag">{tag}</span>
                <b className="mono">{r.points}</b>
              </div>
            );
          })}
        </div>
        <div className="bc-bk-final">
          {final && card(final)}
          <img className="bc-bk-trophy" src="/brand/medal-gold.webp" alt="" />
        </div>
      </div>
    );
  }
  return (
    <div className="bc-bracket">
      <div className="bc-bk-col">{semis.map((s) => <div key={s.id}>{card(s)}</div>)}</div>
      <svg className="bc-bk-lines" viewBox="0 0 160 520" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 130 H80 V260 H160 M0 390 H80 V260" fill="none" stroke="currentColor" strokeWidth="3" />
      </svg>
      <div className="bc-bk-col bc-bk-final">
        {final && card(final)}
        <img className="bc-bk-trophy" src="/brand/medal-gold.webp" alt="" />
      </div>
    </div>
  );
}

function Towers({ rows, teams }: { rows: StandingRow[]; teams: PublishedTeam[] }) {
  // keep team order fixed (by team, not rank) so towers grow in place
  const ordered = [...rows].sort((a, b) => a.team - b.team);
  const data = useMemo(() => ordered.map((r) => ({ name: teams[r.team]?.name ?? "", color: teams[r.team]?.color ?? NEUTRAL, value: r.points + r.gw * 0.25 + 0.6 })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(ordered), teams]);
  const rank = (t: number) => rows.findIndex((r) => r.team === t) + 1;
  return (
    <div className="bc-towers">
      <Suspense fallback={null}><StandingsTowers teams={data} /></Suspense>
      <div className="bc-towers-labels" style={{ gridTemplateColumns: `repeat(${ordered.length}, 1fr)` }}>
        {ordered.map((r) => (
          <div key={r.team} className="bc-tw-label" style={{ ["--c" as any]: teams[r.team]?.color }}>
            <TeamCrest name={teams[r.team]?.name} className="bc-tw-crest" />
            <span className="bc-tw-rank">{ordinal(rank(r.team))}</span>
            <span className="bc-tw-name">{teams[r.team]?.name}</span>
            <span className="bc-tw-rec mono">{r.points} pts · {r.wins}–{r.losses}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- live poll

const DEMO_POLL: Poll = {
  id: "demo", kind: "predict", question: "Who wins this game?", options: ["Team A", "Team B"], status: "open", answer: null,
  counts: { 0: 31, 1: 19 }, pots: { 0: 4200, 1: 2650 }, created_at: "", closes_at: null,
};
const DEMO_BOARD: LeaderRow[] = ["Shaheen", "Saladin", "Tamerlane", "Bayinnaung", "Joan", "Babur", "Akbar", "Ranjit"].map((name, i) => (
  { rank: i + 1, name, avatar_url: null, coins: 3400 - i * 290, right_calls: 6 - (i % 4), is_me: false }));

/** Corner card with live vote bars, shown while the hub has a poll on stream. */
export function PollOverlay() {
  const { state } = useHubState();
  const polls = usePolls() ?? [];
  // ?demo=1 shows a made-up poll, to check the look in a normal browser
  const demo = new URLSearchParams(location.search).has("demo");
  const now = useNow(1000);
  // the crew's "on stream for N s": it leaves by itself (pollUntil), whoever has the dashboard open
  const shown = demo || !state.show.pollUntil || now < state.show.pollUntil;
  const p = demo ? DEMO_POLL : shown ? polls.find((x) => x.id === state.show.poll) : undefined;
  const open = !!p && pollOpen(p, now);
  const left = p ? pollLeft(p, now) : null;
  const [qr, setQr] = useState<string | null>(null);
  const url = `${location.origin}/spectator#${p?.kind === "predict" ? "predict" : "polls"}`;
  useEffect(() => {
    QRCode.toDataURL(url, { margin: 1, width: 220, color: { dark: "#1a110b", light: "#f8f3e9" } }).then(setQr).catch(() => setQr(null));
  }, [url]);
  const total = p ? pollTotal(p) : 0;
  const predict = p?.kind === "predict";
  const coins = p && predict ? pot(p) : null;
  const winners = usePollWinners(demo ? null : p);
  const settled = !!p && p.answer !== null;
  return (
    <Stage>
      <AnimatePresence>
        {p && (
          <motion.div key={p.id} className={`bc-poll${settled ? " is-settled" : ""}`} initial={{ opacity: 0, x: 80 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 80 }} transition={{ type: "spring", stiffness: 160, damping: 20 }}>
            <div className="bc-poll-kind">{predict ? "Prediction" : "Poll"} · {settled ? "Result" : open ? (predict ? "Stake your coins" : "Vote now") : "Locked in"}{open && left !== null && <span className="bc-poll-left mono"> · closes in {mmss(left * 1000)}</span>}</div>
            <div className="bc-poll-q">{p.question}</div>
            {p.options.map((o, i) => {
              const n = p.counts?.[i] ?? 0;
              const pct = total ? Math.round((n / total) * 100) : 0;
              return (
                <div key={i} className={`bc-poll-opt${p.answer === i ? " is-answer" : p.answer !== null ? " is-dim" : ""}`}>
                  <motion.span className="bc-poll-fill" animate={{ width: `${pct}%` }} transition={{ type: "spring", stiffness: 80, damping: 18 }} />
                  <span className="bc-poll-o">{o}</span>
                  {predict && !settled && <span className="bc-poll-odds mono">{oddsLabel(oddsFor(p, i))}</span>}
                  <span className="bc-poll-pct mono">{pct}%</span>
                </div>
              );
            })}
            {coins && (
              <div className="bc-poll-pot">
                <img src="/brand/coin-96.webp" alt="" />
                <span><b className="mono">{coinFmt(coins.total)}</b> Indie Coins in the pot</span>
              </div>
            )}
            {settled && predict && (
              <div className="bc-poll-winners">
                <div className="bc-poll-kind">{winners.length ? "Biggest winners" : "Nobody called it"}</div>
                {winners.slice(0, 3).map((w, i) => (
                  <motion.div key={w.name + i} className="bc-poll-win" initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.3 + i * 0.12 }}>
                    <Avatar url={w.avatar_url} name={w.name} size={34} />
                    <span className="bc-poll-o">{w.name}</span>
                    <b className="mono">+{coinFmt(w.payout)}</b>
                  </motion.div>
                ))}
              </div>
            )}
            <div className="bc-poll-foot">
              {open && qr && <img src={qr} alt="" />}
              <span>{total} vote{total === 1 ? "" : "s"}{open ? <><br />Scan or open <b>{location.host}/spectator</b></> : null}</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </Stage>
  );
}

// ---------------------------------------------------------------- Indie Coin leaderboard (results screen)

/** Top Indie Coin holders and the last settled prediction. A view of the Standings scene. */
function CoinBoard({ demo }: { demo?: boolean }) {
  const live = useLeaderboard(8);
  const polls = usePolls() ?? [];
  const rows = demo ? DEMO_BOARD : live ?? [];
  const last = demo ? null : lastSettled(polls);
  const winners = usePollWinners(last, 3);
  if (!rows.length) return (
    <div className="bc-panel bc-coins bc-coins-empty">
      <img src="/brand/coin-96.webp" alt="" />
      <b>The race hasn’t started</b>
      <span>Vote and predict at <span className="gold-text">{location.host}/spectator</span> to get on the board</span>
    </div>
  );
  return (
    <div className="bc-coins-wrap">
      <div className="bc-panel bc-coins">
        {rows.map((r, i) => (
          <motion.div key={r.name + i} className={`bc-coin-row${r.rank <= 3 ? ` m${r.rank}` : ""}`} initial={{ opacity: 0, x: -40 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 + i * 0.07 }}>
            <span className="bc-pos">{r.rank}</span>
            <Avatar url={r.avatar_url} name={r.name} size={52} />
            <span className="bc-coin-name">{r.name}</span>
            <span className="bc-coin-calls">{r.right_calls ? `${r.right_calls} right call${r.right_calls === 1 ? "" : "s"}` : ""}</span>
            <span className="bc-coin-n mono"><img src="/brand/coin-96.webp" alt="" />{coinFmt(r.coins)}</span>
          </motion.div>
        ))}
      </div>
      {last && (
        <motion.div className="bc-panel bc-coins-last" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.8 }}>
          <div className="bc-poll-kind">Last prediction</div>
          <div className="bc-coins-q">{last.question}</div>
          <div className="bc-coins-a">✓ {last.options[last.answer!]}</div>
          <div className="bc-coins-pot mono">{coinFmt(pot(last).total)} coins in the pot</div>
          {winners.map((w, i) => (
            <div key={w.name + i} className="bc-poll-win"><Avatar url={w.avatar_url} name={w.name} size={34} /><span className="bc-poll-o">{w.name}</span><b className="mono">+{coinFmt(w.payout)}</b></div>
          ))}
        </motion.div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- champions

export function ChampionsOverlay() {
  const { state } = useHubState();
  const teams = useTeamsOrPlaceholders();
  const series = useSeries() ?? [];
  const key = usePlayKey(state.show.trophyKey);
  const gf = series.find((s) => s.stage === "final");
  const gfWinner = gf ? winnerOf({ ...gf, team_a: sideTeam(gf, "a", series, teams.length), team_b: sideTeam(gf, "b", series, teams.length) }) : null;
  const idx = state.show.champion ?? gfWinner;
  // ?team=Lahore previews a champion
  const pick = new URLSearchParams(location.search).get("team")?.toLowerCase();
  const preview = pick ? teams.find((t) => t.name.toLowerCase().includes(pick)) : undefined;
  const team = preview ?? (idx !== null ? teams[idx] : null);
  return (
    <Stage solid>
      <LahoreStage />
      <div className="bc-scrim" />
      <div className="bc-champ-stage" key={key}>
        <motion.div className="bc-rays" initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.6, duration: 1.6 }} />
        <motion.img className="bc-arch" src="/brand/lahore/arch.webp" alt="" initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 1.2 }} />
        <motion.img className="bc-trophy" src="/brand/trophy.svg" alt=""
          initial={{ opacity: 0, y: 260, scale: 0.7 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ delay: 0.3, type: "spring", stiffness: 60, damping: 13 }} />
        {team && teamLogo(team.name) && [0, 1].map((i) => (
          <motion.img key={"crest" + i} className={`bc-champ-crest ${i ? "r" : "l"}`} src={teamLogo(team.name)!} alt=""
            initial={{ opacity: 0, scale: 0.6, y: 40 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={{ delay: 2.6 + i * 0.15, type: "spring", stiffness: 90, damping: 12 }} />
        ))}
        {Array.from({ length: 6 }, (_, i) => (
          <motion.img key={i} className="bc-feather" src={`/brand/feather-${i + 1}.svg`} alt=""
            style={{ left: 720 + i * 90 }}
            initial={{ opacity: 0, y: -120, rotate: 0 }} animate={{ opacity: [0, 1, 1, 0], y: 900, rotate: (i % 2 ? 1 : -1) * 240, x: (i % 2 ? 1 : -1) * 160 }}
            transition={{ delay: 1.6 + i * 0.25, duration: 6, ease: "easeIn" }} />
        ))}
      </div>
      <div className="bc-champ" key={"t" + key}>
        <motion.div initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.8, duration: 0.8 }}>
          <Kicker>Champions of League of Shaheens VI</Kicker>
        </motion.div>
        <motion.div className="bc-champ-name gold-text" initial={{ opacity: 0, scale: 0.8, letterSpacing: "0.4em" }} animate={{ opacity: 1, scale: 1, letterSpacing: "0.06em" }} transition={{ delay: 2.2, duration: 1.2, ease: [0.2, 0.8, 0.2, 1] }}>
          {team?.name ?? "Champions"}
        </motion.div>
        {team && team.players.length > 0 && (
          <motion.div className="bc-champ-players" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 3.2, duration: 0.8 }}>
            {team.players.map((p) => p.name).join("  ·  ")}
          </motion.div>
        )}
      </div>
    </Stage>
  );
}
