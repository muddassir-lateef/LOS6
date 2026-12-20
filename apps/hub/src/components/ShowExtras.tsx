// Live-tab cards for the newer show extras:
//   CasterCuesCard  (Graphics) one-line cues to the casters' tablet page (/casters)
//   PhotosCard      (Graphics) approve / reject spectators' crowd photos for the TVs and break screen
//   MvpCard         (Match)    open a series' MVP vote, see each series' MVP and the tournament MVP race
//   ChaptersCard    (Match)    YouTube chapters for each day's stream, ready to copy
//   PredictorCard   (Graphics) crown the predictor of the day; the day's recap link
// Every change here can be undone (bottom bar / Ctrl+Z).

import { ask } from "../lib/confirm";
import { BellRing, Check, Clapperboard, Coins, Copy, Crown, Flag, ExternalLink, Image as ImageIcon, Sparkles, Trash2, Trophy, Undo2, X } from "lucide-react";
import { eventDay } from "../lib/event";
import { crownPredictor, DEFAULT_BONUS, predictorLine, useDayPredictors } from "../lib/predictors";
import { useEffect, useState } from "react";
import { supabase } from "../lib/auth";
import { readFailed } from "../lib/net";
import { coinFmt } from "../lib/coins";
import { vodChapters } from "../lib/chapters";
import { photoUrl, reviewPhoto, usePhotos, type Photo } from "../lib/photos";
import { usePolls, useSeries, useTeamsOrPlaceholders, type Series } from "../lib/series";
import { useSeriesClock } from "../lib/seriesClock";
import type { useHubState } from "../lib/state";
import { offerUndo } from "../lib/undo";
import { CoinTest } from "./CoinTest";
import { mvpTally, openMvpVote } from "../lib/votes";
import { useMvpPolls } from "../lib/prizeCeremony";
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
  const polls = useMvpPolls() ?? []; // every MVP vote of the event, not just the latest polls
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
      <p className="muted xs">After a series, spectators vote for its MVP from the six players (a poll on stream; voting earns Indy Coins). The series MVP is the most-voted; the tournament MVP is whoever was series MVP most often. At the prize draft, the player in a team with the most MVP votes picks first.</p>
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
  const bonus = DEFAULT_BONUS; // fixed (migration 0054): the crew doesn't choose the amount
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const crowned = rows?.find((r) => r.crowned);
  const crown = async () => {
    if (!rows?.length) return;
    if (!(await ask(`Crown ${rows[0].name} predictor of the day, pay ${bonus} bonus Indy Coins and show it on stream?${crowned ? `\n\n${crowned.name} was crowned earlier: that crown and its bonus are replaced.` : ""}`))) return;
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
        <span className="muted small">Bonus: a fixed {bonus} Indy Coins</span>
        <button className="btn btn-sm btn-primary" disabled={!rows?.length} onClick={crown}><Crown size={14} /> Crown {rows?.[0]?.name ?? "the top predictor"}</button>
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

/** Audience: credit every profile the same number of bonus Indy Coins (coins_bonus_all, migration 0111), with Undo. */
export function CoinsForAllCard() {
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const n = Math.floor(Number(amount));
  const ok = Number.isFinite(n) && n >= 1 && n <= 10000;
  const credit = async () => {
    if (!ok || !(await ask(`Give everyone ${coinFmt(n)} bonus Indy Coins? Every profile gets the same amount.`))) return;
    setBusy(true); setErr(null);
    try {
      const { data, error } = await supabase.rpc("coins_bonus_all", { p_amount: n });
      if (error) throw new Error(error.message);
      const r = data as { people: number; amount: number; ids: number[] };
      setMsg(`+${coinFmt(r.amount)} Indy Coins to ${r.people} people.`);
      setAmount("");
      offerUndo(`+${coinFmt(r.amount)} Indy Coins to everyone`, async () => {
        const { error } = await supabase.rpc("coins_bonus_all_undo", { p_ids: r.ids });
        if (error) throw new Error(error.message);
        setMsg(null);
      });
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="ov-card">
      <header><Coins size={16} /> Indy Coins for everyone</header>
      <p className="muted xs">Credits every profile the same bonus at once (e.g. so people with 0 can stake again). Undo takes the whole batch back. Not possible after the coin race's final whistle.</p>
      <div className="row">
        <input className="input" type="number" inputMode="numeric" min={1} max={10000} placeholder="Amount, e.g. 200" value={amount} onChange={(e) => setAmount(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void credit()} style={{ width: 160 }} />
        <button className="btn btn-sm btn-primary" disabled={!ok || busy} onClick={credit}><Coins size={14} /> Credit everyone</button>
      </div>
      {msg && <p className="muted small">{msg}</p>}
      {err && <p className="error-text small" role="alert">{err}</p>}
    </div>
  );
}

type RaceRow = { user_id: string; rank: number; prize_rank: number | null; name: string; coins: number; right_calls: number; eligible: boolean; why: string | null };

/**
 * The coin race (the coin champion prize): standings with who can win it, excluding someone, and the
 * final whistle that freezes the coins once every prediction is settled (migration 0054).
 */
export function CoinRaceCard() {
  const [rows, setRows] = useState<RaceRow[] | null>(null);
  const [frozen, setFrozen] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const load = () => {
    supabase.rpc("coin_standings_staff", { n: 12 }).then(({ data, error }) => { if (error) setErr(error.message); else setRows(data as RaceRow[]); });
    supabase.from("coin_race").select("frozen_at").eq("id", 1).maybeSingle().then(({ data, error }) => !readFailed(error) && setFrozen((data as { frozen_at: string | null } | null)?.frozen_at ?? null));
  };
  useEffect(() => {
    load();
    // poll changes come in bursts while people vote: one reload a few seconds after
    let pending: ReturnType<typeof setTimeout> | null = null;
    const soon = () => { if (!pending) pending = setTimeout(() => { pending = null; load(); }, 3000); };
    const ch = supabase.channel("coin-race-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "*", schema: "public", table: "coin_race" }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "polls" }, soon)
      .subscribe((s) => s === "SUBSCRIBED" && load()); // and after a dropped connection: catch up
    return () => { supabase.removeChannel(ch); if (pending) clearTimeout(pending); };
  }, []);
  const run = async (p: PromiseLike<{ error: { message: string } | null; data?: unknown }>, ok: string) => {
    const { error } = await p;
    if (error) { setErr(error.message); return false; }
    setErr(null); setMsg(ok); load(); return true;
  };
  const exclude = async (r: RaceRow) => {
    if (!(await ask(`Exclude ${r.name} from the coin champion prize? They stay on the leaderboard.`))) return;
    if (await run(supabase.from("coin_ineligible").insert({ user_id: r.user_id, reason: "excluded by the crew" }), `${r.name} can't win the coin prize now.`))
      offerUndo(`${r.name} excluded from the coin prize`, async () => { await supabase.from("coin_ineligible").delete().eq("user_id", r.user_id); load(); });
  };
  const include = (r: RaceRow) => run(supabase.from("coin_ineligible").delete().eq("user_id", r.user_id), `${r.name} can win the coin prize again.`);
  const whistle = async () => {
    if (!(await ask("Blow the final whistle? The coins freeze for good (no more stakes, payouts or bonuses) and the coin champion is decided. If the fantasy league's top 3 aren't paid yet, they're paid first (so their prizes count). Every prediction with stakes must be settled or deleted first."))) return;
    const { data, error } = await supabase.rpc("coin_final_whistle");
    if (error) return setErr(error.message);
    const r = data as { champion: string | null; coins: number | null; fantasy: { name: string; coins: number }[] | null };
    const fl = r.fantasy?.length ? ` Fantasy top 3 paid: ${r.fantasy.map((p) => `${p.name} ${p.coins}`).join(", ")}.` : "";
    setErr(null); setMsg((r.champion ? `Final whistle! Coin champion: ${r.champion} with ${coinFmt(r.coins ?? 0)} Indy Coins.` : "Final whistle. Nobody eligible has played.") + fl);
    load();
    offerUndo("Final whistle", async () => { await supabase.rpc("coin_reopen_race"); load(); });
  };
  const champ = rows?.find((r) => r.prize_rank === 1);
  return (
    <div className="ov-card">
      <header><Coins size={16} /> Coin race {frozen ? <span className="pill pill-ok" style={{ marginLeft: 6 }}>Final</span> : null}</header>
      <p className="muted xs">The coin champion prize: most Indy Coins at the final whistle. Can win: anyone signed up for LOS6 (crew and admins too), unless excluded here. Ties: more right calls, then who got there first.</p>
      {rows === null ? <p className="muted small">Loading…</p> : !rows.length ? <p className="muted small">Nobody has played yet.</p> : (
        <ol className="mvp-race">
          {rows.map((r) => (
            <li key={r.user_id}>
              <b>{r.rank}. {r.name}</b> <span className="mono">{coinFmt(r.coins)}</span> <span className="muted xs">· {r.right_calls} right</span>{" "}
              {r.eligible
                ? <>{r.prize_rank === 1 && <span className="pill pill-ok"><Crown size={11} /> {frozen ? "champion" : "leads the prize"}</span>} {!frozen && <button className="btn btn-ghost btn-sm" onClick={() => exclude(r)}>Exclude</button>}</>
                : <span className="muted xs">· can’t win ({r.why}){r.why === "excluded by the crew" && !frozen && <button className="btn btn-ghost btn-sm" onClick={() => include(r)}>Include</button>}</span>}
            </li>
          ))}
        </ol>
      )}
      <div className="row">
        {frozen
          ? <span className="muted small">Frozen {new Date(frozen).toLocaleString()}{champ ? ` · ${champ.name} is the coin champion` : ""}.</span>
          : <button className="btn btn-sm btn-primary" onClick={whistle}><Flag size={14} /> Final whistle</button>}
        <button className="btn btn-sm btn-ghost" aria-expanded={testing} onClick={() => setTesting((v) => !v)}><Sparkles size={14} /> {testing ? "Hide coin effects" : "Test coin effects"}</button>
      </div>
      {testing && <><p className="muted xs">What spectators' phones show and play. Here only: no coins move.</p><CoinTest className="coin-test-row" /></>}
      {msg && <p className="muted small">{msg}</p>}
      {err && <p className="error-text small" role="alert">{err}</p>}
    </div>
  );
}

