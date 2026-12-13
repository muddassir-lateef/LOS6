// /cabin?team=A (or B): competitive intelligence on the extra screen in a team's cabin. Cabin A always holds the
// set's Team A (aoe2cm's host), Cabin B its Team B, so it follows the set on air (else the next one) by itself.
// Everything comes from what's public (finished drafts, the game log) and changes with the set (lib/intel.ts):
//   · always, on the left: the opponent: their record, each player's civs and how often they play pocket or flank
//   · before and during the map draft: every map, banned / picked now, the opponent's habits on it, both records
//   · during the civ draft: the opponent's favourite civs (still free or gone), what they usually ban, what their
//     picks so far lack
//   · before a game and during it: the opponent's civs left (with who played them), their pocket player, and the
//     next map: its hunt and variations, both teams' record on it, the civs that win there
//   · a message from the crew to this cabin (the dashboard's Cabin screens tab)
// Beyond the event's games (lib/intelFacts.ts, lib/intelData.ts, server/intel.ts): no online ladder (the organisers'
// call: event facts only), the team book's read on them, suggestions worked out from the numbers (civs to ban, maps to push
// or avoid, their best player) and the AI's scouting brief, rewritten after every draft and game. Civ counters in
// the civ draft (lib/civCounters.ts). None of it shows during a game.
// Never the stream, the game, or a line-up not played yet. Options: ?series=M4 a set by code.
// ?screen=action is the cabin's other spare screen, the Action screen (ActionScreen below): the captain drafts there,
// and after a game the team that lost picks the next map there (?key= from the dashboard's Cabin screens tab).
// From the team books' QR code (pages/TeamBook.tsx): ?series=M4&t=<team slug>&ti=<team number>&draft=set is the same
// intelligence for that team in that set, whichever side it ends up on (the Grand Final's teams are known only
// later). draft=set follows the set (the map draft, then the civ draft, one code for both); draft=maps|civs holds
// one draft. Public, like the rest of this screen.

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTossFight } from "../lib/tossFights";
import { cabinMapPick, cabinSetOf, DEFAULT_PICK_FLASH, useCabinToss, useReportScreen, VIEW_LABEL, type ActionMode, type ActionView } from "../lib/cabin";
import { CIVS, civEmblem, draftMaps } from "../lib/cmPresets";
import { useFace } from "../lib/faces";
import { civIntel, mapIntel, mapNotes, meta, PHASE_LABEL, phaseOf, pocketRead, type MapRow, type Phase } from "../lib/intel";
import { findMap, KIND_LABEL, mapIcon } from "../lib/maps";
import type { PublishedTeam } from "../lib/publishedTeams";
import { lahoreTime, sideTeam, teamAt, teamSize, useSeries, useTeamsOrPlaceholders, type Series } from "../lib/series";
import { useSeriesClock } from "../lib/seriesClock";
import { useSeriesDrafts } from "../lib/seriesDrafts";
import { useSeriesDraftPair, useSeriesGames, type Side } from "../lib/seriesGames";
import { useHubState } from "../lib/state";
import { page } from "../lib/site";
import { TeamCrest, teamSlug } from "../lib/teamLogos";
import { SHOW_BASE, useShowTeams } from "../lib/showTeams";
import { civInfo, scouting, seriesSheet, type Scouting, type SeriesSheet } from "../lib/teamSheets";
import { counterOf } from "../lib/civCounters";
import { useBrief } from "../lib/intelData";
import { useAllGameNotes } from "../lib/gameNotes";
import { mapRead, suggest, teamRead, type Brief, type IntelRows, type Roster, type Suggestions, type TeamRead } from "../lib/intelFacts";
import { MAP_TIPS } from "../lib/mapTips";
import { TEAM_INTEL } from "../lib/teamIntel";
import { BrandStage, Stage } from "./overlays/Overlays";
import "./overlays/overlays.css";
import "./cabin.css";

type Team = "A" | "B";
type T = PublishedTeam;

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 15_000); return () => clearInterval(t); }, []);
  return now;
}
const lahoreNow = (d: Date) => d.toLocaleTimeString("en-GB", { timeZone: "Asia/Karachi", hour: "2-digit", minute: "2-digit" });
const rec = (r: { w: number; l: number }) => (r.w + r.l ? `${r.w}–${r.l}` : "–");
const typeOf = (civ: string) => civInfo(civ)?.type.replace(/ civilization$/i, "") ?? "";

