import { BedDouble, CalendarDays, Car, Check, Gamepad2, HandCoins, Info, Lock, Mic, MessageCircle, Swords, UserRound, Users } from "lucide-react";
import { lazy, Suspense, useMemo, useState } from "react";
import { AccountPicker } from "../components/AccountPicker";
import { Glyph, Wordmark } from "../components/Brand";
import { Reveal } from "../components/Motion";
// The map (Leaflet) only downloads once someone switches transport on.
const LocationPicker = lazy(() => import("../components/Maps").then((m) => ({ default: m.LocationPicker })));
import { displayName, type Auth } from "../lib/auth";
import { dayLong, dayNum, dayShort, defaultHours, EVENT, minutesOfDay, weekday } from "../lib/event";
import type { DayPlan, Registration } from "../lib/registration";
import { useTheme } from "../lib/theme";
import { closedMessage, useSignupAdmins, useSignupLocks } from "../lib/signupLocks";
import { Avatar } from "./Portal";
import "../styles/theme.css";
import "./portal.css";
import "./spectator.css";
import "./register.css";

type Draft = Omit<Registration, "user_id" | "created_at" | "updated_at">;

const EMPTY: Draft = {
  attend_as: "spectator",
  aoe_name: null, aoe_profile_id: null, aoe_accounts: [], team_name: null, phone: null,
  can_cast: false, cast_sets: null,
  days: [],
  needs_transport: false, coming_from: null, pickup_lat: null, pickup_lng: null, transport_notes: null,
  offers_transport: false, offer_seats: null, offer_from: null, offer_lat: null, offer_lng: null, offer_notes: null,
  needs_accommodation: false, stay_from: null, stay_to: null, accommodation_notes: null,
  pledge_amount: null, pledge_currency: "PKR", pledge_anonymous: false,
  notes: null,
};

const PLEDGE_CURRENCIES = ["PKR", "USD", "GBP", "EUR", "AED", "SAR", "CAD", "AUD", "QAR", "KWD"];

/** Players are at the venue for the whole event: every day, full hours. */
const ALL_DAYS: DayPlan[] = EVENT.days.map((date) => ({ date, ...defaultHours(date) }));

