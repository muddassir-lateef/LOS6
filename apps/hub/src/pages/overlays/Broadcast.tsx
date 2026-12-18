// Broadcast scenes beyond the basics: versus intro, civ draft, break screen,
// standings/bracket, live poll, champions reveal and the 3D backdrop.
// The three.js parts load lazily from ./three so the plain overlays stay light.

import { CrowdBoard, ExpectBoard } from "./ScoutBoards";
import { FlBoard, FlJoin, FlPicked, FlPrices, FlScorers } from "./FantasyBoards";
import { CoCalls, CoHow, CoPot } from "./CoinBoards";
import { ScHow, ScSkills, ScTeams } from "./ScoutViews";
import { SHOW_BASE, useShowTeams } from "../../lib/showTeams";
import { mvpTally } from "../../lib/votes";
import { eventDay } from "../../lib/event";
import { predictorLine, useDayPredictors } from "../../lib/predictors";
import { clockState, recordedGames, useSeriesClock } from "../../lib/seriesClock";
import { photoUrl, usePhotos } from "../../lib/photos";
import { AnimatePresence, motion } from "motion/react";
import QRCode from "qrcode";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Crown } from "lucide-react";
import { draftId, game1Map, type DraftAction, type DraftEntry, type LiveDraft } from "../../lib/draft";
import { mapPoolStat, useMapPoolStats, useStats, winRate, type MapPoolStat, type MapPoolStats, type Stats, minutes } from "../../lib/stats";
import { played, tally, useSeriesDraftPair, useSeriesGames, type GameCiv, type PlayedCiv, type PlayedMap, type SeriesGame } from "../../lib/seriesGames";
import { ADMIN_MAP, adminMap, CIVS, civEmblem, civPicks, civPortrait, cmPreset, draftMaps } from "../../lib/cmPresets";
import { currentSeries, headToHead, lahoreTime, nextSeries, pollLeft, pollOpen, pollTotal, sideTeam, STAGE_LABEL, standings, usePolls, useSeries, useStreamDonors, useTeamsOrPlaceholders, winnerOf, FINALISTS, type Poll, type Series, type StandingRow, teamAt, teamSize } from "../../lib/series";
import { usePublishedTeams, type PublishedTeam } from "../../lib/publishedTeams";
import { photoByName } from "../../lib/people";
import { useFace } from "../../lib/faces";
import { TeamCrest, teamLogo } from "../../lib/teamLogos";
import { findMap, KIND_LABEL, MAP_POOL, mapIcon, mapPic, type PoolMap } from "../../lib/maps";
import { useHubState, type HubState } from "../../lib/state";
import { featureOn } from "../../lib/features";
import { coinFmt, lastSettled, oddsFor, oddsLabel, pot, useLeaderboard, usePollWinners, type LeaderRow } from "../../lib/coins";
import { LahoreStage, sceneParam, Torch } from "./Lahore";
import { BrandStage, FitText, Stage } from "./Overlays";
import { teamVideo, useLook, V2, VideoBg } from "./Look";
import { useCasterWinners, useCoinChampion } from "../../lib/casterVote";
import "./broadcast.css";
import { IndyCoin } from "../../components/IndyCoin";
import { PUBLIC_SITE, PUBLIC_SITE_HOST } from "../../lib/site";
import { RoadBoard, useRoad } from "./RoadBoard";
import { comingUp, type Coming } from "../../lib/flowTime";
import { pkTime, usePublicPlan } from "../../lib/runOfShow";
import { h2hSet, HeadToHeadBoard } from "./HeadToHeadBoard";
import { CrowdSkills, CrowdTag, VsTeamRadar } from "./ScoutViz";
import { useRoastInput } from "../../lib/roastInput";
import { ChangedBoard, DraftBoard, GridBoard, PlayersBoard, profileTeam, RaceBoard, RecordsBoard, ScenariosBoard, TeamBoard, TodayBoard, useTodayTitle } from "./StandingsBoards";
import { cycleView, isStandingsView, sceneOfView, VIEW_KEYS, viewInfo, type StandingsView, type ViewScene } from "../../lib/standingsViews";
import { serverNow } from "../../lib/serverTime";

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
    const team = teamAt(teams, t);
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

/**
 * A player's cut-out photo (standing, no circle) when it's passed; else their uploaded photo in a round
 * badge (anyone with one, by their Discord picture or name), else the round Discord picture or first letter.
 */
function Avatar({ url, name, size = 64, photo }: { url: string | null; name: string; size?: number; photo?: string | null }) {
  const [bad, setBad] = useState<string | null>(null);
  const face = useFace({ url, name });
  if (photo && bad !== photo) return <img className="bc-cut" src={photo} alt="" style={{ height: Math.round(size * 1.45) }} onError={() => setBad(photo)} />;
  if (face && bad !== face) return <img className="bc-avatar bc-avatar-photo" src={face} alt="" width={size} height={size} onError={() => setBad(face)} />;
  return url && bad !== url
    ? <img className="bc-avatar" src={url} alt="" width={size} height={size} onError={() => setBad(url)} />
    : <span className="bc-avatar bc-avatar-x" style={{ width: size, height: size, fontSize: size * 0.42 }}>{name.slice(0, 1).toUpperCase()}</span>;
}

// ---------------------------------------------------------------- 3D backdrop

/**
 * Shared background under the break, standings and draft scenes. Plays the video
 * clips listed in /brand/backdrop/clips.json one after another with a slow
 * crossfade; with no clips it cycles through the Lahore scenes (?scene= pins one).
 */
export function Backdrop3DOverlay() {
  const { state } = useHubState();
  const look = useLook(state);
  const [clips, setClips] = useState<string[] | null>(null);
  useEffect(() => {
    fetch("/brand/backdrop/clips.json", { cache: "no-store" })
      .then((r) => r.json())
      .then((list: unknown) => setClips(Array.isArray(list) ? list.filter((x): x is string => typeof x === "string").map((f) => `/brand/backdrop/${f}`) : []))
      .catch(() => setClips([]));
  }, []);
  return (
    <Stage solid>
      {clips?.length ? <ClipLoop clips={clips} />
        : look === "v2" ? <><ClipLoop clips={V2_BACKDROP} /><VideoBg dim={0.35} /></>
        : <LahoreStage scene={sceneParam("cycle")} />}
    </Stage>
  );
}

/** v2: the shared backdrop (Draft, Break, Standings, Map Pool) cycles these. */
const V2_BACKDROP = [V2.stone, V2.hall, V2.teams, V2.beams];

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
  const showTeams = useShowTeams();
  const series = useSeries() ?? [];
  const key = usePlayKey(state.show.introKey);
  const live = currentSeries(series);
  // ?a=…&b=… previews a matchup without touching the live scoreboard
  const q = new URLSearchParams(location.search);
  const nameA = q.get("a") ?? s.teamA, nameB = q.get("b") ?? s.teamB;
  // a tournament team (0-5), or a show match team (100, 101: lib/showTeams.ts)
  const find = (name: string) => { const i = findTeam(teams, name); if (i >= 0) return i; const k = findTeam(showTeams, name); return k >= 0 ? SHOW_BASE + k : -1; };
  const ia = find(nameA), ib = find(nameB);
  const rows = standings(series, teams.length);
  const rec = (i: number) => {
    const at = rows.findIndex((r) => r.team === i);
    const r = rows[at];
    return r && r.played ? `${r.points} pts · ${r.wins}–${r.losses} · ${ordinal(at + 1)}` : null;
  };
  const h2h = ia >= 0 && ib >= 0 ? headToHead(series, ia, ib, teams.length) : { a: 0, b: 0 };
  const side = (name: string, color: string, i: number) => ({ name, color, players: teamAt(teams, i >= 0 ? i : null)?.players ?? [], record: i >= 0 && i < SHOW_BASE ? rec(i) : null });
  const A = side(teamAt(teams, ia >= 0 ? ia : null)?.name ?? nameA, ia >= 0 && q.has("a") ? teamAt(teams, ia)!.color : s.colorA, ia);
  const B = side(teamAt(teams, ib >= 0 ? ib : null)?.name ?? nameB, ib >= 0 && q.has("b") ? teamAt(teams, ib)!.color : s.colorB, ib);
  const stage = live ? `${live.stage === "group" ? `${STAGE_LABEL.group} · ${live.label}` : live.label}` : s.title;
  // The next game, if the crew has set it up in the game log (map and civs, no winner yet).
  const logged = useSeriesGames(live?.id ?? null);
  const setup = (logged ?? []).filter((g) => g.series_id === live?.id && !g.winner && g.civs.length).sort((x, y) => x.game - y.game)[0] ?? null;
  const civOf = (player: string) => setup?.civs.find((c) => c.player && c.player.trim().toLowerCase() === player.trim().toLowerCase()) ?? null;
  const kicker = [stage?.trim(), setup ? `Game ${setup.game}${setup.map ? ` · ${setup.map}` : ""}` : `Best of ${s.bestOf}`].filter(Boolean).join(" · ");

  const scout = useRoastInput(); // the crowd's ratings under the names
  // v2: the split screen, each team in its own world
  if (useLook(state) === "v2") return <VersusSplit sides={[A, B]} kicker={kicker} h2h={h2h} civOf={civOf} playKey={key} />;

  return (
    <Stage solid>
      {useLook(state) === "v2" ? <VideoBg src={V2.hall} dim={0.3} /> : <BrandStage corners={false} />}
      <Suspense fallback={null}><VersusBanners colorA={A.color} colorB={B.color} logoA={teamLogo(A.name)} logoB={teamLogo(B.name)} playKey={key} /></Suspense>
      <div className="bc-vs" key={key}>
        <motion.div className="bc-vs-kicker" initial={{ opacity: 0, y: -30 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2, duration: 0.6 }}>
          <Kicker>{kicker}</Kicker>
        </motion.div>
        {[A, B].map((t, i) => (
          <motion.div key={i} className={`bc-vs-team ${i ? "b" : "a"}`} style={{ ["--c" as any]: t.color }}
            initial={{ opacity: 0, x: i ? 160 : -160 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.9 + i * 0.15, type: "spring", stiffness: 140, damping: 18 }}>
            {/* a long name gets smaller to stay between the banners */}
            <FitText text={t.name} className="bc-vs-name" max={84} min={40} />
            {t.record && <div className="bc-vs-rec">{t.record}</div>}
            <CrowdTag x={scout} team={t.name} />
            {t.players.length > 0 && (
              <div className="bc-vs-players">
                {t.players.map((p, j) => {
                  const c = civOf(p.name);
                  return (
                    <motion.div key={p.user_id} className={`bc-vs-player${c ? " has-civ" : ""}`} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.5 + i * 0.2 + j * 0.08 }}>
                      <span className="bc-vs-ava">
                        <Avatar url={p.avatar} photo={p.photo} name={p.name} size={118} />
                        {c && <img className="bc-vs-civ" src={civEmblem(c.civ)} alt="" />}
                      </span>
                      <span>{p.name}</span>
                      <CrowdSkills x={scout} name={p.name} />
                      {c && <small className="bc-vs-civname"><b>{c.civ}</b>{c.position ? (c.position === "pocket" ? "Pocket" : "Flank") : ""}</small>}
                    </motion.div>
                  );
                })}
              </div>
            )}
          </motion.div>
        ))}
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.4, duration: 0.8 }}>
          <Torch n={3} style={{ left: 644, top: 448, height: 180 }} />
          <Torch n={3} flip style={{ left: 1209, top: 448, height: 180 }} />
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