export function CabinScreen() {
  const q = new URLSearchParams(location.search);
  const wantCode = q.get("series")?.toUpperCase() ?? null;
  const wantTeam = q.get("t"), draftView = q.get("draft") === "maps" ? "maps" : q.get("draft") === "civs" ? "civs" : null;

  const { state } = useHubState();
  const series = useSeries() ?? [];
  const teams = useTeamsOrPlaceholders();
  const drafts = useSeriesDrafts() ?? [];
  const allGames = useSeriesGames() ?? [];
  const s: Series | null = (wantCode ? series.find((x) => x.code.toUpperCase() === wantCode) : null) ?? cabinSetOf(series, state.show.cabinSet);
  // the team from the book's QR code: its side in this set (null if it isn't in it, e.g. a final it didn't make)
  const showTeams = useShowTeams();
  const showAt = wantTeam ? showTeams.findIndex((x) => teamSlug(x.name) === wantTeam) : -1;
  const byName = !wantTeam ? -1 : showAt >= 0 ? SHOW_BASE + showAt : teams.findIndex((x) => teamSlug(x.name) === wantTeam);
  // a team renamed after the books were printed: fall back to its number (?ti=)
  const ti = Number(q.get("ti"));
  const bookTeam = byName >= 0 || !q.has("ti") || !Number.isInteger(ti) ? byName : ti >= SHOW_BASE ? (showTeams[ti - SHOW_BASE] ? ti : -1) : teams[ti] ? ti : -1;
  const bookName = bookTeam >= SHOW_BASE ? showTeams[bookTeam - SHOW_BASE]?.name : teams[bookTeam]?.name;
  const bookSide: Side | null = !s || bookTeam < 0 ? null : sideTeam(s, "a", series, teams.length) === bookTeam ? "a" : sideTeam(s, "b", series, teams.length) === bookTeam ? "b" : null;
  const team: Team = wantTeam ? (bookSide === "b" ? "B" : "A") : q.get("team")?.toUpperCase() === "B" ? "B" : "A";
  const side: Side = team === "A" ? "a" : "b";
  const action = !wantTeam && q.get("screen") === "action";
  // the team books' QR code (?draft=set) opens a chooser first: the map draft, the civ draft, or this screen (&view=intel)
  const chooser = !!wantTeam && q.get("draft") === "set" && !q.has("view");
  const pair = useSeriesDraftPair(s?.id ?? null);
  const clock = useSeriesClock(s?.id ?? null);
  const now = useClock();
  useEffect(() => { document.title = `LOS6 · Cabin ${team} · ${action ? "action" : "intelligence"}`; }, [team, action]);

  const idx = (x: Series, sd: Side) => sideTeam(x, sd, series, teams.length);
  const nameOf = (i: number | null): T => teamAt(teams, i) ?? { name: "To be decided", color: "#6b5a45", players: [] };
  const usI = s ? idx(s, side) : null, themI = s ? idx(s, side === "a" ? "b" : "a") : null;
  const us = nameOf(usI), them = nameOf(themI);
  const sideIn = (who: number | null) => (x: Series): Side | null => (who === null ? null : idx(x, "a") === who ? "a" : idx(x, "b") === who ? "b" : null);
  const opp = useMemo(() => (themI === null ? null : scouting(themI, series, drafts, allGames, sideIn(themI), s?.id)), [themI, series, drafts, allGames, s?.id]);
  const ours = useMemo(() => (usI === null ? null : scouting(usI, series, drafts, allGames, sideIn(usI), s?.id)), [usI, series, drafts, allGames, s?.id]);
  const sheet = s ? seriesSheet(s, side, pair.maps, pair.civs, allGames) : null;
  const gameOn = !!s && (clock ?? []).some((r) => r.series_id === s.id && r.game > 0 && !r.ended_at);
  const phase = phaseOf(sheet, gameOn);

  // ---- the Action screen: which view it's on (auto, or held by the crew), the toss fight, full screen, live status
  const keyParam = q.get("key");
  // preview=1: the crew's preview on the dashboard (same view, but never takes the captain seat or plays the toss)
  const preview = q.get("preview") === "1";
  const mode = (state.show.cabinAction?.[team] ?? "auto") as ActionMode;
  const ctoss = useCabinToss(team, action ? keyParam : null, s?.id ?? null);
  const draftRow = pair.rows.maps && !pair.maps?.done ? pair.rows.maps : pair.rows.civs && !pair.civs?.done ? pair.rows.civs : null;
  // the toss fight is on here until the set's draft exists (the fight page shows the result and the winner's choice)
  const tossNeeded = !!ctoss && !pair.rows.maps;
  // the toss swapped the sides (its winner's choice made the other team Team A): the teams sat by the schedule for the
  // toss, so they swap cabins before the draft. The Action screen waits until someone taps that the right team is here.
  const tossRow = useTossFight(s?.id ?? null, false);
  const nameA = s ? nameOf(idx(s, "a")).name : null;
  const swapped = !!tossRow && tossRow.status === "chosen" && !!nameA && tossRow.team_a !== nameA && (sheet?.games.length ?? 0) === 0;
  const seatKey = s ? `cabin-seated:${s.id}:${team}` : "";
  const [seated, setSeated] = useState(false);
  useEffect(() => { try { setSeated(!!seatKey && localStorage.getItem(seatKey) === "1"); } catch { setSeated(false); } }, [seatKey]);
  const confirmSeated = () => { try { localStorage.setItem(seatKey, "1"); } catch { /* private mode */ } setSeated(true); };
  const autoView = (): ActionView => {
    if (!s || !sheet) return "none";
    if (tossNeeded) return "toss";
    if (swapped && !seated) return "swap";
    if (draftRow && sheet.games.length === 0) return "draft";
    if (phase === "before" || phase === "maps" || phase === "civs") return "welcome";
    if (sheet.pick) return "pick";
    if (phase === "over") return "over";
    if (phase === "game") return "game";
    return "next";
  };
  const shownDraft = draftRow ?? pair.rows.civs ?? pair.rows.maps ?? null;
  // a view the crew held it on, when it can be shown (else it follows the set)
  const aview: ActionView = !action ? "none" : mode === "off" ? "off" : mode === "welcome" ? "welcome"
    : mode === "toss" && ctoss ? "toss" : mode === "draft" && shownDraft ? "draft" : mode === "pick" && sheet?.pick ? "pick" : mode === "next" && sheet ? "next" : autoView();
  useReportScreen(wantTeam || preview ? null : {
    cabin: team, screen: action ? "action" : "intel", set: s?.code ?? null,
    view: action ? aview : "intel", label: action ? `${VIEW_LABEL[aview]}${mode !== "auto" ? " · held by the crew" : ""}` : `Intel · ${PHASE_LABEL[phase] ?? phase}`,
  });
  const view: Phase = draftView === "maps" ? "maps" : draftView === "civs" ? "civs" : phase;
  const msg = state.show.cabinMsg?.[team];

  // beyond the event's own games: the team book, suggestions and the AI's brief (lib/intelFacts.ts); never the online ladder
  const ladder = null;
  const roster: Roster = {};
  teams.forEach((t, i) => { roster[i] = { name: t.name, players: t.players.map((p) => ({ user_id: p.user_id, name: p.name })) }; });
  showTeams.forEach((t, i) => { roster[SHOW_BASE + i] = { name: t.name, players: t.players.map((p) => ({ user_id: p.user_id, name: p.name })) }; });
  // the broadcast crew's notes, only on games with a result (lib/gameNotes.ts)
  const allNotes = useAllGameNotes();
  const notes = allNotes.filter((n) => allGames.some((g) => g.series_id === n.series_id && g.game === n.game && g.winner));
  const rows: IntelRows = { all: series, games: allGames, drafts, roster, ladder, notes };
  const fixed = s && (s.team_a === null || s.team_b === null) && usI !== null && themI !== null ? { [s.id]: side === "a" ? { a: usI, b: themI } : { a: themI, b: usI } } : undefined;
  const usR = usI === null ? null : teamRead(usI, rows, s?.id, fixed);
  const themR = themI === null ? null : teamRead(themI, rows, s?.id, fixed);
  const pool = s ? draftMaps(teamSize(s)) : [];
  const taken = (pair.civs?.entries ?? []).map((e) => e.name), gone = (pair.maps?.entries ?? []).map((e) => e.name);
  const sug = usR && themR ? suggest(usR, themR, pool, taken, gone) : null;
  // anything that changes the facts: a game recorded, a draft finished, a set's status, or a crew
  // note written or edited on a finished game (often after its result is already in)
  const noteSig = notes.map((n) => `${n.id}:${n.body.length}:${n.tags.length}`).join(",");
  const version = `${allGames.filter((g) => g.winner).length}|${drafts.filter((d) => (d.result as { done?: boolean } | null)?.done).length}|${series.map((x) => x.status[0]).join("")}|${noteSig}`;
  const ai = useBrief(s && !action && !chooser ? s.id : null, usI, themI, side, version);
  // what the crew saw in their games: this set's first, then their other sets, newest first
  const saw = [
    ...(s ? notes.filter((n) => n.series_id === s.id).map((n) => ({ label: `This set · G${n.game}`, text: n.body, tags: n.tags, at: n.created_at })) : []),
    ...[...(themR?.results ?? [])].reverse().flatMap((r) => notes.filter((n) => series.find((x) => x.code === r.code)?.id === n.series_id).map((n) => ({ label: `${r.code} · G${n.game}`, text: n.body, tags: n.tags, at: n.created_at }))),
  ].slice(0, 2);
  const intel: Intel = { themR, sug, brief: ai.brief, builtAt: ai.builtAt, building: ai.building, live: view !== "game", saw };

  if (chooser) return (
    <BookChooser s={s} team={bookSide ? us.name : bookName ?? null} them={bookSide ? them.name : null} inSet={!!bookSide}
      maps={pair.rows.maps?.draft_id ?? null} civs={pair.rows.civs?.draft_id ?? null} mapsDone={!!pair.maps?.done} civsDone={!!pair.civs?.done}
      intel={`${location.pathname}${location.search}&view=intel`} />
  );

  // the draft and the toss fight take the whole screen (the admins' message floats on top)
  const simDraft = !!shownDraft && /^(sim|random)-/.test(shownDraft.draft_id);
  if (action && s && ((aview === "draft" && !simDraft) || aview === "toss")) {
    const src = aview === "toss"
      ? (preview ? page(`/fight?watch=${ctoss!.room}`) : page(`/fight?toss=${ctoss!.token}&cabin=1`))
      : page(`/draft?d=${encodeURIComponent(shownDraft!.draft_id)}${preview ? "" : `&as=${side}&cabin=1`}`);
    return (
      <div className="cb-full">
        <iframe key={src} className="cb-full-frame" src={src} title={aview === "toss" ? "Toss fight" : "Your draft"} allow="autoplay; gamepad; fullscreen" />
        {msg?.text?.trim() && <div className="cb-msg cb-msg-float" key={msg.at ?? 0}><span>From the admins</span>{msg.text}</div>}
      </div>
    );
  }

  return (
    <Stage solid>
      <BrandStage corners={false} />
      <div className="cb">
        <header className="cb-head">
          <div className="cb-who">
            <span className="cb-kicker">{wantTeam ? `${view === "civs" ? "Civ draft" : view === "maps" ? "Map draft" : "Your set"} · competitive intelligence` : `Cabin ${team} · ${action ? "your screen" : "competitive intelligence"}`}</span>
            <div className="cb-team"><TeamCrest name={us.name} className="cb-crest" /><b>{us.name}</b></div>
          </div>
          {s && sheet && (
            <div className="cb-set">
              <span className="cb-kicker">{s.label} · best of {s.best_of}{s.status === "upcoming" && s.starts_at ? ` · ${lahoreTime(s.starts_at)}` : ""}</span>
              <div className="cb-score"><b>{sheet.score[side]}</b><i>–</i><b>{sheet.score[side === "a" ? "b" : "a"]}</b><span>vs {them.name}</span></div>
            </div>
          )}
          <div className="cb-clock">
            <b>{lahoreNow(now)}</b>
            <span className={`cb-phase p-${phase}`}>{PHASE_LABEL[phase]}{sheet?.pick ? ` · game ${sheet.pick.game} · ${sheet.pick.side === side ? "you pick" : "they pick"}` : sheet?.nextGame && (phase === "pregame" || phase === "game") ? ` · game ${sheet.nextGame}${sheet.nextMap ? ` on ${sheet.nextMap}` : ""}` : ""}</span>
          </div>
        </header>

        {msg?.text?.trim() && <div className="cb-msg" key={msg.at ?? 0}><span>From the admins</span>{msg.text}</div>}
        {swapped && !action && s && <div className="cb-msg"><span>Swap cabins</span>{nameA} won the toss and hosts: {nameA} in Cabin A, {nameOf(idx(s, "b")).name} in Cabin B.</div>}

        {!s ? <div className="cb-empty"><b>No set right now.</b><span>This screen fills in by itself when your next set starts.</span></div>
          : wantTeam && !bookSide ? <div className="cb-empty"><b>{bookTeam < 0 ? "This link's team isn't in LOS6." : `${bookName} isn't in ${s.code}${s.stage === "final" ? " (yet)" : ""}.`}</b><span>{s.stage === "final" ? "The Grand Final's teams are set when the group stage ends; scan again then." : "Check the set code on the page you scanned."}</span></div>
          : action && aview === "swap" ? <SwapCabins team={team} host={nameA ?? ""} guest={s ? nameOf(idx(s, "b")).name : ""} us={us.name} onDone={confirmSeated} />
          : action ? <ActionScreen team={team} side={side} s={s} sheet={sheet!} phase={phase} pair={pair} them={them} us={us} opp={opp} ours={ours} view={aview} draft={shownDraft} flashSecs={state.show.cabinPickFlash ?? DEFAULT_PICK_FLASH} keyParam={keyParam} />
          : (
          <>
            <div className="cb-body">
              <FitCol><Opponent team={them} sc={opp} intel={intel} inSet={allGames.some((g) => g.series_id === s.id && g.winner)} /></FitCol>
              <Main phase={view} sheet={sheet!} opp={opp} ours={ours} pair={pair} series={series} drafts={drafts} games={allGames} them={them} pool={pool} intel={intel} />
            </div>
            <DraftStrip sheet={sheet!} pair={pair} side={side} />
          </>
        )}
      </div>
    </Stage>
  );
}

