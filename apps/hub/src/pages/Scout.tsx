// /scout: the Crowd Scouting Report form (lib/scout.ts, migrations 0071/0073), for anyone signed in, on
// a phone first. Two parts:
//   1. Who do you know? Tap the faces.
//   2. One line per skill (Strategy, Macro, Micro, Teamwork), weaker on the left, stronger on the right:
//      drag each face to where they belong. Where they sit is their rating (1 to 10), the gap between two
//      faces is how much better one is. The first line starts with everyone in a tray to drag on; each
//      next line starts where you left them on the one before, so you only move who's different.
// Tap instead of drag also works: tap a face, then tap the line. Answers can be changed until the crew
// locks it; half-done answers are kept on this device until sent.

import { ArrowLeft, Check, Lock, Send } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Auth } from "../lib/auth";
import { useFace } from "../lib/faces";
import { usePublishedTeams } from "../lib/publishedTeams";
import { COINS_FROM, loadMyScout, SKILLS, submitScout, useScoutState, type Rating, type Skill, type SubmitResult } from "../lib/scout";
import { TeamCrest } from "../lib/teamLogos";
import "./scout.css";

type Player = { id: string; name: string; photo: string | null; avatar: string | null; team: number; teamName: string; color: string };
type Partial4 = Partial<Record<Skill, number>>;
type Draft = { known: string[]; ratings: Record<string, Partial4> };
const STEPS = ["know", ...SKILLS.map((s) => s.key)] as const;
type Step = (typeof STEPS)[number];
const round1 = (v: number) => Math.round(v * 10) / 10;

