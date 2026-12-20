// Live → Match (the series on air, its drafts, polls) and Live → Graphics (versus
// intro, standings view, champions reveal). Everything here drives the Broadcast.tsx
// overlays through hub_state, series and polls. The score comes only from the game
// log (components/GameLog.tsx; the database recounts it, migration 0040).

import { featureOn, toolOn } from "../lib/features";
import { ask } from "../lib/confirm";
import { ClipboardList, Coins, ImageDown, Medal, Tv, Users } from "lucide-react";
import { resultCardFor } from "../lib/resultCard";
import { BarChart3, Check, Clock, Crown, ExternalLink, Lock, Map as MapIcon, Play, Plus, Radio, RotateCcw, ScrollText, Swords, Trash2, Trophy, Unlock, Vote } from "lucide-react";
import { useEffect, useState } from "react";
import { supabase } from "../lib/auth";
import { coinFmt, oddsFor, oddsLabel, pot } from "../lib/coins";
import { fit, TEXT, untilFrom } from "../lib/limits";
import { TimingField } from "../components/TimingField";
import type { LiveDraft } from "../lib/draft";
import { useSeriesDraftPair } from "../lib/seriesGames";
import { mmss, pollLeft, pollOpen, pollTotal, putOnScoreboard, sideTeam, updateSeries, usePolls, useSeries, useTeamsOrPlaceholders, winnerOf, type Poll, type Series, teamAt } from "../lib/series";
import { CLOCK_CORNERS, type useHubState } from "../lib/state";
import { logActivity, offerUndo } from "../lib/undo";
import { SeriesClock } from "../components/SeriesClock";
import { CasterCuesCard, ChaptersCard, CoinRaceCard, CoinsForAllCard, MvpCard, PhotosCard, PredictorCard } from "../components/ShowExtras";
import { usePhotos } from "../lib/photos";
import { restoreClock } from "../lib/seriesClock";
import { HelpLink } from "../components/HelpDrawer";
import { ScoutCard } from "../components/ScoutCard";
import { FantasyCard } from "../components/FantasyCard";
import { useFantasy } from "../lib/fantasy";
import { useScoutState } from "../lib/scout";
import { CYCLE_SECS, cycleView, SCENE_NAME, STANDINGS_GROUPS, VIEW_KEYS, viewInfo, viewsOfScene, type StandingsView, type ViewScene } from "../lib/standingsViews";
import { serverNow } from "../lib/serverTime";

type Hub = ReturnType<typeof useHubState>;

/** Live → Match: the series on air (score from the game log), its drafts, polls. */
export function MatchPanel({ hub, onRecord }: { hub: Hub; onRecord: (seriesId: string, game: number) => void }) {
  return (
    <section className="card">
      <div className="card-head"><h2 className="card-title"><Swords size={16} /> Match</h2><HelpLink slug="match" label="Running a match" /></div>
      <div className="card-body stack">
        <div className="ov-grid match-grid">
          <div data-goto="matches" className="goto-cell"><SeriesCard hub={hub} onRecord={onRecord} /></div>
          <div data-goto="drafts" className="goto-cell"><DraftsCard /></div>
        </div>
        <div data-goto="polls"><PollsCard hub={hub} /></div>
        <div className="ov-grid match-grid">
          {featureOn(hub.state, "mvp") && <MvpCard hub={hub} />}
          <ChaptersCard />
        </div>
      </div>
    </section>
  );
}

/** One Graphics group (outside GraphicsGroups so its cards keep their state between renders). */
function Group({ id, icon, title, hint, badge, children, shut, toggle, folded = false }: {
  id: string; icon: React.ReactNode; title: string; hint: string; badge?: React.ReactNode; children: React.ReactNode; shut: string[]; toggle: (id: string, open: boolean) => void;
  /** starts closed (unless opened by hand): "+id" in the remembered list means opened */
  folded?: boolean;
}) {
  const open = folded ? shut.includes("+" + id) : !shut.includes(id);
  return (
    <details className="card gfx-group" open={open} onToggle={(e) => {
      const o = (e.target as HTMLDetailsElement).open;
      if (o !== open) toggle(folded ? "+" + id : id, folded ? !o : o);
    }}>
      <summary className="card-head">
        <h2 className="card-title">{icon} {title}</h2>
        <HelpLink slug="graphics" label={title} />
        <span className="muted xs gfx-hint">{hint}</span>
        {badge}
      </summary>
      <div className="card-body"><div className="ov-grid">{children}</div></div>
    </details>
  );
}

