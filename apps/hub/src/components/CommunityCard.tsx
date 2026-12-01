// Users → Pakistani community: the player list on the aoepak.com front page. Sync pulls every player with
// the Pakistani flag from aoe2companion (in this browser); add someone of Pakistani origin by link; hide anyone
// who shouldn't be listed. LOS6 players are on it automatically. lib/communityAdmin.ts does the work.

import { Eye, EyeOff, ExternalLink, Globe2, Plus, RefreshCw, Square, Trash2 } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { ask } from "../lib/confirm";
import { avatarUrl, groupPeople, mainRating, profileUrl, splitClan } from "../lib/community";
import { addCommunity, removeCommunity, setCommunityHidden, syncCommunity, useCommunity, type CommunityRow } from "../lib/communityAdmin";
import "./community.css";

// a flag picture (Windows can't draw flag emoji)
const Flag = ({ cc }: { cc: string | null | undefined }) => (cc && /^[a-z]{2}$/i.test(cc) ? <img className="cm-flag" src={`https://flagcdn.com/w40/${cc.toLowerCase()}.png`} alt={cc.toUpperCase()} title={cc.toUpperCase()} width={18} height={12} loading="lazy" /> : null);
const when = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Karachi", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "never");
const SHOW = 40;

export function CommunityCard() {
  const { rows, state } = useCommunity();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [link, setLink] = useState("");
  const [q, setQ] = useState("");
  const [view, setView] = useState<"shown" | "manual" | "hidden">("shown");
  const [more, setMore] = useState(false);
  const stop = useRef<AbortController | null>(null);

  const sync = async (relinkAll = false) => {
    stop.current = new AbortController();
    setMsg(null); setBusy("Starting…");
    try {
      const r = await syncCommunity({ onProgress: setBusy, signal: stop.current.signal, relinkAll });
      setMsg({ ok: true, text: `Found ${r.found} players with the Pakistani flag (${r.new} new).${r.linked ? ` Checked linked accounts for ${r.linked}.` : ""} ${r.counted} played in the last 7 days.${r.missed ? ` ${r.missed} LOS6 account${r.missed === 1 ? "" : "s"} couldn't be read (aoe2companion busy): press Sync again in a minute.` : ""}` });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).name === "AbortError" ? "Stopped. What was saved stays; press Sync again to finish." : (e as Error).message });
    } finally { setBusy(null); stop.current = null; }
  };
  const add = async () => {
    setMsg(null); setBusy("Looking them up…");
    try { const a = await addCommunity(link); setLink(""); setMsg({ ok: true, text: `${splitClan(a.name).name} is on the list.` }); }
    catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
    finally { setBusy(null); }
  };
  const remove = async (r: CommunityRow) => {
    if (!(await ask(`Remove ${r.name} from the list?`, { ok: "Remove", danger: true }))) return;
    removeCommunity(r).catch((e) => setMsg({ ok: false, text: e.message }));
  };

  const counts = useMemo(() => ({
    shown: rows?.filter((r) => !r.hidden).length ?? 0,
    people: rows ? groupPeople(rows.filter((r) => !r.hidden)).length : 0,
    manual: rows?.filter((r) => r.source === "manual" && !r.hidden).length ?? 0,
    hidden: rows?.filter((r) => r.hidden).length ?? 0,
    los6: rows?.filter((r) => r.los6 && !r.hidden).length ?? 0,
  }), [rows]);

  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (rows ?? [])
      .filter((r) => (view === "hidden" ? r.hidden : !r.hidden && (view !== "manual" || r.source === "manual")))
      .filter((r) => !t || r.name.toLowerCase().includes(t) || String(r.profile_id) === t)
      .sort((a, b) => (mainRating(b)?.r ?? 0) - (mainRating(a)?.r ?? 0) || a.name.localeCompare(b.name));
  }, [rows, q, view]);
  const shown = more || q ? list : list.slice(0, SHOW);

  return (
    <section className="card">
      <div className="card-head">
        <h2 className="card-title"><Globe2 size={16} /> Pakistani community</h2>
        <a className="muted xs" href={location.origin + "/players"} target="_blank" rel="noreferrer">aoepak.com/players <ExternalLink size={11} /></a>
      </div>
      <div className="card-body stack">
        <p className="muted small">
          The player list on <b>aoepak.com/players</b> (the front page links to it and shows how many are in a game right now). <b>Sync</b> pulls every player with the
          Pakistani flag from aoe2companion (about a minute). Players of Pakistani origin without the flag: paste their aoe2companion
          link below. LOS6 players are on it automatically. <b>Hide</b> anyone who shouldn't be listed; a sync never brings them back.
        </p>
        <p className="small cm-stats">
          <b>{counts.people}</b> people ({counts.shown} accounts) · {counts.manual} added by hand · {counts.los6} LOS6 accounts · {counts.hidden} hidden
          <span className="muted"> · last sync {when(state?.synced_at)}{state?.found ? ` (${state.found} found)` : ""}</span>
        </p>
        <div className="row">
          {busy && stop.current ? (
            <button className="btn btn-sm" onClick={() => stop.current?.abort()}><Square size={13} /> Stop</button>
          ) : (
            <button className="btn btn-sm btn-primary" disabled={!!busy} onClick={() => sync(false)}><RefreshCw size={14} /> Sync from aoe2companion</button>
          )}
          <button className="btn btn-sm btn-ghost" disabled={!!busy} title="Look up linked accounts again for everyone (slow: about a request a second)" onClick={() => sync(true)}>Re-check linked accounts</button>
        </div>
        <form className="row cm-add" onSubmit={(e) => { e.preventDefault(); if (link.trim()) add(); }}>
          <input className="input" value={link} onChange={(e) => setLink(e.target.value)} placeholder="aoe2companion.com/players/… or profile ID" aria-label="aoe2companion link or profile ID to add" />
          <button className="btn btn-sm" disabled={!!busy || !link.trim()}><Plus size={14} /> Add</button>
        </form>
        {busy && <p className="small muted" role="status">{busy}</p>}
        {msg && <p className={`small ${msg.ok ? "cm-ok" : "error-text"}`} role={msg.ok ? "status" : "alert"}>{msg.text}</p>}

        <div className="row cm-filter">
          <div className="seg" role="tablist">
            {([["shown", `Shown (${counts.shown})`], ["manual", `Added by hand (${counts.manual})`], ["hidden", `Hidden (${counts.hidden})`]] as const).map(([k, l]) => (
              <button key={k} role="tab" aria-selected={view === k} className={`btn btn-sm ${view === k ? "btn-on" : "btn-ghost"}`} onClick={() => setView(k)}>{l}</button>
            ))}
          </div>
          <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or ID" aria-label="Search the community list" />
        </div>
        {rows === null ? <p className="muted small">Loading…</p> : !list.length ? <p className="muted small">{q ? "Nobody matches." : view === "hidden" ? "Nobody is hidden." : view === "manual" ? "Nobody added by hand yet." : "Empty: press Sync."}</p> : (
          <ul className="cm-list">
            {shown.map((r) => {
              const { clan, name } = splitClan(r.name);
              const mr = mainRating(r);
              const av = avatarUrl(r.avatar);
              return (
                <li key={r.profile_id}>
                  {av ? <img className="cm-av" src={av} alt="" width={28} height={28} loading="lazy" /> : <span className="cm-av">{name.slice(0, 1).toUpperCase()}</span>}
                  <span className="cm-name">
                    <b><Flag cc={r.country} /> {name}</b>
                    <small className="muted">{clan ? `[${clan}] · ` : ""}{r.person_id ? "alt account · " : ""}{r.profile_id}</small>
                  </span>
                  {r.los6 && <span className="pill pill-accent">LOS6</span>}
                  {r.source === "manual" && <span className="pill">By hand</span>}
                  <span className="cm-r">{mr ? <>{mr.r}<small> {mr.board}</small></> : <small className="muted">no rating</small>}</span>
                  <a className="btn btn-ghost btn-icon btn-sm" href={profileUrl(r.profile_id)} target="_blank" rel="noreferrer" aria-label={`${name} on aoe2companion`}><ExternalLink size={14} /></a>
                  {r.hidden
                    ? <button className="btn btn-ghost btn-icon btn-sm" title="Show on the list again" aria-label={`Show ${name}`} onClick={() => setCommunityHidden(r, false).catch((e) => setMsg({ ok: false, text: e.message }))}><Eye size={15} /></button>
                    : <button className="btn btn-ghost btn-icon btn-sm" title="Hide from the list" aria-label={`Hide ${name}`} onClick={() => setCommunityHidden(r, true).catch((e) => setMsg({ ok: false, text: e.message }))}><EyeOff size={15} /></button>}
                  {r.source === "manual" && <button className="btn btn-ghost btn-icon btn-sm" title="Remove (added by hand)" aria-label={`Remove ${name}`} onClick={() => remove(r)}><Trash2 size={14} /></button>}
                </li>
              );
            })}
          </ul>
        )}
        {!more && !q && list.length > SHOW && <button className="btn btn-sm btn-ghost" onClick={() => setMore(true)}>Show all {list.length}</button>}
      </div>
    </section>
  );
}
