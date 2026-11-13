// Event fund → Expenses and bookings. Shared by the Expenses sheet (pages/Expenses.tsx),
// Food & stay (paid / left per meal and stay) and the admin Copilot (lib/adminActions.ts),
// so all three read amounts and balances the same way.
//
//   expenses  = payments out of the fund (PKR). One may point at what it pays for.
//   bookings  = things we agreed to pay for: a meal (meals.cost), a stay (nights × price
//               + fees, from Food & stay) or a deal (table `deals`: venue, equipment hire…).
//   paid / left are always worked out from the two; nothing is typed twice. The database
//   flips a meal / stay to "paid" once its payments cover it (migration 0043).

import { supabase } from "./auth";

export type Expense = {
  id: string;
  spent_on: string; // YYYY-MM-DD
  item: string;
  category: string;
  amount: number; // PKR
  paid_by: string | null;
  notes: string | null;
  created_at: string;
  meal_id: string | null;
  stay_id: string | null;
  deal_id: string | null;
};
export type BudgetLine = { id: string; label: string; amount: number };

export const today = () => new Date().toISOString().slice(0, 10);

/** "4,500" · "Rs 4500" · "4.5k" · "1.2 lakh" → 4500 / 4500 / 4500 / 120000. NaN if it isn't a number. */
export function parseAmount(v: unknown): number {
  const s = String(v ?? "").toLowerCase().replace(/rs\.?|pkr|,|\s/g, "");
  const m = s.match(/^(\d+(?:\.\d+)?)(k|lakh|lac|l|m)?$/);
  if (!m) return NaN;
  const mult = { k: 1e3, lakh: 1e5, lac: 1e5, l: 1e5, m: 1e6 }[m[2] as "k"] ?? 1;
  return Math.round(Number(m[1]) * mult * 100) / 100;
}

/** "2026-12-17" · "17/12/2026" · "17/12" · "17 Dec" → YYYY-MM-DD, or null. */
export function parseDate(v: unknown): string | null {
  const s = String(v ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const year = new Date().getFullYear();
  const dmy = s.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?$/);
  if (dmy) {
    const y = dmy[3] ? (dmy[3].length === 2 ? 2000 + Number(dmy[3]) : Number(dmy[3])) : year;
    return `${y}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  }
  // "17 Dec", "Dec 17 2026": needs a day number and a month name (else "nope" would read as 1 Jan)
  if (!/\b\d{1,2}\b/.test(s) || !/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i.test(s)) return null;
  const t = Date.parse(/\d{4}/.test(s) ? s : `${s} ${year}`);
  return Number.isFinite(t) ? new Date(t + 12 * 3600e3).toISOString().slice(0, 10) : null;
}

/** The budget line a category belongs to (case-insensitive, either name containing the other). */
export const lineFor = (category: string, budget: BudgetLine[]) => {
  const c = category.trim().toLowerCase();
  return budget.find((b) => b.label.toLowerCase() === c) ?? budget.find((b) => { const l = b.label.toLowerCase(); return c && (l.includes(c) || c.includes(l)); });
};
export const typeOf = (category: string, budget: BudgetLine[]) => lineFor(category, budget)?.label ?? (category.trim() || "Other");

/** Per type: spent, agreed (bookings) and budget, biggest first. */
export function byCategory(rows: Expense[], budget: BudgetLine[], bookings: Booking[] = []) {
  const m = new Map<string, { category: string; spent: number; agreed: number; count: number; budget: number | null }>();
  const get = (k: string) => m.get(k) ?? (m.set(k, { category: k, spent: 0, agreed: 0, count: 0, budget: null }), m.get(k)!);
  for (const b of budget) get(b.label).budget = Number(b.amount) || null;
  for (const e of rows) { const x = get(typeOf(e.category, budget)); x.spent += e.amount; x.count++; }
  for (const b of bookings) get(typeOf(b.category, budget)).agreed += b.agreed ?? 0;
  return [...m.values()].filter((x) => x.count || x.budget || x.agreed).sort((a, b) => b.spent - a.spent || b.agreed - a.agreed || (b.budget ?? 0) - (a.budget ?? 0));
}

export async function loadExpenses() {
  const [e, b, m, s, d] = await Promise.all([
    supabase.from("expenses").select("*").order("spent_on", { ascending: false }).order("created_at", { ascending: false }),
    supabase.from("fund_budget").select("id, label, amount").order("position"),
    supabase.from("meals").select("id, title, day, vendor, cost, status, paid_by, notes").order("day").order("at"),
    supabase.from("stays").select("id, name, host_name, status, paid_by, check_in, check_out, price_per_night, extra_cost, notes").order("check_in"),
    supabase.from("deals").select("*").order("created_at"),
  ]);
  for (const r of [e, b, m, s, d]) if (r.error) throw new Error(r.error.message);
  const rows = (e.data as Expense[]).map((x) => ({ ...x, amount: Number(x.amount) }));
  const budget = b.data as BudgetLine[];
  return { rows, budget, bookings: bookingsFrom(m.data as any[], s.data as any[], d.data as any[], rows, budget) };
}

/** Checks one new/changed row; returns the clean fields or throws a plain-words error. */
export function cleanExpense(a: Partial<Record<string, unknown>>, partial = false) {
  const out: Record<string, unknown> = {};
  if (a.item !== undefined || !partial) {
    const item = String(a.item ?? "").trim();
    if (!item) throw new Error("Say what it was for (the item).");
    out.item = item;
  }
  if (a.amount !== undefined || !partial) {
    const n = parseAmount(a.amount);
    if (!(n > 0)) throw new Error(`“${a.amount ?? ""}” isn't an amount. Use a number of rupees, e.g. 4500 or 4.5k.`);
    out.amount = n;
  }
  if (a.spent_on !== undefined && a.spent_on !== "") {
    const d = parseDate(a.spent_on);
    if (!d) throw new Error(`“${a.spent_on}” isn't a date. Use YYYY-MM-DD or 17/12.`);
    out.spent_on = d;
  }
  if (a.category !== undefined) out.category = String(a.category).trim() || "Other";
  if (a.paid_by !== undefined) out.paid_by = String(a.paid_by ?? "").trim() || null;
  if (a.notes !== undefined) out.notes = String(a.notes ?? "").trim() || null;
  return out;
}

