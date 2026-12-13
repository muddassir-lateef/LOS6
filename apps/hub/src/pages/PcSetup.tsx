// Dashboard → PC setup: which player has their own setup on which cabin PC. Everyone needs one PC in Cabin A and one in
// Cabin B, so they can play in either cabin. The list on top says who still has to set up (soonest set first, with when
// they're expected to arrive); the grid below is every player against every cabin PC: click a box to mark it.
import { AlertTriangle, Check, Monitor, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { loadAllRegistrations, type RegistrationRow } from "../lib/registration";
import { cabinPcs, playerStatus, restorePcSetup, setPcSetup, usePcSetups, type Cabin, type PcSetup as Row } from "../lib/pcSetups";
import { usePublishedTeams } from "../lib/publishedTeams";
import { useSeries, type Series } from "../lib/series";
import { SHOW_BASE, useShowTeams } from "../lib/showTeams";
import { offerUndo } from "../lib/undo";
import { useVenueLayout } from "../lib/venue";

type Player = { id: string; name: string; team: string; color: string; teamIdx: number };
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { weekday: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Karachi" });
const hour = (t: string) => { const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`; };

export function PcSetup() {
  const teams = usePublishedTeams();
  const show = useShowTeams();
  const series = useSeries();
  const { layout } = useVenueLayout();
  const pcs = cabinPcs(layout);
  const { rows, error } = usePcSetups();
  const [regs, setRegs] = useState<RegistrationRow[]>([]);
  useEffect(() => { loadAllRegistrations().then(setRegs).catch(() => {}); }, []);
  const [scope, setScope] = useState<"tournament" | "show" | "all">("tournament");
  const [menu, setMenu] = useState<{ user: string; pc: string; note: string } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const players: Player[] = useMemo(() => {
    const t = (teams ?? []).flatMap((tm, i) => tm.players.map((p) => ({ id: p.user_id, name: p.name, team: tm.name, color: tm.color, teamIdx: i })));
    const s = show.flatMap((tm, i) => tm.players.map((p) => ({ id: p.user_id, name: p.name, team: tm.name, color: tm.color, teamIdx: SHOW_BASE + i })));
    const list = scope === "tournament" ? t : scope === "show" ? s : [...t, ...s.filter((p) => !t.some((x) => x.id === p.id))];
    return list.filter((p) => p.id);
  }, [teams, show, scope]);

  // each team's next set (not finished), to chase the soonest first
  const nextSet = useMemo(() => {
    const m = new Map<number, Series>();
    for (const s of (series ?? []).filter((x) => x.status !== "done")) for (const i of [s.team_a, s.team_b]) {
      if (i === null || i === undefined) continue;
      const cur = m.get(i);
      if (!cur || (s.starts_at ?? "9") < (cur.starts_at ?? "9")) m.set(i, s);
    }
    return m;
  }, [series]);
  const reg = useMemo(() => new Map(regs.map((r) => [r.user_id, r])), [regs]);
  const arrives = (id: string) => {
    const r = reg.get(id), today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" });
    const d = (r?.days ?? []).filter((x) => x.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0];
    if (!d) return null;
    const day = new Date(d.date + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
    return d.from ? `${day}, from ${hour(d.from)}` : day;
  };

  const all = rows ?? [];
  const status = (id: string) => playerStatus(all, id);
  const todo = players.map((p) => ({ p, st: status(p.id), next: nextSet.get(p.teamIdx) }))
    .filter((x) => x.st.missing.length)
    .sort((x, y) => (x.next?.starts_at ?? "9").localeCompare(y.next?.starts_at ?? "9") || x.p.team.localeCompare(y.p.team));
  const both = players.filter((p) => !status(p.id).missing.length).length;
  const count = (pc: string) => all.filter((r) => r.pc === pc && r.status === "done" && players.some((p) => p.id === r.user_id)).length;
  // where to send each person: the cabin's PCs with the fewest setups first, shared out down the list
  const freest = (c: Cabin, i: number) => { const l = [...pcs[c]].sort((x, y) => count(x) - count(y) || x.localeCompare(y, undefined, { numeric: true })); return l[i % l.length]; };
  const problems = all.filter((r) => r.status === "problem" && players.some((p) => p.id === r.user_id));

  const change = async (p: Player, pc: string, to: "done" | "problem" | null, note?: string | null) => {
    setMsg(null);
    try {
      const old = await setPcSetup(p.id, pc, to, note);
      offerUndo(`${p.name} on ${pc}: ${to === "done" ? "set up" : to === "problem" ? "problem" : "cleared"}`, () => restorePcSetup(p.id, pc, old));
    } catch (e) { setMsg((e as Error).message); }
  };
  const cell = (p: Player, pc: string): Row | undefined => all.find((r) => r.user_id === p.id && r.pc === pc);
  const byTeam = useMemo(() => {
    const g = new Map<string, Player[]>();
    for (const p of players) g.set(p.team, [...(g.get(p.team) ?? []), p]);
    return [...g.entries()];
  }, [players]);
  const aoe = (id: string) => reg.get(id)?.aoe_name;

  return (
    <div className="pcs">
      <section className="card pcs-intro">
        <div className="card-head"><h2 className="card-title"><Monitor size={16} /> PC setup</h2><span className="spacer" />
          <div className="seg" role="tablist" aria-label="Whose setups">
            {(["tournament", "show", "all"] as const).map((s) => <button key={s} aria-pressed={scope === s} onClick={() => setScope(s)}>{s === "tournament" ? "Tournament players" : s === "show" ? "Show match" : "Everyone"}</button>)}
          </div>
        </div>
        <p className="muted small pcs-pad">Every player sets up on one PC in <b>Cabin A</b> and one in <b>Cabin B</b> (their account logged in, hotkeys and settings, headset checked), so they can play in either cabin. Click a box in the grid to mark it. Send anyone missing a cabin to set up in a free moment.</p>
        {error && <p className="error-text small pcs-pad" role="alert">{error}</p>}
        {msg && <p className="error-text small pcs-pad" role="alert">{msg}</p>}
      </section>

      <section className="pcs-sums">
        <div className={`card pcs-sum${both === players.length && players.length ? " is-ok" : ""}`}><span className="pcs-sum-l">Ready in both cabins</span><span className="pcs-sum-v mono">{both}/{players.length}</span>
          <span className="pcs-bar"><i style={{ width: `${players.length ? (100 * both) / players.length : 0}%` }} /></span></div>
        {(["A", "B"] as Cabin[]).map((c) => {
          const n = players.filter((p) => !status(p.id).missing.includes(c)).length;
          return <div key={c} className={`card pcs-sum${n === players.length && players.length ? " is-ok" : ""}`}><span className="pcs-sum-l">Set up in Cabin {c}</span><span className="pcs-sum-v mono">{n}/{players.length}</span>
            <span className="pcs-bar"><i style={{ width: `${players.length ? (100 * n) / players.length : 0}%` }} /></span></div>;
        })}
        <div className={`card pcs-sum${problems.length ? " is-warn" : ""}`}><span className="pcs-sum-l">Problems</span><span className="pcs-sum-v mono">{problems.length}</span>
          <span className="muted xs">{problems.length ? "marked ⚠ in the grid" : "none reported"}</span></div>
      </section>

      <section className="card">
        <div className="card-head"><h2 className="card-title"><AlertTriangle size={16} /> Still to set up</h2><span className="spacer" /><span className="muted small">soonest set first</span></div>
        {rows === null ? <p className="muted small pcs-pad">Loading…</p> : !todo.length ? <p className="pcs-pad pcs-done"><Check size={16} /> {players.length ? "Everyone is set up in both cabins." : "No players yet: publish the teams first."}</p> : (
          <table className="pcs-todo">
            <thead><tr><th>Player</th><th>Needs</th><th>Their next set</th><th>Expected</th><th>Send them to</th></tr></thead>
            <tbody>{todo.map(({ p, st, next }, i) => (
              <tr key={p.id}>
                <td><span className="pcs-dot" style={{ background: p.color }} /><b>{p.name}</b> <span className="muted xs">{p.team}</span>{aoe(p.id) && <div className="muted xs">AoE: {aoe(p.id)}</div>}</td>
                <td>{st.missing.map((c) => <span key={c} className="pcs-need">Cabin {c}</span>)}{st.problems.length > 0 && <span className="pcs-need is-warn">⚠ {st.problems.map((r) => r.pc).join(", ")}</span>}</td>
                <td className="small">{next ? <>{next.code}{next.starts_at ? <span className="muted"> · {when(next.starts_at)}</span> : null}{next.status === "live" && <b className="pcs-live"> on now</b>}</> : <span className="muted">none left</span>}</td>
                <td className="small muted">{arrives(p.id) ?? "?"}</td>
                <td>{st.missing.map((c) => {
                  const pc = freest(c, i);
                  return <button key={c} className="btn btn-sm pcs-send" title={`Mark ${p.name} as set up on ${pc}`} onClick={() => void change(p, pc, "done")}><Check size={13} /> {pc} done</button>;
                })}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </section>

      <section className="card">
        <div className="card-head"><h2 className="card-title"><Monitor size={16} /> Every player, every cabin PC</h2><span className="spacer" />
          <span className="muted small"><span className="pcs-key is-done"><Check size={11} /></span> set up · <span className="pcs-key is-problem">!</span> problem · click to change</span></div>
        <div className="pcs-scroll">
          <table className="pcs-grid">
            <thead>
              <tr><th />{(["A", "B"] as Cabin[]).map((c) => <th key={c} colSpan={pcs[c].length} className={`pcs-cab is-${c}`}>Cabin {c}</th>)}<th /></tr>
              <tr><th>Player</th>{[...pcs.A, ...pcs.B].map((pc) => <th key={pc} className={`pcs-pc${pc === pcs.A[pcs.A.length - 1] ? " is-edge" : ""}`}>{pc}<small>{count(pc)}</small></th>)}<th>Status</th></tr>
            </thead>
            <tbody>
              {byTeam.map(([team, list]) => [
                <tr key={team} className="pcs-team"><td colSpan={pcs.A.length + pcs.B.length + 2}><span className="pcs-dot" style={{ background: list[0].color }} />{team}</td></tr>,
                ...list.map((p) => {
                  const st = status(p.id);
                  return (
                    <tr key={p.id}>
                      <td className="pcs-name">{p.name}{aoe(p.id) && <small className="muted"> · {aoe(p.id)}</small>}</td>
                      {[...pcs.A, ...pcs.B].map((pc) => {
                        const c = cell(p, pc), on = menu?.user === p.id && menu.pc === pc;
                        return (
                          <td key={pc} className={`pcs-cell${pc === pcs.A[pcs.A.length - 1] ? " is-edge" : ""}`}>
                            <button className={`pcs-box${c ? ` is-${c.status}` : ""}`} title={c?.note ?? (c ? "Set up" : "Not set up: click to mark")}
                              onClick={() => (c ? setMenu({ user: p.id, pc, note: c.note ?? "" }) : void change(p, pc, "done"))}>
                              {c?.status === "done" ? <Check size={13} /> : c?.status === "problem" ? "!" : ""}
                            </button>
                            {on && (
                              <div className="pcs-menu" onMouseLeave={() => setMenu(null)}>
                                <b>{p.name} · {pc}</b>
                                <button className="btn btn-sm" onClick={() => { void change(p, pc, "done"); setMenu(null); }}><Check size={13} /> Set up</button>
                                <input className="input" placeholder="What's wrong? (e.g. hotkeys missing)" value={menu.note} onChange={(e) => setMenu({ ...menu, note: e.target.value })} />
                                <button className="btn btn-sm" onClick={() => { void change(p, pc, "problem", menu.note || null); setMenu(null); }}><AlertTriangle size={13} /> Problem</button>
                                <button className="btn btn-sm" onClick={() => { void change(p, pc, null); setMenu(null); }}><X size={13} /> Not set up</button>
                              </div>
                            )}
                          </td>
                        );
                      })}
                      <td className="small">{st.missing.length === 0 ? <span className="pcs-ok"><Check size={13} /> both cabins</span> : <span className="pcs-miss">needs {st.missing.map((c) => `Cabin ${c}`).join(" + ")}</span>}</td>
                    </tr>
                  );
                }),
              ])}
            </tbody>
          </table>
        </div>
        <p className="muted xs pcs-pad">The PCs come from the venue plan (A1… and B1…). The number under each PC is how many players are set up on it.</p>
      </section>
    </div>
  );
}
