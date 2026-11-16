// Live-tab cards for the newer show extras:
//   CasterCuesCard  (Graphics) one-line cues to the casters' tablet page (/casters)
//   PhotosCard      (Graphics) approve / reject spectators' crowd photos for the TVs and break screen
//   MvpCard         (Match)    open a series' MVP vote, see each series' MVP and the tournament MVP race
//   ChaptersCard    (Match)    YouTube chapters for each day's stream, ready to copy
//   PredictorCard   (Graphics) crown the predictor of the day; the day's recap link
// Every change here can be undone (bottom bar / Ctrl+Z).

import { ask } from "../lib/confirm";
import { BellRing, Check, Clapperboard, Copy, Crown, ExternalLink, Image as ImageIcon, Trash2, Trophy, Undo2, X } from "lucide-react";
import { eventDay } from "../lib/event";
import { crownPredictor, DEFAULT_BONUS, predictorLine, useDayPredictors } from "../lib/predictors";
import { useState } from "react";
import { vodChapters } from "../lib/chapters";
import { photoUrl, reviewPhoto, usePhotos, type Photo } from "../lib/photos";
import { usePolls, useSeries, useTeamsOrPlaceholders, type Series } from "../lib/series";
import { useSeriesClock } from "../lib/seriesClock";
import type { useHubState } from "../lib/state";
import { offerUndo } from "../lib/undo";
import { mvpTally, openMvpVote } from "../lib/votes";
import { SITE_URL } from "../lib/site";

type Hub = ReturnType<typeof useHubState>;
const QUICK_CUES = ["30 seconds to break", "Wrap up", "Go to replay", "Throw to the break", "Back to the game", "Stretch: we're waiting on players", "Read the sponsor / fund thanks"];

export function CasterCuesCard({ hub }: { hub: Hub }) {
  const [text, setText] = useState("");
  const cue = hub.state.cue;
  const send = (t: string) => {
    const was = { ...cue };
    const v = t.trim().slice(0, 80);
    hub.patch({ cue: { text: v, at: v ? Date.now() : null } });
    offerUndo(v ? `Caster cue “${v}”` : "Caster cue cleared", () => hub.patch({ cue: was }));
    setText("");
  };
  return (
    <div className="ov-card">
      <header><BellRing size={16} /> Caster cues <a className="btn btn-sm btn-ghost" href="/casters" target="_blank" rel="noreferrer"><ExternalLink size={13} /> Open /casters</a></header>
      <p className="muted xs">Shows big on the casters’ tablet page (/casters, no sign-in: open it on their tablet). It flashes for 15 s when it changes.</p>
      {cue.text ? <p className="row small"><span className="pill pill-accent">Showing</span> {cue.text} <button className="btn btn-sm btn-ghost" onClick={() => send("")}><X size={13} /> Clear</button></p> : <p className="muted small">No cue showing.</p>}
      <div className="row cue-quick">
        {QUICK_CUES.map((c) => <button key={c} className="btn btn-sm" onClick={() => send(c)}>{c}</button>)}
      </div>
      <form className="row" onSubmit={(e) => { e.preventDefault(); if (text.trim()) send(text); }}>
        <input className="input" maxLength={80} value={text} onChange={(e) => setText(e.target.value)} placeholder="Your own cue (up to 80 characters)" aria-label="Cue" />
        <button className="btn btn-sm btn-primary" disabled={!text.trim()}>Send</button>
      </form>
    </div>
  );
}

