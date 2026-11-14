import { CircleCheck, Download, HandCoins, Pencil, Plus, RefreshCw, Trash2, X } from "lucide-react";
import { ask } from "../lib/confirm";
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase, type Auth } from "../lib/auth";
import { CountUp } from "../components/Motion";
import { displayName } from "../lib/auth";
import { loadAllRegistrations, type RegistrationRow } from "../lib/registration";
import { Expenses } from "./Expenses";

type Donation = {
  id: string;
  donor_name: string;
  amount: number;
  currency: string;
  rate_to_pkr: number | null;
  status: Status;
  received_on: string;  // the pledge date while pledged, the received date once received
  method: string | null;
  notes: string | null;
  source?: "manual" | "signup";
  user_id?: string | null;   // the signed-up person this counts towards (their ticket)
  is_anonymous?: boolean;
  /** name thanked in the break screen's ticker (received, not private) */
  on_stream?: boolean;
  created_at: string;
};

type Status = "pledged" | "received";
type Draft = { donor_name: string; amount: string; currency: string; status: Status; received_on: string; method: string; notes: string; user_id: string };

const COMMON = ["PKR", "USD", "GBP", "EUR", "AED", "SAR", "CAD", "AUD", "QAR", "KWD"];
const METHODS = ["Cash", "Bank transfer", "JazzCash", "Easypaisa", "Raast", "PayPal", "Other"];
const today = () => new Date().toISOString().slice(0, 10);
const emptyDraft = (): Draft => ({ donor_name: "", amount: "", currency: "PKR", status: "received", received_on: today(), method: "", notes: "", user_id: "" });

const pkr = (n: number) => `Rs ${Math.round(n).toLocaleString("en-PK")}`;
const money = (n: number, cur: string) => `${n.toLocaleString("en-GB", { minimumFractionDigits: 0, maximumFractionDigits: 2 })} ${cur}`;

/**
 * Live rates (open.er-api.com, free, no key, refreshed daily).
 * `rates[c]` = how many PKR one unit of currency c is worth.
 */
