// The results card: a 1080×1350 picture of one finished series (crests, score, each game, the MVP)
// to post on Instagram, WhatsApp or Facebook. Drawn on a canvas in the browser from the same data
// as the recap page (recapSeries), so it's always what was recorded. Match → Series ("Card"),
// the public /recap page, Ctrl+K or Copilot (card.results).

import type { BroadcastAction } from "./actions";
import { supabase } from "./auth";
import { EVENT } from "./event";
import { download } from "./exportAll";
import { recapSeries, type RecapSeries } from "./recap";
import { STAGE_LABEL, type Poll, type Series } from "./series";
import type { ClockRow } from "./seriesClock";
import type { SeriesGame } from "./seriesGames";
import type { PublishedTeam } from "./publishedTeams";
import { minutes } from "./stats";
import { teamLogo } from "./teamLogos";
import { PUBLIC_SITE_HOST } from "./site";

const W = 1080, H = 1350;
const C = { bg: "#140e0a", ink: "#f5ead6", muted: "#b9a88c", gold: "#d4ac5a", rule: "rgba(212,172,90,.35)", lose: "#8d7e68" };
const DISPLAY = "Cinzel, Georgia, serif", BODY = '"Inter Variable", Inter, system-ui, sans-serif';

const img = (src: string) => new Promise<HTMLImageElement | null>((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });

/** Shrinks the font until the text fits `max` pixels. */
function fit(ctx: CanvasRenderingContext2D, text: string, weight: number, size: number, family: string, max: number) {
  let s = size;
  do { ctx.font = `${weight} ${s}px ${family}`; s -= 2; } while (ctx.measureText(text).width > max && s > 12);
}
function spaced(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, gap: number) {
  const w = [...text].reduce((n, ch) => n + ctx.measureText(ch).width + gap, -gap);
  let cx = x - w / 2;
  ctx.textAlign = "left";
  for (const ch of text) { ctx.fillText(ch, cx, y); cx += ctx.measureText(ch).width + gap; }
  ctx.textAlign = "center";
}

/** Draws the card; resolves with a PNG. */
export async function drawResultCard(r: RecapSeries, colors: { a?: string; b?: string } = {}, when?: string): Promise<Blob> {
  await Promise.all([document.fonts.load(`700 80px Cinzel`), document.fonts.load(`600 30px "Inter Variable"`), document.fonts.load(`400 30px "Inter Variable"`)]).catch(() => {});
  const [logo, ca, cb] = await Promise.all([img("/brand/logo-icon-384.webp"), img(teamLogo(r.a, "badge") ?? ""), img(teamLogo(r.b, "badge") ?? "")]);
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d")!;
  ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";

  // background: warm dark with a glow behind each side in its team colour
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
  const glow = (x: number, color: string | undefined) => {
    if (!color) return;
    const g = ctx.createRadialGradient(x, 560, 20, x, 560, 360);
    g.addColorStop(0, color + "55"); g.addColorStop(1, color + "00");
    ctx.fillStyle = g; ctx.fillRect(0, 160, W, 820);
  };
  glow(270, colors.a); glow(810, colors.b);
  const top = ctx.createRadialGradient(W / 2, 0, 50, W / 2, 0, 700);
  top.addColorStop(0, "rgba(212,172,90,.16)"); top.addColorStop(1, "rgba(212,172,90,0)");
  ctx.fillStyle = top; ctx.fillRect(0, 0, W, H);

  // header
  if (logo) ctx.drawImage(logo, W / 2 - 60, 56, 120, 120);
  ctx.fillStyle = C.gold; ctx.font = `700 30px ${DISPLAY}`;
  spaced(ctx, EVENT.name.toUpperCase(), W / 2, 226, 6);
  const stage = r.s.stage === "group" ? `${STAGE_LABEL.group} · ${r.s.label}` : r.s.label;
  ctx.fillStyle = C.muted; ctx.font = `500 28px ${BODY}`;
  ctx.fillText([stage, `Best of ${r.s.best_of}`, when].filter(Boolean).join("  ·  "), W / 2, 272);
  ctx.fillStyle = C.rule; ctx.fillRect(140, 306, W - 280, 2);

  // the two teams and the score
  const side = (x: number, name: string, crest: HTMLImageElement | null, won: boolean) => {
    if (crest) {
      const h = 300, w = (crest.width / crest.height) * h;
      ctx.globalAlpha = won || !r.winner ? 1 : 0.55;
      ctx.drawImage(crest, x - w / 2, 360, w, h);
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = won || !r.winner ? C.ink : C.lose;
    fit(ctx, name, 700, 46, DISPLAY, 400);
    ctx.fillText(name, x, 720);
    if (won) { ctx.fillStyle = C.gold; ctx.font = `700 24px ${BODY}`; spaced(ctx, "WINNER", x, 762, 5); }
  };
  side(270, r.a, ca, r.winner === r.a);
  side(810, r.b, cb, r.winner === r.b);
  ctx.fillStyle = C.ink; ctx.font = `700 150px ${DISPLAY}`;
  ctx.fillText(`${r.s.score_a}–${r.s.score_b}`, W / 2, 560);

  // each game
  ctx.fillStyle = C.rule; ctx.fillRect(140, 810, W - 280, 2);
  let y = 872;
  const games = r.games.slice(0, 5);
  for (const g of games) {
    ctx.fillStyle = C.muted; ctx.font = `600 28px ${BODY}`;
    ctx.textAlign = "left"; ctx.fillText(`GAME ${g.game}`, 170, y);
    ctx.fillStyle = C.ink; ctx.font = `500 30px ${BODY}`;
    fit(ctx, g.map ?? "", 500, 30, BODY, 300);
    ctx.fillText(g.map ?? "", 340, y);
    ctx.textAlign = "right"; ctx.fillStyle = C.ink;
    fit(ctx, `${g.winner ?? ""}${g.secs ? `  ·  ${minutes(g.secs)}` : ""}`, 600, 30, BODY, 300);
    ctx.fillText(`${g.winner ?? ""}${g.secs ? `  ·  ${minutes(g.secs)}` : ""}`, W - 170, y);
    ctx.textAlign = "center";
    y += 58;
  }
  if (!games.length) { ctx.fillStyle = C.muted; ctx.font = `400 28px ${BODY}`; ctx.fillText("No games recorded", W / 2, y); y += 58; }

  // MVP and footer
  if (r.mvp) {
    y = Math.max(y + 20, 1150);
    ctx.fillStyle = C.gold; ctx.font = `700 26px ${BODY}`; spaced(ctx, "SERIES MVP", W / 2, y, 5);
    ctx.fillStyle = C.ink; fit(ctx, r.mvp.player, 700, 48, DISPLAY, 760); ctx.fillText(r.mvp.player, W / 2, y + 58);
  }
  ctx.fillStyle = C.rule; ctx.fillRect(140, H - 92, W - 280, 2);
  ctx.fillStyle = C.muted; ctx.font = `500 26px ${BODY}`;
  ctx.fillText(`${EVENT.city} · Age of Empires II · ${PUBLIC_SITE_HOST}/recap`, W / 2, H - 46);

  return new Promise<Blob>((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("couldn't draw the card"))), "image/png"));
}