// ---------------------------------------------------------------- bookings: agreed vs paid
export type BookingKind = "meal" | "stay" | "deal";
export type Booking = {
  kind: BookingKind; id: string;
  label: string; // unique; what the sheet's "For" column shows
  title: string; who: string | null; category: string;
  agreed: number | null; paid: number; left: number | null; payments: number;
  status: string | null; notes: string | null;
  /** agreed amount can be typed (a stay's total sets its nightly price: (total − fees) ÷ nights) */
  agreedEditable: boolean;
  /** stays: nights and fees, to turn a typed total back into a nightly price */
  nights?: number; fees?: number;
};
export const LINK_COL = { meal: "meal_id", stay: "stay_id", deal: "deal_id" } as const;
export const TABLE = { meal: "meals", stay: "stays", deal: "deals" } as const;
export const nightsBetween = (a: string | null, b: string | null) => (a && b ? Math.max(0, Math.round((+new Date(b) - +new Date(a)) / 864e5)) : 0);
/** A stay's agreed total → its nightly price (paisa kept, so nights × price adds back to the total). */
export const nightlyFor = (total: number, nights: number, fees: number) => {
  if (!(nights > 0)) throw new Error("Set the check-in and check-out dates (Food & stay) first, so the total can be split per night.");
  if (total < fees) throw new Error(`The total is less than the stay's fees (Rs ${fees.toLocaleString("en-PK")}).`);
  return Math.round(((total - fees) / nights) * 100) / 100;
};
export const stayTotal = (s: { check_in: string | null; check_out: string | null; price_per_night: number | null; extra_cost: number }) =>
  s.price_per_night == null ? null : Math.round(nightsBetween(s.check_in, s.check_out) * Number(s.price_per_night) + Number(s.extra_cost ?? 0)); // whole rupees: 3 × 43,333.33 = 130,000
