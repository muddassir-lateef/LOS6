// Dashboard → Food & stay: meals (caterer, menu, cost, who pays: the event fund, a
// sponsor, or everyone themselves), accommodation options (the Airbnb) with who
// sleeps where, and one contacts book for the venue, caterers and hosts.

import { ask } from "../lib/confirm";
import { BedDouble, ExternalLink, MessageCircle, Pencil, Phone, Plus, Trash2, Users, UtensilsCrossed, X, BookUser } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { displayName, supabase } from "../lib/auth";
import { EVENT } from "../lib/event";
import { loadPaid } from "../lib/expenses";
import { loadAllRegistrations, type RegistrationRow } from "../lib/registration";
import { ampm } from "./Schedule";

type Pay = "fund" | "sponsor" | "self";
type Meal = {
  id: string; day: string | null; at: string | null; title: string; place: string | null; vendor: string | null;
  contact_name: string | null; contact_phone: string | null; handled_by: string | null; menu: string | null;
  headcount: number | null; price_per_head: number | null; extra_cost: number; paid_by: Pay; sponsor: string | null;
  status: "idea" | "quoted" | "confirmed" | "paid"; notes: string | null;
  cost: number | null; // agreed total with the restaurant
  // shown to players in the food guide (/food)
  ends: string | null; map_url: string | null; lat: number | null; lng: number | null; public_note: string | null; hidden: boolean;
};
type Stay = {
  id: string; name: string; status: "shortlist" | "booked" | "paid" | "dropped"; link: string | null; address: string | null;
  host_name: string | null; host_phone: string | null; handled_by: string | null; check_in: string | null; check_out: string | null;
  beds: number | null; bedrooms: number | null; price_per_night: number | null; extra_cost: number; deposit: number;
  paid_by: Pay; sponsor: string | null; notes: string | null;
};
type Guest = { user_id: string; stay_id: string; room: string | null };
type Contact = {
  id: string; area: "venue" | "food" | "stay" | "transport" | "other"; organisation: string | null; name: string | null;
  role: string | null; phone: string | null; handled_by: string | null; notes: string | null;
};
type BudgetLine = { id: string; label: string; amount: number };

const pkr = (n: number) => `Rs ${Math.round(n).toLocaleString("en-PK")}`;
const num = (v: unknown) => (v == null || v === "" ? null : Number(v));
const dayLabel = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
const dayShort = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
const addDays = (d: string, n: number) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
const nightsBetween = (a: string | null, b: string | null) => (a && b ? Math.max(0, Math.round((+new Date(b) - +new Date(a)) / 864e5)) : 0);
/** Every night someone might need a bed: stayFrom … the night before stayTo. */
const NIGHTS = (() => { const out: string[] = []; for (let d = EVENT.stayFrom; d < EVENT.stayTo; d = addDays(d, 1)) out.push(d); return out; })();
const nameOf = (r?: RegistrationRow) => (r?.profile ? displayName(r.profile as any) : "Unknown");

const PAY: Record<Pay, { label: string; cls: string }> = {
  fund: { label: "Event fund", cls: "pill-accent" },
  sponsor: { label: "Sponsored", cls: "pill-ok" },
  self: { label: "Everyone pays own", cls: "" },
};
const MEAL_STATUS = { idea: "Not booked", quoted: "Talking", confirmed: "Confirmed", paid: "Paid" } as const;
const STAY_STATUS = { shortlist: "Shortlisted", booked: "Booked", paid: "Paid", dropped: "Dropped" } as const;
const AREAS = { venue: "Venue", food: "Food", stay: "Accommodation", transport: "Transport", other: "Other" } as const;
const statusCls = (s: string) => (s === "paid" ? "pill-ok" : s === "confirmed" || s === "booked" ? "pill-accent" : s === "dropped" ? "" : "pill-warn");

/** wa.me link for a Pakistani or international number ("0300 1234567" → 923001234567). */
const waLink = (phone: string) => {
  let d = phone.replace(/[^\d+]/g, "");
  if (d.startsWith("+")) d = d.slice(1);
  else if (d.startsWith("00")) d = d.slice(2);
  else if (d.startsWith("0")) d = "92" + d.slice(1);
  return `https://wa.me/${d.replace(/\D/g, "")}`;
};
function PhoneLinks({ phone }: { phone: string | null }) {
  if (!phone) return null;
  return (
    <span className="fs-phone">
      <a href={`tel:${phone.replace(/\s/g, "")}`} className="mono"><Phone size={12} /> {phone}</a>
      <a href={waLink(phone)} target="_blank" rel="noreferrer" title="WhatsApp"><MessageCircle size={13} /></a>
    </span>
  );
}

type View = "food" | "stay" | "contacts";

