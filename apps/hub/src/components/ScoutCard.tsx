// Live → Before the event → Crowd scouting: the switch that opens and locks the Crowd Scouting Report
// (lib/scout.ts), which is also the fantasy league's price lock (migration 0085): locking it freezes the
// prices, and the price lock date locks it by itself. The date can be moved here. Then the link to share,
// and the totals so far: the crowd's team order, the top-rated players, where the crowd is split, and
// players vs crowd.

import { ClipboardList, Copy, Lock, Unlock } from "lucide-react";
import { useState } from "react";
import { lockWhen, setPriceLock, useFantasy } from "../lib/fantasy";
import { crowdRanking, crowdTeamOrder, mostSplit, playersVsCrowd, setScoutOpen, useScoutResults, useScoutState } from "../lib/scout";
import { useTeamsOrPlaceholders } from "../lib/series";
import { SITE_URL } from "../lib/site";

export function ScoutCard({ me }: { me: string | null }) {
  const st = useScoutState();
  const r = useScoutResults();
  const teams = useTeamsOrPlaceholders();
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const f = useFantasy();
  const [editLock, setEditLock] = useState<string | null>(null);
  const [lockMsg, setLockMsg] = useState<string | null>(null);
  const deadline = f?.prices_lock_at ?? null;
  const saveLock = () => editLock && setPriceLock(`${editLock}:00+05:00`).then((m) => { setLockMsg(m); setEditLock(null); setErr(null); }, (e) => setErr((e as Error).message));
  /** the deadline as a datetime-local value in Lahore time */
  const local = (iso: string) => new Date(new Date(iso).getTime() + 5 * 3600_000).toISOString().slice(0, 16);
  const link = `${SITE_URL}/scout`;
  const toggle = () => st && setScoutOpen(!st.open, me).then(() => setErr(null), (e) => setErr((e as Error).message));
  const top = r ? crowdRanking(r).slice(0, 5) : [];
  const order = r ? crowdTeamOrder(r) : [];
  const split = r ? mostSplit(r, 2) : [];
  const pvc = r ? playersVsCrowd(r, 2) : [];
  const name = (t: number) => teams[t]?.name ?? `Team ${t + 1}`;
  return (
    <div className="ov-card">
      <header><ClipboardList size={16} /> Crowd scouting</header>
      <p className="muted xs">Anyone signed in taps the players they know and rates each from 1 to 10 on Strategy, Economy, Army and Teamwork, for {st?.coins ?? 100} Indy Coins. The crowd's team order is each team's average. Only totals show.</p>
      <div className="row">
        <button className={`btn btn-sm toggle ${st?.open ? "btn-on" : ""}`} aria-pressed={!!st?.open} disabled={!st} onClick={toggle}>
          {st?.open ? <><Unlock size={14} /> Open: taking answers</> : <><Lock size={14} /> Locked</>}
        </button>
        <button className="btn btn-sm btn-ghost" onClick={() => navigator.clipboard.writeText(link).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}><Copy size={14} /> {copied ? "Copied" : "Copy link"}</button>
      </div>
      <p className="small">
        <b>{st?.open ? "Locks" : "Locked"}</b>{st?.open ? <> {deadline ? <>by itself {lockWhen(deadline)}, or when you lock it</> : "when you lock it (no date set)"}</> : null}. Locking also freezes the fantasy league's prices{f?.prices && !f.prices_live && f.priced_at ? <> (frozen {lockWhen(f.priced_at)})</> : null}.
        {editLock === null && <> <button className="btn btn-xs btn-ghost" onClick={() => setEditLock(local(deadline ?? new Date().toISOString()))}>Move the date</button></>}
      </p>
      {editLock !== null && (
        <div className="row">
          <input type="datetime-local" className="input" style={{ maxWidth: 220 }} value={editLock} onChange={(e) => setEditLock(e.target.value)} aria-label="Price lock, Lahore time" />
          <button className="btn btn-sm btn-primary" disabled={!editLock} onClick={saveLock}>Save</button>
          <button className="btn btn-sm btn-ghost" onClick={() => setEditLock(null)}>Cancel</button>
        </div>
      )}
      {lockMsg && <p className="small" role="status">{lockMsg}</p>}
      {err && <p className="error-text small" role="alert">{err}</p>}
      {r && (
        <>
          <p className="small"><b>{r.respondents}</b> answered{r.by_players ? ` (${r.by_players} players)` : ""}.</p>
          {order.length > 0 && <p className="small"><b>Crowd's order:</b> {order.map((t, i) => `${i + 1}. ${name(t.team)}`).join(" · ")}</p>}
          {top.length > 0
            ? <ol className="mvp-race">{top.map((p, i) => <li key={p.id}><b>{i + 1}. {p.name}</b> <span className="muted xs">{p.overall} · S {p.strategy} E {p.macro} A {p.micro} T {p.teamwork} · {p.n} rating{p.n === 1 ? "" : "s"}</span></li>)}</ol>
            : <p className="muted small">No player has {r.min} ratings yet.</p>}
          {split.length > 0 && <p className="small"><b>Most split:</b> {split.map((p) => `${p.name} (±${p.split})`).join(", ")}</p>}
          {pvc.length > 0 && <p className="small"><b>Players vs crowd:</b> {pvc.map(({ p, gap }) => `${p.name} ${gap > 0 ? "+" : ""}${gap.toFixed(1)}`).join(", ")}</p>}
        </>
      )}
    </div>
  );
}
