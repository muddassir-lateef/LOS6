// /scout: the Crowd Scouting Report form (lib/scout.ts, migration 0071), for anyone signed in, on a
// phone first. Three steps: rate the players you know (Strategy, Macro, Micro, Teamwork, 1-10),
// place them in tiers (tap a player, then a tier; or drag on a computer), and put the teams in
// order (tap them best first). Answers can be changed until the crew locks it. Half-done answers
// are kept on this device until sent.

import { ArrowDown, ArrowLeft, ArrowUp, Check, Lock, Send, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { Auth } from "../lib/auth";
import { useFace } from "../lib/faces";
import { usePublishedTeams, type PublishedTeam } from "../lib/publishedTeams";
import { loadMyScout, SKILLS, submitScout, TIERS, useScoutState, type MyScout, type Rating, type SubmitResult, type Tier } from "../lib/scout";
import { TeamCrest } from "../lib/teamLogos";
import "./scout.css";

type Step = "players" | "tiers" | "teams";
type Draft = Pick<MyScout, "teamOrder" | "tiers" | "ratings">;
type Player = PublishedTeam["players"][number] & { team: number; teamName: string; color: string };
const EMPTY: Draft = { teamOrder: [], tiers: {}, ratings: {} };
const START: Rating = { strategy: 5, macro: 5, micro: 5, teamwork: 5 };

export function ScoutPage({ auth }: { auth: Auth }) {
  const me = auth.profile?.id ?? "";
  const teams = usePublishedTeams();
  const st = useScoutState();
  const key = `los6.scout.${me}`;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saved, setSaved] = useState<MyScout | null>(null);
  const [step, setStep] = useState<Step>("players");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SubmitResult | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // what was sent before, unless there's a newer half-done copy on this device
  useEffect(() => {
    if (!me) return;
    loadMyScout(me).then((m) => {
      setSaved(m);
      let local: (Draft & { at: number }) | null = null;
      try { local = JSON.parse(localStorage.getItem(key) ?? "null"); } catch {}
      setDraft(local && (!m.submittedAt || local.at > Date.parse(m.submittedAt)) ? { teamOrder: local.teamOrder, tiers: local.tiers, ratings: local.ratings } : { teamOrder: m.teamOrder, tiers: m.tiers, ratings: m.ratings });
    }, (e) => { setErr(e.message); setDraft(EMPTY); });
  }, [me]); // eslint-disable-line react-hooks/exhaustive-deps
  const change = (f: (d: Draft) => Draft) => setDraft((d) => {
    const n = f(d ?? EMPTY);
    try { localStorage.setItem(key, JSON.stringify({ ...n, at: Date.now() })); } catch {}
    setResult(null);
    return n;
  });

  const players: Player[] = useMemo(() => (teams ?? []).flatMap((t, i) => t.players.map((p) => ({ ...p, team: i, teamName: t.name, color: t.color }))), [teams]);
  const open = !!st?.open;
  const d = draft ?? EMPTY;
  const rated = Object.keys(d.ratings).length;
  const tiered = Object.keys(d.tiers).length;
  const teamsDone = !!teams && d.teamOrder.length === teams.length;

  const send = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await submitScout(d);
      setResult(r);
      try { localStorage.removeItem(key); } catch {}
      setSaved((s) => ({ ...(s ?? { ...EMPTY, paid: false }), ...d, submittedAt: new Date().toISOString(), paid: r.paid }));
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  if (!teams || !draft || !st) return <div className="sc"><p className="muted">Loading…</p></div>;
  if (!teams.length) return <div className="sc"><Head /><p className="card card-pad">The teams aren't out yet. Come back once they're published.</p></div>;

  return (
    <div className="sc">
      <Head />
      <header className="sc-hero">
        <span className="sc-kicker">League of Shaheens VI</span>
        <h1>The Crowd Scouting Report</h1>
        <p>Rate the players you know, put them in tiers and rank the teams. The casters show what the crowd thinks, and later how it compares with what really happens. Only the totals are ever shown, never your own answers.</p>
        {open
          ? <p className="sc-coins">{saved?.paid ? <>You've earned your <b>{st.coins} Indy Coins</b>. You can still change your answers until it locks.</> : <>Fill it in for <b>{st.coins} Indy Coins</b>: rank all the teams and rate at least 3 players (or place 6 in tiers).</>}</p>
          : <p className="sc-locked"><Lock size={15} /> Locked: {saved?.submittedAt ? "your answers are in." : "answers aren't being taken right now."}</p>}
      </header>

      <nav className="sc-steps" aria-label="Steps">
        {([["players", "1. Rate players", `${rated} rated`], ["tiers", "2. Tiers", `${tiered} placed`], ["teams", "3. Teams", teamsDone ? "done" : `${d.teamOrder.length}/${teams.length}`]] as const).map(([id, label, sub]) => (
          <button key={id} aria-current={step === id ? "step" : undefined} onClick={() => setStep(id)}><b>{label}</b><small>{sub}</small></button>
        ))}
      </nav>

      <fieldset className="sc-body" disabled={!open}>
        {step === "players" && <RatePlayers players={players} me={me} ratings={d.ratings} onChange={(ratings) => change((x) => ({ ...x, ratings }))} />}
        {step === "tiers" && <TierBoard players={players} me={me} tiers={d.tiers} onChange={(tiers) => change((x) => ({ ...x, tiers }))} />}
        {step === "teams" && <TeamOrder teams={teams} order={d.teamOrder} onChange={(teamOrder) => change((x) => ({ ...x, teamOrder }))} />}
      </fieldset>

      {open && (
        <footer className="sc-foot">
          <div className="sc-foot-in">
            <span className="small">
              {err ? <span className="error-text">{err}</span>
                : result ? (result.coins ? <b className="sc-ok"><Check size={14} /> Sent: +{result.coins} Indy Coins</b> : result.needs === "teams" ? <>Sent. Rank all {teams.length} teams for the coins.</> : result.needs === "players" ? <>Sent. Rate 3 players (or tier 6) for the coins.</> : <b className="sc-ok"><Check size={14} /> Saved</b>)
                : <>{rated} rated · {tiered} in tiers · teams {teamsDone ? "ranked" : `${d.teamOrder.length}/${teams.length}`}</>}
            </span>
            <div className="row">
              {step !== "teams" && <button className="btn" onClick={() => setStep(step === "players" ? "tiers" : "teams")}>Next</button>}
              <button className="btn btn-primary" disabled={busy || (!rated && !tiered && !d.teamOrder.length)} onClick={send}><Send size={15} /> {saved?.submittedAt ? "Save changes" : "Send"}</button>
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}

function Head() {
  return <a className="sc-back" href="/"><ArrowLeft size={16} /> Back</a>;
}

function Face({ p, size = 44 }: { p: Player; size?: number }) {
  const url = useFace({ id: p.user_id, url: p.photo ?? p.avatar, name: p.name });
  return url ? <img className="sc-face" src={url} alt="" width={size} height={size} referrerPolicy="no-referrer" /> : <span className="sc-face sc-ini" style={{ width: size, height: size }}>{p.name.slice(0, 1).toUpperCase()}</span>;
}

// ---------------------------------------------------------------- 1. rate the players you know
function RatePlayers({ players, me, ratings, onChange }: { players: Player[]; me: string; ratings: Record<string, Rating>; onChange: (r: Record<string, Rating>) => void }) {
  const set = (id: string, r: Rating | null) => { const n = { ...ratings }; if (r) n[id] = r; else delete n[id]; onChange(n); };
  let lastTeam = -1;
  return (
    <div className="sc-rate">
      <p className="muted small">Skip anyone you don't know. For the ones you do, 1 is weak and 10 is the best in Pakistan.</p>
      {players.map((p) => {
        const head = p.team !== lastTeam ? <h3 className="sc-team" style={{ ["--c" as any]: p.color }}><TeamCrest name={p.teamName} size={22} />{p.teamName}</h3> : null;
        lastTeam = p.team;
        const r = ratings[p.user_id];
        const self = p.user_id === me;
        return (
          <div key={p.user_id}>
            {head}
            <div className={`sc-card${r ? " is-on" : ""}`} style={{ ["--c" as any]: p.color }}>
              <div className="sc-card-head">
                <Face p={p} />
                <b>{p.name}</b>
                {self ? <span className="muted small">That's you</span>
                  : r ? <button className="btn btn-sm btn-ghost" onClick={() => set(p.user_id, null)}><X size={14} /> Don't know them</button>
                  : <button className="btn btn-sm" onClick={() => set(p.user_id, { ...START })}>I know them</button>}
              </div>
              {r && (
                <div className="sc-sliders">
                  {SKILLS.map((s) => (
                    <label key={s.key} className="sc-slider" title={s.hint}>
                      <span>{s.label}</span>
                      <input type="range" min={1} max={10} step={1} value={r[s.key]} aria-label={`${p.name}: ${s.label}`} onChange={(e) => set(p.user_id, { ...r, [s.key]: Number(e.target.value) })} />
                      <output>{r[s.key]}</output>
                    </label>
                  ))}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- 2. tiers
function TierBoard({ players, me, tiers, onChange }: { players: Player[]; me: string; tiers: Record<string, Tier>; onChange: (t: Record<string, Tier>) => void }) {
  const [held, setHeld] = useState<string | null>(null);
  const put = (id: string, t: Tier | null) => { const n = { ...tiers }; if (t) n[id] = t; else delete n[id]; onChange(n); setHeld(null); };
  const others = players.filter((p) => p.user_id !== me);
  const chip = (p: Player) => (
    <button key={p.user_id} className={`sc-chip${held === p.user_id ? " is-held" : ""}`} style={{ ["--c" as any]: p.color }} draggable
      onDragStart={(e) => { e.dataTransfer.setData("text/plain", p.user_id); setHeld(p.user_id); }}
      onClick={(e) => { e.stopPropagation(); setHeld(held === p.user_id ? null : p.user_id); }}>
      <Face p={p} size={26} /><span>{p.name}</span>
    </button>
  );
  const drop = (t: Tier | null) => ({
    onDragOver: (e: React.DragEvent) => e.preventDefault(),
    onDrop: (e: React.DragEvent) => { e.preventDefault(); const id = e.dataTransfer.getData("text/plain"); if (id) put(id, t); },
    onClick: () => held && put(held, t),
  });
  return (
    <div className="sc-tiers">
      <p className="muted small">{held ? "Now tap a tier to put them in it." : "Tap a player, then tap a tier (or drag them). S is the very best."}</p>
      {TIERS.map((t) => (
        <div key={t} className={`sc-tier t-${t}${held ? " is-target" : ""}`} {...drop(t)}>
          <span className="sc-tier-l">{t}</span>
          <div className="sc-tier-row">{others.filter((p) => tiers[p.user_id] === t).map(chip)}</div>
        </div>
      ))}
      <div className={`sc-pool${held ? " is-target" : ""}`} {...drop(null)}>
        <span className="sc-pool-l">Not placed</span>
        <div className="sc-tier-row">{others.filter((p) => !tiers[p.user_id]).map(chip)}</div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 3. team order
function TeamOrder({ teams, order, onChange }: { teams: PublishedTeam[]; order: number[]; onChange: (o: number[]) => void }) {
  const move = (i: number, by: number) => { const n = [...order]; const j = i + by; if (j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j], n[i]]; onChange(n); };
  const left = teams.map((_, i) => i).filter((i) => !order.includes(i));
  return (
    <div className="sc-teams">
      <p className="muted small">Tap the teams from the best down. Fix the order with the arrows.</p>
      <ol className="sc-ranked">
        {order.map((t, i) => (
          <li key={t} style={{ ["--c" as any]: teams[t]?.color }}>
            <span className="sc-place">{i + 1}</span>
            <TeamCrest name={teams[t]?.name} size={30} />
            <b>{teams[t]?.name}</b>
            <span className="sc-move">
              <button className="btn btn-icon btn-sm btn-ghost" aria-label={`${teams[t]?.name} up`} disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={15} /></button>
              <button className="btn btn-icon btn-sm btn-ghost" aria-label={`${teams[t]?.name} down`} disabled={i === order.length - 1} onClick={() => move(i, 1)}><ArrowDown size={15} /></button>
              <button className="btn btn-icon btn-sm btn-ghost" aria-label={`Take ${teams[t]?.name} out`} onClick={() => onChange(order.filter((x) => x !== t))}><X size={15} /></button>
            </span>
          </li>
        ))}
      </ol>
      {left.length > 0 && (
        <div className="sc-left">
          {left.map((t) => (
            <button key={t} className="sc-team-pick" style={{ ["--c" as any]: teams[t].color }} onClick={() => onChange([...order, t])}>
              <TeamCrest name={teams[t].name} size={28} /><span>{teams[t].name}</span><small>{order.length + 1}{["st", "nd", "rd"][order.length] ?? "th"}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