export function FoodStay() {
  const [view, setView] = useState<View>(() => { try { return (sessionStorage.getItem("los6.fsView") as View) || "food"; } catch { return "food"; } });
  const pick = (v: View) => { setView(v); try { sessionStorage.setItem("los6.fsView", v); } catch {} };
  const [regs, setRegs] = useState<RegistrationRow[]>([]);
  const [budget, setBudget] = useState<BudgetLine[]>([]);
  const [error, setError] = useState<string | null>(null);
  const loadShared = useCallback(async () => {
    try {
      const [rs, b] = await Promise.all([loadAllRegistrations(), supabase.from("fund_budget").select("id,label,amount").order("position")]);
      if (b.error) throw new Error(b.error.message);
      setRegs(rs);
      setBudget((b.data as BudgetLine[]).map((l) => ({ ...l, amount: Number(l.amount) })));
    } catch (e: any) { setError(e.message); }
  }, []);
  useEffect(() => { loadShared(); }, [loadShared]);

  /** Set (or create) the Event fund budget line matching `re` to `amount`. */
  const setBudgetLine = async (re: RegExp, label: string, split: string, amount: number) => {
    const line = budget.find((l) => re.test(l.label));
    const { error } = line
      ? await supabase.from("fund_budget").update({ amount: Math.round(amount) }).eq("id", line.id)
      : await supabase.from("fund_budget").insert({ label, amount: Math.round(amount), split, position: budget.length + 1 });
    if (error) setError(error.message); else loadShared();
  };

  return (
    <>
      <div className="seg fund-switch" role="tablist" aria-label="Food & stay view">
        <button role="tab" aria-pressed={view === "food"} onClick={() => pick("food")}><UtensilsCrossed size={14} /> Food</button>
        <button role="tab" aria-pressed={view === "stay"} onClick={() => pick("stay")}><BedDouble size={14} /> Accommodation</button>
        <button role="tab" aria-pressed={view === "contacts"} onClick={() => pick("contacts")}><BookUser size={14} /> Contacts</button>
      </div>
      {error && <p className="error-text small" role="alert">{error}</p>}
      {view === "food" && <FoodView budget={budget.find((l) => /food/i.test(l.label))} onBudget={(n) => setBudgetLine(/food/i, "Food", "days", n)} />}
      {view === "stay" && <StayView regs={regs} budget={budget.find((l) => /bed|stay|accom/i.test(l.label))} onBudget={(n) => setBudgetLine(/bed|stay|accom/i, "Beds", "nights", n)} />}
      {view === "contacts" && <ContactsView />}
    </>
  );
}

/** Payments recorded in Event fund → Payments, per meal / stay id (the "For" column). */
function usePaid() {
  const [paid, setPaid] = useState<Map<string, { paid: number; payments: number }>>(new Map());
  const reload = useCallback(() => { loadPaid().then(setPaid).catch(() => {}); }, []);
  useEffect(() => { reload(); }, [reload]);
  return { paid, reload };
}
/** "paid Rs X · Rs Y left" under an agreed amount; nothing when no payment is recorded against it. */
function PaidLine({ agreed, p }: { agreed: number | null; p?: { paid: number; payments: number } }) {
  if (!p?.payments) return null;
  const left = agreed == null ? null : Math.round(agreed - p.paid); // whole rupees (a nightly price can have paisa)
  return <span className={`xs mono ${left != null && left <= 0 ? "fs-paid-ok" : "muted"}`} title="From Event fund → Payments">paid {pkr(p.paid)}{left == null ? "" : left > 0 ? ` · ${pkr(left)} left` : left < 0 ? ` · overpaid ${pkr(-left)}` : " in full"}</span>;
}

/* ------------------------------------------------------------------ food */