// ---------------------------------------------------------------- the opponent (always)

function Face({ p, size = 52 }: { p: T["players"][number]; size?: number }) {
  const face = useFace({ id: p.user_id, url: p.avatar, name: p.name });
  const src = p.photo ?? face ?? p.avatar;
  return <span className="cb-face" style={{ width: size, height: size }}>{src ? <img src={src} alt="" /> : <b>{p.name.slice(0, 1)}</b>}</span>;
}

/** what the screen knows beyond the event's games: `live` is false during a game (nothing new is shown then) */
type Intel = { themR: TeamRead | null; sug: Suggestions | null; brief: Brief | null; builtAt: string | null; building: boolean; live: boolean; saw: { label: string; text: string; tags: string[] }[] };

/** inSet: this set already has a game played (the counts below are earlier sets only) */
function Opponent({ team, sc, intel, inSet }: { team: T; sc: Scouting | null; intel: Intel; inSet: boolean }) {
  const sets = sc?.sets ?? [];
  const w = sets.filter((x) => x.won).length, l = sets.filter((x) => x.won === false).length;
  const gw = sets.reduce((n, x) => n + x.maps.filter((m) => m.won).length, 0), gl = sets.reduce((n, x) => n + x.maps.filter((m) => !m.won).length, 0);
  const { pocket } = pocketRead(sc);
  return (
    <section className="cb-opp">
      <h2 className="cb-h">Their team</h2>
      <div className="cb-opp-head"><TeamCrest name={team.name} className="cb-opp-crest" /><div><b>{team.name}</b><span>{sets.length ? `${w}–${l} in earlier sets · ${gw}–${gl} in games` : inSet ? "Their first LOS6 set" : "No sets played yet"}</span></div></div>
      <div className="cb-opp-players">
        {team.players.map((p) => {
          const st = sc?.players.find((x) => x.name.toLowerCase() === p.name.toLowerCase());
          const isPocket = pocket && st && pocket.name === st.name;
          const read = intel.live ? intel.brief?.players.find((x) => x.name.toLowerCase() === p.name.toLowerCase())?.read : undefined;
          const civs = st?.top.length ? st.top.slice(0, 3).map((c) => c.name) : [];
          return (
            <div key={p.user_id} className={`cb-opp-p${isPocket ? " is-pocket" : ""}`}>
              <Face p={p} />
              <span className="cb-opp-n"><b>{p.name}</b>
                <small>{st ? `${st.pocket} pocket · ${st.flank} flank · won ${st.civs.filter((c) => c.won).length}/${st.civs.length}` : inSet ? "First LOS6 set" : "No games played yet"}</small>
              </span>
              {civs.length > 0 && <span className="cb-opp-civs" title="Most played at LOS6">{civs.map((c) => <img key={c} src={civEmblem(c)} alt={c} title={c} />)}</span>}
              {read && <span className="cb-opp-read">{read}</span>}
            </div>
          );
        })}
      </div>
      {pocket && <p className="cb-note"><b>Pocket:</b> {pocket.name} has played pocket {pocket.pocket} of {pocket.pocket + pocket.flank} games.</p>}
      {intel.live && !pocket && intel.brief?.pocket && <p className="cb-note"><b>Pocket:</b> {intel.brief.pocket}</p>}
      {intel.live && <BookRead team={team.name} />}
      {intel.live && intel.saw.length > 0 && (
        <div className="cb-saw">
          <span className="cb-book-l">What the crew saw</span>
          {intel.saw.map((n) => <p key={n.label + n.text}><small>{n.label}{n.tags.length ? ` · ${n.tags.join(", ")}` : ""}</small>{n.text}</p>)}
        </div>
      )}
      {sets.length > 0 && <div className="cb-opp-sets">{sets.map((x) => <span key={x.code} className={x.won ? "won" : x.won === false ? "lost" : ""}><b>{x.code}</b> {x.won === null ? "on" : x.won ? "won" : "lost"} {x.score}</span>)}</div>}
    </section>
  );
}