const shortDay = (d: string | null) => (d ? new Date(d + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "no day");

/** Which booking an expense pays for, if any. */
export const linkOf = (e: Pick<Expense, "meal_id" | "stay_id" | "deal_id">): { kind: BookingKind; id: string } | null =>
  e.meal_id ? { kind: "meal", id: e.meal_id } : e.stay_id ? { kind: "stay", id: e.stay_id } : e.deal_id ? { kind: "deal", id: e.deal_id } : null;

/** The expense columns that point at a booking (all three, so switching clears the old link). */
export const linkFields = (b: Pick<Booking, "kind" | "id"> | null) => ({ meal_id: b?.kind === "meal" ? b.id : null, stay_id: b?.kind === "stay" ? b.id : null, deal_id: b?.kind === "deal" ? b.id : null });

/** Paid so far and number of payments, per linked meal / stay / deal id. */
export function paidById(rows: Pick<Expense, "amount" | "meal_id" | "stay_id" | "deal_id">[]) {
  const m = new Map<string, { paid: number; payments: number }>();
  for (const e of rows) {
    const l = linkOf(e);
    if (!l) continue;
    const x = m.get(l.id) ?? { paid: 0, payments: 0 };
    x.paid += Number(e.amount);
    x.payments++;
    m.set(l.id, x);
  }
  return m;
}

function bookingsFrom(meals: any[], stays: any[], deals: any[], rows: Expense[], budget: BudgetLine[]): Booking[] {
  const paid = paidById(rows);
  const p = (id: string) => paid.get(id) ?? { paid: 0, payments: 0 };
  const cat = (re: RegExp, fallback: string) => budget.find((b) => re.test(b.label))?.label ?? fallback;
  const out: Booking[] = [];
  for (const m of meals) {
    if (m.paid_by !== "fund" && !p(m.id).payments) continue; // sponsored / everyone pays their own
    const agreed = m.cost == null ? null : Number(m.cost);
    out.push({ kind: "meal", id: m.id, label: `${m.title} · ${shortDay(m.day)}`, title: m.title, who: m.vendor, category: cat(/food|meal/i, "Food"), agreed, ...p(m.id), left: agreed == null ? null : agreed - p(m.id).paid, status: m.status, notes: m.notes, agreedEditable: true });
  }
  for (const s of stays) {
    if ((s.status === "shortlist" || s.status === "dropped" || s.paid_by !== "fund") && !p(s.id).payments) continue;
    const agreed = stayTotal(s);
    out.push({ kind: "stay", id: s.id, label: /^stay\b/i.test(s.name) ? s.name : `Stay · ${s.name}`, title: s.name, who: s.host_name, category: cat(/bed|stay|accom/i, "Beds"), agreed, ...p(s.id), left: agreed == null ? null : agreed - p(s.id).paid, status: s.status, notes: s.notes, agreedEditable: nightsBetween(s.check_in, s.check_out) > 0, nights: nightsBetween(s.check_in, s.check_out), fees: Number(s.extra_cost ?? 0) });
  }
  for (const d of deals) {
    const agreed = Number(d.agreed);
    out.push({ kind: "deal", id: d.id, label: d.title, title: d.title, who: d.vendor, category: d.category, agreed, ...p(d.id), left: agreed - p(d.id).paid, status: null, notes: d.notes, agreedEditable: true });
  }
  const seen = new Map<string, number>(); // labels must be unique
  for (const b of out) {
    const k = b.label.toLowerCase();
    const n = seen.get(k) ?? 0;
    if (n) b.label = `${b.label} (${b.who || n + 1})`;
    seen.set(k, n + 1);
  }
  return out;
}

/** "For" text → the booking it names: exact label, else one unique partial match.
 *  null = left empty, undefined = doesn't match exactly one booking. */
export function findBooking(text: string, bookings: Booking[]): Booking | null | undefined {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  const exact = bookings.find((b) => b.label.toLowerCase() === t);
  if (exact) return exact;
  const part = bookings.filter((b) => b.label.toLowerCase().includes(t));
  return part.length === 1 ? part[0] : undefined;
}

/** For Food & stay: paid so far per meal / stay id. */
export async function loadPaid() {
  const r = await supabase.from("expenses").select("amount, meal_id, stay_id, deal_id");
  if (r.error) throw new Error(r.error.message);
  return paidById(r.data as any[]);
}
