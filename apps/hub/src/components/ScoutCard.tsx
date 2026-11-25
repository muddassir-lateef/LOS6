// Live → Graphics → Audience → Crowd scouting: the switch that opens and locks the Crowd Scouting
// Report (lib/scout.ts), the link to share, and the totals so far: the crowd's team order, the
// top-rated players, where the crowd is split, and players vs crowd.

import { ClipboardList, Copy, Lock, Unlock } from "lucide-react";
import { useState } from "react";
import { crowdRanking, crowdTeamOrder, mostSplit, playersVsCrowd, setScoutOpen, tierLetter, useScoutResults, useScoutState } from "../lib/scout";
import { useTeamsOrPlaceholders } from "../lib/series";
import { SITE_URL } from "../lib/site";

export function ScoutCard({ me }: { me: string | null }) {
  const st = useScoutState();
  const r = useScoutResults();
  const teams = useTeamsOrPlaceholders();
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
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
      <p className="muted xs">Anyone signed in rates the players (Strategy, Macro, Micro, Teamwork), puts them in tiers and ranks the teams, for {st?.coins ?? 100} Indy Coins. Only totals show, a player's from {st?.min_ratings ?? 5} ratings.</p>
      <div className="row">
        <button className={`btn btn-sm toggle ${st?.open ? "btn-on" : ""}`} aria-pressed={!!st?.open} disabled={!st} onClick={toggle}>
          {st?.open ? <><Unlock size={14} /> Open: taking answers</> : <><Lock size={14} /> Locked</>}
        </button>
        <button className="btn btn-sm btn-ghost" onClick={() => navigator.clipboard.writeText(link).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}><Copy size={14} /> {copied ? "Copied" : "Copy link"}</button>
      </div>
      {err && <p className="error-text small" role="alert">{err}</p>}
      {r && (
        <>
          <p className="small"><b>{r.respondents}</b> answered{r.by_players ? ` (${r.by_players} players)` : ""}.</p>
          {order.length > 0 && <p className="small"><b>Crowd's order:</b> {order.map((t, i) => `${i + 1}. ${name(t.team)}`).join(" · ")}</p>}
          {top.length > 0
            ? <ol className="mvp-race">{top.map((p, i) => <li key={p.id}><b>{i + 1}. {p.name}</b> <span className="muted xs">{p.overall} · S {p.strategy} M {p.macro} µ {p.micro} T {p.teamwork}{p.tier !== null ? ` · tier ${tierLetter(p.tier)}` : ""} · {p.n} ratings</span></li>)}</ol>
            : <p className="muted small">No player has {r.min} ratings yet.</p>}
          {split.length > 0 && <p className="small"><b>Most split:</b> {split.map((p) => `${p.name} (±${p.split})`).join(", ")}</p>}
          {pvc.length > 0 && <p className="small"><b>Players vs crowd:</b> {pvc.map(({ p, gap }) => `${p.name} ${gap > 0 ? "+" : ""}${gap.toFixed(1)}`).join(", ")}</p>}
        </>
      )}
    </div>
  );
}
