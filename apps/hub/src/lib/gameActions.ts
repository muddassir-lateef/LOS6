// Copilot's game log tools. game.record: "game 2 on Menindee, Lions won; Ali Huns
// pocket, ...". The game log is the only source of the score, so recording a winner
// needs the whole game (map, both teams' three civs with player and flank/pocket) and is
// sensitive: the person sees it all in plain words, with the prediction it pays out,
// and presses Allow first. games.read lists results (for recaps). There's no delete.

import { vodChapters } from "./chapters";
import type { BroadcastAction } from "./actions";
import { adminMap, CIVS } from "./cmPresets";
import { MAP_POOL, SHOW_ONLY_MAPS } from "./maps";
import type { PublishedTeam } from "./publishedTeams";
import { sideName, sideTeam, type Series, teamAt, teamSize } from "./series";
import { clearGame, gameProblems, payoutFor, saveGame, settlePoll, tally, type GameCiv, type Position, type SeriesGame, type Side } from "./seriesGames";
import type { Poll } from "./series";
import { cancelGame, clockState, decided, elapsed, endGame, endSeries, recordedGames, restoreClock, resumeGame, startGame, startGameRows, startSeriesClock, type ClockRow } from "./seriesClock";
import { offerUndo } from "./undo";
import { draftedCivs, draftsBlockGame1 } from "./seriesDrafts";
import { supabase } from "./auth";
import type { useHubState } from "./state";

type Hub = ReturnType<typeof useHubState>;
const norm = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]/g, "");

function findCiv(raw: string) {
  const q = norm(raw);
  return CIVS.find((c) => norm(c) === q) ?? CIVS.find((c) => norm(c).startsWith(q) && q.length >= 3) ?? null;
}
/** Both pools: the tournament's and the show match's older one. */
const ANY_MAP = [...MAP_POOL, ...SHOW_ONLY_MAPS];
function findMapName(raw: string) {
  const q = norm(raw);
  return ANY_MAP.find((m) => norm(m.name) === q || norm(m.slug) === q)?.name ?? ANY_MAP.find((m) => norm(m.name).startsWith(q) && q.length >= 3)?.name ?? null;
}

/** "Franks (Ali, pocket), Britons, Mongols (flank)" → civs with optional player and position. */
function parseCivs(raw: unknown, side: Side, roster: string[]): GameCiv[] {
  const text = String(raw ?? "").trim();
  if (!text) return [];
  const items = text.match(/[^,(]+(\([^)]*\))?/g)?.map((x) => x.trim()).filter(Boolean) ?? [];
  if (items.length > 4) throw new Error(`Team ${side.toUpperCase()}: at most 4 civs.`);
  return items.map((item) => {
    const m = /^([^(]+?)\s*(?:\(([^)]*)\))?$/.exec(item)!;
    const civ = findCiv(m[1]);
    if (!civ) throw new Error(`“${m[1].trim()}” isn’t a civ name.`);
    let player: string | null = null;
    let position: Position | null = null;
    for (const tok of (m[2] ?? "").split(/[,/;]|\s+-\s+/).map((t) => t.trim()).filter(Boolean)) {
      if (/^(flank|pocket)$/i.test(tok)) position = tok.toLowerCase() as Position;
      else player = roster.find((p) => norm(p) === norm(tok)) ?? roster.find((p) => norm(p).startsWith(norm(tok))) ?? tok.slice(0, 40);
    }
    return { side, civ, player, position };
  });
}

const civText = (c: GameCiv) => c.civ + (c.player || c.position ? ` (${[c.player, c.position].filter(Boolean).join(", ")})` : "");

