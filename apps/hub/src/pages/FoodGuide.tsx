// The players' food guide: every meal of the event with its time, place, menu,
// distance from the venue and one-tap Google Maps links. Reads the public view
// meals_public (no costs or contacts); admins edit meals in Dashboard → Food & stay.
// Shown as the Food tab in the hub and on its own at /food for sharing.

import { Clock, Coffee, CupSoda, Flame, MapPin, Navigation, Share2, Soup, Sparkles, UtensilsCrossed } from "lucide-react";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/auth";
import { Wordmark } from "../components/Brand";
import { PaperBackdrop } from "../components/Paper";
import { useTheme } from "../lib/theme";
import "../styles/theme.css";
import "./portal.css";
import "./spectator.css";
import { EVENT } from "../lib/event";
import "./food.css";

const FoodMap = lazy(() => import("../components/Maps").then((m) => ({ default: m.FoodMap })));

export type PublicMeal = {
  id: string; day: string | null; at: string | null; ends: string | null; title: string; place: string | null; vendor: string | null;
  menu: string | null; map_url: string | null; lat: number | null; lng: number | null; public_note: string | null;
  sponsor: string | null; pay_own: boolean;
};

export function usePublicMeals() {
  const [meals, setMeals] = useState<PublicMeal[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    supabase.from("meals_public").select("*").order("day", { nullsFirst: false }).order("at").then(({ data, error }) => {
      if (error) setError(error.message);
      else setMeals((data as PublicMeal[]) ?? []);
    });
  }, []);
  return { meals, error };
}