/** The team book's read on them (lib/teamIntel.ts): who to target, where they're strong, what to push for. */
function BookRead({ team }: { team: string }) {
  const b = TEAM_INTEL.find((x) => x.team.toLowerCase() === team.toLowerCase());
  if (!b) return null;
  return (
    <div className="cb-book">
      <span className="cb-book-l">From the team book</span>
      <div><small>Target</small><b>{b.target}</b></div>
      <div><small>Strong on</small><b>{b.strong}</b></div>
      <div><small>Push for</small><b>{b.push}</b></div>
    </div>
  );
}

const ago = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString("en-GB", { timeZone: "Asia/Karachi", hour: "numeric", minute: "2-digit", hour12: true }) : "");

/** The read: the AI's brief when there is one, else the suggestions worked out from the numbers. */
function TheRead({ intel, keys = 3, maps = true }: { intel: Intel; keys?: number; maps?: boolean }) {
  const b = intel.brief, sg = intel.sug;
  const push = b ? b.maps.push.map((m) => ({ name: m.map, why: m.why })) : sg?.push ?? [];
  const avoid = b ? b.maps.avoid.map((m) => ({ name: m.map, why: m.why })) : sg?.avoid ?? [];
  return (
    <section className="cb-side cb-read">
      <h2 className="cb-h">The read <small>{b ? `AI · updated ${ago(intel.builtAt)}${intel.building ? " · updating…" : ""}` : intel.building ? "AI is writing it…" : "from the numbers"}</small></h2>
      {b?.weakness && <div className="cb-weak"><span>Glaring weakness</span><b>{b.weakness.b}</b><p>{b.weakness.t}</p></div>}
      {b && <p className="cb-read-head">{b.headline}</p>}
      {b && b.keys.slice(0, b.weakness ? keys - 1 : keys).map((k) => <p key={k.b} className="cb-read-k"><b>{k.b}</b> {k.t}</p>)}
      {!b && sg?.habits.slice(0, 2).map((h) => <p key={h} className="cb-read-k">{h}</p>)}
      {maps && push.length > 0 && <><h3 className="cb-h3">Push for</h3>{push.slice(0, 2).map((m) => <MapWhy key={m.name} name={m.name} why={m.why} tone="push" />)}</>}
      {maps && avoid.length > 0 && <><h3 className="cb-h3">Ban or avoid</h3>{avoid.slice(0, 2).map((m) => <MapWhy key={m.name} name={m.name} why={m.why} tone="avoid" />)}</>}
      {b?.draft && keys > 2 && <p className="cb-note"><b>Their drafts:</b> {b.draft}</p>}
    </section>
  );
}
function MapWhy({ name, why, tone }: { name: string; why: string; tone: "push" | "avoid" }) {
  const m = findMap(name);
  return <div className={`cb-mapwhy t-${tone}`}>{m && <img src={mapIcon(m.slug)} alt="" />}<span><b>{name}</b><small>{why}</small></span></div>;
}

// ---------------------------------------------------------------- by phase

type MainProps = { phase: Phase; sheet: SeriesSheet; opp: Scouting | null; ours: Scouting | null; pair: ReturnType<typeof useSeriesDraftPair>; series: Series[]; drafts: ReturnType<typeof useSeriesDrafts> & object; games: ReturnType<typeof useSeriesGames> & object; them: T; pool: string[]; intel: Intel };

function Main(p: MainProps) {
  const [a, b] = p.phase === "civs" ? [<CivDraft {...p} />, p.sheet.theirs.length ? <TheirPicks {...p} /> : <TheRead intel={p.intel} maps={false} />]
    : p.phase === "pick" ? [<CivsLeft {...p} />, <PickMaps {...p} />]
    : p.phase === "pregame" || p.phase === "game" || p.phase === "over" ? [<CivsLeft {...p} />, <NextMap {...p} />]
    : [<section className="cb-main"><Maps {...p} /><EventMeta {...p} /></section>, <TheRead intel={p.intel} />];
  return <><FitCol>{a}</FitCol><FitCol>{b}</FitCol></>;
}

/**
 * A column that never cuts its text: when what's in it is taller than the column, it's scaled down step by step
 * (to 75% at most, so it stays readable from a few metres) until it fits. Refits when the text changes, pictures load or the screen resizes.
 */