/**
 * Live → Graphics, in groups that open and close (remembered on this dashboard), each
 * saying in its header if something needs a look:
 *   Before the event Crowd scouting (its lock is also the fantasy price lock) and the fantasy league: on top
 *                    until the first match starts, then folded away at the bottom with a one-line summary
 *   On stream        scoreboard, lower third, caster names, countdown, versus intro, standings, champions, clock
 *   Audience         crowd photos (N waiting), predictor of the day, the coin race and its final whistle
 *   Venue & casters  the venue TVs, caster cues (cue showing)
 */
export function GraphicsGroups({ hub, me, overlays, venue }: { hub: Hub; me: string | null; overlays: React.ReactNode; venue: React.ReactNode }) {
  const photosOn = featureOn(hub.state, "photos"), predictorOn = featureOn(hub.state, "predictor");
  const waiting = photosOn ? (usePhotos("all", 200) ?? []).filter((p) => p.status === "pending").length : 0;
  const cue = hub.state.cue.text;
  const [shut, setShut] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem("los6.gfxShut") ?? "[]"); } catch { return []; } });
  const toggle = (id: string, open: boolean) => setShut((l) => {
    const n = open ? l.filter((x) => x !== id) : [...new Set([...l, id])];
    try { localStorage.setItem("los6.gfxShut", JSON.stringify(n)); } catch {}
    return n;
  });
  const g = { shut, toggle };
  const f = useFantasy();
  const scoutOpen = !!useScoutState()?.open;
  const started = !!f?.locked;
  const over = f?.board.filter((r) => r.over).length ?? 0;
  const before = (
    <Group {...g} id="before" folded={started} icon={<ClipboardList size={16} />} title="Before the event"
      hint={started ? `Done: ${f?.entries ?? 0} fantasy teams, scouting ${scoutOpen ? "still open" : "locked"}${f?.paid_at ? ", fantasy prizes paid" : ""}` : "Crowd scouting and the fantasy league: locking scouting freezes the fantasy prices"}
      badge={!started ? <>{scoutOpen ? <span className="pill pill-accent">prices moving</span> : null}{over ? <span className="pill pill-warn">{over} over budget</span> : null}</> : undefined}>
      <ScoutCard me={me} />
      <FantasyCard />
    </Group>
  );
  return (
    <>
      {!started && before}
      <Group {...g} id="stream" icon={<Swords size={16} />} title="On stream" hint="What viewers see">
        {overlays}
        <IntroCard hub={hub} />
        <SceneViewsCard hub={hub} scene="standings" />
        <SceneViewsCard hub={hub} scene="teams" />
        <SceneViewsCard hub={hub} scene="coins" />
        <SceneViewsCard hub={hub} scene="scout" />
        <SceneViewsCard hub={hub} scene="fantasy" />
        <ChampionsCard hub={hub} />
        <ClockCard hub={hub} />
      </Group>
      <Group {...g} id="audience" icon={<Users size={16} />} title="Audience" hint={[photosOn && "Crowd photos", predictorOn && "predictor of the day", "the coin race and its final whistle", "coins for everyone"].filter(Boolean).join(", ")}
        badge={waiting ? <span className="pill pill-warn">{waiting} photo{waiting === 1 ? "" : "s"} waiting</span> : undefined}>
        {photosOn && <PhotosCard me={me} />}
        <PredictorCard hub={hub} crowning={predictorOn} />
        <CoinRaceCard />
        <CoinsForAllCard />
      </Group>
      <Group {...g} id="venue" icon={<Tv size={16} />} title="Venue & casters" hint="The venue TVs and the casters' tablet"
        badge={cue ? <span className="pill pill-accent">cue showing</span> : undefined}>
        {venue}
        <CasterCuesCard hub={hub} />
      </Group>
      {started && before}
    </>
  );
}

