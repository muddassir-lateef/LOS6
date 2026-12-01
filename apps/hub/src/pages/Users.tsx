import { Copy, Link2, LogOut, MessageCircle, QrCode, RefreshCw, Search, Trash2, UserPlus, Users as UsersIcon, X } from "lucide-react";
import { QrPassesCard, QrShow, signOutAsk } from "../components/QrSignIn";
import { CommunityCard } from "../components/CommunityCard";
import { ask } from "../lib/confirm";
import { offerUndo } from "../lib/undo";
import { useCallback, useEffect, useState } from "react";
import { displayName, supabase, type Auth, type Profile, type Role } from "../lib/auth";
import { Avatar } from "./Portal";
import { cancelInvite, INVITE_HOURS, INVITE_ROLE, inviteState, inviteUrl, makeInvite, useInvites, type Invite, type InviteRole } from "../lib/invites";
import { HelpLink } from "../components/HelpDrawer";
import "../components/onboarding.css";

const ROLE_NAME: Record<Role, string> = { spectator: "Spectator", caster: "Casting manager", crew: "Broadcast crew", admin: "Admin" };

/** Everyone who has signed in, with their role. Admins can promote/demote others (RLS enforces the same). */
export function Users({ auth }: { auth: Auth }) {
  const [rows, setRows] = useState<Profile[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [qrFor, setQrFor] = useState<Profile | null>(null);
  const [note, setNote] = useState<string | null>(null);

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
    <>
    <Invites people={rows} />
    <QrPassesCard people={rows} />
    <CommunityCard />
    {qrFor && <QrShow person={qrFor} onClose={() => setQrFor(null)} />}
    <section className="card">
      <div className="card-head">
        <h2 className="card-title"><UsersIcon size={16} /> Users</h2>
        <span className="muted xs">{rows.length} signed in · {crew} crew · {admins} admin{admins === 1 ? "" : "s"}</span>
      </div>
      <div className="card-body stack">
        <p className="muted small"><b>Broadcast crew</b> get everything admins have except this Users page, the Event fund (and prizes) and Food &amp; stay. Easiest: send them an invite link (above). Already signed in? Pick their role here: their open app switches by itself. <b>Casting managers</b> are like everyone else plus the casting desk (who casts which series) and the phone remote. The casters themselves are whoever they put on a series: no role needed.</p>
        <div className="row">
          <label className="users-search">
            <Search size={15} aria-hidden="true" />
            <input className="input" placeholder="Search name or Discord id" aria-label="Search users" value={filter} onChange={(e) => setFilter(e.target.value)} />
          </label>
          <button className="btn" onClick={load}><RefreshCw size={15} /> Refresh</button>
        </div>
        {error && <p className="error-text small" role="alert">{error}</p>}
        {note && <p className="small" role="status">{note}</p>}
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
                        {p.role === "spectator" && <button className="btn btn-sm" title={`A one-use QR that signs ${displayName(p)} in on their phone`} onClick={() => setQrFor(p)}><QrCode size={14} /> QR</button>}
                        <button className="btn btn-ghost btn-icon btn-sm" title={`Sign ${displayName(p)} out everywhere`} aria-label={`Sign ${displayName(p)} out everywhere`} onClick={() => signOutAsk(p, setNote)}><LogOut size={15} /></button>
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
    </>
  );
}

/**
 * Invite someone: a one-time link for a role (48 hours). Whoever opens it signs in with Discord and
 * gets the role at once (lib/invites.ts, migration 0062). Making one offers Undo (cancels it);
 * cancelling one offers Undo (brings it back).
 */