function FitCol({ children }: { children: ReactNode }) {
  const outer = useRef<HTMLDivElement>(null), inner = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const o = outer.current, i = inner.current;
    if (!o || !i) return;
    let busy = false;
    const fit = () => {
      if (busy) return;
      busy = true;
      let z = 1;
      i.style.zoom = "1";
      // (a zoomed box keeps width: 100% of the column, so only the height needs checking)
      while (z > 0.75 && (i.getBoundingClientRect().height > o.getBoundingClientRect().height + 1 || i.getBoundingClientRect().width > o.getBoundingClientRect().width + 1)) {
        z = Math.round((z - 0.03) * 100) / 100;
        i.style.zoom = String(z);
      }
      busy = false;
    };
    fit();
    const ro = new ResizeObserver(() => requestAnimationFrame(fit));
    ro.observe(o);
    const mo = new MutationObserver(() => requestAnimationFrame(fit));
    mo.observe(i, { subtree: true, childList: true, characterData: true });
    i.addEventListener("load", fit, true); // pictures
    void document.fonts?.ready.then(fit);
    return () => { ro.disconnect(); mo.disconnect(); i.removeEventListener("load", fit, true); };
  }, []);
  return <div ref={outer} className="cb-col"><div ref={inner} className="cb-col-in">{children}</div></div>;
}

const NOW_LABEL: Record<MapRow["now"], string> = { open: "Open", "banned-us": "We banned", "banned-them": "They banned", "picked-us": "Our pick", "picked-them": "Their pick", admin: "Game 1" };

function Maps({ sheet, pair, opp, ours, games, series, pool, intel }: MainProps) {
  const rows = mapIntel(sheet, pair.maps, opp, ours, games, series, pool);
  const order: MapRow["now"][] = ["admin", "open", "picked-us", "picked-them", "banned-us", "banned-them"];
  rows.sort((a, b) => order.indexOf(a.now) - order.indexOf(b.now));
  const tone = mapTones(intel);
  return (
    <>
      <h2 className="cb-h">The maps <small>their habits and both records</small></h2>
      <div className="cb-maps">
        {rows.map((r) => {
          const pool = findMap(r.map);
          return (
            <div key={r.map} className={`cb-maprow n-${r.now}`}>
              {pool ? <img src={mapIcon(pool.slug)} alt="" /> : <i />}
              <span className="cb-maprow-t"><b>{r.map}{r.now === "open" && tone[r.map] && <em className={`cb-tone t-${tone[r.map]}`}>{tone[r.map] === "push" ? "push" : "avoid"}</em>}</b><small>{pool ? KIND_LABEL[pool.kind] : ""}{r.games ? ` · ${r.games} game${r.games === 1 ? "" : "s"} at the event` : ""}</small></span>
              <span className={`cb-pill n-${r.now}`}>{NOW_LABEL[r.now]}</span>
              <span className="cb-maprow-h">{r.admin ? "" : r.theyPicked || r.theyBanned ? `They: ${r.theyPicked ? `picked ×${r.theyPicked}` : ""}${r.theyPicked && r.theyBanned ? ", " : ""}${r.theyBanned ? `banned ×${r.theyBanned}` : ""}` : "They: never drafted it"}</span>
              <span className="cb-maprow-r"><small>them</small>{rec(r.them)}</span>
              <span className="cb-maprow-r"><small>us</small>{rec(r.us)}</span>
              {intel.themR && <MapMore r={intel.themR} map={r.map} />}
            </div>
          );
        })}
      </div>
    </>
  );
}

/** Under a map: the civs they played there and against, at LOS6. */
function MapMore({ r, map }: { r: TeamRead; map: string }) {
  const m = mapRead(r, map);
  const list = (l: { name: string; n: number }[]) => l.slice(0, 4).map((x) => `${x.name}${x.n > 1 ? ` ×${x.n}` : ""}`).join(", ");
  const bits = [
    m.civs.length ? <span key="c"><i>played</i> {list(m.civs)}</span> : null,
    m.vs.length ? <span key="v"><i>against</i> {list(m.vs)}</span> : null,
  ].filter(Boolean);
  return bits.length ? <span className="cb-maprow-x">{bits}</span> : null;
}

/** push / avoid per map, from the AI's brief or the suggestions */
function mapTones(intel: Intel): Record<string, "push" | "avoid"> {
  const out: Record<string, "push" | "avoid"> = {};
  const b = intel.brief;
  for (const m of b ? b.maps.push.map((x) => x.map) : intel.sug?.push.map((x) => x.name) ?? []) out[m] = "push";
  for (const m of b ? b.maps.avoid.map((x) => x.map) : intel.sug?.avoid.map((x) => x.name) ?? []) out[m] = "avoid";
  return out;
}

/** The event's civ meta, in a line or two under the maps (once there are finished civ drafts). */
function EventMeta({ series, drafts, games, sheet }: MainProps) {
  const m = meta(series, drafts, games, null, sheet.show);
  if (!m.sets) return null;
  return (
    <div className="cb-meta">
      <h3 className="cb-h3">The event so far <small>{m.sets} civ draft{m.sets === 1 ? "" : "s"}</small></h3>
      <div className="cb-meta-row"><small>Most picked</small><div className="cb-chips">{m.picks.slice(0, 5).map((x) => <CivChip key={x.name} civ={x.name} n={`×${x.n}`} />)}</div></div>
      <div className="cb-meta-row"><small>Most banned</small><div className="cb-chips">{m.bans.slice(0, 5).map((x) => <CivChip key={x.name} civ={x.name} n={`×${x.n}`} />)}</div></div>
    </div>
  );
}

const CivChip = ({ civ, n, dim, tag }: { civ: string; n?: string; dim?: boolean; tag?: string }) => (
  <span className={`cb-chip${dim ? " is-dim" : ""}`}><img src={civEmblem(civ)} alt="" /><b>{civ}</b>{n && <i>{n}</i>}{tag && <em>{tag}</em>}</span>
);

