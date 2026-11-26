// /scout: the Crowd Scouting Report form (lib/scout.ts, migrations 0071/0073), for anyone signed in, on
// a phone first. One page: a card per player, by team. Tap a player to rate them: their Strategy,
// Economy, Army and Teamwork sliders open (1-10). Players never tapped count as not rated; Skip takes one
// back off. To keep a sense of scale, each number shows the Elo it stands for in that skill (1 = under
// 1000, 10 = 2000+), and each slider says who else you put at that level ("Same as Tiger") or between
// whom ("Between Aqeel (5) and Combo (8)"). Answers can be changed until the crew locks it; half-done answers are kept on this device
// until sent.

import { ArrowRight, Check, Lock, Send, X } from "lucide-react";
import { PublicShell } from "../components/PublicShell";
import { useEffect, useMemo, useState } from "react";
import type { Auth } from "../lib/auth";
import { useFace } from "../lib/faces";
import { usePublishedTeams } from "../lib/publishedTeams";
import { COINS_FROM, loadMyScout, SCOUT_TABS, scoutTabHref, SKILLS, submitScout, useScoutState, type Rating, type ScoutTab, type SubmitResult } from "../lib/scout";
import { TeamCrest } from "../lib/teamLogos";
import "./scout.css";

type Player = { id: string; name: string; photo: string | null; avatar: string | null; team: number; teamName: string; color: string };
const START: Rating = { strategy: 5, macro: 5, micro: 5, teamwork: 5 };

/** The Elo a score stands for: 1 = under 1000, 10 = 2000+, evenly in between (rounded to 50). */
export function eloOf(v: number) {
  if (v <= 1) return "under 1000";
  if (v >= 10) return "2000+";
  return `~${Math.round((1000 + ((v - 1) / 9) * 1000) / 50) * 50}`;
}
type Other = { name: string; r: Rating };
/** Who else you put at this level in this skill, or the nearest below and above. */
function compareText(skill: keyof Rating, v: number, others: Other[]) {
  const same = others.filter((o) => Math.round(o.r[skill]) === v).map((o) => o.name);
  if (same.length) return `Same as ${same.slice(0, 3).join(", ")}${same.length > 3 ? ` +${same.length - 3}` : ""}`;
  const below = others.filter((o) => o.r[skill] < v).sort((a, b) => b.r[skill] - a.r[skill])[0];
  const above = others.filter((o) => o.r[skill] > v).sort((a, b) => a.r[skill] - b.r[skill])[0];
  const fmt = (o: Other) => `${o.name} (${Math.round(o.r[skill])})`;
  if (below && above) return `Between ${fmt(below)} and ${fmt(above)}`;
  if (above) return `Below ${fmt(above)}`;
  if (below) return `Above ${fmt(below)}`;
  return null;
}

