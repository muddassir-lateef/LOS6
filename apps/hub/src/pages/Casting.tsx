// /casting: the casting desk. Casters (and crew, admins) put casters on each series, from everyone
// who has signed in. It flags a caster who plays in that series (can't cast it) or plays the series
// right before or after (little time to get to the desk). The result shows on the schedule and
// fills the caster names on stream when the series goes on air (lib/series.ts putOnScoreboard).

import { AlertTriangle, ArrowLeft, Ban, Gamepad2, Mic, X } from "lucide-react";
import { useEffect, useState } from "react";
import { type Auth } from "../lib/auth";
import { addCaster, castersOf, conflictFor, removeCaster, runOrder, useCasterPeople, useSeriesCasters, type CasterRow, type Person } from "../lib/casting";
import { lahoreTime, sideName, sideTeam, STAGE_LABEL, teamAt, useSeries, useTeamsOrPlaceholders, type Series } from "../lib/series";
import { page } from "../lib/site";
import { Avatar, UserMenu } from "./Portal";
import "./casting.css";

export function CastingPage({ auth }: { auth: Auth }) {
  useEffect(() => { document.title = "LOS6 · Casting desk"; }, []);
  return (
    <main className="cst">
      <header className="cst-top">
        <a className="btn btn-ghost btn-sm" href={page("/")}><ArrowLeft size={15} /> Home</a>
        <h1><Mic size={20} /> Casting desk</h1>
        <span className="spacer" />
        <a className="btn btn-sm" href={page("/remote")}><Gamepad2 size={15} /> Phone remote</a>
        <UserMenu auth={auth} compact />
      </header>
      <CastingDesk />
    </main>
  );
}

/** Who casts each series, with conflicts. Also used in the dashboard. */
export function CastingDesk() {
  const series = useSeries();
  const teams = useTeamsOrPlaceholders();
  const rows = useSeriesCasters();
  const people = useCasterPeople();
  const [err, setErr] = useState<string | null>(null);
  if (!series || !rows || !people) return <p className="muted">Loading…</p>;
  const list = runOrder(series);
  const run = (p: Promise<unknown>) => p.then(() => setErr(null), (e) => setErr((e as Error).message));

  return (
    <div className="cst-desk">
      <p className="muted small">
        Put one or more casters on each series. <b className="cst-bad-t">Red</b>: they play in that series and can’t cast it.{" "}
        <b className="cst-warn-t">Amber</b>: they play the series right before or after. Casters show on the schedule and become the caster names on stream when the series goes on air.
      </p>
      {err && <p className="error-text small" role="alert">{err}</p>}
      {!list.length && <p className="muted">No series yet.</p>}
      <ul className="cst-list">
        {list.map((s) => (
          <SeriesRow key={s.id} s={s} all={series} teams={teams} rows={rows} people={people} run={run} />
        ))}
      </ul>
    </div>
  );
}

/** A side's team name with its players' profile pictures beside it (name on hover), so you see who plays. */
function TeamFaces({ s, side, all, teams }: { s: Series; side: "a" | "b"; all: Series[]; teams: ReturnType<typeof useTeamsOrPlaceholders> }) {
  const t = teamAt(teams, sideTeam(s, side, all, teams.length));
  return (
    <span className="cst-team">
      <span>{sideName(s, side, all, teams)}</span>
      {!!t?.players.length && (
        <span className="cst-faces">
          {t.players.map((p) => <span key={p.user_id} className="cst-face" title={p.name}><Avatar url={p.avatar ?? p.photo ?? null} name={p.name} size={32} /></span>)}
        </span>
      )}
    </span>
  );
}

function SeriesRow({ s, all, teams, rows, people, run }: {
  s: Series; all: Series[]; teams: ReturnType<typeof useTeamsOrPlaceholders>; rows: CasterRow[]; people: Person[]; run: (p: Promise<unknown>) => void;
}) {
  const mine = castersOf(rows, s.id);
  const taken = new Set(mine.map((r) => r.user_id));
  const options = people.filter((p) => !taken.has(p.id)).map((p) => ({ p, c: conflictFor(p.id, s, all, teams) }));
  const issues = mine.map((r) => conflictFor(r.user_id, s, all, teams));
  return (
    <li className={`cst-row card ${s.status === "live" ? "is-live" : ""} ${s.status === "done" ? "is-done" : ""}`}>
      <div className="cst-what">
        <b className="mono">{s.code}</b>
        <span className="cst-teams">
          <TeamFaces s={s} side="a" all={all} teams={teams} />
          <span className="muted">vs</span>
          <TeamFaces s={s} side="b" all={all} teams={teams} />
        </span>
        <span className="muted xs">{s.stage === "group" ? STAGE_LABEL.group : s.label} · Bo{s.best_of}{s.starts_at ? ` · ${lahoreTime(s.starts_at)}` : ""}{s.status === "live" ? " · on now" : s.status === "done" ? " · finished" : ""}</span>
      </div>
      <div className="cst-who">
        {mine.map((r, i) => {
          const c = issues[i];
          return (
            <span key={r.user_id} className={`cst-chip ${c?.level === "plays" ? "is-bad" : c ? "is-warn" : ""}`} title={c?.text}>
              <Avatar url={r.avatar_url} name={r.name} size={30} />
              <span>{r.name}</span>
              {c && <small>{c.level === "plays" ? <Ban size={12} /> : <AlertTriangle size={12} />} {c.text}</small>}
              <button className="cst-x" aria-label={`Take ${r.name} off ${s.code}`} onClick={() => run(removeCaster(s, r))}><X size={14} /></button>
            </span>
          );
        })}
        {!mine.length && <span className="muted small">No casters yet</span>}
        <select className="select cst-add" value="" aria-label={`Add a caster to ${s.code}`}
          onChange={(e) => { const o = options.find((x) => x.p.id === e.target.value); if (o) run(addCaster(s, o.p, rows)); }}>
          <option value="">+ Add caster</option>
          {options.map(({ p, c }) => (
            <option key={p.id} value={p.id} disabled={c?.level === "plays"}>{p.name}{c ? ` (${c.text})` : ""}</option>
          ))}
        </select>
      </div>
    </li>
  );
}