type VsSide = { name: string; color: string; players: PublishedTeam["players"]; record: string | null };

/**
 * Versus, v2 look: a split screen. Each team on its own side over its own world (its banner video,
 * /brand/v2/team-<city>.webm), the two blending into each other across a glowing diagonal seam, and
 * a big typeset VS where they meet. Same data as the v1 screen.
 */
function VersusSplit({ sides, kicker, h2h, civOf, playKey }: {
  sides: [VsSide, VsSide]; kicker: string; h2h: { a: number; b: number }; civOf: (p: string) => GameCiv | null; playKey: number;
}) {
  const scout = useRoastInput(); // the crowd's ratings under the names
  return (
    <Stage solid>
      <div className="vx" key={playKey}>
        {sides.map((t, i) => {
          const video = teamVideo(t.name);
          return (
            <motion.div key={"bg" + i} className={`vx-bg ${i ? "b" : "a"}`} style={{ ["--c" as any]: t.color }}
              initial={{ opacity: 0, x: i ? 120 : -120 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 1.1, ease: [0.2, 0.8, 0.2, 1] }}>
              {video ? <VideoBg src={video} dim={0.25} /> : <VideoBg src={V2.hall} dim={0.3} />}
              <div className="vx-tint" />
            </motion.div>
          );
        })}
        <div className="vx-shade" />
        <motion.div className="vx-seam" initial={{ scaleY: 0, opacity: 0 }} animate={{ scaleY: 1, opacity: 1 }} transition={{ delay: 0.5, duration: 0.7, ease: "easeOut" }} />
        <motion.div className="vx-kicker" initial={{ opacity: 0, y: -24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3, duration: 0.6 }}>
          <Kicker>{kicker}</Kicker>
        </motion.div>
        {sides.map((t, i) => (
          <motion.div key={i} className={`vx-team ${i ? "b" : "a"}`} style={{ ["--c" as any]: t.color }}
            initial={{ opacity: 0, x: i ? 80 : -80 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.8 + i * 0.12, type: "spring", stiffness: 120, damping: 18 }}>
            {/* the big crest is on the banner behind; the small one only for a team without its own world */}
            {!teamVideo(t.name) && <TeamCrest name={t.name} className="vx-crest" />}
            <FitText text={t.name} className="vx-name" max={78} min={40} />
            {t.record && <div className="vx-rec">{t.record}</div>}
            <CrowdTag x={scout} team={t.name} />
            <VsTeamRadar x={scout} team={t.name} color={t.color} side={i ? "b" : "a"} />
            {t.players.length > 0 && (
              <div className="vx-players">
                {t.players.map((p, j) => {
                  const c = civOf(p.name);
                  return (
                    <motion.div key={p.user_id} className="vx-player" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.6 + i * 0.2 + j * 0.08 }}>
                      <span className="vx-ava"><Avatar url={p.avatar} photo={p.photo} name={p.name} size={128} />{c && <img className="vx-civ" src={civEmblem(c.civ)} alt="" />}</span>
                      <span className="vx-pname">{p.name}</span>
                      <CrowdSkills x={scout} name={p.name} />
                      {c && <small className="vx-civname"><b>{c.civ}</b>{c.position ? (c.position === "pocket" ? " · Pocket" : " · Flank") : ""}</small>}
                    </motion.div>
                  );
                })}
              </div>
            )}
          </motion.div>
        ))}
        <motion.div className="vx-vs gold-text" initial={{ opacity: 0, scale: 2.6 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 1.2, type: "spring", stiffness: 260, damping: 16 }}>VS</motion.div>
        {(h2h.a > 0 || h2h.b > 0) && (
          <motion.div className="vx-h2h" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 2.4 }}>Head to head <b>{h2h.a} – {h2h.b}</b></motion.div>
        )}
      </div>
    </Stage>
  );
}

// ---------------------------------------------------------------- line-up

const DEMO_LINEUP: GameCiv[] = [
  { side: "a", civ: "Franks", player: "Shaheen", position: "flank" }, { side: "a", civ: "Britons", player: "Saladin", position: "pocket" }, { side: "a", civ: "Mongols", player: "Babur", position: "flank" },
  { side: "b", civ: "Huns", player: "Tamerlane", position: "flank" }, { side: "b", civ: "Aztecs", player: "Akbar", position: "pocket" }, { side: "b", civ: "Mayans", player: "Ranjit", position: "flank" },
];
// ?demo=4: the show match (4v4, two pockets a team)
const DEMO_LINEUP_4: GameCiv[] = [
  ...DEMO_LINEUP.filter((c) => c.side === "a"), { side: "a", civ: "Persians", player: "Razia", position: "pocket" },
  ...DEMO_LINEUP.filter((c) => c.side === "b"), { side: "b", civ: "Byzantines", player: "Chand Bibi", position: "pocket" },
];

/**
 * The Line-up scene: before a game, both teams' civs with who plays each one, flank or pocket,
 * and how that player has done on that civ (and overall) in LOS6. From the game's setup in the
 * game log (Record game N, saved without a winner) or, once played, its record. Open layout over
 * the backdrop. ?demo shows made-up players.
 */
