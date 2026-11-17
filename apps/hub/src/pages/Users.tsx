import { RefreshCw, Search, Trash2, Users as UsersIcon } from "lucide-react";
import { ask } from "../lib/confirm";
import { offerUndo } from "../lib/undo";
import { useCallback, useEffect, useState } from "react";
import { displayName, supabase, type Auth, type Profile, type Role } from "../lib/auth";
import { Avatar } from "./Portal";

const ROLE_NAME: Record<Role, string> = { spectator: "Spectator", caster: "Casting manager", crew: "Broadcast crew", admin: "Admin" };

/** Everyone who has signed in, with their role. Admins can promote/demote others (RLS enforces the same). */
export function Users({ auth }: { auth: Auth }) {
  const [rows, setRows] = useState<Profile[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");

  const load = useCallback(async () => {
    const { data, error } = await supabase.from("profiles").select("*").order("role").order("username");
    if (error) setError(error.message);
    else setRows(data as Profile[]);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const setRole = async (p: Profile, role: Role) => {
    if (role === p.role) return;
    if (role === "admin" && !(await ask(`Make ${displayName(p)} an admin? They'll get the full dashboard: teams, sign-ups, the event fund and users.`))) return;
    const { error } = await supabase.from("profiles").update({ role }).eq("id", p.id);
    if (error) {
      // a role the database doesn't know yet means the migrations haven't been applied
      setError(/enum|invalid input value/i.test(error.message)
        ? `The database doesn't have the "${ROLE_NAME[role]}" role yet: run npm run migrate, then try again.`
        : `Couldn't change ${displayName(p)}'s role: ${error.message}`);
      return;
    }
    setError(null);
    load();
    const was = p.role;
    offerUndo(`${displayName(p)} is now ${ROLE_NAME[role]}`, async () => { await supabase.from("profiles").update({ role: was }).eq("id", p.id); load(); });
  };

  /** Deletes the person's login and everything of theirs (sign-up, votes, coins). Can't be undone. */
  const remove = async (p: Profile) => {
    const n = displayName(p);
    if (!(await ask(`Delete ${n}? Their Discord login, sign-up, votes, Indy Coins and everything else of theirs is removed for good. This can't be undone. They can sign in again later as a new person.`, { title: "Delete user", ok: `Delete ${n}`, danger: true }))) return;
    const { error } = await supabase.rpc("admin_delete_user", { target: p.id });
    if (error) return setError(`Couldn't delete ${n}: ${error.message}`);
    setError(null);
    load();
  };

  const q = filter.trim().toLowerCase();
  const shown = rows.filter((r) => !q || [r.username, r.display_name, r.discord_id].some((v) => v?.toLowerCase().includes(q)));
  const admins = rows.filter((r) => r.role === "admin").length;
  const crew = rows.filter((r) => r.role === "crew").length;

  return (
    <section className="card">
      <div className="card-head">
        <h2 className="card-title"><UsersIcon size={16} /> Users</h2>
        <span className="muted xs">{rows.length} signed in · {crew} crew · {admins} admin{admins === 1 ? "" : "s"}</span>
      </div>
      <div className="card-body stack">
        <p className="muted small"><b>Broadcast crew</b> get everything admins have except this Users page, the Event fund (and prizes) and Food &amp; stay. Ask them to sign in with Discord once, then pick their role here. <b>Casting managers</b> are like everyone else plus the casting desk (who casts which series) and the phone remote. The casters themselves are whoever they put on a series: no role needed.</p>
        <div className="row">
          <label className="users-search">
            <Search size={15} aria-hidden="true" />
            <input className="input" placeholder="Search name or Discord id" aria-label="Search users" value={filter} onChange={(e) => setFilter(e.target.value)} />
          </label>
          <button className="btn" onClick={load}><RefreshCw size={15} /> Refresh</button>
        </div>
        {error && <p className="error-text small" role="alert">{error}</p>}
        <div className="tbl-wrap">
        <table className="tbl">
          <thead>
            <tr><th style={{ width: 44 }}></th><th>Name</th><th>Discord</th><th>Last sign-in</th><th>Role</th><th></th></tr>
          </thead>
          <tbody>
            {shown.map((p) => {
              const me = p.id === auth.profile?.id;
              return (
                <tr key={p.id}>
                  <td><Avatar url={p.avatar_url} name={displayName(p)} size={30} /></td>
                  <td><b>{displayName(p)}</b>{me && <span className="muted"> (you)</span>}</td>
                  <td className="muted">@{p.username ?? "?"}</td>
                  <td className="muted small">{p.last_sign_in_at ? new Date(p.last_sign_in_at).toLocaleString() : "—"}</td>
                  <td><span className={`pill ${p.role === "admin" ? "pill-accent" : p.role === "crew" ? "pill-ok" : p.role === "caster" ? "pill-warn" : ""}`}>{ROLE_NAME[p.role]}</span></td>
                  <td style={{ textAlign: "right" }}>
                    {me ? (
                      <span className="muted small">can’t change your own role</span>
                    ) : (
                      <span className="users-actions">
                        <select className="select users-role" value={p.role} aria-label={`Role of ${displayName(p)}`} onChange={(e) => setRole(p, e.target.value as Role)}>
                          {(Object.keys(ROLE_NAME) as Role[]).map((r) => <option key={r} value={r}>{ROLE_NAME[r]}</option>)}
                        </select>
                        {p.role !== "admin" && <button className="btn btn-ghost btn-icon btn-sm" title={`Delete ${displayName(p)}`} aria-label={`Delete ${displayName(p)}`} onClick={() => remove(p)}><Trash2 size={15} /></button>}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
      </div>
    </section>
  );
}