function CivDraft({ sheet, pair, opp, intel }: MainProps) {
  const { favourites, likelyBans } = civIntel(opp, pair.civs, sheet.side);
  const free = favourites.filter((f) => f.free);
  const taken = new Set((pair.civs?.entries ?? []).map((e) => e.name));
  const bans = (intel.brief?.bans.length ? intel.brief.bans.map((b) => ({ name: b.civ, why: b.why })) : intel.sug?.bans ?? []).filter((b) => !taken.has(b.name)).slice(0, 3);
  return (
    <section className="cb-main">
      {bans.length > 0 && <>
        <h2 className="cb-h">Ban suggestions <small>{intel.brief?.bans.length ? "AI" : "from the numbers"}, still free</small></h2>
        <div className="cb-bans">{bans.map((b) => <div key={b.name}><CivChip civ={b.name} /><small>{b.why}</small></div>)}</div>
      </>}
      <h2 className="cb-h cb-h-gap">Their civ habits <small>{opp?.sets.length ? `from ${opp.sets.length} set${opp.sets.length === 1 ? "" : "s"}` : "no LOS6 sets yet"}</small></h2>
      {favourites.length ? (
        <>
          <h3 className="cb-h3">Their favourites, still free <small>{free.length} of {favourites.length}</small></h3>
          <div className="cb-chips big">{favourites.map((f) => <CivChip key={f.civ} civ={f.civ} n={`picked ×${f.picked}${f.played ? ` · won ${f.won}/${f.played}` : ""}`} dim={!f.free} tag={f.takenBy === "ban" ? "banned" : f.takenBy === "us" ? "ours" : f.takenBy === "them" ? "theirs" : undefined} />)}</div>
          {likelyBans.length > 0 && <><h3 className="cb-h3">They usually ban</h3><div className="cb-chips">{likelyBans.map((f) => <CivChip key={f.civ} civ={f.civ} n={`×${f.banned}`} dim={!f.free} />)}</div></>}
        </>
      ) : <p className="cb-wait">No games played yet: their civ habits show here after their first set.</p>}
    </section>
  );
}

function TheirPicks({ sheet, pair }: MainProps) {
  const taken = new Set((pair.civs?.entries ?? []).map((e) => e.name));
  const ours = sheet.ours.map((c) => c.civ), free = CIVS.filter((c) => !taken.has(c));
  return (
    <section className="cb-side">
      <h2 className="cb-h">Their picks <small>and what beats each</small></h2>
      {sheet.theirs.length ? (
        <div className="cb-lacks">
          {sheet.theirs.map((c) => {
            const i = civInfo(c.civ), k = counterOf(c.civ, ours, free);
            return (
              <div key={c.civ}><CivChip civ={c.civ} tag={typeOf(c.civ)} />
                {i?.lacks.length ? <small>No {i.lacks.slice(0, 4).join(", ")}</small> : null}
                {k && <small className="cb-beat">Beat it with {k.beats.toLowerCase()}{k.answers.length ? `: ${k.answers.map((a) => `${a.civ}${a.ours ? " (ours)" : ""}`).join(", ")}` : ""}</small>}
              </div>
            );
          })}
        </div>
      ) : <p className="cb-wait">Their picks show here as they make them.</p>}
      {sheet.ours.length > 0 && <><h3 className="cb-h3">Ours so far</h3><div className="cb-chips">{sheet.ours.map((c) => <CivChip key={c.civ} civ={c.civ} />)}</div></>}
    </section>
  );
}

function CivsLeft({ sheet, opp, intel }: MainProps) {
  const left = sheet.theirs.filter((c) => !c.game);
  const who = (civ: string) => (opp?.players ?? []).filter((p) => p.civs.some((x) => x.civ === civ)).map((p) => p.name);
  const { pocket } = pocketRead(opp);
  return (
    <section className="cb-main">
      <h2 className="cb-h">Their civs left <small>{left.length} not played yet in this set</small></h2>
      <div className="cb-left">
        {left.map((c) => {
          const i = civInfo(c.civ), p = who(c.civ), played = opp?.played.find((x) => x.civ === c.civ);
          return (
            <div key={c.civ} className="cb-left-c">
              <img src={civEmblem(c.civ)} alt="" />
              <span><b>{c.civ}</b><small>{typeOf(c.civ)}</small>
                {(p.length > 0 || played) && <small className="cb-hist">{played ? `won ${played.wins}/${played.games} before` : ""}{p.length ? `${played ? " · " : ""}played by ${p.join(", ")}` : ""}</small>}
                {i?.lacks.length ? <small className="cb-no">No {i.lacks.slice(0, 3).join(", ")}</small> : null}
              </span>
            </div>
          );
        })}
      </div>
      {sheet.theirs.some((c) => c.game) && <p className="cb-note"><b>Played already:</b> {sheet.theirs.filter((c) => c.game).map((c) => `${c.civ} (G${c.game}${c.player ? `, ${c.player}` : ""}${c.position ? ` ${c.position}` : ""})`).join(" · ")}</p>}
      {pocket && <p className="cb-note"><b>Expect in the pocket:</b> {pocket.name} ({pocket.pocket} of {pocket.pocket + pocket.flank} games so far).</p>}
      {intel.live && intel.brief && <div className="cb-between"><h3 className="cb-h3">The read <small>AI · updated {ago(intel.builtAt)}</small></h3>{intel.brief.weakness && <div className="cb-weak"><span>Glaring weakness</span><b>{intel.brief.weakness.b}</b><p>{intel.brief.weakness.t}</p></div>}<p className="cb-read-head">{intel.brief.headline}</p>{intel.brief.keys.slice(0, 2).map((k) => <p key={k.b} className="cb-read-k"><b>{k.b}</b> {k.t}</p>)}</div>}
    </section>
  );
}

function NextMap({ sheet, opp, ours, series, drafts, games, intel }: MainProps) {
  const name = sheet.nextMap;
  const pool = findMap(name);
  const r = (sc: Scouting | null) => { const x = { w: 0, l: 0 }; for (const s of sc?.sets ?? []) for (const g of s.maps) if (name && (g.map ?? "").toLowerCase() === name.toLowerCase()) { if (g.won) x.w++; else x.l++; } return x; };
  const m = meta(series, drafts, games, name, sheet.show);
  if (!name || !pool) return <section className="cb-side"><h2 className="cb-h">The next map</h2><p className="cb-wait">Shows once the next game's map is set.</p></section>;
  return (
    <section className="cb-side">
      <h2 className="cb-h">Next map · {pool.name}</h2>
      <div className="cb-nm"><img src={mapIcon(pool.slug)} alt="" /><div><b>{pool.name}</b><span>{KIND_LABEL[pool.kind]} · {pool.hook}</span></div></div>
      <ul className="cb-ul">{[...mapNotes(pool.name), ...pool.facts].slice(0, intel.live ? 3 : 5).map((f) => <li key={f}>{f}</li>)}</ul>
      {intel.live && MAP_TIPS[pool.slug] && <><h3 className="cb-h3">From the team book</h3><ul className="cb-ul cb-tips">{MAP_TIPS[pool.slug].tips.slice(0, 2).map((t) => <li key={t.b}><b>{t.b}</b> {t.t}</li>)}</ul></>}
      <div className="cb-recs"><span><small>Them here</small>{rec(r(opp))}</span><span><small>Us here</small>{rec(r(ours))}</span><span><small>Games here</small>{m.winners.length ? games.filter((g) => g.winner && (g.map ?? "").toLowerCase() === name.toLowerCase()).length : 0}</span></div>
      {m.winners.length > 0 && <><h3 className="cb-h3">Civs that win here</h3><div className="cb-chips">{m.winners.slice(0, 6).map((x) => <CivChip key={x.civ} civ={x.civ} n={`${x.w}/${x.g}`} />)}</div></>}
    </section>
  );
}