// ---------------------------------------------------------------- series

function SeriesCard({ hub, onRecord }: { hub: Hub; onRecord: (seriesId: string, game: number) => void }) {
  const { state, patch } = hub;
  const sb = state.scoreboard;
  const series = useSeries();
  const teams = useTeamsOrPlaceholders();
  const [err, setErr] = useState<string | null>(null);
  const live = series?.find((s) => s.status === "live") ?? null;
  const run = (p: Promise<unknown>) => p.catch((e) => setErr((e as Error).message));

  if (!series) return null;
  const all = series;
  const nameOf = (s: Series, side: "a" | "b") => {
    const t = sideTeam(s, side, all, teams.length);
    return t !== null ? teamAt(teams, t)?.name ?? "TBD" : (side === "a" ? s.seed_a : s.seed_b) ?? "TBD";
  };

  const goLive = async (s: Series) => {
    if (live && live.id !== s.id && !(await ask(`${live.label} is on the scoreboard (${live.score_a}–${live.score_b}). Take it off and put ${s.label} on instead? ${live.label} keeps its score and stays unfinished.`))) return;
    const before = { status: s.status, team_a: s.team_a, team_b: s.team_b }, prevLive = live && live.id !== s.id ? live : null, prevSb = { ...sb };
    await putOnScoreboard(s, all, teams, patch, sb);
    offerUndo(`${s.label} put on the scoreboard`, async () => {
      await updateSeries(s.id, before);
      if (prevLive) await updateSeries(prevLive.id, { status: "live" });
      patch({ scoreboard: prevSb });
    });
  };
  const reopen = async (s: Series) => {
    await updateSeries(s.id, { status: "upcoming" });
    offerUndo(`${s.label} reopened`, () => updateSeries(s.id, { status: "done" }));
  };

  return (
    <div className="ov-card">
      <header><Radio size={16} /> Series {live && <span className="pill pill-accent">On air: {live.label}</span>}</header>
      {live && (
        <div className="series-live">
          <span className="series-live-score">{nameOf(live, "a")} <b className="mono">{live.score_a} – {live.score_b}</b> {nameOf(live, "b")}</span>
          {/* one set of controls: Start game N → End game N → Record game N → … → End series (the Next step bar says which) */}
          <SeriesClock live={live} onEnded={onRecord} />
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
              {s.status === "done" && <button className="btn btn-sm btn-ghost" title="Results card: a picture of this result (crests, score, games, MVP) to post" onClick={() => run(resultCardFor(s.code))}><ImageDown size={13} /> Card</button>}
              {s.status === "done" && <button className="btn btn-sm btn-ghost" title="Mark it unfinished again (its games stay; fix them in the game log)" onClick={async () => (await ask(`Reopen ${s.label}? It goes back to unfinished; its ${s.score_a}–${s.score_b} from the game log stays until you change the games.`)) && run(reopen(s))}><RotateCcw size={13} /> Reopen</button>}
            </div>
          );
        })}
      </div>
      <p className="muted xs"><b>Put on scoreboard</b> fills in the teams, colours and best-of. The score comes from the <b>game log</b>: <b>Record game N</b> after each game (map, winner, civs, players, positions); the scoreboard, standings, the race to the final and the break screen follow. The Grand Final fills with the top 2 from the standings once the group stage is done.</p>
      {err && <p className="error-text small" role="alert">{err}</p>}
    </div>
  );
}

function TeamPick({ s, side, teams, name, win, onErr }: { s: Series; side: "a" | "b"; teams: { name: string }[]; name: string; win: boolean; onErr: (e: string) => void }) {
  const set = side === "a" ? s.team_a : s.team_b;
  const seed = side === "a" ? s.seed_a : s.seed_b;
  return (
    <select className={`bcx-team${win ? " is-win" : ""}`} value={set ?? -1} aria-label={`${s.label} side ${side.toUpperCase()}`}
      onChange={(e) => {
        const col = side === "a" ? "team_a" : "team_b", v = Number(e.target.value) < 0 ? null : Number(e.target.value);
        updateSeries(s.id, { [col]: v })
          .then(() => offerUndo(`${s.label}: ${e.target.selectedOptions[0]?.text ?? "team"} set`, () => updateSeries(s.id, { [col]: set })))
          .catch((x) => onErr(x.message));
      }}>
      <option value={-1}>{seed ? `${seed}${set === null && name !== seed ? ` → ${name}` : ""}` : "TBD"}</option>
      {teams.map((t, i) => <option key={i} value={i}>{t.name}</option>)}
    </select>
  );
}

