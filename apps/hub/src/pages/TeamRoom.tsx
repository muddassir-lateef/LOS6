// /team-room: a team's own space in the app (the players of the six teams; Home → Team room). Everything a team
// wants before a match, in one place, updating by itself as drafts finish and games are recorded:
//   Next match   who, when, which cabin, what's at stake (the table), the score and the civs left while it's on,
//                the opponent's intel, our tags and notes on them, and our game plan for the set
//   Opponents    the same intel and notes for every team we play
//   Our team     what the others can see about us (the same intel, on us), and the civ reference for our civs
// The intel is public (drafts, the game log); the notes and the plan are the team's alone (lib/teamRoom.ts,
// migration 0092: the database lets only that team's players read or write them). Staff can open any team's
// room with ?team=2 to check it, without the private notes.

import { ArrowLeft, Check, Crown, Lock, Shield, Swords, Target } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { PublicShell } from "../components/PublicShell";
import { isStaff, type Auth, type Profile } from "../lib/auth";
import { ADMIN_MAP, CIVS, civEmblem } from "../lib/cmPresets";
import { useFace } from "../lib/faces";
import { findMap, MAP_POOL, mapIcon } from "../lib/maps";
import type { PublishedTeam } from "../lib/publishedTeams";
import { usePublishedTeams } from "../lib/publishedTeams";
import { lahoreTime, sideTeam, standings, teamAt, useSeries, type Series } from "../lib/series";
import { useSeriesDrafts, type SeriesDraft } from "../lib/seriesDrafts";
import { useSeriesGames, type SeriesGame, type Side } from "../lib/seriesGames";
import { TeamCrest } from "../lib/teamLogos";
import { myTeamIndex, STYLE_TAGS, useTeamNotes, type OpponentNote, type PlanNote } from "../lib/teamRoom";
import { civInfo, scouting, seriesSheet, type Scouting } from "../lib/teamSheets";
import type { LiveDraft } from "../lib/draft";
import "./teamroom.css";

type Tab = "next" | "opponents" | "us";
const TABS = [{ id: "next", label: "Next match" }, { id: "opponents", label: "Opponents" }, { id: "us", label: "Our team" }] as const;
type Notes = ReturnType<typeof useTeamNotes>;

const official = (drafts: SeriesDraft[], s: Series, kind: "maps" | "civs") =>
  (drafts.find((d) => d.series_id === s.id && d.kind === kind && !d.practice && !d.voided_at)?.result ?? null) as LiveDraft | null;