// ---- time (Lahore, UTC+5, no daylight saving) ----
const ampm = (t: string) => { const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`; };
const at = (day: string, t: string) => new Date(`${day}T${t.slice(0, 5)}:00+05:00`);
export function mealSpan(m: PublicMeal) {
  if (!m.day || !m.at) return null;
  const start = at(m.day, m.at);
  let end = m.ends ? at(m.day, m.ends) : new Date(+start + 60 * 60e3);
  if (end <= start) end = new Date(+end + 864e5); // past midnight
  return { start, end };
}
function useNow(ms = 30_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}
const inWords = (ms: number) => {
  const min = Math.round(ms / 60e3);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), d = Math.floor(h / 24);
  if (d >= 1) return `${d} day${d === 1 ? "" : "s"}${h % 24 ? ` ${h % 24} h` : ""}`;
  return `${h} h${min % 60 ? ` ${min % 60} min` : ""}`;
};
const dayTab = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short" });
const dayNumber = (d: string) => Number(d.slice(8, 10));
const dayLong = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });

// ---- distance from the venue ----
const V = EVENT.venue.lat != null && EVENT.venue.lng != null ? { lat: EVENT.venue.lat, lng: EVENT.venue.lng } : null;
function metres(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371e3 * Math.asin(Math.sqrt(h));
}
/** Straight-line distance, a little padded for streets. */
function distance(m: PublicMeal) {
  if (!V || m.lat == null || m.lng == null) return null;
  const d = metres(V, { lat: m.lat, lng: m.lng }) * 1.3;
  if (d < 250) return { label: "Right by the venue", walk: true };
  if (d < 1300) return { label: `${Math.max(2, Math.round(d / 80))} min walk`, walk: true };
  return { label: `${(d / 1000).toFixed(1)} km · ~${Math.round((d / 1000 / 22) * 60 + 4)} min drive`, walk: false };
}
const directions = (m: PublicMeal, walk: boolean) =>
  `https://www.google.com/maps/dir/?api=1${V ? `&origin=${V.lat},${V.lng}` : ""}&destination=${m.lat},${m.lng}&travelmode=${walk ? "walking" : "driving"}`;
const mapLink = (m: PublicMeal) => m.map_url ?? (m.lat != null ? `https://www.google.com/maps?q=${m.lat},${m.lng}` : null);

function MealIcon({ title, size = 18 }: { title: string; size?: number }) {
  const t = title.toLowerCase();
  const I = t.includes("barbe") || t.includes("bbq") ? Flame : t.includes("breakfast") ? Coffee : t.includes("tea") || t.includes("snack") ? CupSoda : t.includes("lunch") ? Soup : UtensilsCrossed;
  return <I size={size} />;
}
const menuItems = (menu: string | null) => (menu ?? "").split(/[,\n•·]+/).map((s) => s.trim()).filter(Boolean);

type Status = "live" | "next" | "done" | "later";

export function FoodGuide() {
  const { meals, error } = usePublicMeals();
  const now = useNow();
  const dated = useMemo(() => (meals ?? []).filter((m) => m.day && m.at).sort((a, b) => +mealSpan(a)!.start - +mealSpan(b)!.start), [meals]);
  const always = (meals ?? []).filter((m) => !m.day || !m.at);
  const days = useMemo(() => [...new Set(dated.map((m) => m.day!))], [dated]);

  // what's on now, and the next one after it
  const live = dated.filter((m) => { const s = mealSpan(m)!; return s.start <= now && now < s.end; });
  const upcoming = dated.find((m) => mealSpan(m)!.start > now);
  const status = (m: PublicMeal): Status => {
    const s = mealSpan(m)!;
    if (s.start <= now && now < s.end) return "live";
    if (upcoming && m.day === upcoming.day && m.at === upcoming.at) return "next";
    return s.end <= now ? "done" : "later";
  };

  // ?day=2026-12-20 opens on that day (handy for sharing one day's plan)
  const [day, setDay] = useState<string | null>(() => new URLSearchParams(location.search).get("day"));
  const shown = day ?? (live[0] ?? upcoming)?.day ?? days[0] ?? null;
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => setPicked((p) => (p && dated.find((m) => m.id === p)?.day === shown ? p : null)), [shown, dated]);

  if (error) return <p className="error-text small">{error}</p>;
  if (!meals) return <p className="muted small">Loading the food plan…</p>;
  if (!meals.length) return <div className="card empty"><UtensilsCrossed size={32} /><strong>The food plan is coming soon</strong></div>;

  const list = dated.filter((m) => m.day === shown);
  // meals at the same time are options: group them
  const slots: PublicMeal[][] = [];
  for (const m of list) {
    const last = slots[slots.length - 1];
    if (last && last[0].at === m.at) last.push(m); else slots.push([m]);
  }
  // one map for every day: pins numbered in order through the whole event
  const spots = dated.filter((m) => m.lat != null && m.lng != null).map((m, i) => ({
    id: m.id, lat: m.lat!, lng: m.lng!, n: i + 1, day: m.day!, title: m.vendor ?? m.title, tag: dayTab(m.day!),
    sub: `${dayLong(m.day!)} · ${m.title} · ${ampm(m.at!)}`, url: mapLink(m),
  }));
  const numberOf = (id: string) => spots.find((s) => s.id === id)?.n;
  const hero = live.length ? live : upcoming ? dated.filter((m) => m.day === upcoming.day && m.at === upcoming.at) : [];

  return (
    <div className="fg">
      {hero.length > 0 && <Hero meals={hero} now={now} />}

      {spots.length > 0 && (
        <section className="fg-map">
          <h2 className="fg-day-title">Every food spot</h2>
          <Suspense fallback={<div className="lp-map food-map" />}>
            <FoodMap spots={spots} day={shown} selected={picked} onSelect={(id) => { setPicked(id); const m = dated.find((x) => x.id === id); if (m?.day) setDay(m.day); }} />
          </Suspense>
          <ol className="fg-legend">
            {spots.map((s) => (
              <li key={s.id}><button className={`fg-legend-item${s.day === shown ? " is-day" : ""}${picked === s.id ? " is-on" : ""}`} onClick={() => { setDay(s.day); setPicked(s.id); }}>
                <span className="fg-legend-n">{s.n}</span><span className="fg-legend-day">{s.tag}</span>{s.title}
              </button></li>
            ))}
          </ol>
        </section>
      )}

      <div className="fg-days" role="tablist" aria-label="Day">
        {days.map((d) => {
          const n = dated.filter((m) => m.day === d).length;
          const today = d === now.toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" });
          return (
            <button key={d} role="tab" aria-selected={d === shown} className="fg-day" onClick={() => setDay(d)}>
              <span className="fg-day-wd">{today ? "Today" : dayTab(d)}</span>
              <span className="fg-day-n">{dayNumber(d)}</span>
              <span className="fg-day-dots" aria-hidden="true">{Array.from({ length: Math.min(n, 4) }, (_, i) => <i key={i} />)}</span>
            </button>
          );
        })}
      </div>

      {shown && (
        <>
          <h2 className="fg-day-title">{dayLong(shown)}</h2>
          <ol className="fg-timeline">
            {slots.map((slot) => (
              <li key={slot[0].id} className={`fg-slot is-${status(slot[0])}`}>
                <div className="fg-rail">
                  <span className="fg-time">{ampm(slot[0].at!)}</span>
                  {slot[0].ends && <span className="fg-until">to {ampm(slot[0].ends)}</span>}
                  <span className="fg-node"><MealIcon title={slot[0].title} size={15} /></span>
                </div>
                <div className="fg-cards">
                  {slot.length > 1 && <div className="fg-options"><Sparkles size={13} /> {slot.length} places on the list</div>}
                  {slot.map((m, i) => (
                    <div key={m.id}>
                      {i > 0 && <div className="fg-or"><span>or</span></div>}
                      <MealCard m={m} st={status(m)} n={numberOf(m.id)} picked={picked === m.id} onPick={() => { setPicked(m.id); document.querySelector(".fg-map")?.scrollIntoView({ behavior: "smooth", block: "start" }); }} />
                    </div>
                  ))}
                </div>
              </li>
            ))}
          </ol>
        </>
      )}

      {always.length > 0 && (
        <section className="fg-always card">
          <h3><CupSoda size={16} /> All day, every day</h3>
          <ul>{always.map((m) => <li key={m.id}><b>{m.title}</b>{m.public_note && <span className="muted"> · {m.public_note}</span>}</li>)}</ul>
        </section>
      )}
      <p className="muted xs fg-foot"><Clock size={12} /> Times are Lahore time. Distances are from {EVENT.venue.name}.</p>
    </div>
  );
}

