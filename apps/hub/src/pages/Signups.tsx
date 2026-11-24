import { BedDouble, Car, Download, Lock, Mic, Pencil, RefreshCw, Search, Swords, Unlock, Users } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { displayName, isFullAdmin, type Auth } from "../lib/auth";
import { setSignupLock, useSignupLocks } from "../lib/signupLocks";
import { dayShort, EVENT } from "../lib/event";
import { adminSaveRegistration, loadAllRegistrations, type RegistrationRow } from "../lib/registration";
const Register = lazy(() => import("./Register").then((m) => ({ default: m.Register })));
const PickupMap = lazy(() => import("../components/Maps").then((m) => ({ default: m.PickupMap })));
import { profileUrl } from "../components/AccountPicker";
import { Attendance } from "./Attendance";
import { offerUndo } from "../lib/undo";
import { Avatar } from "./Portal";

/** Straight-line distance in km (good enough to shortlist who could pick whom up). */
function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const who = (r: RegistrationRow) => (r.profile ? displayName(r.profile as any) : "Unknown");

export function Signups({ auth }: { auth: Auth }) {
  const [rows, setRows] = useState<RegistrationRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<RegistrationRow | null>(null);
  // Beds/stays are Food & stay, pledges are the Event fund: admins only, not the crew.
  const full = isFullAdmin(auth.profile);

  const load = useCallback(() => {
    loadAllRegistrations().then(setRows).catch((e) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  const players = rows.filter((r) => r.attend_as === "player");
  const casters = rows.filter((r) => r.can_cast);
  const transport = rows.filter((r) => r.needs_transport);
  const drivers = rows.filter((r) => r.offers_transport);
  const seatsOffered = drivers.reduce((a, r) => a + (r.offer_seats ?? 0), 0);
  const stay = rows.filter((r) => r.needs_accommodation && r.stay_from && r.stay_to);

  // nights: the date you sleep there (check-in ≤ night < check-out)
  const nights = useMemo(() => {
    const out: { night: string; people: RegistrationRow[] }[] = [];
    for (let d = new Date(EVENT.stayFrom + "T12:00:00"); d < new Date(EVENT.stayTo + "T12:00:00"); d.setDate(d.getDate() + 1)) {
      const night = d.toISOString().slice(0, 10);
      out.push({ night, people: stay.filter((r) => r.stay_from! <= night && night < r.stay_to!) });
    }
    return out;
  }, [stay]);

  const filtered = rows.filter((r) => {
    const s = q.trim().toLowerCase();
    return !s || [who(r), r.profile?.username, r.aoe_name, ...(r.aoe_accounts ?? []).map((a) => a.name), r.coming_from, r.phone].some((v) => v?.toLowerCase().includes(s));
  });

  return (
    <>
      <section className="card">
        <div className="card-head">
          <h2 className="card-title"><Users size={16} /> Sign-ups</h2>
          <span className="spacer" />
          <button className="btn btn-sm" onClick={load}><RefreshCw size={14} /> Refresh</button>
          <button className="btn btn-sm" disabled={!rows.length} onClick={() => downloadCsv(rows, full)}><Download size={14} /> Export CSV</button>
        </div>
        {full && <SignupLockBar me={auth.profile?.id ?? null} />}
        <div className="card-body">
          {error && <p className="error-text small" role="alert">{error}</p>}
          <div className="su-stats">
            <Stat icon={Users} n={rows.length} label="signed up" />
            <Stat icon={Swords} n={players.length} label="players" />
            <Stat icon={Users} n={rows.length - players.length} label="spectators" />
            <Stat icon={Mic} n={casters.length} label="can cast" sub={casters.length ? `~${casters.reduce((a, r) => a + (r.cast_sets ?? 0), 0)} sets/day total` : undefined} />
            <Stat icon={Car} n={transport.length} label="need a ride" />
            <Stat icon={Car} n={seatsOffered} label="seats offered" sub={drivers.length ? `by ${drivers.length} driver${drivers.length === 1 ? "" : "s"}` : undefined} />
            {full && <Stat icon={BedDouble} n={stay.length} label="need a bed" />}
          </div>
        </div>
      </section>

      <Attendance rows={rows} />

      <div className="su-two">
        {full && <section className="card">
          <div className="card-head"><h2 className="card-title"><BedDouble size={16} /> Beds per night</h2></div>
          <div className="card-body">
            <table className="tbl">
              <tbody>
                {nights.map(({ night, people }) => (
                  <tr key={night}>
                    <td style={{ whiteSpace: "nowrap" }}><b>{dayShort(night)}</b></td>
                    <td className="mono" style={{ width: 40 }}>{people.length}</td>
                    <td className="muted small">{people.map(who).join(", ") || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>}

      <section className="card">
        <div className="card-head">
          <h2 className="card-title"><Car size={16} /> Transport</h2>
          <span className="spacer" />
          <span className={`pill ${seatsOffered >= transport.length ? "pill-ok" : "pill-warn"}`}>{seatsOffered} seats offered · {transport.length} need a ride</span>
        </div>
        <div className="card-body stack">
          {transport.length + drivers.length === 0 ? <p className="muted small">Nobody has asked for or offered a ride yet.</p> : (
            <>
              <Suspense fallback={<div className="muted small">Loading map…</div>}>
                <PickupMap points={[
                  ...transport.filter((r) => r.pickup_lat != null).map((r) => ({ lat: r.pickup_lat!, lng: r.pickup_lng!, title: who(r), avatar: r.profile?.photo_url ?? r.profile?.avatar_url, sub: ["Looking for a ride", r.coming_from, r.phone].filter(Boolean).join(" · ") })),
                  ...drivers.filter((r) => r.offer_lat != null).map((r) => ({ lat: r.offer_lat!, lng: r.offer_lng!, title: who(r), sub: [`Driving · ${r.offer_seats} seat${r.offer_seats === 1 ? "" : "s"}`, r.offer_from, r.phone].filter(Boolean).join(" · "), kind: "driver" as const, avatar: r.profile?.photo_url ?? r.profile?.avatar_url })),
                ]} />
              </Suspense>
              <p className="muted xs"><span className="su-key su-key-rider" /> looking for a ride <span className="su-key su-key-driver" /> can offer a ride</p>
              <div className="su-two">
                <div>
                  <h3 className="su-h3">Looking for a ride ({transport.length}) <span className="muted xs">· nearest drivers</span></h3>
                  {transport.length === 0 ? <p className="muted small">Nobody yet.</p> : (
                    <div className="tbl-wrap"><table className="tbl"><tbody>
                      {transport.map((r) => (
                        <tr key={r.user_id}>
                          <td><b>{who(r)}</b><div className="mono xs muted">{r.phone ?? ""}</div></td>
                          <td className="small">
                            {r.coming_from ?? "—"}
                            {r.pickup_lat != null && <div><a className="xs" href={`https://www.google.com/maps?q=${r.pickup_lat},${r.pickup_lng}`} target="_blank" rel="noreferrer">Open in Google Maps</a></div>}
                          </td>
                          <td className="small su-near">
                            {(() => {
                              if (r.pickup_lat == null || r.pickup_lng == null) return <span className="muted xs">no pin</span>;
                              const near = drivers
                                .filter((dr) => dr.offer_lat != null && dr.offer_lng != null && dr.user_id !== r.user_id)
                                .map((dr) => ({ dr, d: km({ lat: r.pickup_lat!, lng: r.pickup_lng! }, { lat: dr.offer_lat!, lng: dr.offer_lng! }) }))
                                .sort((a, b) => a.d - b.d)
                                .slice(0, 2);
                              if (!near.length) return <span className="muted xs">no drivers yet</span>;
                              return near.map(({ dr, d }) => (
                                <div key={dr.user_id}>
                                  <b>{who(dr)}</b> <span className={`mono xs ${d <= 10 ? "su-close" : "muted"}`}>{d < 1 ? "<1" : Math.round(d)} km</span>
                                  <span className="muted xs"> · {dr.offer_seats} seat{dr.offer_seats === 1 ? "" : "s"}{dr.phone ? ` · ${dr.phone}` : ""}</span>
                                </div>
                              ));
                            })()}
                          </td>
                        </tr>
                      ))}
                    </tbody></table></div>
                  )}
                </div>
                <div>
                  <h3 className="su-h3">Can offer a ride ({drivers.length} driver{drivers.length === 1 ? "" : "s"}, {seatsOffered} seat{seatsOffered === 1 ? "" : "s"})</h3>
                  {drivers.length === 0 ? <p className="muted small">Nobody yet.</p> : (
                    <div className="tbl-wrap"><table className="tbl"><tbody>
                      {drivers.map((r) => (
                        <tr key={r.user_id}>
                          <td><b>{who(r)}</b><div className="mono xs muted">{r.phone ?? ""}</div></td>
                          <td className="mono" style={{ whiteSpace: "nowrap" }}>{r.offer_seats} seat{r.offer_seats === 1 ? "" : "s"}</td>
                          <td className="small">
                            {r.offer_from ?? "—"}
                            {r.offer_lat != null && <div><a className="xs" href={`https://www.google.com/maps?q=${r.offer_lat},${r.offer_lng}`} target="_blank" rel="noreferrer">Open in Google Maps</a></div>}
                            {r.offer_notes && <div className="muted xs su-notes">{r.offer_notes}</div>}
                          </td>
                        </tr>
                      ))}
                    </tbody></table></div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </section>
      </div>

      <section className="card">
        <div className="card-head">
          <h2 className="card-title"><Users size={16} /> Everyone</h2>
          <span className="spacer" />
          <label className="users-search">
            <Search size={15} aria-hidden="true" />
            <input className="input" placeholder="Search name, city, phone" aria-label="Search sign-ups" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
        </div>
        <div className="card-body">
          <div className="tbl-wrap">
            <table className="tbl su-table">
              <thead>
                <tr><th></th><th>Name</th><th>As</th><th>Days</th><th>Cast</th><th>Transport</th>{full && <th>Stay</th>}<th>WhatsApp</th><th>Notes</th><th></th></tr>
              </thead>
              <tbody>
                {filtered.map((r) => (
                  <tr key={r.user_id}>
                    <td><Avatar url={r.profile?.avatar_url} name={who(r)} size={28} /></td>
                    <td><b>{who(r)}</b><div className="muted xs">@{r.profile?.username}{r.profile?.nickname && r.profile.display_name ? ` · ${r.profile.display_name}` : ""}</div></td>
                    <td>
                      <span className={`pill ${r.attend_as === "player" ? "pill-accent" : ""}`}>{r.attend_as}</span>
                      {r.attend_as === "player" && (r.aoe_accounts?.length ? r.aoe_accounts.map((a) => (
                        <div key={a.profileId} className="xs"><a href={profileUrl(a.profileId)} target="_blank" rel="noreferrer">{a.name}</a> <span className="muted">{a.teamRating ? `TG ${a.teamRating}` : ""}{a.games ? ` · ${a.games} games` : ""}</span></div>
                      )) : r.aoe_name && <div className="muted xs">{r.aoe_name} (typed)</div>)}
                    </td>
                    <td className="small">{r.days.map((d) => dayShort(d.date).split(" ")[0] + " " + d.date.slice(8)).join(", ")}</td>
                    <td className="small">{r.can_cast ? `${r.cast_sets === 4 ? "4+" : r.cast_sets}/day` : "—"}</td>
                    <td className="small">{r.needs_transport ? `needs: ${r.coming_from ?? "yes"}` : r.offers_transport ? `offers ${r.offer_seats} seat${r.offer_seats === 1 ? "" : "s"}` : "—"}</td>
                    {full && <td className="small">{r.needs_accommodation && r.stay_from ? `${dayShort(r.stay_from)} → ${dayShort(r.stay_to!)}` : "—"}</td>}
                    <td className="mono small">{r.phone ?? "—"}</td>
                    <td className="muted small su-notes">{[r.notes, full && r.accommodation_notes].filter(Boolean).join(" · ")}</td>
                    <td><button className="btn btn-ghost btn-sm" onClick={() => setEditing(r)} aria-label={`Edit ${who(r)}’s sign-up`} title="Edit"><Pencil size={14} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!rows.length && !error && <p className="muted small">No sign-ups yet. Share the hub link; people sign up right after logging in with Discord.</p>}
        </div>
      </section>

      {editing && (
        <div className="su-editor" role="dialog" aria-modal="true" aria-label={`Edit ${who(editing)}’s sign-up`}>
          <Suspense fallback={<p className="muted small" style={{ padding: 24 }}>Loading…</p>}>
            <Register
              auth={auth}
              existing={editing}
              canPledge={full}
              editingFor={editing.profile ?? { username: null, display_name: null, nickname: null, avatar_url: null }}
              onCancel={() => setEditing(null)}
              onSave={async (d, nickname) => {
                const was = editing, wasNick = editing.profile?.nickname ?? null;
                await adminSaveRegistration(editing.user_id, d, nickname, full);
                setEditing(null);
                load();
                offerUndo(`Sign-up of ${displayName(was.profile as any)} edited`, async () => {
                  await adminSaveRegistration(was.user_id, was, nickname !== undefined ? wasNick : undefined, full);
                  load();
                });
              }}
            />
          </Suspense>
        </div>
      )}
    </>
  );
}

function Stat({ icon: Icon, n, label, sub }: { icon: typeof Users; n: number; label: string; sub?: string }) {
  return (
    <div className="su-stat">
      <Icon size={18} />
      <span className="su-stat-n mono">{n}</span>
      <span className="su-stat-l">{label}</span>
      {sub && <span className="muted xs">{sub}</span>}
    </div>
  );
}

function downloadCsv(rows: RegistrationRow[], full: boolean) {
  const all: [string, (r: RegistrationRow) => unknown][] = [
    ["Name", who], ["Discord", (r) => r.profile?.username], ["As", (r) => r.attend_as],
    ["In-game name", (r) => r.aoe_name], ["AoE2 profile ID", (r) => r.aoe_profile_id],
    ["Main TG rating", (r) => r.aoe_accounts?.[0]?.teamRating], ["Second account", (r) => r.aoe_accounts?.[1] ? `${r.aoe_accounts[1].name} (${r.aoe_accounts[1].profileId})` : ""], ["Second TG rating", (r) => r.aoe_accounts?.[1]?.teamRating],
    ...EVENT.days.map((day): [string, (r: RegistrationRow) => unknown] => [dayShort(day), (r) => {
      const d = r.days.find((x) => x.date === day);
      return d ? `${d.from}-${d.to}` : "";
    }]),
    ["Can cast", (r) => (r.can_cast ? "yes" : "")], ["Sets/day", (r) => r.cast_sets],
    ["Needs transport", (r) => (r.needs_transport ? "yes" : "")], ["Pickup", (r) => r.coming_from],
    ["Pickup map", (r) => (r.pickup_lat != null ? `https://www.google.com/maps?q=${r.pickup_lat},${r.pickup_lng}` : "")],
    ["Offers ride", (r) => (r.offers_transport ? "yes" : "")], ["Free seats", (r) => r.offer_seats], ["Drives from", (r) => r.offer_from],
    ["Drives from map", (r) => (r.offer_lat != null ? `https://www.google.com/maps?q=${r.offer_lat},${r.offer_lng}` : "")], ["Ride details", (r) => r.offer_notes],
    ["Needs bed", (r) => (r.needs_accommodation ? "yes" : "")], ["Check-in", (r) => r.stay_from], ["Check-out", (r) => r.stay_to], ["Stay notes", (r) => r.accommodation_notes],
    ["Pledge", (r) => (r.pledge_amount ? `${r.pledge_amount} ${r.pledge_currency ?? ""}`.trim() : "")], ["Pledge private", (r) => (r.pledge_anonymous ? "yes" : "")],
    ["WhatsApp", (r) => r.phone], ["Notes", (r) => r.notes], ["Signed up", (r) => r.created_at],
  ];
  // crew exports leave out beds/stays (Food & stay) and pledges (Event fund)
  const ADMIN_ONLY = ["Needs bed", "Check-in", "Check-out", "Stay notes", "Pledge", "Pledge private"];
  const cols = full ? all : all.filter(([h]) => !ADMIN_ONLY.includes(h));
  const esc = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [cols.map(([h]) => h), ...rows.map((r) => cols.map(([, f]) => f(r)))].map((line) => line.map(esc).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
  a.download = `los6-signups-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

/**
 * Admins: close player sign-ups and spectator sign-ups separately (migration 0056). People trying to
 * sign up as a closed kind are told to ask an admin; existing sign-ups can still be edited.
 */
function SignupLockBar({ me }: { me: string | null }) {
  const locks = useSignupLocks();
  const [err, setErr] = useState<string | null>(null);
  if (!locks) return null;
  const flip = (k: "players" | "spectators") => setSignupLock(k, !locks[k], me).then(() => setErr(null), (e) => setErr((e as Error).message));
  return (
    <div className="card-pad signup-locks">
      {(["players", "spectators"] as const).map((k) => (
        <label key={k} className="signup-lock">
          <input type="checkbox" checked={locks[k]} onChange={() => flip(k)} />
          {locks[k] ? <Lock size={14} /> : <Unlock size={14} />}
          <span><b>{k === "players" ? "Player" : "Spectator"} sign-ups {locks[k] ? "closed" : "open"}</b><small className="muted"> {locks[k] ? "nobody new can sign up as one (editing still works)" : "anyone can sign up as one"}</small></span>
        </label>
      ))}
      {err && <p className="error-text small" role="alert">{err}</p>}
    </div>
  );
}

