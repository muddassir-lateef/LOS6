// /fantasy: the fantasy league "My Team" (lib/fantasy.ts, migration 0079). Anyone signed in.
//   Pick         one card per player, by team: tap to pick (one per team; picking another from the same team
//                swaps them), tap the star to make a pick your captain (×2), the budget bar, Save
//   Leaderboard  everyone's points, live; once teams lock, everyone's picks too
//   How it works the rules in five lines
// After the lock (the first match's scheduled start) the pick tab shows your team and its points.

import { AlertTriangle, ArrowLeft, Check, Lock, Save, Star, TrendingUp, Trophy, X } from "lucide-react";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { Auth, Profile } from "../lib/auth";
import { PublicShell } from "../components/PublicShell";
import { useFace } from "../lib/faces";
import { playerPoints, submitFantasy, useFantasy, type Fantasy, type FantasyPrice } from "../lib/fantasy";
import { usePublishedTeams, type PublishedTeam } from "../lib/publishedTeams";
import { TeamCrest } from "../lib/teamLogos";
import { SkillRadar } from "../components/SkillRadar";
import { useScoutResults, type ScoutPlayer } from "../lib/scout";
import "./fantasy.css";

/** The crowd's skills by player id, for the small spider chart on each card. */
const SkillsCtx = createContext<Map<string, ScoutPlayer>>(new Map());

const TABS = [
  { id: "pick", label: "Your team", glyph: "teams" },
  { id: "board", label: "Leaderboard", glyph: "leaderboard" },
  { id: "rules", label: "How it works" },
] as const;
type Tab = (typeof TABS)[number]["id"];
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Karachi", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).replace(":00", "") : "");

export function FantasyPage({ auth }: { auth: Auth & { profile: Profile } }) {
  const f = useFantasy();
  const teams = usePublishedTeams() ?? [];
  const me = auth.profile.id;
  // ?tab=board / ?tab=rules (a query, not a hash: signing in clears the hash)
  const [tab, setTab] = useState<Tab>(() => { const q = new URLSearchParams(location.search).get("tab") ?? location.hash.slice(1); return q === "board" || q === "rules" ? q : "pick"; });
  useEffect(() => { history.replaceState(null, "", tab === "pick" ? location.pathname : `${location.pathname}?tab=${tab}`); }, [tab]);
  const mine = f?.board.find((r) => r.user_id === me) ?? null;
  const sub = f
    ? <>Pick <b>{f.picks} players</b> from different teams within <b>{f.budget} credits</b>, one of them your captain (points ×2). Prices come from the crowd's ratings, and a player scores their team's points × their price. {f.entry_coins} Indy Coins for entering; the top 3 win {f.prizes.join(" / ")}.</>
    : "Loading…";
  const back = <a className="btn btn-ghost" href="/spectator"><ArrowLeft size={14} /> Back to the app</a>;
  const scout = useScoutResults();
  const skills = useMemo(() => new Map((scout?.players ?? []).filter((p) => p.overall !== null).map((p) => [p.id, p])), [scout]);

  return (
    <SkillsCtx.Provider value={skills}>
    <PublicShell kicker="My Team" title="Fantasy league" sub={sub} cta={back} tabs={TABS} tab={tab} onTab={setTab}>
      {!f ? <p className="muted">Loading…</p> : (
        <div className="fl" role="tabpanel">
          {tab === "pick" && <Pick f={f} teams={teams} me={me} mine={mine} />}
          {tab === "board" && <Board f={f} me={me} teams={teams} />}
          {tab === "rules" && <Rules f={f} />}
        </div>
      )}
    </PublicShell>
    </SkillsCtx.Provider>
  );
}

