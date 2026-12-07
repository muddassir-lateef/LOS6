// Match → Game log: the only place a series' score comes from (migration 0040 recounts
// it from these games). After each game the crew records the map, the winner and each
// team's three civs (four in the show match) with who played them and flank/pocket: all required once there's a
// winner. A game starts with its line-up (map and civs, no winner): Start game N opens this form
// and "Save line-up and start game N" starts its timer in the same save ("Save, start later" for a
// line-up known early). Saving a result pays out that game's prediction in the same step.

import { GameNotes } from "./GameNotes";
import { useGameNotes } from "../lib/gameNotes";
import { useSim } from "../lib/simulator";
import { ask } from "../lib/confirm";
import { Coins, Crown, Eraser, Lock, Play, Save, ScrollText, Undo2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { dropRecordDraft, readRecordDraft, saveRecordDraft } from "../lib/resume";
import { adminMap, CIVS, draftMaps } from "../lib/cmPresets";
import { game1Map } from "../lib/draft";
import { coinFmt, pot } from "../lib/coins";
import { sideName, sideTeam, usePolls, useSeries, useTeamsOrPlaceholders, type Poll, type Series, teamAt, teamSize } from "../lib/series";
import {
  clearGame, gameProblems, payoutFor, saveGame, settlePoll, tally, useSeriesDraftPair, useSeriesGames,
  type GameCiv, type Position, type SeriesGame, type Side,
} from "../lib/seriesGames";

import { supabase } from "../lib/auth";
import { decided, restoreClock, startGameRows, useSeriesClock, type ClockRow } from "../lib/seriesClock";
import { offerUndo } from "../lib/undo";
import { draftPicks, draftsBlock, draftsBlockGame1, draftSteps, randomSeriesDrafts } from "../lib/seriesDrafts";
import { HelpLink } from "./HelpDrawer";



/** A shuffled copy (game 1's random line-up). */
const shuffle = <T,>(l: T[]) => { const a = [...l]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/** open: which game's form to open (set from the Series card's "Record game N"); key changes reopen it. */
/** Puts game n back the way it was before a change (its old record, or none). */
const putBack = (seriesId: string, n: number, was: SeriesGame | null | undefined) =>
  was ? saveGame({ series_id: was.series_id, game: was.game, map: was.map, winner: was.winner, civs: was.civs }) : clearGame(seriesId, n);

export function GameLog({ open: ask, tc }: { open?: { series: string; game: number; key: number } | null; tc?: () => Promise<string | null> }) {
  const series = useSeries();
  const teams = useTeamsOrPlaceholders();
  const polls = usePolls() ?? [];
  const live = series?.find((s) => s.status === "live") ?? null;
  const [pick, setPick] = useState<string | null>(null);
  const sel = series?.find((s) => s.id === pick) ?? live ?? series?.find((s) => s.status === "upcoming") ?? null;
  const games = useSeriesGames(sel?.id ?? null);
  const pair = useSeriesDraftPair(sel?.id ?? null);
  // game 1: the map draft's random pick (the show match: its admin map, Arabia)
  const admin = sel ? adminMap(teamSize(sel)) : null;
  const g1 = game1Map(pair.maps, admin);
  const g1Label = g1 ? `${g1} (${admin ? "admin pick" : "random pick"})` : null;
  const clock = useSeriesClock(sel?.id ?? null);
  const notes = useGameNotes(sel?.id ?? null);
  const [open, setOpen] = useState<number | null>(null);
  // a game asked for from elsewhere ("Record game N", the bell, resume): opened once its series is
  // showing, which may be after the series list has loaded (this card can be mounted by the request)
  const want = useRef<{ series: string; game: number } | null>(null);
  useEffect(() => {
    const w = want.current;
    if (w && sel?.id === w.series) {
      want.current = null;
      setOpen(w.game);
      setTimeout(() => document.getElementById("gl-title")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    } else if (!w) setOpen(null);
  }, [sel?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!ask) return;
    want.current = { series: ask.series, game: ask.game };
    setPick(ask.series);
    if (sel?.id === ask.series) {
      want.current = null;
      setOpen(ask.game);
      setTimeout(() => document.getElementById("gl-title")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    }
  }, [ask?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!series || !sel) return null;
  const mine = (games ?? []).filter((g) => g.series_id === sel.id);
  const t = tally(mine);
  const names = { a: sideName(sel, "a", series, teams), b: sideName(sel, "b", series, teams) };
  const roster = (side: Side) => {
    return teamAt(teams, sideTeam(sel, side, series, teams.length))?.players.map((p) => p.name) ?? [];
  };
  const next = Math.min(sel.best_of, mine.filter((g) => g.winner).reduce((n, g) => Math.max(n, g.game), 0) + 1);
  const timer = (clock ?? []).filter((r) => r.series_id === sel.id && r.game > 0);
  /** Saving game n's line-up starts it: it hasn't started, the games before it are recorded, the set isn't over. */
  const canStartBase = (n: number) => !timer.some((r) => r.game === n) && sel.status !== "done" && !decided(sel)
    && Array.from({ length: n - 1 }, (_, i) => i + 1).every((k) => mine.some((g) => g.game === k && g.winner));
  // ...and game 1 only once both drafts are done (lib/seriesDrafts draftsBlock)
  const draftBlock = draftsBlock(draftSteps(pair));
  const startable = (n: number) => canStartBase(n) && (n !== 1 || !draftBlock);

  return (
    <section className="card" aria-labelledby="gl-title">
      <div className="card-head">
        <h2 className="card-title" id="gl-title"><ScrollText size={16} /> Game log</h2>
        <HelpLink slug="match" label="Recording games" />
        <label className="sr-only" htmlFor="gl-series">Series</label>
        <select id="gl-series" className="select gl-series" value={sel.id} onChange={(e) => setPick(e.target.value)}>
          {series.map((s) => <option key={s.id} value={s.id}>{s.label}: {sideName(s, "a", series, teams)} vs {sideName(s, "b", series, teams)}{s.status === "live" ? " (on air)" : s.status === "done" ? " (finished)" : ""}</option>)}
        </select>
        <span className="pill mono" title="The series score, counted from these games">{t.a}–{t.b}</span>
      </div>
      <div className="card-body stack">
        <p className="muted xs">
          The score comes only from here. To record a winner you need the <b>map</b> and each team’s <b>{teamSize(sel) === 3 ? "three" : "four"} civs</b>, each with <b>who played it</b> and <b>flank or pocket</b>.
          You can fill in the map and civs before the game starts (no winner yet): the Versus scene then shows the matchup.
        </p>
        <ol className="gl-list">
          {Array.from({ length: sel.best_of }, (_, i) => {
            const n = i + 1;
            const g = mine.find((x) => x.game === n) ?? null;
            const isOpen = open === n;
            return (
              <li key={n} className={`gl-game${isOpen ? " is-open" : ""}${g?.winner ? " is-done" : ""}`}>
                <button className="gl-row" onClick={() => setOpen(isOpen ? null : n)} aria-expanded={isOpen}>
                  <b className="mono">G{n}</b>
                  <span>{g?.map ?? (n === 1 && g1Label ? g1Label : "Map not set")}</span>
                  <span className="gl-res">{g?.winner ? <><Crown size={14} /> {names[g.winner]}</> : timer.some((r) => r.game === n && !r.ended_at) ? <><span className="dot dot-pulse" /> Playing</> : timer.some((r) => r.game === n) ? "Over · record the result" : n === next ? (g?.civs.length ? "Line-up saved · up next" : "Up next") : ""}</span>
                  <span className="gl-civs muted xs">{g?.civs.length ? `${g.civs.filter((c) => c.side === "a").map((c) => c.civ).join(", ")} vs ${g.civs.filter((c) => c.side === "b").map((c) => c.civ).join(", ")}` : ""}</span>
                  <span className="btn btn-sm">{isOpen ? "Close" : g?.winner ? "Edit" : "Record"}</span>
                </button>
                {isOpen && (
                  <GameEditor key={`${sel.id}-${n}-${pair.civs?.done ? "drafted" : ""}`} s={sel} n={n} g={g} names={names} roster={roster}
                    prev={[...mine].filter((x) => x.game < n && x.civs.length).sort((x, y) => y.game - x.game)[0] ?? null}
                    playedCivs={new Set(mine.filter((x) => x.game < n && x.winner).flatMap((x) => x.civs.map((c) => `${c.side}:${c.civ}`)))}
                    maps={[...draftPicks(pair.maps, "a"), ...draftPicks(pair.maps, "b")]} game1={g1} game1Label={g1Label} civPicks={{ a: draftPicks(pair.civs, "a"), b: draftPicks(pair.civs, "b") }}
                    polls={polls} onDone={() => setOpen(null)} startable={startable(n)} tc={tc}
                    draftBlock={n === 1 && canStartBase(1) ? draftBlock : null} />
                )}
                {isOpen && (g?.winner || timer.some((r) => r.game === n)) && <GameNotes key={`${sel.id}-${n}-notes`} s={sel} game={n} rows={(notes ?? []).filter((x) => x.game === n)} done={!!g?.winner} />}
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}

function GameEditor({ s, n, g, names, roster, maps, game1, game1Label, civPicks, polls, onDone, prev, playedCivs, startable, tc, draftBlock }: {
  s: Series; n: number; g: SeriesGame | null; names: Record<Side, string>; roster: (side: Side) => string[];
  /** the set's game 1 map (the draft's random pick, or the show match's admin map) and its label */
  maps: string[]; game1: string | null; game1Label: string | null; civPicks: Record<Side, string[]>; polls: Poll[]; onDone: () => void;
  /** Game n hasn't started and can: saving its line-up starts it (Save line-up only = later). */
  startable?: boolean; tc?: () => Promise<string | null>;
  /** Game 1 only: why it can't start yet (the drafts aren't done). Its line-up can still be saved. */
  draftBlock?: string | null;
  /** The last earlier game with civs: its players and positions are copied in (all still editable). */
  /** "a:Franks": civs each team played in the earlier games of the set (each drafted civ is played once). */
  prev?: SeriesGame | null; playedCivs?: Set<string>;
}) {
  // the random drafts are for rehearsals: only while a simulation runs (Live → Simulator does them too)
  const simOn = !!useSim()?.started_at;
  // A new game starts filled in: each slot keeps last game's player and flank/pocket (teams
  // rarely change seats), and gets a drafted civ that hasn't been played yet. Every field
  // stays a normal menu, so anything that changed is one click to fix.
  const fresh = (side: Side) => civPicks[side].filter((c) => !playedCivs?.has(`${side}:${c}`));
  const blank = (side: Side): GameCiv[] => {
    const before = prev?.civs.filter((c) => c.side === side) ?? [];
    const civsLeft = fresh(side);
    // game 1 (no game before it): the drafted civs, the players and the positions dealt at random
    // (one pocket, the rest flanks; two pockets in 4v4). Later games copy the game before, as above.
    if (!before.length) {
      const size = teamSize(s);
      const civ = shuffle(civsLeft), who = shuffle(roster(side));
      const pockets = new Set(shuffle(Array.from({ length: size }, (_, i) => i)).slice(0, size - 2));
      const any = civ.length > 0 || who.length > 0;
      return Array.from({ length: size }, (_, i) => ({ side, civ: civ[i] ?? "", player: who[i] ?? null, position: any ? (pockets.has(i) ? "pocket" : "flank") : null }));
    }
    return Array.from({ length: teamSize(s) }, (_, i) => ({ side, civ: civsLeft[i] ?? "", player: before[i]?.player ?? null, position: before[i]?.position ?? null }));
  };
  const prefilled = !g?.civs.length && !!prev;
  // game 1's random deal (see blank): say so, so nobody saves it without a look
  const dealt = !g?.civs.length && !prev && (civPicks.a.length > 0 || civPicks.b.length > 0 || roster("a").length > 0);
  const [showPrefill, setShowPrefill] = useState(prefilled);
  const clearPrefill = () => {
    setCivs({ a: civs.a.map((c) => ({ ...c, player: null, position: null })), b: civs.b.map((c) => ({ ...c, player: null, position: null })) });
    setShowPrefill(false);
  };
  const fromSaved = (side: Side): GameCiv[] => {
    const have = g?.civs.filter((c) => c.side === side) ?? [];
    return have.length ? [...have, ...blank(side).map((c) => ({ ...c, civ: "" }))].slice(0, teamSize(s)) : blank(side);
  };
  // what the form starts with; unsaved changes are kept in this browser, so a reload fills them back in
  const base = useRef({ map: g?.map ?? (n === 1 ? game1 ?? "" : ""), winner: g?.winner ?? null, civs: { a: fromSaved("a"), b: fromSaved("b") } as Record<Side, GameCiv[]> }).current;
  const [kept] = useState(() => { const d = readRecordDraft(s.id, n); return d && (!g || d.at > Date.parse(g.updated_at)) ? d : null; });
  const [restored, setRestored] = useState(!!kept);
  const [map, setMap] = useState(kept?.map ?? base.map);
  const [winner, setWinner] = useState<Side | null>(kept ? kept.winner : base.winner);
  const [civs, setCivs] = useState<Record<Side, GameCiv[]>>(kept ? { a: kept.civs.filter((c) => c.side === "a"), b: kept.civs.filter((c) => c.side === "b") } : base.civs);
  useEffect(() => {
    const same = JSON.stringify({ map, winner, civs }) === JSON.stringify(base);
    if (same) dropRecordDraft(s.id, n);
    else saveRecordDraft({ series: s.id, code: s.code, game: n, map, winner, civs: [...civs.a, ...civs.b] });
  }, [map, winner, civs]); // eslint-disable-line react-hooks/exhaustive-deps
  // saved, cleared or closed: nothing left to keep (a reload doesn't run this, so it keeps them)
  useEffect(() => () => dropRecordDraft(s.id, n), [s.id, n]);
  const startOver = () => { setMap(base.map); setWinner(base.winner); setCivs(base.civs); setRestored(false); };
  const [pay, setPay] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const all = [...civs.a, ...civs.b];
  const problems = gameProblems({ map: map || null, winner, civs: all }, names, teamSize(s));
  const payout = !g?.winner ? payoutFor(polls, names, winner, s.id, n) : null;

  const set = (side: Side, i: number, patch: Partial<GameCiv>) => setCivs((c) => ({ ...c, [side]: c[side].map((x, j) => (j === i ? { ...x, ...patch } : x)) }));

  /** start: the line-up starts the game. force: game 1 without its drafts (asked first). */
  const save = async (start = false, force = false) => {
    setTried(true);
    if (problems.length) return;
    setBusy(true); setErr(null);
    try {
      // checked again at the moment of starting: a draft may have been reset since this form opened
      if (start && n === 1 && !winner && !force) { const why = await draftsBlockGame1(s.id); if (why) throw new Error(why); }
      const was = g ? { ...g } : null;
      // a winner ends the game's timer (database trigger): undo puts the timer back too
      const clock = (await supabase.from("series_clock").select("*").eq("series_id", s.id)).data as ClockRow[] | null;
      await saveGame({ series_id: s.id, game: n, map: map || null, winner, civs: all });
      // the line-up is the start of the game: its timer starts (clips belong to it, predictions lock)
      const started = start && !winner ? (await startGameRows(s, n, tc ? await tc().catch(() => null) : null), true) : false;
      const paid = payout && pay && payout.answer >= 0 ? { id: payout.poll.id, answer: payout.poll.answer, status: payout.poll.status } : null;
      if (paid) await settlePoll(paid.id, payout!.answer);
      offerUndo(`${s.code} game ${n} ${winner ? "result saved" : started ? "line-up saved, game started" : "line-up saved"}${paid ? " (and paid out)" : ""}`, async () => {
        if (paid) { const r = await supabase.from("polls").update({ answer: paid.answer, status: paid.status, updated_at: new Date().toISOString() }).eq("id", paid.id); if (r.error) throw new Error(r.error.message); }
        await putBack(s.id, n, was);
        if (clock) await restoreClock(s.id, clock);
      });
      onDone();
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };
  const undoWinner = async () => {
    if (!g || !(await ask(`Take back game ${n}’s result? The score drops by one; the map and civs stay.`))) return;
    setBusy(true);
    try {
      const was = { ...g };
      await saveGame({ ...g, winner: null });
      offerUndo(`${s.code} game ${n} result taken back`, () => putBack(s.id, n, was));
      onDone();
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };
  const clear = async () => {
    if (!(await ask(`Clear everything recorded for game ${n}?${g?.winner ? " The score drops by one." : ""}`))) return;
    setBusy(true);
    try {
      const was = g ? { ...g } : null;
      await clearGame(s.id, n);
      offerUndo(`${s.code} game ${n} cleared`, () => putBack(s.id, n, was));
      onDone();
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };

  const drafted = [...new Set(maps)].filter((m) => m !== game1);
  const need = (bad: boolean) => (tried && winner && bad ? " is-missing" : "");
  return (
    <div className="gl-edit">
      <div className="gl-top">
        <label className="field">Map
          <select className={`select${need(!map)}`} value={map} onChange={(e) => setMap(e.target.value)}>
            <option value="">Pick the map…</option>
            {game1 && <option value={game1}>{game1Label}</option>}
            {drafted.length > 0 && <optgroup label="Drafted for this series">{drafted.map((m) => <option key={m} value={m}>{m}</option>)}</optgroup>}
            <optgroup label="All maps">{draftMaps(teamSize(s)).filter((m) => !drafted.includes(m) && m !== game1).map((m) => <option key={m} value={m}>{m}</option>)}</optgroup>
          </select>
        </label>
        <div className="field">Who won
          <div className="seg gl-winner" role="group" aria-label="Who won">
            {(["a", "b"] as const).map((x) => <button key={x} type="button" aria-pressed={winner === x} onClick={() => setWinner(x)}><Crown size={13} /> {names[x]}</button>)}
            <button type="button" aria-pressed={winner === null} onClick={() => setWinner(null)}>Not played yet</button>
          </div>
        </div>
      </div>

      {restored && (
        <p className="gl-prefill gl-restored small" role="status">
          Filled back in from before the page reloaded: <b>not saved yet</b>. Check it and save. <button type="button" className="btn btn-ghost btn-sm" onClick={startOver}>Start over</button>
        </p>
      )}
      {dealt && !restored && (
        <p className="gl-prefill small">
          Dealt at random: the drafted civs, who plays them and flank/pocket. Change anything that’s different, it’s all editable. <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCivs({ a: blank("a"), b: blank("b") })}>Deal again</button>
        </p>
      )}
      {showPrefill && !restored && prev && (
        <p className="gl-prefill small">
          Filled in from <b>game {prev.game}</b>: who played each slot and flank/pocket{fresh("a").length || fresh("b").length ? ", plus drafted civs not played yet" : ""}.
          Change anything that’s different, it’s all editable. <button type="button" className="btn btn-ghost btn-sm" onClick={clearPrefill}>Clear players &amp; positions</button>
        </p>
      )}
      <div className="gl-teams">
        {(["a", "b"] as const).map((side) => (
          <fieldset key={side} className="gl-team">
            <legend>{names[side]} {winner === side && <Crown size={13} />}</legend>
            <div className="gl-civ gl-civ-head muted xs" aria-hidden><span>Civ</span><span>Played by</span><span>Position</span></div>
            {civs[side].map((c, i) => (
              <div key={i} className="gl-civ">
                <label className="sr-only" htmlFor={`gl-${side}-${i}-civ`}>{names[side]} civ {i + 1}</label>
                <select id={`gl-${side}-${i}-civ`} className={`select${need(!c.civ)}`} value={c.civ} onChange={(e) => set(side, i, { civ: e.target.value })}>
                  <option value="">Civ…</option>
                  {civPicks[side].length > 0 ? <>
                    {/* only the civs this team drafted; one played in an earlier game of the set can't be played again */}
                    <optgroup label="Their picks">{civPicks[side].map((x) => <option key={x} value={x} disabled={(all.some((y) => y.civ === x) || !!playedCivs?.has(`${side}:${x}`)) && x !== c.civ}>{x}{playedCivs?.has(`${side}:${x}`) ? " (played)" : ""}</option>)}</optgroup>
                    {c.civ && !civPicks[side].includes(c.civ) && <option value={c.civ}>{c.civ} (not drafted)</option>}
                  </> : <optgroup label="All civs (no civ draft yet)">{CIVS.map((x) => <option key={x} value={x} disabled={all.some((y) => y.civ === x) && x !== c.civ}>{x}</option>)}</optgroup>}
                </select>
                <label className="sr-only" htmlFor={`gl-${side}-${i}-p`}>{names[side]} civ {i + 1}: played by</label>
                <select id={`gl-${side}-${i}-p`} className={`select${need(!c.player)}`} value={c.player ?? ""} onChange={(e) => set(side, i, { player: e.target.value || null })}>
                  <option value="">Player…</option>
                  {roster(side).map((p) => <option key={p} value={p} disabled={civs[side].some((x, j) => j !== i && x.player === p)}>{p}</option>)}
                </select>
                <label className="sr-only" htmlFor={`gl-${side}-${i}-pos`}>{names[side]} civ {i + 1}: position</label>
                <select id={`gl-${side}-${i}-pos`} className={`select${need(!c.position)}`} value={c.position ?? ""} onChange={(e) => set(side, i, { position: (e.target.value || null) as Position | null })}>
                  <option value="">Position…</option>
                  {/* a 3v3 team has one pocket and two flanks (4v4: two of each) */}
                  <option value="flank" disabled={c.position !== "flank" && civs[side].filter((x) => x.position === "flank").length >= 2}>Flank</option>
                  <option value="pocket" disabled={c.position !== "pocket" && civs[side].filter((x) => x.position === "pocket").length >= teamSize(s) - 2}>Pocket</option>
                </select>
              </div>
            ))}
          </fieldset>
        ))}
      </div>

      {payout && payout.answer >= 0 && (
        <label className="row small gl-pay">
          <input type="checkbox" checked={pay} onChange={(e) => setPay(e.target.checked)} />
          <Coins size={14} /> Also pay out “{payout.poll.question}”: {names[winner!]} was right ({coinFmt(pot(payout.poll).total)} coins in the pot)
        </label>
      )}
      {tried && problems.length > 0 && (
        <ul className="error-text small gl-problems" role="alert">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
      )}
      {err && <p className="error-text small" role="alert">{err}</p>}
      {draftBlock && !winner && (
        <div className="gl-draftwait" role="status">
          <Lock size={14} />
          <span>{draftBlock} You can fill in and save the line-up now; <b>Save line-up and start game 1</b> appears when both drafts are finished.</span>
          <a className="btn btn-sm" href="/draft" target="_blank" rel="noreferrer">Open /draft</a>
          <button className="btn btn-sm btn-ghost" disabled={busy}
            title="Only if the drafts were done some other way (aoe2cm was down, or done on paper)"
            onClick={async () => (await ask(`Start game 1 without the drafts?\n\n${draftBlock}\n\nOnly do this if the drafts were done some other way (aoe2cm was down, or on paper). The stream's Draft scene will be empty for this set.`, { ok: "Start game 1 anyway", danger: true })) && save(true, true)}>
            Start without drafts
          </button>
          {simOn && <button className="btn btn-sm btn-ghost" disabled={busy}
            title="In a simulation: finishes this set's map and civ drafts with random bans and picks (no aoe2cm). Undo removes them."
            onClick={async () => {
              if (!(await ask(`Fill ${s.code}'s drafts with random bans and picks?

For testing: the map and civ drafts that aren't finished get finished random ones (a finished draft is kept). They count like real drafts (game 1 can start, the civ lists, the Draft scene). Undo removes them.`, { ok: "Random drafts" }))) return;
              setBusy(true); setErr(null);
              try {
                const r = await randomSeriesDrafts({ seriesId: s.id, code: s.code, host: names.a, guest: names.b, bestOf: s.best_of, size: teamSize(s), by: null });
                if (r.made) offerUndo(`${s.code}: random drafts`, r.undo);
              } catch (e) { setErr((e as Error).message); }
              setBusy(false);
            }}>
            Random drafts (simulation)
          </button>}
        </div>
      )}
      <div className="row gl-actions">
        <span className="muted xs">{winner ? "Saving updates the score and the standings." : startable ? `Saving the line-up starts game ${n}: its timer runs, clips belong to it, open predictions lock, and the "game starts" automations run.` : "No winner yet: saves the line-up only, the score doesn’t change."}</span>
        <span className="grow" />
        {g?.winner && <button className="btn btn-sm btn-ghost" onClick={undoWinner} disabled={busy}><Undo2 size={14} /> Take back the result</button>}
        {g && <button className="btn btn-sm btn-ghost" onClick={clear} disabled={busy}><Eraser size={14} /> Clear</button>}
        {!winner && startable && <button className="btn btn-sm btn-ghost" onClick={() => save(false)} disabled={busy} title="For a line-up known early (the Versus scene shows it): the game starts when you save again, or Start game">Save, start later</button>}
        {!winner && startable
          ? <button className="btn btn-primary" onClick={() => save(true)} disabled={busy}><Play size={15} /> {busy ? "Saving…" : `Save line-up and start game ${n}`}</button>
          : <button className="btn btn-primary" onClick={() => save(false)} disabled={busy}><Save size={15} /> {busy ? "Saving…" : winner ? `Save game ${n} result` : `Save game ${n} line-up`}</button>}
      </div>
    </div>
  );
}
