// /qr#<secret>: the page an admin's sign-in QR opens on a spectator's phone (lib/loginPass.ts). Signs them in to
// their own account (no Discord) and takes them to the app; a used, expired or cancelled QR says so.
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { redeemLoginPass } from "../lib/loginPass";
import { PublicShell } from "../components/PublicShell";
import "../components/qrsignin.css";

export function QrSignInPage() {
  const [st, setSt] = useState<{ k: "busy" | "ok" | "err"; text?: string }>({ k: "busy" });
  useEffect(() => {
    const token = location.hash.slice(1);
    history.replaceState(null, "", location.pathname); // the secret leaves the address bar (and the history)
    if (!token) { setSt({ k: "err", text: "This page needs the QR code from the admin's screen. Scan it again." }); return; }
    redeemLoginPass(token).then(() => { setSt({ k: "ok" }); setTimeout(() => { location.href = "/spectator"; }, 900); }, (e) => setSt({ k: "err", text: (e as Error).message }));
  }, []);
  return (
    <PublicShell kicker="League of Shaheens VI" title="Signing you in">
      <div className="psh-panel qr-in" role="status">
        {st.k === "busy" && <p><Loader2 size={20} className="spin" /> One moment…</p>}
        {st.k === "ok" && <p><CheckCircle2 size={20} /> You're signed in. Opening the app…</p>}
        {st.k === "err" && <><p><XCircle size={20} /> {st.text}</p><p><a className="btn btn-primary" href="/">Sign in with Discord instead</a></p></>}
      </div>
    </PublicShell>
  );
}