function useRates() {
  const [rates, setRates] = useState<Record<string, number> | null>(null);
  const [updated, setUpdated] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setError(null);
    try {
      const r = await fetch("https://open.er-api.com/v6/latest/PKR");
      const j = await r.json();
      if (j.result !== "success") throw new Error(j["error-type"] ?? "rates unavailable");
      const toPkr: Record<string, number> = {};
      for (const [c, perPkr] of Object.entries(j.rates as Record<string, number>)) toPkr[c] = 1 / perPkr;
      setRates(toPkr);
      setUpdated(j.time_last_update_utc);
    } catch (e: any) {
      setError(`Couldn’t load exchange rates (${e?.message ?? e}). Totals use the rate saved with each donation.`);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  return { rates, updated, error, reload: load };
}

export function Donations({ auth }: { auth: Auth }) {
  const [rows, setRows] = useState<Donation[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [editing, setEditing] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState<"all" | Status>("all");
  // Money in (donations) / Money out (Expenses.tsx); remembered per browser
  const [view, setView] = useState<"in" | "out">(() => { try { return localStorage.getItem("los6.fundView") === "out" ? "out" : "in"; } catch { return "in"; } });
  const pickView = (v: "in" | "out") => { setView(v); try { localStorage.setItem("los6.fundView", v); } catch { /* private mode */ } };
  const fx = useRates();
  const [people, setPeople] = useState<RegistrationRow[]>([]);
  useEffect(() => { loadAllRegistrations().then(setPeople).catch(() => {}); }, []);
  const nameOf = (id?: string | null) => {
    const r = id ? people.find((p) => p.user_id === id) : undefined;
    return r?.profile ? displayName(r.profile as any) : null;
  };

  const load = useCallback(async () => {
    const { data, error } = await supabase.from("donations").select("*").order("received_on", { ascending: false }).order("created_at", { ascending: false });
    if (error) setError(error.message);
    else setRows(data as Donation[]);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  /** PKR value now: live rate if we have it, else the rate saved on entry. */
  const inPkr = (d: Donation) => {
    if (d.currency === "PKR") return d.amount;
    const live = fx.rates?.[d.currency];
    return d.amount * (live ?? d.rate_to_pkr ?? 0);
  };

  const sum = (list: Donation[]) => list.reduce((a, d) => a + inPkr(d), 0);
  const received = rows.filter((d) => d.status !== "pledged");
  const pledged = rows.filter((d) => d.status === "pledged");
  const total = sum(received);
  const pledgedTotal = sum(pledged);
  const shown = filter === "all" ? rows : rows.filter((d) => (filter === "pledged" ? d.status === "pledged" : d.status !== "pledged"));
  const byCurrency = useMemo(() => {
    const m = new Map<string, { amount: number; count: number }>();
    for (const d of received) {
      const x = m.get(d.currency) ?? { amount: 0, count: 0 };
      x.amount += Number(d.amount);
      x.count++;
      m.set(d.currency, x);
    }
    return [...m.entries()].sort((a, b) => b[1].amount * (fx.rates?.[b[0]] ?? 1) - a[1].amount * (fx.rates?.[a[0]] ?? 1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, fx.rates]);
  const donors = new Set(received.map((d) => d.donor_name.trim().toLowerCase())).size;
  const currencies = useMemo(() => {
    const all = fx.rates ? Object.keys(fx.rates).sort() : [];
    return [...COMMON, ...all.filter((c) => !COMMON.includes(c))];
  }, [fx.rates]);

  const amountNum = Number(draft.amount.replace(/,/g, ""));
  const previewPkr = amountNum > 0 ? (draft.currency === "PKR" ? amountNum : amountNum * (fx.rates?.[draft.currency] ?? NaN)) : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.donor_name.trim() || !(amountNum > 0)) return setError("Enter the donor’s name and an amount.");
    setSaving(true);
    setError(null);
    const row = {
      donor_name: draft.donor_name.trim(),
      amount: amountNum,
      currency: draft.currency,
      rate_to_pkr: draft.currency === "PKR" ? 1 : fx.rates?.[draft.currency] ?? null,
      status: draft.status,
      received_on: draft.received_on,
      method: draft.method || null,
      notes: draft.notes.trim() || null,
      user_id: draft.user_id || null,
      updated_at: new Date().toISOString(),
    };
    const res = editing
      ? await supabase.from("donations").update(row).eq("id", editing)
      : await supabase.from("donations").insert({ ...row, created_by: auth.profile?.id ?? null });
    setSaving(false);
    if (res.error) return setError(res.error.message);
    setDraft(emptyDraft());
    setEditing(null);
    load();
  };

  const startEdit = (d: Donation) => {
    setEditing(d.id);
    setDraft({ donor_name: d.donor_name, amount: String(d.amount), currency: d.currency, status: d.status ?? "received", received_on: d.received_on, method: d.method ?? "", notes: d.notes ?? "", user_id: d.user_id ?? "" });
    scrollTo({ top: 0, behavior: "smooth" });
  };

  /** Pledge arrived: mark received today, at today's rate. */
  const markReceived = async (d: Donation) => {
    const { error } = await supabase
      .from("donations")
      .update({ status: "received", received_on: today(), rate_to_pkr: d.currency === "PKR" ? 1 : fx.rates?.[d.currency] ?? d.rate_to_pkr, updated_at: new Date().toISOString() })
      .eq("id", d.id);
    if (error) setError(error.message);
    else load();
  };

  const toggleStream = async (d: Donation) => {
    const { error } = await supabase.from("donations").update({ on_stream: d.on_stream === false }).eq("id", d.id);
    if (error) setError(error.message);
    else load();
  };
  const remove = async (d: Donation) => {
    if (!(await ask(`Delete ${d.donor_name}’s donation of ${money(d.amount, d.currency)}?`))) return;
    const { error } = await supabase.from("donations").delete().eq("id", d.id);
    if (error) setError(error.message);
    else load();
  };

  return (
    <>
      <div className="seg dn-tabs" role="tablist" aria-label="Event fund">
        <button role="tab" aria-selected={view === "in"} aria-pressed={view === "in"} onClick={() => pickView("in")}>Money in · donations</button>
        <button role="tab" aria-selected={view === "out"} aria-pressed={view === "out"} onClick={() => pickView("out")}>Money out · spending</button>
      </div>
      {view === "out" ? <Expenses auth={auth} moneyIn={received.map((d) => ({ date: d.received_on, pkr: inPkr(d) }))} pledged={pledgedTotal} /> : (<>
      <section className="card">
        <div className="card-head">
          <h2 className="card-title"><HandCoins size={16} /> Event fund</h2>
          <span className="spacer" />
          <button className="btn btn-sm" onClick={() => { load(); fx.reload(); }}><RefreshCw size={14} /> Refresh</button>
          <button className="btn btn-sm" disabled={!rows.length} onClick={() => downloadCsv(rows, inPkr)}><Download size={14} /> Export CSV</button>
        </div>
        <div className="card-body stack">
          <p className="muted small">Money collected to run LOS6: booking the gaming zone, seat charges and equipment. There is no prize pool.</p>
          <div className="dn-totals">
            <div className="dn-total">
              <span className="dn-total-label">Received</span>
              <span className="dn-total-n mono"><CountUp value={total} format={pkr} /></span>
              <span className="muted small">{received.length} donation{received.length === 1 ? "" : "s"} from {donors} donor{donors === 1 ? "" : "s"}{byCurrency.length > 1 ? ", converted to PKR at today’s rates" : ""}</span>
            </div>
            <div className="dn-total dn-total-side">
              <span className="dn-total-label">Pledged, still to come</span>
              <span className="dn-total-n dn-total-pledged mono"><CountUp value={pledgedTotal} format={pkr} /></span>
              <span className="muted small">{pledged.length} pledge{pledged.length === 1 ? "" : "s"}</span>
            </div>
            <div className="dn-total dn-total-side">
              <span className="dn-total-label">Total incl. pledges</span>
              <span className="dn-total-n dn-total-all mono"><CountUp value={total + pledgedTotal} format={pkr} /></span>
            </div>
          </div>
          {byCurrency.length > 0 && (
            <div className="dn-cur">
              {byCurrency.map(([c, x]) => (
                <div key={c} className="dn-cur-item">
                  <b className="mono">{money(x.amount, c)}</b>
                  <span className="muted xs">
                    {c !== "PKR" && fx.rates?.[c] ? `≈ ${pkr(x.amount * fx.rates[c])} · 1 ${c} = Rs ${fx.rates[c].toFixed(2)}` : `${x.count} donation${x.count === 1 ? "" : "s"}`}
                  </span>
                </div>
              ))}
            </div>
          )}
          <p className="muted xs">
            {fx.error ?? (fx.updated ? `Rates updated ${new Date(fx.updated).toLocaleString()}. ` : "Loading rates… ")}
            <a href="https://www.exchangerate-api.com" target="_blank" rel="noreferrer">Rates by Exchange Rate API</a>
          </p>
        </div>
      </section>

      <section className="card">
        <div className="card-head"><h2 className="card-title">{editing ? <><Pencil size={16} /> Edit donation</> : <><Plus size={16} /> Add a donation</>}</h2></div>
        <form className="card-body dn-form" onSubmit={submit}>
          <label className="field dn-donor">Donor
            <input className="input" value={draft.donor_name} onChange={(e) => setDraft({ ...draft, donor_name: e.target.value })} placeholder="Name (or “Anonymous”)" />
          </label>
          <label className="field dn-amount">Amount
            <input className="input mono" inputMode="decimal" value={draft.amount} onChange={(e) => setDraft({ ...draft, amount: e.target.value.replace(/[^\d.,]/g, "") })} placeholder="0" />
          </label>
          <label className="field dn-currency">Currency
            <select className="select" value={draft.currency} onChange={(e) => setDraft({ ...draft, currency: e.target.value })}>
              {currencies.map((c, i) => <option key={c} value={c}>{c}{i === COMMON.length - 1 ? "  ─" : ""}</option>)}
            </select>
          </label>
          <div className="field dn-status">Status
            <div className="seg" role="radiogroup" aria-label="Status">
              {(["received", "pledged"] as const).map((st) => (
                <button type="button" key={st} role="radio" aria-checked={draft.status === st} aria-pressed={draft.status === st} onClick={() => setDraft({ ...draft, status: st })}>
                  {st === "received" ? "Received" : "Pledged"}
                </button>
              ))}
            </div>
          </div>
          <label className="field">{draft.status === "pledged" ? "Pledged on" : "Received on"}
            <input className="input" type="date" value={draft.received_on} onChange={(e) => setDraft({ ...draft, received_on: e.target.value })} />
          </label>
          <label className="field">Counts towards
            <select className="select" value={draft.user_id} onChange={(e) => setDraft({ ...draft, user_id: e.target.value })}>
              <option value="">Nobody (general fund)</option>
              {people.map((p) => <option key={p.user_id} value={p.user_id}>{p.profile ? displayName(p.profile as any) : p.user_id.slice(0, 8)}</option>)}
            </select>
          </label>
          <label className="field">Method
            <select className="select" value={draft.method} onChange={(e) => setDraft({ ...draft, method: e.target.value })}>
              <option value="">—</option>
              {METHODS.map((m) => <option key={m}>{m}</option>)}
            </select>
          </label>
          <label className="field dn-notes">Notes
            <input className="input" value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} placeholder="e.g. towards the venue booking, sent via brother" />
          </label>
          <div className="dn-actions">
            {previewPkr != null && draft.currency !== "PKR" && (
              <span className="muted small">{Number.isFinite(previewPkr) ? `≈ ${pkr(previewPkr)} at today’s rate` : "No live rate for this currency"}</span>
            )}
            <span className="spacer" />
            {editing && <button type="button" className="btn btn-ghost" onClick={() => { setEditing(null); setDraft(emptyDraft()); }}><X size={15} /> Cancel</button>}
            <button className="btn btn-primary" disabled={saving}>{saving ? "Saving…" : editing ? "Save changes" : <><Plus size={15} /> Add donation</>}</button>
          </div>
          {error && <p className="error-text small dn-error" role="alert">{error}</p>}
        </form>
      </section>

      <section className="card">
        <div className="card-head">
          <h2 className="card-title">Donations</h2>
          <span className="spacer" />
          <div className="seg" role="group" aria-label="Show">
            <button aria-pressed={filter === "all"} onClick={() => setFilter("all")}>All ({rows.length})</button>
            <button aria-pressed={filter === "received"} onClick={() => setFilter("received")}>Received ({received.length})</button>
            <button aria-pressed={filter === "pledged"} onClick={() => setFilter("pledged")}>Pledged ({pledged.length})</button>
          </div>
        </div>
        <div className="card-body">
          {shown.length === 0 ? <p className="muted small">{rows.length ? "Nothing in this view." : "No donations logged yet."}</p> : (
            <div className="tbl-wrap">
              <table className="tbl dn-table">
                <thead>
                  <tr><th>Date</th><th>Status</th><th>Donor</th><th style={{ textAlign: "right" }}>Amount</th><th style={{ textAlign: "right" }}>In PKR (today)</th><th>Method</th><th>Notes</th><th></th></tr>
                </thead>
                <tbody>
                  {shown.map((d) => (
                    <tr key={d.id} className={`${editing === d.id ? "is-editing" : ""} ${d.status === "pledged" ? "is-pledged" : ""}`}>
                      <td className="small" style={{ whiteSpace: "nowrap" }}>{new Date(d.received_on + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</td>
                      <td>
                        <span className={`pill ${d.status === "pledged" ? "pill-warn" : "pill-ok"}`}>{d.status === "pledged" ? "Pledged" : "Received"}</span>
                      </td>
                      <td>
                        <b>{d.donor_name}</b>{d.user_id && nameOf(d.user_id) && nameOf(d.user_id) !== d.donor_name ? <span className="muted xs"> · for {nameOf(d.user_id)}</span> : null}
                        <div className="dn-tags">
                          {d.source === "signup" && <span className="pill dn-tag">from sign-up</span>}
                          {d.is_anonymous && <span className="pill dn-tag">keep private</span>}
                          {!d.is_anonymous && d.status === "received" && (
                            <button className={`pill dn-tag dn-stream${d.on_stream === false ? " is-off" : ""}`} onClick={() => toggleStream(d)}
                              title="Names (never amounts) of people who gave are thanked in the stream's break-screen ticker">
                              {d.on_stream === false ? "not thanked on stream" : "thanked on stream"}
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="mono" style={{ textAlign: "right", whiteSpace: "nowrap" }}>{money(Number(d.amount), d.currency)}</td>
                      <td className="mono" style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                        {pkr(inPkr(d))}
                        {d.currency !== "PKR" && d.rate_to_pkr && <div className="muted xs">entered at Rs {Number(d.rate_to_pkr).toFixed(2)}</div>}
                      </td>
                      <td className="small">{d.method ?? "—"}</td>
                      <td className="muted small">{d.notes ?? ""}</td>
                      <td style={{ whiteSpace: "nowrap", textAlign: "right" }}>
                        {d.status === "pledged" && (
                          <button className="btn btn-sm btn-on" onClick={() => markReceived(d)} title="Money arrived: mark received today, at today’s rate"><CircleCheck size={14} /> Mark received</button>
                        )}
                        <button className="btn btn-ghost btn-icon btn-sm" onClick={() => startEdit(d)} aria-label={`Edit ${d.donor_name}`}><Pencil size={15} /></button>
                        <button className="btn btn-ghost btn-icon btn-sm" onClick={() => remove(d)} aria-label={`Delete ${d.donor_name}`}><Trash2 size={15} /></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
      </>)}
    </>
  );
}

function downloadCsv(rows: Donation[], inPkr: (d: Donation) => number) {
  const head = ["Date", "Status", "Donor", "Amount", "Currency", "PKR (today)", "Rate when entered", "Method", "Notes"];
  const esc = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [head, ...rows.map((d) => [d.received_on, d.status ?? "received", d.donor_name, d.amount, d.currency, Math.round(inPkr(d)), d.rate_to_pkr ?? "", d.method ?? "", d.notes ?? ""])];
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["﻿" + lines.map((l) => l.map(esc).join(",")).join("\n")], { type: "text/csv;charset=utf-8" }));
  a.download = `los6-event-fund-${today()}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}