/** Shares the picture where the device can (phones), otherwise downloads it. */
export async function shareOrDownload(blob: Blob, name: string, title: string) {
  const file = new File([blob], name, { type: "image/png" });
  if (navigator.canShare?.({ files: [file] }) && matchMedia("(pointer: coarse)").matches) {
    try { await navigator.share({ files: [file], title }); return "shared"; } catch (e) { if ((e as Error).name === "AbortError") return "cancelled"; }
  }
  download(blob, name);
  return "downloaded";
}

const cardDay = (s: Series, clock: ClockRow[]) => {
  const t = clock.filter((c) => c.series_id === s.id).map((c) => c.started_at).sort()[0];
  if (!t) return undefined;
  const n = EVENT.days.indexOf(new Date(Date.parse(t) - 4 * 3600_000).toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" })) + 1;
  return n ? `Day ${n}` : undefined;
};

/** Makes and saves (or shares) one series' card. */
export async function resultCard(s: Series, d: { series: Series[]; teams: PublishedTeam[]; games: SeriesGame[]; clock: ClockRow[]; polls: Poll[] }) {
  const r = recapSeries(s, d);
  const color = (n: string) => d.teams.find((t) => t.name === n)?.color;
  const blob = await drawResultCard(r, { a: color(r.a), b: color(r.b) }, cardDay(s, d.clock));
  const how = await shareOrDownload(blob, `los6-${s.code.toLowerCase()}-result.png`, `${r.a} ${s.score_a}–${s.score_b} ${r.b}`);
  return how === "cancelled" ? "Sharing cancelled." : `${how === "shared" ? "Shared" : "Downloaded"} the results card for ${s.code}: ${r.a} ${s.score_a}–${s.score_b} ${r.b}.`;
}

/** Same, loading what it needs (a "Card" button anywhere). */
export async function resultCardFor(code: string | null) {
  const [sr, gr, cr, pr, tr] = await Promise.all([
    supabase.from("series").select("*").order("position"),
    supabase.from("series_games").select("*"),
    supabase.from("series_clock").select("*"),
    supabase.from("polls").select("*").eq("purpose", "mvp"),
    supabase.from("published_teams").select("data").eq("id", 1).maybeSingle(),
  ]);
  const series = (sr.data ?? []) as Series[];
  const want = code?.trim().toUpperCase();
  const s = want ? series.find((x) => x.code.toUpperCase() === want) : [...series].filter((x) => x.status === "done").sort((x, y) => y.position - x.position)[0];
  if (!s) throw new Error(want ? `No series ${want}.` : "No series is finished yet.");
  const pub = ((tr.data?.data as { teams?: PublishedTeam[] } | null)?.teams) ?? [];
  const teams = pub.length ? pub : Array.from({ length: 6 }, (_, i) => ({ name: `Team ${String.fromCharCode(65 + i)}`, color: "", players: [] }));
  return resultCard(s, { series, teams, games: (gr.data ?? []) as SeriesGame[], clock: (cr.data ?? []) as ClockRow[], polls: (pr.data ?? []) as Poll[] });
}

/** Copilot / Ctrl+K. */
export function cardActions(): BroadcastAction[] {
  return [{
    id: "card.results", label: "Results card (picture to post)", risk: "safe",
    description: "Makes a 1080×1350 picture of a series' result (crests, score, each game's map and winner, the MVP) and downloads it to this computer, to post on social media. Empty series = the last one finished. Changes nothing.",
    params: [{ name: "series", type: "string", description: "Series code, e.g. M3. Empty = the last finished series", optional: true }],
    run: (a) => resultCardFor(a?.series ? String(a.series) : null),
  }];
}
