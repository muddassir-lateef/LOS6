// The note after an invite link was used: "Welcome! You're in as broadcast crew", or why it didn't
// work (used, expired). Closes by itself after 10 s when all went well.

import { CheckCircle2, CircleAlert, X } from "lucide-react";
import { useEffect } from "react";
import "./onboarding.css";

export function InviteNotice({ ok, text, onClose }: { ok: boolean; text: string; onClose: () => void }) {
  useEffect(() => {
    if (!ok) return;
    const t = setTimeout(onClose, 10_000);
    return () => clearTimeout(t);
  }, [ok, onClose]);
  return (
    <div className={`invite-note ${ok ? "is-ok" : "is-bad"}`} role={ok ? "status" : "alert"}>
      {ok ? <CheckCircle2 size={18} /> : <CircleAlert size={18} />}
      <span>{text}</span>
      <button className="btn btn-ghost btn-icon btn-sm" aria-label="Close" onClick={onClose}><X size={15} /></button>
    </div>
  );
}
