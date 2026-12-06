// Home cards that tell people what their role means for them, so nobody has to send them links:
//   CastingWelcome  the casting manager, once (until closed): three steps and the desk
//   YoureCasting    anyone on the casting desk: their matches still to come, the remote, the tablet
//   YourDraft       a player whose team has a draft ready: open it as captain, or watch
//   YourShowMatch   a spectator picked for the show match: their team, the captain, when
// Each shows nothing when it doesn't apply.

import { Crown, Gamepad2, ListChecks, Mic, MonitorSmartphone, Swords, X } from "lucide-react";
import { useState } from "react";
import { useSeriesCasters } from "../lib/casting";
import { usePublishedTeams } from "../lib/publishedTeams";
import { lahoreTime, useSeries, isShowMatch } from "../lib/series";
import { SHOW_SIZE, useShowTeams } from "../lib/showTeams";
import { useSeriesDrafts } from "../lib/seriesDrafts";
import "./onboarding.css";

const seen = (key: string) => { try { return localStorage.getItem(key) === "1"; } catch { return false; } };
const markSeen = (key: string) => { try { localStorage.setItem(key, "1"); } catch {} };

/** The casting manager's first visit: what the role is for and where to start. */
export function CastingWelcome({ me, role }: { me?: string; role?: string }) {
  const key = `los6.welcome.caster.${me}`;
  const [closed, setClosed] = useState(() => seen(key));
  if (!me || role !== "caster" || closed) return null;
  return (
    <section className="card card-pad rw" aria-label="You're the casting manager">
      <div className="rw-head"><Mic size={18} /><b>You’re the casting manager</b><span className="spacer" />
        <button className="btn btn-ghost btn-icon btn-sm" aria-label="Close" onClick={() => { markSeen(key); setClosed(true); }}><X size={15} /></button></div>
      <ol className="rw-steps">
        <li>Open the <b>casting desk</b> (Casting, at the top) and put two casters on every match.</li>
        <li>The desk flags anyone who plays in that match, or right before or after it.</li>
        <li>That’s all you need to tell them: each caster sees their matches on Home in their app, with the phone remote.</li>
      </ol>
      <div className="rw-actions">
        <a className="btn btn-primary btn-sm" href="/casting"><Mic size={14} /> Open the casting desk</a>
        <a className="btn btn-sm" href="/help/casting">How it works</a>
      </div>
    </section>
  );
}

/** On the casting desk: the matches this person casts that haven't finished yet. */
export function YoureCasting({ me }: { me?: string }) {
  const rows = useSeriesCasters();
  const series = useSeries();
  if (!me || !rows || !series) return null;
  const mine = rows.filter((r) => r.user_id === me).map((r) => series.find((s) => s.id === r.series_id)).filter((s) => s && s.status !== "done");
  if (!mine.length) return null;
  const partners = (id: string) => rows.filter((r) => r.series_id === id && r.user_id !== me).map((r) => r.name);
  return (
    <section className="card card-pad rw" aria-label="You're casting">
      <div className="rw-head"><Mic size={18} /><b>You’re casting</b></div>
      <ul className="rw-list">
        {mine.map((s) => {
          const with_ = partners(s!.id);
          return (
            <li key={s!.id}>
              {s!.status === "live" && <span className="pill pill-accent">Live now</span>}
              <b>{s!.label}</b>
              {with_.length > 0 && <span className="muted small">with {with_.join(", ")}</span>}
            </li>
          );
        })}
      </ul>
      <p className="muted small">Be at the desk 15 minutes before. Your phone is the replay remote; the tablet on the desk shows the match and cues.</p>
      <div className="rw-actions">
        <a className="btn btn-sm btn-primary" href="/remote"><Gamepad2 size={14} /> Phone remote</a>
        <a className="btn btn-sm" href="/casters"><MonitorSmartphone size={14} /> Casters’ tablet</a>
        <a className="btn btn-sm btn-ghost" href="/help/casting">Casting tips</a>
      </div>
    </section>
  );
}