function Invites({ people }: { people: Profile[] }) {
  const { rows } = useInvites();
  const [role, setRole] = useState<InviteRole>("crew");
  const [note, setNote] = useState("");
  const [made, setMade] = useState<Invite | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const make = async () => {
    setBusy(true); setError(null); setCopied(false);
    try { setMade(await makeInvite(role, note)); setNote(""); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const copy = async (url: string) => {
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { setError("Couldn't copy: select the link and copy it."); }
  };
  const message = (i: Invite) => `You're invited to the LOS6 hub as ${INVITE_ROLE[i.role].toLowerCase()}. Open this link and press Continue with Discord (works once, for ${INVITE_HOURS} hours): ${inviteUrl(i.code)}`;
  const who = (id: string | null) => { const p = people.find((x) => x.id === id); return p ? displayName(p) : "someone"; };
  const when = (t: string) => new Date(t).toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit" });
  const shown = (rows ?? []).filter((i) => i.code !== made?.code || inviteState(i) !== "open");
  return (
    <section className="card">
      <div className="card-head">
        <h2 className="card-title"><UserPlus size={16} /> Invite someone</h2>
        <HelpLink slug="org-people" />
      </div>
      <div className="card-body stack">
        <p className="muted small">Make a link, send it to one person (WhatsApp is fine). They open it, press <b>Continue with Discord</b> and they're in with that role: no form, no Discord name to send you, no reload. Works once, for {INVITE_HOURS} hours. Players, spectators and casters need no link: they just sign in.</p>
        <div className="inv-make">
          <label className="field">Role
            <select className="select" value={role} onChange={(e) => setRole(e.target.value as InviteRole)}>
              {(Object.keys(INVITE_ROLE) as InviteRole[]).map((r) => <option key={r} value={r}>{INVITE_ROLE[r]}</option>)}
            </select>
          </label>
          <label className="field">For (optional)
            <input className="input" maxLength={80} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Ali, observer" />
          </label>
          <button className="btn btn-primary" disabled={busy} onClick={make}><Link2 size={15} /> {busy ? "Making…" : "Make invite link"}</button>
        </div>
        {error && <p className="error-text small" role="alert">{error}</p>}
        {made && inviteState(made) === "open" && (
          <div className="inv-new" role="status">
            <b>{INVITE_ROLE[made.role]} invite{made.note ? ` for ${made.note}` : ""}: send it to them</b>
            <code>{inviteUrl(made.code)}</code>
            <span className="rw-actions">
              <button className="btn btn-sm btn-primary" onClick={() => copy(inviteUrl(made.code))}><Copy size={14} /> {copied ? "Copied" : "Copy link"}</button>
              <a className="btn btn-sm" href={`https://wa.me/?text=${encodeURIComponent(message(made))}`} target="_blank" rel="noreferrer"><MessageCircle size={14} /> WhatsApp</a>
              <button className="btn btn-sm btn-ghost" onClick={() => setMade(null)}>Done</button>
            </span>
          </div>
        )}
        {shown.length > 0 && (
          <ul className="inv-list" aria-label="Invite links of the last two weeks">
            {shown.map((i) => {
              const st = inviteState(i);
              return (
                <li key={i.code}>
                  <span className={`pill ${st === "used" ? "pill-ok" : st === "open" ? "pill-warn" : ""}`}>{st === "used" ? "Used" : st === "open" ? "Waiting" : "Expired"}</span>
                  <b>{INVITE_ROLE[i.role]}</b>{i.note && <span className="muted">· {i.note}</span>}
                  <span className="muted small">{st === "used" ? `${who(i.used_by)}, ${when(i.used_at!)}` : st === "open" ? `until ${when(i.expires_at)}` : `made ${when(i.created_at)}`}</span>
                  <span className="spacer" />
                  {st === "open" && <>
                    <button className="btn btn-ghost btn-sm" onClick={() => copy(inviteUrl(i.code))}><Copy size={13} /> Copy</button>
                    <button className="btn btn-ghost btn-icon btn-sm" aria-label={`Cancel the ${INVITE_ROLE[i.role]} invite${i.note ? ` for ${i.note}` : ""}`} title="Cancel this link" onClick={() => cancelInvite(i).catch((e) => setError(e.message))}><X size={15} /></button>
                  </>}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
