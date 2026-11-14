// Dashboard → Teams: admins sort players into tiers (A, B, C, ordered best first) on
// the tier board, then drag them into teams (or auto-balance) and compare the teams'
// strength: tier plus place inside the tier (see lib/teams.ts). Drafts
// can be saved and published; only the published snapshot (names, no tiers) is
// visible to players.

import { ask } from "../lib/confirm";
import { GripVertical, Lock, LockOpen, Plus, Save, Send, Trash2, Users, Wand2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Avatar } from "./Portal";
import { displayName, supabase, type Auth } from "../lib/auth";
import { lockTeams, unlockTeams } from "../lib/publishedTeams";
import { TeamCrest } from "../lib/teamLogos";
import { loadAllRegistrations, type RegistrationRow } from "../lib/registration";
import {
  autoBalance, emptyDraft, fmt, normSettings, overlaps, places, spread, teamMeta, teamStats, tierBase, tierLists, TIERS, values,
  type Draft, type Place, type Tier, type TierRow,
} from "../lib/teams";

type SavedDraft = { id: string; name: string; data: Draft; updated_at: string };
import { offerUndo } from "../lib/undo";
import { PeopleCard } from "../components/People";

const LOCAL = "los6.teamDraft.v2";
const TIER_HINT: Record<Tier, string> = { S: "elite", A: "strong", B: "solid", C: "developing" };

