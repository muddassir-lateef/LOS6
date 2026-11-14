// Event fund → Money out:
//   · Spent & left: received vs spent vs still owed, per type vs budget, money in vs out over time
//   · one sheet of everything the fund pays for:
//       - bookings (a meal / stay from Food & stay, or a deal: venue, equipment hire…) with
//         Agreed · Paid · Left; their payments sit underneath (▸ to open, "+ Pay" to add one)
//       - one-off purchases (cables, printing…): a payment with nothing agreed behind it
//     Typed like a spreadsheet: Tab → next cell, Enter saves, click any cell to fix it; paste rows
//     from Sheets / Excel / WhatsApp into the bottom row. Agreed amounts and payments are stored
//     apart (one deal often has several payments), so paid / left are always added up, never typed.
// The admin Copilot can read all of this and add / edit after Allow (lib/adminActions.ts).

import { ask } from "../lib/confirm";
import { AlertTriangle, ChevronRight, CircleCheck, Download, Plus, Receipt, Trash2 } from "lucide-react";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { displayName, supabase, type Auth } from "../lib/auth";
import {
  byCategory, cleanExpense, linkFields, linkOf, loadExpenses, nightlyFor, parseAmount, parseDate, TABLE, today, typeOf,
  type Booking, type BudgetLine, type Expense,
} from "../lib/expenses";

const pkr = (n: number) => `Rs ${Math.round(n).toLocaleString("en-PK")}`;
const short = (n: number) => (Math.abs(n) >= 1e5 ? `${+(n / 1e5).toFixed(1)}L` : Math.abs(n) >= 1e3 ? `${+(n / 1e3).toFixed(1)}k` : String(Math.round(n)));
const day = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" });
/** Amount as typed in a cell: 20,000 (commas are fine when editing; parseAmount drops them). */
const num = (n: number) => Number(n).toLocaleString("en-PK", { maximumFractionDigits: 2 });
const KIND = { meal: "Meal", stay: "Stay", deal: "Deal" } as const;

type NewRow = { what: string; vendor: string; paidBy: string; type: string; agreed: string; paid: string; date: string; notes: string };
type PayDraft = { bookingId: string; item: string; who: string; amount: string; date: string; notes: string };

export type MoneyIn = { date: string; pkr: number };

