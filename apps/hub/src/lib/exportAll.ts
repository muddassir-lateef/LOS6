// "Export everything": one .zip with the event's data as spreadsheets (CSV, opens in Excel or
// Google Sheets) plus the whole-event recap as text, for social posts, the after-movie and next
// year. Built in the browser from what the dashboard can already read; nothing is sent anywhere.
// Settings → Event data, Ctrl+K "export", or Copilot (export.download).

import type { BroadcastAction } from "./actions";
import { supabase } from "./auth";
import { EVENT } from "./event";
import type { LiveDraft } from "./draft";
import { dayPredictors, type DayPredictor } from "./predictors";
import { buildEventRecap, eventRecapText } from "./recap";
import { sideName, standings, type Poll, type Series } from "./series";
import type { ClockRow } from "./seriesClock";
import type { SeriesGame } from "./seriesGames";
import { computeStats, minutes, winRate } from "./stats";
import type { PublishedTeam } from "./publishedTeams";
import type { Photo } from "./photos";
import { mvpTally } from "./votes";
import { SITE_URL } from "./site";
import { tagText } from "./showcase";

// ------------------------------------------------------------------ CSV + zip

const cell = (v: unknown) => { const s = v === null || v === undefined ? "" : String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
/** A CSV with a BOM, so Excel reads Urdu names and the en dash right. */
export const csv = (head: string[], rows: unknown[][]) => "﻿" + [head, ...rows].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

/** A plain (stored) zip: small, and every computer opens it without extra software. */
export function zip(files: { name: string; text: string }[]): Blob {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [], central: Uint8Array[] = [];
  let offset = 0;
  const d = new Date();
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  for (const f of files) {
    const name = enc.encode(f.name), data = enc.encode(f.text), crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x0800, 2], [8, 0, 2], [10, time, 2], [12, date, 2], [14, crc, 4], [18, data.length, 4], [22, data.length, 4], [26, name.length, 2], [28, 0, 2]]
      .forEach(([o, v, n]) => (n === 4 ? local.setUint32(o, v, true) : local.setUint16(o, v, true)));
    const cen = new DataView(new ArrayBuffer(46));
    [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x0800, 2], [10, 0, 2], [12, time, 2], [14, date, 2], [16, crc, 4], [20, data.length, 4], [24, data.length, 4], [28, name.length, 2], [30, 0, 2], [32, 0, 2], [34, 0, 2], [36, 0, 2], [38, 0, 4], [42, offset, 4]]
      .forEach(([o, v, n]) => (n === 4 ? cen.setUint32(o, v, true) : cen.setUint16(o, v, true)));
    parts.push(new Uint8Array(local.buffer), name, data);
    central.push(new Uint8Array(cen.buffer), name);
    offset += 30 + name.length + data.length;
  }
  const size = central.reduce((n, c) => n + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  [[0, 0x06054b50, 4], [4, 0, 2], [6, 0, 2], [8, files.length, 2], [10, files.length, 2], [12, size, 4], [16, offset, 4], [20, 0, 2]]
    .forEach(([o, v, n]) => (n === 4 ? end.setUint32(o, v, true) : end.setUint16(o, v, true)));
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)] as BlobPart[], { type: "application/zip" });
}

export function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

// ------------------------------------------------------------------ the data

const pk = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Karachi", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
const must = <T,>(r: { data: T | null; error: { message: string } | null }, what: string) => { if (r.error) throw new Error(`${what}: ${r.error.message}`); return (r.data ?? []) as T; };

