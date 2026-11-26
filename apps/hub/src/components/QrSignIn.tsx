// Users → QR sign-in (lib/loginPass.ts, migration 0087), for admins:
//   QrPassesCard   the master switch (off: no QR signs anyone in, even ones already shown), cancel every open
//                  QR, and the last two days of QRs: whose, made by whom, open (with time left) / used (when,
//                  on what phone) / ran out / cancelled, each open one cancellable
//   QrShow         the QR to show one person, full screen, with its countdown; it says "Signed in" the moment
//                  they scan it, and can be cancelled or made again
//   signOutAsk()   end every session of someone, after saying how many devices they're on

import QRCode from "qrcode";
import { Ban, CheckCircle2, Power, QrCode, RefreshCw, X } from "lucide-react";
import { useEffect, useState } from "react";
import { displayName, type Profile } from "../lib/auth";
import { ask } from "../lib/confirm";
import { loginPassUrl, makeLoginPass, passState, revokeAllLoginPasses, revokeLoginPass, sessionsOf, setLoginPassOn, signOutEverywhere, useLoginPassOn, useLoginPasses, type LoginPass } from "../lib/loginPass";
import "./qrsignin.css";

const hm = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const left = (iso: string, now: number) => { const s = Math.max(0, Math.round((Date.parse(iso) - now) / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
/** "Chrome on Android" from a browser's description. */
const device = (ua: string | null) => {
  if (!ua) return "";
  const os = /iPhone|iPad/.test(ua) ? "iPhone" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS/.test(ua) ? "Mac" : "";
  const br = /FBAN|Instagram|WhatsApp/.test(ua) ? "an app's browser" : /Edg/.test(ua) ? "Edge" : /CriOS|Chrome\//.test(ua) ? "Chrome" : /Firefox|FxiOS/.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "a browser";
  return os ? `${br} on ${os}` : br;
};

function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}

/** End every session of someone, after saying how many devices they're signed in on. */
export async function signOutAsk(p: Profile, say: (t: string) => void) {
  const n = await sessionsOf(p.id).catch(() => null);
  const name = displayName(p);
  const on = n !== null ? `\n\nSigned in on ${n} device${n === 1 ? "" : "s"} right now.` : "";
  if (!(await ask(`Sign ${name} out everywhere?${on}\n\nEvery device has to sign in again (within the hour, when its current access runs out). Any QR made for them is cancelled. Nothing of theirs is deleted.`, { title: "Sign out", ok: `Sign ${name} out`, danger: true }))) return;
  try {
    const r = await signOutEverywhere(p.id);
    say(`${name} is signed out (${r.sessions} session${r.sessions === 1 ? "" : "s"} ended).`);
  } catch (e) { say(`Couldn't sign ${name} out: ${(e as Error).message}`); }
}

/** The QR for one person, full screen. */
export function QrShow({ person, onClose }: { person: Profile; onClose: () => void }) {
  const [made, setMade] = useState<{ id: string; token: string; expires_at: string } | null>(null);
  const [img, setImg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [minutes, setMinutes] = useState(10);
  const passes = useLoginPasses();
  const now = useNow();
  const name = displayName(person);
  const make = async () => {
    setErr(null); setImg(null);
    try {
      const m = await makeLoginPass(person.id, minutes);
      setMade(m);
      setImg(await QRCode.toDataURL(loginPassUrl(m.token), { margin: 1, width: 560, errorCorrectionLevel: "M" }));
    } catch (e) { setErr((e as Error).message); }
  };
  useEffect(() => { void make(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose(); addEventListener("keydown", esc); return () => removeEventListener("keydown", esc); }, [onClose]);
  const row = made ? passes?.find((p) => p.id === made.id) ?? null : null;
  const st = row ? passState(row, now) : made && Date.parse(made.expires_at) <= now ? "expired" : "open";
  return (
    <div className="qrs-full" role="dialog" aria-modal="true" aria-label={`Sign-in QR for ${name}`}>
      <div className="qrs-box">
        <button className="btn btn-ghost btn-icon qrs-x" onClick={onClose} aria-label="Close"><X size={20} /></button>
        <p className="qrs-k">Sign-in QR</p>
        <h2>{name}</h2>
        {err ? <p className="error-text">{err}</p> : !made || !img ? <p className="muted">Making it…</p> : st === "used" ? (
          <div className="qrs-done"><CheckCircle2 size={64} /><b>Signed in</b><span className="muted">{hm(row!.used_at!)}{row?.used_info ? ` · ${device(row.used_info)}` : ""}</span></div>
        ) : st === "open" ? (
          <>
            <img className="qrs-img" src={img} alt={`QR code that signs ${name} in`} />
            <p className="qrs-how">Open the camera on your phone and scan this. It signs you in as <b>{name}</b>, once.</p>
            <p className="qrs-left">Works for <b>{left(made.expires_at, now)}</b> more · only once</p>
          </>
        ) : (
          <div className="qrs-done is-off"><Ban size={56} /><b>{st === "cancelled" ? "Cancelled" : "Ran out"}</b><span className="muted">This QR can't sign anyone in now.</span></div>
        )}
        <div className="row qrs-actions">
          {made && !err && st === "open" && <button className="btn btn-danger" onClick={() => revokeLoginPass(made.id).catch((e) => setErr(e.message))}><Ban size={15} /> Cancel this QR</button>}
          {(st !== "open" || err) && (
            <>
              <select className="select" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} aria-label="How long it works">
                {[2, 5, 10, 30].map((m) => <option key={m} value={m}>{m} min</option>)}
              </select>
              <button className="btn btn-primary" onClick={make}><RefreshCw size={15} /> New QR</button>
            </>
          )}
          <button className="btn" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}

/** The switch and the recent QRs. */
export function QrPassesCard({ people }: { people: Profile[] }) {
  const on = useLoginPassOn();
  const passes = useLoginPasses();
  const now = useNow(5000);
  const [msg, setMsg] = useState<string | null>(null);
  const who = (id: string | null) => { const p = people.find((x) => x.id === id); return p ? displayName(p) : "someone"; };
  const open = (passes ?? []).filter((p) => passState(p, now) === "open");
  const flip = async () => {
    if (on && !(await ask("Switch QR sign-in off?\n\nNo QR signs anyone in until you switch it on again, including ones already on someone's screen. People already signed in stay signed in.", { title: "QR sign-in", ok: "Switch off", danger: true }))) return;
    try { await setLoginPassOn(!on); setMsg(null); } catch (e) { setMsg((e as Error).message); }
  };
  const cancelAll = async () => {
    if (!(await ask(`Cancel all ${open.length} open QR code${open.length === 1 ? "" : "s"}?`))) return;
    try { await revokeAllLoginPasses(); } catch (e) { setMsg((e as Error).message); }
  };
  const state = (p: LoginPass) => {
    const s = passState(p, now);
    return s === "used" ? <span className="pill pill-ok">Used {hm(p.used_at!)}{p.used_info ? ` · ${device(p.used_info)}` : ""}</span>
      : s === "open" ? <span className="pill pill-accent">Open · {left(p.expires_at, now)} left</span>
      : s === "cancelled" ? <span className="pill">Cancelled</span> : <span className="pill">Ran out {hm(p.expires_at)}</span>;
  };
  return (
    <section className="card">
      <div className="card-head">
        <h2 className="card-title"><QrCode size={16} /> QR sign-in</h2>
        <span className="muted xs">{open.length} open</span>
      </div>
      <div className="card-body stack">
        <p className="muted small">For spectators and players who signed up but can't get back in: press <b>QR</b> next to their name below and let them scan it with their phone. It signs them in to their own account without Discord, <b>once</b>, for a few minutes, and only for spectators (crew, casting managers and admins always use Discord). New people still sign up with Discord. The sign-out button next to a name ends their sessions on every device.</p>
        <div className="row">
          <button className={`btn btn-sm toggle ${on ? "btn-on" : ""}`} aria-pressed={!!on} disabled={on === null} onClick={flip}><Power size={14} /> {on ? "On: QR codes work" : "Off: no QR signs anyone in"}</button>
          <button className="btn btn-sm btn-ghost" disabled={!open.length} onClick={cancelAll}><Ban size={14} /> Cancel every open QR</button>
        </div>
        {msg && <p className="error-text small" role="alert">{msg}</p>}
        {passes && passes.length > 0 ? (
          <ul className="inv-list" aria-label="Sign-in QR codes of the last two days">
            {passes.map((p) => (
              <li key={p.id}>
                <b>{who(p.user_id)}</b>
                <span className="muted small">made {hm(p.created_at)} by {who(p.created_by)}</span>
                <span className="spacer" />
                {state(p)}
                {passState(p, now) === "open" && <button className="btn btn-ghost btn-icon btn-sm" title="Cancel this QR" aria-label={`Cancel the QR for ${who(p.user_id)}`} onClick={() => revokeLoginPass(p.id).catch((e) => setMsg(e.message))}><X size={15} /></button>}
              </li>
            ))}
          </ul>
        ) : <p className="muted small">No QR codes in the last two days.</p>}
      </div>
    </section>
  );
}
