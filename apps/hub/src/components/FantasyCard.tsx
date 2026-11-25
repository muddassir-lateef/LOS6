// Live → Graphics → Audience → Fantasy league (lib/fantasy.ts): open or close it (the first opening freezes the
// prices from the crowd's ratings), when it locks, how many entered, the most-picked players, the top 3, and
// paying the top 3 their Indy Coins at the end (before the coin race's final whistle). Both with Undo.

import { Lock, Trophy, Unlock, Users } from "lucide-react";
import { useState } from "react";
import { payFantasy, setFantasyOpen, useFantasy } from "../lib/fantasy";

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Karachi", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }) : "–");

export function FantasyCard() {
  const f = useFantasy();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<string>) => {
    setBusy(true);
    try { setMsg({ ok: true, text: await fn() }); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
    setBusy(false);
  };
  const most = f ? [...f.prices].sort((a, b) => b.owned - a.owned).filter((p) => p.owned).slice(0, 5) : [];
  return (
    <div className="ov-card">
      <header><Users size={16} /> Fantasy league</header>
      <p className="muted xs">Everyone picks 3 players from different teams within {f?.budget ?? 27} credits, one as captain (×2). Prices follow the crowd's ratings until the price lock, then freeze; a team pushed over the budget is flagged and scores nothing until fixed; a player scores their team's points × their price. Picks lock at the first match's start. {f?.entry_coins ?? 50} Indy Coins for entering; {f?.prizes.join("/") ?? "300/200/100"} for the top 3.</p>
      <div className="row">
        <button className={`btn btn-sm toggle ${f?.open ? "btn-on" : ""}`} aria-pressed={!!f?.open} disabled={!f || busy} onClick={() => f && run(() => setFantasyOpen(!f.open))}>
          {f?.open ? <><Unlock size={14} /> Open: taking teams</> : <><Lock size={14} /> Closed</>}
        </button>
        <a className="btn btn-sm btn-ghost" href="/fantasy">Open the page</a>
      </div>
      {f && (
        <>
          <p className="small"><b>{f.entries}</b> {f.entries === 1 ? "team" : "teams"} · {f.locked ? <b>locked</b> : <>locks {when(f.lock_at)}</>}{f.prices_live ? <> · prices move with Crowd scouting until {when(f.prices_lock_at)}</> : f.priced_at ? <> · prices frozen {when(f.priced_at)}</> : " · prices freeze when you open it"}{f.board.some((r) => r.over) ? <> · <b className="error-text">{f.board.filter((r) => r.over).length} over budget</b></> : null}</p>
          {most.length > 0 && <p className="small"><b>Most picked:</b> {most.map((p) => `${p.name} (${p.price} cr, ${p.owned})`).join(", ")}</p>}
          {f.board.length > 0 && <p className="small"><b>Top 3:</b> {f.board.slice(0, 3).map((r, i) => `${i + 1}. ${r.team_name ?? r.name} (${r.name}) ${r.points}`).join(" · ")}</p>}
          <div className="row">
            <button className="btn btn-sm" disabled={busy || !!f.paid_at || !f.board.length}
              onClick={() => confirm(`Pay the fantasy league's top 3 (${f.prizes.join("/")} Indy Coins)? Do it at the end, before the coin race's final whistle. You can undo it.`) && run(() => payFantasy())}>
              <Trophy size={14} /> {f.paid_at ? `Prizes paid ${when(f.paid_at)}` : "Pay the top 3"}
            </button>
          </div>
        </>
      )}
      {msg && <p className={`small ${msg.ok ? "" : "error-text"}`} role="status">{msg.text}</p>}
    </div>
  );
}