export function LineupOverlay() {
  const { state } = useHubState();
  const s = state.scoreboard;
  const series = useSeries() ?? [];
  const teams = useTeamsOrPlaceholders();
  const stats = useStats();
  const live = currentSeries(series);
  const logged = useSeriesGames(live?.id ?? null) ?? [];
  const clock = useSeriesClock(live?.id ?? null);
  const demoArg = new URLSearchParams(location.search).get("demo");
  const demo = demoArg !== null;
  const mine = logged.filter((g) => g.series_id === live?.id);
  const st = clockState(clock, live, recordedGames(mine, live?.id));
  // the game running, else one that ended but isn't recorded, else the next one
  const n = st.running?.game ?? (st.last && !mine.some((g) => g.game === st.last!.game && g.winner) ? st.last.game : st.next);
  const row = mine.find((g) => g.game === n) ?? null;
  const civs = demo ? (demoArg === "4" ? DEMO_LINEUP_4 : DEMO_LINEUP) : row?.civs ?? [];
  const ta = live ? sideTeam(live, "a", series, teams.length) : null, tb = live ? sideTeam(live, "b", series, teams.length) : null;
  const team = (side: "a" | "b") => {
    const i = side === "a" ? ta : tb;
    const fallback = side === "a" ? s.teamA : s.teamB;
    return { name: teamAt(teams, i)?.name ?? fallback, color: side === "a" ? s.colorA : s.colorB };
  };
  const rec = (player?: string | null, civ?: string) => {
    const p = player ? stats?.players.find((x) => x.player.toLowerCase() === player.toLowerCase()) : null;
    const c = p?.civs.find((x) => x.civ === civ);
    return { civ: c ? `${c.wins}–${c.games - c.wins} on ${civ}` : `First time on ${civ}`, all: p ? `${p.wins}–${p.games - p.wins} in LOS6` : null };
  };
  // flanks either side of the pocket(s): flank, pocket, flank (3v3) or flank, pocket, pocket, flank (4v4)
  const order = (side: "a" | "b") => {
    const l = civs.filter((c) => c.side === side);
    const pocket = l.filter((c) => c.position === "pocket"), rest = l.filter((c) => c.position !== "pocket");
    return rest.length === 2 && pocket.length >= 1 ? [rest[0], ...pocket, rest[1]] : l;
  };
  const map = demo ? "Arabia" : row?.map;
  const kicker = `${live ? live.label : s.title} · Game ${n}${map ? ` · ${map}` : ""}`;
  // one player: their cut-out (fading out at the bottom) or picture, the civ's emblem in front of it,
  // name with flank/pocket, the civ, and their record on it
  const playerRow = (c: GameCiv, j: number, k: number) => {
    const r = rec(c.player, c.civ);
    const photo = photoByName(teams, c.player);
    return (
      <motion.div key={c.civ + j} className="bc-lu-row" initial={{ opacity: 0, x: k ? 60 : -60 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.5 + j * 0.15 + k * 0.1, type: "spring", stiffness: 150, damping: 20 }}>
        <span className="bc-lu-art">
          {photo ? <img className="bc-lu-face" src={photo} alt="" /> : <span className="bc-lu-ava">{(c.player || "?").slice(0, 1).toUpperCase()}</span>}
          <img className="bc-lu-emblem" src={civEmblem(c.civ)} alt="" />
        </span>
        <div className="bc-lu-info">
          <div className="bc-lu-player"><FitText text={c.player || "TBD"} className="bc-lu-pname" max={44} min={26} />{c.position && <span className="bc-lu-pos">{c.position === "pocket" ? "Pocket" : "Flank"}</span>}</div>
          <div className="bc-lu-civname">{c.civ}</div>
          <div className="bc-lu-rec">{r.civ}{r.all ? ` · ${r.all}` : ""}</div>
        </div>
      </motion.div>
    );
  };
  const empty = <motion.div className="bc-lu-empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>The line-up for game {n} isn’t set yet</motion.div>;

  // v2: the split screen, like the Versus: each team over its own world, the map where they meet
  if (useLook(state) === "v2") {
    const fm = map ? findMap(map) : undefined;
    return (
      <Stage solid>
        <div className="vx" key={`${live?.id}-${n}`}>
          {(["a", "b"] as const).map((side, i) => {
            const t = team(side);
            const video = teamVideo(t.name);
            return (
              <motion.div key={"bg" + i} className={`vx-bg ${side}`} style={{ ["--c" as any]: t.color }}
                initial={{ opacity: 0, x: i ? 120 : -120 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 1.1, ease: [0.2, 0.8, 0.2, 1] }}>
                <VideoBg src={video ?? V2.hall} dim={0.45} />
                <div className="vx-tint" />
              </motion.div>
            );
          })}
          <div className="vx-shade lx-shade" />
          <motion.div className="vx-seam" initial={{ scaleY: 0, opacity: 0 }} animate={{ scaleY: 1, opacity: 1 }} transition={{ delay: 0.4, duration: 0.7, ease: "easeOut" }} />
          <motion.div className="vx-kicker" initial={{ opacity: 0, y: -24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2, duration: 0.6 }}>
            <Kicker>{kicker}</Kicker>
          </motion.div>
          {civs.length === 0 ? empty : (["a", "b"] as const).map((side, k) => {
            const t = team(side);
            return (
              <div key={side} className={`lx-team ${side}${order(side).length > 3 ? " n4" : ""}`} style={{ ["--c" as any]: t.color }}>
                <motion.div initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 + k * 0.1 }}>
                  <FitText text={t.name} className="lx-name" max={60} min={34} />
                </motion.div>
                {order(side).map((c, j) => playerRow(c, j, k))}
              </div>
            );
          })}
          {civs.length > 0 && (
            <motion.div className="lx-map" initial={{ opacity: 0, scale: 0.7 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 1, type: "spring", stiffness: 200, damping: 16 }}>
              {fm && <img src={mapIcon(fm.slug)} alt="" />}
              <span className="lx-game">Game {n}</span>
              {map && <b className="gold-text">{map}</b>}
            </motion.div>
          )}
        </div>
      </Stage>
    );
  }

  return (
    <Stage solid>
      <BrandStage corners={false} />
      <div className="bc-lu" key={`${live?.id}-${n}`}>
        <motion.div className="bc-lu-kicker" initial={{ opacity: 0, y: -24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
          <Kicker>{kicker}</Kicker>
        </motion.div>
        {civs.length === 0 ? empty : (["a", "b"] as const).map((side, k) => {
          const t = team(side);
          return (
            <div key={side} className={`bc-lu-team ${side}`} style={{ ["--c" as any]: t.color }}>
              <motion.div className="bc-lu-name" initial={{ opacity: 0, x: k ? 80 : -80 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.2, type: "spring", stiffness: 140, damping: 18 }}>
                <TeamCrest name={t.name} className="bc-lu-crest" />{t.name}
              </motion.div>
              {order(side).map((c, j) => playerRow(c, j, k))}
            </div>
          );
        })}
      </div>
    </Stage>
  );
}

const ordinal = (n: number) => {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${n}${teen ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th"}`;
};

// ---------------------------------------------------------------- draft (maps and civs)

/**
 * The Draft scene: the series' map draft and civ draft together, for both teams, around
 * the casters' camera (x 700-1220, y 150-442). Open layout over the backdrop: no boxes.
 * Maps and civs already used in a game (the crew's game log) are marked as played.
 * The centre shows whose turn it is in the draft that's running, and the games so far.
 * ?draft=<link or id> shows a draft set by hand; ?demo plays a made-up set
 * (add &step=N to hold one moment, &bo=5 or &size=4 for the final or the 4v4 show match).
 * The civ draft has a pick per player per game (3v3 Bo3: 9 a team, Bo5: 15, 4v4 Bo3: 12).
 */
export function DraftOverlay() {
  const { state } = useHubState();
  const s = state.scoreboard;
  const q = new URLSearchParams(location.search);
  const series = useSeries() ?? [];
  const live = currentSeries(series);
  const demoBo = Number(q.get("bo")) || 3, demoSize = Number(q.get("size")) || 3;
  const demo = useDemoSet(q.has("demo"), q.get("step"), demoBo, demoSize);
  const pair = useSeriesDraftPair(demo ? null : live?.id ?? null, demo ? "" : draftId(q.get("draft") ?? ""));
  const allGames = useSeriesGames();
  const maps = demo ? demo.maps : pair.maps;
  const civs = demo ? demo.civs : pair.civs;
  const games = demo ? demo.games : (allGames ?? []).filter((g) => g.series_id === live?.id);
  const bestOf = demo ? demoBo : live?.best_of ?? 3;
  const size = demo ? demoSize : teamSize(live ?? undefined);
  // ?demo&a=…&b=… tries long team names
  const names = { a: demo ? q.get("a") || "Falcons" : s.teamA, b: demo ? q.get("b") || "Lions" : s.teamB };
  const playedIn = played(games);
  // the draft being played right now: maps first, then civs
  const active = maps && !maps.done ? maps : civs && !civs.done ? civs : null;
  const message = maps || civs ? undefined : pair.loading ? "Loading the draft…" : pair.error ?? "The draft starts soon";

  return (
    <Stage>
      <div className="bc-draft">
        <div className="bc-scrim" />
        <header className="bc-draft-head">
          <Kicker>Draft{live ? ` · ${live.label}` : ""} · Bo{bestOf}</Kicker>
          <p className="bc-draft-sub">{adminMap(size) ? `${ADMIN_MAP} is game 1` : "Game 1 is drawn from the last two maps"} · civ bans and picks are global, no mirrors</p>
        </header>
        <div className="bc-dcam" aria-hidden />
        {(["a", "b"] as const).map((side) => (
          <DraftSide key={side} side={side} name={names[side]} maps={maps} civs={civs} bestOf={bestOf} size={size} active={active}
            playedIn={playedIn} winnerName={(w) => names[w]} />
        ))}
        <DraftCentre active={active} maps={maps} civs={civs} games={games} bestOf={bestOf} names={names} message={message} admin={adminMap(size)} />
      </div>
    </Stage>
  );
}

const sideOf = (side: "host" | "guest"): "a" | "b" => (side === "host" ? "a" : "b"); // the draft's host is Team A

/** Art for a drafted option: our own civ portraits and map icons, else aoe2cm's image. */
function optionArt(name: string, image: string | null = null) {
  const m = findMap(name);
  if (m) return { src: mapPic(m.slug), emblem: null as string | null };
  const civ = CIVS.find((c) => c.toLowerCase() === name.toLowerCase());
  if (civ) return { src: civPortrait(civ), emblem: civEmblem(civ) };
  return { src: image, emblem: null as string | null };
}

const isPick = (a: DraftAction) => a === "pick" || a === "steal";
const isBan = (a: DraftAction) => a === "ban" || a === "snipe";

/** This side's slots in a draft: picks and bans (made ones, then empty), and which empty slot is up next. */
function slots(d: LiveDraft | null, side: "a" | "b", fallback: { picks: number; bans: number }, active: LiveDraft | null) {
  const mine = (d?.entries ?? []).filter((e) => sideOf(e.side) === side);
  const turns = (d?.turns ?? []).filter((t) => t.side !== "none" && sideOf(t.side as "host" | "guest") === side);
  const nPicks = d ? turns.filter((t) => isPick(t.action)).length : fallback.picks;
  const nBans = d ? turns.filter((t) => isBan(t.action)).length : fallback.bans;
  const now = d && d === active ? d.turns[d.next] : undefined;
  const mineNow = !!now && now.side !== "none" && sideOf(now.side as "host" | "guest") === side;
  return {
    picks: mine.filter((e) => isPick(e.action)), bans: mine.filter((e) => isBan(e.action)), nPicks, nBans,
    nextPick: mineNow && isPick(now!.action), nextBan: mineNow && isBan(now!.action),
  };
}

function DraftSide({ side, name, maps, civs, bestOf, size, active, playedIn, winnerName }: {
  side: "a" | "b"; name: string; maps: LiveDraft | null; civs: LiveDraft | null; bestOf: number; size: number; active: LiveDraft | null;
  playedIn: ReturnType<typeof played>; winnerName: (s: "a" | "b") => string;
}) {
  // before the map draft starts: the show match's 1 ban each; the tournament's 3 (Bo5: 2)
  const m = slots(maps, side, { picks: bestOf >= 5 ? 2 : 1, bans: adminMap(size) ? 1 : bestOf >= 5 ? 2 : 3 }, active);
  const c = slots(civs, side, { picks: civPicks(bestOf, size), bans: 2 }, active);
  // a pick per player per game: 3 big portraits (old drafts), else a tighter grid (9, 12 or 15)
  const grid = c.nPicks <= 3 ? "" : c.nPicks <= 10 ? " g5" : c.nPicks <= 12 ? " g6" : " g5 rows3";
  const now = active?.turns[active.next];
  const myTurn = !!now && now.side !== "none" && sideOf(now.side as "host" | "guest") === side;
  const crest = teamLogo(name);
  return (
    <section className={`bc-ds ${side === "a" ? "l" : "r"}`}>
      <header className="bc-ds-team">
        {crest && <span className="bc-ds-crest"><TeamCrest name={name} /></span>}
        <span className="bc-ds-name" style={{ fontSize: name.length > 17 ? 34 : name.length > 13 ? 40 : undefined }}>{name}</span>
      </header>
      <div className="bc-ds-turn" aria-live="polite">
        <AnimatePresence mode="wait">
          {myTurn && (
            <motion.span key={`${active?.isMaps}-${active?.next}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <i className="bc-ds-dot" />{isPick(now!.action) ? "Picking" : "Banning"} a {active?.isMaps ? "map" : "civ"}
            </motion.span>
          )}
        </AnimatePresence>
      </div>

      <h3 className="bc-ds-h">Maps</h3>
      <div className="bc-ds-maps">
        {Array.from({ length: m.nPicks }, (_, i) => m.picks[i]
          ? <MapTile key={`mp${i}${m.picks[i].name}`} e={m.picks[i]} games={playedIn.map(m.picks[i].name)} winnerName={winnerName} side={side} />
          : <div key={`mp${i}`} className={`bc-mt is-empty${m.nextPick && i === m.picks.length ? " is-next" : ""}`}><div className="bc-mt-art" /></div>)}
        {m.nBans > 0 && <span className="bc-ds-sep" />}
        {Array.from({ length: m.nBans }, (_, i) => m.bans[i]
          ? <MapTile key={`mb${i}${m.bans[i].name}`} e={m.bans[i]} ban />
          : <div key={`mb${i}`} className={`bc-mt is-ban is-empty${m.nextBan && i === m.bans.length ? " is-next" : ""}`}><div className="bc-mt-art" /></div>)}
      </div>

      <h3 className="bc-ds-h">Civs{c.nPicks > 3 && <b>{c.picks.length}/{c.nPicks}</b>}</h3>
      <div className={`bc-ds-civs${grid}`}>
        {Array.from({ length: c.nPicks }, (_, i) => c.picks[i]
          ? <CivTile key={`cp${i}${c.picks[i].name}`} e={c.picks[i]} games={playedIn.civ(c.picks[i].name)} />
          : <div key={`cp${i}`} className={`bc-ct is-empty${c.nextPick && i === c.picks.length ? " is-next" : ""}`}><div className="bc-ct-art" /></div>)}
      </div>
      {c.nBans > 0 && (
        <div className="bc-ds-bans">
          <span className="bc-ds-bans-l">Banned</span>
          {Array.from({ length: c.nBans }, (_, i) => c.bans[i]
            ? <CivBan key={`cb${i}${c.bans[i].name}`} e={c.bans[i]} />
            : <span key={`cb${i}`} className={`bc-cb is-empty${c.nextBan && i === c.bans.length ? " is-next" : ""}`}><i /></span>)}
        </div>
      )}
    </section>
  );
}

const reveal = { initial: { opacity: 0, scale: 1.15, filter: "brightness(2)" }, animate: { opacity: 1, scale: 1, filter: "brightness(1)" }, transition: { type: "spring" as const, stiffness: 200, damping: 20 } };

/** A picked map; once played, green if this panel's team (side) won on it, red if it lost. */
function MapTile({ e, ban, games = [], winnerName, side }: { e: DraftEntry; ban?: boolean; games?: PlayedMap[]; winnerName?: (s: "a" | "b") => string; side?: "a" | "b" }) {
  const art = optionArt(e.name, e.image);
  const g = games[games.length - 1];
  const res = g?.winner && side ? (g.winner === side ? "won" : "lost") : null;
  return (
    <motion.div className={`bc-mt${ban ? " is-ban" : ""}${g ? " is-played" : ""}${res ? ` is-${res}` : ""}`} {...reveal}>
      <div className="bc-mt-art">{art.src ? <img src={art.src} alt="" /> : <span>?</span>}</div>
      <span className="bc-mt-name">{e.name}</span>
      {g ? <span className={`bc-tag${g.winner ? " is-done" : ""}${res ? ` bc-res-${res}` : ""}`}>G{g.game}{res ? (res === "won" ? " · Won" : " · Lost") : g.winner && winnerName ? ` · ${winnerName(g.winner)}` : ""}</span>
        : e.random ? <span className="bc-tag">Random</span> : null}
    </motion.div>
  );
}

function CivTile({ e, games }: { e: DraftEntry; games: PlayedCiv[] }) {
  const art = optionArt(e.name, e.image);
  const last = games[games.length - 1];
  const pos = last?.position ? (last.position === "flank" ? "Flank" : "Pocket") : null;
  // green: the team won its (latest) game with this civ; red: played and lost
  const res = last?.won === true ? "won" : last?.won === false ? "lost" : null;
  return (
    <motion.div className={`bc-ct${games.length ? " is-played" : ""}${res ? ` is-${res}` : ""}`} {...reveal}>
      <div className="bc-ct-art">{art.src ? <img src={art.src} alt="" /> : <span>?</span>}</div>
      {art.emblem && <img className="bc-ct-emblem" src={art.emblem} alt="" />}
      {games.length > 0 && (
        <span className="bc-ct-games">
          {games.map((p) => <b key={p.game} className={p.won === null ? "" : p.won ? "won" : "lost"}>G{p.game}{p.won === null ? "" : p.won ? " Won" : " Lost"}</b>)}
        </span>
      )}
      {e.random && !games.length && <span className="bc-tag bc-ct-rand">Random</span>}
      <span className="bc-ct-name" style={{ fontSize: e.name.length > 11 ? 19 : e.name.length > 9 ? 22 : undefined }}>{e.name}</span>
      {/* a long name shortens ("MSultan…"), the position always shows in full */}
      <span className="bc-ct-who">{last?.player || pos ? <>{last?.player && <span className="bc-ct-pl">{last.player}</span>}{last?.player && pos && <i> · </i>}{pos && <b>{pos}</b>}</> : " "}</span>
    </motion.div>
  );
}

function CivBan({ e }: { e: DraftEntry }) {
  const art = optionArt(e.name, e.image);
  return (
    <motion.span className="bc-cb" {...reveal} title={e.name}>
      <i>{art.emblem || art.src ? <img src={(art.emblem ?? art.src)!} alt="" /> : "?"}</i>
      <span>{e.name}</span>
    </motion.span>
  );
}

/** a team name's font size so it fits the 520px centre column on one line (48px for short names, down to 28) */
const fitName = (name: string) => Math.max(28, Math.min(48, Math.floor(500 / (Math.max(name.length, 1) * 0.62))));

function DraftCentre({ active, maps, civs, games, bestOf, names, message, admin }: {
  active: LiveDraft | null; maps: LiveDraft | null; civs: LiveDraft | null; games: SeriesGame[]; bestOf: number;
  names: { a: string; b: string }; message?: string;
  /** the show match's admin map (game 1); the tournament's game 1 is the map draft's random pick */
  admin: string | null;
}) {
  const now = active?.turns[active.next];
  const doneBoth = !!maps?.done && !!civs?.done;
  const nextGame = Math.min(bestOf, (games.filter((g) => g.winner).reduce((n, g) => Math.max(n, g.game), 0)) + 1);
  const { a, b } = tally(games);
  const decided = a > bestOf / 2 || b > bestOf / 2;
  const stateKey = message ?? (active ? `${active.isMaps}-${active.next}` : doneBoth ? "done" : "wait");
  return (
    <div className="bc-dc">
      <div className="bc-dc-now">
        <AnimatePresence mode="wait">
          <motion.div key={stateKey} className="bc-dc-now-in" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ duration: .26 }}>
            {message ? <b className="bc-dc-msg">{message}</b>
              : active && now && now.side !== "none" ? <>
                <small>{active.isMaps ? "Map draft" : "Civ draft"} · turn {active.next + 1} of {active.turns.length}</small>
                <b className="bc-dc-who" style={{ fontSize: fitName(names[sideOf(now.side as "host" | "guest")]) }}>{names[sideOf(now.side as "host" | "guest")]}</b>
                <span className={`bc-dc-act ${isPick(now.action) ? "pick" : "ban"}`}>{isPick(now.action) ? "picks" : "bans"} a {active.isMaps ? "map" : "civ"}</span>
              </>
              : active && active.isMaps && !now ? <><small>Map draft · the teams are done</small><b className="bc-dc-msg">Drawing game 1…</b></>
              : doneBoth ? (decided
                // the winner's name on its own line (a long one would run over the team columns otherwise)
                ? <><small>Drafts complete</small><b className="bc-dc-who" style={{ fontSize: fitName(a > b ? names.a : names.b) }}>{a > b ? names.a : names.b}</b><span className="bc-dc-act pick">win the series</span></>
                : <><small>Drafts complete</small><b className="bc-dc-msg">Game {nextGame} up next</b></>)
              : <><small>Waiting for the {maps?.done ? "civ" : "map"} draft</small><b className="bc-dc-msg">Starting soon</b></>}
          </motion.div>
        </AnimatePresence>
      </div>

      {active && (
        <ol className={`bc-dc-track${active.turns.length > 12 ? " is-long" : ""}`} aria-label="Turn order">
          {active.turns.map((t, i) => {
            const e = active.entries[i];
            const art = e ? optionArt(e.name, e.image) : null;
            const img = art ? (active.isMaps ? art.src : art.emblem ?? art.src) : null;
            return (
              <li key={i} className={`${isPick(t.action) ? "pick" : "ban"}${i < active.next ? " done" : ""}${i === active.next ? " now" : ""}`}>
                {img ? <img src={img} alt="" /> : <span>{isPick(t.action) ? "P" : "B"}</span>}
              </li>
            );
          })}
        </ol>
      )}

      <div className="bc-dc-games">
        <h3 className="bc-ds-h">Games <b className="mono">{a} – {b}</b></h3>
        <ol>
          {Array.from({ length: bestOf }, (_, i) => {
            const n = i + 1;
            const g = games.find((x) => x.game === n);
            const map = g?.map ?? (n === 1 ? game1Map(maps, admin) : null);
            const fm = map ? findMap(map) : undefined;
            const isNext = !decided && n === nextGame && !g?.winner;
            if (decided && !g) return null;
            return (
              <li key={n} className={g?.winner ? "is-done" : isNext ? "is-next" : ""}>
                <span className="bc-dc-g">G{n}</span>
                <span className="bc-dc-map">{fm ? <img src={mapIcon(fm.slug)} alt="" /> : <i />}{map ?? "—"}</span>
                <span className="bc-dc-res">{g?.winner ? <><Crown size={18} /> <span className="bc-dc-win">{names[g.winner]}</span></> : isNext ? "Up next" : ""}</span>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}

/** A made-up set for previews: map draft, then civ draft, then two games logged. */
function useDemoSet(on: boolean, step: string | null, bo = 3, size = 3) {
  const fixed = step === null ? null : Number(step);
  const nMaps = cmPreset("maps", bo, size).turns.length + (size >= 4 ? 0 : 1), nCivs = cmPreset("civs", bo, size).turns.length;
  const end = nMaps + nCivs + 4;
  const [n, setN] = useState(fixed ?? 0);
  useEffect(() => {
    if (!on || fixed !== null) return;
    const t = setInterval(() => setN((x) => (x >= end ? 0 : x + 1)), 1200);
    return () => clearInterval(t);
  }, [on, fixed, end]);
  if (!on) return null;
  const k = fixed ?? n;
  const make = (kind: "maps" | "civs", count: number, sample: string[]): LiveDraft => {
    const all = cmPreset(kind, bo, size).turns;
    const turns: LiveDraft["turns"] = all.filter((t) => t.player !== "NONE").map((t) => ({ side: t.player === "HOST" ? "host" : "guest", action: t.action === "BAN" ? "ban" : "pick", hidden: false }));
    const c = Math.max(0, Math.min(count, turns.length));
    const entries: DraftEntry[] = turns.slice(0, c).map((t, i) => ({ side: t.side as "host" | "guest", action: t.action, option: sample[i], name: sample[i], image: null, random: kind === "civs" && i === 5 }));
    // the tournament map draft's own last turn: game 1 at random from the two maps left
    const g1 = all.some((t) => t.player === "NONE") && count > turns.length ? sample[turns.length] : null;
    return { title: "Demo", host: "Falcons", guest: "Lions", entries, turns, next: c, done: c >= turns.length && (!all.some((t) => t.player === "NONE") || !!g1), isMaps: kind === "maps", game1: g1 ? { option: g1, name: g1, image: null } : null };
  };
  // the show match: its own pool and order; the tournament: the ten maps, game 1 drawn last
  const maps = make("maps", k, size >= 4 ? ["Hideout", "Black Forest", "Lombardia", "Arena", "Chaos Pit", "Front Line"] : ["Hideout", "Black Forest", "Menindee", "Arena", "Grand Bara", "Front Line", "Tres Leches", "Team Acropolis", "Arabia", "Land Nomad"]);
  const g1Map = maps.game1?.name ?? ADMIN_MAP;
  // bans first, then picks: game 1's civs (below) are the first picks of each team
  const civOrder = ["Franks", "Mongols", "Britons", "Aztecs", "Lithuanians", "Mayans", "Huns", "Persians", "Chinese", "Byzantines",
    ...CIVS.filter((c) => !["Franks", "Mongols", "Britons", "Aztecs", "Lithuanians", "Mayans", "Huns", "Persians", "Chinese", "Byzantines"].includes(c))];
  const civs = k >= nMaps ? make("civs", k - nMaps, civOrder) : null;
  const g1 = nMaps + nCivs + 1;
  const team = (side: "a" | "b", list: string[], players: string[]): GameCiv[] => list.map((civ, i) => ({ side, civ, player: players[i], position: i === 1 ? "pocket" : "flank" }));
  const games: SeriesGame[] = [];
  if (k >= g1) games.push({ series_id: "demo", game: 1, map: g1Map, winner: "a", updated_at: "", civs: [...team("a", ["Lithuanians", "Persians", "Chinese"], ["Ali", "Bilal", "Hamza"]), ...team("b", ["Mayans", "Huns", "Byzantines"], ["Zain", "Omar", "Saad"])] });
  if (k >= g1 + 1) games.push({ series_id: "demo", game: 2, map: "Menindee", winner: "b", updated_at: "", civs: [...team("a", ["Chinese", "Lithuanians", "Persians"], ["Ali", "Bilal", "Hamza"]), ...team("b", ["Huns", "Byzantines", "Mayans"], ["Zain", "Omar", "Saad"])] });
  if (k >= g1 + 2) games.push({ series_id: "demo", game: 3, map: "Arena", winner: "b", updated_at: "", civs: [...team("a", ["Persians", "Chinese", "Lithuanians"], ["Ali", "Bilal", "Hamza"]), ...team("b", ["Byzantines", "Mayans", "Huns"], ["Zain", "Omar", "Saad"])] });
  return { maps, civs, games };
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
  // today's run sheet with likely times (the set on air or an overdue one pushes the rest back)
  const plan = usePublicPlan();
  const clockAll = useSeriesClock() ?? [];
  const slot30 = Math.floor(now / 30_000);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const coming = useMemo(() => comingUp({ items: plan ?? [], series, clock: clockAll, now }, 5), [plan, series, clockAll, slot30]);
  const nextComing = next ? coming.find((c) => c.series?.id === next.id) ?? null : null;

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
            // nothing scheduled yet: the countdown's title, or a plain line, never an empty panel
            <div className="bc-next-empty">{cd.title || "The next match is on its way"}</div>
          )}
          <div className={`bc-timer${left === null ? " is-sched" : ""}`}>
            {left !== null ? (left === 0 ? "Any moment now" : <><small>Starts in</small>{mmss(left)}</>)
              : nextComing ? (nextComing.expected <= now + 60_000 ? <><small>Starts</small>Any moment now</> : <><small>{nextComing.late >= 3 ? `Likely start · due ${pkTime(nextComing.start)}` : "Scheduled"}</small>{pkTime(nextComing.expected)}</>)
              : next?.starts_at ? <><small>Scheduled</small>{lahoreTime(next.starts_at)}</> : null}
          </div>
        </section>

        <div className="bc-cam-tag"><span className="bc-live-dot" /> Live from {`GG Gaming Zone`}</div>

        <section className="bc-panel bc-mini">
          <BreakCorner series={series} teams={teams} features={state} coming={coming.filter((c) => c.series?.id !== next?.id)} />
        </section>

        <DonorTicker names={donors} />
      </div>
    </Stage>
  );
}

/**
 * The break screen's corner: the standings, and (when there are some) a crowd photo and the
 * last series' MVP, taking turns every 12 seconds.
 */
function BreakCorner({ series, teams, features, coming }: { series: Series[]; teams: PublishedTeam[]; features: Pick<HubState, "features">; coming: Coming[] }) {
  const photos = usePhotos("approved", 24) ?? [];
  const polls = usePolls() ?? [];
  const mvp = mvpTally(polls, series).perSeries.filter((m) => m.series.status === "done").sort((a, b) => b.series.position - a.series.position)[0];
  const top = useDayPredictors(eventDay(), 1).rows?.[0] ?? null;
  const views = ["standings", ...(photos.length && featureOn(features, "photos") ? ["photo"] : []), ...(mvp && featureOn(features, "mvp") ? ["mvp"] : []), ...(top && featureOn(features, "predictor") ? ["predictor"] : []), ...(coming.length ? ["today"] : [])];
  const [tick, setTick] = useState(0);
  useEffect(() => { const t = setInterval(() => setTick((n) => n + 1), 12_000); return () => clearInterval(t); }, []);
  // ?corner=today pins one view (previews and checks)
  const pin = new URLSearchParams(location.search).get("corner");
  const view = pin && views.includes(pin) ? pin : views[tick % views.length];
  const photo = photos.length ? photos[Math.floor(tick / views.length) % photos.length] : null;
  return (
    <AnimatePresence mode="wait">
      <motion.div key={view + (view === "photo" ? photo?.id : "")} className="bc-corner" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.5 }}>
        {view === "standings" && <MiniStandings rows={standings(series, teams.length)} teams={teams} />}
        {view === "today" && <ComingUp list={coming} series={series} teams={teams} />}
        {view === "photo" && photo && (
          <div className="bc-crowd">
            <img src={photoUrl(photo.path)} alt="" />
            <div><Kicker>From the crowd</Kicker><p>{photo.caption || "Share yours in the LOS6 app"}</p></div>
          </div>
        )}
        {view === "predictor" && top && (
          <div className="bc-mvp">
            <Kicker>{top.crowned ? "Predictor of the day" : "Top predictor today"}</Kicker>
            <b>{top.name}</b>
            <span>{predictorLine(top)}</span>
          </div>
        )}
        {view === "mvp" && mvp && (
          <div className={`bc-mvp${photoByName(teams, mvp.player) ? " has-face" : ""}`}>
            {photoByName(teams, mvp.player) && <img className="bc-mvp-face" src={photoByName(teams, mvp.player)!} alt="" />}
            <Kicker>{mvp.series.label} MVP</Kicker>
            <b>{mvp.player}</b>
            <span>{Math.round((mvp.votes / mvp.total) * 100)}% of {mvp.total} votes</span>
          </div>
        )}
      </motion.div>
    </AnimatePresence>
  );
}

const dayWord = (day: string | undefined) => {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" });
  return !day || day === today ? "Later today" : `Later on ${new Date(`${day}T12:00:00+05:00`).toLocaleDateString("en-GB", { weekday: "long", timeZone: "Asia/Karachi" })}`;
};

/** Coming up today, each at the time it's now likely to start. */
function ComingUp({ list, series, teams }: { list: Coming[]; series: Series[]; teams: PublishedTeam[] }) {
  return (
    <>
      <div className="bc-mini-head"><span>{dayWord(list[0]?.item.day)}</span><span /><span>Likely</span></div>
      {list.slice(0, 4).map((c) => {
        const sides = c.series ? sidesOf(c.series, series, teams) : null;
        return (
          <div key={c.item.id} className="bc-today-row">
            <span className="bc-today-what">{sides ? <><b>{c.series!.code}</b> {sides[0].name} <i>vs</i> {sides[1].name}</> : c.item.title}</span>
            <span className="mono bc-today-at">{pkTime(c.expected)}{c.late >= 3 && <small>+{c.late} min</small>}</span>
          </div>
        );
      })}
    </>
  );
}

function MiniStandings({ rows, teams }: { rows: StandingRow[]; teams: PublishedTeam[] }) {
  return (
    <>
      <div className="bc-mini-head"><span>Standings</span><span>Pts</span><span>W–L</span></div>
      {rows.map((r, i) => (
        <motion.div key={r.team} layout className="bc-mini-row" style={{ ["--c" as any]: teams[r.team]?.color, height: Math.min(47, Math.floor(220 / rows.length)) }}>
          <span className="bc-mini-pos">{i + 1}</span>
          <span className="bc-mini-name"><i /><TeamCrest name={teams[r.team]?.name} className="bc-mini-crest" /><span>{teams[r.team]?.name}</span></span>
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
 * The map pool: the tournament's ten maps, all drafted (the show match: its admin Arabia, then its eight). During the map draft
 * of the series on air, bans and picks show live on the cards (?draft= checks another).
 * Each card also has the event so far: picked, banned and played, and by which teams
 * (finished official map drafts and the game log; lib/stats mapPoolStats). ?demo fakes both.
 */
export function MapPoolOverlay() {
  const { state } = useHubState();
  const s = state.scoreboard;
  const demoMode = new URLSearchParams(location.search).has("demo");
  const realStats = useMapPoolStats();
  const stats = demoMode ? DEMO_POOL_STATS : realStats;
  const teams = useTeamsOrPlaceholders();
  const colorOf = (team: string) => teams.find((t) => t.name === team)?.color;
  const live = currentSeries(useSeries() ?? []);
  const pair = useSeriesDraftPair(live?.status === "live" ? live.id : null, draftId(new URLSearchParams(location.search).get("draft") ?? ""));
  const draft = pair.maps;
  const left = "host"; // the draft's host is Team A
  const marks = new Map<string, { action: "pick" | "ban" | "game1"; team: string; color: string }>();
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
  // the pool of the set on air: the show match keeps its own (cmPresets draftMaps)
  const adminName = adminMap(teamSize(live));
  if (draft?.game1) { const m = findMap(draft.game1.name); if (m) marks.set(m.slug, { action: "game1", team: "Random", color: "#d4ac5a" }); }
  const pool = [...(adminName ? [adminName] : []), ...draftMaps(teamSize(live))].map((n) => findMap(n)).filter((m): m is PoolMap => !!m);
  const admin = adminName ? pool[0] ?? MAP_POOL[0] : null;
  const drafted = adminName ? pool.slice(1) : pool;
  const card = (m: PoolMap, i: number) => {
    const mk = marks.get(m.slug);
    return (
      <motion.div key={m.slug} className={`bc-mp-card k-${m.kind}${mk ? ` is-${mk.action === "game1" ? "pick is-game1" : mk.action}` : ""}${stats?.drafts ? " has-stats" : ""}`} style={{ ["--c" as any]: mk?.color }}
        initial={{ opacity: 0, y: 40, scale: 0.94 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ delay: 0.5 + i * 0.08, type: "spring", stiffness: 120, damping: 16 }}>
        <span className="bc-mp-kind">{KIND_LABEL[m.kind]}</span>
        <img className="bc-mp-icon" src={mapPic(m.slug)} alt="" />
        <div className="bc-mp-name">{m.name}</div>
        {stats?.drafts ? <PoolStat st={mapPoolStat(stats, m.name)} colorOf={colorOf} /> : <div className="bc-mp-hook">{m.hook}</div>}
        <AnimatePresence>
          {mk && (
            <motion.div key={mk.action} className="bc-mp-stamp" initial={{ opacity: 0, scale: 2.2, rotate: -18 }} animate={{ opacity: 1, scale: 1, rotate: -8 }} transition={{ type: "spring", stiffness: 260, damping: 15 }}>
              <b>{mk.action === "ban" ? "Banned" : mk.action === "game1" ? "Game 1" : "Picked"}</b><span>{mk.team}</span>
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
          <Kicker>{draft?.isMaps && !draft.done ? "Map draft · live" : stats?.drafts ? `The event so far · ${stats.drafts} map draft${stats.drafts === 1 ? "" : "s"}` : "League of Shaheens VI"}</Kicker>
          <h1 className="bc-st-title">The Map Pool</h1>
        </header>
        <Torch n={2} flip style={{ left: 300, top: 34, height: 200 }} />
        <Torch n={2} style={{ left: 1549, top: 34, height: 200 }} />
        {admin && <motion.section className={`bc-mp-admin${stats?.drafts ? " has-stats" : ""}`} initial={{ opacity: 0, x: -60 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.2, duration: 0.7 }}>
          <span className="bc-mp-kind">Admin pick</span>
          <img className="bc-mp-icon big" src={mapPic(admin.slug)} alt="" />
          <div className="bc-mp-name big">{admin.name}</div>
          <div className="bc-mp-hook">{admin.hook}</div>
          <ul className="bc-mp-facts">{admin.facts.map((f) => <li key={f}>{f}</li>)}</ul>
          {stats?.drafts ? <div className="bc-mp-adminstat"><b>{mapPoolStat(stats, admin.name)?.played ?? 0}</b> game{mapPoolStat(stats, admin.name)?.played === 1 ? "" : "s"} played so far</div> : null}
        </motion.section>}
        <section className={`bc-mp-grid${admin ? "" : " is-full"}`}>{drafted.map(card)}</section>
        <div className="bc-mp-foot">{((stats?.drafts ? "Picked · banned · played over the whole event · " : "") + (admin ? "the other maps are drafted: bans first, then picks" : "game 1 is drawn at random from the last two maps")).replace(/^./, (c) => c.toUpperCase())}</div>
      </div>
    </Stage>
  );
}

/** A map card's event numbers: picked / banned / played, then which teams picked and banned it. */
function PoolStat({ st, colorOf }: { st: MapPoolStat | null; colorOf: (team: string) => string | undefined }) {
  const short = (team: string) => team.split(" ")[0];
  // two teams fit on a line; the rest is "+N"
  const who = (list: { team: string; n: number }[]) => [
    ...list.slice(0, 2).map((t) => (
      <span key={t.team} className="bc-mp-team"><i style={{ background: colorOf(t.team) ?? "var(--gold)" }} />{short(t.team)}{t.n > 1 ? <em> x{t.n}</em> : null}</span>
    )),
    ...(list.length > 2 ? [<span key="more" className="bc-mp-team"><em>+{list.length - 2}</em></span>] : []),
  ];
  return (
    <div className="bc-mp-stats">
      <div className="bc-mp-nums">
        <span className="pick"><b>{st?.picked ?? 0}</b>picked</span>
        <span className="ban"><b>{st?.banned ?? 0}</b>banned</span>
        <span><b>{st?.played ?? 0}</b>played</span>
      </div>
      {st?.picks.length ? <div className="bc-mp-by"><small>Picked by</small>{who(st.picks)}</div> : null}
      {st?.bans.length ? <div className="bc-mp-by ban"><small>Banned by</small>{who(st.bans)}</div> : null}
      {!st?.picks.length && !st?.bans.length && <div className="bc-mp-by none">Not drafted yet</div>}
    </div>
  );
}

/** ?demo on the Map Pool scene: a made-up event so far. */
const DEMO_POOL_STATS: MapPoolStats = (() => {
  const byMap = new Map<string, MapPoolStat>();
  const set = (name: string, picks: [string, number][], bans: [string, number][], played: number) => byMap.set(name.toLowerCase().replace(/[^a-z]/g, ""), {
    picks: picks.map(([team, n]) => ({ team, n })), bans: bans.map(([team, n]) => ({ team, n })),
    picked: picks.reduce((a, [, n]) => a + n, 0), banned: bans.reduce((a, [, n]) => a + n, 0), played });
  set("Arabia", [["Multan Mamelukes", 1]], [["Peshawar Huskarls", 1], ["Lahore Samurai", 1]], 4);
  set("Hideout", [["Lahore Samurai", 2], ["Karachi Berserkers", 1]], [["Quetta Kipchaks", 1]], 3);
  set("Arena", [["Peshawar Huskarls", 1]], [["Lahore Samurai", 2], ["Multan Mamelukes", 1]], 1);
  set("Black Forest", [], [["Islamabad Tarkans", 2], ["Karachi Berserkers", 1], ["Peshawar Huskarls", 1]], 0);
  set("Menindee", [["Quetta Kipchaks", 1], ["Multan Mamelukes", 1]], [], 2);
  set("Tres Leches", [["Islamabad Tarkans", 1]], [["Quetta Kipchaks", 1]], 1);
  set("Front Line", [["Karachi Berserkers", 1]], [], 1);
  return { drafts: 5, byMap };
})();

// ---------------------------------------------------------------- best predictor (Champions scene)

/**
 * Next to the champions: the coin champion (the top eligible Indy Coin holder: "leads the coin race"
 * until the final whistle), then the best caster and runner-up once the crew reveal the vote.
 */
function BestPredictor({ playKey }: { playKey: number }) {
  const { champ, final } = useCoinChampion();
  // the caster awards: best caster (round 1) and runner-up (round 2), each once its round is revealed
  const pl = useCasterWinners();
  // ?demo shows made-up ones, to check the look before anyone has played
  const demo = new URLSearchParams(location.search).has("demo");
  const top = demo ? { name: "Ali", coins: 4250, right_calls: 9 } : champ;
  // a tie shown as a tie (the crew decides who gets which award)
  const casters = demo ? [{ name: "Shaheen", votes: 41 }, { name: "Saladin", votes: 23 }] : !pl.shown ? []
    : pl.tieFor === 1 ? [{ name: pl.tie.map((t) => t.name).join(" & "), votes: pl.tie[0].votes }]
    : [pl.first, pl.tieFor === 2 ? { name: pl.tie.map((t) => t.name).join(" & "), votes: pl.tie[0].votes } : pl.second].filter((x): x is { name: string; votes: number } => !!x);
  return (
    <div className="bc-awards" key={playKey}>
      {top && (
        <motion.div className="bc-oracle" initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 4, duration: 0.8 }}>
          <img src="/brand/coin-96.webp" alt="" />
          <span>
            <small>{final || demo ? "Coin champion" : "Leads the coin race"}</small>
            <b>{top.name}</b>
            <em className="mono">{coinFmt(top.coins)} coins · {top.right_calls} right call{top.right_calls === 1 ? "" : "s"}</em>
          </span>
        </motion.div>
      )}
      {casters.map((c, i) => (
        <motion.div key={c.name} className="bc-oracle" initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 4.5 + i * 0.4, duration: 0.8 }}>
          <span className="bc-oracle-mic" aria-hidden="true" />
          <span>
            <small>{pl.tieFor === 1 ? "Tied for best caster" : i === 0 ? "Best caster" : pl.tieFor === 2 ? "Tied runner-up casters" : "Runner-up caster"}</small>
            <b>{c.name}</b>
            <em className="mono">{c.votes} vote{c.votes === 1 ? "" : "s"}</em>
          </span>
        </motion.div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- civ & map stats

/** Civ & map stats from the game log: most played civs with win rates, most banned, maps, top players. */
export function StatsBoard({ compact }: { compact?: boolean }) {
  const stats = useStats();
  if (!stats) return null;
  if (!stats.games) {
    return (
      <div className={`bc-stats-empty${compact ? " compact" : ""}`}>
        <b>No games recorded yet</b>
        <span>Civ and map stats appear here after the first game.</span>
      </div>
    );
  }
  return <StatsGrid stats={stats} compact={compact} />;
}

function StatsGrid({ stats, compact }: { stats: Stats; compact?: boolean }) {
  const played = stats.civs.filter((c) => c.played).slice(0, compact ? 6 : 8);
  const banned = stats.civs.filter((c) => c.bans).sort((a, b) => b.bans - a.bans).slice(0, compact ? 4 : 5);
  const players = stats.players.filter((p) => p.games >= 1).slice(0, compact ? 0 : 5);
  const mapList = (
    <>
      <h3 className="bc-ds-h">Maps</h3>
      <ol className="bc-stats-list">
        {stats.maps.slice(0, compact ? 3 : 4).map((m) => {
          const fm = findMap(m.map);
          const len = stats.length?.perMap.find((x) => x.map === m.map);
          return <li key={m.map}>{fm ? <img src={mapIcon(fm.slug)} alt="" /> : <i />}<span>{m.map}{len && !compact ? <small>longest {minutes(len.longest)}</small> : null}</span><b className="mono">{m.played}×</b></li>;
        })}
      </ol>
    </>
  );
  return (
    <div className={`bc-stats${compact ? " compact" : ""}`}>
      <section className="bc-stats-col wide">
        <h3 className="bc-ds-h">Most played civs <b className="mono">{stats.games} game{stats.games === 1 ? "" : "s"}</b></h3>
        <ol className="bc-stats-civs">
          {played.map((c) => (
            <li key={c.civ}>
              <img src={civEmblem(c.civ)} alt="" />
              <span className="bc-stats-name">{c.civ}</span>
              <span className="bc-stats-bar"><i style={{ width: `${winRate(c.wins, c.played)}%` }} /></span>
              <span className="mono bc-stats-n">{winRate(c.wins, c.played)}%</span>
              <span className="mono bc-stats-sub">{c.wins}–{c.played - c.wins}</span>
            </li>
          ))}
        </ol>
      </section>
      <section className="bc-stats-col">
        <h3 className="bc-ds-h">Most banned</h3>
        <ol className="bc-stats-list">
          {banned.length ? banned.map((c) => <li key={c.civ}><img className="ban" src={civEmblem(c.civ)} alt="" /><span>{c.civ}</span><b className="mono">{c.bans}×</b></li>)
            : <li className="muted">No finished drafts yet</li>}
        </ol>
        {stats.length && (
          <>
            <h3 className="bc-ds-h">Game length <b className="mono">{stats.length.timed} timed</b></h3>
            <ol className="bc-stats-list bc-stats-len">
              <li><span>Average</span><b className="mono">{minutes(stats.length.avg)}</b></li>
              <li><span>Longest{stats.length.longest.map ? ` · ${stats.length.longest.map}` : ""}</span><b className="mono">{minutes(stats.length.longest.secs)}</b></li>
              {!compact && <li><span>Shortest{stats.length.shortest.map ? ` · ${stats.length.shortest.map}` : ""}</span><b className="mono">{minutes(stats.length.shortest.secs)}</b></li>}
            </ol>
          </>
        )}
        {(compact || !players.length) && mapList}
      </section>
      {players.length > 0 && (
        <section className="bc-stats-col">
          <h3 className="bc-ds-h">Top players</h3>
          <ol className="bc-stats-list">
            {players.map((p) => {
              const best = [...p.civs].sort((a, b) => b.wins - a.wins || b.games - a.games)[0];
              return <li key={p.player}><span><b>{p.player}</b><small>{best ? `best: ${best.civ}` : ""}{p.pocket > p.flank ? " · pocket" : p.flank ? " · flank" : ""}</small></span><b className="mono">{p.wins}–{p.games - p.wins}</b></li>;
            })}
          </ol>
          {/* the maps go under the players on the full screen, so the middle column fits */}
          {!compact && mapList}
        </section>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- standings & bracket

/** The Teams scene: head to head, a team profile, player leaders (its own view and rotation). */
export function TeamsOverlay() {
  return <StandingsScene scene="teams" />;
}

export function StandingsOverlay() {
  return <StandingsScene scene="standings" />;
}

/** The Coins scene: Indy Coins, its views and rotation (CoinBoard here, CoinBoards.tsx). */
export function CoinsOverlay() {
  return <StandingsScene scene="coins" />;
}

/** The Scouting scene: the Crowd Scouting Report, its views and rotation (ScoutBoards.tsx, ScoutViews.tsx). */
export function ScoutingOverlay() {
  return <StandingsScene scene="scout" />;
}

/** The Fantasy scene: the fantasy league (My Team), its views and rotation (FantasyBoards.tsx). */
export function FantasyOverlay() {
  return <StandingsScene scene="fantasy" />;
}

function StandingsScene({ scene }: { scene: ViewScene }) {
  const { state } = useHubState();
  const teams = useTeamsOrPlaceholders();
  const series = useSeries() ?? [];
  const q = new URLSearchParams(location.search).get("view");
  // each scene has its own view and rotation; the rotation works the view out from the clock, so every screen agrees
  const cyc = state.show[VIEW_KEYS[scene].cycle];
  const chosen = state.show[VIEW_KEYS[scene].view] as StandingsView;
  const [now, setNow] = useState(() => serverNow());
  const cycling = !!cyc?.on && !isStandingsView(q);
  useEffect(() => {
    if (!cycling) return;
    const t = setInterval(() => setNow(serverNow()), 1000);
    return () => clearInterval(t);
  }, [cycling]);
  // ?view= shows that view on any of these pages (older links and TV slides point at /overlay/standings)
  const view = isStandingsView(q) ? q : cycleView(cyc, chosen, now);
  const demo = new URLSearchParams(location.search).has("demo");
  const rows = standings(series, teams.length);
  const group = series.filter((s) => s.stage === "group");
  const played = group.filter((s) => s.status === "done").length;
  const road = useRoad(series, teams.length);
  const games = useSeriesGames() ?? [];
  const clock = useSeriesClock() ?? [];
  const h2h = view === "h2h" ? h2hSet(series) : null;
  const h2hTitle = h2h ? `${h2h.code} · ${h2h.stage === "group" ? STAGE_LABEL.group : h2h.label} · Best of ${h2h.best_of}` : "Next set";
  const team = view === "team" ? profileTeam(series, teams, state.show.standingsTeam ?? null) : null;
  const today = useTodayTitle(series);
  const groupLine = `Group stage · ${played} of ${group.length} played`;
  const kicker = scene === "coins" ? "Indy Coins · predictions & polls" : scene === "scout" ? "The Crowd Scouting Report" : view === "coins" ? "Predictions & polls" : view === "players" ? "From every game played" : view === "h2h" ? h2hTitle
    : view === "draft" ? "From every finished draft" : view === "records" ? "So far at LOS6" : view === "today" ? today : view === "team" ? "Team profile"
    : view === "changed" ? "After the last result" : view === "expect" || view === "crowd" ? "The Crowd Scouting Report" : scene === "fantasy" ? "My Team · the LOS6 fantasy league" : groupLine;
  const title = view === "team" && team !== null ? teams[team]?.name ?? "Team profile" : viewInfo(view).title;
  // the numbers read better on a still background: everything but the 3D towers covers the moving one
  const look = useLook(state);
  const still = view !== "towers" && look === "v2";

  return (
    <Stage>
      <div className="bc-st">
        {still ? <div className="bc-still" /> : <div className="bc-scrim" />}
        <header className="bc-st-head">
          <Kicker>{kicker}</Kicker>
          <h1 className="bc-st-title">{title}</h1>
        </header>
        <Torch n={2} flip style={{ left: 300, top: 34, height: 200 }} />
        <Torch n={2} style={{ left: 1549, top: 34, height: 200 }} />
        <AnimatePresence mode="wait">
          <motion.div key={view} initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }} transition={{ duration: 0.45 }}>
            {view === "table" && <StandingsTable rows={rows} teams={teams} series={series} />}
            {view === "bracket" && <RoadBoard series={series} teams={teams} r={road} />}
            {view === "h2h" && <HeadToHeadBoard s={h2h} series={series} teams={teams} games={games} clock={clock} road={road} />}
            {view === "towers" && <Towers rows={rows} teams={teams} />}
            {view === "coins" && <CoinBoard demo={demo} />}
            {view === "scenarios" && <ScenariosBoard series={series} teams={teams} r={road} />}
            {view === "changed" && <ChangedBoard series={series} teams={teams} r={road} games={games} clock={clock} />}
            {view === "race" && <RaceBoard teams={teams} r={road} />}
            {view === "grid" && <GridBoard series={series} teams={teams} />}
            {view === "team" && <TeamBoard series={series} teams={teams} r={road} games={games} clock={clock} team={team} />}
            {view === "players" && <PlayersBoard series={series} teams={teams} />}
            {view === "draft" && <DraftBoard games={games} />}
            {view === "records" && <RecordsBoard series={series} teams={teams} games={games} clock={clock} />}
            {view === "today" && <TodayBoard series={series} teams={teams} games={games} clock={clock} />}
            {view === "expect" && <ExpectBoard series={series} teams={teams} />}
            {view === "crowd" && <CrowdBoard teams={teams} />}
            {view === "co_pot" && <CoPot />}
            {view === "co_calls" && <CoCalls />}
            {view === "co_how" && <CoHow />}
            {view === "sc_teams" && <ScTeams teams={teams} />}
            {view === "sc_skills" && <ScSkills teams={teams} />}
            {view === "sc_how" && <ScHow />}
            {view === "fl_board" && <FlBoard teams={teams} />}
            {view === "fl_picked" && <FlPicked teams={teams} />}
            {view === "fl_scorers" && <FlScorers teams={teams} />}
            {view === "fl_prices" && <FlPrices teams={teams} />}
            {view === "fl_join" && <FlJoin teams={teams} />}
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
  // teams level on everything share a place ("2=") until a one-game decider separates them
  const same = (x: StandingRow, y?: StandingRow) => !!y && !!x.tie && !!y.tie && x.points === y.points && x.gw === y.gw && x.gl === y.gl;
  const pos = rows.map((_, i) => i + 1);
  rows.forEach((r, i) => { if (i && same(r, rows[i - 1])) pos[i] = pos[i - 1]; });
  const shared = (i: number) => same(rows[i], rows[i - 1]) || same(rows[i], rows[i + 1]);
  // a tie across the cut: none of those teams is through yet
  const cutTie = rows.length > FINALISTS && same(rows[FINALISTS - 1], rows[FINALISTS]);
  return (
    <div className="bc-panel bc-table">
      <div className="bc-tr bc-th"><span>#</span><span>Team</span><span>Played</span><span>W–L</span><span>Maps</span><span>Points</span><span>Form</span></div>
      {rows.map((r, i) => (
        <motion.div key={r.team} layout className={`bc-tr${i < FINALISTS && !(cutTie && shared(i) && same(r, rows[FINALISTS])) ? " is-through" : ""}`} style={{ ["--c" as any]: teams[r.team]?.color }}
          initial={{ opacity: 0, x: -40 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 + i * 0.08 }}>
          <span className="bc-pos">{pos[i]}{shared(i) ? "=" : ""}</span>
          <span className="bc-tname"><i /><TeamCrest name={teams[r.team]?.name} className="bc-t-crest" /><FitText text={teams[r.team]?.name ?? ""} className="bc-tname-text" max={40} min={24} /></span>
          <span className="mono">{r.played}</span>
          <span className="mono">{r.wins}–{r.losses}</span>
          <span className="mono">{r.gw}–{r.gl}</span>
          <span className="mono bc-w">{r.points}</span>
          <span className="bc-form">{form(r.team).map((f, j) => <b key={j} className={f}>{f}</b>)}</span>
        </motion.div>
      ))}
      <div className="bc-table-foot">Top {FINALISTS} go to the Grand Final · 2–0 win 3 pts, 2–1 win 2, a loss 0{cutTie ? " · Level on everything: a one-game decider settles it" : ""}</div>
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
            {/* the crest's slot stays even without a logo, so every label lines up */}
            <span className="bc-tw-art"><TeamCrest name={teams[r.team]?.name} className="bc-tw-crest" /></span>
            <span className="bc-tw-rank">{ordinal(rank(r.team))}</span>
            <span className="bc-tw-name"><span>{teams[r.team]?.name}</span></span>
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
  const people = usePublishedTeams();
  // ?demo=1 shows a made-up poll, to check the look in a normal browser
  const demo = new URLSearchParams(location.search).has("demo");
  const now = useNow(1000);
  // the crew's "on stream for N s": it leaves by itself (pollUntil), whoever has the dashboard open
  const shown = demo || !state.show.pollUntil || now < state.show.pollUntil;
  const p = demo ? DEMO_POLL : shown ? polls.find((x) => x.id === state.show.poll) : undefined;
  // voting window on the server's clock (lib/serverTime), whatever the OBS PC's clock says
  const open = !!p && pollOpen(p);
  const left = p ? pollLeft(p) : null;
  const [qr, setQr] = useState<string | null>(null);
  const url = `${PUBLIC_SITE}/spectator#${p?.kind === "predict" ? "predict" : "polls"}`;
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
          <motion.div key={p.id} className={`bc-poll${settled ? " is-settled" : ""}${state.replay.pip || new URLSearchParams(location.search).has("pip") ? " is-low" : ""}`} initial={{ opacity: 0, x: 80 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 80 }} transition={{ type: "spring", stiffness: 160, damping: 20 }}>
            <div className="bc-poll-kind">{predict ? "Prediction" : "Poll"} · {settled ? "Result" : open ? (predict ? "Stake your coins" : "Vote now") : "Locked in"}{open && left !== null && <span className="bc-poll-left mono"> · closes in {mmss(left * 1000)}</span>}</div>
            <div className="bc-poll-q">{p.question}</div>
            {p.options.map((o, i) => {
              const n = p.counts?.[i] ?? 0;
              const pct = total ? Math.round((n / total) * 100) : 0;
              return (
                <div key={i} className={`bc-poll-opt${p.answer === i ? " is-answer" : p.answer !== null ? " is-dim" : ""}`}>
                  <motion.span className="bc-poll-fill" animate={{ width: `${pct}%` }} transition={{ type: "spring", stiffness: 80, damping: 18 }} />
                  {p.purpose === "mvp" && photoByName(people, p.ref?.[i] ?? o) && <img className="bc-poll-face" src={photoByName(people, p.ref?.[i] ?? o)!} alt="" />}
                  <span className="bc-poll-o">{o}</span>
                  {predict && !settled && <span className="bc-poll-odds mono">{oddsLabel(oddsFor(p, i))}</span>}
                  <span className="bc-poll-pct mono">{pct}%</span>
                </div>
              );
            })}
            {coins && (
              <div className="bc-poll-pot">
                <img src="/brand/coin-96.webp" alt="" />
                <span><b className="mono">{coinFmt(coins.total)}</b> Indy Coins in the pot{p.house_bonus ? <> · +{coinFmt(p.house_bonus)} from the house</> : null}</span>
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
              <span>{total} vote{total === 1 ? "" : "s"}{open ? <><br />Scan or open <b>{PUBLIC_SITE_HOST}/spectator</b></> : null}</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </Stage>
  );
}

// ---------------------------------------------------------------- Indy Coin leaderboard (results screen)

/** Top Indy Coin holders and the last settled prediction. A view of the Standings scene. */
function CoinBoard({ demo }: { demo?: boolean }) {
  const live = useLeaderboard(8);
  const polls = usePolls() ?? [];
  const rows = demo ? DEMO_BOARD : live ?? [];
  const last = demo ? null : lastSettled(polls);
  const winners = usePollWinners(last, 3);
  if (!rows.length) return (
    <div className="bc-panel bc-coins bc-coins-empty">
      <IndyCoin size={160} quiet />
      <b>The race hasn’t started</b>
      <span>Vote and predict at <span className="gold-text">{PUBLIC_SITE_HOST}/spectator</span> to get on the board</span>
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
      {useLook(state) === "v2" ? <VideoBg src={V2.burst} rate={0.6} dim={0.25} /> : <LahoreStage />}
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
        {/* sized by length so a long name stays on screen (the letter-spacing animation rules out measuring it) */}
        <motion.div className="bc-champ-name gold-text" style={{ fontSize: Math.min(118, Math.floor(1720 / (Math.max(1, (team?.name ?? "Champions").length) * 0.72))) }} initial={{ opacity: 0, scale: 0.8, letterSpacing: "0.4em" }} animate={{ opacity: 1, scale: 1, letterSpacing: "0.06em" }} transition={{ delay: 2.2, duration: 1.2, ease: [0.2, 0.8, 0.2, 1] }}>
          {team?.name ?? "Champions"}
        </motion.div>
        {team && team.players.length > 0 && (
          <motion.div className="bc-champ-players" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 3.2, duration: 0.8 }}>
            {team.players.map((p) => p.name).join("  ·  ")}
          </motion.div>
        )}
      </div>
      <BestPredictor playKey={key} />
    </Stage>
  );
}