export function TeamRoomPage({ auth }: { auth: Auth & { profile: Profile } }) {
  const teams = usePublishedTeams();
  const series = useSeries();
  const drafts = useSeriesDrafts();
  const games = useSeriesGames();
  const staff = isStaff(auth.profile);
  const mine = myTeamIndex(teams, auth.profile.id);
  const asked = new URLSearchParams(location.search).get("team");
  const team = mine ?? (staff && asked !== null ? Number(asked) : staff ? 0 : null);
  const notes = useTeamNotes(mine); // only a team's own players have notes (staff previews see none)
  const [tab, setTab] = useState<Tab>(() => (new URLSearchParams(location.search).get("tab") as Tab) || "next");
  const back = <a className="btn btn-ghost" href="/spectator"><ArrowLeft size={14} /> Back to the app</a>;

  if (!teams || !series || !drafts || !games) return <PublicShell kicker="Team room" title="Loading…" cta={back}><p className="muted">Loading the teams, sets and games…</p></PublicShell>;
  if (team === null || !teams[team]) {
    return (
      <PublicShell kicker="Team room" title="For the players" cta={back}>
        <p className="tr-empty"><Lock size={18} /> The Team room is for the players of the six teams: your next match, everything on your opponents, and your team's own notes and plans. It opens once the teams are published and you're in one.</p>
      </PublicShell>
    );
  }
  const t = teams[team];
  const sideOf = (who: number) => (s: Series): Side | null => (sideTeam(s, "a", series, teams.length) === who ? "a" : sideTeam(s, "b", series, teams.length) === who ? "b" : null);
  const ourSide = sideOf(team);
  const ours = series.filter((s) => s.stage !== "show" && ourSide(s)).sort((a, b) => a.position - b.position);
  const vs = (s: Series) => { const sd = ourSide(s); return sd ? sideTeam(s, sd === "a" ? "b" : "a", series, teams.length) : null; };
  const next = ours.find((s) => s.status === "live") ?? ours.find((s) => s.status === "upcoming") ?? null;
  const opponents = [...new Set(ours.map(vs).filter((x): x is number => x !== null && x < teams.length))];

  return (
    <PublicShell
      kicker={mine === null ? `Team room · staff preview` : "Team room"}
      title={t.name}
      sub={<span className="tr-sub"><TeamCrest name={t.name} className="tr-sub-crest" />{t.players.map((p) => p.name).join(" · ")}{mine === null && <><br /><Lock size={12} /> Preview: the team's private notes and plans aren't shown to staff.</>}</span>}
      cta={back} tabs={TABS} tab={tab} onTab={setTab}
    >
      <div className="tr" role="tabpanel">
        {tab === "next" && (next
          ? <NextMatch s={next} team={team} teams={teams} series={series} drafts={drafts} games={games} side={ourSide(next)!} them={vs(next)} notes={mine === null ? null : notes} />
          : <p className="tr-empty"><Crown size={18} /> No more sets on your schedule. {ours.some((s) => s.stage === "final") ? "" : "If you make the Grand Final, it shows up here."}</p>)}
        {tab === "opponents" && <Opponents list={opponents} teams={teams} series={series} drafts={drafts} games={games} sideOf={sideOf} notes={mine === null ? null : notes} />}
        {tab === "us" && <OurTeam team={team} teams={teams} series={series} drafts={drafts} games={games} sideOf={sideOf} next={next} />}
      </div>
    </PublicShell>
  );
}

// ---------------------------------------------------------------- pieces

function Face({ p, size = 44 }: { p: PublishedTeam["players"][number]; size?: number }) {
  const face = useFace({ id: p.user_id, url: p.avatar, name: p.name });
  const src = p.photo ?? face ?? p.avatar;
  return <span className="tr-face" style={{ width: size, height: size }}>{src ? <img src={src} alt="" /> : <b>{p.name.slice(0, 1)}</b>}</span>;
}
const Civ = ({ civ, badge, dim }: { civ: string; badge?: React.ReactNode; dim?: boolean }) => (
  <span className={`tr-civ${dim ? " is-dim" : ""}`} title={civ}><img src={civEmblem(civ)} alt="" /><span>{civ}</span>{badge !== undefined && badge !== null && <i>{badge}</i>}</span>
);
const MapTile = ({ name, tag, tone }: { name: string; tag?: string; tone?: "won" | "lost" | "ban" | "pick" }) => {
  const m = findMap(name);
  return <span className={`tr-map${tone ? ` is-${tone}` : ""}`}>{m ? <img src={mapIcon(m.slug)} alt="" /> : <i />}<span>{name}</span>{tag && <small>{tag}</small>}</span>;
};
const Section = ({ title, icon, children, note }: { title: string; icon?: React.ReactNode; children: React.ReactNode; note?: React.ReactNode }) => (
  <section className="tr-sec card"><h2>{icon}{title}{note && <small>{note}</small>}</h2>{children}</section>
);