export function PhotosCard({ me }: { me: string | null }) {
  const rows = usePhotos("all", 120);
  const [tab, setTab] = useState<"pending" | "approved" | "rejected">("pending");
  const [err, setErr] = useState<string | null>(null);
  const list = (rows ?? []).filter((p) => p.status === tab);
  const count = (s: Photo["status"]) => (rows ?? []).filter((p) => p.status === s).length;
  const review = (p: Photo, s: Photo["status"]) => reviewPhoto(p, s, me).then(() => setErr(null), (e) => setErr((e as Error).message));
  return (
    <div className="ov-card">
      <header><ImageIcon size={16} /> Crowd photos</header>
      <p className="muted xs">Spectators share photos from the spectator app (Home → Share a photo). Approved ones rotate on the venue TVs and the break screen.</p>
      <div className="seg" role="group" aria-label="Show photos">
        <button aria-pressed={tab === "pending"} onClick={() => setTab("pending")}>Waiting ({count("pending")})</button>
        <button aria-pressed={tab === "approved"} onClick={() => setTab("approved")}>On the wall ({count("approved")})</button>
        <button aria-pressed={tab === "rejected"} onClick={() => setTab("rejected")}>Rejected ({count("rejected")})</button>
      </div>
      {err && <p className="error-text small" role="alert">{err}</p>}
      {rows === null ? <p className="muted small">Loading…</p> : !list.length ? <p className="muted small">{tab === "pending" ? "Nothing waiting." : "None."}</p> : (
        <ul className="ph-grid">
          {list.map((p) => (
            <li key={p.id}>
              <a href={photoUrl(p.path)} target="_blank" rel="noreferrer"><img src={photoUrl(p.path)} alt={p.caption ?? "Crowd photo"} loading="lazy" /></a>
              {p.caption && <span className="ph-cap">{p.caption}</span>}
              <span className="ph-btns">
                {tab !== "approved" && <button className="btn btn-sm btn-primary" onClick={() => review(p, "approved")}><Check size={13} /> {tab === "rejected" ? "Approve after all" : "Approve"}</button>}
                {tab === "pending" && <button className="btn btn-sm" onClick={() => review(p, "rejected")}><X size={13} /> Reject</button>}
                {tab === "approved" && <button className="btn btn-sm" onClick={() => review(p, "rejected")}><Trash2 size={13} /> Take off the wall</button>}
                {tab === "rejected" && <button className="btn btn-sm btn-ghost" onClick={() => review(p, "pending")}><Undo2 size={13} /> Back to waiting</button>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function MvpCard({ hub }: { hub: Hub }) {
  const series = useSeries() ?? [];
  const teams = useTeamsOrPlaceholders();
  const polls = usePolls() ?? [];
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const t = mvpTally(polls, series);
  const hasVote = (s: Series) => polls.some((p) => p.purpose === "mvp" && p.series_id === s.id);
  // the series on air, then finished ones without a vote, most recent first
  const candidates = [...series].filter((s) => (s.status === "live" || s.status === "done") && !hasVote(s)).sort((a, b) => (a.status === "live" ? -1 : b.status === "live" ? 1 : b.position - a.position)).slice(0, 4);
  const open = (s: Series) => openMvpVote(hub, s, series, teams).then((m) => { setMsg(m); setErr(null); }, (e) => setErr((e as Error).message));
  return (
    <div className="ov-card">
      <header><Crown size={16} /> MVP votes</header>
      <p className="muted xs">After a series, spectators vote for its MVP from the six players (a poll on stream; voting earns Indie Coins). The series MVP is the most-voted; the tournament MVP is whoever was series MVP most often.</p>
      <div className="row">
        {candidates.length ? candidates.map((s) => <button key={s.id} className="btn btn-sm" onClick={() => open(s)}>Open {s.code} MVP vote</button>) : <span className="muted small">Every played series has its vote.</span>}
      </div>
      {msg && <p className="muted small">{msg}</p>}
      {err && <p className="error-text small" role="alert">{err}</p>}
      {t.perSeries.length > 0 && (
        <>
          <p className="small"><b>Series MVPs:</b> {t.perSeries.map((m) => `${m.series.code} ${m.player} (${m.votes}/${m.total})`).join(" · ")}</p>
          <ol className="mvp-race">
            {t.ranking.slice(0, 5).map((r, i) => <li key={r.player}><b>{i + 1}. {r.player}</b> <span className="muted xs">{r.titles} title{r.titles === 1 ? "" : "s"} · {r.votes} votes{r.series.length ? ` · ${r.series.join(", ")}` : ""}</span></li>)}
          </ol>
        </>
      )}
    </div>
  );
}

export function ChaptersCard() {
  const series = useSeries() ?? [];
  const teams = useTeamsOrPlaceholders();
  const clock = useSeriesClock() ?? [];
  const days = vodChapters(clock, series, teams);
  const [copied, setCopied] = useState<string | null>(null);
  const copy = (d: { day: string; text: string }) => navigator.clipboard.writeText(d.text).then(() => { setCopied(d.day); setTimeout(() => setCopied(null), 2000); });
  return (
    <div className="ov-card">
      <header><Clapperboard size={16} /> YouTube chapters</header>
      <p className="muted xs">From where each draft and game started in the stream (the series timer, while streaming). Paste into the VOD’s description. If the stream was restarted that day, the times after the restart are off.</p>
      {!days.length ? <p className="muted small">None yet: they appear once games are started while the stream is live.</p> : days.map((d) => (
        <details key={d.day} className="chap">
          <summary><b>{d.label}</b> <span className="muted xs">{d.count} chapter{d.count === 1 ? "" : "s"}{d.count < 3 ? " (YouTube needs at least 3)" : ""}</span>
            <button className="btn btn-sm" onClick={(e) => { e.preventDefault(); copy(d); }}><Copy size={13} /> {copied === d.day ? "Copied" : "Copy"}</button></summary>
          <pre className="chap-text">{d.text}</pre>
        </details>
      ))}
    </div>
  );
}

/** Graphics: today's best predictors, crown the predictor of the day (bonus + lower third), and the day's recap link. */
export function PredictorCard({ hub, crowning = true }: { hub: Hub; crowning?: boolean }) {
  const day = eventDay();
  const { rows, reload } = useDayPredictors(day, 5);
  const [bonus, setBonus] = useState(DEFAULT_BONUS);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const crowned = rows?.find((r) => r.crowned);
  const crown = async () => {
    if (!rows?.length) return;
    if (!(await ask(`Crown ${rows[0].name} predictor of the day, pay ${bonus} bonus Indie Coins and show it on stream?${crowned ? `\n\n${crowned.name} was crowned earlier: that crown and its bonus are replaced.` : ""}`))) return;
    try { setMsg(await crownPredictor(hub, day, bonus)); setErr(null); reload(); } catch (e) { setErr((e as Error).message); }
  };
  const recapUrl = `${SITE_URL}/recap?day=${day}`;
  return (
    <div className="ov-card">
      <header><Trophy size={16} /> {crowning ? "Predictor of the day" : "Day recap"}</header>
      {crowning && <>
      <p className="muted xs">Most right calls on today’s predictions, then most coins won. Crowning pays a bonus and shows a lower third on stream; undo takes both back.</p>
      {rows === null ? <p className="muted small">Loading…</p> : rows.length === 0 ? <p className="muted small">Nobody has called a prediction right today yet.</p> : (
        <ol className="mvp-race">
          {rows.map((r) => (
            <li key={r.rank + r.name}><b>{r.rank}. {r.name}</b>{r.crowned && <span className="pill pill-ok" style={{ marginLeft: 6 }}><Crown size={11} /> crowned</span>} <span className="muted xs">{predictorLine(r)} · streak {r.streak}</span></li>
          ))}
        </ol>
      )}
      <div className="row">
        <label className="field" style={{ width: 120 }}>Bonus
          <input className="input" type="number" min={0} max={1000} step={50} value={bonus} onChange={(e) => setBonus(Math.max(0, Math.min(1000, Number(e.target.value) || 0)))} />
        </label>
        <button className="btn btn-sm btn-primary" disabled={!rows?.length} onClick={crown} style={{ alignSelf: "flex-end" }}><Crown size={14} /> Crown {rows?.[0]?.name ?? "the top predictor"}</button>
      </div>
      {msg && <p className="muted small">{msg}</p>}
      {err && <p className="error-text small" role="alert">{err}</p>}
      </>}
      <div className="row" style={{ marginTop: 6 }}>
        <span className="small"><b>Day recap</b> (results, MVPs, clip and predictor of the day, crowd photos): </span>
        <a className="btn btn-sm btn-ghost" href={recapUrl} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Open</a>
        <button className="btn btn-sm btn-ghost" onClick={() => navigator.clipboard.writeText(recapUrl).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); })}>{copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "Copied" : "Copy link"}</button>
      </div>
    </div>
  );
}