function FoodView({ budget, onBudget }: { budget?: BudgetLine; onBudget: (n: number) => void }) {
  const [meals, setMeals] = useState<Meal[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Partial<Meal> | null>(null);
  const pay = usePaid();
  const load = useCallback(async () => {
    pay.reload();
    const { data, error } = await supabase.from("meals").select("*").order("day", { nullsFirst: false }).order("at");
    if (error) setError(error.message);
    else setMeals((data as Meal[]).map((m) => ({ ...m, cost: num(m.cost) })));
  }, []);
  useEffect(() => { load(); }, [load]);

  const totals = useMemo(() => {
    const t = { agreed: 0, paid: 0, fund: 0, open: 0, unpriced: 0 };
    for (const m of meals) {
      const c = m.cost ?? 0;
      t.agreed += c;
      const p = pay.paid.get(m.id);
      t.paid += p?.payments ? p.paid : m.status === "paid" ? c : 0;
      if (m.paid_by === "fund") t.fund += c;
      if (m.status !== "confirmed" && m.status !== "paid") t.open++;
      if (m.cost == null && m.paid_by !== "self") t.unpriced++;
    }
    return t;
  }, [meals, pay.paid]);

  const save = async (d: Partial<Meal> & { pin?: string | null }) => {
    if (!d.title?.trim()) return setError("Give the meal a name.");
    const { id, pin, ...raw } = d as Meal & { pin?: string | null };
    const row: Partial<Meal> = { ...raw, hidden: String(raw.hidden) === "true" };
    // the pin (for the distance on the players' page): typed "lat, lng", or read from a full Google Maps link
    const typed = pin?.match(/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/);
    const fromUrl = row.map_url?.match(/!3d(-?[\d.]+)!4d(-?[\d.]+)/) ?? row.map_url?.match(/@(-?[\d.]+),(-?[\d.]+)/);
    const c = typed ?? fromUrl;
    if (c) { row.lat = Number(c[1]); row.lng = Number(c[2]); }
    else if (!pin) { row.lat = null; row.lng = null; }
    const q = id ? supabase.from("meals").update({ ...row, updated_at: new Date().toISOString() }).eq("id", id) : supabase.from("meals").insert(row);
    const { error } = await q;
    if (error) return setError(error.message);
    setError(null); setEditing(null); load();
  };
  const remove = async (m: Meal) => {
    if (!(await ask(`Delete “${m.title}”?`))) return;
    const { error } = await supabase.from("meals").delete().eq("id", m.id);
    if (error) setError(error.message); else load();
  };
  const edit = (m: Partial<Meal>) => setEditing({ ...m, pin: m.lat != null && m.lng != null ? `${m.lat}, ${m.lng}` : "" } as Partial<Meal>);
  const blank = (day: string | null): Partial<Meal> => ({ day, title: "", paid_by: "fund", status: "idea", hidden: false });

  const days = [...new Set([...EVENT.days, ...meals.map((m) => m.day).filter(Boolean) as string[]])].sort();
  const groups = [...days.map((d) => ({ key: d, label: dayLabel(d), list: meals.filter((m) => m.day === d) })),
    { key: "none", label: "No day yet / all days", list: meals.filter((m) => !m.day) }].filter((g) => g.list.length || EVENT.days.includes(g.key));
  const sortT = (m: Meal) => (m.at ? ((h) => (h < 6 ? h + 24 : h))(Number(m.at.slice(0, 2))) * 60 + Number(m.at.slice(3, 5)) : 9999);

  return (
    <>
      {error && <p className="error-text small" role="alert">{error}</p>}
      <section className="cs-summary">
        <Sum label="Agreed with restaurants" value={pkr(totals.agreed)} sub={totals.unpriced ? `${totals.unpriced} meal(s) without a price yet` : "every meal has a price"} tone={totals.unpriced ? "warn" : undefined} />
        <Sum label="Paid" value={pkr(totals.paid)} sub={`still to pay: ${pkr(totals.agreed - totals.paid)}`} tone={totals.agreed && totals.paid >= totals.agreed ? "ok" : undefined} />
        <Sum label="Not confirmed" value={String(totals.open)} sub={totals.open ? "meals still to book" : "all booked"} tone={totals.open ? "warn" : "ok"} />
      </section>
      {totals.fund > 0 && Math.round(totals.fund) !== Math.round(budget?.amount ?? 0) && (
        <div className="row fs-budget-hint small">
          <span>Meals paid from the event fund come to {pkr(totals.fund)}; the fund’s Food budget says {pkr(budget?.amount ?? 0)}.</span>
          <button className="btn btn-sm" onClick={() => onBudget(totals.fund)}>Set Food budget to {pkr(totals.fund)}</button>
        </div>
      )}

      <section className="card">
        <div className="card-head">
          <h2 className="card-title"><UtensilsCrossed size={16} /> Meals</h2>
          <span className="spacer" />
          <a className="btn btn-sm btn-ghost" href="/food" target="_blank" rel="noreferrer"><ExternalLink size={14} /> Players’ food page</a>
          <button className="btn btn-sm btn-primary" onClick={() => edit(blank(EVENT.days[0]))}><Plus size={14} /> Add meal</button>
        </div>
      </section>

      {groups.map((g) => (
        <section key={g.key} className="card">
          <div className="card-head">
            <h2 className="sc-day-title">{g.label}</h2>
            <span className="spacer" />
            <span className="muted xs mono">{pkr(g.list.reduce((a, m) => a + (m.cost ?? 0), 0))}</span>
            <button className="btn btn-ghost btn-sm" onClick={() => edit(blank(g.key === "none" ? null : g.key))}><Plus size={14} /> Add</button>
          </div>
          <div className="card-body">
            {g.list.length === 0 ? <p className="muted small">No meals planned.</p> : (
              <ul className="fs-list">
                {[...g.list].sort((a, b) => sortT(a) - sortT(b)).map((m) => (
                  <li key={m.id} className="fs-item">
                    <div className="fs-time mono">{m.at ? ampm(m.at) : "—"}{m.ends && <span className="muted xs"><br />to {ampm(m.ends)}</span>}</div>
                    <div className="fs-main">
                      <div className="sc-title">
                        <b>{m.vendor ?? m.title}</b>
                        {m.vendor && <span className="muted small">{m.title}</span>}
                        <span className={`pill ${statusCls(m.status)}`}>{MEAL_STATUS[m.status]}</span>
                        {m.paid_by !== "fund" && <span className={`pill ${PAY[m.paid_by].cls}`}>{m.paid_by === "sponsor" && m.sponsor ? `Sponsored by ${m.sponsor}` : PAY[m.paid_by].label}</span>}
                        {m.hidden && <span className="pill">Hidden from players</span>}
                      </div>
                      <div className="sc-meta small muted">
                        {m.contact_name ? <span><b>{m.contact_name}</b></span> : <span className="fs-missing">no contact person yet</span>}
                        <PhoneLinks phone={m.contact_phone} />
                        {m.place && <span>{m.place}</span>}
                        {m.map_url && <a href={m.map_url} target="_blank" rel="noreferrer">Map <ExternalLink size={11} /></a>}
                      </div>
                      {m.menu && <p className="sc-notes small"><b>Menu:</b> {m.menu}</p>}
                      {m.public_note && <p className="sc-notes small"><b>Players see:</b> {m.public_note}</p>}
                      {m.notes && <p className="sc-notes small muted">{m.notes}</p>}
                    </div>
                    <div className="fs-cost">
                      <b className="mono">{m.cost != null ? pkr(m.cost) : m.paid_by === "self" ? "—" : "no price"}</b>
                      {pay.paid.get(m.id)?.payments ? <PaidLine agreed={m.cost} p={pay.paid.get(m.id)} /> : <span className="muted xs">{m.paid_by === "self" ? "everyone pays own" : m.status === "paid" ? "paid" : m.cost != null ? "to pay" : ""}</span>}
                    </div>
                    <div className="sc-actions">
                      <button className="btn btn-ghost btn-icon btn-sm" onClick={() => edit(m)} title="Edit"><Pencil size={14} /></button>
                      <button className="btn btn-ghost btn-icon btn-sm" onClick={() => remove(m)} title="Delete"><Trash2 size={14} /></button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      ))}

      {editing && (
        <RecordEditor title={editing.id ? "Edit meal" : "Add a meal"} value={editing} onCancel={() => setEditing(null)} onSave={save}
          fields={[
            { k: "title", label: "Meal", placeholder: "e.g. Breakfast, Dinner, Live barbeque" },
            { k: "vendor", label: "Restaurant / caterer", placeholder: "e.g. Butt Karahi" },
            { k: "day", label: "Day", type: "select", options: [["", "No day yet / all days"], ...[...new Set([...EVENT.days, EVENT.stayTo])].map((d) => [d, dayLabel(d)] as [string, string])] },
            { k: "at", label: "Starts", type: "time" },
            { k: "ends", label: "Ends", type: "time" },
            { k: "place", label: "Area", placeholder: "e.g. PIA Road, at the venue" },
            { k: "map_url", label: "Google Maps link", wide: true, placeholder: "https://maps.app.goo.gl/…" },
            { k: "pin", label: "Pin (lat, lng), for the distance", wide: true, placeholder: "e.g. 31.4439, 74.2777 (in Google Maps: long-press the place, copy the numbers)" },
            { k: "contact_name", label: "Contact person", placeholder: "who we deal with there" },
            { k: "contact_phone", label: "Their number", placeholder: "0300 1234567" },
            { k: "cost", label: "Agreed cost (Rs)", type: "number", placeholder: "total for the meal" },
            { k: "status", label: "Status", type: "select", options: Object.entries(MEAL_STATUS) },
            { k: "paid_by", label: "Who pays", type: "select", options: [["fund", "Event fund"], ["sponsor", "A sponsor"], ["self", "Everyone pays their own"]] },
            { k: "sponsor", label: "Sponsor", placeholder: "who’s paying for it", show: (d) => d.paid_by === "sponsor" },
            { k: "menu", label: "Menu (players see it)", type: "textarea", wide: true, placeholder: "comma separated, e.g. Chicken karahi, naan, raita, cold drinks" },
            { k: "public_note", label: "Note for players", wide: true, placeholder: "e.g. Walk over together after match 2" },
            { k: "hidden", label: "Players’ food page", type: "select", options: [["false", "Show"], ["true", "Hide"]] },
            { k: "notes", label: "Notes (admins only)", type: "textarea", wide: true, placeholder: "deal details, advance paid, quantities…" },
          ]} />
      )}
    </>
  );
}

/* ------------------------------------------------------------------ accommodation */

function StayView({ regs, budget, onBudget }: { regs: RegistrationRow[]; budget?: BudgetLine; onBudget: (n: number) => void }) {
  const [stays, setStays] = useState<Stay[]>([]);
  const [guests, setGuests] = useState<Guest[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Partial<Stay> | null>(null);
  const pay = usePaid();
  const load = useCallback(async () => {
    pay.reload();
    const [s, g] = await Promise.all([supabase.from("stays").select("*").order("created_at"), supabase.from("stay_guests").select("*")]);
    if (s.error || g.error) return setError((s.error ?? g.error)!.message);
    setStays((s.data as Stay[]).map((x) => ({ ...x, price_per_night: num(x.price_per_night), extra_cost: Number(x.extra_cost), deposit: Number(x.deposit) })));
    setGuests(g.data as Guest[]);
  }, []);
  useEffect(() => { load(); }, [load]);

  const needing = regs.filter((r) => r.needs_accommodation);
  const people = [...needing, ...regs.filter((r) => !r.needs_accommodation && guests.some((g) => g.user_id === r.user_id))];
  const sleeps = (r: RegistrationRow, night: string) => !!r.stay_from && !!r.stay_to && r.stay_from <= night && night < r.stay_to;
  const covers = (s: Stay, night: string) => !!s.check_in && !!s.check_out && s.check_in <= night && night < s.check_out;
  const active = stays.filter((s) => s.status === "booked" || s.status === "paid");
  const nights = (s: Stay) => nightsBetween(s.check_in, s.check_out);
  const cost = (s: Stay) => nights(s) * (s.price_per_night ?? 0) + s.extra_cost;
  const fundCost = active.filter((s) => s.paid_by === "fund").reduce((a, s) => a + cost(s), 0);
  const guestNights = needing.reduce((a, r) => a + NIGHTS.filter((n) => sleeps(r, n)).length, 0);
  const peak = Math.max(0, ...NIGHTS.map((n) => needing.filter((r) => sleeps(r, n)).length));

  const save = async (d: Partial<Stay>) => {
    if (!d.name?.trim()) return setError("Give the place a name.");
    const { id, ...row } = d as Stay;
    const { error } = id ? await supabase.from("stays").update({ ...row, updated_at: new Date().toISOString() }).eq("id", id) : await supabase.from("stays").insert(row);
    if (error) return setError(error.message);
    setError(null); setEditing(null); load();
  };
  const remove = async (s: Stay) => {
    if (!(await ask(`Delete “${s.name}”? Anyone assigned to it becomes unassigned.`))) return;
    const { error } = await supabase.from("stays").delete().eq("id", s.id);
    if (error) setError(error.message); else load();
  };
  const assign = async (user_id: string, stay_id: string, room?: string | null) => {
    const { error } = stay_id
      ? await supabase.from("stay_guests").upsert({ user_id, stay_id, room: room ?? guests.find((g) => g.user_id === user_id)?.room ?? null })
      : await supabase.from("stay_guests").delete().eq("user_id", user_id);
    if (error) setError(error.message); else load();
  };

  return (
    <>
      {error && <p className="error-text small" role="alert">{error}</p>}
      <section className="cs-summary">
        <Sum label="Need a bed" value={String(needing.length)} sub={`${guestNights} person-nights · busiest night ${peak}`} />
        <Sum label="Beds booked" value={String(active.reduce((a, s) => a + (s.beds ?? 0), 0))} sub={`${active.length} place(s) booked · ${stays.filter((s) => s.status === "shortlist").length} shortlisted`} tone={active.length && active.reduce((a, s) => a + (s.beds ?? 0), 0) >= peak ? "ok" : "warn"} />
        <Sum label="From the event fund" value={pkr(fundCost)} sub={budget ? `budget line “${budget.label}”: ${pkr(budget.amount)}` : "no Beds line in the budget yet"} tone={budget && fundCost > budget.amount ? "warn" : undefined} />
        <Sum label="Deposits out" value={pkr(active.reduce((a, s) => a + s.deposit, 0))} sub="refundable, not counted as cost" />
      </section>
      {fundCost > 0 && Math.round(fundCost) !== Math.round(budget?.amount ?? 0) && (
        <div className="row fs-budget-hint small">
          <span>The event fund’s Beds budget is {pkr(budget?.amount ?? 0)}; booked accommodation paid from the fund comes to {pkr(fundCost)}.</span>
          <button className="btn btn-sm" onClick={() => onBudget(fundCost)}>Set Beds budget to {pkr(fundCost)}</button>
        </div>
      )}

      <section className="card">
        <div className="card-head"><h2 className="card-title"><BedDouble size={16} /> Beds needed per night</h2></div>
        <div className="card-body">
          <div className="fs-nights">
            {NIGHTS.map((n) => {
              const need = needing.filter((r) => sleeps(r, n)).length;
              const beds = active.filter((s) => covers(s, n)).reduce((a, s) => a + (s.beds ?? 0), 0);
              const short = need > beds;
              return (
                <div key={n} className={`fs-night${short ? " is-short" : need ? " is-ok" : ""}`}>
                  <span className="muted xs">Night of</span>
                  <b>{dayShort(n)}</b>
                  <span className="mono">{need} need · {beds} beds</span>
                  {short && <span className="pill pill-warn">short {need - beds}</span>}
                </div>
              );
            })}
          </div>
          <p className="muted xs" style={{ marginTop: 8 }}>From the sign-ups (needs accommodation, stay dates). Beds count only places marked Booked or Paid.</p>
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <h2 className="card-title">Places</h2>
          <span className="spacer" />
          <button className="btn btn-sm btn-primary" onClick={() => setEditing({ name: "", status: "shortlist", paid_by: "fund", check_in: EVENT.stayFrom, check_out: EVENT.stayTo, extra_cost: 0, deposit: 0 })}><Plus size={14} /> Add a place</button>
        </div>
        <div className="card-body">
          {stays.length === 0 ? <p className="muted small">No places yet. Add the Airbnbs you’re looking at (link, beds, price per night) to compare them, then mark one Booked.</p> : (
            <div className="fs-stays">
              {stays.map((s) => {
                const total = cost(s);
                const per = s.beds && nights(s) ? total / (s.beds * nights(s)) : null;
                const here = guests.filter((g) => g.stay_id === s.id).length;
                return (
                  <article key={s.id} className={`card fs-stay${s.status === "dropped" ? " is-dropped" : ""}`}>
                    <div className="card-head">
                      <b className="fs-stay-name">{s.name}</b>
                      <span className={`pill ${statusCls(s.status)}`}>{STAY_STATUS[s.status]}</span>
                      <span className="spacer" />
                      {s.link && <a className="btn btn-ghost btn-icon btn-sm" href={s.link} target="_blank" rel="noreferrer" title="Open listing"><ExternalLink size={14} /></a>}
                      <button className="btn btn-ghost btn-icon btn-sm" onClick={() => setEditing(s)} title="Edit"><Pencil size={14} /></button>
                      <button className="btn btn-ghost btn-icon btn-sm" onClick={() => remove(s)} title="Delete"><Trash2 size={14} /></button>
                    </div>
                    <div className="card-body stack fs-stay-body">
                      <div className="fs-stay-cost"><b className="mono">{s.price_per_night != null ? pkr(total) : "no price"}</b>
                        <span className="muted xs">{nights(s)} night{nights(s) === 1 ? "" : "s"}{s.price_per_night != null ? ` × ${pkr(s.price_per_night)}` : ""}{s.extra_cost ? ` + ${pkr(s.extra_cost)} fees` : ""}{per ? ` · ≈ ${pkr(per)} per person per night when full` : ""}</span>
                        <PaidLine agreed={s.price_per_night != null ? total : null} p={pay.paid.get(s.id)} />
                      </div>
                      <div className="sc-meta small">
                        <span>{s.check_in ? dayShort(s.check_in) : "?"} → {s.check_out ? dayShort(s.check_out) : "?"}</span>
                        <span>sleeps <b>{s.beds ?? "?"}</b>{s.bedrooms ? ` · ${s.bedrooms} bedrooms` : ""}</span>
                        <span>{here} assigned</span>
                        <span className={`pill ${PAY[s.paid_by].cls}`}>{s.paid_by === "sponsor" && s.sponsor ? `Sponsored by ${s.sponsor}` : PAY[s.paid_by].label}</span>
                      </div>
                      {s.address && <div className="small">{s.address}</div>}
                      {(s.host_name || s.host_phone || s.handled_by) && (
                        <div className="sc-meta small muted">
                          {s.host_name && <span>Host: <b>{s.host_name}</b></span>}
                          <PhoneLinks phone={s.host_phone} />
                          {s.handled_by && <span>handled by {s.handled_by}</span>}
                        </div>
                      )}
                      {s.deposit > 0 && <div className="muted xs">Deposit {pkr(s.deposit)} (refundable)</div>}
                      {s.notes && <p className="sc-notes small">{s.notes}</p>}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      <section className="card">
        <div className="card-head"><h2 className="card-title"><Users size={16} /> Who sleeps where</h2><span className="spacer" /><span className="muted xs">{guests.length} of {people.length} assigned</span></div>
        <div className="card-body">
          {people.length === 0 ? <p className="muted small">Nobody has asked for accommodation in their sign-up yet.</p> : (
            <div className="tbl-wrap">
              <table className="tbl">
                <thead><tr><th>Name</th><th>Nights</th><th>Coming from</th><th>Their note</th><th style={{ width: 220 }}>Place</th><th style={{ width: 140 }}>Room / bed</th></tr></thead>
                <tbody>
                  {people.sort((a, b) => nameOf(a).localeCompare(nameOf(b))).map((r) => {
                    const g = guests.find((x) => x.user_id === r.user_id);
                    const s = g && stays.find((x) => x.id === g.stay_id);
                    const outside = s && r.stay_from && r.stay_to && ((s.check_in && r.stay_from < s.check_in) || (s.check_out && r.stay_to > s.check_out));
                    return (
                      <tr key={r.user_id}>
                        <td><b>{nameOf(r)}</b>{!r.needs_accommodation && <div className="muted xs">didn’t ask in sign-up</div>}</td>
                        <td className="small" style={{ whiteSpace: "nowrap" }}>{r.stay_from && r.stay_to ? `${dayShort(r.stay_from)} → ${dayShort(r.stay_to)} · ${nightsBetween(r.stay_from, r.stay_to)}` : "—"}
                          {outside && <div><span className="pill pill-warn">outside the booking dates</span></div>}</td>
                        <td className="small">{r.coming_from ?? "—"}</td>
                        <td className="muted small">{r.accommodation_notes ?? ""}</td>
                        <td>
                          <select className="select" value={g?.stay_id ?? ""} onChange={(e) => assign(r.user_id, e.target.value)} aria-label={`Place for ${nameOf(r)}`}>
                            <option value="">Not assigned</option>
                            {stays.filter((x) => x.status !== "dropped" || x.id === g?.stay_id).map((x) => <option key={x.id} value={x.id}>{x.name}{x.status === "shortlist" ? " (shortlist)" : ""}</option>)}
                          </select>
                        </td>
                        <td><input className="input" disabled={!g} defaultValue={g?.room ?? ""} key={g?.room ?? ""} placeholder="e.g. Room 2" onBlur={(e) => g && e.target.value !== (g.room ?? "") && assign(r.user_id, g.stay_id, e.target.value || null)} aria-label="Room" /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {editing && (
        <RecordEditor title={editing.id ? "Edit place" : "Add a place"} value={editing} onCancel={() => setEditing(null)} onSave={save}
          hint={(d) => {
            const n = nightsBetween((d.check_in as string) || null, (d.check_out as string) || null);
            const total = n * (num(d.price_per_night) ?? 0) + (num(d.extra_cost) ?? 0);
            const beds = num(d.beds);
            return `${n} nights → ${pkr(total)}${beds && n ? ` · ≈ ${pkr(total / (beds * n))} per person per night when full` : ""}`;
          }}
          fields={[
            { k: "name", label: "Name", wide: true, placeholder: "e.g. 5-bed house, DHA Phase 6 (Airbnb)" },
            { k: "link", label: "Listing link", wide: true, placeholder: "https://www.airbnb.com/rooms/…" },
            { k: "status", label: "Status", type: "select", options: Object.entries(STAY_STATUS) },
            { k: "paid_by", label: "Who pays", type: "select", options: [["fund", "Event fund"], ["sponsor", "A sponsor"], ["self", "Everyone pays their own"]] },
            { k: "sponsor", label: "Sponsor", show: (d) => d.paid_by === "sponsor" },
            { k: "check_in", label: "Check-in", type: "date" },
            { k: "check_out", label: "Check-out", type: "date" },
            { k: "beds", label: "Sleeps (people)", type: "number" },
            { k: "bedrooms", label: "Bedrooms", type: "number" },
            { k: "price_per_night", label: "Price per night (Rs)", type: "number" },
            { k: "extra_cost", label: "Cleaning / service fees (Rs)", type: "number", zero: true },
            { k: "deposit", label: "Security deposit (Rs)", type: "number", zero: true },
            { k: "address", label: "Address / area", wide: true },
            { k: "host_name", label: "Host" },
            { k: "host_phone", label: "Host number" },
            { k: "handled_by", label: "Who on our side is dealing with it" },
            { k: "notes", label: "Notes", type: "textarea", wide: true, placeholder: "distance to GG Gaming Zone, check-in time, house rules, generator/UPS, parking…" },
          ]} />
      )}
    </>
  );
}

/* ------------------------------------------------------------------ contacts */

function ContactsView() {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [linked, setLinked] = useState<{ area: string; organisation: string | null; name: string | null; phone: string | null; handled_by: string | null; from: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Partial<Contact> | null>(null);
  const load = useCallback(async () => {
    const [c, m, s] = await Promise.all([
      supabase.from("contacts").select("*").order("area").order("organisation"),
      supabase.from("meals").select("title,vendor,contact_name,contact_phone,handled_by"),
      supabase.from("stays").select("name,host_name,host_phone,handled_by,status"),
    ]);
    if (c.error) return setError(c.error.message);
    setContacts(c.data as Contact[]);
    const out: typeof linked = [];
    const seen = new Set<string>();
    for (const x of (m.data ?? []) as any[]) {
      if (!x.contact_name && !x.contact_phone) continue;
      const key = `${x.vendor}|${x.contact_phone}`;
      if (seen.has(key)) { out.find((o) => `${o.organisation}|${o.phone}` === key)!.from += `, ${x.title}`; continue; }
      seen.add(key);
      out.push({ area: "food", organisation: x.vendor, name: x.contact_name, phone: x.contact_phone, handled_by: x.handled_by, from: `Meal: ${x.title}` });
    }
    for (const x of (s.data ?? []) as any[]) if ((x.host_name || x.host_phone) && x.status !== "dropped") out.push({ area: "stay", organisation: x.name, name: x.host_name, phone: x.host_phone, handled_by: x.handled_by, from: "Accommodation" });
    setLinked(out);
  }, []);
  useEffect(() => { load(); }, [load]);

  const save = async (d: Partial<Contact>) => {
    if (!d.organisation?.trim() && !d.name?.trim()) return setError("Add a name or an organisation.");
    const { id, ...row } = d as Contact;
    const { error } = id ? await supabase.from("contacts").update({ ...row, updated_at: new Date().toISOString() }).eq("id", id) : await supabase.from("contacts").insert(row);
    if (error) return setError(error.message);
    setError(null); setEditing(null); load();
  };
  const remove = async (c: Contact) => {
    if (!(await ask(`Delete ${c.name ?? c.organisation}?`))) return;
    const { error } = await supabase.from("contacts").delete().eq("id", c.id);
    if (error) setError(error.message); else load();
  };

  return (
    <>
      {error && <p className="error-text small" role="alert">{error}</p>}
      <section className="card">
        <div className="card-head">
          <h2 className="card-title"><BookUser size={16} /> Contacts</h2>
          <span className="spacer" />
          <button className="btn btn-sm btn-primary" onClick={() => setEditing({ area: "venue" })}><Plus size={14} /> Add contact</button>
        </div>
        <div className="card-body">
          <div className="tbl-wrap">
            <table className="tbl">
              <thead><tr><th>For</th><th>Organisation</th><th>Person</th><th>Number</th><th>Talks to them</th><th>Notes</th><th /></tr></thead>
              <tbody>
                {contacts.map((c) => (
                  <tr key={c.id}>
                    <td><span className="pill">{AREAS[c.area]}</span></td>
                    <td><b>{c.organisation ?? "—"}</b></td>
                    <td>{c.name ?? <span className="muted small">add the contact person</span>}{c.role && <div className="muted xs">{c.role}</div>}</td>
                    <td><PhoneLinks phone={c.phone} />{!c.phone && <span className="muted small">—</span>}</td>
                    <td className="small">{c.handled_by ?? "—"}</td>
                    <td className="muted small">{c.notes ?? ""}</td>
                    <td style={{ whiteSpace: "nowrap", textAlign: "right" }}>
                      <button className="btn btn-ghost btn-icon btn-sm" onClick={() => setEditing(c)} title="Edit"><Pencil size={14} /></button>
                      <button className="btn btn-ghost btn-icon btn-sm" onClick={() => remove(c)} title="Delete"><Trash2 size={14} /></button>
                    </td>
                  </tr>
                ))}
                {linked.map((c, i) => (
                  <tr key={`l${i}`} className="fs-linked">
                    <td><span className="pill">{AREAS[c.area as keyof typeof AREAS]}</span></td>
                    <td><b>{c.organisation ?? "—"}</b></td>
                    <td>{c.name ?? "—"}<div className="muted xs">from {c.from}</div></td>
                    <td><PhoneLinks phone={c.phone} /></td>
                    <td className="small">{c.handled_by ?? "—"}</td>
                    <td className="muted xs">edit it on the {c.area === "food" ? "Food" : "Accommodation"} page</td>
                    <td />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
      {editing && (
        <RecordEditor title={editing.id ? "Edit contact" : "Add a contact"} value={editing} onCancel={() => setEditing(null)} onSave={save}
          fields={[
            { k: "area", label: "For", type: "select", options: Object.entries(AREAS) },
            { k: "organisation", label: "Organisation", placeholder: "e.g. GG Gaming Zone" },
            { k: "name", label: "Contact person" },
            { k: "role", label: "Role", placeholder: "e.g. manager, owner" },
            { k: "phone", label: "Number", placeholder: "0300 1234567" },
            { k: "handled_by", label: "Who on our side talks to them" },
            { k: "notes", label: "Notes", type: "textarea", wide: true, placeholder: "what was agreed, best time to call…" },
          ]} />
      )}
    </>
  );
}

/* ------------------------------------------------------------------ shared */

function Sum({ label, value, sub, tone }: { label: string; value: string; sub: string; tone?: "ok" | "warn" }) {
  return (
    <div className={`card cs-sum${tone ? ` is-${tone}` : ""}`}>
      <span className="cs-sum-l">{label}</span>
      <span className="cs-sum-v mono">{value}</span>
      <span className="muted xs">{sub}</span>
    </div>
  );
}

type Field = {
  k: string; label: string; type?: "text" | "textarea" | "number" | "date" | "time" | "select";
  options?: [string, string][]; wide?: boolean; placeholder?: string;
  /** number field stored as 0 (not null) when left blank */
  zero?: boolean;
  show?: (d: Record<string, any>) => boolean;
};

/** A modal form for one record; empty fields save as null, numbers as numbers. */
function RecordEditor<T extends Record<string, any>>({ title, value, fields, onCancel, onSave, hint }: {
  title: string; value: Partial<T>; fields: Field[]; onCancel: () => void; onSave: (d: Partial<T>) => void; hint?: (d: Record<string, any>) => string;
}) {
  const [d, setD] = useState<Record<string, any>>(() => {
    const x: Record<string, any> = { ...value };
    for (const f of fields) {
      if (x[f.k] == null) x[f.k] = "";
      else if (f.type === "time") x[f.k] = String(x[f.k]).slice(0, 5);
      else x[f.k] = String(x[f.k]);
    }
    return x;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [onCancel]);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const out: Record<string, any> = value.id ? { id: value.id } : {};
    for (const f of fields) {
      const v = typeof d[f.k] === "string" ? d[f.k].trim() : d[f.k];
      if (f.show && !f.show(d)) { out[f.k] = null; continue; }
      out[f.k] = f.type === "number" ? (v === "" ? (f.zero ? 0 : null) : Number(v.replace(/,/g, ""))) : v === "" ? null : v;
    }
    onSave(out as Partial<T>);
  };
  return (
    <div className="sc-scrim" role="dialog" aria-modal="true" aria-label={title} onClick={onCancel}>
      <form className="card sc-editor" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <div className="card-head"><h2 className="card-title">{title}</h2><span className="spacer" /><button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={onCancel} aria-label="Close"><X size={16} /></button></div>
        <div className="card-body sc-form">
          {fields.filter((f) => !f.show || f.show(d)).map((f, i) => {
            const common = { value: d[f.k], onChange: (e: React.ChangeEvent<any>) => setD((x) => ({ ...x, [f.k]: e.target.value })), placeholder: f.placeholder, autoFocus: i === 0 };
            return (
              <label key={f.k} className={`field${f.wide ? " sc-wide" : ""}`}>{f.label}
                {f.type === "select" ? (
                  <select className="select" {...common}>{f.options!.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                ) : f.type === "textarea" ? (
                  <textarea className="input" rows={3} {...common} />
                ) : (
                  <input className={`input${f.type === "number" ? " mono" : ""}`} type={f.type === "number" ? "text" : f.type ?? "text"} inputMode={f.type === "number" ? "numeric" : undefined} {...common} />
                )}
              </label>
            );
          })}
          <div className="row sc-wide">
            {hint && <span className="muted small">{hint(d)}</span>}
            <span className="spacer" />
            <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>
            <button className="btn btn-primary">{value.id ? "Save" : "Add"}</button>
          </div>
        </div>
      </form>
    </div>
  );
}
