// /posters: ready-to-share images made from the live public data (schedule, teams,
// standings, prizes, food, map pool). Each poster is a fixed-size HTML card,
// previewed scaled down; "Download" turns it into a PNG in the browser (html-to-image).
// Two sizes: 4:5 feed posts (1080×1350) and 9:16 stories / WhatsApp status (1080×1920).
// ?poster=<id> shows one poster at full size; ?render=<id> shows the generated PNG (for checks).

import { getFontEmbedCSS, toPng } from "html-to-image";
import { Download, Images, Loader2, Swords, Trophy, UtensilsCrossed } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../lib/auth";
import { EVENT } from "../lib/event";
import { KIND_LABEL, MAP_POOL, mapIcon } from "../lib/maps";
import { cad, PRIZES, prizeImage, prizeTotals, prizeValue } from "../lib/prizes";
import { FINALISTS, sideTeam, standings, useSeries, useTeamsOrPlaceholders, type Series } from "../lib/series";
import { teamLogo } from "../lib/teamLogos";
import { usePublicMeals, type PublicMeal } from "./FoodGuide";
import "../styles/theme.css";
import "./posters.css";

type Size = "post" | "story" | "wide";
const SIZES: Record<Size, { w: number; h: number; label: string }> = {
  post: { w: 1080, h: 1350, label: "Post 4:5" },
  story: { w: 1080, h: 1920, label: "Story 9:16" },
  wide: { w: 1920, h: 1080, label: "Landscape 16:9" },
};
type Item = { id: string; day: string; starts: string; ends: string | null; kind: string; title: string; place: string | null };
type Teams = ReturnType<typeof useTeamsOrPlaceholders>;
type Data = { series: Series[]; teams: Teams; items: Item[]; meals: PublicMeal[] };
// hiRes: downloaded at 2x (2160 px wide) so faces stay sharp when shared on WhatsApp and zoomed in
type Poster = { id: string; name: string; group: string; scene?: "full" | "dim"; hiRes?: boolean; render: (d: Data, size: Size) => React.ReactNode };

