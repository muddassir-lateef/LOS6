import { RefreshCw, Search, Users as UsersIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { displayName, supabase, type Auth, type Profile, type Role } from "../lib/auth";
import { Avatar } from "./Portal";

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
    if (role === "admin" && !confirm(`Make ${displayName(p)} an admin? They'll get the full broadcast dashboard.`)) return;
    const { error } = await supabase.from("profiles").update({ role }).eq("id", p.id);
    if (error) setError(error.message);
    else load();
  };

  const q = filter.trim().toLowerCase();
  const shown = rows.filter((r) => !q || [r.username, r.display_name, r.discord_id].some((v) => v?.toLowerCase().includes(q)));
  const admins = rows.filter((r) => r.role === "admin").length;

  return (
    <section className="card">
      <div className="card-head">
        <h2 className="card-title"><UsersIcon size={16} /> Users</h2>
        <span className="muted xs">{rows.length} signed in · {admins} admin{admins === 1 ? "" : "s"}</span>
      </div>
      <div className="card-body stack">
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
                  <td><span className={`pill ${p.role === "admin" ? "pill-accent" : ""}`}>{p.role}</span></td>
                  <td style={{ textAlign: "right" }}>
                    {me ? (
                      <span className="muted small">can’t change your own role</span>
                    ) : p.role === "admin" ? (
                      <button className="btn btn-sm" onClick={() => setRole(p, "spectator")}>Make spectator</button>
                    ) : (
                      <button className="btn btn-sm btn-primary" onClick={() => setRole(p, "admin")}>Make admin</button>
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
