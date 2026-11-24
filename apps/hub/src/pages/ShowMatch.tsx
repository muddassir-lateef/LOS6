// Dashboard → Show match: the spectators' 4v4, a best of 3 with a captains' draft and the usual Indy
// Coin predictions. The organiser (or crew) picks two teams of four from the signed-up spectators,
// names them, picks each captain, and follows a short checklist (players, captains, casters, drafts,
// telling the players). Every change saves at once and offers Undo. Teams: lib/showTeams.ts.
//
// The players see it on Home in their app (components/RoleCards.tsx), and the captain gets the draft
// there when it starts. Everything else (scoreboard, versus, line-up, game log, predictions, MVP vote)
// works as for any match once the show match is put on the scoreboard in Live → Match.

import { Check, CircleAlert, Copy, Crown, ExternalLink, MessageCircle, Search, Swords, UserMinus, X, FileText } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { HelpLink } from "../components/HelpDrawer";
import { displayName } from "../lib/auth";
import { castersOf, useSeriesCasters } from "../lib/casting";
import { EVENT, dayShort } from "../lib/event";
import { usePublishedTeams } from "../lib/publishedTeams";
import { loadAllRegistrations, type RegistrationRow } from "../lib/registration";
import { lahoreTime, useSeries, isShowMatch } from "../lib/series";
import { officialDraft, useSeriesDrafts } from "../lib/seriesDrafts";
import { saveShowTeams, SHOW_SIZE, useShowTeams, type ShowTeam } from "../lib/showTeams";
import { Avatar } from "./Portal";
import "./showmatch.css";
import "../components/onboarding.css";

type Person = { user_id: string; name: string; avatar: string | null; photo: string | null; reg: RegistrationRow };

