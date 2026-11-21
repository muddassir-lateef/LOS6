// /daysheets: one A4 page per event day for the crew, printed to PDF (scripts/print-daysheets.sh,
// output public/LOS6-Day-Sheets.pdf) to print or post in the crew WhatsApp group. Each page: the day
// in order with who plays and who casts each match, the meals with a QR code for directions, and
// what to check before going live. Live public data only (the same as /handbook): schedule_public,
// series, published and show teams, series_casters_named, meals_public. Re-print after the schedule,
// the casting desk or the meals change.

import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { installPaper } from "../components/Paper";
import { GUIDE, TIMELINE } from "../help/roleGuides";
import { castersOf, useSeriesCasters, type CasterRow } from "../lib/casting";
import { EVENT } from "../lib/event";
import { supabase } from "../lib/auth";
import { readFailed } from "../lib/net";
import { isShowMatch, sideName, teamAt, sideTeam, useSeries, useTeamsOrPlaceholders, type Series } from "../lib/series";
import { PUBLIC_SITE, PUBLIC_SITE_HOST } from "../lib/site";
import { usePublicMeals, type PublicMeal } from "./FoodGuide";
import { Md, Page, sections, Title, useQr } from "./Handbook";
import "../styles/theme.css";
import "./handbook.css";
import "./daysheets.css";

type Item = { id: string; day: string; starts: string; ends: string | null; kind: string; title: string; place: string | null };
type Teams = ReturnType<typeof useTeamsOrPlaceholders>;