// ---------------------------------------------------------------- versus, draft, standings, champions

export function IntroCard({ hub }: { hub: Hub }) {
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

/** The drafts of the series on air (or next): where each stands, and a link to run them. */
export function DraftsCard({ hub }: { hub?: Hub }) {
  const series = useSeries();
  const s = series?.find((x) => x.status === "live") ?? series?.find((x) => x.status === "upcoming") ?? null;
  const pair = useSeriesDraftPair(s?.id ?? null);
  const line = (label: string, d: LiveDraft | null, row: unknown) => (
    <div className="drafts-row">
      <span>{label}</span>
      <b className={d?.done ? "ok-text" : ""}>{d ? (d.done ? "Done" : `Turn ${d.next + 1} of ${d.turns.length}`) : row ? "Loading…" : "Not started"}</b>
    </div>
  );
  return (
    <div className="ov-card">
      <header><MapIcon size={16} /> Drafts {s && <span className="muted xs">{s.label}</span>}
        <a className="btn btn-sm btn-ghost" style={{ marginLeft: "auto" }} href="/draft" target="_blank" rel="noreferrer"><ExternalLink size={14} /> Open /draft</a></header>
      {line("Map draft", pair.maps, pair.rows.maps)}
      {line("Civ draft", pair.civs, pair.rows.civs)}
      {hub && (
        <div className="drafts-row">
          <TimingField k="civPrepSecs" value={hub.state.timing.civPrepSecs} onCommit={(v) => hub.patch({ timing: { civPrepSecs: v } })} compact />
        </div>
      )}
      <p className="muted xs">Start each draft at /draft and send the captains their links. The Draft scene shows both drafts of the series on air by itself; finished drafts are kept. Between the map and civ drafts the captains make their civ categories: when the time above runs out, the civ draft starts by itself.</p>
    </div>
  );
}

/**
 * The views of one scene, its rotation and (for Teams) whose team profile. Two scenes: Standings (the
 * race and the numbers) and Teams (head to head, a team profile, player leaders).
 */
export function SceneViewsCard({ hub, scene }: { hub: Hub; scene: ViewScene }) {
  const teamsScene = scene === "teams";
  const { view: vKey, cycle: cKey } = VIEW_KEYS[scene];
  const v = hub.state.show[vKey] as StandingsView;
  const cyc = hub.state.show[cKey];
  const views = viewsOfScene(scene);
  const teams = useTeamsOrPlaceholders();
  const [now, setNow] = useState(() => serverNow());
  useEffect(() => {
    if (!cyc.on) return;
    const t = setInterval(() => setNow(serverNow()), 1000);
    return () => clearInterval(t);
  }, [cyc.on]);
  const showing = cycleView(cyc, v, now);
  // picking a view while the rotation runs stops it on that view (Undo starts it again)
  const pick = (k: StandingsView) => {
    if (!cyc.on) { hub.patch({ show: { [vKey]: k } }); return; }
    const was = { [vKey]: v, [cKey]: cyc };
    hub.patch({ show: { [vKey]: k, [cKey]: { ...cyc, on: false } } });
    offerUndo(`Rotation stopped on ${viewInfo(k).label}`, () => hub.patch({ show: was }));
  };
  const setCycle = (p: Partial<typeof cyc>, undo?: string) => {
    const was = cyc;
    hub.patch({ show: { [cKey]: { ...cyc, ...p } } });
    if (undo) offerUndo(undo, () => hub.patch({ show: { [cKey]: was } }));
  };
  const toggleIn = (k: StandingsView) => setCycle({ views: cyc.views.includes(k) ? cyc.views.filter((x) => x !== k) : views.map((x) => x.id).filter((x) => x === k || cyc.views.includes(x)) });
  const groups = STANDINGS_GROUPS.filter((g) => views.some((x) => x.group === g.id));
  return (
    <div className="ov-card st-card">
      <header>{teamsScene ? <Users size={16} /> : scene === "fantasy" ? <Medal size={16} /> : scene === "coins" ? <Coins size={16} /> : scene === "scout" ? <ClipboardList size={16} /> : <BarChart3 size={16} />} {SCENE_NAME[scene]} scene <HelpLink slug="standings-views" label="Standings and Teams" /></header>
      {groups.map((g) => (
        <div key={g.id} className="st-group">
          {groups.length > 1 && <span className="st-group-l">{g.label}</span>}
          <div className="seg seg-grid" role="group" aria-label={`${SCENE_NAME[scene]} view: ${g.label}`}>
            {views.filter((x) => x.group === g.id).map((x) => (
              <button key={x.id} aria-pressed={cyc.on ? showing === x.id : v === x.id} title={x.hint} onClick={() => pick(x.id)}>
                {cyc.on && cyc.views.includes(x.id) && <i className="st-dot" aria-label="in the rotation" />}{x.label}
              </button>
            ))}
          </div>
        </div>
      ))}
      {teamsScene && (v === "team" || cyc.views.includes("team")) && (
        <label className="st-team">Team profile shows
          <select className="input input-sm" value={hub.state.show.standingsTeam ?? ""} onChange={(e) => hub.patch({ show: { standingsTeam: e.target.value === "" ? null : Number(e.target.value) } })}>
            <option value="">The set on air (team A), or the next set</option>
            {teams.map((t, i) => <option key={i} value={i}>{t.name}</option>)}
          </select>
        </label>
      )}
      <div className={`st-cycle${cyc.on ? " on" : ""}`}>
        <label className="st-switch">
          <input type="checkbox" role="switch" checked={cyc.on} onChange={(e) => setCycle({ on: e.target.checked }, `${SCENE_NAME[scene]} rotation ${e.target.checked ? "on" : "off"}`)} />
          <b>Rotate views</b>
          <span className="muted xs">{cyc.on ? `Now: ${viewInfo(showing).label} · every ${cyc.secs} s` : "Off: the scene stays on the view you pick"}</span>
        </label>
        {cyc.on && (
          <>
            <div className="st-cyc-views" role="group" aria-label="Views in the rotation">
              {views.map((x) => <button key={x.id} className="chip" aria-pressed={cyc.views.includes(x.id)} onClick={() => toggleIn(x.id)}>{x.label}</button>)}
            </div>
            <label className="st-secs">Each for
              <select className="input input-sm" value={cyc.secs} onChange={(e) => setCycle({ secs: Number(e.target.value) })}>
                {CYCLE_SECS.map((s) => <option key={s} value={s}>{s} seconds</option>)}
              </select>
              {cyc.views.length < 2 && <span className="muted xs">Pick at least two views to rotate.</span>}
            </label>
          </>
        )}
      </div>
      <p className="muted xs">{scene === "coins"
        ? <>What the <b>Coins</b> scene shows: Indy Coins, live (its own OBS scene; Setup → rebuild scenes adds it).</>
        : scene === "scout"
        ? <>What the <b>Scouting</b> scene shows: the Crowd Scouting Report, live (its own OBS scene; Setup → rebuild scenes adds it).</>
        : scene === "fantasy"
        ? <>What the <b>Fantasy</b> scene shows: the fantasy league (My Team), live (its own OBS scene; Setup → rebuild scenes adds it).</>
        : teamsScene
        ? <>What the <b>Teams</b> scene shows (its own OBS scene; Setup → rebuild scenes adds it). Switching animates on stream.</>
        : <>What the <b>Standings</b> scene shows; switching animates on stream. Head to head, Team profile and Player leaders are on the <b>Teams</b> scene.</>}{" "}
        Hover a view for what it is. With <b>Rotate views</b> on, the scene plays the views you tick in turn (a dot marks them), the same on every screen; picking a view stops the rotation on it (Undo starts it again).</p>
    </div>
  );
}

/** The small Pakistan-time clock on every scene. */
export function ClockCard({ hub }: { hub: Hub }) {
  const c = hub.state.show.clock;
  return (
    <div className="ov-card">
      <header><Clock size={16} /> Clock</header>
      <div className="seg seg-grid" role="group" aria-label="Clock corner">
        {CLOCK_CORNERS.map((o) => <button key={o.id} aria-pressed={c === o.id} onClick={() => hub.patch({ show: { clock: o.id } })}>{o.label}</button>)}
      </div>
      <p className="muted xs">A small Pakistan-time clock in a corner of every scene. Pick the corner that covers nothing important, or turn it off. Rebuild the OBS scenes once (Setup) to add it.</p>
    </div>
  );
}

export function ChampionsCard({ hub }: { hub: Hub }) {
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
  const tm = hub.state.timing;
  const until = hub.state.show.pollUntil;
  // tick for the countdowns (voting windows, time left on stream)
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const showPoll = (id: string | null) => hub.patch({ show: { poll: id, pollUntil: id ? untilFrom(tm.pollSecs) : null } });
  const [q, setQ] = useState("");
  const [opts, setOpts] = useState(["", ""]);
  const [kind, setKind] = useState<Poll["kind"]>("predict");
  const [err, setErr] = useState<string | null>(null);

  const create = async (question: string, options: string[], k: Poll["kind"]) => {
    const clean = options.map((o) => fit(o, TEXT.pollOption)).filter(Boolean).slice(0, TEXT.pollOptions);
    if (!question.trim() || clean.length < 2) return setErr("A question and at least two options.");
    // the voting window starts on the server's clock (migration 0050), whatever this PC's clock says
    const { data, error } = await supabase.from("polls").insert({ question: fit(question, TEXT.pollQuestion), options: clean, kind: k, vote_secs: tm.voteSecs > 0 ? tm.voteSecs : null }).select("id").single();
    if (error) return setErr(error.message);
    setErr(null);
    setQ(""); setOpts(["", ""]);
    const wasOnAir = onAir;
    showPoll(data.id);
    offerUndo(`Poll “${fit(question, TEXT.pollQuestion)}” opened`, async () => {
      showPoll(wasOnAir);
      const r = await supabase.from("polls").delete().eq("id", data.id);
      if (r.error) throw new Error(r.error.message);
    });
  };
  /** Changes a poll; undo puts back the fields it changed (payouts follow the answer, so they're redone). */
  const set = async (p: Poll, patch: Partial<Poll>, text?: string) => {
    const before = Object.fromEntries(Object.keys(patch).map((k) => [k, (p as Record<string, unknown>)[k] ?? null]));
    const { error } = await supabase.from("polls").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", p.id);
    if (error) return setErr(error.message);
    offerUndo(text ?? `Poll “${p.question}” changed`, async () => {
      const r = await supabase.from("polls").update({ ...before, updated_at: new Date().toISOString() }).eq("id", p.id);
      if (r.error) throw new Error(r.error.message);
    });
  };
  const remove = async (p: Poll) => {
    if (!(await ask(`Delete the poll “${p.question}” and its votes?\n\nThis one can’t be undone: the votes go with it. To just take it off stream, use Hide or Lock votes.`))) return;
    if (onAir === p.id) showPoll(null);
    const { error } = await supabase.from("polls").delete().eq("id", p.id);
    if (error) setErr(error.message);
    else logActivity(`Deleted the poll “${p.question}”`);
  };

  return (
    <div className="ov-card">
      <header><Vote size={16} /> Polls & predictions <HelpLink slug="polls-crew" label="Polls and predictions" /></header>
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
        <input className="input" placeholder="Question" maxLength={TEXT.pollQuestion} value={q} onChange={(e) => setQ(e.target.value)} />
        {opts.map((o, i) => (
          <input key={i} className="input" placeholder={`Option ${i + 1}`} maxLength={TEXT.pollOption} value={o} onChange={(e) => setOpts(opts.map((x, j) => (j === i ? e.target.value : x)))} />
        ))}
        <div className="row bcx-timing">
          <TimingField k="pollSecs" value={tm.pollSecs} onCommit={(v) => hub.patch({ timing: { pollSecs: v } })} compact />
          <TimingField k="voteSecs" value={tm.voteSecs} onCommit={(v) => hub.patch({ timing: { voteSecs: v } })} compact />
        </div>
        <div className="row">
          {opts.length < TEXT.pollOptions && <button className="btn btn-sm btn-ghost" onClick={() => setOpts([...opts, ""])}><Plus size={14} /> Option</button>}
          <span className="spacer" />
          <button className="btn btn-sm btn-primary" onClick={() => create(q, opts, kind)}>Open & show on stream</button>
        </div>
      </div>
      {err && <p className="error-text small" role="alert">{err}</p>}
      <div className="bcx-polls">
        {(polls ?? []).slice(0, 8).map((p) => {
          const total = pollTotal(p);
          const predict = p.kind === "predict";
          const open = pollOpen(p);
          const left = pollLeft(p);
          const air = onAir === p.id && (!until || now < until);
          const coins = predict ? pot(p) : null;
          const settle = async (i: number) => {
            if (p.answer === i) return set(p, { answer: null }, `Answer cleared on “${p.question}”`);
            if (predict && !(await ask(`Pay out: “${p.options[i]}” was right?\n\n${coinFmt(coins!.total)} Indy Coins go to the people who called it. You can change it later and the payouts are redone.`))) return;
            set(p, { answer: i, status: "closed" }, `“${p.options[i]}” marked right on “${p.question}”${predict ? " (paid out)" : ""}`);
          };
          return (
            <div key={p.id} className={`bcx-poll${air ? " is-air" : ""}`}>
              <div className="bcx-poll-head">
                <span className="pill">{predict ? "Prediction" : "Poll"}</span>
                <b>{p.question}</b>
                <span className="muted xs">{total} vote{total === 1 ? "" : "s"}{coins ? ` · ${coinFmt(coins.total)} coins in the pot` : ""} · {p.answer !== null ? "settled" : open ? (left !== null ? `open, closes in ${mmss(left)}` : "open") : "locked"}{air && until ? ` · on stream ${mmss(Math.max(0, Math.ceil((until - now) / 1000)))} more` : ""}</span>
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
                <button className={`btn btn-sm ${air ? "btn-on" : ""}`} onClick={() => showPoll(air ? null : p.id)}>
                  {air ? "On stream · hide" : "Show on stream"}
                </button>
                {open
                  ? <button className="btn btn-sm btn-ghost" onClick={() => set(p, { status: "locked" }, `Votes locked on “${p.question}”`)}><Lock size={14} /> Lock votes</button>
                  : p.kind === "predict" && p.answer !== null
                    // a settled prediction never reopens for votes (the result is known): this only takes the payouts back
                    ? <button className="btn btn-sm btn-ghost" onClick={async () => (await ask("Take the payouts back? Voting stays closed (the result is known); pick the right answer again to pay out, or delete it to refund every stake.")) && set(p, { answer: null, status: "locked" }, `Payouts on “${p.question}” taken back`)}><Unlock size={14} /> Take back payouts</button>
                    : <button className="btn btn-sm btn-ghost" onClick={() => set(p, { status: "open", answer: null, vote_secs: tm.voteSecs > 0 ? tm.voteSecs : null, closes_at: null }, `“${p.question}” reopened`)}><Unlock size={14} /> Reopen</button>}
                <span className="spacer" />
                <button className="btn btn-icon btn-sm btn-ghost" aria-label="Delete poll" onClick={() => remove(p)}><Trash2 size={14} /></button>
              </div>
            </div>
          );
        })}
      </div>
      <p className="muted xs">Viewers vote in the hub (Spectator → Predict / Polls). Polls earn voters 10 coins; predictions take a stake. <b>Lock votes</b> when the game starts. A “who wins” prediction between the two teams is paid out when you save the game’s result in the game log; for any other, click the option that was right (clicking it again undoes it). The overlay shows the winners.</p>
    </div>
  );
}
