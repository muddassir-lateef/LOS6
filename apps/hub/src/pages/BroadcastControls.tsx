// Live tab: the series on air, the versus intro, civ draft, standings view,
// polls and the champions reveal. Everything here drives the Broadcast.tsx
// overlays through hub_state, series and polls.

import { BarChart3, Check, Crown, ExternalLink, Lock, Play, Plus, Radio, Swords, Trash2, Trophy, Unlock, Vote } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { supabase } from "../lib/auth";
import { coinFmt, oddsFor, oddsLabel, pot } from "../lib/coins";
import { draftId } from "../lib/draft";
import {
  pollTotal, sideTeam, STAGE_LABEL, updateSeries, usePolls, useSeries, useTeamsOrPlaceholders, winnerOf, type Poll, type Series,
} from "../lib/series";
import type { useHubState } from "../lib/state";

type Hub = ReturnType<typeof useHubState>;

export function BroadcastControls({ hub }: { hub: Hub }) {
  return (
    <section className="card">
      <div className="card-head"><h2 className="card-title"><Swords size={16} /> Show</h2></div>
      <div className="card-body stack">
        <SeriesCard hub={hub} />
        <div className="ov-grid">
          <IntroCard hub={hub} />
          <DraftCard hub={hub} />
          <StandingsCard hub={hub} />
          <ChampionsCard hub={hub} />
        </div>
        <PollsCard hub={hub} />
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- series

function SeriesCard({ hub }: { hub: Hub }) {
  const { state, patch } = hub;
  const sb = state.scoreboard;
  const series = useSeries();
  const teams = useTeamsOrPlaceholders();
  const [err, setErr] = useState<string | null>(null);
  const live = series?.find((s) => s.status === "live") ?? null;
  const run = (p: Promise<unknown>) => p.catch((e) => setErr((e as Error).message));

  // While a series is on air, the scoreboard's score is its score (standings and bracket follow live).
  const last = useRef("");
  useEffect(() => {
    if (!live || !hub.canEdit) return;
    const key = `${live.id}:${sb.scoreA}:${sb.scoreB}`;
    if (key === last.current || (live.score_a === sb.scoreA && live.score_b === sb.scoreB)) { last.current = key; return; }
    last.current = key;
    run(updateSeries(live.id, { score_a: sb.scoreA, score_b: sb.scoreB }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live?.id, sb.scoreA, sb.scoreB, hub.canEdit]);

  if (!series) return null;
  const all = series;
  const nameOf = (s: Series, side: "a" | "b") => {
    const t = sideTeam(s, side, all, teams.length);
    return t !== null ? teams[t]?.name : (side === "a" ? s.seed_a : s.seed_b) ?? "TBD";
  };

  const goLive = async (s: Series) => {
    const ta = sideTeam(s, "a", all, teams.length), tb = sideTeam(s, "b", all, teams.length);
    if (live && live.id !== s.id) {
      if (!confirm(`${live.label} is on the scoreboard (${live.score_a}–${live.score_b}). Take it off and put ${s.label} on instead? ${live.label} keeps its score and stays unfinished.`)) return;
      await updateSeries(live.id, { status: "upcoming" });
    }
    // lock in the teams a seed resolved to, so later results can't move them
    await updateSeries(s.id, { status: "live", team_a: ta, team_b: tb });
    const A = ta !== null ? teams[ta] : null, B = tb !== null ? teams[tb] : null;
    patch({
      scoreboard: {
        teamA: A?.name ?? nameOf(s, "a"), teamB: B?.name ?? nameOf(s, "b"),
        colorA: A?.color ?? sb.colorA, colorB: B?.color ?? sb.colorB,
        scoreA: s.score_a, scoreB: s.score_b, bestOf: s.best_of,
        title: s.stage === "group" ? `${STAGE_LABEL.group} · ${s.label}` : s.label,
      },
    });
  };
  const finish = (s: Series) => updateSeries(s.id, { status: "done", score_a: sb.scoreA, score_b: sb.scoreB });
  const wins = live ? Math.ceil(live.best_of / 2) : 0;
  const decided = live && (sb.scoreA >= wins || sb.scoreB >= wins);

  return (
    <div className="ov-card">
      <header><Radio size={16} /> Series {live && <span className="pill pill-accent">On air: {live.label}</span>}</header>
      {live && (
        <div className="row">
          <span className="small">{nameOf(live, "a")} <b className="mono">{sb.scoreA} – {sb.scoreB}</b> {nameOf(live, "b")}</span>
          <span className="spacer" />
          <button className={`btn btn-sm ${decided ? "btn-primary" : ""}`}
            onClick={() => (decided || confirm(`The score is ${sb.scoreA}–${sb.scoreB} and nobody has won yet. Finish ${live.label} anyway?`)) && run(finish(live))}><Check size={14} /> Finish series</button>
        </div>
      )}
      <div className="bcx-series">
        {all.map((s) => {
          const w = winnerOf({ ...s, team_a: sideTeam(s, "a", all, teams.length), team_b: sideTeam(s, "b", all, teams.length) });
          return (
            <div key={s.id} className={`bcx-srow is-${s.status}`}>
              <span className="bcx-code mono">{s.code}</span>
              <span className="bcx-teams">
                <TeamPick s={s} side="a" teams={teams} name={nameOf(s, "a")} win={w !== null && w === sideTeam(s, "a", all, teams.length)} onErr={setErr} />
                <span className="muted">vs</span>
                <TeamPick s={s} side="b" teams={teams} name={nameOf(s, "b")} win={w !== null && w === sideTeam(s, "b", all, teams.length)} onErr={setErr} />
              </span>
              <span className="mono small">{s.status === "upcoming" ? `Bo${s.best_of}` : `${s.score_a}–${s.score_b}`}</span>
              {s.status === "live"
                ? <span className="pill pill-accent">Live</span>
                : <button className="btn btn-sm btn-ghost" onClick={() => run(goLive(s))} title="Put this series on the scoreboard (doesn’t start the stream)">{s.status === "done" ? "Show again" : "Put on scoreboard"}</button>}
              {s.status === "done" && <button className="btn btn-sm btn-ghost" title="Undo the result" onClick={() => confirm(`Undo the result of ${s.label} (${s.score_a}–${s.score_b})? The standings change straight away.`) && run(updateSeries(s.id, { status: "upcoming", score_a: 0, score_b: 0 }))}>Reset</button>}
            </div>
          );
        })}
      </div>
      <p className="muted xs"><b>Put on scoreboard</b> fills in the teams, colours and best-of. While a series is on air, its score follows the scoreboard; standings, the race to the final and the break screen update by themselves. The Grand Final fills with the top 2 from the standings once the group stage is done.</p>
      {err && <p className="error-text small" role="alert">{err}</p>}
    </div>
  );
}

function TeamPick({ s, side, teams, name, win, onErr }: { s: Series; side: "a" | "b"; teams: { name: string }[]; name: string; win: boolean; onErr: (e: string) => void }) {
  const set = side === "a" ? s.team_a : s.team_b;
  const seed = side === "a" ? s.seed_a : s.seed_b;
  return (
    <select className={`bcx-team${win ? " is-win" : ""}`} value={set ?? -1} aria-label={`${s.label} side ${side.toUpperCase()}`}
      onChange={(e) => updateSeries(s.id, { [side === "a" ? "team_a" : "team_b"]: Number(e.target.value) < 0 ? null : Number(e.target.value) }).catch((x) => onErr(x.message))}>
      <option value={-1}>{seed ? `${seed}${set === null && name !== seed ? ` → ${name}` : ""}` : "TBD"}</option>
      {teams.map((t, i) => <option key={i} value={i}>{t.name}</option>)}
    </select>
  );
}

// ---------------------------------------------------------------- versus, draft, standings, champions

function IntroCard({ hub }: { hub: Hub }) {
  return (
    <div className="ov-card">
      <header><Swords size={16} /> Versus intro</header>
      <p className="muted xs">Team banners, players and records for the teams on the scoreboard. Plays every time the Versus scene is cut to.</p>
      <div className="row">
        <button className="btn btn-sm btn-primary" onClick={() => hub.patch({ show: { introKey: Date.now() } })}><Play size={14} /> Replay intro</button>
      </div>
    </div>
  );
}

function DraftCard({ hub }: { hub: Hub }) {
  const d = hub.state.draft;
  const [v, setV] = useState(d.id);
  useEffect(() => setV(d.id), [d.id]);
  const id = draftId(v);
  return (
    <div className="ov-card">
      <header><BarChart3 size={16} /> Map & civ draft <a className="btn btn-sm btn-ghost" style={{ marginLeft: "auto" }} href="/draft" target="_blank" rel="noreferrer"><ExternalLink size={14} /> Start a draft</a></header>
      <label className="field">Draft link (from /draft, or any aoe2cm.net draft)
        <input className="input" value={v} placeholder="https://los-6.vercel.app/draft?d=…" onChange={(e) => setV(e.target.value)}
          onBlur={() => v !== d.id && hub.patch({ draft: { id: v.trim() } })} onKeyDown={(e) => e.key === "Enter" && hub.patch({ draft: { id: v.trim() } })} />
      </label>
      {v && !id && <p className="error-text xs">That doesn’t look like a draft link.</p>}
      <div className="row">
        <div className="seg" role="group" aria-label="Draft host">
          <button aria-pressed={d.hostIsA} onClick={() => hub.patch({ draft: { hostIsA: true } })}>Host = Team A</button>
          <button aria-pressed={!d.hostIsA} onClick={() => hub.patch({ draft: { hostIsA: false } })}>Host = Team B</button>
        </div>
        {id && <a className="btn btn-sm btn-ghost" href={`/draft?d=${id}`} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Spectate</a>}
      </div>
      <p className="muted xs">Starting or resetting a set's draft at /draft puts it here by itself, and the Draft scene fills in live. Paste a link only to show a different draft.</p>
    </div>
  );
}

function StandingsCard({ hub }: { hub: Hub }) {
  const v = hub.state.show.standingsView;
  const opts = [["table", "Table"], ["bracket", "Final race"], ["towers", "3D towers"], ["coins", "Indie Coins"]] as const;
  return (
    <div className="ov-card">
      <header><BarChart3 size={16} /> Standings scene</header>
      <div className="seg" role="group" aria-label="Standings view">
        {opts.map(([k, label]) => <button key={k} aria-pressed={v === k} onClick={() => hub.patch({ show: { standingsView: k } })}>{label}</button>)}
      </div>
      <p className="muted xs">What the Standings scene shows. Switching animates on stream. <b>Indie Coins</b> is the results screen: the coin leaderboard and the last prediction’s winners.</p>
    </div>
  );
}

function ChampionsCard({ hub }: { hub: Hub }) {
  const teams = useTeamsOrPlaceholders();
  const c = hub.state.show.champion;
  return (
    <div className="ov-card">
      <header><Trophy size={16} /> Champions</header>
      <label className="field">Champion
        <select className="select" value={c ?? -1} onChange={(e) => hub.patch({ show: { champion: Number(e.target.value) < 0 ? null : Number(e.target.value) } })}>
          <option value={-1}>Winner of the grand final</option>
          {teams.map((t, i) => <option key={i} value={i}>{t.name}</option>)}
        </select>
      </label>
      <div className="row">
        <button className="btn btn-sm btn-primary" onClick={() => hub.patch({ show: { trophyKey: Date.now() } })}><Crown size={14} /> Play reveal</button>
      </div>
      <p className="muted xs">The trophy reveal on the Champions scene. It also plays when the scene is cut to.</p>
    </div>
  );
}

// ---------------------------------------------------------------- polls

function PollsCard({ hub }: { hub: Hub }) {
  const polls = usePolls();
  const sb = hub.state.scoreboard;
  const onAir = hub.state.show.poll;
  const noTeams = sb.teamA === "Team A" && sb.teamB === "Team B";
  const [q, setQ] = useState("");
  const [opts, setOpts] = useState(["", ""]);
  const [kind, setKind] = useState<Poll["kind"]>("predict");
  const [err, setErr] = useState<string | null>(null);

  const create = async (question: string, options: string[], k: Poll["kind"]) => {
    const clean = options.map((o) => o.trim()).filter(Boolean);
    if (!question.trim() || clean.length < 2) return setErr("A question and at least two options.");
    const { data, error } = await supabase.from("polls").insert({ question: question.trim(), options: clean, kind: k }).select("id").single();
    if (error) return setErr(error.message);
    setErr(null);
    setQ(""); setOpts(["", ""]);
    hub.patch({ show: { poll: data.id } });
  };
  const set = async (p: Poll, patch: Partial<Poll>) => {
    const { error } = await supabase.from("polls").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", p.id);
    if (error) setErr(error.message);
  };
  const remove = async (p: Poll) => {
    if (!confirm(`Delete the poll “${p.question}” and its votes?`)) return;
    if (onAir === p.id) hub.patch({ show: { poll: null } });
    const { error } = await supabase.from("polls").delete().eq("id", p.id);
    if (error) setErr(error.message);
  };

  return (
    <div className="ov-card">
      <header><Vote size={16} /> Polls & predictions</header>
      <div className="row bcx-quick">
        <span className="muted xs">Quick:</span>
        {noTeams && <span className="muted xs">put a series on the scoreboard first</span>}
        <button className="btn btn-sm" disabled={noTeams} onClick={() => create("Who wins this game?", [sb.teamA, sb.teamB], "predict")}>Who wins this game?</button>
        <button className="btn btn-sm" disabled={noTeams} onClick={() => create("Who wins the series?", [sb.teamA, sb.teamB], "predict")}>Who wins the series?</button>
        <button className="btn btn-sm" onClick={() => create("How long does this game last?", ["Under 30 min", "30–45 min", "Over 45 min"], "predict")}>Game length</button>
      </div>
      <div className="bcx-new">
        <div className="seg" role="group" aria-label="Kind">
          <button aria-pressed={kind === "predict"} onClick={() => setKind("predict")}>Prediction</button>
          <button aria-pressed={kind === "poll"} onClick={() => setKind("poll")}>Poll</button>
        </div>
        <input className="input" placeholder="Question" value={q} onChange={(e) => setQ(e.target.value)} />
        {opts.map((o, i) => (
          <input key={i} className="input" placeholder={`Option ${i + 1}`} value={o} onChange={(e) => setOpts(opts.map((x, j) => (j === i ? e.target.value : x)))} />
        ))}
        <div className="row">
          {opts.length < 6 && <button className="btn btn-sm btn-ghost" onClick={() => setOpts([...opts, ""])}><Plus size={14} /> Option</button>}
          <span className="spacer" />
          <button className="btn btn-sm btn-primary" onClick={() => create(q, opts, kind)}>Open & show on stream</button>
        </div>
      </div>
      {err && <p className="error-text small" role="alert">{err}</p>}
      <div className="bcx-polls">
        {(polls ?? []).slice(0, 8).map((p) => {
          const total = pollTotal(p);
          const predict = p.kind === "predict";
          const coins = predict ? pot(p) : null;
          const settle = (i: number) => {
            if (p.answer === i) return set(p, { answer: null });
            if (predict && !confirm(`Pay out: “${p.options[i]}” was right?\n\n${coinFmt(coins!.total)} Indie Coins go to the people who called it. You can change it later and the payouts are redone.`)) return;
            set(p, { answer: i, status: "closed" });
          };
          return (
            <div key={p.id} className={`bcx-poll${onAir === p.id ? " is-air" : ""}`}>
              <div className="bcx-poll-head">
                <span className="pill">{predict ? "Prediction" : "Poll"}</span>
                <b>{p.question}</b>
                <span className="muted xs">{total} vote{total === 1 ? "" : "s"}{coins ? ` · ${coinFmt(coins.total)} coins in the pot` : ""} · {p.answer !== null ? "settled" : p.status}</span>
              </div>
              <div className="bcx-poll-opts">
                {p.options.map((o, i) => (
                  <button key={i} className={`chip${p.answer === i ? " is-on" : ""}`} title={p.answer === i ? "Undo: clear the answer" : predict ? "This was right: pay out" : "Mark as the answer"}
                    onClick={() => settle(i)}>
                    {p.answer === i && <Check size={12} />} {o} · {total ? Math.round(((p.counts?.[i] ?? 0) / total) * 100) : 0}%{predict && p.answer === null ? ` · ${oddsLabel(oddsFor(p, i))}` : ""}
                  </button>
                ))}
              </div>
              <div className="row">
                <button className={`btn btn-sm ${onAir === p.id ? "btn-on" : ""}`} onClick={() => hub.patch({ show: { poll: onAir === p.id ? null : p.id } })}>
                  {onAir === p.id ? "On stream · hide" : "Show on stream"}
                </button>
                {p.status === "open"
                  ? <button className="btn btn-sm btn-ghost" onClick={() => set(p, { status: "locked" })}><Lock size={14} /> Lock votes</button>
                  : <button className="btn btn-sm btn-ghost" onClick={() => (p.answer === null || confirm("Reopen it? The payouts are taken back until you pick the answer again.")) && set(p, { status: "open", answer: null })}><Unlock size={14} /> Reopen</button>}
                <span className="spacer" />
                <button className="btn btn-icon btn-sm btn-ghost" aria-label="Delete poll" onClick={() => remove(p)}><Trash2 size={14} /></button>
              </div>
            </div>
          );
        })}
      </div>
      <p className="muted xs">Viewers vote in the hub (Spectator → Predict / Polls). Polls earn voters 10 coins; predictions take a stake. <b>Lock votes</b> when the game starts, then click the option that was right to pay out (the overlay shows the winners). Clicking it again undoes it.</p>
    </div>
  );
}