function NextMatch({ s, team, teams, series, drafts, games, side, them, notes }: { s: Series; team: number; teams: PublishedTeam[]; series: Series[]; drafts: SeriesDraft[]; games: SeriesGame[]; side: Side; them: number | null; notes: Notes | null }) {
  const us = teams[team], opp = them !== null ? teamAt(teams, them) : null;
  const sheet = seriesSheet(s, side, official(drafts, s, "maps"), official(drafts, s, "civs"), games);
  const table = standings(series, teams.length);
  const rank = (i: number | null) => (i === null ? null : { pos: table.findIndex((r) => r.team === i) + 1, row: table.find((r) => r.team === i)! });
  const r1 = rank(team), r2 = rank(them);
  const sc = them !== null ? scouting(them, series, drafts, games, (x) => (sideTeam(x, "a", series, teams.length) === them ? "a" : sideTeam(x, "b", series, teams.length) === them ? "b" : null)) : null;
  return (
    <>
      <section className={`tr-hero card${s.status === "live" ? " is-live" : ""}`}>
        <div className="tr-hero-side"><TeamCrest name={us.name} className="tr-hero-crest" /><b>{us.name}</b>{r1 && r1.row && <small>{r1.pos}{["th", "st", "nd", "rd"][r1.pos] ?? "th"} · {r1.row.points} pts</small>}</div>
        <div className="tr-hero-mid">
          <span className="tr-kick">{s.label} · best of {s.best_of}</span>
          {s.status === "live" ? <b className="tr-score">{sheet.score[side]}<i>–</i>{sheet.score[side === "a" ? "b" : "a"]}</b> : <img src="/brand/vs.webp" alt="vs" className="tr-vs" />}
          <span className="tr-when">{s.status === "live" ? (sheet.nextGame ? `Game ${sheet.nextGame}${sheet.nextMap ? ` · ${sheet.nextMap}` : ""}` : "Set over") : s.starts_at ? lahoreTime(s.starts_at) : "Time to be set"}</span>
          <span className="tr-cabin">Cabin {side === "a" ? "A" : "B"} · {side === "a" ? "you ban first" : "they ban first"}</span>
        </div>
        <div className="tr-hero-side">{opp ? <><TeamCrest name={opp.name} className="tr-hero-crest" /><b>{opp.name}</b>{r2 && r2.row && <small>{r2.pos}{["th", "st", "nd", "rd"][r2.pos] ?? "th"} · {r2.row.points} pts</small>}</> : <b>The other finalist</b>}</div>
      </section>

      {(sheet.ours.length > 0 || sheet.maps.length > 1) && (
        <Section title={s.status === "live" ? "This set so far" : "The drafts"} icon={<Swords size={16} />} note={sheet.civDraft === "running" ? "the civ draft is running" : undefined}>
          {sheet.maps.length > 1 && <div className="tr-row">{sheet.maps.map((m) => <MapTile key={m.map} name={m.map} tag={m.winner ? `G${m.game} ${m.winner === side ? "won" : "lost"}` : m.by === "admin" ? "game 1" : m.by === side ? "our pick" : "their pick"} tone={m.winner ? (m.winner === side ? "won" : "lost") : undefined} />)}</div>}
          {sheet.ours.length > 0 && <><h3>Our civs <small>{sheet.ours.filter((c) => !c.game).length} left</small></h3><div className="tr-civs">{sheet.ours.map((c) => <Civ key={c.civ} civ={c.civ} dim={!!c.game} badge={c.game ? `G${c.game}${c.won ? " W" : c.won === false ? " L" : ""}` : null} />)}</div></>}
          {sheet.theirs.length > 0 && <><h3>Their civs <small>{sheet.theirs.filter((c) => !c.game).length} left</small></h3><div className="tr-civs sm">{sheet.theirs.map((c) => <Civ key={c.civ} civ={c.civ} dim={!!c.game} badge={c.game ? `G${c.game}` : null} />)}</div></>}
        </Section>
      )}

      {notes && <GamePlan s={s} us={us} sheet={sheet} notes={notes} />}
      {sc && opp && <Intel sc={sc} team={opp} title={`On ${opp.name}`} />}
      {notes && them !== null && opp && <OpponentNotes them={them} team={opp} notes={notes} />}
      {sheet.ours.length > 0 && <CivReference civs={sheet.ours.filter((c) => !c.game).map((c) => c.civ)} />}
    </>
  );
}

