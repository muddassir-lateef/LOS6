// Dashboard → Cabin screens (its own tab): the two spare screens in each cabin (pages/Cabin.tsx, lib/cabin.ts).
//   Intel screen   competitive intelligence, always (plus the set's draft along the bottom)
//   Action screen  the captain drafts there; after a game the team that lost picks the next map there
// Here: their links (the Action ones carry the cabin's key), which set they follow, each Action screen's mode, how
// long a map pick takes before it flashes, picking a map for a team that can't, messages, and the draft sides from
// the crowd scouting seeds.

import { Activity, Copy, Eye, EyeOff, ExternalLink, KeyRound, Map as MapIcon, MonitorSmartphone, Send, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { ask } from "../lib/confirm";
import { ACTION_MODES, cabinSetOf, crewMapPick, DEFAULT_PICK_FLASH, useCabinKeys, useScreenStatus, type ActionMode, type CabinTeam } from "../lib/cabin";
import { fit } from "../lib/limits";
import { sideName, useSeries, useTeamsOrPlaceholders } from "../lib/series";
import { clearGame, useSeriesDraftPair, useSeriesGames } from "../lib/seriesGames";
import { SITE_URL } from "../lib/site";
import type { useHubState } from "../lib/state";
import { seriesSheet } from "../lib/teamSheets";
import { offerUndo } from "../lib/undo";

type Hub = ReturnType<typeof useHubState>;
const QUICK = ["Ready up: the lobby is open", "Pause approved", "Rehost in progress: stay at your station", "Game starts in 2 minutes", "Captain to the admin desk, please", "Well played! Next game soon"];
const MAX = 80;
const FLASH = [[60, "1 min"], [90, "1:30"], [120, "2 min"], [180, "3 min"], [300, "5 min"]] as const;

export function CabinScreens({ hub }: { hub: Hub }) {
  const show = hub.state.show;
  const msgs = show.cabinMsg ?? {};
  const series = useSeries() ?? [];
  const teams = useTeamsOrPlaceholders();
  const games = useSeriesGames() ?? [];
  const { keys, error: keyErr, reset } = useCabinKeys(true);
  const s = cabinSetOf(series, show.cabinSet);
  const pair = useSeriesDraftPair(s?.id ?? null);
  const sheet = s ? seriesSheet(s, "a", pair.maps, pair.civs, games) : null;
  const [draft, setDraft] = useState<Record<CabinTeam, string>>({ A: "", B: "" });
  const [note, setNote] = useState<string | null>(null);

  const patchShow = (p: Record<string, unknown>, undoText: string, was: Record<string, unknown>) => {
    hub.patch({ show: p });
    offerUndo(undoText, () => hub.patch({ show: was }));
  };
  const send = (cabins: CabinTeam[], text: string) => {
    const next = { ...msgs };
    for (const t of cabins) next[t] = { text: fit(text, MAX), at: Date.now() };
    patchShow({ cabinMsg: next }, text ? `Message on Cabin ${cabins.join(" and ")}` : `Cabin ${cabins.join(" and ")} message cleared`, { cabinMsg: show.cabinMsg ?? {} });
  };
  const link = (t: CabinTeam, action: boolean) => `${SITE_URL}/cabin?team=${t}${action ? `&screen=action${keys?.[t] ? `&key=${keys[t]}` : ""}` : ""}`;

  // the map pick going on now (and how long it's taken)
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 5000); return () => clearInterval(t); }, []);
  const pick = sheet?.pick ?? null;
  const picker = pick && s ? sideName(s, pick.side, series, teams) : "";

  return (
    <div className="ov-card tvs">
      <header><MonitorSmartphone size={16} /> Cabin screens</header>
      <p className="muted xs">Two spare screens per cabin. <b>Intel</b>: competitive intelligence all set long (the opponent, the maps, their civ habits, their civs left, the next map), with the set's draft along the bottom. <b>Action</b>: the captain drafts on it; after each game the team that lost picks the next map on it (it flashes if it takes too long); otherwise the next game, the score, the result. Cabin A holds the set's Team A (the host: a coin toss at Start draft decides it, so seat the teams after the draft is started).</p>

      <div className="row" style={{ gap: 10, flexWrap: "wrap", marginTop: 6 }}>
        <label className="small">Follow
          <select className="select select-sm" value={show.cabinSet ?? ""} onChange={(e) => patchShow({ cabinSet: e.target.value || null }, "Cabin screens follow another set", { cabinSet: show.cabinSet ?? null })}>
            <option value="">The set on air (else the next)</option>
            {series.filter((x) => x.status !== "done").map((x) => <option key={x.id} value={x.code}>{x.code} · {sideName(x, "a", series, teams)} vs {sideName(x, "b", series, teams)}</option>)}
          </select>
        </label>
        <label className="small">A map pick flashes after
          <select className="select select-sm" value={show.cabinPickFlash ?? DEFAULT_PICK_FLASH} onChange={(e) => patchShow({ cabinPickFlash: Number(e.target.value) }, "Map pick flash time changed", { cabinPickFlash: show.cabinPickFlash ?? DEFAULT_PICK_FLASH })}>
            {FLASH.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
      </div>

      {pick && s && (
        <div className="tvs-take on" style={{ marginTop: 8 }}>
          <span className="tvs-sub"><MapIcon size={14} /> Map pick for game {pick.game}</span>
          <span className="row" style={{ gap: 6, flexWrap: "wrap" }}>
            <b>{picker}</b><span className="muted small">picking ({Math.round((Date.now() - Date.parse(pick.since)) / 60000)} min). For them:</span>
            {pick.options.map((m) => <button key={m} className="btn btn-sm" onClick={async () => { if (await ask(`Set game ${pick.game} of ${s.code} on ${m} for ${picker}?`)) crewMapPick(s.id, pick.game, m).then(() => { setNote(`Game ${pick.game} on ${m}.`); offerUndo(`${s.code} game ${pick.game} set on ${m}`, () => clearGame(s.id, pick.game)); }, (e) => setNote((e as Error).message)); }}>{m}</button>)}
          </span>
        </div>
      )}

      {(["A", "B"] as CabinTeam[]).map((t) => (
        <div key={t} className="tvs-l" style={{ marginTop: 8 }}>
          <span className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <b>Cabin {t}</b>
            <a className="btn btn-sm btn-ghost" href={link(t, false)} target="_blank" rel="noreferrer"><ExternalLink size={13} /> Intel</a>
            <a className="btn btn-sm btn-ghost" href={link(t, true)} target="_blank" rel="noreferrer"><ExternalLink size={13} /> Action</a>
            <button className="btn btn-sm btn-ghost" onClick={() => navigator.clipboard?.writeText(`${link(t, false)}\n${link(t, true)}`)}><Copy size={13} /> Copy both links</button>
            <select className="select select-sm" aria-label={`Cabin ${t} Action screen`} value={show.cabinAction?.[t] ?? "auto"} onChange={(e) => patchShow({ cabinAction: { ...(show.cabinAction ?? {}), [t]: e.target.value } }, `Cabin ${t} Action screen: ${e.target.value}`, { cabinAction: show.cabinAction ?? {} })}>
              {ACTION_MODES.map(([v, l]) => <option key={v} value={v}>Action: {v === "auto" ? l : `hold on ${l}`}</option>)}
            </select>
            {msgs[t]?.text ? <span className="small">On screen: <b>{msgs[t]!.text}</b> <button className="btn btn-sm btn-ghost" onClick={() => send([t], "")}><X size={13} /> Clear</button></span> : null}
          </span>
          <span className="row" style={{ gap: 6, marginTop: 4 }}>
            <input className="input input-sm" value={draft[t]} maxLength={MAX} placeholder={`Message to Cabin ${t} (both screens)`} onChange={(e) => setDraft({ ...draft, [t]: e.target.value })}
              onKeyDown={(e) => { if (e.key === "Enter" && draft[t].trim()) { send([t], draft[t].trim()); setDraft({ ...draft, [t]: "" }); } }} />
            <button className="btn btn-sm" disabled={!draft[t].trim()} onClick={() => { send([t], draft[t].trim()); setDraft({ ...draft, [t]: "" }); }}><Send size={13} /> Send</button>
          </span>
        </div>
      ))}
      <div className="row" style={{ gap: 6, flexWrap: "wrap", marginTop: 8 }}>
        <span className="muted xs">To both cabins:</span>
        {QUICK.map((m) => <button key={m} className="btn btn-sm btn-ghost" onClick={() => send(["A", "B"], m)}>{m}</button>)}
        {(msgs.A?.text || msgs.B?.text) && <button className="btn btn-sm btn-ghost" onClick={() => send(["A", "B"], "")}><X size={13} /> Clear both</button>}
      </div>

      <details className="tvs-more" style={{ marginTop: 8 }}>
        <summary className="small"><KeyRound size={13} /> The Action screens' keys</summary>
        <p className="muted xs">Each Action link carries its cabin's key, so only that screen can pick its map. Lost a link or a PC? New keys make the old links stop working.</p>
        {keyErr ? <p className="muted xs">{keyErr}</p> : <button className="btn btn-sm btn-ghost" onClick={async () => { if (await ask("Make new keys? The Action screens' old links stop working; open the new ones on the cabin PCs.")) reset().then(() => setNote("New keys: open the new Action links on the cabin PCs."), (e) => setNote((e as Error).message)); }}>New keys</button>}
      </details>
      {note && <p className="small" role="status">{note}</p>}
    </div>
  );
}