/** Builds every file. Clips and coins need crew sign-in; the rest is public anyway. */
export async function exportFiles() {
  const [sr, gr, cr, pr, tr, hr, dr, lb, ph] = await Promise.all([
    supabase.from("series").select("*").order("position"),
    supabase.from("series_games").select("*").order("game"),
    supabase.from("series_clock").select("*"),
    supabase.from("polls").select("*").not("purpose", "is", null),
    supabase.from("published_teams").select("data").eq("id", 1).maybeSingle(),
    supabase.from("highlights").select("created_at, label, match_label, game_number, series_id, game, starred, seconds, file_path, stream_timecode").order("created_at"),
    supabase.from("series_drafts").select("*").limit(500),
    supabase.rpc("coin_leaderboard", { n: 100 }),
    supabase.from("crowd_photos").select("*").eq("status", "approved").limit(500),
  ]);
  const series = must<Series[]>(sr, "series"), games = must<SeriesGame[]>(gr, "game log"), clock = must<ClockRow[]>(cr, "timer");
  const polls = must<Poll[]>(pr, "votes");
  const teams = ((tr.data?.data as { teams?: PublishedTeam[] } | null)?.teams) ?? [];
  const clips = (hr.data ?? []) as { created_at: string; label: string | null; match_label: string | null; game_number: number | null; series_id: string | null; game: number | null; starred: boolean; seconds: number | null; file_path: string; stream_timecode: string | null; play_team: number | null; play_player: string | null }[];
  const drafts = ((dr.data ?? []) as { practice?: boolean; voided_at?: string | null; result?: LiveDraft | null }[]).filter((r) => !r.practice && !r.voided_at && r.result).map((r) => r.result as LiveDraft);
  const coins = (lb.data ?? []) as { rank: number; name: string; coins: number; right_calls: number }[];
  const perDay: Record<string, DayPredictor[]> = Object.fromEntries(await Promise.all(EVENT.days.map((d) => dayPredictors(d, 10).then((r) => [d, r] as const, () => [d, [] as DayPredictor[]] as const))));
  const n = Math.max(teams.length, 6);
  const name = (s: Series, side: "a" | "b") => sideName(s, side, series, teams.length ? teams : Array.from({ length: n }, (_, i) => ({ name: `Team ${String.fromCharCode(65 + i)}`, color: "", players: [] })));
  const len = (sid: string, g: number) => { const c = clock.find((x) => x.series_id === sid && x.game === g); return c?.ended_at ? Math.round((Date.parse(c.ended_at) - Date.parse(c.started_at)) / 1000) : null; };
  const mmss = (secs: number | null) => (secs === null ? "" : `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`);
  const mvp = mvpTally(polls, series);
  const stats = computeStats(games, drafts, clock);
  const table = standings(series, n);
  const files: { name: string; text: string }[] = [];

  files.push({ name: "results.csv", text: csv(["Code", "Series", "Stage", "Team A", "Team B", "Score A", "Score B", "Winner", "Status", "Started (PKT)", "Ended (PKT)", "Length", "MVP"],
    series.map((s) => {
      const t = clock.find((c) => c.series_id === s.id && c.game === 0);
      const w = s.status === "done" ? (s.score_a > s.score_b ? name(s, "a") : s.score_b > s.score_a ? name(s, "b") : "") : "";
      return [s.code, s.label, s.stage, name(s, "a"), name(s, "b"), s.score_a, s.score_b, w, s.status, pk(t?.started_at), pk(t?.ended_at), t?.ended_at ? minutes(len(s.id, 0) ?? 0) : "", mvp.perSeries.find((m) => m.series.id === s.id)?.player ?? ""];
    })) });

  const slot = (g: SeriesGame, side: "a" | "b", i: number) => { const c = g.civs.filter((x) => x.side === side)[i]; return [c?.civ ?? "", c?.player ?? "", c?.position ?? ""]; };
  files.push({ name: "games.csv", text: csv(["Series", "Game", "Map", "Winner", "Length", "Team A", ...[1, 2, 3].flatMap((i) => [`A${i} civ`, `A${i} player`, `A${i} position`]), "Team B", ...[1, 2, 3].flatMap((i) => [`B${i} civ`, `B${i} player`, `B${i} position`])],
    games.map((g) => {
      const s = series.find((x) => x.id === g.series_id);
      if (!s) return [];
      return [s.code, g.game, g.map ?? "", g.winner ? name(s, g.winner) : "not played", mmss(len(s.id, g.game)), name(s, "a"), ...[0, 1, 2].flatMap((i) => slot(g, "a", i)), name(s, "b"), ...[0, 1, 2].flatMap((i) => slot(g, "b", i))];
    }).filter((r) => r.length).sort((a, b) => String(a[0]).localeCompare(String(b[0]), "en", { numeric: true }) || Number(a[1]) - Number(b[1]))) });

  files.push({ name: "standings.csv", text: csv(["Rank", "Team", "Played", "Wins", "Losses", "Games won", "Games lost", "Points"],
    table.map((r, i) => [i + 1, teams[r.team]?.name ?? `Team ${r.team + 1}`, r.played, r.wins, r.losses, r.gw, r.gl, r.points])) });
  files.push({ name: "teams.csv", text: csv(["Team", "Colour", "Player"], teams.flatMap((t) => (t.players.length ? t.players : [{ name: "" }]).map((p) => [t.name, t.color, p.name]))) });
  files.push({ name: "players.csv", text: csv(["Player", "Games", "Wins", "Win %", "Pocket", "Flank", "MVP titles", "Civs (games-wins)"],
    stats.players.map((p) => [p.player, p.games, p.wins, winRate(p.wins, p.games), p.pocket, p.flank, mvp.ranking.find((m) => m.player === p.player)?.titles ?? 0, p.civs.sort((a, b) => b.games - a.games).map((c) => `${c.civ} ${c.games}-${c.wins}`).join("; ")])) });
  files.push({ name: "civs.csv", text: csv(["Civ", "Played", "Wins", "Win %", "Draft picks", "Draft bans"], stats.civs.map((c) => [c.civ, c.played, c.wins, winRate(c.wins, c.played), c.picks, c.bans])) });
  files.push({ name: "maps.csv", text: csv(["Map", "Played", "Average length", "Longest"], stats.maps.map((m) => { const l = stats.length?.perMap.find((x) => x.map === m.map); return [m.map, m.played, l ? minutes(l.avg) : "", l ? minutes(l.longest) : ""]; })) });
  files.push({ name: "mvps.csv", text: csv(["Series", "MVP", "Votes", "Of", "Vote %"], mvp.perSeries.map((m) => [m.series.code, m.player, m.votes, m.total, m.total ? Math.round((m.votes / m.total) * 100) : 0])) });
  files.push({ name: "clips.csv", text: csv(["Saved (PKT)", "Label", "Series", "Game", "Starred", "Good play by", "Seconds", "Stream time", "File on the OBS PC"],
    clips.map((c) => [pk(c.created_at), c.label ?? "", series.find((s) => s.id === c.series_id)?.code ?? c.match_label ?? "", c.game ?? c.game_number ?? "", c.starred ? "yes" : "", tagText(c, teams) ?? "", c.seconds ?? "", c.stream_timecode ?? "", c.file_path])) });
  files.push({ name: "predictors.csv", text: csv(["Day", "Rank", "Name", "Right calls", "Calls", "Coins won", "Streak", "Crowned", "Bonus"],
    EVENT.days.flatMap((d, i) => (perDay[d] ?? []).map((p) => [`Day ${i + 1} (${d})`, p.rank, p.name, p.right_calls, p.calls, p.won, p.streak, p.crowned ? "yes" : "", p.bonus || ""]))) });
  files.push({ name: "indy-coins.csv", text: csv(["Rank", "Name", "Coins", "Right calls"], coins.map((c) => [c.rank, c.name, c.coins, c.right_calls])) });

  const ev = buildEventRecap(EVENT.days, { series, teams, games, clock, polls, photos: (ph.data ?? []) as Photo[], predictors: [], coins, perDay }, mvp.ranking,
    series.some((s) => s.stage === "group" && s.status === "done") ? table : []);
  files.push({ name: "recap.txt", text: eventRecapText(ev, `${EVENT.name}: the whole event`, (d) => `Day ${EVENT.days.indexOf(d) + 1}`, `${SITE_URL}/recap?day=all`) });
  files.push({ name: "README.txt", text: [
    `${EVENT.name} · exported ${pk(new Date().toISOString())} (Pakistan time)`, "",
    "results.csv      every series: teams, score, winner, when it ran, its MVP",
    "games.csv        every game: map, winner, length, and each slot's civ, player and flank/pocket",
    "standings.csv    the group-stage table",
    "teams.csv        teams and players",
    "players.csv      each player's games, wins, positions, MVP titles and civs",
    "civs.csv         civ win rates, draft picks and bans",
    "maps.csv         maps played and game lengths",
    "mvps.csv         each series' MVP vote",
    "clips.csv        every saved clip, who made the good play, and its file on the OBS PC (copy them from there)",
    "predictors.csv   each day's best predictors",
    "indy-coins.csv  the Indy Coin leaderboard",
    "recap.txt        the whole-event recap, ready to paste", "",
    "CSV files open in Excel, Google Sheets or Numbers.",
  ].join("\r\n") });
  return { files, counts: { series: series.length, games: games.length, clips: clips.length } };
}

export async function exportAll() {
  const { files, counts } = await exportFiles();
  download(zip(files), `los6-export-${new Date().toISOString().slice(0, 10)}.zip`);
  return `Downloaded los6-export-${new Date().toISOString().slice(0, 10)}.zip: ${files.length} files (${counts.series} series, ${counts.games} games, ${counts.clips} clips) on this computer.`;
}

/** Copilot / Ctrl+K. */
export function exportActions(): BroadcastAction[] {
  return [{
    id: "export.download", label: "Export everything (download a .zip)", risk: "safe",
    description: "Downloads one .zip to this computer with the event's data as spreadsheets: results, every game (map, civs, players), standings, teams, player/civ/map stats, MVPs, the list of saved clips, predictors, Indy Coins, and the whole-event recap text. Changes nothing.",
    run: () => exportAll(),
  }];
}
