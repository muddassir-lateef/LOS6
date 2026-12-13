// /draft: LOS6 Captains Mode on our own UI, with aoe2cm.net as the backend (lib/cm.ts).
//   /draft               start a set's draft (one map draft and one civ draft per set)
//   /draft?d=ID&as=a     team A's captain (aoe2cm's host)
//   /draft?d=ID&as=b     team B's captain (guest)
//   /draft?d=ID          spectate (and what the broadcast's Draft scene reads)
//   /draft?demo=civs     a made-up draft to preview the screens (no aoe2cm): &bo=3|5 &size=3|4
//                        &step=N (turns already played) &as=a|b (a captain's view)
//                        &ready=0 (before the start: the "I'm ready" step)
// Captain and watch links are public: captains open them on any PC at the venue, no
// sign-in. Starting, practice drafts and resets are for admins (lib/seriesDrafts.ts).

import { SHOW_SIZE, useShowTeams } from "../lib/showTeams";
import { ask } from "../lib/confirm";
import QRCode from "qrcode";
import { Check, ChevronLeft, ChevronRight, Copy, Crown, Dices, Eye, Link2, Loader2, Lock, Map as MapIcon, Plus, RotateCcw, Search, Shield, Swords, Timer, Wifi, WifiOff, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { isDone, isMapDraft, nextTurn, useCmRoom, type CmEvent, type CmState, type Role } from "../lib/cm";
import { ADMIN_MAP, adminMap, CIVS, civEmblem, civPicks, civPortrait, cmPreset, DRAFT_MAPS, draftMaps, mapId, presetId, SHOW_DRAFT_MAPS, type CmKind } from "../lib/cmPresets";
import { findMap, KIND_LABEL, mapIcon, mapPic } from "../lib/maps";
import { sideTeam, updateSeries, useSeries, useTeamsOrPlaceholders, type Series, teamAt, teamSize, isShowMatch } from "../lib/series";
import { isStaff, supabase, useAuth } from "../lib/auth";
import { officialDraft, redraft, startSetDraft, tossFlips, tossLine, useDraftRecord, useSeriesDrafts, type SeriesDraft } from "../lib/seriesDrafts";
import { TeamCrest } from "../lib/teamLogos";
import { useHubState } from "../lib/state";
import { offerUndo } from "../lib/undo";
import { settleTossFight, startTossFight, tossFightLinks, tossResult, useTossFight, voidTossFight, type TossFight } from "../lib/tossFights";
import "../styles/theme.css";
import { game1Map, useAoeDraft, type LiveDraft } from "../lib/draft";
import { catsOf, useCivCats, type CivCat } from "../lib/civCats";
import { CatBuilder, CatCount } from "./DraftCats";
import "./draft.css";
import { SITE_URL } from "../lib/site";

const SITE = SITE_URL;
const q = new URLSearchParams(location.search);

export function DraftPage() {
  useEffect(() => {
    const el = document.documentElement, before = el.getAttribute("data-theme");
    el.setAttribute("data-theme", "dark");
    document.title = "Captains' draft · LOS6";
    return () => { if (before) el.setAttribute("data-theme", before); else el.removeAttribute("data-theme"); };
  }, []);
  const id = q.get("d") ?? "";
  const as = q.get("as");
  const role: Role = as === "a" ? "HOST" : as === "b" ? "GUEST" : "SPEC";
  // One link, both stages: the address stays the set's link while the page moves from the map draft to the civ
  // draft in place (no reload). `peek` looks back at the finished map draft from the civ draft, read-only.
  const [stage, setStage] = useState<{ cur: string; maps: string | null; moved: boolean }>({ cur: id, maps: null, moved: false });
  const [peek, setPeek] = useState(false);
  const toCivs = (civId: string) => {
    setPeek(false);
    setStage((s) => ({ cur: civId, maps: s.cur, moved: true }));
  };
  const room = peek && stage.maps
    ? <Room key={`peek-${stage.maps}`} id={stage.maps} want="SPEC" peek onBack={() => setPeek(false)} />
    : <Room key={stage.cur} id={stage.cur} want={role} onNext={toCivs} entered={stage.moved} onPeekMaps={(maps) => { setStage((s) => ({ ...s, maps })); setPeek(true); }} />;
  return (
    <div className="cm">
      <div className="cm-bg" aria-hidden />
      {id || q.get("demo") ? room : <Lobby />}
    </div>
  );
}

/** back: a "Back" link to the spectator view (people watching; captains stay on the draft). */
function TopBar({ children, back }: { children?: React.ReactNode; back?: boolean }) {
  return (
    <header className="cm-top">
      {back && <a href="/" className="cm-chip cm-back" title="Back to the spectator view"><ChevronLeft size={16} /> <span>Back</span></a>}
      <a href="/draft" className="cm-brand"><img src="/brand/logo-icon-96.webp" alt="" /><span><b>Captains' draft</b><em>League of Shaheens VI</em></span></a>
      <div className="cm-top-right"><a className="cm-help" href="/help/captains" target="_blank" rel="noreferrer">How the draft works</a>{children}</div>
    </header>
  );
}

// ------------------------------------------------------------------ lobby: start a draft (admins)
// Each set has one official draft in two stages: the map draft, then the civ draft, on the same
// captain links (the map draft's page moves everyone on to the civ draft when it's finished).
// Starting it fixes those links for the set and puts it on the broadcast's Draft scene; it stays
// until an admin resets a stage. Practice drafts are test runs: they never count or reach the stream.

const draftLabel = (kind: CmKind) => (kind === "maps" ? "map draft" : "civ draft");

/** The toss fight on the draft page: the fighters' links, the watch link for the stream, its progress, and the
 *  crew's fallbacks (settle it by hand, cancel it, or a plain coin toss). */
function TossPanel({ fight, won, busy, onFight, onCoin, onDraft, onErr, autoStart, onAutoStart, pinned, onPin }: {
  fight: TossFight | null; won: ReturnType<typeof tossResult>; busy: boolean;
  /** this toss fight is the one pinned to the OBS Toss Fight scene; onPin(true) pins it, onPin(false) goes back to the newest */
  pinned: boolean; onPin: (on: boolean) => void;
  onFight: () => void; onCoin: () => void; onDraft: () => void; onErr: (e: string | null) => void;
  autoStart: boolean; onAutoStart: (v: boolean) => void;
}) {
  const [links, setLinks] = useState<{ linkA: string; linkB: string; watch: string } | null>(null);
  const [settle, setSettle] = useState(false);
  useEffect(() => { setLinks(null); if (fight) void tossFightLinks(fight).then(setLinks); }, [fight?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!fight) {
    return (
      <div className="cm-toss-panel">
        <button className="cm-btn gold big" disabled={busy} onClick={onFight}>{busy ? <Loader2 className="spin" size={18} /> : <Swords size={18} />} Start the toss fight</button>
        <button className="cm-chip" disabled={busy} onClick={onCoin}><Dices size={14} /> Coin toss instead</button>
      </div>
    );
  }
  const copy = (t: string) => void navigator.clipboard?.writeText(t);
  const row = (label: string, url: string) => (
    <div className="cm-toss-link"><b>{label}</b><input readOnly value={url} onFocus={(e) => e.currentTarget.select()} /><button className="cm-chip" onClick={() => copy(url)}><Copy size={13} /> Copy</button></div>
  );
  const winner = fight.winner ? (fight.winner === "a" ? fight.team_a : fight.team_b) : null;
  return (
    <div className="cm-toss-panel">
      <div className="cm-toss-onair">
        {pinned
          ? <><span className="cm-live">On stream</span><span>The OBS <b>Toss Fight</b> scene shows this one, whatever set is on air.</span><button className="cm-chip" onClick={() => onPin(false)}>Unpin</button></>
          : <><button className="cm-btn gold" onClick={() => onPin(true)}><Eye size={15} /> Show on stream</button><span>Puts this toss fight on the OBS <b>Toss Fight</b> scene. The set on air, its scoreboard and overlays stay as they are.</span></>}
      </div>
      {fight.status === "waiting" && <p><Swords size={15} /> <b>Toss fight: {fight.team_a} vs {fight.team_b}.</b> Send each team its link; one player each opens it, picks a fighter and plays.</p>}
      {fight.status === "decided" && <p><Crown size={15} /> <b>{winner} won the toss fight.</b> Waiting for them to choose host or guest…{fight.disputed ? " (the two fighters reported different winners: settle it below)" : ""}</p>}
      {won && <p><Crown size={15} /> <b>{won.winnerName} won the toss fight</b> and chose to be the <b>{fight.choice}</b>: {won.host} hosts (bans first, first civ), {won.guest} picks the first map.{fight.disputed ? " (disputed: check it)" : ""}</p>}
      <label className="cm-practice"><input type="checkbox" checked={autoStart} onChange={(e) => onAutoStart(e.target.checked)} /><span><b>Start the draft by itself</b> when the winner chooses (keep this page open); the fighters are taken to it</span></label>
      {links && fight.status !== "chosen" && (
        <div className="cm-toss-links">
          {row(fight.team_a, links.linkA)}
          {row(fight.team_b, links.linkB)}
          {row("Watch (stream)", links.watch)}
        </div>
      )}
      <div className="cm-link-act">
        {won && <button className="cm-btn gold big" disabled={busy} onClick={onDraft}>{busy ? <Loader2 className="spin" size={18} /> : <Plus size={18} />} Start draft: {won.host} hosts</button>}
        <button className="cm-chip" onClick={() => setSettle((v) => !v)}><Shield size={13} /> Settle by hand</button>
        <button className="cm-chip" disabled={busy} onClick={async () => { if (await ask("Cancel this toss fight? Its links stop working; you can start a new one or use the coin toss.")) { try { await voidTossFight(fight.id); } catch (e) { onErr((e as Error).message); } } }}><X size={13} /> Cancel it</button>
        <button className="cm-chip" disabled={busy} onClick={onCoin}><Dices size={14} /> Coin toss instead</button>
      </div>
      {settle && (
        <div className="cm-toss-settle">
          <span>Winner, and their choice:</span>
          {(["a", "b"] as const).flatMap((w) => (["host", "guest"] as const).map((c) => (
            <button key={w + c} className="cm-chip" onClick={async () => { try { await settleTossFight(fight.id, w, c); setSettle(false); } catch (e) { onErr((e as Error).message); } }}>
              {w === "a" ? fight.team_a : fight.team_b} · {c}
            </button>
          )))}
        </div>
      )}
    </div>
  );
}

function Lobby() {
  const auth = useAuth();
  const isAdmin = isStaff(auth.profile);
  const series = useSeries();
  const teams = useTeamsOrPlaceholders(6);
  const show = useShowTeams();
  const showReady = show.every((t) => t.players.length === SHOW_SIZE);
  const drafts = useSeriesDrafts();
  const [pick, setPick] = useState<string | null>(null);
  const [practice, setPractice] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [made, setMade] = useState<SeriesDraft | null>(null);

  const rows = useMemo(() => {
    if (!series) return [];
    const name = (s: Series, side: "a" | "b") => teamAt(teams, sideTeam(s, side, series, teams.length))?.name ?? null;
    // the show match too (4v4: four civ picks a team), once both show teams have their four players
    return series.filter((s) => s.stage !== "show" || (isShowMatch(s) && showReady)).map((s) => ({ s, a: name(s, "a"), b: name(s, "b") }));
  }, [series, teams, showReady]);
  const open = rows.filter((r) => r.s.status !== "done");
  const sel = rows.find((r) => r.s.id === pick) ?? null;
  const ready = !!sel?.a && !!sel?.b;
  const offMaps = sel ? officialDraft(drafts, sel.s.id, "maps") : null;
  const offCivs = sel ? officialDraft(drafts, sel.s.id, "civs") : null;
  const official = offMaps && offCivs && offMaps.next_draft === offCivs.draft_id ? offMaps : null;
  // the toss fight: a fresh set (the Grand Final too) or a practice run decides its sides with a Wehle Warriors match
  const needsToss = !!sel && (practice || (!offMaps && !offCivs));
  const toss = useTossFight(needsToss ? sel!.s.id : null, practice);
  // which toss fight the OBS Toss Fight scene shows (pinned here; otherwise the newest)
  const hub = useHubState();
  const pinnedToss = hub.state.show.tossShow ?? null;
  const pinToss = (id: string | null, label: string) => {
    const was = pinnedToss;
    hub.patch({ show: { tossShow: id } });
    offerUndo(label, () => hub.patch({ show: { tossShow: was } }));
  };
  const tossWon = toss ? tossResult(toss) : null;
  // when the winner chooses, the draft starts by itself (the fighters' pages then take them to it)
  const [autoStart, setAutoStart] = useState(true);
  const autoDone = useRef<string | null>(null);
  useEffect(() => {
    if (!autoStart || !toss || !tossWon || busy || autoDone.current === toss.id || toss.disputed) return;
    autoDone.current = toss.id;
    void start({ host: tossWon.host, guest: tossWon.guest, winner: tossWon.winnerName });
  }, [autoStart, toss?.id, toss?.status, tossWon?.host]); // eslint-disable-line react-hooks/exhaustive-deps

  async function startFight() {
    if (!sel?.a || !sel.b) return;
    setBusy(true); setErr(null);
    try { await startTossFight(sel.s.id, sel.a, sel.b, practice); } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }

  /** The set's sides were just swapped (its host is Team A): a scoreboard showing it in the old order swaps too, so
   *  the names, colours and score stay with their teams (the stream's Draft scene and score read the scoreboard). */
  const followSwap = async (seriesId: string, oldA: string, oldB: string) => {
    const sb = hub.state.scoreboard;
    if (sb.teamA === oldA && sb.teamB === oldB) hub.patch({ scoreboard: { teamA: sb.teamB, teamB: sb.teamA, colorA: sb.colorB, colorB: sb.colorA, scoreA: sb.scoreB, scoreB: sb.scoreA } });
    // camera seat names set by hand for this set pointed at the old sides: back to the line-up
    if (hub.state.show.seats?.series === seriesId) hub.patch({ show: { seats: { series: null, names: {} } } });
    // anything already saved by side for this set (a line-up filled in early): flip it with the set
    const { data: games } = await supabase.from("series_games").select("game, winner, civs").eq("series_id", seriesId);
    for (const g of (games ?? []) as { game: number; winner: "a" | "b" | null; civs: { side: "a" | "b" }[] }[]) {
      await supabase.from("series_games").update({
        winner: g.winner === "a" ? "b" : g.winner === "b" ? "a" : null,
        civs: (g.civs ?? []).map((c) => ({ ...c, side: c.side === "a" ? "b" : "a" })),
      }).eq("series_id", seriesId).eq("game", g.game);
    }
  };
  /** The set's sides swap (the host becomes Team A), its score with them, and everything that follows its sides. */
  const swapSides = async (s: Series, a: number, b: number, oldA: string, oldB: string) => {
    await updateSeries(s.id, { team_a: b, team_b: a, score_a: s.score_b, score_b: s.score_a });
    await followSwap(s.id, oldA, oldB);
  };

  async function start(fromFight?: { host: string; guest: string; winner: string }) {
    if (!sel?.a || !sel.b) return;
    setBusy(true); setErr(null);
    try {
      if (fromFight) {
        // the toss fight decided it: its winner chose host or guest
        const row = await startSetDraft({ seriesId: sel.s.id, code: sel.s.code, bestOf: sel.s.best_of, size: teamSize(sel.s), host: fromFight.host, guest: fromFight.guest, practice, by: auth.profile?.id ?? null, toss: fromFight.winner }, drafts);
        if (fromFight.host === sel.b && !practice && series) {
          const a = sideTeam(sel.s, "a", series, teams.length), b = sideTeam(sel.s, "b", series, teams.length);
          if (a !== null && b !== null) await swapSides(sel.s, a, b, sel.a, sel.b);
        }
        setMade(row); setBusy(false); return;
      }
      // A fresh set (or a practice run): a coin toss decides the sides. The winner is the host (Team A: first ban, first
      // civ). The set's sides are swapped to match once its drafts are recorded, so score, stream, cabins and intel
      // (which all take the host as Team A) follow it; a set with a draft already keeps its sides.
      // The Grand Final tosses too (the toss fight, or this coin as its fallback).
      const toss = practice || (!offMaps && !offCivs);
      const flip = toss && tossFlips();
      const [host, guest] = flip ? [sel.b, sel.a] : [sel.a, sel.b];
      const row = await startSetDraft({ seriesId: sel.s.id, code: sel.s.code, bestOf: sel.s.best_of, size: teamSize(sel.s), host, guest, practice, by: auth.profile?.id ?? null, toss: toss ? host : null }, drafts);
      if (flip && !practice && series) {
        const a = sideTeam(sel.s, "a", series, teams.length), b = sideTeam(sel.s, "b", series, teams.length);
        if (a !== null && b !== null) await swapSides(sel.s, a, b, sel.a, sel.b);
      }
      setMade(row);
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }
  async function reset(kind: CmKind) {
    const old = kind === "maps" ? offMaps : offCivs;
    if (!sel?.a || !sel.b || !old || !official) return;
    if (!(await ask(`Reset the ${sel.s.code} ${draftLabel(kind)}?\n\nThe current ${draftLabel(kind)} stops counting and a fresh one replaces it. Captains still on the old links are sent to the new one, and the stream switches to it.`))) return;
    setBusy(true); setErr(null);
    try {
      const row = await redraft(old, { seriesId: sel.s.id, code: sel.s.code, kind, bestOf: sel.s.best_of, size: teamSize(sel.s), host: sel.a, guest: sel.b, by: auth.profile?.id ?? null });
      setMade(kind === "maps" ? row : { ...official, next_draft: row.draft_id });
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }

  if (auth.loading) return (<><TopBar /><div className="cm-wait"><Loader2 className="spin" /> Checking who you are…</div></>);
  if (!isAdmin) return (
    <>
      <TopBar />
      <main className="cm-lobby">
        <section className="cm-gate">
          <Lock size={22} />
          <b>Only admins and the broadcast crew start drafts</b>
          <p className="cm-muted center">Captains: open the link or scan the QR code the crew gives you. It drops you straight into your seat.</p>
          {auth.session ? <p className="cm-muted center">You are signed in, but not as an admin or crew member.</p>
            : <button className="cm-btn gold" onClick={auth.signIn}>Crew sign-in (Discord)</button>}
        </section>
      </main>
    </>
  );

  if (made) return (<><TopBar /><main className="cm-lobby"><Share d={made} onBack={() => setMade(null)} /></main></>);

  const done = (sid: string) => (drafts ?? []).filter((r) => r.series_id === sid && !r.practice && !r.voided_at);

  return (
    <>
      <TopBar>{(["maps", "civs"] as const).map((k) => presetId(k, sel?.s.best_of, teamSize(sel?.s)) && <a key={k} className="cm-chip" href={`https://aoe2cm.net/preset/${presetId(k, sel?.s.best_of, teamSize(sel?.s))}`} target="_blank" rel="noreferrer"><Link2 size={14} /> {k === "maps" ? "Map" : "Civ"} preset</a>)}</TopBar>
      <main className="cm-lobby">
        <section className="cm-hero">
          <p className="cm-kicker">Start a draft</p>
          <h1>Two captains, one board.</h1>
          <p className="cm-lead">Pick the set. Each captain gets one link for the whole draft: the map draft first, then straight on to the civ draft. The stream follows it.</p>
        </section>

        <div className="cm-kinds stages" aria-label="The two stages of a set's draft">
          <div className="cm-kind orn">
            <b><i className="cm-stage-n">1</i> Map draft</b>
            {sel && teamSize(sel.s) >= 4
              ? <><span>Once per set. {ADMIN_MAP} is game 1 (the admin map), then each team bans one map and picks one.</span><em><Shield size={13} /> 1 ban · <Crown size={13} /> 1 pick each</em></>
              : sel && sel.s.best_of >= 5
                ? <><span>Once per set, all ten maps. Each team bans two and picks two, then the draft picks game 1 at random from the last two maps.</span><em><Shield size={13} /> 2 bans · <Crown size={13} /> 2 picks each · <Dices size={13} /> random game 1</em></>
                : <><span>Once per set, all ten maps. Each team bans three and picks one (two each in the Bo5 final), then the draft picks game 1 at random from the last two maps.</span><em><Shield size={13} /> 3 bans · <Crown size={13} /> 1 pick each · <Dices size={13} /> random game 1</em></>}
          </div>
          <ChevronRight className="cm-stage-arrow" aria-hidden />
          <div className="cm-kind orn">
            <b><i className="cm-stage-n">2</i> Civ draft</b>
            <span>Once per set. Two bans each, then a civ for every player in every game, so nobody plays the same civ twice in the set{sel ? ` (${teamSize(sel.s)} players × ${sel.s.best_of} games)` : " (3v3 Bo3: 9, Bo5 final: 15, 4v4 show match: 12)"}. No mirrors.</span>
            <em><Shield size={13} /> 2 bans · <Crown size={13} /> {sel ? civPicks(sel.s.best_of, teamSize(sel.s)) : 9} picks each</em>
          </div>
        </div>

        <h2 className="cm-h2">Which set?</h2>
        {!series ? <p className="cm-muted"><Loader2 className="spin" size={16} /> Loading the schedule…</p> : (
          <div className="cm-series">
            {open.map(({ s, a, b }) => {
              const d = done(s.id).sort((x, y) => x.kind.localeCompare(y.kind)).reverse();
              return (
                <button key={s.id} className="cm-ser" aria-pressed={pick === s.id} disabled={!a || !b} onClick={() => setPick(s.id)}>
                  <span className="cm-ser-code">{s.code}<em>Bo{s.best_of}</em></span>
                  <span className="cm-ser-teams">
                    <span className="cm-ser-team"><TeamCrest name={a} className="cm-crest" /><span>{a ?? s.seed_a ?? "TBD"}</span></span>
                    <span className="cm-ser-team"><TeamCrest name={b} className="cm-crest" /><span>{b ?? s.seed_b ?? "TBD"}</span></span>
                  </span>
                  {d.length > 0 && (
                    <span className="cm-ser-done" aria-label="Drafted">
                      {d.map((r) => <i key={r.id}><Check size={10} />{r.kind === "maps" ? "Maps" : "Civs"}</i>)}
                    </span>
                  )}
                  {s.status === "live" && <span className="cm-live">Live</span>}
                </button>
              );
            })}
            {!open.length && <p className="cm-muted">No sets left to draft.</p>}
          </div>
        )}

        <div className="cm-start">
          {sel && (!official || practice) && (<p><Swords size={15} /> A <b>toss fight</b> decides the sides: one player from each team plays a Wehle Warriors match, and the winner chooses to be the <b>host</b> (Team A: bans first, picks the first civ) or the <b>guest</b> (picks the first map). The coin toss is still there if the fight can't happen.</p>)}
          <label className="cm-practice">
            <input type="checkbox" checked={practice} onChange={(e) => setPractice(e.target.checked)} />
            <span><b>Practice draft</b> · a test run: never counts, never on stream</span>
          </label>
          {official && !practice ? (
            <div className="cm-already">
              <p><Check size={16} /> {sel!.s.code} already has its draft ({new Date(official.created_at).toLocaleString("en-GB", { weekday: "short", hour: "numeric", minute: "2-digit" })}).</p>
              <div className="cm-link-act">
                <button className="cm-btn gold" onClick={() => setMade(official)}><Link2 size={16} /> Captain links</button>
                <a className="cm-chip" href={`/draft?d=${official.draft_id}`}><Eye size={14} /> Watch</a>
                {(["maps", "civs"] as const).map((k) => (
                  <button key={k} className="cm-btn danger" disabled={busy} onClick={() => reset(k)} aria-label={`Void the ${draftLabel(k)} and start it again (admins and crew)`}>
                    {busy ? <Loader2 className="spin" size={16} /> : <RotateCcw size={16} />} Reset {draftLabel(k)}
                  </button>
                ))}
              </div>
            </div>
          ) : needsToss && ready ? (
            <TossPanel fight={toss} won={tossWon} busy={busy} onFight={startFight} onCoin={() => start()} autoStart={autoStart} onAutoStart={setAutoStart}
              pinned={!!toss && pinnedToss === toss.id} onPin={(on) => toss && pinToss(on ? toss.id : null, on ? `Toss Fight scene: ${toss.team_a} vs ${toss.team_b}` : "Toss Fight scene follows the newest toss fight")}
              onDraft={() => tossWon && start({ host: tossWon.host, guest: tossWon.guest, winner: tossWon.winnerName })}
              onErr={setErr} />
          ) : (
            <button className="cm-btn gold big" disabled={!ready || busy} onClick={() => start()}>
              {busy ? <Loader2 className="spin" size={18} /> : <Plus size={18} />} Start {practice ? "practice " : ""}draft{!practice && offMaps && offCivs ? " (joins its two drafts)" : !practice && (offMaps || offCivs) ? ` (makes the ${offMaps ? "civ" : "map"} draft)` : ""}
            </button>
          )}
          {err && <p className="cm-err">{err}</p>}
        </div>

        {(drafts?.length ?? 0) > 0 && (
          <section className="cm-recent">
            <h2 className="cm-h2">Recent drafts</h2>
            {drafts!.slice(0, 12).map((r) => {
              const code = series?.find((s) => s.id === r.series_id)?.code ?? "";
              return (
                <div key={r.id} className={`cm-rec ${r.voided_at ? "voided" : ""}`}>
                  {r.kind === "maps" ? <MapIcon size={16} /> : <Swords size={16} />}
                  <span className="cm-rec-t">{code} · {draftLabel(r.kind)} · {r.host} vs {r.guest}
                    <em>{new Date(r.created_at).toLocaleString("en-GB", { weekday: "short", hour: "numeric", minute: "2-digit" })}{r.practice ? " · Practice" : r.voided_at ? " · Reset, replaced" : " · Official"}</em>
                  </span>
                  <button className="cm-chip" onClick={() => setMade(r)}><Link2 size={14} /> Links</button>
                  <a className="cm-chip" href={`/draft?d=${r.draft_id}`}><Eye size={14} /> Watch</a>
                </div>
              );
            })}
          </section>
        )}
      </main>
    </>
  );
}

function useQr(url: string) {
  const [src, setSrc] = useState("");
  useEffect(() => { QRCode.toDataURL(url, { margin: 1, width: 240, color: { dark: "#1a110b", light: "#f6ecd8" } }).then(setSrc); }, [url]);
  return src;
}

function CopyBtn({ text, label = "Copy" }: { text: string; label?: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button className="cm-chip" onClick={() => navigator.clipboard?.writeText(text).then(() => { setOk(true); setTimeout(() => setOk(false), 1500); })}>
      {ok ? <Check size={14} /> : <Copy size={14} />} {ok ? "Copied" : label}
    </button>
  );
}

function LinkCard({ tone, title, who, url }: { tone: "a" | "b" | "spec"; title: string; who: string | null; url: string }) {
  const qr = useQr(url);
  return (
    <div className={`cm-link ${tone} orn`}>
      <div className="cm-link-head">{who ? <TeamCrest name={who} className="cm-crest lg" /> : <Eye size={28} />}<span><em>{title}</em><b>{who ?? "Spectators & stream"}</b></span></div>
      {qr && <img className="cm-qr" src={qr} alt="" />}
      <code>{url.replace(/^https?:\/\//, "")}</code>
      <div className="cm-link-act"><CopyBtn text={url} /><a className="cm-chip" href={url} target="_blank" rel="noreferrer"><Link2 size={14} /> Open</a></div>
    </div>
  );
}

function Share({ d, onBack }: { d: SeriesDraft; onBack: () => void }) {
  const base = `${SITE}/draft?d=${d.draft_id}`;
  return (
    <section className="cm-share">
      <button className="cm-back" onClick={onBack}><ChevronLeft size={16} /> All sets</button>
      <p className="cm-kicker">{d.next_draft ? "Map draft, then civ draft" : d.kind === "maps" ? "Map draft" : "Civ draft"}{d.practice ? " · practice" : ""}{d.voided_at ? " · reset (replaced)" : " ready"}</p>
      <h1 className="cm-vs-h">{d.host} <img className="cm-vs" src="/brand/vs.webp" alt="versus" /> {d.guest}</h1>
      {d.coin_toss && <p className="cm-toss"><Dices size={18} /> <span><b>{d.coin_toss} won the toss.</b> {tossLine(d.host, d.guest, d.kind === "maps")}</span></p>}
      <p className="cm-lead">Each captain opens their own link (or scans it) and presses I'm ready. Each turn has 30 seconds, then aoe2cm picks at random.{d.next_draft ? " When the map draft is finished, the same link goes straight on to the civ draft." : ""}</p>
      <div className="cm-links">
        <LinkCard tone="a" title="Team A captain" who={d.host} url={`${base}&as=a`} />
        <LinkCard tone="b" title="Team B captain" who={d.guest} url={`${base}&as=b`} />
        <LinkCard tone="spec" title="Watch" who={null} url={base} />
      </div>
      <p className="cm-muted center">{d.practice ? "Practice drafts stay off the stream." : "This draft is on the stream’s Draft scene now."} Draft code <code>{d.draft_id}</code> <CopyBtn text={d.draft_id} label="Copy code" /></p>
    </section>
  );
}

// ------------------------------------------------------------------ the draft room
// aoe2cm's layout in LOS6 colours, the same for captains and spectators: the title, every turn
// in a row, the two captains facing each other with their picks and bans as square tiles, a line
// saying whose turn it is (with the clock), then the pool as a box of tiles. For captains it fits
// one screen, sized to the window; one click locks a choice in.

type Opt = { id: string; name: string; img: string; badge?: string; sub?: string };
const mapOpt = (n: string): Opt => { const m = findMap(n); return { id: mapId(n), name: n, img: m ? mapPic(m.slug) : "", sub: m ? KIND_LABEL[m.kind] : "" }; };
const MAP_OPTS: Opt[] = DRAFT_MAPS.map(mapOpt);
/** Every map either pool uses (the show match keeps the older one), so any draft's choices can be shown. */
const ALL_MAP_OPTS: Opt[] = [...new Set([...DRAFT_MAPS, ...SHOW_DRAFT_MAPS])].map(mapOpt);
/** The maps in this draft's own pool (the tournament's or the show match's). */
const poolOpts = (state: CmState): Opt[] => {
  const ids = (state.preset.pools?.[0]?.draftOptions as { id: string }[] | undefined)?.map((o) => o.id);
  return ids?.length ? ALL_MAP_OPTS.filter((o) => ids.includes(o.id)) : MAP_OPTS;
};
const CIV_OPTS: Opt[] = CIVS.map((c) => ({ id: c, name: c, img: civPortrait(c), badge: civEmblem(c) }));
const optOf = (isMaps: boolean, id: string): Opt =>
  (isMaps ? ALL_MAP_OPTS : CIV_OPTS).find((o) => o.id === id) ?? { id, name: id, img: isMaps ? "" : civPortrait(id), badge: isMaps ? undefined : civEmblem(id) };

/** a turn's team: a (host), b (guest), or n: the draft's own turn (the tournament map draft's random game 1) */
const sideOf = (p: string) => (p === "HOST" ? "a" : p === "GUEST" ? "b" : "n");
const nameOf = (names: { a: string; b: string }, p: string) => (sideOf(p) === "n" ? "The draft" : names[sideOf(p) as "a" | "b"]);
const verb = (a?: string) => ((a ?? "").toLowerCase() === "ban" ? "ban" : "pick");

/** A long name (Burgundians, Lithuanians) is set a little smaller so it fits on its tile instead of being cut. */
const fitName = (name: string) => (name.length > 8 ? { fontSize: `${Math.max(0.8, 8.5 / name.length).toFixed(2)}em` } : undefined);

/** ?demo: a made-up draft at a fixed moment, to preview the screens without aoe2cm. */
function demoState(): CmState | null {
  const kind = q.get("demo");
  if (kind !== "civs" && kind !== "maps") return null;
  const bo = Number(q.get("bo")) || 3, size = Number(q.get("size")) || 3;
  const preset = { ...cmPreset(kind, bo, size), name: `LOS6 M1 · ${kind === "maps" ? "Map" : "Civ"} draft · demo` } as unknown as CmState["preset"];
  const pool = kind === "maps" ? draftMaps(size).map(mapId) : [...CIVS].sort((x, y) => ((x.length * 7 + x.charCodeAt(1)) % 13) - ((y.length * 7 + y.charCodeAt(1)) % 13));
  const step = Math.min(preset.turns.length, Math.max(0, Number(q.get("step") ?? 5)));
  const events: CmEvent[] = preset.turns.slice(0, step).map((t, i) => ({ player: t.player, executingPlayer: t.player, actionType: t.action.toLowerCase(), chosenOptionId: pool[i], isRandomlyChosen: i === 7 }));
  return { nameHost: "Lahore Samurai", nameGuest: "Peshawar Huskarls", hostConnected: true, guestConnected: true, hostReady: true, guestReady: true, events, preset };
}

type RoomProps = {
  id: string; want: Role;
  /** the map draft is done: carry on to its civ draft on this page */
  onNext?: (civId: string) => void;
  /** arrived here from the map draft (plays the stage's entrance) */
  entered?: boolean;
  /** the civ draft: look back at its finished map draft */
  onPeekMaps?: (mapId: string) => void;
  /** looking back at the map draft from the civ draft */
  peek?: boolean; onBack?: () => void;
};

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

function Room({ id, want, onNext, entered, onPeekMaps, peek, onBack }: RoomProps) {
  const demoBase = useMemo(demoState, []);
  const [demoReady, setDemoReady] = useState(false);
  // ?demo&ready=0: before the start, the other captain not ready yet
  const demo = demoBase && q.get("ready") === "0" ? { ...demoBase, events: [], hostReady: want === "HOST" && demoReady, guestReady: want === "GUEST" && demoReady } : demoBase;
  const room = useCmRoom(demoBase ? "" : id, want);
  const state = demo ?? room.state;
  const me: Role = demo ? want : room.me;
  const clock = demo ? 21 : room.clock;
  const conn = demo ? "live" : room.conn;
  const auth = useAuth();
  const isAdmin = isStaff(auth.profile);
  const teams = useTeamsOrPlaceholders(6);
  const [sending, setSending] = useState<string | null>(null); // option being locked in
  const rec = useDraftRecord(id);
  const allSeries = useSeries() ?? [];

  const isMaps = isMapDraft(state);
  const turn = nextTurn(state);
  const done = isDone(state);
  const started = !!state && state.hostReady && state.guestReady;
  const captain = me !== "SPEC";
  const myTurn = !!turn && started && captain && turn.executingPlayer === me;
  const showTeams = useShowTeams();
  const color = (name?: string) => [...teams, ...showTeams].find((t) => t.name === name)?.color;
  const allDrafts = useSeriesDrafts();

  // One link for the set: a finished map draft carries on to the civ draft on this same page. Watching it finish,
  // everyone gets a few seconds on the maps first; opening the link later goes straight to the civ draft.
  const nextId = isMaps && rec && !peek ? rec.next_draft ?? (!rec.practice ? officialDraft(allDrafts, rec.series_id, "civs")?.draft_id ?? null : null) : null;
  const sawRunning = useRef(false);
  if (state && !done) sawRunning.current = true;
  const [goIn, setGoIn] = useState<number | null>(null);
  useEffect(() => {
    if (!done || !nextId || !onNext) return;
    if (!sawRunning.current) { onNext(nextId); return; }
    // the tournament's map draft ends on the drawn game 1: a longer look at it before the civ draft
    let n = state?.preset.turns.some((t) => t.player === "NONE") ? 8 : 4;
    setGoIn(n);
    const t = setInterval(() => { n -= 1; setGoIn(n); if (n <= 0) { clearInterval(t); onNext(nextId); } }, 1000);
    return () => clearInterval(t);
  }, [done, nextId, onNext]);

  // lock-in: the turn that just landed gets its moment (not the ones already there when the page opened)
  const seen = useRef<number | null>(null);
  const nEvents = state?.events.length ?? 0;
  if (state && seen.current === null) seen.current = nEvents;
  const fresh = seen.current !== null && nEvents > seen.current ? nEvents - 1 : -1;

  // The civ draft shows the set's maps: from the map draft that leads here (or the set's official one).
  const mapRow = !isMaps && state && rec ? allDrafts?.find((r) => r.next_draft === id) ?? (!rec.practice ? officialDraft(allDrafts, rec.series_id, "maps") : null) : null;
  const savedMaps = (mapRow?.result ?? null) as LiveDraft | null;
  const liveMaps = useAoeDraft(savedMaps || demoBase ? "" : mapRow?.draft_id ?? "");
  const mapDraft = demoBase && !isMaps ? (q.get("size") === "4" ? DEMO_SHOW_MAPS : DEMO_MAPS) : savedMaps ?? liveMaps.draft;
  // the set's admin map: the show match's Arabia; the tournament has none (game 1 is the map draft's random pick)
  const setSeries = rec ? allSeries.find((x) => x.id === rec.series_id) : undefined;
  const admin = adminMap(setSeries ? teamSize(setSeries) : Number(q.get("size")) || 3);
  const firstMap = game1Map(mapDraft, admin);

  // Dota-style search (civs and maps): type anywhere to filter; the grid stays put, the rest fades.
  const [query, setQuery] = useState("");
  // the captain's own categories (pages/DraftCats.tsx): built before the civ draft, its filters and dots
  const [role, setRole] = useState<string>("all");
  const [cats, setCats] = useCivCats(captain && state && !isMaps ? (me === "HOST" ? state.nameHost : state.nameGuest) : null);
  const [hl, setHl] = useState(0);
  const [primed, setPrimed] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => { setHl(0); setPrimed(false); }, [query, role]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.ctrlKey || e.metaKey || e.altKey || t === search.current || t?.closest("input, textarea, select")) return;
      if (/^[a-z]$/i.test(e.key)) { search.current?.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // The categories step before the civ draft has a time limit (the crew's "Civ draft: time for categories", in the
  // dashboard's Draft card): it counts from when this page reaches the step; at zero, a captain who isn't ready yet is
  // made ready, so the civ draft starts by itself. Their categories so far are kept.
  const prepSecs = useHubState().state.timing.civPrepSecs;
  const inPrep = !!state && !isMaps && !started && !(state.events.length) && !done && !peek;
  const [prepEnds, setPrepEnds] = useState<number | null>(null);
  const [prepNow, setPrepNow] = useState(() => Date.now());
  useEffect(() => { if (inPrep && prepSecs > 0 && prepEnds === null) setPrepEnds(Date.now() + prepSecs * 1000); }, [inPrep, prepSecs, prepEnds]);
  useEffect(() => { if (!inPrep || prepEnds === null) return; const t = window.setInterval(() => setPrepNow(Date.now()), 500); return () => window.clearInterval(t); }, [inPrep, prepEnds]);
  const prepLeft = inPrep && prepEnds !== null ? Math.max(0, Math.ceil((prepEnds - prepNow) / 1000)) : null;
  const autoReadied = useRef(false);
  const myReady = !!state && (me === "HOST" ? state.hostReady : me === "GUEST" ? state.guestReady : true);
  useEffect(() => {
    if (prepLeft !== 0 || autoReadied.current || !captain || myReady || demoBase) return;
    autoReadied.current = true;
    room.ready();
  }, [prepLeft, captain, myReady]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!state) return (<><TopBar /><div className="cm-wait">{conn === "lost" ? <><WifiOff /> Can't reach aoe2cm.net. Retrying…</> : <><Loader2 className="spin" /> Joining the draft…</>}</div></>);

  const taken = new Map<string, CmEvent>();
  state.events.forEach((e) => e.chosenOptionId && taken.set(e.chosenOptionId, e));
  const names = { a: state.nameHost, b: state.nameGuest };
  const whoTurn = turn ? nameOf(names, turn.player) : "";
  const randomTurn = !!turn && sideOf(turn.player) === "n";
  const g1Event = state.events.find((e) => sideOf(e.player) === "n" && e.chosenOptionId);
  const randomG1 = g1Event ? optOf(true, g1Event.chosenOptionId!).name : null;
  const hasRandom = state.preset.turns.some((t) => sideOf(t.player) === "n");
  // the two maps the draw is between: the ones neither team banned or picked
  const g1CandsOf = () => isMaps && hasRandom ? pool.filter((o) => { const e = taken.get(o.id); return !e || sideOf(e.player) === "n"; }) : [];
  const as = want === "HOST" ? "&as=a" : want === "GUEST" ? "&as=b" : "";
  // the civ pool, with what the search matches (in the pool's own order)
  const pool = isMaps ? poolOpts(state) : CIV_OPTS;
  const qn = query.trim().toLowerCase();
  const matchOf = (o: Opt) => {
    const cat = isMaps || role === "all" ? null : cats.find((c) => c.id === role);
    if (cat && !cat.civs.includes(o.name)) return false;
    return !qn || o.name.toLowerCase().split(/\s+/).some((w) => w.startsWith(qn)) || o.name.toLowerCase().includes(qn) || (isMaps && !!o.sub && o.sub.toLowerCase().startsWith(qn));
  };
  const filtering = !!qn || (!isMaps && cats.some((c) => c.id === role));
  const hits = filtering ? pool.filter((o) => matchOf(o) && !taken.has(o.id)) : [];
  const hlOpt = hits.length ? hits[Math.min(hl, hits.length - 1)] : null;
  const teamPicks = (side: "a" | "b") => state.events.filter((e) => e.chosenOptionId && verb(e.actionType) === "pick" && sideOf(e.player) === side).map((e) => optOf(false, e.chosenOptionId!).name);
  const missing = (["a", "b"] as const).filter((s) => !(s === "a" ? state.hostReady : state.guestReady));
  const mySide = me === "HOST" ? "a" : "b";
  const iAmReady = captain && !missing.includes(mySide);
  const others = missing.filter((s) => s !== mySide).map((s) => names[s]);
  const pressReady = () => (demoBase ? setDemoReady(true) : room.ready());

  /** One click locks the option in: no confirm step. */
  async function choose(optionId: string) {
    if (sending) return;
    setSending(optionId);
    await room.act(optionId);
    setSending(null);
  }

  const prep = !isMaps && captain && !started && !state.events.length && !done;
  const thing = isMaps ? "map" : "civ";
  // a captain's own count: "pick 4 of 9"
  const mine = (k: "ban" | "pick") => {
    const all = state.preset.turns.map((t, i) => ({ t, i })).filter(({ t }) => t.player === me && verb(t.action) === k);
    return { n: all.filter(({ i }) => i < state.events.length).length + 1, of: all.length };
  };
  const myNext = captain && turn ? state.preset.turns.findIndex((t, i) => i >= state.events.length && t.player === me) : -1;
  const active = turn && started && !done && !randomTurn ? (sideOf(turn.player) as "a" | "b") : null;
  const act = turn ? verb(turn.action) : "pick";
  const title = state.preset.name.replace(/^LOS6 /, "").split(" · ").slice(0, 2).join(" · ");

  // before the start: who won the toss (the toss fight, or the coin) and what that means for each side
  const youHost = captain && me === "HOST";
  const toss = !started && !done && rec?.coin_toss
    ? captain
      ? `${rec!.coin_toss} won the toss. ` + (youHost ? "You're the host. " : `${names.a} is the host. `)
        + (isMaps
          ? (youHost ? "You ban first in both drafts and pick the first civ; they pick the first map." : "They ban first in both drafts and pick the first civ; you pick the first map.")
          : (youHost ? "You ban first and pick the first civ." : "They ban first and pick the first civ."))
      : tossLine(names.a, names.b, isMaps)
    : null;

  // the line under the captains (aoe2cm's message): whose turn it is and what a click does
  const msg = done
    ? { tone: "done", big: peek ? "The map draft" : isMaps && nextId ? "Maps drafted" : "Draft complete", small: peek ? "Finished: the maps this set's civ draft is for." : isMaps ? nextId ? `${randomG1 ? `Game 1 is ${randomG1}. ` : ""}${goIn !== null ? `The civ draft starts here in ${Math.max(0, goIn)}…` : "The civ draft is next, right here."}` : hasRandom ? `Game 1 is ${randomG1 ?? "the random map"}, picked at random from the last two. After each game, the loser picks the next map from the picks above.` : `Game 1 is ${ADMIN_MAP}. The loser of each game picks the next map from the picks above.` : "The civs above are locked in for this set." }
    : !started && captain && !state.events.length
      ? iAmReady
        ? { tone: "wait", big: "You're ready", small: `Waiting for ${others.join(" and ")}.${prep ? " You can still change your categories." : " The draft starts when they're ready too."}` }
        : { tone: "ready", big: prep ? "Make your categories" : "Ready to draft?", small: `${others.length ? `${others.join(" and ")} isn't ready yet` : `${names[mySide === "a" ? "b" : "a"]} is ready`} · the draft starts when both captains are ready${prep ? "" : ", 30 seconds a turn"}.` }
    : !started
      ? { tone: "wait", big: state.events.length ? "Paused" : !isMaps ? "The captains are making their categories" : "Waiting for the captains", small: `Waiting for ${missing.map((s) => names[s]).join(" and ")}.${prepLeft !== null ? "" : " It starts by itself."}` }
      : randomTurn
        ? { tone: "theirs", big: "Picking game 1 at random…", small: "The draft picks one of the last two maps." }
      : myTurn
        ? { tone: `mine ${act}`, big: `Your turn: ${act.toUpperCase()} a ${thing}`, small: act === "ban" ? `Ban ${mine("ban").n} of ${mine("ban").of}. A banned ${thing} is gone for both teams.` : isMaps ? `Pick ${mine("pick").n} of ${mine("pick").of}: your team's map for a game.` : `Pick ${mine("pick").n} of ${mine("pick").of}: a civ for one of your players. A taken civ is gone for the other team.` }
        : { tone: "theirs", big: `${whoTurn} ${act === "ban" ? "is banning" : "is picking"} a ${thing}`, small: !captain ? "" : myNext < 0 ? "You have no turns left." : myNext === state.events.length + 1 ? `You're next: ${verb(state.preset.turns[myNext].action)}.` : `Your next turn (${verb(state.preset.turns[myNext].action)}) is in ${myNext - state.events.length} turns.` };

  return (
    <div className={`rm${prep ? " prep" : ""} ${captain && !done ? "captain" : "watch"} ${isMaps ? "maps" : "civs"}${entered ? " entering" : ""}`}>
      <TopBar back={!captain}>
        <span className={`cm-conn ${conn}`}>{conn === "live" || conn === "final" ? <Wifi size={14} /> : <WifiOff size={14} />}{conn === "live" ? "Live" : conn === "final" ? "Final" : conn === "lost" ? "Reconnecting" : "Connecting"}</span>
        {captain ? <span className={`cm-chip you ${sideOf(me)}`}><Crown size={14} /> {me === "HOST" ? names.a : names.b} captain</span> : <span className="cm-chip"><Eye size={14} /> Watching</span>}
      </TopBar>

      {rec?.voided_at && (
        <div className="cm-reset" role="alert">
          <RotateCcw size={18} />
          <span><b>The organisers reset this draft.</b> It no longer counts.</span>
          {rec.replaced_by && <a className="cm-btn gold" href={`/draft?d=${rec.replaced_by}${as}`}>Go to the new draft</a>}
        </div>
      )}

      <header className="rm-head">
        <h1 className="rm-title">
          <span>{title}{rec?.practice && <span className="cm-practice-tag">Practice</span>}</span>
          <small><b style={{ color: color(names.a) }}>{names.a}</b> <i>vs</i> <b style={{ color: color(names.b) }}>{names.b}</b></small>
        </h1>
        <Timeline state={state} names={names} me={captain ? me : null} fresh={fresh}
          before={!isMaps && (mapRow || demoBase) ? { label: "Maps", done: true, onClick: mapRow && onPeekMaps ? () => onPeekMaps(mapRow.draft_id) : undefined } : undefined}
          after={isMaps && (nextId || peek || demoBase) ? { label: "Civs", done: !!peek, onClick: peek ? onBack : undefined } : undefined} />
        {!isMaps && <SetMaps draft={mapDraft} first={firstMap} />}
      </header>

      {!prep && <section className="rm-panels">
        <Captain side="a" name={names.a} color={color(names.a)} state={state} isMaps={isMaps} active={active === "a"} you={captain && me === "HOST"} picks={isMaps ? null : teamPicks("a")} fresh={fresh} cats={cats} />
        <Captain side="b" name={names.b} color={color(names.b)} state={state} isMaps={isMaps} active={active === "b"} you={captain && me === "GUEST"} picks={isMaps ? null : teamPicks("b")} fresh={fresh} cats={cats} />
      </section>}

      {isMaps && hasRandom && (randomTurn || randomG1) && g1CandsOf().length > 0 && <Game1Draw cands={g1CandsOf()} pick={randomG1} />}

      <div className={`rm-bar${prep ? "" : " with-find"}`}>
      <div className={`rm-msg ${msg.tone}`} role="status" aria-live="polite">
        {started && !done && <Clock value={clock} />}
        {prepLeft !== null && (
          // the time left for categories: big, draining, red in the last 30 seconds
          <div className={`rm-prep-clock${prepLeft <= 30 ? " urgent" : ""}`} role="timer" aria-label={`${mmss(prepLeft)} until the civ draft starts`}>
            <small>Civ draft starts in</small>
            <strong>{mmss(prepLeft)}</strong>
            <i style={{ width: `${Math.min(100, (100 * prepLeft) / Math.max(1, prepSecs))}%` }} />
          </div>
        )}
        <div><b>{msg.tone === "done" && <Check size={20} />}{msg.big}</b>{msg.small && <span>{msg.small}</span>}{toss && <span className="rm-toss"><Dices size={14} /> {toss}</span>}</div>
        {msg.tone === "ready" && <button className="cm-btn gold big rm-ready" onClick={pressReady}><Check size={18} /> I'm ready</button>}
        {done && nextId && onNext && <button className="cm-btn gold rm-ready" onClick={() => onNext(nextId)}>Civ draft <ChevronRight size={18} /></button>}
        {peek && onBack && <button className="cm-btn gold rm-ready" onClick={onBack}>Back to the civ draft <ChevronRight size={18} /></button>}
      </div>
        {!prep && (
          <div className={`rm-find${filtering ? " on" : ""}`}>
            <label className="rm-search">
              <Search size={16} aria-hidden />
              <input ref={search} value={query} placeholder={`Type to find a ${thing}`} aria-label={`Find a ${thing}`} spellCheck={false} autoComplete="off"
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") { setQuery(""); setRole("all"); (e.target as HTMLInputElement).blur(); }
                  else if (e.key === "ArrowRight" || e.key === "ArrowDown") { e.preventDefault(); setHl((h) => (hits.length ? (h + 1) % hits.length : 0)); setPrimed(false); }
                  else if (e.key === "ArrowLeft" || e.key === "ArrowUp") { e.preventDefault(); setHl((h) => (hits.length ? (h - 1 + hits.length) % hits.length : 0)); setPrimed(false); }
                  else if (e.key === "Enter" && hlOpt && myTurn) { e.preventDefault(); if (primed) { setPrimed(false); setQuery(""); void choose(hlOpt.id); } else setPrimed(true); }
                }} />
              {query && <button className="rm-clear" aria-label="Clear" onClick={() => { setQuery(""); search.current?.focus(); }}><X size={14} /></button>}
            </label>
            {captain && !isMaps && cats.length > 0 && (
              <div className="rm-roles-f" role="group" aria-label="Your categories">
                {cats.map((c) => <button key={c.id} className={`rm-rf${role === c.id ? " on" : ""}`} style={{ ["--cc" as string]: c.color }} aria-pressed={role === c.id} onClick={() => setRole(role === c.id ? "all" : c.id)}><i />{c.name}</button>)}
              </div>
            )}
            <span className="rm-find-hint" aria-live="polite">
              {filtering ? (hlOpt ? (myTurn ? (primed ? <>Enter again to <b>{act}</b> {hlOpt.name}</> : <>{hits.length} found · Enter to choose <b>{hlOpt.name}</b></>) : <>{hits.length} found</>) : `No free ${thing} matches`) : ""}
            </span>
          </div>
        )}
      </div>


      {room.seatTaken && (q.get("cabin")
        ? <p className="cm-err center">Your captain's seat is open on another device (a phone, or the toss fight PC). Close the draft there: this screen takes over by itself within a few seconds.</p>
        : <p className="cm-err center">That captain's seat is already open on another device. You're watching instead (this page takes the seat by itself if it frees up).</p>)}
      {room.error && <p className="cm-err center" onClick={room.clearError}>{room.error} <X size={14} /></p>}
      {!captain && !started && !done && isAdmin && missing.length > 0 && !q.get("cabin") && (
        <div className="rm-sitin">
          <span>{state.events.length ? "The draft is paused because a captain left." : "Waiting for the captains."} You can sit in: the draft then runs on, and a turn nobody takes is picked at random after 30 seconds.</span>
          {missing.map((s) => <a key={s} className="cm-btn ghost" href={`/draft?d=${id}&as=${s}`}>Sit in for {names[s]}</a>)}
        </div>
      )}

      {prep && <CatBuilder cats={cats} setCats={setCats} suggest={[...(firstMap ? [firstMap] : []), ...(mapDraft?.entries ?? []).filter((e) => e.action === "pick").map((e) => e.name)]} />}
      {!prep && <section className={`rm-pool${myTurn ? ` armed act-${act}` : ""}${filtering ? " filtering" : ""}`} aria-label={isMaps ? "Maps" : "Civilisations"}>
        <div className="rm-grid">
          {isMaps && !hasRandom && (
            <span className="rm-opt admin" aria-disabled title={`${ADMIN_MAP}: game 1, chosen by the admins`}>
              <Tile o={{ id: "arabia", name: ADMIN_MAP, img: mapPic("arabia"), sub: "Game 1" }} isMaps />
              <Lock className="rm-lock" size={14} />
            </span>
          )}
          {pool.map((o) => {
            const t = taken.get(o.id);
            const hit = filtering && matchOf(o);
            const stamp = !!t && fresh >= 0 && state.events[fresh]?.chosenOptionId === o.id;
            return (
              <button key={o.id} className={`rm-opt${t ? ` taken ${sideOf(t.player) === "n" ? "game1" : verb(t.actionType)} ${sideOf(t.player)}` : ""}${stamp ? " fresh" : ""}${sending === o.id ? " sending" : ""}${filtering ? (hit ? " hit" : " dim") : ""}${hlOpt?.id === o.id ? ` hl${primed ? " primed" : ""}` : ""}`}
                disabled={!!t || !myTurn || !!sending} onClick={() => choose(o.id)}
                aria-label={t ? (sideOf(t.player) === "n" ? `${o.name}: game 1, picked at random` : `${o.name}: ${verb(t.actionType) === "ban" ? "banned" : "picked"} by ${nameOf(names, t.player)}`) : myTurn ? `${act === "ban" ? "Ban" : "Pick"} ${o.name}` : o.name}>
                <Tile o={t && sideOf(t.player) === "n" ? { ...o, sub: "Game 1 · random" } : o} isMaps={isMaps} kind={t ? verb(t.actionType) : undefined} dots={isMaps ? undefined : catsOf(cats, o.name)} />
                {myTurn && !t && <span className="rm-act">{act === "ban" ? "Ban" : "Pick"}</span>}
                {sending === o.id && <Loader2 className="spin rm-spin" size={22} />}
              </button>
            );
          })}
        </div>
      </section>}
    </div>
  );
}

function Clock({ value }: { value: number | null }) {
  const v = value ?? 30;
  return (
    <div className={`cm-clock${v <= 10 ? " low" : ""}${value !== null && v <= 5 ? " crit" : ""}`} style={{ "--p": `${(v / 30) * 100}%` } as React.CSSProperties} aria-label={`${v} seconds left`}>
      <Timer size={13} /><b>{value ?? "–"}</b>
    </div>
  );
}

/** The made-up map drafts the civ demo shows on top: the tournament's (random game 1) and the show match's. */
const DEMO_SHOW_MAPS: LiveDraft = {
  title: "demo", host: "Lahore Samurai", guest: "Peshawar Huskarls", next: 4, done: true, isMaps: true, turns: [],
  entries: [
    { side: "host", action: "ban", option: "arena", name: "Arena", image: null, random: false },
    { side: "guest", action: "ban", option: "black_forest", name: "Black Forest", image: null, random: false },
    { side: "guest", action: "pick", option: mapId("Lombardia"), name: "Lombardia", image: null, random: false },
    { side: "host", action: "pick", option: mapId("Hideout"), name: "Hideout", image: null, random: false },
  ],
} as LiveDraft;
const DEMO_MAPS: LiveDraft = {
  title: "demo", host: "Lahore Samurai", guest: "Peshawar Huskarls", next: 8, done: true, isMaps: true, turns: [],
  game1: { option: "menindee", name: "Menindee", image: null },
  entries: [
    { side: "host", action: "ban", option: "arena", name: "Arena", image: null, random: false },
    { side: "guest", action: "ban", option: "black_forest", name: "Black Forest", image: null, random: false },
    { side: "guest", action: "pick", option: mapId("Front Line"), name: "Front Line", image: null, random: false },
    { side: "host", action: "pick", option: mapId("Hideout"), name: "Hideout", image: null, random: false },
  ],
} as LiveDraft;

/** The set's maps over the civ draft (and the categories stage), just the list: game 1 (the draft's random pick, or
 *  the show match's Arabia), then the picks. */
function SetMaps({ draft, first }: { draft: LiveDraft | null; first: string | null }) {
  if (!draft) return null;
  const maps: Opt[] = [...(first ? [optOf(true, mapId(first))] : []), ...draft.entries.filter((e) => e.action === "pick").map((e) => optOf(true, e.option ?? mapId(e.name)))];
  return (
    <div className="rm-maps" aria-label="This set's maps">
      {maps.map((o) => <span key={o.id} className="rm-map">{o.img && <img src={o.img} alt="" />}<b>{o.name}</b></span>)}
      {!draft.done && <span className="rm-maps-wait">Map draft still running</span>}
    </div>
  );
}

/** "Lahore Samurai" → "LS": the team on each turn chip */
const abbr = (name: string) => name.split(/\s+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 3).toUpperCase();

/** Every turn in a row, like aoe2cm's: who (team or "You") and ban or pick; done, now, still to come. */
type StageChip = { label: string; done: boolean; onClick?: () => void };
/** The set's other stage at the end of the line: the finished map draft before the civ turns, the civ draft after the map turns. */
function Stage({ c }: { c: StageChip }) {
  const inner = <>{c.done && <Check size={12} />}{c.label}</>;
  return <li className={`rm-end rm-stage${c.done ? " done" : ""}`}>{c.onClick ? <button onClick={c.onClick} title={c.done ? `Look at the ${c.label.toLowerCase()} draft` : undefined}>{inner}</button> : inner}</li>;
}

function Timeline({ state, names, me, fresh, before, after }: { state: CmState; names: { a: string; b: string }; me: Role | null; fresh: number; before?: StageChip; after?: StageChip }) {
  const at = state.events.length, all = state.preset.turns;
  const line = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const ol = line.current, now = ol?.querySelector<HTMLElement>(".now");
    if (!ol || !now || ol.scrollWidth <= ol.clientWidth) return;
    const a = ol.getBoundingClientRect(), b = now.getBoundingClientRect();
    ol.scrollBy({ left: b.left + b.width / 2 - (a.left + a.width / 2), behavior: "smooth" });
  }, [at]);
  return (
    <ol ref={line} className={`rm-line${all.length > 24 ? " long" : ""}`} aria-label={at >= all.length ? `All ${all.length} turns done` : `Turn ${at + 1} of ${all.length}`}>
      {before ? <Stage c={before} /> : <li className="rm-end">Start</li>}
      {all.map((t, i) => {
        const side = t.player === "HOST" ? "a" : t.player === "GUEST" ? "b" : "n";
        const v = verb(t.action);
        const who = side === "n" ? "The draft" : names[side];
        return (
          <li key={i} className={`rm-step ${side} ${v}${i < at ? " done" : i === at ? " now" : ""}${i === fresh ? " fresh" : ""}`} title={side === "n" ? `Turn ${i + 1}: the draft picks game 1 at random from the last two maps` : `Turn ${i + 1}: ${who} ${v === "ban" ? "bans" : "picks"}`}>
            <b>{me && t.player === me ? "You" : side === "n" ? "G1" : abbr(who)}</b><span>{side === "n" ? "Random" : v === "ban" ? "Ban" : "Pick"}</span>
          </li>
        );
      })}
      {after ? <Stage c={after} /> : <li className="rm-end">End</li>}
    </ol>
  );
}

/** A square portrait (civ) or map tile with its name across the bottom, like aoe2cm's; gold edge for a pick, red for a ban. */
function Tile({ o, isMaps, kind, random, next, dots, fresh }: { o: Opt | null; isMaps: boolean; kind?: "ban" | "pick"; random?: boolean; next?: boolean; dots?: CivCat[]; fresh?: boolean }) {
  return (
    <span className={`tl ${isMaps ? "map" : "civ"} ${kind ?? ""} ${o ? "tl-full" : "tl-empty"}${next ? " next" : ""}${fresh ? " fresh" : ""}`} title={o ? `${kind === "ban" ? "Banned: " : ""}${o.name}${random ? " (random)" : ""}${dots?.length ? `\nYours: ${dots.map((c) => c.name).join(", ")}` : ""}` : undefined}>
      {o && kind !== "ban" && !!dots?.length && <span className="tl-dots" aria-hidden>{dots.slice(0, 5).map((c) => <i key={c.id} style={{ background: c.color }} />)}</span>}
      {o ? <img className="tl-img" src={o.img} alt="" loading="lazy" /> : kind === "ban" ? <Shield className="tl-q" /> : <Crown className="tl-q" />}
      {o?.sub && <i className="tl-sub">{o.sub}</i>}
      {random && o && <Dices className="tl-rand" aria-label="random" />}
      {o && <span className="tl-name"><span style={fitName(o.name)}>{o.name}</span></span>}
    </span>
  );
}

/** The tournament map draft's last turn, on screen: the two maps left while the draft draws (a glow flicking between
 *  them), then the winner as game 1 (gold, bigger) and the other fading. */
function Game1Draw({ cands, pick }: { cands: Opt[]; pick: string | null }) {
  return (
    <section className={`rm-g1${pick ? " done" : " rolling"}`} aria-live="polite" aria-label={pick ? `Game 1: ${pick}, drawn at random` : "Drawing game 1 at random"}>
      <span className="rm-g1-h">{pick ? <><Dices size={15} /> Game 1, drawn at random</> : <><Dices size={15} className="rm-g1-dice" /> Drawing game 1…</>}</span>
      <div className="rm-g1-cards">
        {cands.map((o, i) => (
          <div key={o.id} className={`rm-g1-card${pick ? (o.name === pick ? " won" : " lost") : ""}`} style={{ animationDelay: pick ? undefined : `${i * 0.35}s` }}>
            <Tile o={o} isMaps />
            {pick && o.name === pick && <span className="rm-g1-tag">Game 1</span>}
          </div>
        ))}
      </div>
      {pick && <b className="rm-g1-name">{pick}</b>}
    </section>
  );
}

/** One captain's side: status, team name, then its picks and bans as tiles (empty slots dashed, the one on turn glowing). */
function Captain({ side, name, color, state, isMaps, active, you, picks, fresh, cats }: { side: "a" | "b"; name: string; color?: string; state: CmState; isMaps: boolean; active: boolean; you: boolean; picks: string[] | null; fresh: number; cats: CivCat[] }) {
  const player = side === "a" ? "HOST" : "GUEST";
  const at = state.events.length;
  const slots = state.preset.turns.map((t, i) => ({ t, i, e: state.events[i] })).filter(({ t }) => t.player === player);
  const ready = side === "a" ? state.hostReady : state.guestReady;
  const online = side === "a" ? state.hostConnected : state.guestConnected;
  const of = (k: "ban" | "pick") => slots.filter(({ t }) => verb(t.action) === k);
  const row = (k: "ban" | "pick") => of(k).map(({ e, i }) => (
    <Tile key={i} o={e?.chosenOptionId ? optOf(isMaps, e.chosenOptionId) : null} isMaps={isMaps} kind={k} random={e?.isRandomlyChosen} next={active && i === at} fresh={i === fresh} dots={isMaps || !e?.chosenOptionId ? undefined : catsOf(cats, optOf(false, e.chosenOptionId).name)} />
  ));
  const count = (k: "ban" | "pick") => `${of(k).filter(({ e }) => e).length}/${of(k).length}`;
  // picks in one row (two once there are more than 9, the Bo5 final), sized to the panel and the screen height
  const nPicks = of("pick").length, per = Math.max(1, nPicks > 9 ? Math.ceil(nPicks / 2) : nPicks);
  return (
    <div className={`rm-cap orn ${side}${active ? " active" : ""}`} style={{ ...(color ? { "--team": color } : {}), "--per": per } as React.CSSProperties}>
      <div className="rm-cap-in">
      <p className="rm-cap-who"><i className={`rm-dot${ready ? " ready" : online ? " on" : ""}`} />{side === "a" ? "Host" : "Guest"}<span> captain · {ready ? "ready" : online ? "joining" : "not here"}</span>{you ? " · you" : ""}</p>
      <h2 className="rm-cap-name"><TeamCrest name={name} className="rm-crest" /><span>{name}</span></h2>
      <div className="rm-pickhead">
        <p className="rm-lbl">Picks <i>{count("pick")}</i></p>
        {picks && <CatCount cats={cats} picks={picks} />}
      </div>
      <div className="rm-tiles picks">{row("pick")}</div>
      {of("ban").length > 0 && <><p className="rm-lbl">Bans <i>{count("ban")}</i></p><div className="rm-tiles bans">{row("ban")}</div></>}
      </div>
    </div>
  );
}