export function ScoutPage({ auth }: { auth: Auth }) {
  const me = auth.profile?.id ?? "";
  const teams = usePublishedTeams();
  const st = useScoutState();
  const key = `los6.scout2.${me}`;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [sent, setSent] = useState<{ at: string | null; paid: boolean } | null>(null);
  const [step, setStep] = useState<Step>("know");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SubmitResult | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // what was sent before, unless there's a newer half-done copy on this device
  useEffect(() => {
    if (!me) return;
    loadMyScout(me).then((m) => {
      setSent({ at: m.submittedAt, paid: m.paid });
      let local: (Draft & { at: number }) | null = null;
      try { local = JSON.parse(localStorage.getItem(key) ?? "null"); } catch {}
      if (local && (!m.submittedAt || local.at > Date.parse(m.submittedAt))) setDraft({ known: local.known, ratings: local.ratings });
      else setDraft({ known: Object.keys(m.ratings), ratings: m.ratings });
    }, (e) => { setErr(e.message); setDraft({ known: [], ratings: {} }); });
  }, [me]); // eslint-disable-line react-hooks/exhaustive-deps
  const change = (f: (d: Draft) => Draft) => setDraft((d) => {
    const n = f(d ?? { known: [], ratings: {} });
    try { localStorage.setItem(key, JSON.stringify({ ...n, at: Date.now() })); } catch {}
    setResult(null);
    return n;
  });

  const players: Player[] = useMemo(() => (teams ?? []).flatMap((t, i) => t.players.map((p) => ({ id: p.user_id, name: p.name, photo: p.photo ?? null, avatar: p.avatar, team: i, teamName: t.name, color: t.color }))), [teams]);
  const open = !!st?.open;
  const d = draft ?? { known: [], ratings: {} };
  const known = players.filter((p) => d.known.includes(p.id) && p.id !== me);
  const placed = known.filter((p) => d.ratings[p.id]?.strategy !== undefined);
  const idx = STEPS.indexOf(step);

  // a later line starts where the player was on the one before
  const go = (to: Step) => {
    const ti = STEPS.indexOf(to);
    if (ti > 1) change((x) => {
      const r = { ...x.ratings };
      for (const id of x.known) {
        const cur: Partial4 = { ...(r[id] ?? {}) };
        for (let i = 1; i < ti; i++) {
          const k = STEPS[i + 1] as Skill, prev = STEPS[i] as Skill;
          if (cur[k] === undefined && cur[prev] !== undefined) cur[k] = cur[prev];
        }
        r[id] = cur;
      }
      return { ...x, ratings: r };
    });
    setStep(to);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const send = async () => {
    setBusy(true); setErr(null);
    // everyone placed on the first line gets all four: a line not visited takes the one before
    const ratings: Record<string, Rating> = {};
    for (const p of placed) {
      const r = d.ratings[p.id] ?? {};
      let last = r.strategy!;
      const full = {} as Rating;
      for (const s of SKILLS) { last = r[s.key] ?? last; full[s.key] = round1(last); }
      ratings[p.id] = full;
    }
    try {
      const res = await submitScout({ ratings });
      setResult(res);
      try { localStorage.removeItem(key); } catch {}
      setSent({ at: new Date().toISOString(), paid: res.paid });
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  if (!teams || !draft || !st) return <div className="sc"><p className="muted">Loading…</p></div>;
  if (!teams.length) return <div className="sc"><Back /><p className="card card-pad">The teams aren't out yet. Come back once they're published.</p></div>;
  const skill = SKILLS.find((s) => s.key === step);

  return (
    <div className="sc">
      <Back />
      <header className="sc-hero">
        <span className="sc-kicker">League of Shaheens VI</span>
        <h1>The Crowd Scouting Report</h1>
        {step === "know" && <p>Pick the players you know, then put them on a line for each skill: the further right, the stronger. The casters show what the crowd thinks. Only the totals are ever shown, never your own answers.</p>}
        {open
          ? <p className="sc-coins">{sent?.paid ? <>You've earned your <b>{st.coins} Indy Coins</b>. You can still change your answers until it locks.</> : <>Place at least {COINS_FROM} players for <b>{st.coins} Indy Coins</b>.</>}</p>
          : <p className="sc-locked"><Lock size={15} /> Locked: {sent?.at ? "your answers are in." : "answers aren't being taken right now."}</p>}
      </header>

      <nav className="sc-dots" aria-label="Steps">
        {STEPS.map((s, i) => (
          <button key={s} aria-current={s === step ? "step" : undefined} className={i < idx ? "is-done" : ""} disabled={i > 1 && !placed.length} onClick={() => go(s)}>
            <i>{i < idx ? <Check size={12} /> : i + 1}</i><span>{s === "know" ? "Who you know" : SKILLS[i - 1].label}</span>
          </button>
        ))}
      </nav>

      <fieldset className="sc-body" disabled={!open}>
        {step === "know" && <Know players={players} me={me} known={d.known} onChange={(k) => change((x) => ({ ...x, known: k }))} />}
        {skill && (
          <>
            <div className="sc-skill"><h2>{skill.label}</h2><p className="muted small">{skill.hint}.{idx > 1 ? ` Everyone starts where you put them for ${SKILLS[idx - 2].label}: move whoever is better or worse at ${skill.label.toLowerCase()}.` : " Drag each face onto the line, or tap a face and then tap the line."}</p></div>
            <Lane players={known} skill={skill.key} values={Object.fromEntries(known.map((p) => [p.id, d.ratings[p.id]?.[skill.key]]))}
              onChange={(id, v) => change((x) => ({ ...x, ratings: { ...x.ratings, [id]: { ...(x.ratings[id] ?? {}), [skill.key]: v } } }))}
              onRemove={idx === 1 ? (id) => change((x) => { const r = { ...x.ratings }; delete r[id]; return { ...x, ratings: r }; }) : undefined} />
          </>
        )}
      </fieldset>

      {open && (
        <footer className="sc-foot">
          <div className="sc-foot-in">
            <span className="small">
              {err ? <span className="error-text">{err}</span>
                : result ? (result.coins ? <b className="sc-ok"><Check size={14} /> Sent: +{result.coins} Indy Coins</b> : result.needs === "players" ? <>Sent. Place {COINS_FROM} players for the coins.</> : <b className="sc-ok"><Check size={14} /> Saved</b>)
                : step === "know" ? <>{known.length} picked</> : <>{placed.length} of {known.length} on the line</>}
            </span>
            <div className="row">
              {idx > 0 && <button className="btn btn-ghost" onClick={() => go(STEPS[idx - 1])}>Back</button>}
              {idx < STEPS.length - 1 && <button className="btn" disabled={step === "know" ? !known.length : !placed.length} onClick={() => go(STEPS[idx + 1])}>Next</button>}
              {idx > 0 && <button className={`btn ${idx === STEPS.length - 1 ? "btn-primary" : "btn-ghost"}`} disabled={busy || !placed.length} onClick={send}><Send size={15} /> {sent?.at ? "Save" : "Send"}</button>}
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}

function Back() {
  return <a className="sc-back" href="/"><ArrowLeft size={16} /> Back</a>;
}

function Face({ p, size = 44 }: { p: Player; size?: number }) {
  const url = useFace({ id: p.id, url: p.photo ?? p.avatar, name: p.name });
  return url ? <img className="sc-face" src={url} alt="" width={size} height={size} referrerPolicy="no-referrer" draggable={false} style={{ width: size, height: size, ["--c" as any]: p.color }} />
    : <span className="sc-face sc-ini" style={{ width: size, height: size, ["--c" as any]: p.color }}>{p.name.slice(0, 1).toUpperCase()}</span>;
}

// ---------------------------------------------------------------- 1. who do you know
function Know({ players, me, known, onChange }: { players: Player[]; me: string; known: string[]; onChange: (k: string[]) => void }) {
  const teams = [...new Set(players.map((p) => p.team))];
  const toggle = (id: string) => onChange(known.includes(id) ? known.filter((x) => x !== id) : [...known, id]);
  return (
    <div className="sc-know">
      <p className="muted small">Tap everyone you know well enough to rate. Skip the rest.</p>
      {teams.map((t) => {
        const ps = players.filter((p) => p.team === t);
        const others = ps.filter((p) => p.id !== me);
        const all = others.every((p) => known.includes(p.id));
        return (
          <section key={t} className="sc-know-team">
            <h3 className="sc-team"><TeamCrest name={ps[0]?.teamName} size={22} />{ps[0]?.teamName}
              <button className="btn btn-sm btn-ghost" onClick={() => onChange(all ? known.filter((x) => !others.some((p) => p.id === x)) : [...new Set([...known, ...others.map((p) => p.id)])])}>{all ? "None" : "All"}</button>
            </h3>
            <div className="sc-know-row">
              {ps.map((p) => {
                const on = known.includes(p.id), self = p.id === me;
                return (
                  <button key={p.id} className={`sc-pick${on ? " is-on" : ""}`} style={{ ["--c" as any]: p.color }} disabled={self} aria-pressed={on} onClick={() => toggle(p.id)}>
                    <span className="sc-pick-face"><Face p={p} size={58} />{on && <i><Check size={14} /></i>}</span>
                    <span>{p.name}</span>{self && <small>You</small>}
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- 2. the line
const TOKEN = 46;
function Lane({ players, skill, values, onChange, onRemove }: {
  players: Player[]; skill: Skill; values: Record<string, number | undefined>; onChange: (id: string, v: number) => void; onRemove?: (id: string) => void;
}) {
  const lane = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(320);
  const [held, setHeld] = useState<string | null>(null);          // tapped, waiting for a tap on the line
  const [drag, setDrag] = useState<{ id: string; x: number; y: number; sx: number; sy: number; over: boolean; moved: boolean } | null>(null);
  useLayoutEffect(() => {
    const el = lane.current; if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el); setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const span = Math.max(40, w - TOKEN);
  const xOf = (v: number) => ((v - 1) / 9) * span;
  const vOf = (clientX: number) => {
    const r = lane.current!.getBoundingClientRect();
    return round1(Math.min(10, Math.max(1, 1 + ((clientX - r.left - TOKEN / 2) / span) * 9)));
  };
  const overLane = (clientY: number) => { const r = lane.current!.getBoundingClientRect(); return clientY > r.top - 40 && clientY < r.bottom + 40; };

  const onLine = players.filter((p) => values[p.id] !== undefined).sort((a, b) => values[a.id]! - values[b.id]!);
  const tray = players.filter((p) => values[p.id] === undefined);
  // faces that would overlap stack upwards, so everyone stays visible
  const rows: number[] = [];
  const pos = new Map<string, { x: number; row: number }>();
  for (const p of onLine) {
    const x = xOf(values[p.id]!);
    let row = rows.findIndex((right) => right + 4 <= x);
    if (row < 0) { row = rows.length; rows.push(-1e9); }
    rows[row] = x + TOKEN;
    pos.set(p.id, { x, row });
  }
  const ROW = 66;
  const height = Math.max(1, rows.length) * ROW + 10;

  const start = (e: React.PointerEvent, id: string) => {
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDrag({ id, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, over: values[id] !== undefined, moved: false });
  };
  // a face on the line moves with the finger; one from the tray follows it as a ghost and lands where
  // it's let go (moving it onto the line mid-drag would lose the drag)
  const move = (e: React.PointerEvent) => {
    if (!drag) return;
    const moved = drag.moved || Math.abs(e.clientX - drag.sx) + Math.abs(e.clientY - drag.sy) > 6;
    setDrag({ ...drag, x: e.clientX, y: e.clientY, over: overLane(e.clientY), moved });
    if (moved && values[drag.id] !== undefined) onChange(drag.id, vOf(e.clientX));
  };
  const end = (e: React.PointerEvent, id: string) => {
    if (!drag) return;
    const d = drag;
    setDrag(null);
    if (values[id] !== undefined) return;
    if (d.moved && overLane(e.clientY)) { onChange(id, vOf(e.clientX)); setHeld(null); }
    else if (!d.moved) setHeld(held === id ? null : id); // a tap on a tray face: hold it, then tap the line
  };
  const tapLine = (e: React.MouseEvent) => {
    if (!held) return;
    onChange(held, vOf(e.clientX));
    setHeld(null);
  };
  const dragging = drag && players.find((p) => p.id === drag.id);

  return (
    <div className="sc-lane-wrap">
      <div className="sc-ends"><span>Weaker</span><span>Stronger</span></div>
      <div ref={lane} className={`sc-lane${held ? " is-target" : ""}`} style={{ height }} onClick={tapLine} aria-label={`${skill} line: weaker on the left, stronger on the right`}>
        <div className="sc-axis" aria-hidden="true">{Array.from({ length: 10 }, (_, i) => <i key={i} style={{ left: xOf(i + 1) + TOKEN / 2 }} />)}</div>
        {onLine.map((p) => {
          const at = pos.get(p.id)!;
          const active = drag?.id === p.id && drag.moved;
          return (
            <button key={p.id} type="button" className={`sc-tok${active ? " is-drag" : ""}`} style={{ left: at.x, bottom: 8 + at.row * ROW, ["--c" as any]: p.color }}
              onPointerDown={(e) => start(e, p.id)} onPointerMove={move} onPointerUp={(e) => end(e, p.id)} onPointerCancel={() => setDrag(null)}
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); onChange(p.id, round1(Math.min(10, Math.max(1, values[p.id]! + (e.key === "ArrowRight" ? 0.5 : -0.5))))); } }}
              aria-label={`${p.name}: ${values[p.id]} (arrow keys move)`}>
              <Face p={p} size={TOKEN} />
              <span className="sc-tok-name">{p.name}</span>
              {active && <span className="sc-tok-val">{values[p.id]?.toFixed(1)}</span>}
            </button>
          );
        })}
      </div>
      <div className="sc-scale" aria-hidden="true">{Array.from({ length: 10 }, (_, i) => <b key={i} style={{ left: xOf(i + 1) + TOKEN / 2 }}>{i + 1}</b>)}</div>
      {onRemove && (tray.length > 0 || onLine.length > 0) && (
        <div className="sc-tray">
          <span className="sc-tray-l">{tray.length ? (held ? "Now tap the line where they belong" : "Drag onto the line (or tap, then tap the line)") : "Everyone's on the line."}</span>
          <div className="sc-tray-row">
            {tray.map((p) => (
              <button key={p.id} type="button" className={`sc-tok in-tray${held === p.id ? " is-held" : ""}${drag?.id === p.id ? " is-drag" : ""}`} style={{ ["--c" as any]: p.color }}
                onPointerDown={(e) => start(e, p.id)} onPointerMove={move} onPointerUp={(e) => end(e, p.id)} onPointerCancel={() => setDrag(null)} aria-label={`${p.name}: not placed`}>
                <Face p={p} size={TOKEN} /><span className="sc-tok-name">{p.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {onRemove && onLine.length > 0 && <p className="muted xs sc-undo">Placed someone by mistake? <select className="select select-sm" value="" onChange={(e) => e.target.value && onRemove(e.target.value)} aria-label="Take a player off the line"><option value="">Take someone off…</option>{onLine.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></p>}
      {dragging && drag!.moved && values[dragging.id] === undefined && (
        <span className="sc-ghost" style={{ left: drag!.x - TOKEN / 2, top: drag!.y - TOKEN / 2, ["--c" as any]: dragging.color }}><Face p={dragging} size={TOKEN} /></span>
      )}
    </div>
  );
}