/** A draft for this person's team was started in the last two hours and isn't finished: open it or watch. */
export function YourDraft({ me }: { me?: string }) {
  const teams = usePublishedTeams();
  const show = useShowTeams();
  const drafts = useSeriesDrafts();
  const series = useSeries();
  if (!me || !drafts) return null;
  // a tournament team, or a show match team (which has a captain of its own)
  const mineShow = show.find((t) => t.players.some((p) => p.user_id === me));
  const team = (teams ?? []).find((t) => t.players.some((p) => p.user_id === me))?.name ?? mineShow?.name;
  if (!team) return null;
  const captain = mineShow?.captain ? mineShow.players.find((p) => p.user_id === mineShow.captain) : null;
  const iCaptain = !mineShow || mineShow.captain === me;
  const recent = Date.now() - 2 * 3600_000;
  const d = drafts.find((x) => !x.practice && !x.voided_at && !x.result && +new Date(x.created_at) > recent && (x.host === team || x.guest === team)
    && series?.find((s) => s.id === x.series_id)?.status !== "done");
  if (!d) return null;
  const side = d.host === team ? "a" : "b";
  const other = side === "a" ? d.guest : d.host;
  return (
    <section className="card card-pad rw" aria-label="Your team's draft">
      <div className="rw-head"><ListChecks size={18} /><b>Your team’s {d.next_draft ? "draft (maps, then civs)" : d.kind === "maps" ? "map draft" : "civ draft"} is ready</b></div>
      <p className="small">{team} vs {other}. {captain && !iCaptain
        ? <><b>{captain.name}</b> is your captain and opens it. You can watch; plan your picks together first.</>
        : <><b>Captain:</b> open it and press I’m ready; each turn has 30 seconds. Everyone else can watch. Plan your picks together first.</>}</p>
      <div className="rw-actions">
        {iCaptain && <a className="btn btn-primary btn-sm" href={`/draft?d=${d.draft_id}&as=${side}`}>Open as captain</a>}
        <a className={`btn btn-sm${iCaptain ? "" : " btn-primary"}`} href={`/draft?d=${d.draft_id}`}>Watch</a>
        <a className="btn btn-sm btn-ghost" href="/help/captains">How the draft works</a>
      </div>
    </section>
  );
}

/** Picked for the show match: your team, its captain, your teammates and when to be there. */
export function YourShowMatch({ me }: { me?: string }) {
  const teams = useShowTeams();
  const series = useSeries();
  const i = me ? teams.findIndex((t) => t.players.some((p) => p.user_id === me)) : -1;
  const s = series?.find(isShowMatch);
  if (i < 0 || !s || s.status === "done") return null;
  const t = teams[i], other = teams[1 - i];
  const captain = t.players.find((p) => p.user_id === t.captain);
  return (
    <section className="card card-pad rw" aria-label="You're in the show match">
      <div className="rw-head"><Swords size={18} /><b>You’re in the show match</b>{s.status === "live" && <span className="pill pill-accent">Live now</span>}</div>
      <p className="small"><b>{t.name}</b> vs {other.name} · {s.starts_at ? lahoreTime(s.starts_at) : "Friday"} · best of {s.best_of}, {SHOW_SIZE}v{SHOW_SIZE} with a captains’ draft. Be at your PC 15 minutes before.</p>
      <ul className="rw-list">
        {t.players.map((p) => <li key={p.user_id}>{p.user_id === t.captain && <Crown size={14} aria-label="Captain" />}<span>{p.name}{p.user_id === me ? " (you)" : ""}{p.user_id === t.captain ? ", captain" : ""}</span></li>)}
      </ul>
      <p className="muted small">{t.captain === me ? "You’re the captain: when the draft starts it shows here, with Open as captain." : captain ? `${captain.name} does the draft; it shows here when it starts, so you can watch.` : "The draft shows here when it starts."} You can stake Indy Coins on this match like anyone.</p>
      <div className="rw-actions"><a className="btn btn-sm btn-ghost" href="/help/captains">How the draft works</a></div>
    </section>
  );
}