export function Expenses({ auth, moneyIn, pledged }: { auth: Auth; moneyIn: MoneyIn[]; pledged: number }) {
  const me = displayName(auth.profile as any);
  const noRow = (): NewRow => ({ what: "", vendor: "", paidBy: "", type: "", agreed: "", paid: "", date: "", notes: "" });
  const [rows, setRows] = useState<Expense[]>([]);
  const [budget, setBudget] = useState<BudgetLine[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [draft, setDraft] = useState<NewRow>(noRow);
  const [payDraft, setPayDraft] = useState<PayDraft | null>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [type, setType] = useState<string | null>(null);
  const firstNew = useRef<HTMLInputElement>(null);
  const payAmount = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const r = await loadExpenses();
      setRows(r.rows);
      setBudget(r.budget);
      setBookings(r.bookings);
    } catch (e: any) {
      setError(e.message);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const received = moneyIn.reduce((t, d) => t + d.pkr, 0);
  const spent = rows.reduce((t, e) => t + e.amount, 0);
  const owed = bookings.reduce((t, b) => t + Math.max(b.left ?? 0, 0), 0);
  const cats = useMemo(() => byCategory(rows, budget, bookings), [rows, budget, bookings]);
  const types = useMemo(() => [...new Set([...budget.map((b) => b.label), ...rows.map((r) => r.category), ...bookings.map((b) => b.category)])], [budget, rows, bookings]);
  const bookingOf = (e: Expense) => { const l = linkOf(e); return l ? bookings.find((b) => b.id === l.id) : undefined; };
  const inType = (category: string) => !type || typeOf(category, budget) === type;
  const shownBookings = bookings.filter((b) => inType(b.category));
  const paymentsOf = (b: Booking) => rows.filter((e) => linkOf(e)?.id === b.id).sort((x, y) => x.spent_on.localeCompare(y.spent_on) || x.created_at.localeCompare(y.created_at));
  const payers = (b: Booking) => [...new Set(paymentsOf(b).map((e) => e.paid_by).filter(Boolean))].join(", ");
  const oneOffs = rows.filter((e) => !linkOf(e) && inType(e.category));

  const run = async (f: () => Promise<unknown>) => {
    setError(null);
    try { await f(); } catch (e: any) { setError(e.message); }
    await load();
  };
  const must = (r: { error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); };
  const toggle = (id: string, on?: boolean) => setOpen((s) => { const n = new Set(s); (on ?? !n.has(id)) ? n.add(id) : n.delete(id); return n; });

  // ------------------------------------------------------------ edits in place
  const savePayment = (e: Expense, col: "item" | "paid_by" | "amount" | "spent_on" | "notes" | "category", value: string) => run(async () => {
    if (col === "spent_on" && !value.trim()) return;
    must(await supabase.from("expenses").update({ ...cleanExpense({ [col]: value }, true), updated_at: new Date().toISOString() }).eq("id", e.id));
  });
  const removePayment = async (e: Expense) => {
    if (!(await ask(`Delete the payment “${e.item}” (${pkr(e.amount)})?`))) return;
    run(async () => must(await supabase.from("expenses").delete().eq("id", e.id)));
  };
  const saveBooking = (b: Booking, field: "title" | "who" | "agreed" | "notes" | "category", value: string) => run(async () => {
    const v = value.trim();
    let f: Record<string, unknown>;
    if (field === "agreed") {
      const n = v === "" ? null : parseAmount(v);
      if (n !== null && !(n >= 0)) throw new Error(`“${value}” isn't an amount.`);
      if (b.kind === "deal" && n === null) throw new Error("A deal needs an agreed amount (0 is fine).");
      f = b.kind === "stay" ? { price_per_night: n === null ? null : nightlyFor(n, b.nights ?? 0, b.fees ?? 0) } : { [b.kind === "meal" ? "cost" : "agreed"]: n };
    } else if (field === "who") f = { [b.kind === "stay" ? "host_name" : "vendor"]: v || null };
    else if (field === "title") { if (!v) throw new Error("Give it a name."); f = { title: v }; }
    else if (field === "category") f = { category: v || "Other" };
    else f = { notes: v || null };
    must(await supabase.from(TABLE[b.kind]).update({ ...f, updated_at: new Date().toISOString() }).eq("id", b.id));
  });
  const removeDeal = async (b: Booking) => {
    if (!(await ask(`Delete the deal “${b.title}”?${b.payments ? ` Its ${b.payments} payment${b.payments === 1 ? "" : "s"} stay, as one-off purchases.` : ""}`))) return;
    run(async () => must(await supabase.from("deals").delete().eq("id", b.id)));
  };

  // ------------------------------------------------------------ adding
  /** "+ Pay" on a booking: open it and start a payment row under it, amount = what's left. */
  const startPay = (b: Booking) => {
    toggle(b.id, true);
    setPayDraft({ bookingId: b.id, item: b.payments ? "Payment" : "Advance", who: me, amount: b.left && b.left > 0 ? String(b.left) : "", date: "", notes: "" });
    setTimeout(() => payAmount.current?.select(), 50);
  };
  const addPayment = () => run(async () => {
    if (!payDraft) return;
    const b = bookings.find((x) => x.id === payDraft.bookingId)!;
    const row = cleanExpense({ item: payDraft.item || "Payment", amount: payDraft.amount, paid_by: payDraft.who, spent_on: payDraft.date, notes: payDraft.notes, category: b.category });
    must(await supabase.from("expenses").insert({ ...row, ...linkFields(b), created_by: auth.profile?.id ?? null }));
    setPayDraft(null);
  });

  /** Bottom row: with an Agreed amount it's a new deal (plus a first payment if Paid is filled);
   *  with only Paid it's a one-off purchase. */
  const addNew = () => run(async () => {
    const what = draft.what.trim();
    if (!what) throw new Error("Say what it is, e.g. Venue booking or HDMI cables.");
    const category = draft.type.trim() || type || "Other";
    if (draft.agreed.trim()) {
      const agreed = parseAmount(draft.agreed);
      if (!(agreed >= 0)) throw new Error(`“${draft.agreed}” isn't an amount.`);
      const first = draft.paid.trim() ? cleanExpense({ item: "Advance", amount: draft.paid, spent_on: draft.date, paid_by: draft.paidBy.trim() || me, category, notes: draft.notes }) : null; // check before saving anything
      const r = await supabase.from("deals").insert({ title: what, vendor: draft.vendor.trim() || null, category, agreed, notes: draft.notes.trim() || null, created_by: auth.profile?.id ?? null }).select("id").single();
      must(r);
      if (first) must(await supabase.from("expenses").insert({ ...first, deal_id: r.data!.id, created_by: auth.profile?.id ?? null }));
    } else if (draft.paid.trim()) {
      const notes = [draft.vendor.trim() && `from ${draft.vendor.trim()}`, draft.notes.trim()].filter(Boolean).join(" · "); // a one-off has no vendor field
      const row = cleanExpense({ item: what, amount: draft.paid, category, paid_by: draft.paidBy.trim() || me, spent_on: draft.date, notes });
      must(await supabase.from("expenses").insert({ ...row, created_by: auth.profile?.id ?? null }));
    } else throw new Error("Fill in Agreed (a deal you'll pay over time) or Paid (something already bought), or both.");
    setDraft(noRow());
    setNote(null);
    firstNew.current?.focus();
  });

  /** Several lines pasted into the bottom row → one one-off purchase per line. */
  const paste = (ev: React.ClipboardEvent) => {
    const text = ev.clipboardData.getData("text/plain");
    if (!/[\t\n]/.test(text.trim())) return; // one value: a normal paste
    ev.preventDefault();
    const parsed = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map(parseLine);
    const good = parsed.filter((p): p is NonNullable<typeof p> => !!p);
    if (!good.length) return setError("Couldn't find an amount on any pasted line.");
    run(async () => {
      must(await supabase.from("expenses").insert(good.map(({ for: _, ...p }) => ({ ...p, category: p.category || type || "Other", paid_by: p.paid_by ?? me, spent_on: p.spent_on ?? today(), created_by: auth.profile?.id ?? null }))));
      const skipped = parsed.length - good.length;
      setNote(`Added ${good.length} purchase${good.length === 1 ? "" : "s"}${skipped ? ` · skipped ${skipped} line${skipped === 1 ? "" : "s"} without an amount (e.g. a header)` : ""}.`);
    });
  };

  /** Enter: on an "add" row saves it; elsewhere moves down a row in the same column. */
  const keys = (ev: React.KeyboardEvent<HTMLInputElement>, onNew?: () => void) => {
    if (ev.key === "Escape" && onNew === addPayment) return setPayDraft(null);
    if (ev.key !== "Enter") return;
    ev.preventDefault();
    if (onNew) return void onNew();
    const td = ev.currentTarget.closest("td")!;
    const next = td.parentElement?.nextElementSibling?.children[td.cellIndex]?.querySelector("input");
    if (next) next.focus(); else ev.currentTarget.blur();
  };

  /** A payment row: under its booking (indented, type comes from the booking) or a one-off purchase. */
  const paymentRow = (e: Expense, child: boolean) => (
    <tr key={e.id} className={child ? "ex-child" : ""}>
      <td className="ex-c-item"><div className="ex-what">{child && <span className="ex-indent" aria-hidden>↳</span>}<Cell value={e.item} label={`Item: ${e.item}`} onSave={(v) => savePayment(e, "item", v)} onKey={keys} /></div></td>
      <td className="ex-c-who" />
      <td className="ex-c-type">{child ? null : <Cell value={e.category} list="ex-types" label={`Type: ${e.item}`} onSave={(v) => savePayment(e, "category", v)} onKey={keys} />}</td>
      <td className="ex-c-amount" />
      <td className="ex-c-amount"><Cell value={num(e.amount)} label={`Paid: ${e.item}`} onSave={(v) => savePayment(e, "amount", v)} onKey={keys} /></td>
      <td className="ex-c-amount" />
      <td className="ex-c-who"><Cell value={e.paid_by ?? ""} placeholder="who paid" label={`Paid by: ${e.item}`} onSave={(v) => savePayment(e, "paid_by", v)} onKey={keys} /></td>
      <td className="ex-c-date"><Cell value={day(e.spent_on)} label={`Date: ${e.item}`} onSave={(v) => savePayment(e, "spent_on", v)} onKey={keys} /></td>
      <td className="ex-c-notes"><Cell value={e.notes ?? ""} placeholder="—" label={`Notes: ${e.item}`} onSave={(v) => savePayment(e, "notes", v)} onKey={keys} /></td>
      <td><button className="btn btn-ghost btn-icon btn-sm" onClick={() => removePayment(e)} aria-label={`Delete payment ${e.item}`}><Trash2 size={14} /></button></td>
    </tr>
  );

  return (
    <>
      <section className="card">
        <div className="card-head">
          <h2 className="card-title"><Receipt size={16} /> Spent & left</h2>
        </div>
        <div className="card-body stack">
          <div className="dn-totals">
            <div className="dn-total">
              <span className="dn-total-label">Spent</span>
              <span className="dn-total-n mono ex-spent-n">{pkr(spent)}</span>
              <span className="muted small">{rows.length} payment{rows.length === 1 ? "" : "s"}</span>
            </div>
            <div className="dn-total dn-total-side">
              <span className="dn-total-label">Still owed</span>
              <span className="dn-total-n mono">{pkr(owed)}</span>
              <span className="muted small">agreed, not paid yet</span>
            </div>
            <div className="dn-total dn-total-side">
              <span className="dn-total-label">Free after paying everything</span>
              <span className={`dn-total-n mono ${received - spent - owed < 0 ? "ex-neg" : ""}`}>{received - spent - owed < 0 && <AlertTriangle size={18} />} {pkr(received - spent - owed)}</span>
              <span className="muted small">{pledged > 0 ? `${pkr(received - spent - owed + pledged)} once pledges arrive` : "from money received"}</span>
            </div>
          </div>
          <FundBar received={received} pledged={pledged} spent={spent} owed={owed} />
          {cats.length > 0 && (
            <div>
              <h3 className="ex-h">By type: paid, agreed and budget {type && <button className="btn btn-sm btn-ghost" onClick={() => setType(null)}>Show all types</button>}</h3>
              <TypeBars cats={cats} active={type} onPick={(c) => setType(type === c ? null : c)} />
            </div>
          )}
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <h2 className="card-title">Everything the fund pays for{type ? ` · ${type}` : ""}</h2>
          <span className="spacer" />
          <button className="btn btn-sm btn-ghost" onClick={() => setOpen(open.size ? new Set() : new Set(shownBookings.filter((b) => b.payments).map((b) => b.id)))}>{open.size ? "Close all" : "Open all"}</button>
          <button className="btn btn-sm" disabled={!rows.length} onClick={() => downloadCsv(rows, bookingOf)}><Download size={14} /> Export CSV</button>
        </div>
        <div className="card-body stack">
          <p className="muted small">
            Meals and stays come from <b>Food & stay</b> (the same records). <b>+ Pay</b> records a payment under one; ▸ shows its payments.
            Add anything else in the bottom row: fill <b>Agreed</b> for a deal you’ll pay over time (venue, equipment hire), or just <b>Paid</b> for something already bought.
            Tab moves to the next cell, Enter saves; click any cell to fix it. You can paste rows from Sheets / Excel or WhatsApp lines like “HDMI cables 4500” into the bottom row, or tell Copilot “paid 50k to the venue”.
          </p>
          <datalist id="ex-types">{types.map((t) => <option key={t} value={t} />)}</datalist>
          <div className="tbl-wrap">
            <table className="tbl ex-grid">
              <thead>
                <tr><th className="ex-c-item">What</th><th className="ex-c-who" title="Restaurant, host or company the meal / stay / deal is with">Vendor</th><th className="ex-c-type">Type</th><th className="ex-c-amount">Agreed</th><th className="ex-c-amount">Paid</th><th className="ex-c-amount">Left</th><th className="ex-c-who" title="Who on our side paid">Paid by</th><th className="ex-c-date">Date</th><th className="ex-c-notes">Notes</th><th /></tr>
              </thead>
              <tbody>
                {shownBookings.map((b) => {
                  const isOpen = open.has(b.id);
                  const pays = isOpen ? paymentsOf(b) : [];
                  const last = b.payments ? paymentsOf(b).at(-1)?.spent_on : undefined;
                  return (
                    <Fragment key={b.kind + b.id}>
                      <tr className={`ex-bk${b.left != null && b.left <= 0 && b.paid > 0 ? " ex-settled" : ""}`}>
                        <td className="ex-c-item">
                          <div className="ex-what">
                            <button className={`btn btn-ghost btn-icon btn-sm ex-caret${isOpen ? " is-open" : ""}`} onClick={() => toggle(b.id)} aria-expanded={isOpen} aria-label={`${isOpen ? "Hide" : "Show"} payments for ${b.label}`}><ChevronRight size={14} /></button>
                            <span className="pill ex-kind">{KIND[b.kind]}</span>
                            {b.kind === "deal" ? <Cell value={b.title} label={`Deal: ${b.title}`} onSave={(v) => saveBooking(b, "title", v)} onKey={keys} /> : <span className="ex-static" title="Change it in Food & stay">{b.label}</span>}
                          </div>
                        </td>
                        <td className="ex-c-who"><Cell value={b.who ?? ""} placeholder="—" label={`Vendor: ${b.label}`} onSave={(v) => saveBooking(b, "who", v)} onKey={keys} /></td>
                        <td className="ex-c-type">{b.kind === "deal" ? <Cell value={b.category} list="ex-types" label={`Type: ${b.label}`} onSave={(v) => saveBooking(b, "category", v)} onKey={keys} /> : <span className="ex-static muted">{b.category}</span>}</td>
                        <td className="ex-c-amount">
                          {b.agreedEditable
                            ? <Cell value={b.agreed == null ? "" : num(b.agreed)} placeholder="set" label={`Agreed: ${b.label}`} title={b.kind === "stay" ? `Total for ${b.nights} night${b.nights === 1 ? "" : "s"}${b.fees ? ` incl. Rs ${b.fees.toLocaleString("en-PK")} fees` : ""}; sets the price per night in Food & stay` : undefined} onSave={(v) => saveBooking(b, "agreed", v)} onKey={keys} />
                            : <span className="ex-static mono" title="Set the check-in and check-out dates in Food & stay first">{b.agreed == null ? "no price" : pkr(b.agreed)}</span>}
                        </td>
                        <td className="ex-c-amount">
                          <button className="ex-static mono ex-paidbtn" onClick={() => toggle(b.id)} title={b.payments ? `${b.payments} payment${b.payments === 1 ? "" : "s"}: click to show` : "No payments yet"}>{b.paid ? pkr(b.paid) : "—"}</button>
                        </td>
                        <td className="ex-c-amount">
                          <span className="ex-static mono">
                            {b.left == null ? "—" : b.left > 0 ? pkr(b.left) : b.left < 0 ? <span className="ex-over"><AlertTriangle size={12} /> overpaid {pkr(-b.left)}</span> : b.paid > 0 ? <span className="ex-paid"><CircleCheck size={13} /> paid</span> : pkr(0)}
                          </span>
                        </td>
                        <td className="ex-c-who"><span className="ex-static muted small" title="Who has paid towards this">{payers(b)}</span></td>
                        <td className="ex-c-date"><span className="ex-static muted small">{last ? `last ${day(last)}` : ""}</span></td>
                        <td className="ex-c-notes"><Cell value={b.notes ?? ""} placeholder="Add a note" label={`Notes: ${b.label}`} onSave={(v) => saveBooking(b, "notes", v)} onKey={keys} /></td>
                        <td className="ex-actions">
                          <button className="btn btn-sm" onClick={() => startPay(b)} title="Record a payment for this"><Plus size={13} /> Pay</button>
                          {b.kind === "deal" && <button className="btn btn-ghost btn-icon btn-sm" onClick={() => removeDeal(b)} aria-label={`Delete deal ${b.title}`}><Trash2 size={14} /></button>}
                        </td>
                      </tr>
                      {pays.map((e) => paymentRow(e, true))}
                      {isOpen && !pays.length && payDraft?.bookingId !== b.id && (
                        <tr className="ex-child"><td colSpan={10} className="muted small ex-empty">No payments yet. <button className="btn btn-sm btn-ghost" onClick={() => startPay(b)}>+ Pay</button></td></tr>
                      )}
                      {isOpen && payDraft?.bookingId === b.id && (
                        <tr className="ex-child ex-new">
                          <td className="ex-c-item"><div className="ex-what"><span className="ex-indent" aria-hidden>↳</span><input className="ex-cell" value={payDraft.item} placeholder="Advance, balance…" aria-label={`New payment for ${b.label}: what`} onChange={(e) => setPayDraft({ ...payDraft, item: e.target.value })} onKeyDown={(e) => keys(e, addPayment)} /></div></td>
                          <td />
                          <td /><td />
                          <td className="ex-c-amount"><input ref={payAmount} className="ex-cell" value={payDraft.amount} placeholder="amount" aria-label="Amount paid" onChange={(e) => setPayDraft({ ...payDraft, amount: e.target.value })} onKeyDown={(e) => keys(e, addPayment)} /></td>
                          <td />
                          <td className="ex-c-who"><input className="ex-cell" value={payDraft.who} placeholder="Paid by" aria-label="Paid by" onChange={(e) => setPayDraft({ ...payDraft, who: e.target.value })} onKeyDown={(e) => keys(e, addPayment)} /></td>
                          <td className="ex-c-date"><input className="ex-cell" value={payDraft.date} placeholder="today" aria-label="Date paid" onChange={(e) => setPayDraft({ ...payDraft, date: e.target.value })} onKeyDown={(e) => keys(e, addPayment)} /></td>
                          <td className="ex-c-notes"><input className="ex-cell" value={payDraft.notes} placeholder="Optional" aria-label="Payment notes" onChange={(e) => setPayDraft({ ...payDraft, notes: e.target.value })} onKeyDown={(e) => keys(e, addPayment)} /></td>
                          <td className="ex-actions"><button className="btn btn-sm btn-primary" onClick={addPayment} disabled={!payDraft.amount.trim()}>Save</button><button className="btn btn-ghost btn-icon btn-sm" onClick={() => setPayDraft(null)} aria-label="Cancel"><span aria-hidden>×</span></button></td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
                {oneOffs.length > 0 && <tr className="ex-sub"><td colSpan={10}>One-off purchases</td></tr>}
                {oneOffs.map((e) => paymentRow(e, false))}
                <tr className="ex-new">
                  <td className="ex-c-item"><input ref={firstNew} className="ex-cell" value={draft.what} placeholder="New: venue booking, HDMI cables…" aria-label="New: what" onChange={(e) => setDraft({ ...draft, what: e.target.value })} onKeyDown={(e) => keys(e, addNew)} onPaste={paste} /></td>
                  <td className="ex-c-who"><input className="ex-cell" value={draft.vendor} placeholder="Shop / company" aria-label="New: vendor" onChange={(e) => setDraft({ ...draft, vendor: e.target.value })} onKeyDown={(e) => keys(e, addNew)} onPaste={paste} /></td>
                  <td className="ex-c-type"><input className="ex-cell" value={draft.type} list="ex-types" placeholder={type ?? "Type"} aria-label="New: type" onChange={(e) => setDraft({ ...draft, type: e.target.value })} onKeyDown={(e) => keys(e, addNew)} /></td>
                  <td className="ex-c-amount"><input className="ex-cell" value={draft.agreed} placeholder="if a deal" aria-label="New: agreed amount" onChange={(e) => setDraft({ ...draft, agreed: e.target.value })} onKeyDown={(e) => keys(e, addNew)} /></td>
                  <td className="ex-c-amount"><input className="ex-cell" value={draft.paid} placeholder="4.5k" aria-label="New: paid" onChange={(e) => setDraft({ ...draft, paid: e.target.value })} onKeyDown={(e) => keys(e, addNew)} /></td>
                  <td />
                  <td className="ex-c-who"><input className="ex-cell" value={draft.paidBy} placeholder={me || "Paid by"} aria-label="New: paid by" onChange={(e) => setDraft({ ...draft, paidBy: e.target.value })} onKeyDown={(e) => keys(e, addNew)} /></td>
                  <td className="ex-c-date"><input className="ex-cell" value={draft.date} placeholder="today" aria-label="New: date" onChange={(e) => setDraft({ ...draft, date: e.target.value })} onKeyDown={(e) => keys(e, addNew)} /></td>
                  <td className="ex-c-notes"><input className="ex-cell" value={draft.notes} placeholder="Optional" aria-label="New: notes" onChange={(e) => setDraft({ ...draft, notes: e.target.value })} onKeyDown={(e) => keys(e, addNew)} /></td>
                  <td><button className="btn btn-sm btn-primary" onClick={addNew} disabled={!draft.what.trim() || (!draft.agreed.trim() && !draft.paid.trim())}>Add</button></td>
                </tr>
              </tbody>
            </table>
          </div>
          {note && <p className="small ex-note" role="status">{note}</p>}
          {error && <p className="error-text small" role="alert">{error}</p>}
        </div>
      </section>

      <section className="card">
        <div className="card-head"><h2 className="card-title">Money in vs money out</h2></div>
        <div className="card-body"><Timeline moneyIn={moneyIn} rows={rows} /></div>
      </section>
    </>
  );
}

/** A spreadsheet cell: edit in place, saves on Enter / leaving it when the text changed. */
function Cell({ value, label, list, placeholder, title, onSave, onKey }: { value: string; label: string; list?: string; placeholder?: string; title?: string; onSave: (v: string) => void; onKey: (e: React.KeyboardEvent<HTMLInputElement>) => void }) {
  return (
    <input key={value} className="ex-cell" defaultValue={value} aria-label={label} list={list} placeholder={placeholder} title={title}
      onKeyDown={(e) => onKey(e)} onBlur={(e) => { if (e.target.value.trim() !== value.trim()) onSave(e.target.value); }} />
  );
}

/** One pasted line → payment fields. Tab-separated: the date-looking cell is the date, the first number the
 *  amount, the rest item, type, paid by, notes in order. Plain text: the last number is the amount. */
function parseLine(line: string) {
  if (line.includes("\t")) {
    const cells = line.split("\t").map((c) => c.trim());
    const di = cells.findIndex((c) => /[/-]|[a-z]{3}/i.test(c) && parseDate(c));
    const ai = cells.findIndex((c, i) => i !== di && parseAmount(c) > 0);
    if (ai < 0) return null;
    const [item, category, paid_by, ...notes] = cells.filter((c, i) => i !== di && i !== ai && c);
    if (!item) return null;
    return { item, amount: parseAmount(cells[ai]), category: category ?? "", paid_by: paid_by ?? null, notes: notes.join(" · ") || null, spent_on: di >= 0 ? parseDate(cells[di]) : null, for: "" };
  }
  const m = line.match(/^(.*?)[\s:–-]*((?:rs\.?\s*)?\d[\d,]*(?:\.\d+)?\s*(?:k|lakh|lac)?)\s*(?:rs|pkr)?\.?$/i);
  if (!m || !m[1].trim() || !(parseAmount(m[2]) > 0)) return null;
  return { item: m[1].trim(), amount: parseAmount(m[2]), category: "", paid_by: null, notes: null, spent_on: null, for: "" };
}

/** Money received, split into spent / still owed / free; pledges after it; any shortfall flagged. */
function FundBar({ received, pledged, spent, owed }: { received: number; pledged: number; spent: number; owed: number }) {
  const total = Math.max(received + pledged, spent + owed, 1);
  const sIn = Math.min(spent, received), oIn = Math.min(owed, received - sIn);
  const seg = [
    { k: "spent", label: "Spent", v: sIn },
    { k: "owed", label: "Owed (agreed, not paid)", v: oIn },
    { k: "over", label: "Short: more than received", v: Math.max(spent + owed - received, 0) },
    { k: "left", label: "Free", v: Math.max(received - spent - owed, 0) },
    { k: "pledged", label: "Pledged, still to come", v: pledged },
  ].filter((s) => s.v > 0);
  if (!seg.length) return <p className="muted small">Nothing received, spent or agreed yet.</p>;
  return (
    <div>
      <div className="ex-bar" role="img" aria-label={seg.map((s) => `${s.label} ${pkr(s.v)}`).join(", ")}>
        {seg.map((s) => <span key={s.k} className={`ex-seg ex-seg-${s.k}`} style={{ width: `${(s.v / total) * 100}%` }} title={`${s.label}: ${pkr(s.v)}`} />)}
      </div>
      <div className="ex-legend">
        {seg.map((s) => (
          <span key={s.k}>{s.k === "over" ? <AlertTriangle size={12} className="ex-warn-ic" /> : <i className={`ex-sw ex-seg-${s.k}`} />} {s.label} <b className="mono">{pkr(s.v)}</b></span>
        ))}
      </div>
    </div>
  );
}

function TypeBars({ cats, active, onPick }: { cats: ReturnType<typeof byCategory>; active: string | null; onPick: (c: string) => void }) {
  const max = Math.max(...cats.map((c) => Math.max(c.spent, c.agreed, c.budget ?? 0)), 1);
  return (
    <div className="ex-types">
      {cats.map((c) => {
        const over = c.budget != null && Math.max(c.spent, c.agreed) > c.budget;
        return (
          <button key={c.category} className={`ex-type${active === c.category ? " is-on" : ""}${over ? " is-over" : ""}`} onClick={() => onPick(c.category)}
            title={`${c.category}: ${pkr(c.spent)} paid · ${pkr(c.agreed)} agreed${c.budget ? ` · ${pkr(c.budget)} budget` : ""} · click to show only these`}>
            <span className="ex-type-name">{c.category}</span>
            <span className="ex-track">
              {c.agreed > 0 && <span className="ex-agreed" style={{ width: `${(c.agreed / max) * 100}%` }} />}
              <span className="ex-fill" style={{ width: `${(c.spent / max) * 100}%` }} />
              {c.budget != null && <span className="ex-budget" style={{ left: `${(c.budget / max) * 100}%` }} />}
            </span>
            <span className="ex-type-val small">
              {over && <AlertTriangle size={12} className="ex-warn-ic" />}
              <b className="mono">{pkr(c.spent)}</b>
              <span className="muted">
                {c.agreed > 0 ? ` of ${short(c.agreed)} agreed` : ""}
                {c.budget != null ? (over ? ` · over budget by ${short(Math.max(c.spent, c.agreed) - c.budget)}` : ` · budget ${short(c.budget)}`) : " · no budget"}
              </span>
            </span>
          </button>
        );
      })}
      <p className="muted xs ex-key"><i className="ex-sw ex-seg-spent" /> paid <i className="ex-sw ex-sw-agreed" /> agreed <i className="ex-sw ex-sw-budget" /> budget · click a type to show only it</p>
    </div>
  );
}

/** Cumulative money received vs spent, by day. */
function Timeline({ moneyIn, rows }: { moneyIn: MoneyIn[]; rows: Expense[] }) {
  const days = [...new Set([...moneyIn.map((d) => d.date), ...rows.map((r) => r.spent_on)])].sort();
  if (days.length < 2) return <p className="muted small">Shows up once there are entries on at least two different days.</p>;
  let a = 0, b = 0;
  const pts = days.map((d) => {
    a += moneyIn.filter((x) => x.date === d).reduce((t, x) => t + x.pkr, 0);
    b += rows.filter((x) => x.spent_on === d).reduce((t, x) => t + x.amount, 0);
    return { d, inn: a, out: b };
  });
  const W = 640, H = 190, L = 44, R = 92, T = 12, B = 24;
  const max = Math.max(a, b, 1);
  const x = (i: number) => L + (i / (pts.length - 1)) * (W - L - R);
  const y = (v: number) => T + (1 - v / max) * (H - T - B);
  const path = (k: "inn" | "out") => pts.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p[k]).toFixed(1)}`).join("");
  const step = (W - L - R) / (pts.length - 1);
  const last = pts[pts.length - 1];
  const close = Math.abs(y(last.inn) - y(last.out)) < 14;
  const [ly1, ly2] = close ? (last.inn >= last.out ? [y(last.inn) - 7, y(last.out) + 7] : [y(last.inn) + 7, y(last.out) - 7]) : [y(last.inn), y(last.out)];
  return (
    <figure className="ex-line">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Received ${pkr(last.inn)}, spent ${pkr(last.out)} by ${day(last.d)}`}>
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={L} x2={W - R} y1={y(max * f)} y2={y(max * f)} className="ex-grid-line" />
            <text x={L - 6} y={y(max * f) + 4} className="ex-ax" textAnchor="end">{short(max * f)}</text>
          </g>
        ))}
        <text x={L} y={H - 6} className="ex-ax">{day(pts[0].d)}</text>
        <text x={W - R} y={H - 6} className="ex-ax" textAnchor="end">{day(last.d)}</text>
        <path d={path("inn")} className="ex-l ex-l-in" />
        <path d={path("out")} className="ex-l ex-l-out" />
        <text x={W - R + 8} y={ly1 + 4} className="ex-lab">Received</text>
        <text x={W - R + 8} y={ly2 + 4} className="ex-lab">Spent</text>
        {pts.map((p, i) => (
          <g key={p.d} className="ex-hit">
            <rect x={x(i) - step / 2} y={T} width={step} height={H - T - B} />
            <line x1={x(i)} x2={x(i)} y1={T} y2={H - B} className="ex-cross" />
            <circle cx={x(i)} cy={y(p.inn)} r={4} className="ex-dot ex-dot-in" />
            <circle cx={x(i)} cy={y(p.out)} r={4} className="ex-dot ex-dot-out" />
            <title>{`${day(p.d)}\nReceived so far: ${pkr(p.inn)}\nSpent so far: ${pkr(p.out)}\nIn hand: ${pkr(p.inn - p.out)}`}</title>
          </g>
        ))}
      </svg>
      <figcaption className="ex-legend"><span><i className="ex-sw ex-seg-left" /> Received (total so far)</span><span><i className="ex-sw ex-seg-spent" /> Spent (total so far)</span></figcaption>
    </figure>
  );
}

function downloadCsv(rows: Expense[], bookingOf: (e: Expense) => Booking | undefined) {
  const esc = (v: unknown) => { const s = v == null ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const lines = [["Date", "Item", "For", "Type", "Amount (PKR)", "Paid by", "Notes"], ...rows.map((e) => [e.spent_on, e.item, bookingOf(e)?.label ?? "", e.category, e.amount, e.paid_by ?? "", e.notes ?? ""])];
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["﻿" + lines.map((l) => l.map(esc).join(",")).join("\n")], { type: "text/csv;charset=utf-8" }));
  a.download = `los6-payments-${today()}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}