function Hero({ meals, now }: { meals: PublicMeal[]; now: Date }) {
  const m = meals[0];
  const s = mealSpan(m)!;
  const live = s.start <= now && now < s.end;
  return (
    <section className={`fg-hero${live ? " is-live" : ""}`}>
      <div className="fg-hero-kicker">
        {live ? <><span className="fg-pulse" /> Serving now · until {ampm(m.ends ?? m.at!)}</> : <>Next meal · in {inWords(+s.start - +now)}</>}
      </div>
      <div className="fg-hero-title"><MealIcon title={m.title} size={22} /> {m.title}</div>
      <div className="fg-hero-when">{dayLong(m.day!)} · {ampm(m.at!)}{m.ends ? ` – ${ampm(m.ends)}` : ""}</div>
      <div className="fg-hero-places">
        {meals.map((x) => {
          const d = distance(x);
          const link = mapLink(x);
          return (
            <div key={x.id} className="fg-hero-place">
              <b>{x.vendor ?? x.place ?? "Place to be announced"}</b>
              {d && <span>{d.label}</span>}
              {x.sponsor && <span className="fg-hero-sponsor">Sponsored by {x.sponsor}</span>}
              <span className="fg-hero-actions">
                {x.lat != null && <a className="btn btn-sm fg-btn-gold" href={directions(x, d?.walk ?? false)} target="_blank" rel="noreferrer"><Navigation size={14} /> Directions</a>}
                {link && <a className="btn btn-sm btn-ghost fg-btn-light" href={link} target="_blank" rel="noreferrer"><MapPin size={14} /> Maps</a>}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function MealCard({ m, st, n, picked, onPick }: { m: PublicMeal; st: Status; n?: number; picked: boolean; onPick: () => void }) {
  const d = distance(m);
  const link = mapLink(m);
  const items = menuItems(m.menu);
  return (
    <article className={`card fg-card${picked ? " is-picked" : ""}`}>
      <header className="fg-card-head">
        <span className="fg-card-kind"><MealIcon title={m.title} size={14} /> {m.title}</span>
        {st === "live" && <span className="pill pill-live"><span className="fg-pulse" /> Now</span>}
        {st === "next" && <span className="pill pill-accent">Up next</span>}
        {st === "done" && <span className="pill">Done</span>}
      </header>
      <div className="fg-card-main">
        {n != null && <button className="fg-n" onClick={onPick} title="Show on the map">{n}</button>}
        <div className="fg-card-text">
          <h3 className="fg-vendor">{m.vendor ?? (m.sponsor ? "Hosted for everyone" : "Place to be announced")}</h3>
          <div className="fg-meta">
            {m.place && <span><MapPin size={13} /> {m.place}</span>}
            {d && <span className={d.walk ? "fg-walk" : ""}><Navigation size={13} /> {d.label}</span>}
          </div>
        </div>
      </div>
      {m.sponsor && <div className="fg-sponsor"><Sparkles size={14} /> Sponsored by <b>{m.sponsor}</b></div>}
      {m.pay_own && <div className="fg-note">Everyone pays for their own.</div>}
      {m.public_note && <p className="fg-note">{m.public_note}</p>}
      {items.length > 0 ? (
        <div className="fg-menu"><span className="fg-menu-label">On the menu</span>{items.map((x) => <span key={x} className="fg-chip">{x}</span>)}</div>
      ) : (
        <div className="fg-menu muted xs">Menu coming soon</div>
      )}
      {(link || m.lat != null) && (
        <footer className="fg-actions">
          {m.lat != null && <a className="btn btn-sm btn-primary" href={directions(m, d?.walk ?? false)} target="_blank" rel="noreferrer"><Navigation size={14} /> Directions</a>}
          {link && <a className="btn btn-sm" href={link} target="_blank" rel="noreferrer"><MapPin size={14} /> Open in Maps</a>}
          {n != null && <button className="btn btn-sm btn-ghost" onClick={onPick}>Show on map</button>}
        </footer>
      )}
    </article>
  );
}

/** Small "next meal" card for the hub's home tab. */
export function NextMealCard({ onOpen }: { onOpen: () => void }) {
  const { meals } = usePublicMeals();
  const now = useNow(60_000);
  const dated = (meals ?? []).filter((m) => m.day && m.at).sort((a, b) => +mealSpan(a)!.start - +mealSpan(b)!.start);
  const m = dated.find((x) => mealSpan(x)!.end > now);
  if (!m) return null;
  const s = mealSpan(m)!;
  const live = s.start <= now;
  const options = dated.filter((x) => x.day === m.day && x.at === m.at);
  return (
    <button className={`card fg-next${live ? " is-live" : ""}`} onClick={onOpen}>
      <span className="fg-next-icon"><MealIcon title={m.title} size={20} /></span>
      <span className="fg-next-text">
        <span className="fg-next-kicker">{live ? "Serving now" : `Next meal · in ${inWords(+s.start - +now)}`}</span>
        <b>{m.title} · {options.map((x) => x.vendor ?? x.place).filter(Boolean).join(" or ") || "place soon"}</b>
        <span className="muted xs">{dayLong(m.day!)} · {ampm(m.at!)}</span>
      </span>
      <span className="fg-next-cta">Food plan →</span>
    </button>
  );
}

/** /food: the same guide without signing in, for sharing the link anywhere. */
export function FoodPage() {
  useTheme("system");
  const { meals } = usePublicMeals();
  const [copied, setCopied] = useState(false);
  const dated = (meals ?? []).filter((m) => m.day && m.at);
  const places = new Set(dated.map((m) => m.vendor ?? m.place).filter(Boolean)).size;
  const days = new Set(dated.map((m) => m.day)).size;
  const share = async () => {
    const url = location.origin + "/food";
    const text = "LOS6 food plan: every meal, where and when";
    try {
      if (navigator.share) await navigator.share({ title: "LOS6 · Food plan", text, url });
      else { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    } catch { /* closed the share sheet */ }
  };
  return (
    <div className="sp fp">
      <PaperBackdrop />
      <header className="sp-bar fp-bar">
        <Wordmark size={20} sub />
        <span className="spacer" />
        <button className="btn btn-sm fp-share" onClick={share}><Share2 size={14} /> {copied ? "Link copied" : "Share"}</button>
        <a className="btn btn-sm btn-ghost" href="/">Open the hub</a>
      </header>

      {/* Lahore at dusk: the brand scene layers (brand-raw 57–61), no new art */}
      <section className="fp-hero">
        <div className="fp-sky" />
        <img className="fp-mosque" src="/brand/lahore/mosque.webp" alt="" />
        <img className="fp-fort" src="/brand/lahore/fort.webp" alt="" />
        <div className="fp-haze" />
        <img className="fp-city" src="/brand/lahore/city.webp" alt="" />
        <div className="fp-fade" />
        <div className="fp-lantern l"><img src="/brand/lahore/lantern-2.webp" alt="" /></div>
        <div className="fp-lantern r"><img src="/brand/lahore/lantern-1.webp" alt="" /></div>
        <div className="fp-motes" aria-hidden="true">{Array.from({ length: 14 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${-(i * 1.7) % 9}s`, animationDuration: `${8 + (i % 5) * 2}s` }} />)}</div>
        <div className="fp-hero-text">
          <img className="fp-crest" src="/brand/logo-icon-192.webp" alt="" width={64} height={64} />
          <div className="fp-kicker">League of Shaheens VI · Lahore</div>
          <h1 className="fp-title">The Food Plan</h1>
          <div className="fp-orn" aria-hidden="true" />
          <p className="fp-sub">Every meal of the tournament: where, when and how to get there.</p>
          {dated.length > 0 && (
            <div className="fp-stats">
              <span><b>{dated.length}</b> meals</span>
              <span><b>{places}</b> places</span>
              <span><b>{days}</b> days</span>
            </div>
          )}
        </div>
      </section>

      <main className="sp-main fp-main">
        <FoodGuide />
        <footer className="fp-foot">
          <img src="/brand/logo-icon-96.webp" alt="" width={40} height={40} />
          <span>League of Shaheens VI · {EVENT.venue.name}, {EVENT.venue.city}</span>
          <a href="/">Open the LOS6 hub →</a>
        </footer>
      </main>
    </div>
  );
}
