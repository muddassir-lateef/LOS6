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
    <div className="grid">
      <section className="panel">
        <h2>
          Users
          <span className="hint muted">{rows.length} signed in · {admins} admin{admins === 1 ? "" : "s"}</span>
        </h2>
        <div className="row" style={{ marginBottom: 10 }}>
          <input placeholder="Search name or Discord id" value={filter} onChange={(e) => setFilter(e.target.value)} style={{ flex: 1, maxWidth: 320 }} />
          <button onClick={load}>Refresh</button>
        </div>
        {error && <p className="error small">{error}</p>}
        <table className="cam-table users-table">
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
                  <td><span className={`pill ${p.role === "admin" ? "role-admin" : ""}`}>{p.role}</span></td>
                  <td style={{ textAlign: "right" }}>
                    {me ? (
                      <span className="muted small">can’t change your own role</span>
                    ) : p.role === "admin" ? (
                      <button onClick={() => setRole(p, "spectator")}>Make spectator</button>
                    ) : (
                      <button onClick={() => setRole(p, "admin")}>Make admin</button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}