const ampm = (t: string) => { const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`; };
const lateKey = (t: string) => ((h) => (h < 6 ? h + 24 : h))(Number(t.slice(0, 2))) * 60 + Number(t.slice(3, 5));
const dayLong = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
const dayShort = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short" });
const clock = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Karachi", hour: "numeric", minute: "2-digit", hour12: true }).replace(":00", "");
const evDay = (iso: string) => new Date(+new Date(iso) - 6 * 3600e3).toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" });
const city = (n: string) => n.split(" ")[0];

function sideOf(s: Series, k: "a" | "b", d: Data) {
  const i = sideTeam(s, k, d.series, d.teams.length);
  return i !== null && d.teams[i] ? { i, name: d.teams[i].name, color: d.teams[i].color } : { i: null, name: (k === "a" ? s.seed_a : s.seed_b) ?? "TBD", color: "#8a6a3a" };
}
function Crest({ name, size }: { name: string; size: number }) {
  const src = teamLogo(name);
  return src ? <img className="ps-crest" src={src} alt="" style={{ width: size, height: size }} /> : <span className="ps-seed" style={{ width: size, height: size, fontSize: size * 0.32 }}>{name}</span>;
}

// ------------------------------------------------------------------ the posters

const POSTERS: Poster[] = [
  {
    id: "event", name: "Event announcement", group: "Event", scene: "full",
    render: (d) => {
      const players = d.teams.reduce((a, t) => a + t.players.length, 0);
      return (
        <div className="ps-hero">
          <img className="ps-hero-logo" src="/brand/logo-full-512.webp" alt="" />
          <div className="ps-kicker big">Age of Empires II · 3v3 LAN</div>
          <div className="ps-hero-date">17–20 December 2026</div>
          <div className="ps-hero-venue">{EVENT.venue.name} · Lahore</div>
          <div className="ps-chips">
            <span><b>6</b> teams</span><span><b>{players || 18}</b> players</span><span><b>16</b> matches</span><span><b>{cad(prizeTotals().value).replace(/\.\d+$/, "")}</b> in prizes</span>
          </div>
        </div>
      );
    },
  },
  {
    id: "schedule", name: "Schedule at a glance", group: "Schedule",
    render: (d) => (
      <>
        <Head kicker="Four days · 15 group matches · 1 Grand Final" title="The Schedule" />
        <div className="ps-week">
          {EVENT.days.map((day, n) => {
            const list = d.series.filter((s) => s.starts_at && evDay(s.starts_at) === day && s.stage !== "show");
            return (
              <div key={day} className="ps-week-day">
                <div className="ps-week-date"><b>{dayShort(day)}</b><span>{Number(day.slice(8))}</span><i>Day {n + 1}</i></div>
                <div className="ps-week-list">
                  {list.map((s) => {
                    const a = sideOf(s, "a", d), b = sideOf(s, "b", d);
                    return (
                      <div key={s.id} className={`ps-mini${s.stage === "final" ? " is-final" : ""}`}>
                        <span className="ps-mini-time">{clock(s.starts_at!)}</span>
                        <Crest name={a.name} size={64} />
                        {s.stage === "final" ? <Trophy size={30} className="ps-mini-vs" /> : <Swords size={26} className="ps-mini-vs" />}
                        <Crest name={b.name} size={64} />
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </>
    ),
  },
  ...EVENT.days.map((day, n): Poster => ({
    id: `day-${n + 1}`, name: `Day ${n + 1}: ${dayShort(day)}`, group: "Schedule",
    render: (d) => {
      const list = d.items.filter((i) => i.day === day).sort((a, b) => lateKey(a.starts) - lateKey(b.starts));
      return (
        <>
          <Head kicker={`Match day ${n + 1} · Lahore time`} title={dayLong(day)} small />
          <div className="ps-day">
            {list.map((i) => {
              const m = /^Match (\d+)/.exec(i.title);
              const s = m ? d.series.find((x) => x.code === `M${m[1]}`) : /^Grand Final/i.test(i.title) ? d.series.find((x) => x.stage === "final") : undefined;
              if (s) {
                const a = sideOf(s, "a", d), b = sideOf(s, "b", d);
                return (
                  <div key={i.id} className={`ps-fx${s.stage === "final" ? " is-final" : ""}`}>
                    <div className="ps-fx-time"><b>{ampm(i.starts)}</b><span>{s.stage === "final" ? "Grand Final" : s.label} · Bo{s.best_of}</span></div>
                    <div className="ps-fx-team"><Crest name={a.name} size={96} /><b>{teamLogo(a.name) ? city(a.name) : `${a.name} place`}</b></div>
                    {s.status === "done" || s.status === "live" ? <div className="ps-fx-score">{s.score_a}–{s.score_b}</div> : <img className="ps-fx-vs" src={s.stage === "final" ? "/brand/trophy.svg" : "/brand/crossed-swords.webp"} alt="" />}
                    <div className="ps-fx-team r"><b>{teamLogo(b.name) ? city(b.name) : `${b.name} place`}</b><Crest name={b.name} size={96} /></div>
                  </div>
                );
              }
              return (
                <div key={i.id} className={`ps-ev k-${i.kind}`}>
                  <b>{ampm(i.starts)}</b>
                  {i.kind === "meal" ? <UtensilsCrossed size={26} /> : <span className="ps-ev-dot" />}
                  <span>{i.title}</span>
                </div>
              );
            })}
          </div>
        </>
      );
    },
  })),
  // one schedule per team (for each team to share): their group matches in time order, then the Grand Final
  ...Array.from({ length: 6 }, (_, ti): Poster => ({
    id: `schedule-team-${ti + 1}`, name: `Team ${ti + 1} schedule`, group: "Schedule",
    render: (d) => {
      const t = d.teams[ti];
      if (!t) return null;
      const games = d.series.filter((s) => s.stage === "group" && (s.team_a === ti || s.team_b === ti) && s.starts_at)
        .sort((x, y) => +new Date(x.starts_at!) - +new Date(y.starts_at!));
      const gf = d.series.find((s) => s.stage === "final");
      const when = (iso: string) => `${dayShort(evDay(iso))} ${Number(evDay(iso).slice(8))} Dec`;
      return (
        <div className="ps-tsched" style={{ ["--c" as any]: t.color }}>
          <div className="ps-tsched-head">
            <Crest name={t.name} size={150} />
            <div><div className="ps-kicker">Match schedule · Lahore time</div><h1>{t.name}</h1></div>
          </div>
          <div className="ps-day">
            {games.map((s) => {
              const oi = s.team_a === ti ? s.team_b : s.team_a, opp = oi !== null ? d.teams[oi] : undefined;
              const score = s.status === "done" || s.status === "live" ? (s.team_a === ti ? `${s.score_a}–${s.score_b}` : `${s.score_b}–${s.score_a}`) : null;
              return (
                <div key={s.id} className="ps-fx ps-tfx">
                  <div className="ps-fx-time"><b>{clock(s.starts_at!)}</b><span>{when(s.starts_at!)} · Bo{s.best_of}</span></div>
                  <div className="ps-tfx-opp"><i>vs</i>{opp && <Crest name={opp.name} size={92} />}<b>{opp?.name ?? "TBD"}</b>{score && <em>{score}</em>}</div>
                </div>
              );
            })}
            {gf?.starts_at && (
              <div className="ps-fx ps-tfx is-final">
                <div className="ps-fx-time"><b>{clock(gf.starts_at)}</b><span>{when(gf.starts_at)} · Bo{gf.best_of}</span></div>
                <div className="ps-tfx-opp"><img className="ps-tfx-cup" src="/brand/trophy.svg" alt="" /><b>Grand Final</b><span>if in the top 2</span></div>
              </div>
            )}
          </div>
        </div>
      );
    },
  })),
  {
    id: "teams", name: "All six teams", group: "Teams",
    render: (d) => (
      <>
        <Head kicker="Six teams of three" title="The Teams" />
        <div className="ps-teams">
          {d.teams.map((t, i) => (
            <div key={i} className="ps-team" style={{ ["--c" as any]: t.color }}>
              {teamLogo(t.name, "badge") && <img className="ps-team-badge" src={teamLogo(t.name, "badge")!} alt="" />}
              <b>{t.name}</b>
              <span>{t.players.map((p) => p.name).join(" · ")}</span>
            </div>
          ))}
        </div>
      </>
    ),
  },
  {
    id: "roster", name: "All teams with players", group: "Teams", hiRes: true,
    render: (d) => (
      <>
        <Head kicker="Six teams · eighteen players" title="The Line-ups" small />
        <div className="ps-roster">
          {d.teams.map((t, i) => (
            <div key={i} className="ps-ros" style={{ ["--c" as any]: t.color }}>
              <div className="ps-ros-head">
                <Crest name={t.name} size={62} />
                <b>{t.name}</b>
              </div>
              <div className="ps-ros-players">
                {t.players.map((p) => (
                  <div key={p.user_id} className={p.photo ? "has-photo" : ""}>
                    <span className="ps-ros-fig">
                      <img src={p.photo ?? p.avatar ?? "/brand/logo-icon-96.webp"} alt="" crossOrigin="anonymous" />
                    </span>
                    <i>{p.name}</i>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </>
    ),
  },
  ...Array.from({ length: 6 }, (_, ti): Poster => ({
    id: `team-${ti + 1}`, name: `Team ${ti + 1}`, group: "Teams",
    render: (d) => {
      const t = d.teams[ti];
      if (!t) return null;
      const games = d.series.filter((s) => s.stage === "group" && (s.team_a === ti || s.team_b === ti));
      return (
        <div className="ps-one" style={{ ["--c" as any]: t.color }}>
          <div className="ps-kicker">Meet the team</div>
          {teamLogo(t.name, "badge") && <img className="ps-one-badge" src={teamLogo(t.name, "badge")!} alt="" />}
          <h1 className="ps-one-name">{t.name}</h1>
          <div className="ps-one-players">
            {t.players.map((p) => (
              <div key={p.user_id}><img src={p.photo ?? p.avatar ?? "/brand/logo-icon-96.webp"} alt="" crossOrigin="anonymous" /><b>{p.name}</b></div>
            ))}
          </div>
          <div className="ps-one-games">
            {games.map((s) => {
              const opp = d.teams[s.team_a === ti ? s.team_b! : s.team_a!];
              return (
                <div key={s.id}>
                  <span>{s.starts_at ? `${dayShort(evDay(s.starts_at))} ${clock(s.starts_at)}` : "TBD"}</span>
                  {opp && <Crest name={opp.name} size={58} />}
                  <i>vs {opp ? city(opp.name) : "TBD"}</i>
                </div>
              );
            })}
          </div>
        </div>
      );
    },
  })),
  {
    id: "standings", name: "Standings (live)", group: "Matches",
    render: (d) => {
      const rows = standings(d.series, d.teams.length);
      const group = d.series.filter((s) => s.stage === "group");
      const played = group.filter((s) => s.status === "done").length;
      return (
        <>
          <Head kicker={played ? `After ${played} of ${group.length} matches` : "Before the first match"} title="Standings" />
          <div className="ps-table">
            <div className="ps-tr th"><span>#</span><span>Team</span><span>W–L</span><span>Maps</span><span>Pts</span></div>
            {rows.map((r, i) => {
              const t = d.teams[r.team];
              return (
                <div key={r.team} className={`ps-tr${i < FINALISTS ? " is-in" : ""}`} style={{ ["--c" as any]: t?.color }}>
                  <span className="ps-pos">{i + 1}</span>
                  <span className="ps-tname">{t && <Crest name={t.name} size={64} />}<b>{t?.name}</b></span>
                  <span>{r.wins}–{r.losses}</span>
                  <span>{r.gw}–{r.gl}</span>
                  <b className="ps-pts">{r.points}</b>
                </div>
              );
            })}
          </div>
          <p className="ps-note">Top {FINALISTS} play the Grand Final · Sunday 10 pm · best of 5</p>
        </>
      );
    },
  },
  {
    id: "final", name: "Grand Final", group: "Matches", scene: "full",
    render: (d) => {
      const gf = d.series.find((s) => s.stage === "final");
      if (!gf) return null;
      const a = sideOf(gf, "a", d), b = sideOf(gf, "b", d);
      return (
        <div className="ps-gf">
          <div className="ps-kicker big">Sunday 20 December · 10 pm</div>
          <h1 className="ps-gf-title">Grand Final</h1>
          <div className="ps-gf-row">
            <div className="ps-gf-team" style={{ ["--c" as any]: a.color }}><Crest name={a.name} size={250} /><b>{a.i === null ? `${a.name} place` : a.name}</b></div>
            <img className="ps-gf-trophy" src="/brand/trophy.svg" alt="" />
            <div className="ps-gf-team" style={{ ["--c" as any]: b.color }}><Crest name={b.name} size={250} /><b>{b.i === null ? `${b.name} place` : b.name}</b></div>
          </div>
          <div className="ps-chips"><span>Best of 5</span><span>Live on stream</span><span>{EVENT.venue.name}</span></div>
        </div>
      );
    },
  },
  {
    id: "prizes", name: "Prizes: highlights", group: "Prizes",
    render: () => {
      const t = prizeTotals();
      const top = [...PRIZES].sort((a, b) => prizeValue(b) - prizeValue(a)).slice(0, 6);
      return (
        <>
          <Head kicker="Donated by the community" title="The Prizes" />
          <div className="ps-prize-total"><b>{cad(t.value)}</b><span>{t.count} prizes · estimated value</span></div>
          <div className="ps-prizes">
            {top.map((p) => (
              <div key={p.slug} className="ps-prize" style={{ ["--t" as any]: p.tint }}>
                <div className="ps-prize-stage"><img src={prizeImage(p.slug)} alt="" />{p.qty > 1 && <i>×{p.qty}</i>}</div>
                <b>{p.brand} {p.name}</b>
                <span>{cad(p.each)} · by {p.donor}</span>
              </div>
            ))}
          </div>
          <p className="ps-note">…and {t.count - top.reduce((a, p) => a + p.qty, 0)} more. Handed out across the tournament:<br />most to players, some to spectators.</p>
        </>
      );
    },
  },
  {
    id: "prizes-all", name: "Prizes: full list", group: "Prizes",
    render: () => {
      const t = prizeTotals();
      const all = [...PRIZES].sort((a, b) => prizeValue(b) - prizeValue(a));
      return (
        <>
          <Head kicker={`${t.count} prizes · ${cad(t.value)}`} title="Every Prize" />
          <div className="ps-plist">
            {all.map((p) => (
              <div key={p.slug} className="ps-pl" style={{ ["--t" as any]: p.tint }}>
                <div className="ps-pl-img"><img src={prizeImage(p.slug)} alt="" /></div>
                <div className="ps-pl-text"><b>{p.brand} {p.name}{p.qty > 1 ? ` ×${p.qty}` : ""}</b><span>{cad(p.each)}{p.qty > 1 ? " each" : ""} <i>· by {p.donor}</i></span></div>
              </div>
            ))}
          </div>
          <p className="ps-note">Handed out across the tournament: most to players, some to spectators.</p>
        </>
      );
    },
  },
  {
    id: "food", name: "Food plan", group: "Food",
    render: (d) => {
      const dated = d.meals.filter((m) => m.day && m.at);
      const days = [...new Set(dated.map((m) => m.day!))].sort();
      return (
        <>
          <Head kicker="Every meal, where and when" title="The Food Plan" />
          <div className="ps-food">
            {days.map((day) => (
              <div key={day} className="ps-food-day">
                <div className="ps-week-date"><b>{dayShort(day)}</b><span>{Number(day.slice(8))}</span></div>
                <div className="ps-food-meals">
                  {dated.filter((m) => m.day === day).map((m) => (
                    <div key={m.id} className="ps-meal">
                      <span>{ampm(m.at!)}</span>
                      <b>{m.vendor ?? m.title}</b>
                      <i>{m.vendor ? m.title : m.sponsor ? `Sponsored by ${m.sponsor}` : m.public_note ?? m.place ?? ""}</i>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <p className="ps-note">Tea, water and snacks through the night<br />Map and directions: <b>los-6.vercel.app/food</b></p>
        </>
      );
    },
  },
  {
    id: "maps", name: "Map pool", group: "Maps",
    render: () => {
      const [admin, ...rest] = MAP_POOL;
      return (
        <>
          <Head kicker="Arabia is the admin pick · eight more are drafted" title="The Map Pool" />
          <div className="ps-maps-hero"><img src={mapIcon(admin.slug)} alt="" /><div><span className="ps-kicker">Admin pick</span><b>{admin.name}</b><i>{admin.hook}</i></div></div>
          <div className="ps-maps">
            {rest.map((m) => (
              <div key={m.slug} className={`ps-map k-${m.kind}`}><img src={mapIcon(m.slug)} alt="" /><b>{m.name}</b><span>{KIND_LABEL[m.kind]}</span></div>
            ))}
          </div>
          <p className="ps-note">Captains ban and pick on aoe2cm before every match</p>
        </>
      );
    },
  },
];

function Head({ kicker, title, small }: { kicker: string; title: string; small?: boolean }) {
  return (
    <div className="ps-head">
      <div className="ps-kicker">{kicker}</div>
      <h1 className={small ? "small" : undefined}>{title}</h1>
      <img className="ps-orn" src="/brand/header-2.svg" alt="" />
    </div>
  );
}

/** One poster at full size: scene, frame, brand line, content, footer. */
function PosterCard({ p, d, size, innerRef }: { p: Poster; d: Data; size: Size; innerRef?: React.Ref<HTMLDivElement> }) {
  const { w, h } = SIZES[size];
  return (
    <div ref={innerRef} className={`ps ps-${size} scene-${p.scene ?? "dim"}`} style={{ width: w, height: h }}>
      <div className="ps-sky" />
      <img className="ps-mosque" src="/brand/lahore/mosque.webp" alt="" />
      <img className="ps-fort" src="/brand/lahore/fort.webp" alt="" />
      <div className="ps-haze" />
      <img className="ps-city" src="/brand/lahore/city.webp" alt="" />
      <div className="ps-scrim" />
      <div className="ps-motes">{Array.from({ length: 26 }, (_, i) => <i key={i} style={{ left: `${(i * 37 + 11) % 100}%`, top: `${(i * 53) % 90}%`, opacity: 0.25 + ((i * 7) % 6) / 10 }} />)}</div>
      <div className="ps-frame" />
      <img className="ps-corner tl" src="/brand/corner-top-left.svg" alt="" />
      <img className="ps-corner tr" src="/brand/corner-top-right.svg" alt="" />
      <img className="ps-corner bl" src="/brand/corner-bottom-left.svg" alt="" />
      <img className="ps-corner br" src="/brand/corner-bottom-right.svg" alt="" />
      <header className="ps-brand"><img src="/brand/logo-icon-96.webp" alt="" /><span>League of Shaheens VI</span></header>
      <main className="ps-body">{p.render(d, size)}</main>
      <footer className="ps-foot">17–20 Dec 2026 · {EVENT.venue.name}, Lahore · <b>los-6.vercel.app/public</b></footer>
    </div>
  );
}

// ------------------------------------------------------------------ page

function useData(): Data | null {
  const series = useSeries();
  const teams = useTeamsOrPlaceholders(6);
  const { meals } = usePublicMeals();
  const [items, setItems] = useState<Item[] | null>(null);
  useEffect(() => { supabase.from("schedule_public").select("*").order("day").order("starts").then(({ data }) => setItems((data as Item[]) ?? [])); }, []);
  return useMemo(() => (series && items && meals ? { series, teams, items, meals } : null), [series, teams, items, meals]);
}

const named = (p: Poster, d: Data) => {
  if (p.id.startsWith("team-")) return d.teams[Number(p.id.slice(5)) - 1]?.name ?? p.name;
  if (p.id.startsWith("schedule-team-")) { const t = d.teams[Number(p.id.slice(14)) - 1]; return t ? `${t.name} schedule` : p.name; }
  return p.name;
};
let fontCss: Promise<string> | null = null;
async function png(node: HTMLElement, pixelRatio = 1) {
  await document.fonts.ready;
  // every photo fully loaded first, or a slow one comes out blank
  await Promise.all([...node.querySelectorAll("img")].map((i) => i.decode().catch(() => {})));
  fontCss ??= getFontEmbedCSS(node);
  return toPng(node, { pixelRatio, cacheBust: true, fontEmbedCSS: await fontCss, imagePlaceholder: "data:image/gif;base64,R0lGODlhAQABAAAAACw=" });
}

export function PostersPage() {
  const d = useData();
  const q = new URLSearchParams(location.search);
  const [size, setSize] = useState<Size>(() => { const s = q.get("size"); return s === "story" || s === "wide" ? s : "post"; });
  const [busy, setBusy] = useState<string | null>(null);
  const refs = useRef(new Map<string, HTMLDivElement>());
  useEffect(() => { document.title = "LOS6 Posters"; }, []);

  if (!d) return <div className="psp"><p className="psp-loading"><Loader2 className="spin" size={18} /> Loading the latest data…</p></div>;
  const only = q.get("poster") ?? q.get("render");
  if (only) {
    const p = POSTERS.find((x) => x.id === only);
    return p ? <Single p={p} d={d} size={size} asPng={q.has("render")} /> : <p>No poster “{only}”.</p>;
  }

  const save = async (p: Poster) => {
    const node = refs.current.get(p.id);
    if (!node) return;
    setBusy(p.id);
    try {
      const url = await png(node, p.hiRes ? 2 : 1);
      const a = document.createElement("a");
      a.href = url;
      a.download = `LOS6-${named(p, d).replace(/[^A-Za-z0-9]+/g, "-")}-${size}.png`;
      a.click();
    } catch (e) {
      alert(`Couldn't make that image: ${(e as Error).message ?? e}`);
    } finally {
      setBusy(null);
    }
  };
  const saveAll = async () => { for (const p of POSTERS) await save(p); };
  const groups = [...new Set(POSTERS.map((p) => p.group))];
  const scale = (size === "wide" ? Math.min(480, window.innerWidth - 32) : 300) / SIZES[size].w;

  return (
    <div className="psp">
      <header className="psp-head">
        <img src="/brand/logo-icon-96.webp" alt="" width={44} height={44} />
        <div><h1>Posters</h1><p>Made from the live schedule, teams, standings, prizes and food plan. Download and share.</p></div>
        <div className="psp-actions">
          <div className="psp-size" role="tablist">
            {(Object.keys(SIZES) as Size[]).map((s) => <button key={s} role="tab" aria-selected={size === s} onClick={() => setSize(s)}>{SIZES[s].label}</button>)}
          </div>
          <button className="psp-btn gold" onClick={saveAll} disabled={!!busy}><Images size={16} /> Download all</button>
        </div>
      </header>
      {groups.map((g) => (
        <section key={g} className="psp-group">
          <h2>{g}</h2>
          <div className="psp-grid" style={{ gridTemplateColumns: `repeat(auto-fill, ${Math.round(SIZES[size].w * scale)}px)` }}>
            {POSTERS.filter((p) => p.group === g).map((p) => (
              <figure key={p.id} className="psp-card">
                <div className="psp-frame" style={{ width: SIZES[size].w * scale, height: SIZES[size].h * scale }}>
                  <div style={{ transform: `scale(${scale})`, transformOrigin: "0 0" }}>
                    <PosterCard p={p} d={d} size={size} innerRef={(el) => { if (el) refs.current.set(p.id, el); }} />
                  </div>
                </div>
                <figcaption>
                  <span>{named(p, d)}</span>
                  <button className="psp-btn" onClick={() => save(p)} disabled={!!busy}>
                    {busy === p.id ? <Loader2 className="spin" size={15} /> : <Download size={15} />} PNG
                  </button>
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function Single({ p, d, size, asPng }: { p: Poster; d: Data; size: Size; asPng: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!asPng || !ref.current) return;
    const t = setTimeout(() => ref.current && png(ref.current, p.hiRes ? 2 : 1).then(setSrc, (e) => setErr(String(e?.message ?? e))), 800);
    return () => clearTimeout(t);
  }, [asPng]);
  if (asPng && src) return <img src={src} alt="" style={{ display: "block" }} />;
  return <div className="psp-single">{err && <p>{err}</p>}<PosterCard p={p} d={d} size={size} innerRef={ref} /></div>;
}
