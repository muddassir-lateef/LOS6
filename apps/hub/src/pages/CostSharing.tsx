// Event fund → Cost sharing. The budget (food, beds, gaming zone, misc) is split
// fairly between everyone signed up, each line by its own rule; payments linked to
// a person go to their ticket first, anything above it lands in the extras pool,
// and the pool pays for the free passes admins hand out.

import { Download, Gift, Plus, Trash2, Users } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { displayName, supabase, type Auth } from "../lib/auth";
import { loadAllRegistrations, type RegistrationRow } from "../lib/registration";

export type FundDonation = { id: string; status: "pledged" | "received"; user_id?: string | null };
type Split = "everyone" | "players" | "days" | "nights";
type Line = { id: string; label: string; amount: number; split: Split; position: number };
type Pass = { user_id: string; note: string | null; created_at: string };

const SPLITS: { v: Split; label: string; hint: string }[] = [
  { v: "everyone", label: "Everyone equally", hint: "same share for every attendee" },
  { v: "players", label: "Players only", hint: "split between players" },
  { v: "days", label: "By days attending", hint: "e.g. food: 4 days costs twice 2 days" },
  { v: "nights", label: "By nights staying", hint: "beds: only people who need accommodation" },
];

const pkr = (n: number) => `Rs ${Math.round(n).toLocaleString("en-PK")}`;
const nightsOf = (r: RegistrationRow) =>
  r.needs_accommodation && r.stay_from && r.stay_to ? Math.max(0, Math.round((+new Date(r.stay_to) - +new Date(r.stay_from)) / 864e5)) : 0;

type Person = {
  r: RegistrationRow; name: string; player: boolean; days: number; nights: number;
  share: number; paid: number; received: number; pledged: number; toTicket: number; extra: number; owes: number;
  pass: boolean; covered: number; due: number;
};

