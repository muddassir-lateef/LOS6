// Dashboard → Teams: build balanced 4v4 teams. Ratings come from the local analysis
// (player_ratings); admins add judgement (skill override, leadership), set rules
// (locks, together, apart, shared slot), auto-balance, tweak by hand, save drafts and
// publish. Only the published snapshot (names, no ratings) is visible to players.

import { Crown, GripVertical, Lock, LockOpen, Plus, Save, Send, Shuffle, Trash2, Users, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Avatar } from "./Portal";
import { displayName, supabase, type Auth } from "../lib/auth";
import { loadAllRegistrations, type RegistrationRow } from "../lib/registration";
import { autoBalance, DEFAULT_SETTINGS, eff, emptyDraft, evaluate, skillOf, spreadLevel, TEAM_COLORS, type Draft, type OverrideKey, type Rating } from "../lib/teams";

type SavedDraft = { id: string; name: string; data: Draft; updated_at: string };
const LOCAL = "los6.teamDraft";
const LEAD = ["—", "Helpful", "Shotcaller"];
const r0 = (n: number) => Math.round(n);

export function Teams({ auth }: { auth: Auth }) {
  const [regs, setRegs] = useState<RegistrationRow[]>([]);
  const [ratings, setRatings] = useState<Record<string, Rating>>({});
  const [drafts, setDrafts] = useState<SavedDraft[]>([]);
  const [published, setPublished] = useState<{ published_at: string | null } | null>(null);
  const [draft, setDraftState] = useState<Draft>(() => {
    try { const s = localStorage.getItem(LOCAL); if (s) return { ...emptyDraft(), ...JSON.parse(s) }; } catch {}
    return emptyDraft();
  });
  const [current, setCurrent] = useState<string | null>(null); // saved draft id being edited
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [drag, setDrag] = useState<string | null>(null);

  const setDraft = (d: Draft | ((d: Draft) => Draft)) =>
    setDraftState((prev) => {
      const next = typeof d === "function" ? d(prev) : d;
      try { localStorage.setItem(LOCAL, JSON.stringify(next)); } catch {}
      return next;
    });

  const load = useCallback(async () => {
    try {
      const [rs, rt, dr, pub] = await Promise.all([
        loadAllRegistrations(),
        supabase.from("player_ratings").select("*"),
        supabase.from("team_drafts").select("*").order("updated_at", { ascending: false }),
        supabase.from("published_teams").select("published_at").eq("id", 1).maybeSingle(),
      ]);
      if (rt.error) throw new Error(rt.error.message);
      setRegs(rs.filter((r) => r.attend_as === "player"));
      setRatings(Object.fromEntries((rt.data as Rating[]).map((r) => [r.user_id, r])));
      setDrafts((dr.data as SavedDraft[]) ?? []);
      setPublished(pub.data as any);
      setError(null);
    } catch (e: any) {
      setError(e.message);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const ids = useMemo(() => regs.map((r) => r.user_id), [regs]);
  const nameOf = useCallback((id: string) => {
    const r = regs.find((x) => x.user_id === id);
    return r?.profile ? displayName(r.profile as any) : "Unknown";
  }, [regs]);
  const ev = useMemo(() => evaluate(draft, ids, ratings), [draft, ids, ratings]);

  // ---- rating edits (shared, saved straight away) ----
  const saveRating = async (id: string, patch: Partial<Rating>) => {
    setRatings((m) => ({ ...m, [id]: { ...(m[id] ?? ({ user_id: id, leadership: 0 } as Rating)), ...patch } }));
    const { error } = await supabase.from("player_ratings").upsert({ user_id: id, ...patch, updated_at: new Date().toISOString() });
    if (error) setError(error.message);
  };

  // ---- draft edits ----
  const setSettings = (p: Partial<Draft["settings"]>) =>
    setDraft((d) => {
      const settings = { ...d.settings, ...p };
      const teams = Array.from({ length: settings.teamCount }, (_, i) => d.teams[i] ?? { name: `Team ${String.fromCharCode(65 + i)}`, color: TEAM_COLORS[i % TEAM_COLORS.length] });
      const members = Object.fromEntries(Object.entries(d.members).filter(([, t]) => t < settings.teamCount));
      return { ...d, settings, teams, members };
    });
  const moveTo = (id: string, team: number | null) =>
    setDraft((d) => {
      const members = { ...d.members };
      const partner = d.shared.find((p) => p.includes(id))?.find((x) => x !== id);
      for (const x of partner ? [id, partner] : [id]) { if (team == null) delete members[x]; else members[x] = team; }
      return { ...d, members };
    });
  const toggleLock = (id: string) => setDraft((d) => ({ ...d, locks: d.locks.includes(id) ? d.locks.filter((x) => x !== id) : [...d.locks, id] }));
  const balance = () => {
    const members = autoBalance(draft, ids, ratings);
    setDraft((d) => ({ ...d, members }));
    setMsg("Balanced. Lock the players you're happy with and press again to reshuffle the rest.");
  };
  const addRule = (kind: "together" | "apart" | "shared", a: string, b: string) =>
    a && b && a !== b && setDraft((d) => ({ ...d, [kind]: [...d[kind], [a, b]] }));
  const removeRule = (kind: "together" | "apart" | "shared", i: number) => setDraft((d) => ({ ...d, [kind]: d[kind].filter((_, j) => j !== i) }));

  // ---- saving / publishing ----
  const save = async (asNew: boolean) => {
    setError(null);
    if (!asNew && current) {
      const { error } = await supabase.from("team_drafts").update({ data: draft, updated_at: new Date().toISOString() }).eq("id", current);
      if (error) return setError(error.message);
      setMsg("Draft saved.");
    } else {
      const name = prompt("Name this draft", `Draft ${drafts.length + 1}`)?.trim();
      if (!name) return;
      const { data, error } = await supabase.from("team_drafts").insert({ name, data: draft, created_by: auth.profile?.id ?? null }).select().single();
      if (error) return setError(error.message);
      setCurrent((data as SavedDraft).id);
      setMsg(`Saved as “${name}”.`);
    }
    load();
  };
  const open = (d: SavedDraft) => { setDraft({ ...emptyDraft(d.data.settings ?? DEFAULT_SETTINGS), ...d.data }); setCurrent(d.id); setMsg(`Opened “${d.name}”.`); };
  const removeDraft = async (d: SavedDraft) => {
    if (!confirm(`Delete draft “${d.name}”?`)) return;
    await supabase.from("team_drafts").delete().eq("id", d.id);
    if (current === d.id) setCurrent(null);
    load();
  };
  const publish = async () => {
    const empty = ev.stats.filter((s) => s.size === 0).length;
    if (!confirm(`Publish these ${draft.teams.length} teams? Players will see them in the app${empty ? ` (${empty} team${empty === 1 ? " is" : "s are"} still empty)` : ""}.`)) return;
    const data = {
      teams: draft.teams.map((t, i) => ({
        name: t.name, color: t.color,
        players: ids.filter((id) => draft.members[id] === i).map((id) => {
          const r = regs.find((x) => x.user_id === id);
          return { user_id: id, name: nameOf(id), avatar: r?.profile?.avatar_url ?? null };
        }),
      })),
    };
    const { error } = await supabase.from("published_teams").update({ data, published_at: new Date().toISOString(), published_by: auth.profile?.id ?? null }).eq("id", 1);
    if (error) return setError(error.message);
    setMsg("Published. Players see their team in the app now.");
    load();
  };
  const unpublish = async () => {
    if (!confirm("Hide the published teams from players?")) return;
    await supabase.from("published_teams").update({ data: null, published_at: null }).eq("id", 1);
    load();
  };

  /** Empty every team (everyone back on the bench) and drop the locks. Names, colours,
   * rules and ratings stay. Only the working copy changes: published teams stay as
   * they are until you publish again or unpublish. */
  const clearTeams = () => {
    const note = published?.published_at
      ? "\n\nThe teams players can see right now stay published until you press Publish again (or Unpublish)."
      : "";
    if (!confirm(`Move everyone back to the bench and remove all locks? Team names, colours and rules stay.${note}`)) return;
    setDraft((d) => ({ ...d, members: {}, locks: [] }));
    setCurrent(null);
    setMsg("Teams cleared. Press Auto-balance to start again.");
  };

  const level = spreadLevel(ev.spread);
  const maxStr = Math.max(1, ...ev.stats.map((s) => s.strength));
  const minStr = Math.min(...ev.stats.filter((s) => s.size).map((s) => s.strength), maxStr);

  const Member = ({ id, team }: { id: string; team: number | null }) => {
    const r = ratings[id];
    const st = team != null ? ev.stats[team] : null;
    const flankO = st?.openFlanks.some((g) => g.includes(id));
    const flankC = st?.closedFlanks.some((g) => g.includes(id));
    const locked = draft.locks.includes(id);
    const shared = draft.shared.find((p) => p.includes(id));
    return (
      <li className={`tb-member${drag === id ? " is-drag" : ""}`} draggable onDragStart={(e) => { setDrag(id); e.dataTransfer.setData("text/plain", id); }} onDragEnd={() => setDrag(null)}>
        <GripVertical size={14} className="tb-grip" />
        <Avatar url={regs.find((x) => x.user_id === id)?.profile?.avatar_url} name={nameOf(id)} size={26} />
        <span className="tb-name">
          <b>{nameOf(id)}</b>{(r?.leadership ?? 0) > 0 && <Crown size={13} className={`tb-crown l${r?.leadership}`} />}
          {shared && <span className="muted xs"> · shares with {nameOf(shared.find((x) => x !== id)!)}</span>}
          {team != null && <span className="muted xs tb-pos">Open: {flankO ? "flank" : "pocket"} · Closed: {flankC ? "flank" : "pocket"}</span>}
        </span>
        <span className="mono small tb-skill" title="Skill (TG + 1v1)">{r0(skillOf(r))}{r?.overrides && Object.keys(r.overrides).length > 0 && "*"}</span>
        <button className="btn btn-ghost btn-icon btn-sm" onClick={() => toggleLock(id)} title={locked ? "Unlock (auto-balance may move them)" : "Lock to this team"} disabled={team == null}>
          {locked ? <Lock size={14} /> : <LockOpen size={14} className="muted" />}
        </button>
        <select className="select tb-move" value={team ?? ""} onChange={(e) => moveTo(id, e.target.value === "" ? null : Number(e.target.value))} aria-label={`Move ${nameOf(id)}`}>
          <option value="">Bench</option>
          {draft.teams.map((t, i) => <option key={i} value={i}>{t.name}</option>)}
        </select>
      </li>
    );
  };

  const drop = (team: number | null) => (e: React.DragEvent) => {
    e.preventDefault();
    const id = e.dataTransfer.getData("text/plain") || drag;
    if (id) moveTo(id, team);
    setDrag(null);
  };

  return (
    <>
      {error && <p className="error-text small" role="alert">{error}</p>}
      <section className="card">
        <div className="card-head">
          <h2 className="card-title"><Users size={16} /> Team builder</h2>
          <span className="spacer" />
          {published?.published_at
            ? <span className="pill pill-ok">Published {new Date(published.published_at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
            : <span className="pill">Not published</span>}
        </div>
        <div className="card-body stack">
          <div className="tb-settings">
            <label className="field">Teams<input className="input" type="number" min={2} max={8} value={draft.settings.teamCount} onChange={(e) => setSettings({ teamCount: Math.max(2, Math.min(8, Number(e.target.value) || 2)) })} /></label>
            <label className="field">Players per team<input className="input" type="number" min={1} max={8} value={draft.settings.teamSize} onChange={(e) => setSettings({ teamSize: Math.max(1, Math.min(8, Number(e.target.value) || 4)) })} /></label>
            <fieldset className="tb-mix">
              <legend className="field">Map mix (how much each counts)</legend>
              {(["open", "closed", "nomad"] as const).map((k) => (
                <label key={k} className="small">{k === "open" ? "Open (Arabia)" : k === "closed" ? "Closed (Arena, Hideout)" : "Nomad"}
                  <input type="range" min={0} max={4} step={1} value={draft.settings.weights[k]} onChange={(e) => setSettings({ weights: { ...draft.settings.weights, [k]: Number(e.target.value) } })} />
                  <span className="mono xs">{draft.settings.weights[k]}</span>
                </label>
              ))}
            </fieldset>
            <label className="field">Shotcaller worth<span className="row"><input className="input" style={{ width: 90 }} type="number" min={0} max={200} step={10} value={draft.settings.leaderPoints} onChange={(e) => setSettings({ leaderPoints: Number(e.target.value) || 0 })} /><span className="muted xs">points</span></span></label>
            <label className="reg-check small"><input type="checkbox" checked={draft.settings.needLeader} onChange={(e) => setSettings({ needLeader: e.target.checked })} /> Every team gets a leader</label>
          </div>
          <div className="row">
            <button className="btn btn-primary" onClick={balance}><Shuffle size={15} /> Auto-balance</button>
            <button className="btn" onClick={() => save(false)} disabled={!current}><Save size={15} /> Save</button>
            <button className="btn" onClick={() => save(true)}><Plus size={15} /> Save as new draft</button>
            <button className="btn" onClick={clearTeams} disabled={!Object.keys(draft.members).length && !draft.locks.length}><Trash2 size={15} /> Clear teams</button>
            <span className="spacer" />
            {published?.published_at && <button className="btn btn-ghost" onClick={unpublish}>Unpublish</button>}
            <button className="btn btn-primary" onClick={publish}><Send size={15} /> Publish</button>
          </div>
          {drafts.length > 0 && (
            <div className="row tb-drafts">
              <span className="muted xs">Drafts:</span>
              {drafts.map((d) => (
                <span key={d.id} className={`tb-draft${current === d.id ? " is-on" : ""}`}>
                  <button className="btn btn-sm btn-ghost" onClick={() => open(d)}>{d.name}</button>
                  <button className="btn btn-ghost btn-icon btn-sm" aria-label={`Delete ${d.name}`} onClick={() => removeDraft(d)}><X size={12} /></button>
                </span>
              ))}
            </div>
          )}
          {msg && <p className="muted small">{msg}</p>}
        </div>
      </section>

      <Guide settings={draft.settings} />

      <section className="card tb-meter">
        <div className="card-head">
          <h2 className="card-title">Balance</h2>
          <span className="spacer" />
          <span className={`pill pill-${level === "ok" ? "ok" : level === "warn" ? "warn" : "live"}`}>
            {r0(ev.spread)} points between strongest and weakest · {level === "ok" ? "well balanced" : level === "warn" ? "close" : "unbalanced"}
          </span>
        </div>
        <div className="card-body">
          {draft.teams.map((t, i) => {
            const s = ev.stats[i];
            const span = Math.max(1, maxStr - minStr + 60);
            return (
              <div key={i} className="tb-bar">
                <span className="tb-bar-name"><i style={{ background: t.color }} />{t.name}</span>
                <span className="tb-bar-track"><i style={{ width: `${s.size ? ((s.strength - minStr + 30) / span) * 100 : 0}%`, background: t.color }} /></span>
                <span className="mono small">{s.size ? r0(s.strength) : "—"}</span>
              </div>
            );
          })}
          {ev.broken.length > 0 && <p className="error-text small">{ev.broken.map((b) => `${nameOf(b.a)} & ${nameOf(b.b)} should be ${b.kind === "together" ? "together" : "apart"}`).join(" · ")}</p>}
        </div>
      </section>

      <div className="tb-grid">
        {draft.teams.map((t, i) => {
          const s = ev.stats[i];
          const members = ids.filter((id) => draft.members[id] === i);
          return (
            <section key={i} className="card tb-team" style={{ ["--c" as any]: t.color }} onDragOver={(e) => e.preventDefault()} onDrop={drop(i)}>
              <div className="tb-team-head">
                <input type="color" className="input-color" value={t.color} onChange={(e) => setDraft((d) => ({ ...d, teams: d.teams.map((x, j) => (j === i ? { ...x, color: e.target.value } : x)) }))} aria-label="Team colour" />
                <input className="input tb-team-name" value={t.name} onChange={(e) => setDraft((d) => ({ ...d, teams: d.teams.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) }))} aria-label="Team name" />
                <span className="mono tb-team-str">{s.size ? r0(s.strength) : "—"}</span>
              </div>
              <div className="tb-team-stats muted xs">
                {s.size ? <>Open {r0(s.open)} · Closed {r0(s.closed)} · Nomad {r0(s.nomad)} · avg skill {r0(s.avgSkill)}{s.leaders ? ` · ${s.leaders} leader${s.leaders === 1 ? "" : "s"}` : ""}</> : "Drag players here"}
              </div>
              {ev.warnings[i].length > 0 && <div className="tb-warn">{ev.warnings[i].map((w) => <span key={w} className="pill pill-warn">{w}</span>)}</div>}
              <ul className="tb-members">{members.map((id) => <Member key={id} id={id} team={i} />)}</ul>
              {s.size > 0 && <Breakdown s={s} settings={draft.settings} nameOf={nameOf} />}
            </section>
          );
        })}
        <section className="card tb-team tb-bench" onDragOver={(e) => e.preventDefault()} onDrop={drop(null)}>
          <div className="tb-team-head"><b>Bench / subs</b><span className="spacer" /><span className="muted xs">{ids.filter((id) => draft.members[id] == null).length}</span></div>
          <ul className="tb-members">{ids.filter((id) => draft.members[id] == null).map((id) => <Member key={id} id={id} team={null} />)}</ul>
        </section>
      </div>

      <section className="card">
        <div className="card-head"><h2 className="card-title">Rules</h2></div>
        <div className="card-body tb-rules">
          {(["together", "apart", "shared"] as const).map((kind) => (
            <RuleList key={kind} kind={kind} pairs={draft[kind]} ids={ids} nameOf={nameOf} onAdd={(a, b) => addRule(kind, a, b)} onRemove={(i) => removeRule(kind, i)} />
          ))}
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <h2 className="card-title">Players & ratings</h2>
          <span className="spacer" />
          <span className="muted xs">Computed on {(() => { const d = Object.values(ratings).map((r) => (r as any).computed_at).filter(Boolean).sort().pop(); return d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "—"; })()} (local analysis)</span>
        </div>
        <div className="card-body">
          <div className="tbl-wrap">
            <table className="tbl tb-ratings">
              <thead><tr><th>Player</th><th className="num">TG</th><th className="num">1v1</th><th className="num">Skill</th><th>Leadership</th><th className="num">Open flank</th><th className="num">Open pocket</th><th className="num">Closed flank</th><th className="num">Closed pocket</th><th className="num">Nomad</th><th>Notes</th><th /></tr></thead>
              <tbody>
                {[...ids].sort((a, b) => skillOf(ratings[b]) - skillOf(ratings[a])).map((id) => {
                  const r = ratings[id];
                  const ov = r?.overrides ?? {};
                  const setOv = (k: OverrideKey, v: number | null) => {
                    const next = { ...ov };
                    if (v == null) delete next[k]; else next[k] = v;
                    saveRating(id, { overrides: next, ...(k === "skill" ? { skill_override: null } : {}) });
                  };
                  const cell = (k: OverrideKey, n?: number | null) => (
                    <td className="num"><NumInput value={eff(r, k)} computed={(r?.[k] as number | null) ?? null} edited={ov[k] != null || (k === "skill" && (ov.tg != null || ov.solo != null || r?.skill_override != null))}
                      few={n != null && n < 8} games={n} onCommit={(v) => setOv(k, v)} bold={k === "skill"} /></td>
                  );
                  return (
                    <tr key={id}>
                      <td><b>{nameOf(id)}</b>{!r && <div className="muted xs">no computed rating</div>}</td>
                      {cell("tg")}
                      {cell("solo")}
                      {cell("skill")}
                      <td>
                        <select className="select" value={r?.leadership ?? 0} onChange={(e) => saveRating(id, { leadership: Number(e.target.value) })}>
                          {LEAD.map((l, i) => <option key={i} value={i}>{l}</option>)}
                        </select>
                      </td>
                      {cell("open_flank", r?.open_flank_n)}
                      {cell("open_pocket", r?.open_pocket_n)}
                      {cell("closed_flank", r?.closed_flank_n)}
                      {cell("closed_pocket", r?.closed_pocket_n)}
                      {cell("nomad", r?.nomad_n)}
                      <td className="small"><NoteInput value={r?.admin_note ?? ""} onCommit={(v) => saveRating(id, { admin_note: v || null })} /></td>
                      <td>{(Object.keys(ov).length > 0 || r?.skill_override != null) && <button className="btn btn-ghost btn-sm" onClick={() => saveRating(id, { overrides: {}, skill_override: null })} title="Back to the computed values">Reset</button>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="muted xs" style={{ marginTop: 8 }}>Every number can be edited: click it, type, press Enter (empty = back to computed). Edited values are underlined in gold; hover one to see the computed value. Editing TG or 1v1 re-blends Skill (60/40) unless Skill itself is edited; changing Skill shifts the position scores you haven't edited by the same amount. Grey = based on under 8 games. Re-running the analysis never overwrites edits. Ratings and notes are admin-only.</p>
        </div>
      </section>
    </>
  );
}

const W = (s: Draft["settings"]) => s.weights.open + s.weights.closed + s.weights.nomad || 1;
const pct = (n: number, s: Draft["settings"]) => `${Math.round((100 * n) / W(s))}%`;

/** How one team's strength number is built, step by step. */
function Breakdown({ s, settings, nameOf }: { s: ReturnType<typeof evaluate>["stats"][number]; settings: Draft["settings"]; nameOf: (id: string) => string }) {
  const who = (ids: string[]) => ids.map(nameOf).join(" / ");
  const Line = ({ title, l, weight }: { title: string; l: { value: number; slots: { ids: string[]; role: string; score: number }[] }; weight: number }) => (
    <div className="tb-bd-block">
      <div className="tb-bd-head"><b>{title}</b><span className="muted xs">counts {pct(weight, settings)}</span><span className="spacer" /><span className="mono">{r0(l.value)}</span></div>
      <ul>{l.slots.map((x, k) => <li key={k}><span className={`tb-role ${x.role}`}>{x.role}</span> {who(x.ids)} <span className="mono">{r0(x.score)}</span></li>)}</ul>
      <div className="muted xs">best of every flank/pocket split · average of {l.slots.length} slots</div>
    </div>
  );
  const w = settings.weights;
  return (
    <details className="tb-bd">
      <summary className="small">How {r0(s.strength)} is calculated</summary>
      <Line title="Open (Arabia)" l={s.openLineup} weight={w.open} />
      <Line title="Closed (Arena, Hideout)" l={s.closedLineup} weight={w.closed} />
      <div className="tb-bd-block">
        <div className="tb-bd-head"><b>Nomad</b><span className="muted xs">counts {pct(w.nomad, settings)}</span><span className="spacer" /><span className="mono">{r0(s.nomad)}</span></div>
        <ul>{s.nomadScores.map((x, k) => <li key={k}>{who(x.ids)} <span className="mono">{r0(x.score)}</span></li>)}</ul>
        <div className="muted xs">average (no fixed positions)</div>
      </div>
      <div className="tb-bd-sum mono small">
        ({r0(s.open)} × {w.open} + {r0(s.closed)} × {w.closed} + {r0(s.nomad)} × {w.nomad}) ÷ {W(settings)} = {r0(s.base)}
        <br />+ leadership {r0(s.leadBonus)}{s.leadLevels.length ? ` (${s.leadLevels.map((l) => (l === 2 ? "shotcaller" : "helpful")).join(", ")})` : " (no leaders)"}
        <br /><b>= {r0(s.strength)}</b>
      </div>
    </details>
  );
}

/** Every formula the builder uses, with the current settings filled in. */
function Guide({ settings }: { settings: Draft["settings"] }) {
  const w = settings.weights;
  return (
    <details className="card tb-guide">
      <summary className="card-head"><h2 className="card-title">How the numbers work</h2><span className="muted xs">formulas, sources and how auto-balance decides</span></summary>
      <div className="card-body tb-guide-body">
        <section>
          <h3>1 · Where the numbers come from</h3>
          <p>Computed on the organiser's PC by <code>services/replays/analysis/player_scores.py</code> (full detail per game in <code>LOS6-player-scores.xlsx</code>, sheets Summary, Games and Method), then uploaded. Admin edits are stored separately and always win.</p>
          <ul>
            <li><b>TG</b>: current team-game ladder rating (aoe2companion), highest of the player's linked accounts.</li>
            <li><b>1v1</b>: current 1v1 ladder rating; only used if 30+ ranked 1v1 games and one in the last year.</li>
            <li><b>Games used</b>: 4v4 random-map games, ranked and lobby, Dark Age start, 10+ minutes, from the last year (3 years for players with under 20 games). Open = Arabia, closed = Arena + Hideout, nomad = Land Nomad + African Clearing.</li>
            <li><b>Flank / pocket</b>: from each game's recorded start positions (the two ends of the team's line are flanks). Replays only exist for about 4 months, so position splits use that period.</li>
          </ul>
        </section>
        <section>
          <h3>2 · Skill</h3>
          <p className="tb-formula">Skill = 60% × TG + 40% × 1v1</p>
          <p className="muted small">1v1 measures individual play; TG undersells strong players who often play on weaker teams. Without an established 1v1, Skill = TG.</p>
        </section>
        <section>
          <h3>3 · Map and position scores</h3>
          <p className="tb-formula">expected win = 1 ÷ (1 + 10^((their team avg − our team avg) ÷ 400))</p>
          <p className="tb-formula">edge = (wins − sum of expected wins) ÷ games</p>
          <p className="tb-formula">score = Skill + edge × 695 × games ÷ (games + 15)</p>
          <p className="muted small">Each game's expected result already accounts for how strong both teams were, so losing with weak teammates doesn't hurt. 695: near a 50/50 game, +1% win chance ≈ +7 rating points. The games ÷ (games + 15) factor keeps small samples near Skill: 5 games count 25%, 15 games 50%, 45 games 75%. Grey numbers = under 8 games. Missing position → the map type's overall score → Skill.</p>
        </section>
        <section>
          <h3>4 · Team strength</h3>
          <p className="tb-formula">open / closed = best lineup: try every pair as the 2 flanks, rest pocket, keep the highest; average of the slots</p>
          <p className="tb-formula">nomad = average of the players' nomad scores</p>
          <p className="tb-formula">base = (open × {w.open} + closed × {w.closed} + nomad × {w.nomad}) ÷ {W(settings)}</p>
          <p className="tb-formula">leadership = (best leader + ½ × second leader) × {settings.leaderPoints} ÷ 2 &nbsp;(shotcaller = 2, helpful = 1)</p>
          <p className="tb-formula">strength = base + leadership</p>
          <p className="muted small">So a shotcaller adds {settings.leaderPoints} points, a helpful leader {settings.leaderPoints / 2}; a third leader adds nothing. Map mix now: open {pct(w.open, settings)}, closed {pct(w.closed, settings)}, nomad {pct(w.nomad, settings)}. Open any team's “How … is calculated” to see its numbers plugged in.</p>
        </section>
        <section>
          <h3>5 · Auto-balance</h3>
          <ol className="small">
            <li>Locked players stay where they are; players sharing a slot move as one (their numbers averaged).</li>
            <li>Everyone else is snake-drafted by Skill (1→{settings.teamCount}, then {settings.teamCount}→1, …) to fill {settings.teamCount} teams of {settings.teamSize}; extra players go to the bench.</li>
            <li>Then 30,000 random swaps are tried (simulated annealing): a swap is kept if it makes teams more even, and sometimes even if not, to escape dead ends. The most even result wins.</li>
          </ol>
          <p className="tb-formula">unevenness = spread of strengths (standard deviation) + ½ × (strongest − weakest) + 1000 per broken together/apart rule{settings.needLeader ? " + 150 per team without a leader (when there are enough leaders)" : ""}</p>
          <p className="muted small">Press it again for a different, equally fair split. Balance meter: within 30 points = well balanced, 30–70 = close, more = unbalanced.</p>
        </section>
        <section>
          <h3>6 · Your edits</h3>
          <ul className="small">
            <li>Any number in the ratings table can be changed; edited ones are underlined in gold (hover for the computed value).</li>
            <li>Editing TG or 1v1 re-blends Skill (60/40). Editing Skill moves every position score you haven't edited by the same amount.</li>
            <li>Re-running the analysis updates the computed numbers only; edits, leadership and notes stay.</li>
          </ul>
        </section>
      </div>
    </details>
  );
}

function RuleList({ kind, pairs, ids, nameOf, onAdd, onRemove }: { kind: "together" | "apart" | "shared"; pairs: [string, string][]; ids: string[]; nameOf: (id: string) => string; onAdd: (a: string, b: string) => void; onRemove: (i: number) => void }) {
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const title = kind === "together" ? "Keep together" : kind === "apart" ? "Keep apart" : "Share one slot";
  const hint = kind === "shared" ? "e.g. two people who'll take turns; their ratings are averaged" : kind === "together" ? "always on the same team" : "never on the same team";
  const sorted = [...ids].sort((x, y) => nameOf(x).localeCompare(nameOf(y)));
  return (
    <div className="tb-rule">
      <b className="small">{title}</b> <span className="muted xs">{hint}</span>
      <ul>{pairs.map(([x, y], i) => <li key={i} className="small">{nameOf(x)} & {nameOf(y)} <button className="btn btn-ghost btn-icon btn-sm" onClick={() => onRemove(i)} aria-label="Remove"><Trash2 size={13} /></button></li>)}</ul>
      <div className="row">
        <select className="select" value={a} onChange={(e) => setA(e.target.value)}><option value="">Player…</option>{sorted.map((id) => <option key={id} value={id}>{nameOf(id)}</option>)}</select>
        <select className="select" value={b} onChange={(e) => setB(e.target.value)}><option value="">Player…</option>{sorted.map((id) => <option key={id} value={id}>{nameOf(id)}</option>)}</select>
        <button className="btn btn-sm" disabled={!a || !b || a === b} onClick={() => { onAdd(a, b); setA(""); setB(""); }}><Plus size={13} /> Add</button>
      </div>
    </div>
  );
}

/** An editable rating number. Empty = back to the computed value. */
function NumInput({ value, computed, edited, few, games, bold, onCommit }: {
  value: number | null; computed: number | null; edited: boolean; few?: boolean; games?: number | null; bold?: boolean; onCommit: (v: number | null) => void;
}) {
  const [v, setV] = useState(value == null ? "" : String(value));
  useEffect(() => setV(value == null ? "" : String(value)), [value]);
  const commit = () => {
    const n = v.trim() ? Number(v) : null;
    if (n === value) return;
    if (n == null || n === computed) onCommit(null);
    else if (n >= 300 && n <= 3500) onCommit(n);
    else setV(value == null ? "" : String(value));
  };
  const title = [edited ? `edited · computed ${computed ?? "—"}` : "computed", games != null ? `${games} games` : null].filter(Boolean).join(" · ");
  return (
    <input className={`input mono tb-num${edited ? " is-edited" : ""}${few && !edited ? " is-few" : ""}${bold ? " is-bold" : ""}`} inputMode="numeric" placeholder="—" value={v} title={title}
      onChange={(e) => setV(e.target.value.replace(/\D/g, ""))} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} aria-label="Rating" />
  );
}

function NoteInput({ value, onCommit }: { value: string; onCommit: (v: string) => void }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return <input className="input" value={v} placeholder="Note" onChange={(e) => setV(e.target.value)} onBlur={() => v !== value && onCommit(v.trim())} aria-label="Note" />;
}