// 10:00 → 03:00 next day, every 30 min
const TIMES = Array.from({ length: 35 }, (_, i) => {
  const m = 10 * 60 + i * 30;
  return `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
});
const timeLabel = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  const ampm = h < 12 ? "am" : "pm";
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${ampm}${h < 6 ? " (night)" : ""}`;
};

// Nights around the event, for check-in / check-out
const STAY_DATES = (() => {
  const out: string[] = [];
  for (let d = new Date(EVENT.stayFrom + "T12:00:00"); d <= new Date(EVENT.stayTo + "T12:00:00"); d.setDate(d.getDate() + 1)) {
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
})();

export function Register({ auth, existing, onSave, onCancel, editingFor, canPledge = true }: {
  auth: Auth;
  /** false: hide the pledge section (crew editing someone else's sign-up). */
  canPledge?: boolean;
  existing: Registration | null;
  onSave: (d: Draft, nickname?: string | null) => Promise<unknown>;
  onCancel?: () => void;
  /** Admin editing someone else's sign-up: whose it is (and their nickname). */
  editingFor?: { username: string | null; display_name: string | null; nickname: string | null; avatar_url: string | null };
}) {
  useTheme("system");
  const [d, setD] = useState<Draft>(() => {
    const start = existing ? { ...EMPTY, ...existing } : EMPTY;
    return start.attend_as === "player" ? { ...start, days: ALL_DAYS } : start;
  });
  const isPlayer = d.attend_as === "player";
  // sign-up locks (admins close players and spectators separately): editing your own sign-up of the
  // same kind still works; signing up as (or switching to) a closed kind doesn't
  const locks = useSignupLocks();
  const lockedNow = !editingFor && !!locks && (d.attend_as === "player" ? locks.players : locks.spectators) && existing?.attend_as !== d.attend_as;
  const admins = useSignupAdmins(!!locks && (locks.players || locks.spectators));
  const [pledging, setPledging] = useState(() => !!existing?.pledge_amount);
  // Typed name instead of picked accounts (fallback when search can't find them).
  const [manualName, setManualName] = useState(() => !!existing?.aoe_name && !(existing?.aoe_accounts?.length));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));
  const name = displayName(editingFor ?? auth.profile);
  const [nickname, setNickname] = useState(editingFor?.nickname ?? "");
  // Only "coming as" and the days are needed: the rest waits under "More (optional)", open when
  // something in it is filled in already (or an admin is editing someone's sign-up).
  const [more, setMore] = useState(() => !!editingFor || !!existing && !!(existing.can_cast || existing.needs_transport || existing.offers_transport
    || existing.needs_accommodation || existing.phone || existing.notes || existing.pledge_amount));

  const chooseRole = (attend_as: Draft["attend_as"]) => set({ attend_as, ...(attend_as === "player" ? { days: ALL_DAYS } : {}) });

  const toggleDay = (date: string) =>
    set({
      days: d.days.some((x) => x.date === date)
        ? d.days.filter((x) => x.date !== date)
        : [...d.days, { date, ...defaultHours(date) }].sort((a, b) => a.date.localeCompare(b.date)),
    });
  const setDay = (date: string, p: Partial<DayPlan>) => set({ days: d.days.map((x) => (x.date === date ? { ...x, ...p } : x)) });

  const problems = useMemo(() => {
    const p: string[] = [];
    if (!d.days.length) p.push("Pick at least one day you’ll be there.");
    if (d.attend_as === "player" && !(manualName ? d.aoe_name?.trim() : d.aoe_accounts.length)) p.push(manualName ? "Players: add your in-game name." : "Players: pick your AoE2 account.");
    if (d.can_cast && !d.cast_sets) p.push("Casting: say roughly how many sets you can cast.");
    for (const x of d.days) if (minutesOfDay(x.to) <= minutesOfDay(x.from)) p.push(`${dayShort(x.date)}: leaving time must be after arrival.`);
    if (d.needs_transport && d.pickup_lat == null) p.push("Ride sharing: set where you’re coming from on the map.");
    if (pledging && !(d.pledge_amount && d.pledge_amount > 0)) p.push("Pledge: enter an amount, or switch the pledge off.");
    if (d.offers_transport && !d.offer_seats) p.push("Offering a ride: say how many free seats you have.");
    if (d.offers_transport && d.offer_lat == null) p.push("Offering a ride: set where you’ll drive from on the map.");
    if (d.needs_accommodation && (!d.stay_from || !d.stay_to)) p.push("Accommodation: pick check-in and check-out.");
    if (d.needs_accommodation && d.stay_from && d.stay_to && d.stay_to <= d.stay_from) p.push("Accommodation: check-out must be after check-in.");
    return p;
  }, [d, manualName, pledging]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (problems.length) {
      // take them to the part that needs fixing (on a phone the list is far below it)
      const p = problems[0];
      const n = /^Players:/.test(p) ? 1 : /day|leaving time/i.test(p) ? 2 : /^Casting/.test(p) ? 3 : /^(Ride|Offering|Accommodation)/.test(p) ? 4 : /^Pledge/.test(p) ? 6 : null;
      if (n && n >= 3) setMore(true);
      if (n) setTimeout(() => document.getElementById(`reg-s${n}`)?.closest("section")?.scrollIntoView({ behavior: "smooth", block: "start" }), n >= 3 ? 60 : 0);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const clean = (s: string | null) => (s && s.trim() ? s.trim() : null);
      await onSave({
        ...d,
        aoe_accounts: d.attend_as === "player" && !manualName ? d.aoe_accounts.slice(0, 2) : [],
        aoe_name: d.attend_as !== "player" ? null : manualName ? clean(d.aoe_name) : d.aoe_accounts[0]?.name ?? null,
        aoe_profile_id: d.attend_as !== "player" || manualName ? null : d.aoe_accounts[0]?.profileId ?? null,
        team_name: null,
        days: d.attend_as === "player" ? ALL_DAYS : d.days,
        cast_sets: d.can_cast ? d.cast_sets : null,
        coming_from: d.needs_transport ? clean(d.coming_from) : null,
        pickup_lat: d.needs_transport ? d.pickup_lat : null,
        pickup_lng: d.needs_transport ? d.pickup_lng : null,
        transport_notes: null,
        offer_seats: d.offers_transport ? d.offer_seats : null,
        offer_from: d.offers_transport ? clean(d.offer_from) : null,
        offer_lat: d.offers_transport ? d.offer_lat : null,
        offer_lng: d.offers_transport ? d.offer_lng : null,
        offer_notes: d.offers_transport ? clean(d.offer_notes) : null,
        stay_from: d.needs_accommodation ? d.stay_from : null,
        stay_to: d.needs_accommodation ? d.stay_to : null,
        accommodation_notes: d.needs_accommodation ? clean(d.accommodation_notes) : null,
        pledge_amount: pledging ? d.pledge_amount : null,
        pledge_currency: pledging ? d.pledge_currency ?? "PKR" : null,
        pledge_anonymous: pledging ? d.pledge_anonymous : false,
        phone: clean(d.phone),
        notes: clean(d.notes),
      }, editingFor ? clean(nickname) : undefined);
    } catch (err: any) {
      const m = String(err?.message ?? err);
      setError(closedMessage(m, admins) ?? m);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="sp reg">
      <header className="sp-bar">
        <Wordmark size={20} sub />
        <span className="spacer" />
        {onCancel && <button className="btn btn-ghost btn-sm" onClick={onCancel}>Cancel</button>}
      </header>

      <form className="sp-main reg-main" onSubmit={submit} noValidate>
        <section className="reg-hero">
          <span className="pill pill-accent"><CalendarDays size={14} /> {dayShort(EVENT.days[0])} – {dayShort(EVENT.days[EVENT.days.length - 1])} · {EVENT.city}</span>
          <h1 className="display reg-title">{editingFor ? `Edit ${name}’s sign-up` : existing ? "Your sign-up" : "Sign up for LOS6"}</h1>
          <p className="muted">Tell us how you’re joining {EVENT.name} so we can plan seats, casting, transport and beds.</p>
          {editingFor ? (
            <div className="reg-admin">
              <div className="reg-who">
                <Avatar url={editingFor.avatar_url} name={name} size={36} />
                <span>Editing someone else’s sign-up · <span className="muted">@{editingFor.username} on Discord{editingFor.display_name ? ` (${editingFor.display_name})` : ""}</span></span>
              </div>
              <label className="field">Known as
                <span className="reg-help">The name everyone knows them by, shown instead of their Discord name everywhere (overlays, game log, MVP votes, the app). Leave empty to use the Discord name. Photos: Teams → People.</span>
                <input className="input" maxLength={40} value={nickname} onChange={(e) => setNickname(e.target.value)} placeholder={editingFor.display_name || editingFor.username || "Nickname"} />
              </label>
            </div>
          ) : (
            <div className="reg-who">
              <Avatar url={auth.profile?.avatar_url} name={name} size={36} />
              <span>Signed in as <b>{name}</b> <span className="muted">via Discord</span></span>
            </div>
          )}
        </section>

        {/* 1. role */}
        <Section n={1} icon={UserRound} glyph="profile" title="I’m coming as">
          <div className="reg-choice" role="radiogroup" aria-label="Coming as">
            <Choice on={d.attend_as === "player"} onClick={() => chooseRole("player")} icon={Swords} art="/brand/unit-knight.webp" title="Player" sub="Competing in a 3v3 team" />
            <Choice on={d.attend_as === "spectator"} onClick={() => chooseRole("spectator")} icon={Users} art="/brand/unit-king.webp" title="Spectator" sub="Watching, cheering, predicting" />
          </div>
          {lockedNow && (
            <p className="reg-closed" role="alert"><Lock size={15} /> {d.attend_as === "player" ? "Player" : "Spectator"} sign-ups are closed right now. Ask {admins.length ? admins.join(", ") : "an admin"} to reopen them.</p>
          )}
          <Reveal show={d.attend_as === "player"}>
            <div className="reg-fields">
              <div className="field">Your AoE2 account{d.aoe_accounts.length ? "s" : ""} *
                <span className="reg-help">Search your in-game name and pick it. Got a second account? Add it too (up to 2, most active first). We use them for stats and team balancing.</span>
              </div>
              {manualName ? (
                <>
                  <label className="field">In-game name
                    <input className="input" autoComplete="nickname" value={d.aoe_name ?? ""} onChange={(e) => set({ aoe_name: e.target.value })} placeholder="Your AoE2 name" />
                  </label>
                  <button type="button" className="btn btn-ghost btn-sm reg-link" onClick={() => setManualName(false)}>Search for my account instead</button>
                </>
              ) : (
                <>
                  <AccountPicker value={d.aoe_accounts} onChange={(aoe_accounts) => set({ aoe_accounts })} />
                  {d.aoe_accounts.length === 0 && (
                    <button type="button" className="btn btn-ghost btn-sm reg-link" onClick={() => setManualName(true)}>Can’t find your account? Type your name instead</button>
                  )}
                </>
              )}
            </div>
          </Reveal>
        </Section>

        {/* 2. days */}
        <Section n={2} icon={CalendarDays} glyph="schedule" title="When will you be there?"
          hint={isPlayer ? undefined : "Pick the days you’re coming, and the hours if it’s not the whole day."}>
          <MonthPicker selected={d.days.map((x) => x.date)} onToggle={toggleDay} locked={isPlayer} />
          {tried && !d.days.length && <p className="error-text small" role="alert">Tap the days you’re coming (17–20, the outlined ones). Not sure yet? Pick your best guess: you can change it any time from Me.</p>}
          {isPlayer && (
            <p className="reg-locked"><Lock size={15} /> Players play all four days, from {timeLabel(EVENT.firstDayStart)} on {dayShort(EVENT.days[0])} until late on {dayShort(EVENT.days[EVENT.days.length - 1])}.</p>
          )}
          <Reveal show={!isPlayer && d.days.length > 0}>
            <ul className="reg-days">
              {d.days.map((x) => {
                const def = defaultHours(x.date);
                const allDay = x.from === def.from && x.to === def.to;
                return (
                  <li key={x.date} className="reg-day">
                    <div className="reg-day-head">
                      <b>{dayLong(x.date)}</b>
                      <button type="button" className={`btn btn-sm ${allDay ? "btn-on" : ""}`} aria-pressed={allDay}
                        onClick={() => setDay(x.date, allDay ? { from: "16:00", to: "22:00" } : def)}>
                        {allDay ? <><Check size={14} /> All day</> : "All day"}
                      </button>
                    </div>
                    <Reveal show={!allDay}>
                      <div className="reg-times">
                        <label className="field">Arriving
                          <select className="select" value={x.from} onChange={(e) => setDay(x.date, { from: e.target.value })}>
                            {TIMES.slice(0, -1).map((t) => <option key={t} value={t}>{timeLabel(t)}</option>)}
                          </select>
                        </label>
                        <label className="field">Leaving
                          <select className="select" value={x.to} onChange={(e) => setDay(x.date, { to: e.target.value })}>
                            {TIMES.slice(1).map((t) => <option key={t} value={t}>{timeLabel(t)}</option>)}
                          </select>
                        </label>
                      </div>
                    </Reveal>
                    {allDay && <span className="muted xs">{timeLabel(def.from)} until late</span>}
                  </li>
                );
              })}
            </ul>
          </Reveal>
        </Section>

        {!more && (
          <button type="button" className="card reg-more" onClick={() => setMore(true)} aria-expanded={false}>
            <span><b>More (optional)</b><span className="muted small">Help cast, share a ride, need a bed, your WhatsApp number{canPledge ? ", support the event" : ""}</span></span>
            <span aria-hidden="true">›</span>
          </button>
        )}
        {more && <>
        {/* 3. casting */}
        <Section n={3} icon={Mic} glyph="casting" title="Casting" hint="We’re building a casting team. Players can cast games they’re not in.">
          <Toggle on={d.can_cast} onChange={(v) => set({ can_cast: v, cast_sets: v ? d.cast_sets ?? 1 : null })} label="I’m available to help cast" />
          <Reveal show={d.can_cast}>
            <div className="field">How many sets could you cast per day, on average?
              <div className="seg reg-seg" role="radiogroup" aria-label="Sets per day">
                {[1, 2, 3, 4].map((n) => (
                  <button type="button" key={n} role="radio" aria-checked={d.cast_sets === n} aria-pressed={d.cast_sets === n} onClick={() => set({ cast_sets: n })}>
                    {n === 4 ? "4+" : n} {n === 1 ? "set" : "sets"}
                  </button>
                ))}
              </div>
            </div>
          </Reveal>
        </Section>

        {/* 4. logistics */}
        <Section n={4} icon={Car} glyph="transport" title="Travel & stay" hint="Share a ride, offer one, or tell us if you need a place to sleep.">
          <div className="field">Ride sharing
            <span className="reg-help reg-note"><Info size={14} /> We don’t run transport ourselves. This helps us connect people travelling from the same area, so you can share a car and split fuel costs.</span>
            <div className="seg reg-seg reg-seg-3" role="radiogroup" aria-label="Transport">
              {([
                ["none", "Not needed"],
                ["need", "Looking for a ride"],
                ["offer", "Can offer a ride"],
              ] as const).map(([k, label]) => {
                const on = k === "need" ? d.needs_transport : k === "offer" ? d.offers_transport : !d.needs_transport && !d.offers_transport;
                return (
                  <button type="button" key={k} role="radio" aria-checked={on} aria-pressed={on}
                    onClick={() => set({ needs_transport: k === "need", offers_transport: k === "offer", ...(k === "offer" && !d.offer_seats ? { offer_seats: 3 } : {}) })}>
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
          <Reveal show={d.offers_transport}>
            <div className="reg-fields">
              <p className="reg-help">Riders save money, and you can share your petrol costs.</p>
              <div className="field">Free seats
                <div className="seg reg-seg reg-seg-7" role="radiogroup" aria-label="Free seats">
                  {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                    <button type="button" key={n} role="radio" aria-checked={d.offer_seats === n} aria-pressed={d.offer_seats === n} onClick={() => set({ offer_seats: n })}>{n}</button>
                  ))}
                </div>
              </div>
              <div className="field">Where will you drive from?
                <span className="reg-help">Your starting point, so we can match riders near you. Only organisers see this.</span>
              </div>
              <Suspense fallback={<div className="reg-map-loading muted small">Loading map…</div>}>
                <LocationPicker
                  value={d.offer_lat != null && d.offer_lng != null ? { lat: d.offer_lat, lng: d.offer_lng, label: d.offer_from ?? "Pinned location" } : null}
                  onChange={(p) => set(p ? { offer_lat: p.lat, offer_lng: p.lng, offer_from: p.label } : { offer_lat: null, offer_lng: null, offer_from: null })}
                />
              </Suspense>
              <label className="field">Details
                <textarea className="input reg-notes" rows={3} value={d.offer_notes ?? ""} onChange={(e) => set({ offer_notes: e.target.value })}
                  placeholder={"Route and who you can take, e.g. “Driving via Canal Road from DHA, can pick up anyone on the way. Players only, no big luggage, leaving 12 pm on the 17th.”"} />
              </label>
            </div>
          </Reveal>
          <Reveal show={d.needs_transport}>
            <div className="reg-fields">
              <div className="field">Where will you be coming from?
                <span className="reg-help">We’ll try to connect you with someone driving nearby. Search, tap the map or use your location. Only organisers see this.</span>
              </div>
              <Suspense fallback={<div className="reg-map-loading muted small">Loading map…</div>}>
              <LocationPicker
                value={d.pickup_lat != null && d.pickup_lng != null ? { lat: d.pickup_lat, lng: d.pickup_lng, label: d.coming_from ?? "Pinned location" } : null}
                onChange={(p) => set(p ? { pickup_lat: p.lat, pickup_lng: p.lng, coming_from: p.label } : { pickup_lat: null, pickup_lng: null, coming_from: null })}
              />
              </Suspense>
            </div>
          </Reveal>

          <div className="reg-divider" />
          <Toggle on={d.needs_accommodation} onChange={(v) => set({ needs_accommodation: v, ...(v && !d.stay_from ? { stay_from: EVENT.days[0], stay_to: EVENT.stayTo } : {}) })}
            label={<><BedDouble size={16} /> I need accommodation</>} />
          <Reveal show={d.needs_accommodation}>
            <div className="reg-fields">
              <div className="reg-times">
                <label className="field">Check-in
                  <select className="select" value={d.stay_from ?? ""} onChange={(e) => set({ stay_from: e.target.value })}>
                    {STAY_DATES.slice(0, -1).map((x) => <option key={x} value={x}>{dayShort(x)}</option>)}
                  </select>
                </label>
                <label className="field">Check-out
                  <select className="select" value={d.stay_to ?? ""} onChange={(e) => set({ stay_to: e.target.value })}>
                    {STAY_DATES.slice(1).map((x) => <option key={x} value={x}>{dayShort(x)}</option>)}
                  </select>
                </label>
              </div>
              {d.stay_from && d.stay_to && d.stay_to > d.stay_from && (
                <span className="muted xs">{Math.round((+new Date(d.stay_to) - +new Date(d.stay_from)) / 864e5)} night(s)</span>
              )}
              <label className="field">Anything we should know? (optional)
                <input className="input" value={d.accommodation_notes ?? ""} onChange={(e) => set({ accommodation_notes: e.target.value })} placeholder="e.g. sharing with a teammate" />
              </label>
            </div>
          </Reveal>
        </Section>

        {/* 5. contact */}
        <Section n={5} icon={MessageCircle} title="Contact" hint="Optional, but it helps us reach you about times, transport and rooms.">
          <label className="field">WhatsApp number
            <input className="input" type="tel" inputMode="tel" autoComplete="tel" value={d.phone ?? ""} onChange={(e) => set({ phone: e.target.value })} placeholder="+92 3xx xxxxxxx" />
          </label>
          <label className="field">Anything else?
            <textarea className="input reg-notes" rows={3} value={d.notes ?? ""} onChange={(e) => set({ notes: e.target.value })} placeholder="Questions, requests, dietary needs…" />
          </label>
        </Section>

        {/* 6. pledge (not for the crew: it feeds the Event fund) */}
        {canPledge && <Section n={6} icon={HandCoins} glyph="prize-pool" title="Support LOS6 (optional)">
          <p className="reg-help reg-note"><Info size={14} /> Completely optional. There’s no prize pool: everything collected goes into running the event, like booking the gaming zone, seat charges and equipment. If costs aren’t fully covered closer to the event, we may ask attendees to chip in a fair share, and we’ll be transparent about the numbers. Often others cover it, so don’t let this stop you signing up.</p>
          <Toggle on={pledging} onChange={(v) => { setPledging(v); if (v && !d.pledge_currency) set({ pledge_currency: "PKR" }); }} label="I’d like to pledge towards the event" />
          <Reveal show={pledging}>
            <div className="reg-fields">
              <div className="reg-pledge">
                <label className="field">Amount
                  <input className="input mono" inputMode="decimal" value={d.pledge_amount ?? ""} placeholder="0"
                    onChange={(e) => { const v = Number(e.target.value.replace(/[^\d.]/g, "")); set({ pledge_amount: v > 0 ? v : null }); }} />
                </label>
                <label className="field">Currency
                  <select className="select" value={d.pledge_currency ?? "PKR"} onChange={(e) => set({ pledge_currency: e.target.value })}>
                    {PLEDGE_CURRENCIES.map((c) => <option key={c}>{c}</option>)}
                  </select>
                </label>
              </div>
              <label className="reg-check">
                <input type="checkbox" checked={d.pledge_anonymous} onChange={(e) => set({ pledge_anonymous: e.target.checked })} />
                <span>Keep my name private <span className="muted small">(organisers see it, but you’d be listed as “Anonymous” if we thank donors publicly)</span></span>
              </label>
              <p className="muted small">This is a promise, not a payment. No payment now; we’ll contact you about how to send it.</p>
            </div>
          </Reveal>
        </Section>}
        </>}

        <div className="reg-submit">
          {tried && problems.length > 0 && (
            <ul className="reg-problems" role="alert">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
          )}
          {error && <p className="error-text small" role="alert">Couldn’t save: {error}</p>}
          <button className="btn btn-primary btn-lg btn-block" disabled={saving}>
            {saving ? "Saving…" : existing ? "Save changes" : <><Gamepad2 size={18} /> Complete sign-up</>}
          </button>
        </div>
      </form>
    </div>
  );
}

function Section({ n, icon: Icon, glyph, title, hint, children }: { n: number; icon: typeof Mic; glyph?: string; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="card reg-section" aria-labelledby={`reg-s${n}`}>
      <h2 id={`reg-s${n}`} className="reg-h"><span className="reg-n">{n}</span>{glyph ? <Glyph name={glyph} size={20} className="reg-glyph" /> : <Icon size={18} />} {title}</h2>
      {hint && <p className="muted small reg-hint">{hint}</p>}
      <div className="stack">{children}</div>
    </section>
  );
}

function Choice({ on, onClick, icon: Icon, art, title, sub }: { on: boolean; onClick: () => void; icon: typeof Mic; art?: string; title: string; sub: string }) {
  return (
    <button type="button" role="radio" aria-checked={on} className={`reg-card ${on ? "is-on" : ""}${art ? " has-art" : ""}`} onClick={onClick}>
      {art ? <img className="reg-card-art" src={art} alt="" width={74} height={95} /> : <Icon size={26} />}
      <b>{title}</b>
      <span className="muted small">{sub}</span>
      {on && <span className="reg-card-check"><Check size={14} /></span>}
    </button>
  );
}

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: React.ReactNode }) {
  return (
    <button type="button" role="switch" aria-checked={on} className={`reg-toggle ${on ? "is-on" : ""}`} onClick={() => onChange(!on)}>
      <span className="reg-toggle-label">{label}</span>
      <span className="reg-switch" aria-hidden="true"><i /></span>
    </button>
  );
}

/** December calendar with only the playing days selectable. */
function MonthPicker({ selected, onToggle, locked }: { selected: string[]; onToggle: (iso: string) => void; locked?: boolean }) {
  const first = new Date(EVENT.days[0] + "T12:00:00");
  const year = first.getFullYear();
  const month = first.getMonth();
  const daysIn = new Date(year, month + 1, 0).getDate();
  const lead = (new Date(year, month, 1).getDay() + 6) % 7; // Monday first
  const iso = (d: number) => `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const title = first.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  return (
    <div className="cal" aria-label={title}>
      <div className="cal-title">{title}</div>
      <div className="cal-grid" role="group" aria-label="Playing days">
        {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((w) => <span key={w} className="cal-w" aria-hidden="true">{w}</span>)}
        {Array.from({ length: lead }, (_, i) => <span key={"x" + i} />)}
        {Array.from({ length: daysIn }, (_, i) => {
          const day = iso(i + 1);
          const playing = EVENT.days.includes(day);
          const on = selected.includes(day);
          return playing && locked ? (
            <span key={day} className="cal-d is-play is-on is-locked" aria-label={`${dayLong(day)}, included`}>
              <span>{dayNum(day)}</span>
              <small>{weekday(day)}</small>
            </span>
          ) : playing ? (
            <button type="button" key={day} className={`cal-d is-play ${on ? "is-on" : ""}`} aria-pressed={on}
              aria-label={`${dayLong(day)}${on ? ", selected" : ""}`} onClick={() => onToggle(day)}>
              <span>{dayNum(day)}</span>
              <small>{weekday(day)}</small>
            </button>
          ) : (
            <span key={day} className="cal-d" aria-hidden="true">{i + 1}</span>
          );
        })}
      </div>
      {!locked && <p className="muted xs cal-legend"><span className="cal-dot" /> Playing days, tap to choose</p>}
    </div>
  );
}