export function gameActions(ctx: { hub: Hub; series: Series[]; teams: PublishedTeam[]; games: SeriesGame[]; polls: Poll[]; clock?: ClockRow[] }): BroadcastAction[] {
  const { series, teams, games, polls } = ctx;
  const clock = ctx.clock ?? [];
  const findSeries = (code: unknown) => {
    const c = String(code ?? "").trim().toLowerCase();
    const s = c ? series.find((x) => x.code.toLowerCase() === c || x.label.toLowerCase() === c || x.label.toLowerCase() === `match ${c.replace(/^m/, "")}`)
      : series.find((x) => x.status === "live");
    if (!s) throw new Error(c ? `No series “${code}”. Use a code like M3 or GF.` : "No series is on air: say which one (e.g. M3).");
    return s;
  };

  /** Works out the full record from the arguments (merged with what's saved), without saving. */
  const plan = (a: Record<string, unknown>) => {
    const s = findSeries(a.series);
    const names = { a: sideName(s, "a", series, teams), b: sideName(s, "b", series, teams) };
    const roster = (side: Side) => teamAt(teams, sideTeam(s, side, series, teams.length))?.players.map((p) => p.name) ?? [];
    const n = Number(a.game);
    if (!Number.isInteger(n) || n < 1 || n > s.best_of) throw new Error(`${s.label} is a Bo${s.best_of}: the game must be 1 to ${s.best_of}.`);
    const prev = games.find((g) => g.series_id === s.id && g.game === n) ?? null;

    // game 1: the show match's admin map; in the tournament it's the map draft's random pick, so it has to be said
    let map = prev?.map ?? (n === 1 ? adminMap(teamSize(s)) : null);
    if (a.map !== undefined && a.map !== "") {
      map = findMapName(String(a.map));
      if (!map) throw new Error(`“${a.map}” isn’t a map in the pool: ${ANY_MAP.map((m) => m.name).join(", ")}.`);
    }
    let winner: Side | null = prev?.winner ?? null;
    if (a.winner !== undefined && a.winner !== "") {
      const w = norm(String(a.winner));
      winner = w === "a" || w === norm(names.a) || norm(names.a).startsWith(w) ? "a"
        : w === "b" || w === norm(names.b) || norm(names.b).startsWith(w) ? "b"
        : w === "none" || w === "notfinished" ? null
        : (() => { throw new Error(`“${a.winner}” isn’t ${names.a} or ${names.b}.`); })();
    }
    const civsA = a.civsA !== undefined && a.civsA !== "" ? parseCivs(a.civsA, "a", roster("a")) : prev?.civs.filter((c) => c.side === "a") ?? [];
    const civsB = a.civsB !== undefined && a.civsB !== "" ? parseCivs(a.civsB, "b", roster("b")) : prev?.civs.filter((c) => c.side === "b") ?? [];
    const clash = civsA.find((x) => civsB.some((y) => y.civ === x.civ));
    if (clash) throw new Error(`${clash.civ} is on both teams; civs can’t be mirrored.`);
    const row = { series_id: s.id, game: n, map, winner, civs: [...civsA, ...civsB] };
    const problems = gameProblems(row, names, teamSize(s));
    if (problems.length) throw new Error(problems.join(" "));
    const t = tally([...games.filter((g) => g.series_id === s.id && g.game !== n), { ...row, updated_at: "" }]);
    const pay = a.payout !== false && !prev?.winner ? payoutFor(polls, names, winner, s.id, n) : null;
    // a line-up (no winner) for a game that hasn't started, with the games before it recorded: saving it starts it
    const startable = !winner && a.start !== false && s.status !== "done" && !decided(s)
      && !clock.some((r) => r.series_id === s.id && r.game === n)
      && Array.from({ length: n - 1 }, (_, i) => i + 1).every((k) => recordedGames(games, s.id).includes(k));
    return { s, n, names, row, prev, t, civsA, civsB, pay: pay && pay.answer >= 0 ? pay : null, start: startable };
  };

  /** What a game.timer call would do, without doing it. */
  const timerPlan = (a: Record<string, unknown>) => {
    const s = findSeries(a.series);
    const st = clockState(clock, s, recordedGames(games, s.id));
    const what = String(a.do ?? "").trim().toLowerCase();
    const given = a.game === undefined || a.game === "" || a.game === null ? null : Number(a.game);
    if (given !== null && (!Number.isInteger(given) || given < 1 || given > s.best_of)) throw new Error(`${s.label} is a Bo${s.best_of}: the game must be 1 to ${s.best_of}.`);
    switch (what) {
      case "series":
        if (st.series && !st.series.ended_at) throw new Error(`${s.code} is already running (${elapsed(st.series.started_at)}).`);
        return { s, text: "start the series timer now", run: () => startSeriesClock(s) };
      case "start": {
        const n = given ?? st.next;
        // a game N+1 only starts once games 1..N are recorded (restarting the running game is fine)
        const missing = st.running?.game === n ? null : (() => { for (let g = 1; g < n; g++) if (!recordedGames(games, s.id).includes(g)) return g; return null; })();
        if (missing !== null) throw new Error(`Record game ${missing} first (game.record: winner, map, every civ with player and flank/pocket); game ${n} can start after that.`);
        if (!given && !st.canStart) throw new Error(st.running ? `Game ${st.running.game} is still running: end it first.` : st.over ? `${s.code}'s timer has ended.` : `${s.code} has no game left to start.`);
        return { s, text: `start game ${n} now${st.running && st.running.game !== n ? ` (game ${st.running.game} ends)` : ""}${st.games.some((g) => g.game === n) ? " (re-times it from now)" : ""}`, run: () => startGame(s, n) };
      }
      case "end": {
        const n = given ?? st.running?.game;
        if (!n || !st.games.some((g) => g.game === n && !g.ended_at)) throw new Error(n ? `Game ${n} isn’t running.` : "No game is running.");
        return { s, text: `end game ${n} now`, run: () => endGame(s, n) };
      }
      case "resume": {
        const n = given ?? st.last?.game;
        if (!n || !st.games.some((g) => g.game === n && g.ended_at)) throw new Error(n ? `Game ${n} hasn’t ended.` : "No game has ended yet.");
        return { s, text: `resume game ${n} (clear its end)`, run: () => resumeGame(s, n) };
      }
      case "finish": {
        if (s.status === "done") throw new Error(`${s.code} is already finished.`);
        return { s, text: st.decided ? `end ${s.code} and finish it ${s.score_a}-${s.score_b}` : `end ${s.code} now at ${s.score_a}-${s.score_b} although nobody has won (a forfeit or early end): it's finished at that score`, run: () => endSeries(s) };
      }
      case "cancel": {
        const n = given ?? st.running?.game;
        if (!n || !st.games.some((g) => g.game === n)) throw new Error(n ? `Game ${n} was never started.` : "No game is running.");
        return { s, text: `cancel game ${n}'s start (its times are removed; clips stay)`, run: () => cancelGame(s, n) };
      }
      default:
        throw new Error("do must be start, end, resume, cancel, series or finish.");
    }
  };

  return [
    {
      id: "game.record", label: "Record a game in the game log", risk: "sensitive",
      description: "Save one game of a series. The game log is the ONLY way the score changes. Recording a winner needs the complete game: the map, and both teams' "
        + "3 civs, each with who played it and flank or pocket (one pocket, two flanks per team; the show match is 4v4: 4 civs, two pockets and two flanks). If the person didn't say any of that, ask for it instead of guessing. "
        + "Without a winner it saves the line-up, and that STARTS the game (its timer, clips, predictions lock, the game.started automations) if it hasn't started and the games before it are recorded; start=false saves the line-up for later. "
        + "Game 1 can only start once the set's map draft and civ draft are both finished (see LIVE CONTEXT drafts); until then, save its line-up with start=false. "
        + "Only the fields given change; the rest stay as recorded. "
        + "Civs format: \"Franks (Ali, pocket), Britons (Bilal, flank), Mongols (Hamza, flank)\". Game 1's map is the one the set's map draft picked at random (in the 4v4 show match it's Arabia): give it as map. Once the set's civ draft is done, each team can only play the civs it drafted. "
        + "It also pays out the open who-wins prediction between the two teams, unless payout is false. The game log is in the LIVE CONTEXT under gameLog.",
      params: [
        { name: "series", type: "string", description: "Series code, e.g. M3 or GF. Empty = the one on air", optional: true },
        { name: "game", type: "number", description: "Game number in the series", min: 1, max: 7 },
        { name: "map", type: "string", description: "Map name", optional: true },
        { name: "winner", type: "string", description: "Winning team's name, or \"none\" if not finished", optional: true },
        { name: "civsA", type: "string", description: "Team A's civs with player and position (the first team in the series)", optional: true },
        { name: "civsB", type: "string", description: "Team B's civs with player and position", optional: true },
        { name: "payout", type: "boolean", description: "Also pay out the open who-wins prediction (default true)", optional: true },
        { name: "start", type: "boolean", description: "Line-up only: start the game now (default true). false = save it for later", optional: true },
      ],
      preview: (a) => {
        try {
          const p = plan(a);
          const team = (side: Side, list: GameCiv[]) => `${p.names[side]}: ${list.length ? list.map(civText).join(", ") : "civs not set"}`;
          return `${p.s.label}, game ${p.n}${p.prev ? " (replaces what’s recorded)" : ""}: ${p.row.map ?? "map not set"}, `
            + `${p.row.winner ? `${p.names[p.row.winner]} won` : p.start ? `the line-up, and game ${p.n} STARTS now (its predictions lock)` : "line-up only (not started)"}. ${team("a", p.civsA)}. ${team("b", p.civsB)}.`
            + (p.row.winner || p.prev?.winner ? ` The score becomes ${p.names.a} ${p.t.a}–${p.t.b} ${p.names.b}.` : "")
            + (p.pay ? ` Pays out “${p.pay.poll.question}”: ${p.pay.poll.options[p.pay.answer]} was right.` : "");
        } catch (e) { return `This can’t be saved: ${(e as Error).message}`; }
      },
      run: async (a) => {
        const p = plan(a ?? {});
        // game 1 starts only once both drafts are done (the line-up can still be saved with start=false)
        if (p.start && p.n === 1) {
          const why = await draftsBlockGame1(p.s.id);
          if (why) throw new Error(`${why} To save the line-up without starting, use start=false.`);
        }
        // only the civs each team drafted (once the set's civ draft is finished)
        const drafted = await draftedCivs(p.s.id);
        if (drafted) for (const c of p.row.civs) {
          if (c.civ && !drafted[c.side].includes(c.civ)) throw new Error(`${c.civ} wasn't drafted by ${p.names[c.side]}. Their picks: ${drafted[c.side].join(", ")}.`);
        }
        const clock0 = (await supabase.from("series_clock").select("*").eq("series_id", p.s.id)).data as ClockRow[] | null;
        await saveGame(p.row);
        if (p.start) await startGameRows(p.s, p.n);
        if (p.pay) await settlePoll(p.pay.poll.id, p.pay.answer);
        const was = p.prev, paid = p.pay ? { id: p.pay.poll.id, answer: p.pay.poll.answer, status: p.pay.poll.status } : null;
        offerUndo(`${p.s.code} game ${p.n} ${p.row.winner ? "result saved" : p.start ? "line-up saved, game started" : "line-up saved"} (Copilot)`, async () => {
          if (paid) { const r = await supabase.from("polls").update({ answer: paid.answer, status: paid.status, updated_at: new Date().toISOString() }).eq("id", paid.id); if (r.error) throw new Error(r.error.message); }
          if (was) await saveGame({ series_id: was.series_id, game: was.game, map: was.map, winner: was.winner, civs: was.civs }); else await clearGame(p.s.id, p.n);
          if (clock0) await restoreClock(p.s.id, clock0);
        });
        return `Saved ${p.s.label} game ${p.n}: ${p.row.map ?? "no map"}, ${p.row.winner ? `${p.names[p.row.winner]} won` : p.start ? "line-up, game started" : "line-up only"}, ${p.row.civs.length} civs.`
          + ` Score ${p.t.a}-${p.t.b} (the scoreboard and standings follow).` + (p.pay ? ` Paid out "${p.pay.poll.question}".` : "");
      },
    },
    {
      id: "game.timer", label: "Start or end a game (timer)", risk: "sensitive",
      description: "The series timer, which tags clips with their game. Normally a game starts by saving its line-up with game.record (no winner); use start here only to fix the timer or restart a game. start (a game), end (a game), resume (a game ended by mistake), cancel (a game started by mistake), "
        + "series (start the series' own timer; it also starts by itself with the official draft), or finish (End series: the set is over, e.g. after a 2-0 or a forfeit; "
        + "ends the timer and finishes the series, standings move). Game 1 can only start once both drafts (map and civ) are finished; game N+1 only once game N is recorded with game.record. Only times: the score still comes only from game.record. "
        + "Recording a winner ends that game by itself. Every change can be undone from the dashboard's undo bar. Current state: LIVE CONTEXT gameLog.timer.",
      params: [
        { name: "do", type: "string", description: "start | end | resume | cancel | series | finish" },
        { name: "series", type: "string", description: "Series code, e.g. M3. Empty = the one on air", optional: true },
        { name: "game", type: "number", description: "Game number. Empty = the next one to start, or the one running", optional: true, min: 1, max: 7 },
      ],
      preview: (a) => {
        try { const t = timerPlan(a); return `${t.s.label}: ${t.text}.`; } catch (e) { return `This can’t be done: ${(e as Error).message}`; }
      },
      run: async (a) => {
        const t = timerPlan(a ?? {});
        await t.run();
        return `${t.s.code}: ${t.text}. (It can be undone from the dashboard.)`;
      },
    },
    {
      id: "vod.chapters", label: "YouTube chapters for the stream", risk: "safe",
      description: "Chapter lines for each day's stream VOD (from where each draft and game started in the stream), ready to paste into the YouTube description. Read-only.",
      run: async () => {
        const days = vodChapters(clock, series, teams);
        return days.length ? days.map((d) => `${d.label} (${d.count} chapters):\n${d.text}`).join("\n\n") : "No chapters yet: they come from Start game / the official draft while the stream is live.";
      },
    },
    {
      id: "games.read", label: "Look up results", risk: "safe",
      description: "Every recorded game, series by series: map, winner, civs with players and positions. Read-only. Use it for recaps (e.g. today's results for WhatsApp) and stats questions.",
      params: [{ name: "series", type: "string", description: "Only this series code (e.g. M3); empty = all", optional: true }],
      run: async (a) => {
        const only = a?.series ? findSeries(a.series).id : null;
        const out: string[] = [];
        for (const s of series) {
          if (only && s.id !== only) continue;
          const mine = games.filter((g) => g.series_id === s.id).sort((x, y) => x.game - y.game);
          if (!mine.length) continue;
          const names = { a: sideName(s, "a", series, teams), b: sideName(s, "b", series, teams) };
          out.push(`${s.code} ${s.label} (${s.status}${s.starts_at ? `, ${new Date(s.starts_at).toLocaleDateString("en-GB", { timeZone: "Asia/Karachi", weekday: "short", day: "numeric", month: "short" })}` : ""}): ${names.a} ${s.score_a}-${s.score_b} ${names.b}`);
          for (const g of mine) {
            const team = (side: Side) => `${names[side]}: ${g.civs.filter((c) => c.side === side).map(civText).join(", ") || "civs not set"}`;
            const t = clock.find((r) => r.series_id === s.id && r.game === g.game);
            const took = t ? (t.ended_at ? `, took ${elapsed(t.started_at, t.ended_at)}` : ", running") + (t.stream_tc ? `, starts at ${t.stream_tc} in the stream` : "") : "";
            out.push(`  G${g.game} ${g.map ?? "?"}, ${g.winner ? `${names[g.winner]} won` : "not played yet"}${took}. ${team("a")}; ${team("b")}`);
          }
        }
        return (out.join("\n") || "No games recorded yet.").slice(0, 7000);
      },
    },
  ];
}
