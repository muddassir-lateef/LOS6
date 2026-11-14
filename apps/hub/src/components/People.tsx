// Teams tab → People: everyone's "Known as" name and cut-out photo, in one list (players first).
// A new name changes it everywhere, including the published teams, the game log and MVP votes
// (lib/people.ts, migration 0049). A photo is made from a picture on a green background (the prompt
// below) or a transparent PNG: the background comes off here, in the browser. Both can be undone.

import { Check, Copy, ImagePlus, Search, Trash2, UserRound } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { displayName } from "../lib/auth";
import { clearPhoto, setAlias, setPhoto } from "../lib/people";
import { loadAllRegistrations, type RegistrationRow } from "../lib/registration";
import { HelpLink } from "./HelpDrawer";

export const CUTOUT_PROMPT = `Remove the background from this photo and place the same person on a flat, pure green (#00FF00) background. Keep them exactly as they are: face, hair, skin tone, clothing and proportions; no beautifying, no added accessories, no text. Head-and-shoulders crop, from just above the hair to mid-chest, person centred and facing the camera, square 1024×1024. Even, soft lighting on the person; crisp edges around the hair; no green tint on the person, no shadow on the background.`;

export function PeopleCard() {
  const [rows, setRows] = useState<RegistrationRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [everyone, setEveryone] = useState(false);
  const [howTo, setHowTo] = useState(false);
  const [copied, setCopied] = useState(false);
  const load = useCallback(() => loadAllRegistrations().then(setRows, (e) => setErr(e.message)), []);
  useEffect(() => {
    load();
    addEventListener("los6:people", load);
    return () => removeEventListener("los6:people", load);
  }, [load]);

  const list = (rows ?? [])
    .filter((r) => everyone || r.attend_as === "player")
    .filter((r) => !q.trim() || [r.profile?.nickname, r.profile?.display_name, r.profile?.username].some((x) => x?.toLowerCase().includes(q.trim().toLowerCase())))
    .sort((a, b) => (a.attend_as === "player" ? 0 : 1) - (b.attend_as === "player" ? 0 : 1) || displayName(a.profile as any).localeCompare(displayName(b.profile as any)));
  const photos = (rows ?? []).filter((r) => r.attend_as === "player" && r.profile?.photo_url).length;
  const players = (rows ?? []).filter((r) => r.attend_as === "player").length;

  return (
    <section className="card ppl">
      <div className="card-head">
        <h2 className="card-title"><UserRound size={16} /> People: names and photos</h2>
        <HelpLink slug="people" />
        <span className="pill" title="Players with a cut-out photo">{photos} of {players} photos</span>
        <span className="spacer" />
        <button className={`btn btn-sm ${howTo ? "btn-on" : "btn-ghost"}`} aria-pressed={howTo} onClick={() => setHowTo(!howTo)}>How to make a photo</button>
      </div>
      <div className="card-body stack">
        <p className="muted xs"><b>Known as</b> is the name shown everywhere: overlays, versus, line-up, player cards, the game log, MVP votes, casters, TVs, the app, the recap and the export. Empty = their Discord name. A <b>photo</b> shows on the Versus and Line-up scenes, player cards and MVP votes; without one, their Discord picture or first letter shows.</p>
        {howTo && (
          <div className="ppl-how small">
            <ol>
              <li>Ask each player for a clear photo of their face (phone selfie is fine, facing the camera, good light).</li>
              <li>In Gemini (image editing), upload it with this prompt:
                <blockquote>{CUTOUT_PROMPT}</blockquote>
                <button className="btn btn-sm" onClick={async () => { await navigator.clipboard?.writeText(CUTOUT_PROMPT); setCopied(true); setTimeout(() => setCopied(false), 1800); }}>{copied ? <><Check size={13} /> Copied</> : <><Copy size={13} /> Copy the prompt</>}</button>
              </li>
              <li>Save what it makes and press <b>Photo</b> next to them here. The green comes off by itself (a transparent PNG works too). Check the preview: hair edges should be clean.</li>
            </ol>
          </div>
        )}
        <div className="ppl-tools">
          <label className="ppl-search"><Search size={14} /><input className="input" placeholder="Find someone" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find someone" /></label>
          <label className="small"><input type="checkbox" checked={everyone} onChange={(e) => setEveryone(e.target.checked)} /> Spectators too</label>
        </div>
        {err && <p className="error-text small" role="alert">{err}</p>}
        {rows === null ? <p className="muted small">Loading…</p> : list.length === 0 ? <p className="muted small">Nobody here yet.</p> : (
          <ul className="ppl-list">{list.map((r) => <Person key={r.user_id} r={r} onErr={setErr} />)}</ul>
        )}
      </div>
    </section>
  );
}

function Person({ r, onErr }: { r: RegistrationRow; onErr: (e: string | null) => void }) {
  const p = r.profile;
  const discord = p?.display_name || p?.username?.replace(/#0$/, "") || "Unknown";
  const [v, setV] = useState(p?.nickname ?? "");
  const latest = useRef(v);
  latest.current = v;
  const [busy, setBusy] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => setV(p?.nickname ?? ""), [p?.nickname]);
  const label = p?.nickname || discord;
  const saveName = async (typed = latest.current) => {
    if ((typed.trim() || null) === (p?.nickname?.trim() || null)) return;
    setBusy("name"); onErr(null);
    try { await setAlias(r.user_id, typed, p?.nickname ?? null); } catch (e) { onErr((e as Error).message); setV(p?.nickname ?? ""); }
    setBusy(null);
  };
  const pick = async (f: File | undefined) => {
    if (!f) return;
    setBusy("photo"); onErr(null);
    try { await setPhoto(r.user_id, f, p?.photo_url ?? null, label); } catch (e) { onErr(`${label}: ${(e as Error).message}`); }
    setBusy(null);
    if (file.current) file.current.value = "";
  };
  return (
    <li className="ppl-row">
      <span className="ppl-face">
        {p?.photo_url ? <img src={p.photo_url} alt="" /> : p?.avatar_url ? <img className="is-round" src={p.avatar_url} alt="" referrerPolicy="no-referrer" /> : <span className="ppl-ini">{label.slice(0, 1).toUpperCase()}</span>}
      </span>
      <span className="ppl-names">
        <input className="input" maxLength={40} value={v} placeholder={discord} aria-label={`Known as (${discord})`} disabled={busy === "name"}
          onChange={(e) => { latest.current = e.target.value; setV(e.target.value); }} onBlur={(e) => saveName(e.currentTarget.value)} onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()} />
        <small className="muted">Discord: {discord}{r.attend_as !== "player" ? " · spectator" : ""}{busy === "name" ? " · renaming everywhere…" : ""}</small>
      </span>
      <span className="ppl-acts">
        <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => pick(e.target.files?.[0])} />
        <button className="btn btn-sm" disabled={!!busy} onClick={() => file.current?.click()}><ImagePlus size={14} /> {busy === "photo" ? "Cutting out…" : p?.photo_url ? "New photo" : "Photo"}</button>
        {p?.photo_url && <button className="btn btn-sm btn-ghost btn-icon" disabled={!!busy} aria-label={`Remove ${label}'s photo`} title="Remove the photo (Undo brings it back)"
          onClick={async () => { setBusy("photo"); try { await clearPhoto(r.user_id, p.photo_url ?? null, label); } catch (e) { onErr((e as Error).message); } setBusy(null); }}><Trash2 size={14} /></button>}
      </span>
    </li>
  );
}