/** What a team does, from the drafts and the game log: their sets, civs, maps, players. */
function Intel({ sc, team, title }: { sc: Scouting; team: PublishedTeam; title: string }) {
  if (!sc.sets.length) return <Section title={title} icon={<Target size={16} />}><p className="tr-none">Nothing yet: they haven't played. Their first set fills this in by itself.</p></Section>;
  const wins = sc.sets.filter((x) => x.won).length, losses = sc.sets.filter((x) => x.won === false).length;
  const gw = sc.sets.reduce((n, x) => n + x.maps.filter((m) => m.won).length, 0), gl = sc.sets.reduce((n, x) => n + x.maps.filter((m) => !m.won).length, 0);
  const star = [...sc.players].map((p) => ({ ...p, w: p.civs.filter((c) => c.won).length })).sort((a, b) => b.w - a.w)[0];
  const fav = sc.played[0];
  return (
    <Section title={title} icon={<Target size={16} />} note="from every set they've played">
      <div className="tr-facts">
        <span><b>{wins}–{losses}</b>sets</span>
        <span><b>{gw}–{gl}</b>games</span>
        {fav && <span><img src={civEmblem(fav.civ)} alt="" /><b>{fav.civ}</b>most played ({fav.wins}/{fav.games} won)</span>}
        {star && star.w > 0 && <span><b>{star.name}</b>most wins ({star.w})</span>}
      </div>
      <div className="tr-sets">{sc.sets.map((x) => <span key={x.code} className={x.won ? "won" : x.won === false ? "lost" : ""}><b>{x.code}</b> {x.won === null ? "on" : x.won ? "won" : "lost"} {x.score}<small>{x.maps.map((m) => `${m.map ?? "?"} ${m.won ? "W" : "L"}`).join(" · ")}</small></span>)}</div>
      {sc.picks.length > 0 && <><h3>They draft</h3><div className="tr-civs">{sc.picks.slice(0, 10).map((c) => <Civ key={c.name} civ={c.name} badge={c.n > 1 ? `×${c.n}` : null} />)}</div></>}
      {sc.bans.length > 0 && <><h3>They ban</h3><div className="tr-civs sm">{sc.bans.slice(0, 8).map((c) => <Civ key={c.name} civ={c.name} badge={c.n > 1 ? `×${c.n}` : null} />)}</div></>}
      {sc.played.length > 0 && <><h3>They win with</h3><div className="tr-civs sm">{sc.played.slice(0, 10).map((c) => <Civ key={c.civ} civ={c.civ} badge={`${c.wins}/${c.games}`} dim={c.wins === 0} />)}</div></>}
      {(sc.mapPicks.length > 0 || sc.mapBans.length > 0) && <><h3>Maps</h3><div className="tr-row">{sc.mapPicks.map((m) => <MapTile key={"p" + m.name} name={m.name} tag={`picked${m.n > 1 ? ` ×${m.n}` : ""}`} tone="pick" />)}{sc.mapBans.map((m) => <MapTile key={"b" + m.name} name={m.name} tag={`banned${m.n > 1 ? ` ×${m.n}` : ""}`} tone="ban" />)}</div></>}
      <h3>Their players</h3>
      <div className="tr-players">
        {team.players.map((p) => {
          const st = sc.players.find((x) => x.name.toLowerCase() === p.name.toLowerCase());
          return (
            <div key={p.user_id} className="tr-player">
              <Face p={p} />
              <span className="tr-player-n"><b>{p.name}</b><small>{st ? `${st.flank} flank · ${st.pocket} pocket · ${st.civs.filter((c) => c.won).length}/${st.civs.length} won` : "no games yet"}</small></span>
              <span className="tr-player-civs">{st?.top.map((c) => <img key={c.name} src={civEmblem(c.name)} alt={c.name} title={`${c.name}${c.n > 1 ? ` ×${c.n}` : ""}`} />)}</span>
            </div>
          );
        })}
      </div>
    </Section>
  );
}