export function CostSharing<D extends FundDonation>({ auth, donations, inPkr }: { auth: Auth; donations: D[]; inPkr: (d: D) => number }) {
  const [regs, setRegs] = useState<RegistrationRow[]>([]);
  const [lines, setLines] = useState<Line[]>([]);
  const [passes, setPasses] = useState<Pass[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "owes" | "paid" | "pass">("all");

  const load = useCallback(async () => {
    try {
      const [rs, b, p] = await Promise.all([
        loadAllRegistrations(),
        supabase.from("fund_budget").select("*").order("position").order("created_at"),
        supabase.from("fund_passes").select("*").order("created_at"),
      ]);
      if (b.error) throw new Error(b.error.message);
      if (p.error) throw new Error(p.error.message);
      setRegs(rs);
      setLines((b.data as Line[]).map((l) => ({ ...l, amount: Number(l.amount) })));
      setPasses(p.data as Pass[]);
      setError(null);
    } catch (e: any) {
      setError(e.message);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const run = async (q: PromiseLike<{ error: { message: string } | null }>) => {
    const { error } = await q;
    if (error) setError(error.message);
    else load();
  };
  const saveLine = (id: string, patch: Partial<Line>) => {
    setLines((ls) => ls.map((l) => (l.id === id ? { ...l, ...patch } : l)));
    run(supabase.from("fund_budget").update(patch).eq("id", id));
  };
  const addLine = () => run(supabase.from("fund_budget").insert({ label: "New cost", amount: 0, split: "everyone", position: lines.length + 1 }));
  const removeLine = (l: Line) => confirm(`Remove “${l.label}”?`) && run(supabase.from("fund_budget").delete().eq("id", l.id));
  const togglePass = (p: Person) =>
    p.pass
      ? run(supabase.from("fund_passes").delete().eq("user_id", p.r.user_id))
      : run(supabase.from("fund_passes").insert({ user_id: p.r.user_id, created_by: auth.profile?.id ?? null }));

  const calc = useMemo(() => {
    const ids = new Set(regs.map((r) => r.user_id));
    const base = regs.map((r) => ({
      r, name: r.profile ? displayName(r.profile as any) : "Unknown", player: r.attend_as === "player",
      days: r.days?.length ?? 0, nights: nightsOf(r),
    }));
    const weight = (p: (typeof base)[number], s: Split) => (s === "everyone" ? 1 : s === "players" ? (p.player ? 1 : 0) : s === "days" ? p.days : p.nights);
    const shares = new Map(base.map((p) => [p.r.user_id, 0]));
    const unallocated: Line[] = [];
    for (const l of lines) {
      const total = base.reduce((a, p) => a + weight(p, l.split), 0);
      if (!l.amount) continue;
      if (!total) { unallocated.push(l); continue; }
      for (const p of base) shares.set(p.r.user_id, shares.get(p.r.user_id)! + (l.amount * weight(p, l.split)) / total);
    }
    const paidBy = new Map<string, number>(), pledgedBy = new Map<string, number>();
    let outside = 0;
    for (const d of donations) {
      const v = inPkr(d);
      if (d.user_id && ids.has(d.user_id)) {
        const m = d.status === "received" ? paidBy : pledgedBy;
        m.set(d.user_id, (m.get(d.user_id) ?? 0) + v);
      } else outside += v; // pledged or received: both count as committed
    }
    const passOrder = new Map(passes.map((p, i) => [p.user_id, i]));
    let people: Person[] = base.map((p) => {
      const share = shares.get(p.r.user_id)!;
      const received = paidBy.get(p.r.user_id) ?? 0;
      const pledged = pledgedBy.get(p.r.user_id) ?? 0;
      const paid = received + pledged; // pledges count as paid; "received" shows what's actually in
      const toTicket = Math.min(paid, share);
      return { ...p, share, paid, received, pledged, toTicket, extra: Math.max(0, paid - share), owes: Math.max(0, share - paid), pass: passOrder.has(p.r.user_id), covered: 0, due: 0 };
    });
    const extras = people.reduce((a, p) => a + p.extra, 0);
    const pool = extras + outside;
    // free passes are paid from the pool in the order they were given
    let left = pool;
    for (const p of [...people].filter((p) => p.pass).sort((a, b) => passOrder.get(a.r.user_id)! - passOrder.get(b.r.user_id)!)) {
      p.covered = Math.min(p.owes, left);
      left -= p.covered;
    }
    people = people.map((p) => ({ ...p, due: p.owes - p.covered }));
    const budget = lines.reduce((a, l) => a + l.amount, 0);
    const avgShare = people.length ? budget / people.length : 0;
    return {
      people, budget, avgShare, extras, outside, pool, usedForPasses: pool - left, poolLeft: left, unallocated,
      collected: people.reduce((a, p) => a + p.toTicket, 0),
      due: people.reduce((a, p) => a + p.due, 0),
      short: people.filter((p) => p.pass && p.due > 0.5).reduce((a, p) => a + p.due, 0),
    };
  }, [regs, lines, passes, donations, inPkr]);

  const shown = calc.people
    .filter((p) => filter === "all" || (filter === "owes" ? p.due > 0.5 : filter === "paid" ? p.due <= 0.5 && !p.pass : p.pass))
    .sort((a, b) => b.due - a.due || a.name.localeCompare(b.name));
  const morePasses = calc.avgShare > 0 ? Math.floor(calc.poolLeft / calc.avgShare) : 0;

  return (
    <>
      {error && <p className="error-text small" role="alert">{error}</p>}
      <section className="card">
        <div className="card-head"><h2 className="card-title"><Users size={16} /> Budget</h2><span className="spacer" /><span className="muted small">{calc.people.length} people signed up</span></div>
        <div className="card-body stack">
          <div className="tbl-wrap">
            <table className="tbl cs-budget">
              <thead><tr><th>Cost</th><th style={{ width: 160 }}>Total (PKR)</th><th style={{ width: 220 }}>Split</th><th style={{ width: 120, textAlign: "right" }}>Per person</th><th /></tr></thead>
              <tbody>
                {lines.map((l) => (
                  <BudgetRow key={l.id} line={l} people={calc.people} onSave={(p) => saveLine(l.id, p)} onRemove={() => removeLine(l)} />
                ))}
              </tbody>
              <tfoot><tr><td><b>Total</b></td><td className="mono"><b>{pkr(calc.budget)}</b></td><td className="muted small">average ticket {pkr(calc.avgShare)}</td><td /><td /></tr></tfoot>
            </table>
          </div>
          <div className="row">
            <button className="btn btn-sm" onClick={addLine}><Plus size={14} /> Add cost</button>
            {calc.unallocated.map((l) => <span key={l.id} className="pill pill-warn">{l.label}: nobody matches “{SPLITS.find((s) => s.v === l.split)?.label}”</span>)}
          </div>
        </div>
      </section>

      <section className="cs-summary">
        <Sum label="Tickets paid or pledged" value={pkr(calc.collected)} sub={`of ${pkr(calc.budget)}`} />
        <Sum label="Still to collect" value={pkr(calc.due)} sub={`${calc.people.filter((p) => p.due > 0.5).length} people owe`} tone={calc.due > 0.5 ? "warn" : "ok"} />
        <Sum label="Extras pool" value={pkr(calc.pool)} sub={`${pkr(calc.extras)} extra paid or pledged · ${pkr(calc.outside)} from others`} />
        <Sum label="Free passes" value={pkr(calc.usedForPasses)} sub={`${calc.people.filter((p) => p.pass).length} passes${calc.short > 0.5 ? ` · short ${pkr(calc.short)}` : ""}`} tone={calc.short > 0.5 ? "warn" : undefined} />
        <Sum label="Pool left" value={pkr(calc.poolLeft)} sub={morePasses ? `enough for ~${morePasses} more free pass${morePasses === 1 ? "" : "es"}` : "no spare passes yet"} tone="ok" />
      </section>

      <section className="card">
        <div className="card-head">
          <h2 className="card-title"><Gift size={16} /> Who pays what</h2>
          <span className="spacer" />
          <div className="seg">
            {(["all", "owes", "paid", "pass"] as const).map((f) => <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>{f === "all" ? "All" : f === "owes" ? "Owes" : f === "paid" ? "Paid" : "Free passes"}</button>)}
          </div>
          <button className="btn btn-sm" onClick={() => exportCsv(calc.people)}><Download size={14} /> CSV</button>
        </div>
        <div className="card-body">
          <div className="tbl-wrap">
            <table className="tbl cs-people">
              <thead><tr><th>Name</th><th>As</th><th>Days</th><th>Nights</th><th className="num">Ticket</th><th className="num">Received</th><th className="num">Pledged</th><th className="num">Total</th><th className="num">To ticket</th><th className="num">Extra</th><th>Status</th><th /></tr></thead>
              <tbody>
                {shown.map((p) => (
                  <tr key={p.r.user_id}>
                    <td><b>{p.name}</b></td>
                    <td className="small">{p.player ? "Player" : "Spectator"}</td>
                    <td className="mono small">{p.days}</td>
                    <td className="mono small">{p.nights || "—"}</td>
                    <td className="num mono">{pkr(p.share)}</td>
                    <td className="num mono">{p.received ? pkr(p.received) : "—"}</td>
                    <td className="num mono">{p.pledged ? <span className="cs-pledged">{pkr(p.pledged)}</span> : "—"}</td>
                    <td className="num mono">{p.paid ? <b>{pkr(p.paid)}</b> : "—"}</td>
                    <td className="num mono">{p.toTicket ? pkr(p.toTicket) : "—"}</td>
                    <td className="num mono">{p.extra > 0.5 ? <span className="cs-extra">+{pkr(p.extra)}</span> : "—"}</td>
                    <td><Status p={p} /></td>
                    <td><button className={`btn btn-sm ${p.pass ? "btn-on" : "btn-ghost"}`} onClick={() => togglePass(p)} title={p.pass ? "Remove free pass" : "Give a free pass (paid from the extras pool)"}><Gift size={14} /> {p.pass ? "Free pass" : "Give pass"}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted xs" style={{ marginTop: 10 }}>
            Ticket = this person’s fair share of the budget. Payments linked to a person (sign-up pledges once received, or donations you link to them in the Ledger) pay their ticket first; anything above it goes to the extras pool, together with donations from people who aren’t attending. Free passes are paid from that pool, in the order they were given. Pledges count the same as payments here; the Received column shows what has actually come in.
          </p>
        </div>
      </section>
    </>
  );
}

function BudgetRow({ line, people, onSave, onRemove }: { line: Line; people: Person[]; onSave: (p: Partial<Line>) => void; onRemove: () => void }) {
  const [label, setLabel] = useState(line.label);
  const [amount, setAmount] = useState(String(line.amount || ""));
  useEffect(() => { setLabel(line.label); setAmount(String(line.amount || "")); }, [line.label, line.amount]);
  const n = people.filter((p) => (line.split === "everyone" ? true : line.split === "players" ? p.player : line.split === "days" ? p.days > 0 : p.nights > 0)).length;
  const weights = people.reduce((a, p) => a + (line.split === "days" ? p.days : line.split === "nights" ? p.nights : line.split === "players" ? (p.player ? 1 : 0) : 1), 0);
  const unit = line.split === "days" ? "per day" : line.split === "nights" ? "per night" : "each";
  return (
    <tr>
      <td><input className="input" value={label} onChange={(e) => setLabel(e.target.value)} onBlur={() => label.trim() && label !== line.label && onSave({ label: label.trim() })} aria-label="Cost" /></td>
      <td><input className="input mono" inputMode="numeric" value={amount} placeholder="0" onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} onBlur={() => Number(amount || 0) !== line.amount && onSave({ amount: Number(amount || 0) })} aria-label="Total" /></td>
      <td>
        <select className="select" value={line.split} onChange={(e) => onSave({ split: e.target.value as Split })} aria-label="Split" title={SPLITS.find((s) => s.v === line.split)?.hint}>
          {SPLITS.map((s) => <option key={s.v} value={s.v}>{s.label}</option>)}
        </select>
      </td>
      <td className="num mono small">{weights ? `${pkr(line.amount / weights)} ${unit}` : "—"}<div className="muted xs">{n} people</div></td>
      <td><button className="btn btn-ghost btn-icon btn-sm" onClick={onRemove} aria-label={`Remove ${line.label}`}><Trash2 size={14} /></button></td>
    </tr>
  );
}

function Sum({ label, value, sub, tone }: { label: string; value: string; sub: string; tone?: "ok" | "warn" }) {
  return (
    <div className={`card cs-sum${tone ? ` is-${tone}` : ""}`}>
      <span className="cs-sum-l">{label}</span>
      <span className="cs-sum-v mono">{value}</span>
      <span className="muted xs">{sub}</span>
    </div>
  );
}

function Status({ p }: { p: Person }) {
  const pledged = null;
  if (p.pass) return p.due > 0.5 ? <><span className="pill pill-warn">Free pass · pool short {pkr(p.due)}</span>{pledged}</> : <><span className="pill pill-accent">Free pass</span>{pledged}</>;
  if (p.share < 0.5) return <span className="muted small">—</span>;
  if (p.due <= 0.5) return <span className="pill pill-ok">Paid</span>;
  return <><span className="pill pill-live">Owes {pkr(p.due)}</span>{pledged}</>;
}

function exportCsv(people: Person[]) {
  const head = ["Name", "As", "Days", "Nights", "Ticket", "Received", "Pledged", "Total paid/pledged", "To ticket", "Extra", "Free pass", "Covered by pool", "Still owes", "WhatsApp"];
  const rows = people.map((p) => [p.name, p.player ? "Player" : "Spectator", p.days, p.nights, Math.round(p.share), Math.round(p.received), Math.round(p.pledged), Math.round(p.paid), Math.round(p.toTicket), Math.round(p.extra), p.pass ? "yes" : "", Math.round(p.covered), Math.round(p.due), p.r.phone ?? ""]);
  const esc = (v: unknown) => { const s = v == null ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["﻿" + [head, ...rows].map((r) => r.map(esc).join(",")).join("\n")], { type: "text/csv;charset=utf-8" }));
  a.download = `los6-cost-sharing-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}
