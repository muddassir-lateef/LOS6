// /scout: the Crowd Scouting Report form (lib/scout.ts, migrations 0071/0073), for anyone signed in, on
// a phone first. One page: a card per player, by team. "I know them" opens one Overall slider (1-10),
// which sets all four skills at once; "Rate each skill" opens Strategy, Macro, Micro and Teamwork
// separately for whoever wants to. Skip anyone you don't know. Answers can be changed until the crew
// locks it; half-done answers are kept on this device until sent.

import { ArrowLeft, Check, ChevronDown, Lock, Send, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { Auth } from "../lib/auth";
import { useFace } from "../lib/faces";
import { usePublishedTeams } from "../lib/publishedTeams";
import { COINS_FROM, loadMyScout, SKILLS, submitScout, useScoutState, type Rating, type SubmitResult } from "../lib/scout";
import { TeamCrest } from "../lib/teamLogos";
import "./scout.css";

type Player = { id: string; name: string; photo: string | null; avatar: string | null; team: number; teamName: string; color: string };
const overallOf = (r: Rating) => Math.round(((r.strategy + r.macro + r.micro + r.teamwork) / 4) * 10) / 10;
const allSame = (r: Rating) => r.strategy === r.macro && r.macro === r.micro && r.micro === r.teamwork;

export function ScoutPage({ auth }: { auth: Auth }) {
  const me = auth.profile?.id ?? "";
  const teams = usePublishedTeams();
  const st = useScoutState();
  const key = `los6.scout3.${me}`;
  const [ratings, setRatings] = useState<Record<string, Rating> | null>(null);
  const [split, setSplit] = useState<string[]>([]); // players rated skill by skill
  const [sent, setSent] = useState<{ at: string | null; paid: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SubmitResult | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // what was sent before, unless there's a newer half-done copy on this device
  useEffect(() => {
    if (!me) return;
    loadMyScout(me).then((m) => {
      setSent({ at: m.submittedAt, paid: m.paid });
      let local: { ratings: Record<string, Rating>; at: number } | null = null;
      try { local = JSON.parse(localStorage.getItem(key) ?? "null"); } catch {}
      const r = local && (!m.submittedAt || local.at > Date.parse(m.submittedAt)) ? local.ratings : m.ratings;
      setRatings(r);
      setSplit(Object.entries(r).filter(([, x]) => !allSame(x)).map(([id]) => id));
    }, (e) => { setErr(e.message); setRatings({}); });
  }, [me]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (id: string, r: Rating | null) => setRatings((cur) => {
    const n = { ...(cur ?? {}) };
    if (r) n[id] = r; else delete n[id];
    try { localStorage.setItem(key, JSON.stringify({ ratings: n, at: Date.now() })); } catch {}
    setResult(null);
    return n;
  });

  const players: Player[] = useMemo(() => (teams ?? []).flatMap((t, i) => t.players.map((p) => ({ id: p.user_id, name: p.name, photo: p.photo ?? null, avatar: p.avatar, team: i, teamName: t.name, color: t.color }))), [teams]);
  const open = !!st?.open;
  const rated = Object.keys(ratings ?? {}).filter((id) => id !== me && players.some((p) => p.id === id)).length;

  const send = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await submitScout({ ratings: Object.fromEntries(Object.entries(ratings ?? {}).filter(([id]) => id !== me)) });
      setResult(r);
      try { localStorage.removeItem(key); } catch {}
      setSent({ at: new Date().toISOString(), paid: r.paid });
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  if (!teams || !ratings || !st) return <div className="sc"><p className="muted">Loading…</p></div>;
  if (!teams.length) return <div className="sc"><Back /><p className="card card-pad">The teams aren't out yet. Come back once they're published.</p></div>;
  const byTeam = [...new Set(players.map((p) => p.team))].map((t) => players.filter((p) => p.team === t));

  return (
    <div className="sc">
      <Back />
      <header className="sc-hero">
        <span className="sc-kicker">League of Shaheens VI</span>
        <h1>The Crowd Scouting Report</h1>
        <p>Rate the players you know from 1 to 10. Skip anyone you don't. The casters show what the crowd thinks, and later how it compares with what really happens. Only the totals are ever shown, never your own answers.</p>
        {open
          ? <p className="sc-coins">{sent?.paid ? <>You've earned your <b>{st.coins} Indy Coins</b>. You can still change your answers until it locks.</> : <>Rate at least {COINS_FROM} players for <b>{st.coins} Indy Coins</b>.</>}</p>
          : <p className="sc-locked"><Lock size={15} /> Locked: {sent?.at ? "your answers are in." : "answers aren't being taken right now."}</p>}
      </header>

      <fieldset className="sc-body" disabled={!open}>
        {byTeam.map((ps) => (
          <section key={ps[0].team} className="sc-team-sec">
            <h3 className="sc-team"><TeamCrest name={ps[0].teamName} size={22} />{ps[0].teamName}</h3>
            {ps.map((p) => (
              <PlayerCard key={p.id} p={p} self={p.id === me} r={ratings[p.id] ?? null} split={split.includes(p.id)}
                onRate={(r) => set(p.id, r)}
                onSplit={(on) => {
                  setSplit((s) => (on ? [...s, p.id] : s.filter((x) => x !== p.id)));
                  // back to one slider: every skill takes the overall
                  if (!on && ratings[p.id]) { const o = Math.round(overallOf(ratings[p.id])); set(p.id, { strategy: o, macro: o, micro: o, teamwork: o }); }
                }} />
            ))}
          </section>
        ))}
      </fieldset>

      {open && (
        <footer className="sc-foot">
          <div className="sc-foot-in">
            <span className="small">
              {err ? <span className="error-text">{err}</span>
                : result ? (result.coins ? <b className="sc-ok"><Check size={14} /> Sent: +{result.coins} Indy Coins</b> : result.needs === "players" ? <>Sent. Rate {COINS_FROM} players for the coins.</> : <b className="sc-ok"><Check size={14} /> Saved</b>)
                : <>{rated} rated{!sent?.paid && rated < COINS_FROM ? ` · ${COINS_FROM - rated} more for the coins` : ""}</>}
            </span>
            <button className="btn btn-primary" disabled={busy || !rated} onClick={send}><Send size={15} /> {sent?.at ? "Save changes" : "Send"}</button>
          </div>
        </footer>
      )}
    </div>
  );
}

function Back() {
  return <a className="sc-back" href="/"><ArrowLeft size={16} /> Back</a>;
}

function Face({ p, size = 48 }: { p: Player; size?: number }) {
  const url = useFace({ id: p.id, url: p.photo ?? p.avatar, name: p.name });
  return url ? <img className="sc-face" src={url} alt="" width={size} height={size} referrerPolicy="no-referrer" style={{ width: size, height: size, ["--c" as any]: p.color }} />
    : <span className="sc-face sc-ini" style={{ width: size, height: size, ["--c" as any]: p.color }}>{p.name.slice(0, 1).toUpperCase()}</span>;
}

function Slider({ label, hint, value, onChange, name }: { label: string; hint?: string; value: number; onChange: (v: number) => void; name: string }) {
  const v = Math.round(value);
  return (
    <label className="sc-slider" title={hint}>
      <span>{label}</span>
      <input type="range" min={1} max={10} step={1} value={v} aria-label={`${name}: ${label}`} onChange={(e) => onChange(Number(e.target.value))}
        style={{ ["--p" as any]: `${((v - 1) / 9) * 100}%` }} />
      <output>{v}</output>
    </label>
  );
}

function PlayerCard({ p, self, r, split, onRate, onSplit }: { p: Player; self: boolean; r: Rating | null; split: boolean; onRate: (r: Rating | null) => void; onSplit: (on: boolean) => void }) {
  const all = (v: number) => onRate({ strategy: v, macro: v, micro: v, teamwork: v });
  return (
    <div className={`sc-card${r ? " is-on" : ""}`} style={{ ["--c" as any]: p.color }}>
      <div className="sc-card-head">
        <Face p={p} />
        <b>{p.name}</b>
        {self ? <span className="muted small">That's you</span>
          : r ? <button className="btn btn-sm btn-ghost" onClick={() => onRate(null)} aria-label={`Don't rate ${p.name}`}><X size={14} /> Skip</button>
          : <button className="btn btn-sm sc-know" onClick={() => all(5)}>I know them</button>}
      </div>
      {r && !split && (
        <div className="sc-sliders">
          <Slider label="Overall" value={overallOf(r)} onChange={all} name={p.name} />
          <button type="button" className="sc-more" onClick={() => onSplit(true)}><ChevronDown size={14} /> Rate each skill</button>
        </div>
      )}
      {r && split && (
        <div className="sc-sliders">
          {SKILLS.map((s) => <Slider key={s.key} label={s.label} hint={s.hint} value={r[s.key]} onChange={(v) => onRate({ ...r, [s.key]: v })} name={p.name} />)}
          <button type="button" className="sc-more" onClick={() => onSplit(false)}><ChevronDown size={14} style={{ transform: "rotate(180deg)" }} /> One slider for all</button>
        </div>
      )}
    </div>
  );
}