export function ScoutPage({ auth }: { auth: Auth }) {
  const me = auth.profile?.id ?? "";
  const teams = usePublishedTeams();
  const st = useScoutState();
  const key = `los6.scout3.${me}`;
  const [ratings, setRatings] = useState<Record<string, Rating> | null>(null);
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

  if (!teams || !ratings || !st) return <PublicShell kicker="Crowd scouting" title="Scouting form"><p className="muted">Loading…</p></PublicShell>;
  if (!teams.length) return <PublicShell kicker="Crowd scouting" title="Scouting form"><div className="psh-panel"><p>The teams aren't out yet. Come back once they're published.</p></div></PublicShell>;
  const byTeam = [...new Set(players.map((p) => p.team))].map((t) => players.filter((p) => p.team === t));

  return (
    <PublicShell kicker="What the crowd thinks" title="Crowd scouting" tabs={SCOUT_TABS} tab={"rate" as ScoutTab} onTab={(t) => { if (t !== "rate") location.href = scoutTabHref(t); }}
      sub={<>Tap a player you know to rate them from 1 to 10 on each skill. Leave the rest. Only the totals are ever shown, never your own answers.</>}
      cta={<a className="btn btn-ghost sc-results-link" href="/scouting">See the results <ArrowRight size={14} /></a>}>
    <div className="sc sc-in-shell">
      <div className="psh-panel sc-status">
        {open
          ? <p className="sc-coins">{sent?.paid ? <>You've earned your <b>{st.coins} Indy Coins</b>. You can still change your answers until it locks.</> : <>Rate at least {COINS_FROM} players for <b>{st.coins} Indy Coins</b>.</>}</p>
          : <p className="sc-locked"><Lock size={15} /> Locked: {sent?.at ? "your answers are in." : "answers aren't being taken right now."}</p>}
      </div>

      <div className="sc-guide" aria-label="What the numbers mean">
        <b>The scale, in that skill</b>
        <div className="sc-guide-bar" aria-hidden="true"><span>1</span><span>5</span><span>10</span></div>
        <div className="sc-guide-elo"><span>under 1000 Elo</span><span>~1450</span><span>2000+ Elo</span></div>
        <small>Rate each skill on its own: a player can be a 9 at army control and a 5 at strategy. Each slider shows who else you put at that level, to keep your ratings in proportion.</small>
      </div>

      <fieldset className="sc-body" disabled={!open}>
        {byTeam.map((ps) => (
          <section key={ps[0].team} className="sc-team-sec">
            <h3 className="sc-team"><TeamCrest name={ps[0].teamName} size={22} />{ps[0].teamName}</h3>
            {ps.map((p) => (
              <PlayerCard key={p.id} p={p} self={p.id === me} r={ratings[p.id] ?? null} onRate={(r) => set(p.id, r)}
                others={players.filter((o) => o.id !== p.id && o.id !== me && ratings[o.id]).map((o) => ({ name: o.name, r: ratings[o.id] }))} />
            ))}
          </section>
        ))}
      </fieldset>

      {open && (
        <footer className="sc-foot">
          <div className="sc-foot-in">
            <span className="small">
              {err ? <span className="error-text">{err}</span>
                : result ? <>{result.coins ? <b className="sc-ok"><Check size={14} /> Sent: +{result.coins} Indy Coins</b> : result.needs === "players" ? <>Sent. Rate {COINS_FROM} players for the coins.</> : <b className="sc-ok"><Check size={14} /> Saved</b>} <a className="sc-results-link" href="/scouting">See the results <ArrowRight size={13} /></a></>
                : <>{rated} rated{!sent?.paid && rated < COINS_FROM ? ` · ${COINS_FROM - rated} more for the coins` : ""}</>}
            </span>
            <button className="btn btn-primary" disabled={busy || !rated} onClick={send}><Send size={15} /> {sent?.at ? "Save changes" : "Send"}</button>
          </div>
        </footer>
      )}
    </div>
    </PublicShell>
  );
}

function Face({ p, size = 48 }: { p: Player; size?: number }) {
  const url = useFace({ id: p.id, url: p.photo ?? p.avatar, name: p.name });
  return url ? <img className="sc-face" src={url} alt="" width={size} height={size} referrerPolicy="no-referrer" style={{ width: size, height: size, ["--c" as any]: p.color }} />
    : <span className="sc-face sc-ini" style={{ width: size, height: size, ["--c" as any]: p.color }}>{p.name.slice(0, 1).toUpperCase()}</span>;
}

function Slider({ label, hint, value, onChange, name, compare }: { label: string; hint?: string; value: number; onChange: (v: number) => void; name: string; compare: string | null }) {
  const v = Math.round(value);
  return (
    <div className="sc-slide">
      <label className="sc-slider" title={hint}>
        <span>{label}</span>
        <input type="range" min={1} max={10} step={1} value={v} aria-label={`${name}: ${label}`} onChange={(e) => onChange(Number(e.target.value))}
          style={{ ["--p" as any]: `${((v - 1) / 9) * 100}%` }} />
        <output>{v}</output>
      </label>
      <div className="sc-slide-note"><span className="sc-elo">{eloOf(v)} Elo</span>{compare && <span className="sc-cmp">{compare}</span>}</div>
    </div>
  );
}

/** A player: tap to rate (the four sliders open); Skip takes them back to not rated. */
function PlayerCard({ p, self, r, onRate, others }: { p: Player; self: boolean; r: Rating | null; onRate: (r: Rating | null) => void; others: Other[] }) {
  const head = (
    <>
      <Face p={p} />
      <b>{p.name}</b>
    </>
  );
  if (self) return <div className="sc-card is-self" style={{ ["--c" as any]: p.color }}><div className="sc-card-head">{head}<span className="muted small">That's you</span></div></div>;
  if (!r) {
    return (
      <button type="button" className="sc-card sc-card-tap" style={{ ["--c" as any]: p.color }} onClick={() => onRate({ ...START })} aria-label={`Rate ${p.name}`}>
        <span className="sc-card-head">{head}<span className="sc-tap">Tap to rate</span></span>
      </button>
    );
  }
  return (
    <div className="sc-card is-on" style={{ ["--c" as any]: p.color }}>
      <div className="sc-card-head">
        {head}
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => onRate(null)} aria-label={`Don't rate ${p.name}`}><X size={14} /> Skip</button>
      </div>
      <div className="sc-sliders">
        {SKILLS.map((s) => <Slider key={s.key} label={s.label} hint={s.hint} value={r[s.key]} onChange={(v) => onRate({ ...r, [s.key]: v })} name={p.name} compare={compareText(s.key, Math.round(r[s.key]), others)} />)}
      </div>
    </div>
  );
}