/** The four cabin links in full, each with Copy and Open: what to open on each cabin's two spare screens. */
export function CabinLinks() {
  const { keys, error } = useCabinKeys(true);
  const [copied, setCopied] = useState<string | null>(null);
  const url = (t: CabinTeam, action: boolean) => `${SITE_URL}/cabin?team=${t}${action ? `&screen=action${keys?.[t] ? `&key=${keys[t]}` : ""}` : ""}`;
  const copy = (k: string, u: string) => { void navigator.clipboard?.writeText(u); setCopied(k); setTimeout(() => setCopied((c) => (c === k ? null : c)), 1500); };
  return (
    <div className="ov-card tvs">
      <header><KeyRound size={16} /> The cabin links</header>
      <p className="muted xs">Open each on its cabin's spare screen and press F11. They don't change for the whole tournament unless you make new keys (below). <b>Action</b> links carry the cabin's key, so only that screen can draft and pick its map: keep them off group chats.</p>
      {error && <p className="error-text small">{error}</p>}
      {(["A", "B"] as CabinTeam[]).map((t) => (
        <div key={t} className="cab-links">
          <b className="cab-links-t">Cabin {t}</b>
          {([[false, "Intel", "competitive intelligence, view only"], [true, "Action", "the captain drafts and picks maps here"]] as const).map(([action, label, sub]) => {
            const k = `${t}${label}`, u = url(t, action);
            return (
              <div key={k} className="cab-link">
                <span className="cab-link-l"><b>{label}</b><small className="muted">{sub}</small></span>
                <input className="input input-sm mono" readOnly value={action && !keys ? "Loading the key…" : u} onFocus={(e) => e.currentTarget.select()} />
                <button className="btn btn-sm" disabled={action && !keys} onClick={() => copy(k, u)}><Copy size={13} /> {copied === k ? "Copied" : "Copy"}</button>
                <a className="btn btn-sm btn-ghost" href={u} target="_blank" rel="noreferrer"><ExternalLink size={13} /> Open</a>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}


/** A page drawn at 1920×1080 and scaled down to fit its box: the crew's preview of a cabin screen. */
function ScaledFrame({ src, title }: { src: string; title: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(0.25);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(() => setK(el.clientWidth / 1920));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={box} className="cab-prev">
      <iframe src={src} title={title} style={{ width: 1920, height: 1080, transform: `scale(${k})` }} tabIndex={-1} />
    </div>
  );
}

const ago = (at: number) => { const s = Math.max(0, Math.round((Date.now() - at) / 1000)); return s < 60 ? `${s}s ago` : `${Math.round(s / 60)} min ago`; };

/** Live: what each cabin screen is showing right now (they report it themselves), hold the Action screen on a view,
 *  and a preview of each (the preview never takes the captain seat or plays the toss fight). */
export function CabinLive({ hub }: { hub: Hub }) {
  const show = hub.state.show;
  const status = useScreenStatus();
  const { keys } = useCabinKeys(true);
  const [prev, setPrev] = useState(() => { try { return localStorage.getItem("los6.cabinPreview") === "1"; } catch { return false; } });
  const flip = () => { const v = !prev; setPrev(v); try { localStorage.setItem("los6.cabinPreview", v ? "1" : "0"); } catch { /* private mode */ } };
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 5000); return () => clearInterval(t); }, []);
  const setMode = (t: CabinTeam, m: ActionMode) => {
    const was = show.cabinAction ?? {};
    hub.patch({ show: { cabinAction: { ...was, [t]: m } } });
    offerUndo(`Cabin ${t} Action screen: ${ACTION_MODES.find((x) => x[0] === m)?.[1]}`, () => hub.patch({ show: { cabinAction: was } }));
  };
  const url = (t: CabinTeam, action: boolean) => `${SITE_URL}/cabin?team=${t}${action ? `&screen=action${keys?.[t] ? `&key=${keys[t]}` : ""}` : ""}&preview=1`;
  return (
    <div className="ov-card tvs">
      <header><Activity size={16} /> Live: what the cabin screens show
        <span className="spacer" />
        <button className="btn btn-sm btn-ghost" onClick={flip}>{prev ? <><EyeOff size={13} /> Hide previews</> : <><Eye size={13} /> Show previews</>}</button>
      </header>
      <p className="muted xs">Each open cabin screen reports what it's on. Hold an Action screen on a view if something's wrong (it goes back to following the set on <b>Auto</b>). Previews show the same page without taking the captain's seat.</p>
      <div className="cab-live">
        {(["A", "B"] as CabinTeam[]).map((t) => {
          const mine = (scr: "action" | "intel") => status.filter((x) => x.cabin === t && x.screen === scr).sort((a, b) => b.at - a.at);
          const act = mine("action"), intel = mine("intel");
          const mode = (show.cabinAction?.[t] ?? "auto") as ActionMode;
          return (
            <div key={t} className="cab-live-c">
              <b className="cab-live-t">Cabin {t}</b>
              <div className="cab-live-row">
                <span className={`cab-dot${act.length ? " on" : ""}`} />
                <span><b>Action</b> {act.length ? <>· {act[0].label}{act[0].set ? ` · ${act[0].set}` : ""} <small className="muted">(open since {ago(act[0].at)}{act.length > 1 ? `, on ${act.length} devices` : ""})</small></> : <span className="muted">· not open anywhere</span>}</span>
              </div>
              <div className="cab-live-row">
                <span className={`cab-dot${intel.length ? " on" : ""}`} />
                <span><b>Intel</b> {intel.length ? <>· {intel[0].label}{intel.length > 1 ? <small className="muted"> (on {intel.length} devices)</small> : null}</> : <span className="muted">· not open anywhere</span>}</span>
              </div>
              <label className="small cab-live-mode">Action screen shows
                <select className="select select-sm" value={mode} onChange={(e) => setMode(t, e.target.value as ActionMode)}>
                  {ACTION_MODES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
                {mode !== "auto" && <button className="btn btn-sm btn-ghost" onClick={() => setMode(t, "auto")}>Back to Auto</button>}
              </label>
              {prev && <>
                <span className="muted xs">Action screen</span>
                <ScaledFrame src={url(t, true)} title={`Cabin ${t} Action preview`} />
                <span className="muted xs">Intel screen</span>
                <ScaledFrame src={url(t, false)} title={`Cabin ${t} Intel preview`} />
              </>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