// ---------------------------------------------------------------- the map pick, on the Intel screen

const recOn = (sc: Scouting | null, map: string) => { const x = { w: 0, l: 0 }; for (const s of sc?.sets ?? []) for (const g of s.maps) if ((g.map ?? "").toLowerCase() === map.toLowerCase()) { if (g.won) x.w++; else x.l++; } return x; };

/** While the team that lost picks the next map: each map left with both records and what it's like. */
function PickMaps({ sheet, opp, ours, intel }: MainProps) {
  const p = sheet.pick!;
  const tone = mapTones(intel);
  return (
    <section className="cb-side">
      <h2 className="cb-h">Game {p.game} · {p.side === sheet.side ? "your pick" : "their pick"}</h2>
      <div className="cb-pickmaps">
        {p.options.map((m) => {
          const pool = findMap(m);
          return (
            <div key={m}>
              {pool && <img src={mapIcon(pool.slug)} alt="" />}
              <span><b>{m}{tone[m] && <em className={`cb-tone t-${tone[m]}`}>{tone[m]}</em>}</b><small>{mapNotes(m)[0] ?? pool?.hook ?? ""}</small></span>
              <span className="cb-maprow-r"><small>them</small>{rec(recOn(opp, m))}</span>
              <span className="cb-maprow-r"><small>us</small>{rec(recOn(ours, m))}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- the set's draft, along the bottom of the Intel screen

function DraftStrip({ sheet, pair, side }: { sheet: SeriesSheet; pair: ReturnType<typeof useSeriesDraftPair>; side: Side }) {
  const bans = (d: typeof pair.civs, who: Side) => (d?.entries ?? []).filter((e) => (e.action === "ban" || e.action === "snipe") && (e.side === "host" ? "a" : "b") === who).map((e) => e.name);
  if (sheet.mapDraft === "none" && sheet.civDraft === "none") return null;
  const em = (civ: string, dim: boolean) => <img key={civ} src={civEmblem(civ)} alt={civ} title={civ} className={dim ? "is-dim" : ""} />;
  return (
    <div className="cb-strip">
      <div className="cb-strip-maps">
        <span className="cb-strip-l">Maps</span>
        {sheet.maps.map((m) => <span key={m.map} className={`cb-strip-map${m.winner ? " is-played" : ""}`}>{m.game ? `G${m.game} ` : ""}{m.map}<small>{m.by === "admin" ? "admin" : m.by === "random" ? "random" : m.by === side ? "ours" : "theirs"}</small></span>)}
        {(sheet.mapBans.ours.length > 0 || sheet.mapBans.theirs.length > 0) && <span className="cb-strip-ban">banned {[...sheet.mapBans.ours, ...sheet.mapBans.theirs].join(", ")}</span>}
      </div>
      <div className="cb-strip-civs">
        <span className="cb-strip-l">Ours</span><span className="cb-strip-em">{sheet.ours.map((c) => em(c.civ, !!c.game))}</span>
        <span className="cb-strip-l">Theirs</span><span className="cb-strip-em">{sheet.theirs.map((c) => em(c.civ, !!c.game))}</span>
        {(bans(pair.civs, side).length > 0 || bans(pair.civs, side === "a" ? "b" : "a").length > 0) && <span className="cb-strip-ban">banned {[...bans(pair.civs, side), ...bans(pair.civs, side === "a" ? "b" : "a")].join(", ")}</span>}
        {sheet.civDraft === "running" && <span className="cb-strip-live">civ draft live</span>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- the Action screen

function useTick(ms = 1000) {
  const [, set] = useState(0);
  useEffect(() => { const t = setInterval(() => set((x) => x + 1), ms); return () => clearInterval(t); }, [ms]);
}
const mmss = (secs: number) => `${Math.floor(secs / 60)}:${String(Math.max(0, secs) % 60).padStart(2, "0")}`;

type ActionProps = {
  team: Team; side: Side; s: Series; sheet: SeriesSheet; phase: Phase; pair: ReturnType<typeof useSeriesDraftPair>;
  us: T; them: T; opp: Scouting | null; ours: Scouting | null; view: ActionView; flashSecs: number; keyParam: string | null;
  /** the draft it shows (a simulator draft is drawn here; a real one goes full screen) */
  draft?: { draft_id: string; kind: "maps" | "civs" } | null;
};

function ActionScreen(p: ActionProps) {
  // (the draft and the toss fight are full screen: CabinScreen shows them itself)
  if (p.view === "off") return <div className="cb-off" />;
  if (p.view === "draft" && p.draft) return <DraftHere {...p} draftId={p.draft.draft_id} kind={p.draft.kind} />;
  if (p.view === "welcome" || p.view === "none") return <Welcome {...p} />;
  if (p.view === "pick" && p.sheet.pick) return <PickBoard {...p} />;
  if (p.view === "over") return <Big kicker="Set over" title={p.sheet.score[p.side] > p.sheet.score[p.side === "a" ? "b" : "a"] ? "You won the set" : "Set lost"} sub={`${p.sheet.score[p.side]}–${p.sheet.score[p.side === "a" ? "b" : "a"]} against ${p.them.name}. Interviews next: stay close.`} />;
  const map = p.sheet.nextMap, pool = findMap(map);
  if (p.view === "game") return <Big kicker={`Game ${p.sheet.nextGame} · in progress`} title={map ?? ""} sub="Good luck. Pause only for technical problems: up to 5 minutes per team per game." img={pool ? mapIcon(pool.slug) : undefined} />;
  return (
    <Big kicker={`Game ${p.sheet.nextGame ?? ""} next`} title={map ?? "Map to be set"} img={pool ? mapIcon(pool.slug) : undefined}
      sub="Tell the crew your line-up: each player's civ, flank or pocket. Fill in your book's page 2 if you haven't."
      notes={map ? mapNotes(map) : []} />
  );
}

function Big({ kicker, title, sub, img, notes }: { kicker: string; title: string; sub?: string; img?: string; notes?: string[] }) {
  return (
    <div className="cb-big">
      {img && <img src={img} alt="" />}
      <span className="cb-kicker">{kicker}</span>
      <b>{title}</b>
      {sub && <p>{sub}</p>}
      {notes && notes.length > 0 && <ul className="cb-ul">{notes.map((n) => <li key={n}>{n}</li>)}</ul>}
    </div>
  );
}

function Welcome({ us, s, sheet }: ActionProps) {
  return (
    <div className="cb-big cb-welcome">
      <TeamCrest name={us.name} kind="badge" className="cb-welcome-badge" />
      <span className="cb-kicker">{s.label}{s.starts_at ? ` · ${lahoreTime(s.starts_at)}` : ""}</span>
      <b>Welcome, {us.name}</b>
      <ol className="cb-steps">
        <li>Log in to Steam and the game; check your hotkeys and settings.</li>
        <li>{sheet.mapDraft === "none" ? "Your captain drafts on this screen when the admin starts the draft. Open your book at this set's page 1 and plan it together." : "The drafts are running: your captain drafts on this screen."}</li>
        <li>The other screen shows what we know about your opponent, all set long.</li>
      </ol>
    </div>
  );
}

/** The captain's draft, on this screen (our /draft page, as this team's captain). Simulated drafts just show how far they are. */
function DraftHere({ side, draftId, kind, pair }: ActionProps & { draftId: string; kind: "maps" | "civs" }) {
  if (/^(sim|random)-/.test(draftId)) {
    const d = kind === "maps" ? pair.maps : pair.civs;
    return <Big kicker={`${kind === "maps" ? "Map" : "Civ"} draft · simulated`} title={`Turn ${Math.min((d?.next ?? 0) + 1, d?.turns.length ?? 0)} of ${d?.turns.length ?? 0}`} sub="A simulator draft: on the day, the captain drafts here with the mouse." />;
  }
  return <iframe className="cb-frame" src={page(`/draft?d=${encodeURIComponent(draftId)}&as=${side}&cabin=1`)} title="Your draft" />;
}

/** After a game: the team that lost picks the next map here; the other team sees them picking. Flashes after a while. */
function PickBoard({ team, side, s, sheet, them, opp, ours, flashSecs, keyParam }: ActionProps) {
  useTick(1000);
  const p = sheet.pick!;
  const mine = p.side === side;
  const secs = Math.max(0, Math.round((Date.now() - Date.parse(p.since)) / 1000));
  const flash = mine && secs >= flashSecs;
  const [chosen, setChosen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const confirm = async () => {
    if (!chosen || !keyParam) return;
    setBusy(true); setErr(null);
    try { await cabinMapPick(team, keyParam, s.id, p.game, chosen); } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };
  return (
    <div className={`cb-pick${flash ? " is-flash" : ""}${mine ? "" : " is-theirs"}`}>
      <div className="cb-pick-head">
        <span className="cb-kicker">Game {p.game} · {mine ? "you lost the last game: you pick the map" : `${them.name} pick the map`}</span>
        <b>{mine ? "Pick the next map" : `${them.name} are picking…`}</b>
        <span className="cb-pick-time">{mmss(secs)}</span>
      </div>
      <div className="cb-pick-maps">
        {p.options.map((m) => {
          const pool = findMap(m);
          return (
            <button key={m} className={chosen === m ? "on" : ""} disabled={!mine || busy} onClick={() => setChosen(m)}>
              {pool && <img src={mapIcon(pool.slug)} alt="" />}
              <b>{m}</b>
              <small>{pool ? KIND_LABEL[pool.kind] : ""}</small>
              <span className="cb-pick-rec">them {rec(recOn(opp, m))} · us {rec(recOn(ours, m))}</span>
            </button>
          );
        })}
      </div>
      {mine && (
        <div className="cb-pick-go">
          {keyParam ? <button disabled={!chosen || busy} onClick={confirm}>{chosen ? `Play game ${p.game} on ${chosen}` : "Tap a map, then confirm"}</button>
            : <p>This screen can't pick (its link has no key): tell the crew your map.</p>}
          {err && <p className="cb-err">{err}</p>}
        </div>
      )}
    </div>
  );
}

/**
 * What the team books' QR code opens (?series=&t=&ti=&draft=set): a choice of the set's map draft, its civ draft (both
 * to watch: the captain drafts from the crew's link or the cabin's Action screen) or the competitive intelligence
 * (the same URL with &view=intel, the screen these codes opened before). Made for phones.
 */
function BookChooser({ s, team, them, inSet, maps, civs, mapsDone, civsDone, intel }: {
  s: Series | null; team: string | null; them: string | null; inSet: boolean;
  maps: string | null; civs: string | null; mapsDone: boolean; civsDone: boolean; intel: string;
}) {
  useEffect(() => { document.title = `LOS6 · ${s?.code ?? "Your set"}${team ? ` · ${team}` : ""}`; }, [s?.code, team]);
  const state = (id: string | null, done: boolean) => (!id ? "Not started yet" : done ? "Finished: see the result" : "Open: watch it live");
  const Opt = ({ href, title, sub, off }: { href: string; title: string; sub: string; off?: boolean }) =>
    off ? <span className="cbk-opt off"><b>{title}</b><em>{sub}</em></span>
      : <a className="cbk-opt" href={href}><b>{title}</b><em>{sub}</em></a>;
  return (
    <main className="cbk">
      <img className="cbk-logo" src="/brand/logo-icon-96.webp" alt="" />
      <p className="cbk-kick">{s ? `${s.code} · ${s.label}` : "League of Shaheens VI"}</p>
      <h1>{team && <TeamCrest name={team} className="cbk-crest" />}{team ?? "Your set"}{them && <small>vs {them}</small>}</h1>
      {s && !inSet && <p className="cbk-note">{team ? `${team} isn't in ${s.code}${s.stage === "final" ? " (yet): the Grand Final's teams are set when the group stage ends" : ""}.` : "This link's team isn't in LOS6."}</p>}
      <nav className="cbk-opts">
        <Opt href={page(`/draft?d=${encodeURIComponent(maps ?? "")}`)} title="Map draft" sub={state(maps, mapsDone)} off={!maps} />
        <Opt href={page(`/draft?d=${encodeURIComponent(civs ?? "")}`)} title="Civ draft" sub={state(civs, civsDone)} off={!civs} />
        <Opt href={intel} title="Competitive intelligence" sub="The opponent, the maps, their civ habits, the next map" />
      </nav>
      <p className="cbk-foot">Your captain drafts from the crew's link or the cabin screen. These are to follow along.</p>
    </main>
  );
}

/** After a toss that swapped the sides: the teams change cabins before the draft (the host sits in Cabin A). */
function SwapCabins({ team, host, guest, us, onDone }: { team: Team; host: string; guest: string; us: string; onDone: () => void }) {
  return (
    <div className="cb-big cb-swap">
      <span className="cb-kicker">Before the draft</span>
      <b>Swap cabins</b>
      <p><b>{host}</b> won the toss and is the host: <b>{host} → Cabin A</b>, <b>{guest} → Cabin B</b>.</p>
      <p>This is Cabin {team}: <b>{us}</b> sits here and drafts on this screen.</p>
      <button className="cb-swap-ok" onClick={onDone}>{us} is in this cabin now</button>
    </div>
  );
}