const V = EVENT.venue;
const ampm = (t: string) => { const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`; };
// items before 6 am belong to the night before
const lateKey = (t: string) => ((h) => (h < 6 ? h + 24 : h))(Number(t.slice(0, 2))) * 60 + Number(t.slice(3, 5));
const dayLong = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
const mealDir = (m: PublicMeal) =>
  m.lat != null && m.lng != null ? `https://www.google.com/maps/dir/?api=1&origin=${V.lat},${V.lng}&destination=${m.lat},${m.lng}` : m.map_url;

/** The series a schedule row is about: "Match 3 …" is M3, "Grand Final …" the final, the show match the show series. */
function seriesOf(i: Item, series: Series[]) {
  const m = /^Match (\d+)/.exec(i.title);
  if (m) return series.find((s) => s.code === `M${m[1]}`);
  if (/^Grand Final/i.test(i.title)) return series.find((s) => s.stage === "final");
  if (i.kind === "showmatch") return series.find((s) => isShowMatch(s));
  return undefined;
}

/** QR codes for each meal's directions, made once. */
function useMealQrs(meals: PublicMeal[] | null) {
  const [qrs, setQrs] = useState<Record<string, string> | null>(null);
  useEffect(() => {
    if (!meals) return;
    const withLink = meals.filter((m) => mealDir(m));
    Promise.all(withLink.map((m) => QRCode.toDataURL(mealDir(m)!, { margin: 0, width: 240, color: { dark: "#2b1d12", light: "#00000000" } }).then((src) => [m.id, src] as const)))
      .then((pairs) => setQrs(Object.fromEntries(pairs)));
  }, [meals]);
  return qrs;
}

export function DaySheetsPage() {
  installPaper();
  useEffect(() => {
    const el = document.documentElement, before = el.getAttribute("data-theme");
    el.setAttribute("data-theme", "light");
    document.title = "LOS6 Day Sheets";
    return () => { if (before) el.setAttribute("data-theme", before); else el.removeAttribute("data-theme"); };
  }, []);
  const series = useSeries();
  const teams = useTeamsOrPlaceholders(6);
  const casters = useSeriesCasters();
  const { meals } = usePublicMeals();
  const [items, setItems] = useState<Item[] | null>(null);
  useEffect(() => {
    const load = () => supabase.from("schedule_public").select("*").order("day").order("starts").then(({ data, error }) => { if (!readFailed(error, load)) setItems((data as Item[]) ?? []); });
    load();
  }, []);
  const mealQrs = useMealQrs(meals);
  const qrLive = useQr(`${PUBLIC_SITE}/public`);
  const ready = !!(series && items && meals && casters && mealQrs && qrLive);
  useEffect(() => { if (ready) document.documentElement.dataset.ready = "1"; }, [ready]);
  if (!ready) return <p className="hb-loading">Preparing the day sheets…</p>;

  const days = EVENT.days;
  const after = "2026-12-21"; // check-out morning, on Sunday's sheet
  const byDay = (d: string) => items!.filter((i) => i.day === d).sort((a, b) => lateKey(a.starts) - lateKey(b.starts));
  const mealsOn = (d: string) => meals!.filter((m) => m.day === d && m.at).sort((a, b) => lateKey(a.at!) - lateKey(b.at!));
  const printed = new Date().toLocaleString("en-GB", { timeZone: "Asia/Karachi", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });

  return (
    <div className="hb">
      <button className="hb-print" onClick={() => print()}>Print / save as PDF</button>
      {days.map((d, k) => (
        <Page key={d} n={k + 1} section={`Day sheet · Day ${k + 1}`}>
          <Title kicker={`Day ${k + 1} of ${days.length} · all times Lahore time`} title={dayLong(d)} />
          <div className="ds-grid">
            <div className="ds-run">
              <span className="hb-kicker">The day</span>
              <ol className="ds-tl">
                {byDay(d).map((i) => <Row key={i.id} i={i} s={seriesOf(i, series!)} series={series!} teams={teams} casters={casters!} first={k === 0} />)}
              </ol>
              {k === days.length - 1 && byDay(after).length > 0 && (
                <p className="ds-after"><b>Monday 21:</b> {byDay(after).map((i) => `${ampm(i.starts)} ${i.title}`).join(", ")}</p>
              )}
            </div>
            <div className="ds-side">
              <Meals list={mealsOn(d)} qrs={mealQrs!} />
              <Checks first={k === 0} />
              <EveryMatch />
              <div className="ds-card ds-notes"><span className="hb-kicker">Notes</span></div>
            </div>
          </div>
          <div className="ds-foot">
            <img src={qrLive!} alt="" />
            <span>Times can move on the day. The live schedule is always at <b>{PUBLIC_SITE_HOST}/public</b>, and the crew's at the dashboard's Schedule tab.<br /><i>Printed {printed}</i></span>
          </div>
        </Page>
      ))}
    </div>
  );
}

function Row({ i, s, series, teams, casters, first }: { i: Item; s?: Series; series: Series[]; teams: Teams; casters: CasterRow[]; first: boolean }) {
  const time = <span className="ds-time">{ampm(i.starts)}{i.ends && <i>{ampm(i.ends)}</i>}</span>;
  if (!s) {
    return (
      <li className={`ds-row k-${i.kind}`}>
        {time}
        <div className="ds-what"><b>{i.title}</b>{i.place && <span className="ds-place">{i.place}</span>}</div>
      </li>
    );
  }
  const show = isShowMatch(s);
  const a = sideName(s, "a", series, teams), b = sideName(s, "b", series, teams);
  const desk = castersOf(casters, s.id).map((c) => c.name);
  const players = (side: "a" | "b") => teamAt(teams, sideTeam(s, side, series, teams.length))?.players.map((p) => p.name).filter(Boolean) ?? [];
  const pa = players("a"), pb = players("b");
  const code = s.stage === "final" ? "Grand Final" : show ? "Show match" : s.code;
  return (
    <li className={`ds-row k-match${s.stage === "final" ? " is-final" : ""}`}>
      {time}
      <div className="ds-what">
        <b>{code} <span className="ds-bo">Bo{s.best_of}{show ? " · 4v4" : ""}</span></b>
        <span className="ds-teams">{a} <em>vs</em> {b}</span>
        {show && (pa.length || pb.length
          ? <span className="ds-sub">{pa.join(", ") || "not picked yet"} <em>vs</em> {pb.join(", ") || "not picked yet"}</span>
          : <span className="ds-sub ds-todo">Players not picked yet (Dashboard → Show match)</span>)}
        <span className={`ds-sub${desk.length ? "" : " ds-todo"}`}>Casting: {desk.length ? desk.join(", ") : "nobody yet (Casting tab)"}</span>
        <span className="ds-sub">{first && s.code === "M1" ? "Drafts right after the opening ceremony" : "Drafts during the match before"}</span>
      </div>
    </li>
  );
}

function Meals({ list, qrs }: { list: PublicMeal[]; qrs: Record<string, string> }) {
  if (!list.length) return null;
  return (
    <div className="ds-card">
      <span className="hb-kicker">Meals</span>
      {list.map((m) => (
        <div key={m.id} className="ds-meal">
          {qrs[m.id] ? <img src={qrs[m.id]} alt="" /> : <span className="ds-meal-noqr" />}
          <div>
            <b>{ampm(m.at!)}{m.ends ? `–${ampm(m.ends)}` : ""} · {m.title}</b>
            <span>{[m.vendor, m.place].filter(Boolean).join(", ") || "Place to be confirmed"}</span>
            {m.public_note && <small>{m.public_note}</small>}
            {qrs[m.id] && <small>Scan for directions</small>}
          </div>
        </div>
      ))}
    </div>
  );
}

function Checks({ first }: { first: boolean }) {
  const before = sections(GUIDE.setup(() => "")).find((s) => /before the first match/i.test(s.title));
  if (!before) return null;
  return (
    <div className="ds-card ds-checks">
      <Md s={{ title: first ? "Before going live (day 1: allow extra time)" : "Before going live", lines: before.lines.map((l) => l.replace(/^- /, "- [ ] ")) }} />
    </div>
  );
}

function EveryMatch() {
  return (
    <div className="ds-card">
      <span className="hb-kicker">Every match</span>
      <ol className="ds-steps">
        {TIMELINE.map(([when, what]) => <li key={when}><b>{when}:</b> {what}</li>)}
      </ol>
    </div>
  );
}