/** Tap tags, pick the danger player, a line of notes: the team's own read on an opponent. */
function OpponentNotes({ them, team, notes }: { them: number; team: PublishedTeam; notes: Notes }) {
  const n = notes.get<OpponentNote>("opponent", String(them));
  const [text, setText] = useState(n.text ?? "");
  useEffect(() => setText(n.text ?? ""), [n.text]);
  const [err, setErr] = useState<string | null>(null);
  const save = (p: Partial<OpponentNote>) => notes.save("opponent", String(them), { ...n, ...p }).then(() => setErr(null), (e) => setErr((e as Error).message));
  const tags = new Set(n.tags ?? []);
  return (
    <Section title={`Our read on ${team.name}`} icon={<Lock size={16} />} note="only your team sees this">
      <div className="tr-tags">{STYLE_TAGS.map((tg) => <button key={tg} className={`tr-tag${tags.has(tg) ? " on" : ""}`} aria-pressed={tags.has(tg)} onClick={() => { const s = new Set(tags); if (s.has(tg)) s.delete(tg); else s.add(tg); save({ tags: [...s] }); }}>{tags.has(tg) && <Check size={12} />}{tg}</button>)}</div>
      <h3>Watch out for</h3>
      <div className="tr-danger">{team.players.map((p) => <button key={p.user_id} className={n.danger === p.name ? "on" : ""} aria-pressed={n.danger === p.name} onClick={() => save({ danger: n.danger === p.name ? null : p.name })}><Face p={p} size={52} /><span>{p.name}</span></button>)}</div>
      <textarea className="tr-text" rows={2} maxLength={400} placeholder="Anything else (saved for your team)" value={text} onChange={(e) => setText(e.target.value)} onBlur={() => text !== (n.text ?? "") && save({ text })} />
      {err && <p className="tr-err">Couldn't save: {err}</p>}
    </Section>
  );
}

/** Who plays which civ where, game by game: picked from our drafted civs, shared live with the team. */
function GamePlan({ s, us, sheet, notes }: { s: Series; us: PublishedTeam; sheet: ReturnType<typeof seriesSheet>; notes: Notes }) {
  const plan = notes.get<PlanNote>("plan", s.id);
  const [err, setErr] = useState<string | null>(null);
  const pool = sheet.ours.length ? sheet.ours.map((c) => c.civ) : CIVS;
  const usedIn = (civ: string, game: number) => Object.entries(plan.games ?? {}).some(([g, x]) => Number(g) !== game && Object.values(x.civs ?? {}).some((c) => c.civ === civ)) || sheet.ours.some((c) => c.civ === civ && c.game && c.game !== game);
  const setGame = (g: number, p: Partial<NonNullable<PlanNote["games"]>[string]>) => {
    const cur = plan.games?.[g] ?? {};
    notes.save("plan", s.id, { ...plan, games: { ...(plan.games ?? {}), [g]: { ...cur, ...p } } }).then(() => setErr(null), (e) => setErr((e as Error).message));
  };
  const played = new Set(sheet.games.map((g) => g.game));
  const mapChoices = [ADMIN_MAP, ...(sheet.maps.length > 1 ? sheet.maps.slice(1).map((m) => m.map) : MAP_POOL.filter((m) => m.name !== ADMIN_MAP).map((m) => m.name))];
  return (
    <Section title="Our game plan" icon={<Lock size={16} />} note={sheet.ours.length ? "only your team sees this · civs from your draft" : "only your team sees this · fills with your civs after the draft"}>
      {Array.from({ length: s.best_of }, (_, i) => i + 1).map((g) => {
        const x = plan.games?.[g] ?? {};
        const map = x.map ?? (g === 1 ? ADMIN_MAP : "");
        const result = sheet.games.find((y) => y.game === g);
        return (
          <div key={g} className={`tr-game${played.has(g) ? " is-played" : ""}`}>
            <div className="tr-game-h">
              <b>Game {g}</b>
              <select value={map} onChange={(e) => setGame(g, { map: e.target.value })} aria-label={`Game ${g} map`}>
                <option value="">Map?</option>
                {mapChoices.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
              {result && <span className={result.won ? "won" : "lost"}>{result.won ? "Won" : "Lost"}</span>}
            </div>
            <div className="tr-game-p">
              {us.players.map((p) => {
                const c = x.civs?.[p.name] ?? {};
                return (
                  <div key={p.user_id} className="tr-slot">
                    <Face p={p} size={34} />
                    <span className="tr-slot-n">{p.name}</span>
                    {c.civ && <img src={civEmblem(c.civ)} alt="" className="tr-slot-civ" />}
                    <select value={c.civ ?? ""} onChange={(e) => setGame(g, { civs: { ...(x.civs ?? {}), [p.name]: { ...c, civ: e.target.value || undefined } } })} aria-label={`${p.name}'s civ in game ${g}`}>
                      <option value="">Civ?</option>
                      {pool.map((cv) => <option key={cv} value={cv}>{cv}{usedIn(cv, g) ? " (used)" : ""}</option>)}
                    </select>
                    <span className="tr-fp">{(["flank", "pocket"] as const).map((pos) => <button key={pos} className={c.pos === pos ? "on" : ""} aria-pressed={c.pos === pos} onClick={() => setGame(g, { civs: { ...(x.civs ?? {}), [p.name]: { ...c, pos: c.pos === pos ? undefined : pos } } })}>{pos === "flank" ? "F" : "P"}</button>)}</span>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
      {err && <p className="tr-err">Couldn't save: {err}</p>}
      <p className="tr-hint">Tell the crew your line-up before each game as usual: this plan is only for your team.</p>
    </Section>
  );
}

/** Our civs not played yet: what each has and lacks. */
function CivReference({ civs }: { civs: string[] }) {
  const list = civs.filter((c) => civInfo(c));
  const [open, setOpen] = useState<string | null>(null);
  if (!list.length) return null;
  return (
    <Section title="Our civs at a glance" icon={<Shield size={16} />} note="tap one">
      <div className="tr-civs">{list.map((c) => <button key={c} className={`tr-civ-btn${open === c ? " on" : ""}`} onClick={() => setOpen(open === c ? null : c)}><Civ civ={c} /></button>)}</div>
      {open && (() => {
        const i = civInfo(open)!;
        return (
          <div className="tr-ref">
            <b>{open}</b> <small>{i.type.replace(/ civilization$/i, "")}</small>
            <ul>{i.bonuses.map((x) => <li key={x}>{x}</li>)}</ul>
            <p><span>Unique unit</span>{i.units}</p>
            <p><span>Unique techs</span>{i.techs.join(" · ")}</p>
            <p><span>Team bonus</span>{i.team}</p>
            {i.lacks.length > 0 && <p className="tr-lacks"><span>Doesn't have</span>{i.lacks.join(" · ")}</p>}
          </div>
        );
      })()}
    </Section>
  );
}

function Opponents({ list, teams, series, drafts, games, sideOf, notes }: { list: number[]; teams: PublishedTeam[]; series: Series[]; drafts: SeriesDraft[]; games: SeriesGame[]; sideOf: (who: number) => (s: Series) => Side | null; notes: Notes | null }) {
  const [pick, setPick] = useState<number | null>(list[0] ?? null);
  const sc = useMemo(() => (pick === null ? null : scouting(pick, series, drafts, games, sideOf(pick))), [pick, series, drafts, games]);
  if (!list.length) return <p className="tr-empty">No opponents on your schedule yet.</p>;
  return (
    <>
      <div className="tr-opps">{list.map((o) => <button key={o} className={pick === o ? "on" : ""} aria-pressed={pick === o} onClick={() => setPick(o)}><TeamCrest name={teams[o].name} className="tr-opp-crest" /><span>{teams[o].name}</span></button>)}</div>
      {pick !== null && sc && <Intel sc={sc} team={teams[pick]} title={`On ${teams[pick].name}`} />}
      {pick !== null && notes && <OpponentNotes them={pick} team={teams[pick]} notes={notes} />}
    </>
  );
}

function OurTeam({ team, teams, series, drafts, games, sideOf, next }: { team: number; teams: PublishedTeam[]; series: Series[]; drafts: SeriesDraft[]; games: SeriesGame[]; sideOf: (who: number) => (s: Series) => Side | null; next: Series | null }) {
  const sc = useMemo(() => scouting(team, series, drafts, games, sideOf(team)), [team, series, drafts, games]);
  const sheet = next ? seriesSheet(next, sideOf(team)(next)!, official(drafts, next, "maps"), official(drafts, next, "civs"), games) : null;
  return (
    <>
      <Intel sc={sc} team={teams[team]} title="What the others can see about you" />
      {sheet && sheet.ours.length > 0 && <CivReference civs={sheet.ours.map((c) => c.civ)} />}
    </>
  );
}
