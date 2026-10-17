import { Download, HandCoins, Pencil, Plus, RefreshCw, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase, type Auth } from "../lib/auth";

type Donation = {
  id: string;
  donor_name: string;
  amount: number;
  currency: string;
  rate_to_pkr: number | null;
  received_on: string;
  method: string | null;
  notes: string | null;
  created_at: string;
};

type Draft = { donor_name: string; amount: string; currency: string; received_on: string; method: string; notes: string };

const COMMON = ["PKR", "USD", "GBP", "EUR", "AED", "SAR", "CAD", "AUD", "QAR", "KWD"];
const METHODS = ["Cash", "Bank transfer", "JazzCash", "Easypaisa", "Raast", "PayPal", "Other"];
const today = () => new Date().toISOString().slice(0, 10);
const emptyDraft = (): Draft => ({ donor_name: "", amount: "", currency: "PKR", received_on: today(), method: "", notes: "" });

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
  const fx = useRates();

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

  const total = rows.reduce((a, d) => a + inPkr(d), 0);
  const byCurrency = useMemo(() => {
    const m = new Map<string, { amount: number; count: number }>();
    for (const d of rows) {
      const x = m.get(d.currency) ?? { amount: 0, count: 0 };
      x.amount += Number(d.amount);
      x.count++;
      m.set(d.currency, x);
    }
    return [...m.entries()].sort((a, b) => b[1].amount * (fx.rates?.[b[0]] ?? 1) - a[1].amount * (fx.rates?.[a[0]] ?? 1));
  }, [rows, fx.rates]);
  const donors = new Set(rows.map((d) => d.donor_name.trim().toLowerCase())).size;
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
      received_on: draft.received_on,
      method: draft.method || null,
      notes: draft.notes.trim() || null,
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
    setDraft({ donor_name: d.donor_name, amount: String(d.amount), currency: d.currency, received_on: d.received_on, method: d.method ?? "", notes: d.notes ?? "" });
    scrollTo({ top: 0, behavior: "smooth" });
  };

  const remove = async (d: Donation) => {
    if (!confirm(`Delete ${d.donor_name}’s donation of ${money(d.amount, d.currency)}?`)) return;
    const { error } = await supabase.from("donations").delete().eq("id", d.id);
    if (error) setError(error.message);
    else load();
  };

  return (
    <>
      <section className="card">
        <div className="card-head">
          <h2 className="card-title"><HandCoins size={16} /> Donations</h2>
          <span className="spacer" />
          <button className="btn btn-sm" onClick={() => { load(); fx.reload(); }}><RefreshCw size={14} /> Refresh</button>
          <button className="btn btn-sm" disabled={!rows.length} onClick={() => downloadCsv(rows, inPkr)}><Download size={14} /> Export CSV</button>
        </div>
        <div className="card-body stack">
          <div className="dn-total">
            <span className="dn-total-label">Total raised</span>
            <span className="dn-total-n mono">{pkr(total)}</span>
            <span className="muted small">{rows.length} donation{rows.length === 1 ? "" : "s"} from {donors} donor{donors === 1 ? "" : "s"}{byCurrency.length > 1 ? ", converted to PKR at today’s rates" : ""}</span>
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
          <label className="field">Received
            <input className="input" type="date" value={draft.received_on} onChange={(e) => setDraft({ ...draft, received_on: e.target.value })} />
          </label>
          <label className="field">Method
            <select className="select" value={draft.method} onChange={(e) => setDraft({ ...draft, method: e.target.value })}>
              <option value="">—</option>
              {METHODS.map((m) => <option key={m}>{m}</option>)}
            </select>
          </label>
          <label className="field dn-notes">Notes
            <input className="input" value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} placeholder="e.g. for the prize pool, sent via brother" />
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
        <div className="card-head"><h2 className="card-title">All donations</h2></div>
        <div className="card-body">
          {rows.length === 0 ? <p className="muted small">No donations logged yet.</p> : (
            <div className="tbl-wrap">
              <table className="tbl dn-table">
                <thead>
                  <tr><th>Date</th><th>Donor</th><th style={{ textAlign: "right" }}>Amount</th><th style={{ textAlign: "right" }}>In PKR (today)</th><th>Method</th><th>Notes</th><th></th></tr>
                </thead>
                <tbody>
                  {rows.map((d) => (
                    <tr key={d.id} className={editing === d.id ? "is-editing" : ""}>
                      <td className="small" style={{ whiteSpace: "nowrap" }}>{new Date(d.received_on + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</td>
                      <td><b>{d.donor_name}</b></td>
                      <td className="mono" style={{ textAlign: "right", whiteSpace: "nowrap" }}>{money(Number(d.amount), d.currency)}</td>
                      <td className="mono" style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                        {pkr(inPkr(d))}
                        {d.currency !== "PKR" && d.rate_to_pkr && <div className="muted xs">entered at Rs {Number(d.rate_to_pkr).toFixed(2)}</div>}
                      </td>
                      <td className="small">{d.method ?? "—"}</td>
                      <td className="muted small">{d.notes ?? ""}</td>
                      <td style={{ whiteSpace: "nowrap", textAlign: "right" }}>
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
    </>
  );
}

function downloadCsv(rows: Donation[], inPkr: (d: Donation) => number) {
  const head = ["Date", "Donor", "Amount", "Currency", "PKR (today)", "Rate when entered", "Method", "Notes"];
  const esc = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [head, ...rows.map((d) => [d.received_on, d.donor_name, d.amount, d.currency, Math.round(inPkr(d)), d.rate_to_pkr ?? "", d.method ?? "", d.notes ?? ""])];
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["﻿" + lines.map((l) => l.map(esc).join(",")).join("\n")], { type: "text/csv;charset=utf-8" }));
  a.download = `los6-donations-${today()}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}
