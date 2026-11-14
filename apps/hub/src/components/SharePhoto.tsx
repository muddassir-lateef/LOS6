// Spectator app → Home → "Share a photo": pick or take a photo, add a caption, send it in.
// The crew approve it before it shows on the venue TVs and the break screen. You see your
// own photos and whether they're up; a waiting one can be taken back.

import { Camera, Check, Clock, Loader2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../lib/auth";
import { photoUrl, uploadPhoto, usePhotos, withdrawPhoto } from "../lib/photos";

export function SharePhotoCard() {
  const [me, setMe] = useState<string | null>(null);
  useEffect(() => { supabase.auth.getUser().then(({ data }) => setMe(data.user?.id ?? null)); }, []);
  const all = usePhotos("all", 30, me ?? "00000000-0000-0000-0000-000000000000");
  const mine = (all ?? []).filter((p) => p.user_id === me);
  const [file, setFile] = useState<File | null>(null);
  const [caption, setCaption] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const send = async () => {
    if (!file || !me) return;
    setBusy(true); setMsg(null);
    try {
      await uploadPhoto(file, caption, me);
      setFile(null); setCaption(""); if (input.current) input.current.value = "";
      setMsg({ ok: true, text: "Sent! The crew will put it up on the screens soon." });
    } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
    setBusy(false);
  };

  return (
    <section className="sp-section">
      <div className="card sp-photo">
        <b className="sp-photo-title"><Camera size={18} /> Share a photo</b>
        <p className="muted small">Your best shot of the day goes on the venue TVs and the stream’s break screen once the crew approve it.</p>
        {/* no "capture": the phone offers the camera or the gallery, so a photo taken earlier works too */}
        <input ref={input} type="file" accept="image/*" className="sp-photo-file" aria-label="Photo" hidden
          onChange={(e) => { setFile(e.target.files?.[0] ?? null); setMsg(null); }} />
        <button type="button" className={`btn ${file ? "" : "btn-primary"} sp-photo-pick`} onClick={() => input.current?.click()}>
          <Camera size={16} /> {file ? "Choose a different photo" : "Take or choose a photo"}
        </button>
        {preview && <img className="sp-photo-preview" src={preview} alt="Your photo" />}
        {file && (
          <>
            <input className="input" maxLength={80} value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="Caption (optional), e.g. Team Lions after game 2" aria-label="Caption" />
            <button className="btn btn-primary" onClick={send} disabled={busy || !me}>{busy ? <Loader2 size={16} className="spin" /> : <Camera size={16} />} {busy ? "Sending…" : "Send photo"}</button>
          </>
        )}
        {msg && <p className={`small ${msg.ok ? "" : "error-text"}`} role="status">{msg.text}</p>}
        {mine.length > 0 && (
          <ul className="sp-photo-mine">
            {mine.map((p) => (
              <li key={p.id}>
                <img src={photoUrl(p.path)} alt={p.caption ?? "Your photo"} loading="lazy" />
                <span className={`pill ${p.status === "approved" ? "pill-ok" : p.status === "pending" ? "pill-warn" : ""}`}>
                  {p.status === "approved" ? <><Check size={12} /> On the screens</> : p.status === "pending" ? <><Clock size={12} /> Waiting</> : "Not used"}
                </span>
                {p.status === "pending" && <button className="btn btn-ghost btn-sm" onClick={() => withdrawPhoto(p).catch((e) => setMsg({ ok: false, text: (e as Error).message }))}><X size={13} /> Take back</button>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