const hhmm = (t: string) => { const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`; };

export function ShowMatch() {
  const series = useSeries();
  const show = series?.find(isShowMatch) ?? null;
  const teams = useShowTeams();
  const published = usePublishedTeams();
  const casters = useSeriesCasters();
  const drafts = useSeriesDrafts();
  const [regs, setRegs] = useState<RegistrationRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [onlyThere, setOnlyThere] = useState(true);
  const [copied, setCopied] = useState(false);
  useEffect(() => { loadAllRegistrations().then(setRegs, (e) => setErr(e.message)); }, []);

  // the show match's day (Lahore), and the hours it runs: who's there then
  const day = show?.starts_at ? new Date(new Date(show.starts_at).getTime() + 5 * 3600_000).toISOString().slice(0, 10) : EVENT.days[1];
  const startHm = show?.starts_at ? new Date(new Date(show.starts_at).getTime() + 5 * 3600_000).toISOString().slice(11, 16) : "18:00";
  const endHm = `${String((Number(startHm.slice(0, 2)) + 2) % 24).padStart(2, "0")}${startHm.slice(2)}`; // a best of 3: about 2 hours
  const tournament = useMemo(() => new Set((published ?? []).flatMap((t) => t.players.map((p) => p.user_id))), [published]);
  const people: Person[] = useMemo(() => (regs ?? [])
    .filter((r) => r.attend_as === "spectator" && !tournament.has(r.user_id))
    .map((r) => ({ user_id: r.user_id, name: displayName(r.profile), avatar: r.profile?.avatar_url ?? null, photo: r.profile?.photo_url ?? null, reg: r }))
    .sort((a, b) => a.name.localeCompare(b.name)), [regs, tournament]);
  const thereAt = (p: Person) => {
    const d = p.reg.days.find((x) => x.date === day);
    if (!d) return null;
    const from = d.from || "00:00", to = d.to || "23:59";
    return { ok: from <= startHm && (to >= endHm || to < "06:00"), d };
  };
  const onTeam = (uid: string) => teams.findIndex((t) => t.players.some((p) => p.user_id === uid));

  const save = (next: ShowTeam[], what: string) => saveShowTeams(next, what).then(() => setErr(null), (e) => setErr((e as Error).message));
  const setTeam = (i: number, patch: Partial<ShowTeam>, what: string) => save(teams.map((t, k) => (k === i ? { ...t, ...patch } : t)), what);
  const add = (i: number, p: Person) => {
    if (teams[i].players.length >= SHOW_SIZE) return setErr(`${teams[i].name} already has ${SHOW_SIZE} players: take one off first.`);
    const next = teams.map((t) => ({ ...t, players: t.players.filter((x) => x.user_id !== p.user_id) }));
    next[i] = { ...next[i], players: [...next[i].players, { user_id: p.user_id, name: p.name, avatar: p.avatar, photo: p.photo }] };
    return save(next, `${p.name} on ${teams[i].name}`);
  };
  const remove = (i: number, uid: string, name: string) => setTeam(i, { players: teams[i].players.filter((p) => p.user_id !== uid), captain: teams[i].captain === uid ? null : teams[i].captain }, `${name} off ${teams[i].name}`);

  const shown = people.filter((p) => (!q.trim() || p.name.toLowerCase().includes(q.trim().toLowerCase())) && (!onlyThere || thereAt(p) || onTeam(p.user_id) >= 0));
  const full = teams.every((t) => t.players.length === SHOW_SIZE);
  const captains = teams.every((t) => t.captain && t.players.some((p) => p.user_id === t.captain));
  const cast = show ? castersOf(casters, show.id) : [];
  const mapDraft = show ? officialDraft(drafts, show.id, "maps") : null, civDraft = show ? officialDraft(drafts, show.id, "civs") : null;
  const when = show?.starts_at ? lahoreTime(show.starts_at) : "Friday";
  const message = `LOS6 show match: ${when}, at the venue. Best of 3, 4v4, with a captains' draft.\n\n`
    + teams.map((t) => `${t.name}: ${t.players.map((p) => p.name + (p.user_id === t.captain ? " (captain)" : "")).join(", ") || "to be picked"}`).join("\n")
    + `\n\nBe at your PCs 15 minutes before. Captains: your draft shows on Home in the LOS6 app when it starts.`;
  const copy = async () => { try { await navigator.clipboard.writeText(message); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { setErr("Couldn't copy: select the text and copy it."); } };

  if (!show) return <section className="card card-pad"><p>There's no show match in the schedule. Add a series with the stage <b>show</b> in Live → Match first.</p></section>;

  const steps: [boolean, string, React.ReactNode][] = [
    [full, `Both teams have ${SHOW_SIZE} players`, `${teams.map((t) => `${t.name} ${t.players.length}/${SHOW_SIZE}`).join(" · ")}`],
    [captains, "A captain for each team", "The captain opens the draft on their phone (Home in the app)."],
    [cast.length > 0, "Casters on the desk", cast.length ? cast.map((c) => c.name).join(", ") : <>Casting tab (or the casting manager at /casting).</>],
    [!!mapDraft && !!civDraft, "Map and civ drafts started", mapDraft || civDraft ? `${mapDraft ? "Map draft" : ""}${mapDraft && civDraft ? " and " : ""}${civDraft ? "civ draft" : ""} started` : <>During the match before it, at <a href="/draft" target="_blank" rel="noreferrer">/draft <ExternalLink size={12} /></a> (once both teams are full).</>],
  ];

  return (
    <div className="stack">
      <section className="card">
        <div className="card-head">
          <h2 className="card-title"><Swords size={16} /> Show match</h2>
          <HelpLink slug="org-showmatch" />
          <span className="muted xs">{when} · best of {show.best_of} · {SHOW_SIZE}v{SHOW_SIZE} · {show.status === "live" ? "on air" : show.status === "done" ? `finished ${show.score_a}–${show.score_b}` : "upcoming"}</span>
        </div>
        <div className="card-body stack">
          <p className="muted small">Spectators play it. Pick two teams of {SHOW_SIZE} from the signed-up spectators below (people on a tournament team aren't listed), name the teams and choose each captain. The players see it on Home in their app. On the day it runs like any match: put it on the scoreboard in Live → Match, and the drafts, line-ups, predictions and MVP vote work as usual.</p>
          <ul className="shm-steps">
            {steps.map(([ok, title, note]) => (
              <li key={title} className={ok ? "is-ok" : ""}>{ok ? <Check size={16} /> : <CircleAlert size={16} />}<span><b>{title}</b><small>{note}</small></span></li>
            ))}
          </ul>
          {err && <p className="error-text small" role="alert">{err}</p>}
        </div>
      </section>

      <div className="shm-teams">
        {teams.map((t, i) => (
          <section key={i} className="card shm-team" style={{ ["--c" as string]: t.color }}>
            <div className="card-head">
              <input className="input shm-name" aria-label={`Name of show team ${i + 1}`} defaultValue={t.name} key={t.name} maxLength={40}
                onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== t.name) setTeam(i, { name: v }, `Show team ${i + 1} is now ${v}`); }}
                onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
              <input type="color" className="shm-color" aria-label={`Colour of ${t.name}`} defaultValue={t.color} key={t.color}
                onBlur={(e) => { if (e.target.value !== t.color) setTeam(i, { color: e.target.value }, `${t.name}: new colour`); }} />
              <span className="pill mono">{t.players.length}/{SHOW_SIZE}</span>
            </div>
            <ol className="shm-slots">
              {Array.from({ length: SHOW_SIZE }, (_, k) => {
                const p = t.players[k];
                if (!p) return <li key={k} className="shm-empty">Pick from the list below</li>;
                const cap = t.captain === p.user_id;
                return (
                  <li key={p.user_id}>
                    <Avatar url={p.avatar} name={p.name} size={30} />
                    <b>{p.name}</b>
                    {cap && <span className="pill pill-accent"><Crown size={12} /> Captain</span>}
                    <span className="spacer" />
                    {!cap && <button className="btn btn-ghost btn-sm" onClick={() => setTeam(i, { captain: p.user_id }, `${p.name} captains ${t.name}`)}><Crown size={13} /> Make captain</button>}
                    <button className="btn btn-ghost btn-icon btn-sm" aria-label={`Take ${p.name} off ${t.name}`} title="Take off the team" onClick={() => remove(i, p.user_id, p.name)}><UserMinus size={15} /></button>
                  </li>
                );
              })}
            </ol>
          </section>
        ))}
      </div>

      <section className="card">
        <div className="card-head">
          <h2 className="card-title"><Search size={16} /> Spectators to pick from</h2>
          <span className="muted xs">{regs ? `${people.length} signed-up spectators` : "Loading…"}</span>
        </div>
        <div className="card-body stack">
          <div className="row shm-filter">
            <label className="users-search"><Search size={15} aria-hidden="true" />
              <input className="input" placeholder="Search a name" aria-label="Search spectators" value={q} onChange={(e) => setQ(e.target.value)} /></label>
            <label className="reg-check"><input type="checkbox" checked={onlyThere} onChange={(e) => setOnlyThere(e.target.checked)} /> <span>Only those at the venue on {dayShort(day)}</span></label>
          </div>
          {regs && !shown.length && <p className="muted small">{people.length ? "Nobody matches. Untick the filter to see everyone." : "No spectators have signed up yet."}</p>}
          <ul className="shm-pool">
            {shown.map((p) => {
              const at = thereAt(p), on = onTeam(p.user_id);
              return (
                <li key={p.user_id}>
                  <Avatar url={p.avatar} name={p.name} size={30} />
                  <span className="shm-who"><b>{p.name}</b>
                    <small className="muted">
                      {at ? (at.d.from || at.d.to ? `${dayShort(day)} ${hhmm(at.d.from || "00:00")}–${at.d.to ? hhmm(at.d.to) : "late"}` : `${dayShort(day)}, all day`) : `Not there on ${dayShort(day)}`}
                      {at && !at.ok ? " (may miss part of it)" : ""}
                      {p.reg.can_cast ? " · offered to cast" : ""}
                    </small>
                  </span>
                  <span className="spacer" />
                  {on >= 0 ? <span className="pill pill-ok">On {teams[on].name}</span> : teams.map((t, i) => (
                    <button key={i} className="btn btn-sm" disabled={t.players.length >= SHOW_SIZE} onClick={() => add(i, p)}>+ {t.name}</button>
                  ))}
                  {on >= 0 && <button className="btn btn-ghost btn-icon btn-sm" aria-label={`Take ${p.name} off ${teams[on].name}`} onClick={() => remove(on, p.user_id, p.name)}><X size={15} /></button>}
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <section className="card">
        <div className="card-head"><h2 className="card-title"><MessageCircle size={16} /> Tell the players</h2></div>
        <div className="card-body stack">
          <p className="muted small">They also see it on Home in their app. For the WhatsApp group:</p>
          <pre className="shm-msg">{message}</pre>
          <span className="rw-actions">
            <button className="btn btn-sm btn-primary" onClick={copy}><Copy size={14} /> {copied ? "Copied" : "Copy"}</button>
            <a className="btn btn-sm" href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer"><MessageCircle size={14} /> WhatsApp</a>
          </span>
          <p className="muted small">The <b>players' guide</b> (4 pages, to send with it): the time, both teams with their photos and captains, the evening, how the draft works with a grid to plan the civs, and the rules in the game. It's printed from the live teams: re-print it after changing them (<code>sh scripts/print-guides.sh</code>), or open the page and save it as PDF.</p>
          <span className="rw-actions">
            <a className="btn btn-sm" href="/LOS6-Show-Match-Guide.pdf" target="_blank" rel="noreferrer"><FileText size={14} /> Players' guide (PDF)</a>
            <a className="btn btn-sm btn-ghost" href="/showmatch-guide" target="_blank" rel="noreferrer">Open the live page</a>
          </span>
        </div>
      </section>
    </div>
  );
}