// ---------------------------------------------------------------- picking
function Pick({ f, teams, me, mine }: { f: Fantasy; teams: PublishedTeam[]; me: string; mine: Fantasy["board"][number] | null }) {
  const [picks, setPicks] = useState<string[]>(mine?.picks ?? []);
  const [captain, setCaptain] = useState<string | null>(mine?.captain ?? null);
  const [name, setName] = useState(mine?.team_name ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // the saved team arrives after the first render: take it once
  const savedKey = mine?.picks?.join() ?? "";
  useEffect(() => { if (mine?.picks) { setPicks(mine.picks); setCaptain(mine.captain); setName(mine.team_name ?? ""); } }, [savedKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const byId = useMemo(() => new Map(f.prices.map((p) => [p.id, p])), [f.prices]);
  const chosen = picks.map((id) => byId.get(id)).filter((p): p is FantasyPrice => !!p);
  const cost = chosen.reduce((a, p) => a + p.price, 0);
  const left = f.budget - cost;
  const editable = f.open && !f.locked && !!f.prices.length;
  const dirty = picks.join() !== (mine?.picks ?? []).join() || captain !== (mine?.captain ?? null) || name.trim() !== (mine?.team_name ?? "");
  const named = name.trim().length >= 2;
  const total = Math.max(1, f.entries);

  const toggle = (p: FantasyPrice) => {
    setMsg(null);
    if (picks.includes(p.id)) { setPicks(picks.filter((x) => x !== p.id)); if (captain === p.id) setCaptain(null); return; }
    const sameTeam = chosen.find((c) => c.team === p.team);
    const next = sameTeam ? picks.map((x) => (x === sameTeam.id ? p.id : x)) : [...picks, p.id];
    if (next.length > f.picks) { setMsg({ ok: false, text: `You have ${f.picks} already: remove one first.` }); return; }
    if (sameTeam && captain === sameTeam.id) setCaptain(p.id);
    setPicks(next);
  };
  const save = async () => {
    if (!captain) { setMsg({ ok: false, text: "Pick your captain: tap the star on one of your players." }); return; }
    if (!named) { setMsg({ ok: false, text: "Give your team a name." }); return; }
    setBusy(true); setMsg(null);
    try {
      const r = await submitFantasy(picks, captain, name.trim());
      setMsg({ ok: true, text: r.coins ? `Saved! +${r.coins} Indy Coins for entering.` : "Saved." });
    } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
    setBusy(false);
  };

  if (!f.prices.length) return <div className="psh-panel"><p>The fantasy league opens soon: the prices come from the crowd's ratings. <a href="/scout">Rate the players you know</a> in the meantime.</p></div>;

  // after the lock: your team and its points
  if (!editable) {
    return (
      <>
        <div className="psh-panel fl-status">
          {f.locked ? <p><Lock size={15} /> Teams are locked: the tournament has started. Points come in as maps are won.</p>
            : <p><Lock size={15} /> The fantasy league is closed right now.</p>}
        </div>
        {mine?.over && <OverBudget f={f} cost={mine.cost} />}
        {mine?.picks ? (
          <section className="psh-panel">
            <h3>{mine.team_name ?? "Your team"} · <span className="fl-pts">{mine.points} pts</span></h3>
            <div className="fl-grid">{mine.picks.map((id) => byId.get(id)).filter((p): p is FantasyPrice => !!p).map((p) => (
              <PlayerCard key={p.id} p={p} teams={teams} picked captain={p.id === mine.captain} pct={Math.round((p.owned / total) * 100)} points={playerPoints(f, p, mine.captain)} />
            ))}</div>
          </section>
        ) : <div className="psh-panel"><p className="muted">You didn't enter this time. Follow the leaderboard instead.</p></div>}
      </>
    );
  }

  const teamIdx = [...new Set(f.prices.map((p) => p.team))].sort((a, b) => a - b);
  return (
    <>
      <div className="psh-panel fl-status">
        <p>{mine ? <><Check size={15} /> You're in. You can change your team until <b>{when(f.lock_at)}</b></> : <>Pick your team before <b>{when(f.lock_at)}</b> · <b>{f.entry_coins} Indy Coins</b> for entering</>}</p>
        {f.prices_live && <p className="fl-live"><TrendingUp size={15} /> <span>Prices move with Crowd scouting until it locks{f.prices_lock_at ? <> (by <b>{when(f.prices_lock_at)}</b> at the latest)</> : null}, then they freeze.</span></p>}
      </div>
      {mine?.over && <OverBudget f={f} cost={mine.cost} />}
      {teamIdx.map((t) => (
        <section key={t} className="fl-team" style={{ ["--c" as any]: teams[t]?.color }}>
          <h3><TeamCrest name={teams[t]?.name} size={24} /> {teams[t]?.name ?? `Team ${t + 1}`}<small>one player from this team at most</small></h3>
          <div className="fl-grid">
            {f.prices.filter((p) => p.team === t).sort((a, b) => b.price - a.price).map((p) => (
              <PlayerCard key={p.id} p={p} teams={teams} self={p.id === me} picked={picks.includes(p.id)} captain={captain === p.id}
                pct={Math.round((p.owned / total) * 100)}
                tooDear={!picks.includes(p.id) && p.price - (chosen.find((c) => c.team === p.team)?.price ?? 0) > left}
                onTap={() => toggle(p)} onCaptain={picks.includes(p.id) ? () => setCaptain(p.id) : undefined} />
            ))}
          </div>
        </section>
      ))}
      <footer className="fl-foot">
        <div className="fl-foot-in">
          <label className="fl-name-in"><span>Team name</span><input className="input" value={name} maxLength={30} placeholder="e.g. Lahori Shaheens" onChange={(e) => { setName(e.target.value); setMsg(null); }} /></label>
          <div className="fl-slots">
            {Array.from({ length: f.picks }, (_, i) => chosen[i] ?? null).map((p, i) => p ? (
              <span key={p.id} className={`fl-slot${captain === p.id ? " is-cap" : ""}`}>
                <button className="fl-slot-star" onClick={() => setCaptain(p.id)} aria-label={`Make ${p.name} captain`}><Star size={13} /></button>
                <b>{p.name}</b><small>{p.price}</small>
                <button className="fl-slot-x" onClick={() => toggle(p)} aria-label={`Remove ${p.name}`}><X size={12} /></button>
              </span>
            ) : <span key={i} className="fl-slot is-empty">Pick {i + 1}</span>)}
          </div>
          <div className="fl-budget" aria-label={`${cost} of ${f.budget} credits`}>
            <span className="fl-budget-bar"><i style={{ width: `${Math.min(100, (cost / f.budget) * 100)}%` }} className={left < 0 ? "is-over" : ""} /></span>
            <small><b>{cost}</b> / {f.budget} credits{left >= 0 ? ` · ${left} left` : ` · ${-left} over`}</small>
          </div>
          <div className="fl-save">
            {msg && <span className={msg.ok ? "fl-ok" : "error-text"}>{msg.text}</span>}
            <button className="btn btn-primary" disabled={busy || picks.length !== f.picks || left < 0 || !dirty || !named} title={!named ? "Give your team a name first" : undefined} onClick={save}><Save size={15} /> {mine ? "Save changes" : "Enter"}</button>
          </div>
        </div>
      </footer>
    </>
  );
}

function PlayerCard({ p, teams, picked, captain, pct, points, self, tooDear, onTap, onCaptain }: {
  p: FantasyPrice; teams: PublishedTeam[]; picked?: boolean; captain?: boolean; pct: number; points?: number; self?: boolean; tooDear?: boolean;
  onTap?: () => void; onCaptain?: () => void;
}) {
  const pl = teams[p.team]?.players.find((x) => x.user_id === p.id);
  const face = useFace({ id: p.id, url: pl?.photo ?? pl?.avatar, name: p.name });
  const sk = useContext(SkillsCtx).get(p.id);
  return (
    <div className={`fl-card${picked ? " is-picked" : ""}${captain ? " is-cap" : ""}${tooDear ? " is-dear" : ""}`} style={{ ["--c" as any]: teams[p.team]?.color }}>
      <button className="fl-card-main" onClick={onTap} disabled={!onTap} aria-pressed={picked}>
        <span className="fl-face">{face ? <img src={face} alt="" /> : <span>{p.name.slice(0, 1)}</span>}</span>
        <span className="fl-who"><b>{p.name}{self && <em>you</em>}</b><small>{p.rating !== null ? `Crowd ${p.rating.toFixed(1)}` : "Not rated yet"} · scores ×{p.price} · {pct}% picked</small></span>
        {sk ? <SkillRadar className="fl-radar" size={50} shapes={[{ values: sk, color: teams[p.team]?.color ?? "#e2bb67" }]} /> : <span />}
        <span className="fl-price">{p.price}<small>cr</small></span>
      </button>
      {points !== undefined && <span className="fl-card-pts">{points} pts{captain ? " (×2)" : ""}</span>}
      {onCaptain && <button className={`fl-cap${captain ? " is-on" : ""}`} onClick={onCaptain} aria-pressed={captain}><Star size={13} /> {captain ? "Captain ×2" : "Make captain"}</button>}
      {!onCaptain && captain && <span className="fl-cap is-on"><Star size={13} /> Captain ×2</span>}
    </div>
  );
}

/** Your team went over the budget because prices moved: fix it, or it scores nothing. */
function OverBudget({ f, cost }: { f: Fantasy; cost: number }) {
  return (
    <div className="psh-panel fl-overbox" role="alert">
      <AlertTriangle size={20} />
      <p><b>Prices moved: your team now costs {cost} credits, {cost - f.budget} over the {f.budget}.</b> {f.locked
        ? "Teams are locked, so this team scores nothing."
        : <>Swap a player for a cheaper one and save, before <b>{when(f.lock_at)}</b>. Until then it scores nothing.{f.prices_live ? <> Prices keep moving until Crowd scouting locks{f.prices_lock_at ? ` (by ${when(f.prices_lock_at)})` : ""}.</> : null}</>}</p>
    </div>
  );
}

// ---------------------------------------------------------------- the leaderboard
/** A pick's face on the leaderboard, ringed in its team colour (gold star on the captain). */
function PickFace({ p, teams, captain }: { p: FantasyPrice; teams: PublishedTeam[]; captain: boolean }) {
  const pl = teams[p.team]?.players.find((x) => x.user_id === p.id);
  const face = useFace({ id: p.id, url: pl?.photo ?? pl?.avatar, name: p.name });
  return (
    <span className={`fl-pf${captain ? " is-cap" : ""}`} style={{ ["--c" as any]: teams[p.team]?.color }} title={p.name}>
      {face ? <img src={face} alt="" /> : <i>{p.name.slice(0, 1)}</i>}
      {captain && <Star size={11} />}
    </span>
  );
}

function Board({ f, me, teams }: { f: Fantasy; me: string; teams: PublishedTeam[] }) {
  const byId = new Map(f.prices.map((p) => [p.id, p]));
  if (!f.board.length) return <div className="psh-panel"><p className="muted">No entries yet. Be the first: pick your team.</p></div>;
  return (
    <section className="psh-panel">
      <h3><Trophy size={16} /> Leaderboard <small className="muted">{f.entries} {f.entries === 1 ? "team" : "teams"}</small></h3>
      {f.prices_live && <p className="fl-live small"><TrendingUp size={14} /> <span>Prices move with Crowd scouting until it locks{f.prices_lock_at ? <> (by <b>{when(f.prices_lock_at)}</b>)</> : null}. A team pushed over {f.budget} credits is marked and scores nothing until its owner fixes it.</span></p>}
      <ol className="fl-board">
        {f.board.map((r, i) => {
          const picked = (r.picks ?? []).map((id) => byId.get(id)).filter((p): p is FantasyPrice => !!p);
          // the three picks' team colours, blended across the row
          const cols = picked.map((p) => teams[p.team]?.color ?? "#d4ac5a");
          const blend = cols.length ? `linear-gradient(100deg, ${cols.map((c, k) => `color-mix(in srgb, ${c} 26%, transparent) ${cols.length === 1 ? 0 : Math.round((k / (cols.length - 1)) * 100)}%`).join(", ")})` : undefined;
          return (
          <li key={r.user_id} className={`${r.user_id === me ? "is-me" : ""}${r.over ? " is-over" : ""}`} style={blend ? { ["--blend" as any]: blend } : undefined}>
            <span className="fl-rank">{i + 1}</span>
            <span className="fl-faces">{picked.map((p) => <PickFace key={p.id} p={p} teams={teams} captain={p.id === r.captain} />)}</span>
            <span className="fl-name"><b>{r.team_name ?? `${r.name}'s team`}{r.user_id === me && <em>you</em>}</b><span className="fl-owner">by {r.name}</span>
              {r.over && <span className="fl-over-tag"><AlertTriangle size={12} /> Prices moved: {r.cost} / {f.budget} credits, needs an edit</span>}
              {r.picks && <small>{r.picks.map((id) => byId.get(id)).filter(Boolean).map((p) => (
                <span key={p!.id} style={{ ["--c" as any]: teams[p!.team]?.color }} className={p!.id === r.captain ? "is-cap" : ""}>{p!.name}{p!.id === r.captain ? " ★" : ""}</span>
              ))}</small>}
            </span>
            <b className="fl-pts">{r.points}</b>
            {i < f.prizes.length && r.points > 0 && <span className="fl-prize">{f.prizes[i]} coins</span>}
          </li>
          );
        })}
      </ol>
    </section>
  );
}

function Rules({ f }: { f: Fantasy }) {
  return (
    <section className="psh-panel fl-rules">
      <h3>How it works</h3>
      <ol>
        <li><b>Pick {f.picks} players, one from each of {f.picks} different teams,</b> within <b>{f.budget} credits</b>. Make one of them your <b>captain</b>: their points count double.</li>
        <li><b>Prices come from Crowd scouting:</b> the crowd's best-rated player costs 15, the lowest 3, and everyone in between is spread evenly by their place in the crowd's order (anyone not rated yet costs 9).</li>
        <li><b>Your player scores their team's points × their price.</b> The team gets +3 for every map won, +2 for winning a series, +1 more for a 2–0, and +3 for beating a team the crowd rated higher. So a map won is worth 36 for a 12-credit star and 12 for a 4-credit pick.</li>
        <li><b>Every credit earns the same,</b> so spend your budget well: a cheap player on a strong team frees credits for a star elsewhere.</li>
        <li><b>Name your team.</b> Every team is public: anyone can see who picked whom, before the lock too.</li>
        <li><b>Prices move with Crowd scouting until it locks{f.prices_lock_at ? ` (by ${when(f.prices_lock_at)} at the latest)` : ""}</b>, then freeze for the rest of the league. If a price rise pushes your saved team over {f.budget} credits, the page tells you and the leaderboard marks your team: swap a player and save. A team still over the budget scores nothing.</li>
        <li><b>Change your team as often as you like until {when(f.lock_at)}</b> (the first match). Then everything locks for the whole tournament.</li>
        <li><b>Indy Coins:</b> {f.entry_coins} for entering, and {f.prizes.join(" / ")} for the top 3 at the end. Tournament players can play too, and pick themselves.</li>
      </ol>
      <p className="muted small">Tip: three stars don't fit in {f.budget} credits. The cheaper players are where you beat everyone else, especially one whose team can pull off an upset.</p>
    </section>
  );
}