export function Teams({ auth }: { auth: Auth }) {
  const [regs, setRegs] = useState<RegistrationRow[]>([]);
  const [rows, setRows] = useState<Record<string, TierRow>>({});
  const [drafts, setDrafts] = useState<SavedDraft[]>([]);
  const [published, setPublished] = useState<{ data?: unknown; published_at: string | null; published_by?: string | null; locked_at: string | null } | null>(null);
  const [draft, setDraftState] = useState<Draft>(() => {
    try { const s = localStorage.getItem(LOCAL); if (s) { const d = JSON.parse(s); return { ...emptyDraft(), ...d, settings: normSettings(d.settings) }; } } catch {}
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
        supabase.from("player_ratings").select("user_id, tier, tier_order"),
        supabase.from("team_drafts").select("*").order("updated_at", { ascending: false }),
        supabase.from("published_teams").select("data, published_at, published_by, locked_at").eq("id", 1).maybeSingle(),
      ]);
      if (rt.error) throw new Error(rt.error.message);
      setRegs(rs.filter((r) => r.attend_as === "player"));
      setRows(Object.fromEntries((rt.data as TierRow[]).map((r) => [r.user_id, r])));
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
  const lists = useMemo(() => tierLists(ids, rows), [ids, rows]);
  const place = useMemo(() => places(lists), [lists]);
  const value = useMemo(() => values(lists, draft.settings), [lists, draft.settings]);
  const base = tierBase(draft.settings.gaps);
  const stats = useMemo(() => teamStats(draft, ids, place, value), [draft, ids, place, value]);

  // ---- tiers (shared between admins, saved straight away) ----
  /** Move a player into a tier (null = unranked), before `before` or at the end; renumbers the tiers it touched. */
  const setTier = async (id: string, tier: Tier | null, before?: string) => {
    if (before === id) return;
    const from = rows[id]?.tier ?? null;
    const next = { S: [...lists.S], A: [...lists.A], B: [...lists.B], C: [...lists.C] };
    if (from) next[from] = next[from].filter((x) => x !== id);
    if (tier) {
      const at = before ? next[tier].indexOf(before) : -1;
      next[tier].splice(at < 0 ? next[tier].length : at, 0, id);
    }
    const patch: TierRow[] = [];
    for (const t of new Set([from, tier])) if (t) next[t].forEach((x, i) => patch.push({ user_id: x, tier: t, tier_order: i + 1 }));
    if (!tier) patch.push({ user_id: id, tier: null, tier_order: null });
    const was = patch.map((p) => rows[p.user_id] ?? { user_id: p.user_id, tier: null, tier_order: null });
    setRows((m) => ({ ...m, ...Object.fromEntries(patch.map((p) => [p.user_id, p])) }));
    const now = new Date().toISOString();
    const { error } = await supabase.from("player_ratings").upsert(patch.map((p) => ({ ...p, updated_at: now })));
    if (error) return setError(error.message);
    offerUndo(`${nameOf(id)} moved to ${tier ? `tier ${tier}` : "unranked"}`, async () => {
      setRows((m) => ({ ...m, ...Object.fromEntries(was.map((p) => [p.user_id, p])) }));
      const r = await supabase.from("player_ratings").upsert(was.map((p) => ({ user_id: p.user_id, tier: p.tier, tier_order: p.tier_order, updated_at: new Date().toISOString() })));
      if (r.error) throw new Error(r.error.message);
    });
  };
  /** A change to the working copy of the teams, with an undo back to how it was. */
  const edit = (text: string, fn: (d: Draft) => Draft) => {
    const prev = draft;
    setDraft(fn);
    offerUndo(text, () => setDraft(prev));
  };

  // ---- draft edits ----
  const setSettings = (p: Partial<Draft["settings"]>) =>
    setDraft((d) => {
      const settings = { ...d.settings, ...p };
      const teams = Array.from({ length: settings.teamCount }, (_, i) => d.teams[i] ?? teamMeta(i));
      const members = Object.fromEntries(Object.entries(d.members).filter(([, t]) => t < settings.teamCount));
      return { ...d, settings, teams, members, locks: d.locks.filter((id) => members[id] != null) };
    });
  const moveTo = (id: string, team: number | null) =>
    edit(`${nameOf(id)} moved to ${team == null ? "the bench" : draft.teams[team]?.name ?? `team ${team + 1}`}`, (d) => {
      const members = { ...d.members };
      if (team == null) delete members[id]; else members[id] = team;
      return { ...d, members, locks: team == null ? d.locks.filter((x) => x !== id) : d.locks };
    });
  const toggleLock = (id: string) => edit(`${nameOf(id)} ${draft.locks.includes(id) ? "unpinned" : "pinned"}`, (d) => ({ ...d, locks: d.locks.includes(id) ? d.locks.filter((x) => x !== id) : [...d.locks, id] }));
  const balance = () => {
    if (!TIERS.some((t) => lists[t].length)) return setMsg("Put players in tiers first.");
    edit("Teams balanced", (d) => ({ ...d, members: autoBalance(d, ids, lists, value) }));
    setMsg("Balanced: each tier spread across the teams, then the closest total strengths. Pinned players stayed; the lowest-ranked players are left on the bench as subs. Press again for another equally even split, or pin the players you're happy with first.");
  };

  // ---- saving / publishing ----
  const save = async (asNew: boolean) => {
    setError(null);
    if (!asNew && current) {
      const old = drafts.find((x) => x.id === current);
      const id = current;
      const { error } = await supabase.from("team_drafts").update({ data: draft, updated_at: new Date().toISOString() }).eq("id", id);
      if (error) return setError(error.message);
      setMsg("Draft saved.");
      if (old) offerUndo(`Draft “${old.name}” saved over`, async () => {
        const r = await supabase.from("team_drafts").update({ data: old.data, updated_at: new Date().toISOString() }).eq("id", id);
        if (r.error) throw new Error(r.error.message);
        load();
      });
    } else {
      const name = prompt("Name this draft", `Draft ${drafts.length + 1}`)?.trim();
      if (!name) return;
      const { data, error } = await supabase.from("team_drafts").insert({ name, data: draft, created_by: auth.profile?.id ?? null }).select().single();
      if (error) return setError(error.message);
      setCurrent((data as SavedDraft).id);
      setMsg(`Saved as “${name}”.`);
      offerUndo(`Draft “${name}” saved`, async () => {
        const r = await supabase.from("team_drafts").delete().eq("id", (data as SavedDraft).id);
        if (r.error) throw new Error(r.error.message);
        load();
      });
    }
    load();
  };
  const open = (d: SavedDraft) => {
    const settings = normSettings(d.data.settings);
    setDraft({ ...emptyDraft(settings), teams: d.data.teams ?? emptyDraft(settings).teams, members: d.data.members ?? {}, locks: d.data.locks ?? [] });
    setCurrent(d.id);
    setMsg(`Opened “${d.name}”.`);
  };
  const removeDraft = async (d: SavedDraft) => {
    const { data: full } = await supabase.from("team_drafts").select("*").eq("id", d.id);
    const { error } = await supabase.from("team_drafts").delete().eq("id", d.id);
    if (error) return setError(error.message);
    if (current === d.id) setCurrent(null);
    load();
    offerUndo(`Draft “${d.name}” deleted`, async () => {
      const r = await supabase.from("team_drafts").insert(full ?? []);
      if (r.error) throw new Error(r.error.message);
      load();
    });
  };
  const publish = async () => {
    const empty = stats.filter((s) => s.size === 0).length;
    if (!(await ask(`Publish these ${draft.teams.length} teams? Players will see them in the app${empty ? ` (${empty} team${empty === 1 ? " is" : "s are"} still empty)` : ""}.`))) return;
    // names and avatars only, in alphabetical order: tiers, strengths and the ranking order stay admin-only
    const data = {
      teams: draft.teams.map((t, i) => ({
        name: t.name, color: t.color,
        players: stats[i].members.map((id) => {
          const r = regs.find((x) => x.user_id === id);
          return { user_id: id, name: nameOf(id), avatar: r?.profile?.avatar_url ?? null, photo: r?.profile?.photo_url ?? null };
        }).sort((a, b) => a.name.localeCompare(b.name)),
      })),
    };
    const before = { data: published?.data ?? null, published_at: published?.published_at ?? null, published_by: published?.published_by ?? null };
    const { error } = await supabase.from("published_teams").update({ data, published_at: new Date().toISOString(), published_by: auth.profile?.id ?? null }).eq("id", 1);
    if (error) return setError(error.message);
    setMsg("Published. Players see their team in the app now.");
    load();
    offerUndo("Teams published", async () => {
      const r = await supabase.from("published_teams").update(before).eq("id", 1);
      if (r.error) throw new Error(r.error.message);
      load();
    });
  };
  const unpublish = async () => {
    if (!(await ask("Hide the published teams from players?"))) return;
    const before = { data: published?.data ?? null, published_at: published?.published_at ?? null };
    const { error } = await supabase.from("published_teams").update({ data: null, published_at: null }).eq("id", 1);
    if (error) return setError(error.message);
    load();
    offerUndo("Teams hidden from players", async () => {
      const r = await supabase.from("published_teams").update(before).eq("id", 1);
      if (r.error) throw new Error(r.error.message);
      load();
    });
  };
  /** Everyone back on the bench. Only the working copy changes: published teams stay until you publish again. */
  const clearTeams = async () => {
    const note = published?.published_at ? "\n\nThe teams players can see right now stay published until you press Publish again (or Unpublish)." : "";
    if (!(await ask(`Move everyone back to the bench and remove the pins? Team names and colours stay.${note}`))) return;
    edit("Teams cleared (everyone on the bench)", (d) => ({ ...d, members: {}, locks: [] }));
    setCurrent(null);
    setMsg("Teams cleared.");
  };

  // ---- official lock: shared by all admins, enforced in the database ----
  const locked = !!published?.locked_at;
  const lock = async () => {
    if (!(await ask("Lock the teams as official?\n\nNobody (admins and crew included) can change, republish or unpublish them until someone presses Unlock."))) return;
    try { await lockTeams(auth.profile?.id ?? null); setMsg("Teams locked. They're official now."); load(); offerUndo("Teams locked as official", async () => { await unlockTeams(); load(); }); } catch (e: any) { setError(e.message); }
  };
  const unlock = async () => {
    if (!(await ask("Unlock the official teams?\n\nOnly do this to correct a mistake. Players keep seeing the published teams until you publish again."))) return;
    try { await unlockTeams(); setMsg("Teams unlocked. Lock them again once you're done."); load(); offerUndo("Teams unlocked", async () => { await lockTeams(auth.profile?.id ?? null); load(); }); } catch (e: any) { setError(e.message); }
  };

  // ---- drag and drop: the same player chip can be dropped on a tier or a team ----
  const dragged = (e: React.DragEvent) => e.dataTransfer.getData("text/plain") || drag;
  const dropOnTier = (tier: Tier | null, before?: string) => (e: React.DragEvent) => {
    e.preventDefault(); e.stopPropagation();
    const id = dragged(e);
    if (id) setTier(id, tier, before);
    setDrag(null);
  };
  const dropOnTeam = (team: number | null) => (e: React.DragEvent) => {
    e.preventDefault();
    const id = dragged(e);
    if (id) moveTo(id, team);
    setDrag(null);
  };
  const allow = (e: React.DragEvent) => e.preventDefault();

  const chip = (id: string, onDrop?: (e: React.DragEvent) => void, children?: React.ReactNode) => (
    <li key={id} className={`tb-chip${drag === id ? " is-drag" : ""}`} draggable
      onDragStart={(e) => { setDrag(id); e.dataTransfer.setData("text/plain", id); e.dataTransfer.effectAllowed = "move"; }}
      onDragEnd={() => setDrag(null)} onDragOver={onDrop ? allow : undefined} onDrop={onDrop}>
      <GripVertical size={14} className="tb-grip" />
      <PlaceTag p={place[id]} />
      <Avatar url={regs.find((x) => x.user_id === id)?.profile?.avatar_url} name={nameOf(id)} size={24} />
      <b className="tb-chip-name" title={nameOf(id)}>{nameOf(id)}</b>
      {/* strength + controls move to a second line together when the card is narrow */}
      <span className="tb-chip-ctl">
        {value[id] != null && <span className="mono xs muted" title="Strength: tier + place inside the tier">{fmt(value[id])}</span>}
        {children}
      </span>
    </li>
  );

  const pts = stats.filter((s) => s.size).map((s) => s.power);
  const overlap = overlaps(draft.settings);
  const gap = spread(stats);
  const full = stats.every((s) => s.size === draft.settings.teamSize);

  return (
    <>
      {error && <p className="error-text small" role="alert">{error}</p>}
      <PeopleCard />
      <section className="card">
        <div className="card-head">
          <h2 className="card-title"><Users size={16} /> Team builder</h2>
          <span className="spacer" />
          {locked && <span className="pill pill-ok"><Lock size={12} /> Locked · official</span>}
          {published?.published_at
            ? <span className="pill pill-ok">Published {new Date(published.published_at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
            : <span className="pill">Not published</span>}
        </div>
        <div className="card-body stack">
          {locked && (
            <div className="tb-locked-note" role="status">
              <Lock size={16} />
              <span><b>The teams are locked.</b> They're the official teams, so nothing here can be changed. Unlock only to fix a mistake, then lock again.</span>
              <button className="btn btn-sm" onClick={unlock} aria-label="Unlock the official teams"><LockOpen size={14} /> Unlock</button>
            </div>
          )}
          <div className="stack" inert={locked}>
          <p className="muted small">1 · Drag every player into a tier (S, A, B, C) and put each tier in order, best on the left. 2 · Press Auto-balance or drag players into the teams; pin the ones you want to keep and balance again. Tiers are shared with everyone on the dashboard; teams are your working copy until you save or publish.</p>
          <div className="tb-settings">
            <label className="field">Teams<input className="input" type="number" min={2} max={8} value={draft.settings.teamCount} onChange={(e) => setSettings({ teamCount: Math.max(2, Math.min(8, Number(e.target.value) || 2)) })} /></label>
            <label className="field">Players per team<input className="input" type="number" min={1} max={8} value={draft.settings.teamSize} onChange={(e) => setSettings({ teamSize: Math.max(1, Math.min(8, Number(e.target.value) || 3)) })} /></label>
            <fieldset className="tb-gaps">
              <legend className="field">Points between tiers</legend>
              {(["S", "A", "B"] as const).map((t) => (
                <label key={t} className="small">{t} over {TIERS[TIERS.indexOf(t) + 1]}
                  <input className="input mono" type="number" min={0} max={100} value={draft.settings.gaps[t]}
                    onChange={(e) => setSettings({ gaps: { ...draft.settings.gaps, [t]: Math.max(0, Math.min(100, Number(e.target.value) || 0)) } })} />
                </label>
              ))}
              <span className="muted xs">so C {base.C} · B {base.B} · A {base.A} · S {base.S}</span>
            </fieldset>
            <fieldset className="tb-gaps">
              <legend className="field">Spread inside each tier (best to worst)</legend>
              {TIERS.map((t) => {
                const w = draft.settings.spreads[t];
                return (
                  <label key={t} className="small">{t}
                    <input className="input mono" type="number" min={0} max={100} value={w}
                      onChange={(e) => setSettings({ spreads: { ...draft.settings.spreads, [t]: Math.max(0, Math.min(100, Number(e.target.value) || 0)) } })} />
                    <span className="mono xs muted">{fmt(base[t] + w / 2)} → {fmt(base[t] - w / 2)}</span>
                  </label>
                );
              })}
              {overlap.length > 0 && <span className="error-text xs">{overlap.map(([hi, lo]) => `${lo}1 reaches the last ${hi}`).join(" · ")}: lower the spread or raise the gap.</span>}
            </fieldset>
          </div>
          <div className="row">
            <button className="btn btn-primary" onClick={balance}><Wand2 size={15} /> Auto-balance</button>
            <button className="btn" onClick={() => save(false)} disabled={!current}><Save size={15} /> Save</button>
            <button className="btn" onClick={() => save(true)}><Plus size={15} /> Save as new draft</button>
            <button className="btn" onClick={clearTeams} disabled={!Object.keys(draft.members).length}><Trash2 size={15} /> Clear teams</button>
            <span className="spacer" />
            {published?.published_at && <button className="btn btn-ghost" onClick={unpublish}>Unpublish</button>}
            <button className="btn btn-primary" onClick={publish}><Send size={15} /> Publish</button>
          </div>
          </div>
          {!locked && (
            <div className="row">
              <span className="spacer" />
              <button className="btn" onClick={lock} disabled={!published?.published_at} aria-label="Lock the teams as official"
                title={published?.published_at ? "Make the published teams official: no changes until unlocked" : "Publish the teams first"}>
                <Lock size={15} /> Lock teams
              </button>
            </div>
          )}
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

      <div className="stack" inert={locked}>
      <section className="card">
        <div className="card-head">
          <h2 className="card-title">Tiers</h2>
          <span className="spacer" />
          <span className="muted xs">{TIERS.map((t) => `${t} ${lists[t].length}`).join(" · ")}{lists.none.length ? ` · ${lists.none.length} unranked` : ""}</span>
        </div>
        <div className="card-body tb-tiers">
          {[...TIERS, null].map((t) => {
            const list = t ? lists[t] : lists.none;
            return (
              <div key={t ?? "none"} className={`tb-tier t-${t ?? "none"}`} onDragOver={allow} onDrop={dropOnTier(t)}>
                <div className="tb-tier-label">
                  <span className="tb-tier-letter">{t ?? "?"}</span>
                  <span className="muted xs">{t ? `${TIER_HINT[t]} · ${base[t]}` : "unranked"}</span>
                </div>
                <ul className="tb-tier-list">
                  {list.map((id) => chip(id, t ? dropOnTier(t, id) : dropOnTier(null)))}
                  {!list.length && <li className="muted xs tb-empty">{t ? `Drop ${t}-tier players here` : "Everyone is ranked"}</li>}
                </ul>
              </div>
            );
          })}
          <p className="muted xs">Drop a player on someone to put them just before that person. Order inside a tier matters: A1 is the best A.</p>
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <h2 className="card-title">Balance</h2>
          <span className="spacer" />
          {pts.length > 0 && (
            <span className={`pill pill-${gap <= 2 ? "ok" : gap <= 5 ? "warn" : "live"}`}>
              {fmt(gap)} strength between strongest and weakest · {gap <= 2 ? "well balanced" : gap <= 5 ? "close" : "unbalanced"}{full ? "" : " · teams not full yet"}
            </span>
          )}
        </div>
        <div className="card-body tb-balance">
          {draft.teams.map((t, i) => {
            const s = stats[i];
            return (
              <div key={i} className="tb-bal-row">
                <span className="tb-bar-name"><i style={{ background: t.color }} />{t.name}</span>
                <span className="tb-bal-tags">{s.members.map((id) => <PlaceTag key={id} p={place[id]} />)}{Array.from({ length: Math.max(0, draft.settings.teamSize - s.size) }, (_, k) => <span key={k} className="tb-place t-empty">·</span>)}</span>
                <span className="mono small">{s.size ? fmt(s.power) : "—"}</span>
              </div>
            );
          })}
        </div>
      </section>

      <div className="tb-grid">
        {draft.teams.map((t, i) => {
          const s = stats[i];
          const warn = [
            ...TIERS.filter((x) => s.count[x] > 1).map((x) => `${s.count[x]} × ${x}`),
            s.unranked ? `${s.unranked} unranked` : "",
            s.size > draft.settings.teamSize ? `${s.size - draft.settings.teamSize} too many` : "",
          ].filter(Boolean);
          return (
            <section key={i} className="card tb-team" style={{ ["--c" as any]: t.color }} onDragOver={allow} onDrop={dropOnTeam(i)}>
              <div className="tb-team-head">
                <input type="color" className="input-color" value={t.color} onChange={(e) => setDraft((d) => ({ ...d, teams: d.teams.map((x, j) => (j === i ? { ...x, color: e.target.value } : x)) }))} aria-label="Team colour" />
                <TeamCrest name={t.name} className="tb-team-crest" />
                <input className="input tb-team-name" value={t.name} onChange={(e) => setDraft((d) => ({ ...d, teams: d.teams.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) }))} aria-label="Team name" />
                <span className="mono tb-team-str" title="Total strength">{s.size ? fmt(s.power) : "—"}</span>
              </div>
              <div className="muted xs">{s.size}/{draft.settings.teamSize} players · {TIERS.map((x) => `${s.count[x]}${x}`).join(" ")}</div>
              {warn.length > 0 && <div className="tb-warn">{warn.map((w) => <span key={w} className="pill pill-warn">{w}</span>)}</div>}
              <ul className="tb-members">
                {s.members.map((id) => chip(id, undefined, (<>
                  <button className="btn btn-ghost btn-icon btn-sm" onClick={() => toggleLock(id)} title={draft.locks.includes(id) ? "Unpin (auto-balance may move them)" : "Pin to this team"}>
                    {draft.locks.includes(id) ? <Lock size={14} /> : <LockOpen size={14} className="muted" />}
                  </button>
                  <select className="select tb-move" value={i} onChange={(e) => moveTo(id, e.target.value === "" ? null : Number(e.target.value))} aria-label={`Move ${nameOf(id)}`}>
                    <option value="">Bench</option>
                    {draft.teams.map((x, j) => <option key={j} value={j}>{x.name}</option>)}
                  </select>
                </>)))}
                {!s.size && <li className="muted xs tb-empty">Drag players here</li>}
              </ul>
            </section>
          );
        })}
        <section className="card tb-team tb-bench" onDragOver={allow} onDrop={dropOnTeam(null)}>
          <div className="tb-team-head"><b>Bench / subs</b><span className="spacer" /><span className="muted xs">{ids.filter((id) => draft.members[id] == null).length}</span></div>
          <ul className="tb-members">
            {[...TIERS.flatMap((t) => lists[t]), ...lists.none].filter((id) => draft.members[id] == null).map((id) => chip(id, undefined, (
                <select className="select tb-move" value="" onChange={(e) => e.target.value !== "" && moveTo(id, Number(e.target.value))} aria-label={`Move ${nameOf(id)}`}>
                  <option value="">Bench</option>
                  {draft.teams.map((x, j) => <option key={j} value={j}>{x.name}</option>)}
                </select>
            )))}
          </ul>
        </section>
      </div>
      </div>
    </>
  );
}

/** "A2": tier letter + place inside the tier, coloured by tier. */
function PlaceTag({ p }: { p?: Place }) {
  return p ? <span className={`tb-place t-${p.tier}`}>{p.tier}{p.n}</span> : <span className="tb-place t-none">?</span>;
}
