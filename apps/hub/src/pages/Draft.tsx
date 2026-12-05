// /draft: LOS6 Captains Mode on our own UI, with aoe2cm.net as the backend (lib/cm.ts).
//   /draft               start a set's draft (one map draft and one civ draft per set)
//   /draft?d=ID&as=a     team A's captain (aoe2cm's host)
//   /draft?d=ID&as=b     team B's captain (guest)
//   /draft?d=ID          spectate (and what the broadcast's Draft scene reads)
//   /draft?demo=civs     a made-up draft to preview the screens (no aoe2cm): &bo=3|5 &size=3|4
//                        &step=N (turns already played) &as=a|b (a captain's view)
// Captain and watch links are public: captains open them on any PC at the venue, no
// sign-in. Starting, practice drafts and resets are for admins (lib/seriesDrafts.ts).

import { SHOW_SIZE, useShowTeams } from "../lib/showTeams";
import { ask } from "../lib/confirm";
import QRCode from "qrcode";
import { Check, ChevronLeft, Copy, Crown, Eye, Link2, Loader2, Lock, Map as MapIcon, Plus, RotateCcw, Shield, Swords, Timer, Wifi, WifiOff, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { isDone, isMapDraft, nextTurn, useCmRoom, type CmEvent, type CmState, type Role } from "../lib/cm";
import { ADMIN_MAP, CIVS, civEmblem, civPicks, civPortrait, cmPreset, DRAFT_MAPS, draftMaps, mapId, presetId, SHOW_DRAFT_MAPS, type CmKind } from "../lib/cmPresets";
import { findMap, KIND_LABEL, mapIcon } from "../lib/maps";
import { sideTeam, useSeries, useTeamsOrPlaceholders, type Series, teamAt, teamSize, isShowMatch } from "../lib/series";
import { isStaff, useAuth } from "../lib/auth";
import { officialDraft, redraft, startSeriesDraft, useDraftRecord, useSeriesDrafts, type SeriesDraft } from "../lib/seriesDrafts";
import { TeamCrest } from "../lib/teamLogos";
import "../styles/theme.css";
import "./draft.css";
import { SITE_URL } from "../lib/site";

const SITE = SITE_URL;
const q = new URLSearchParams(location.search);

export function DraftPage() {
  useEffect(() => {
    const el = document.documentElement, before = el.getAttribute("data-theme");
    el.setAttribute("data-theme", "dark");
    document.title = "Captains' draft · LOS6";
    return () => { if (before) el.setAttribute("data-theme", before); else el.removeAttribute("data-theme"); };
  }, []);
  const id = q.get("d") ?? "";
  const as = q.get("as");
  const role: Role = as === "a" ? "HOST" : as === "b" ? "GUEST" : "SPEC";
  return (
    <div className="cm">
      <div className="cm-bg" aria-hidden />
      {id || q.get("demo") ? <Room id={id} want={role} /> : <Lobby />}
    </div>
  );
}

/** back: a "Back" link to the spectator view (people watching; captains stay on the draft). */
function TopBar({ children, back }: { children?: React.ReactNode; back?: boolean }) {
  return (
    <header className="cm-top">
      {back && <a href="/" className="cm-chip cm-back" title="Back to the spectator view"><ChevronLeft size={16} /> <span>Back</span></a>}
      <a href="/draft" className="cm-brand"><img src="/brand/logo-icon-96.webp" alt="" /><span><b>Captains' draft</b><em>League of Shaheens VI</em></span></a>
      <div className="cm-top-right"><a className="cm-help" href="/help/captains" target="_blank" rel="noreferrer">How the draft works</a>{children}</div>
    </header>
  );
}

// ------------------------------------------------------------------ lobby: start a draft (admins)
// Each set has one official map draft and one official civ draft. Starting one fixes that
// link for the set and puts it on the broadcast's Draft scene; it stays until an admin
// presses Reset draft. Practice drafts are test runs: they never count or reach the stream.

const draftLabel = (kind: CmKind) => (kind === "maps" ? "map draft" : "civ draft");

function Lobby() {
  const auth = useAuth();
  const isAdmin = isStaff(auth.profile);
  const series = useSeries();
  const teams = useTeamsOrPlaceholders(6);
  const show = useShowTeams();
  const showReady = show.every((t) => t.players.length === SHOW_SIZE);
  const drafts = useSeriesDrafts();
  const [kind, setKind] = useState<CmKind>("maps");
  const [pick, setPick] = useState<string | null>(null);
  const [practice, setPractice] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [made, setMade] = useState<SeriesDraft | null>(null);

  const rows = useMemo(() => {
    if (!series) return [];
    const name = (s: Series, side: "a" | "b") => teamAt(teams, sideTeam(s, side, series, teams.length))?.name ?? null;
    // the show match too (4v4: four civ picks a team), once both show teams have their four players
    return series.filter((s) => s.stage !== "show" || (isShowMatch(s) && showReady)).map((s) => ({ s, a: name(s, "a"), b: name(s, "b") }));
  }, [series, teams, showReady]);
  const open = rows.filter((r) => r.s.status !== "done");
  const sel = rows.find((r) => r.s.id === pick) ?? null;
  const ready = !!sel?.a && !!sel?.b;
  const official = sel ? officialDraft(drafts, sel.s.id, kind) : null;


  async function start() {
    if (!sel?.a || !sel.b) return;
    setBusy(true); setErr(null);
    try {
      const row = await startSeriesDraft({ seriesId: sel.s.id, code: sel.s.code, kind, bestOf: sel.s.best_of, size: teamSize(sel.s), host: sel.a, guest: sel.b, practice, by: auth.profile?.id ?? null });
      setMade(row);
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }
  async function reset() {
    if (!sel?.a || !sel.b || !official) return;
    if (!(await ask(`Reset the ${sel.s.code} ${draftLabel(kind)}?\n\nThe current draft stops counting and a fresh one replaces it. Captains still on the old links are sent to the new one, and the stream switches to it.`))) return;
    setBusy(true); setErr(null);
    try {
      const row = await redraft(official, { seriesId: sel.s.id, code: sel.s.code, kind, bestOf: sel.s.best_of, size: teamSize(sel.s), host: sel.a, guest: sel.b, by: auth.profile?.id ?? null });
      setMade(row);
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }

  if (auth.loading) return (<><TopBar /><div className="cm-wait"><Loader2 className="spin" /> Checking who you are…</div></>);
  if (!isAdmin) return (
    <>
      <TopBar />
      <main className="cm-lobby">
        <section className="cm-gate">
          <Lock size={22} />
          <b>Only admins and the broadcast crew start drafts</b>
          <p className="cm-muted center">Captains: open the link or scan the QR code the crew gives you. It drops you straight into your seat.</p>
          {auth.session ? <p className="cm-muted center">You are signed in, but not as an admin or crew member.</p>
            : <button className="cm-btn gold" onClick={auth.signIn}>Crew sign-in (Discord)</button>}
        </section>
      </main>
    </>
  );

  if (made) return (<><TopBar /><main className="cm-lobby"><Share d={made} onBack={() => setMade(null)} /></main></>);

  const done = (sid: string) => (drafts ?? []).filter((r) => r.series_id === sid && !r.practice && !r.voided_at);

  return (
    <>
      <TopBar>{presetId(kind, sel?.s.best_of, teamSize(sel?.s)) && <a className="cm-chip" href={`https://aoe2cm.net/preset/${presetId(kind, sel?.s.best_of, teamSize(sel?.s))}`} target="_blank" rel="noreferrer"><Link2 size={14} /> Preset on aoe2cm</a>}</TopBar>
      <main className="cm-lobby">
        <section className="cm-hero">
          <p className="cm-kicker">Start a draft</p>
          <h1>Two captains, one board.</h1>
          <p className="cm-lead">Pick what you are drafting and the set. Each set keeps one draft link, and the stream follows it.</p>
        </section>

        <div className="cm-kinds" role="radiogroup" aria-label="Draft type">
          <button role="radio" aria-checked={kind === "maps"} className="cm-kind orn" onClick={() => setKind("maps")}>
            <b>Map draft</b>
            <span>Once per set. Arabia is game 1, then each team bans one map and picks one (two in the Bo5 Grand Final).</span>
            <em><Shield size={13} /> 1 ban · <Crown size={13} /> 1 pick each</em>
          </button>
          <button role="radio" aria-checked={kind === "civs"} className="cm-kind orn" onClick={() => setKind("civs")}>
            <b>Civ draft</b>
            <span>Once per set. Two bans each, then a civ for every player in every game, so nobody plays the same civ twice in the set{sel ? ` (${teamSize(sel.s)} players × ${sel.s.best_of} games)` : " (3v3 Bo3: 9, Bo5 final: 15, 4v4 show match: 12)"}. No mirrors.</span>
            <em><Shield size={13} /> 2 bans · <Crown size={13} /> {sel ? civPicks(sel.s.best_of, teamSize(sel.s)) : 9} picks each</em>
          </button>
        </div>

        <h2 className="cm-h2">Which set?</h2>
        {!series ? <p className="cm-muted"><Loader2 className="spin" size={16} /> Loading the schedule…</p> : (
          <div className="cm-series">
            {open.map(({ s, a, b }) => {
              const d = done(s.id).sort((x, y) => x.kind.localeCompare(y.kind)).reverse();
              return (
                <button key={s.id} className="cm-ser" aria-pressed={pick === s.id} disabled={!a || !b} onClick={() => setPick(s.id)}>
                  <span className="cm-ser-code">{s.code}<em>Bo{s.best_of}</em></span>
                  <span className="cm-ser-teams">
                    <span className="cm-ser-team"><TeamCrest name={a} className="cm-crest" /><span>{a ?? s.seed_a ?? "TBD"}</span></span>
                    <span className="cm-ser-team"><TeamCrest name={b} className="cm-crest" /><span>{b ?? s.seed_b ?? "TBD"}</span></span>
                  </span>
                  {d.length > 0 && (
                    <span className="cm-ser-done" aria-label="Drafted">
                      {d.map((r) => <i key={r.id}><Check size={10} />{r.kind === "maps" ? "Maps" : "Civs"}</i>)}
                    </span>
                  )}
                  {s.status === "live" && <span className="cm-live">Live</span>}
                </button>
              );
            })}
            {!open.length && <p className="cm-muted">No sets left to draft.</p>}
          </div>
        )}

        <div className="cm-start">
          {sel && <p>{sel.a} drafts as <b>Team A</b> (first ban), {sel.b} as <b>Team B</b>.</p>}
          <label className="cm-practice">
            <input type="checkbox" checked={practice} onChange={(e) => setPractice(e.target.checked)} />
            <span><b>Practice draft</b> · a test run: never counts, never on stream</span>
          </label>
          {official && !practice ? (
            <div className="cm-already">
              <p><Check size={16} /> {sel!.s.code} already has its {draftLabel(kind)} ({new Date(official.created_at).toLocaleString("en-GB", { weekday: "short", hour: "numeric", minute: "2-digit" })}).</p>
              <div className="cm-link-act">
                <button className="cm-btn gold" onClick={() => setMade(official)}><Link2 size={16} /> Captain links</button>
                <a className="cm-chip" href={`/draft?d=${official.draft_id}`}><Eye size={14} /> Watch</a>
                <button className="cm-btn danger" disabled={busy} onClick={reset} aria-label="Void this draft and start it again (admins and crew)">
                  {busy ? <Loader2 className="spin" size={16} /> : <RotateCcw size={16} />} Reset draft
                </button>
              </div>
            </div>
          ) : (
            <button className="cm-btn gold big" disabled={!ready || busy} onClick={start}>
              {busy ? <Loader2 className="spin" size={18} /> : <Plus size={18} />} Start {practice ? "practice " : ""}{draftLabel(kind)}
            </button>
          )}
          {err && <p className="cm-err">{err}</p>}
        </div>

        {(drafts?.length ?? 0) > 0 && (
          <section className="cm-recent">
            <h2 className="cm-h2">Recent drafts</h2>
            {drafts!.slice(0, 12).map((r) => {
              const code = series?.find((s) => s.id === r.series_id)?.code ?? "";
              return (
                <div key={r.id} className={`cm-rec ${r.voided_at ? "voided" : ""}`}>
                  {r.kind === "maps" ? <MapIcon size={16} /> : <Swords size={16} />}
                  <span className="cm-rec-t">{code} · {draftLabel(r.kind)} · {r.host} vs {r.guest}
                    <em>{new Date(r.created_at).toLocaleString("en-GB", { weekday: "short", hour: "numeric", minute: "2-digit" })}{r.practice ? " · Practice" : r.voided_at ? " · Reset, replaced" : " · Official"}</em>
                  </span>
                  <button className="cm-chip" onClick={() => setMade(r)}><Link2 size={14} /> Links</button>
                  <a className="cm-chip" href={`/draft?d=${r.draft_id}`}><Eye size={14} /> Watch</a>
                </div>
              );
            })}
          </section>
        )}
      </main>
    </>
  );
}

function useQr(url: string) {
  const [src, setSrc] = useState("");
  useEffect(() => { QRCode.toDataURL(url, { margin: 1, width: 240, color: { dark: "#1a110b", light: "#f6ecd8" } }).then(setSrc); }, [url]);
  return src;
}

function CopyBtn({ text, label = "Copy" }: { text: string; label?: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button className="cm-chip" onClick={() => navigator.clipboard?.writeText(text).then(() => { setOk(true); setTimeout(() => setOk(false), 1500); })}>
      {ok ? <Check size={14} /> : <Copy size={14} />} {ok ? "Copied" : label}
    </button>
  );
}

function LinkCard({ tone, title, who, url }: { tone: "a" | "b" | "spec"; title: string; who: string | null; url: string }) {
  const qr = useQr(url);
  return (
    <div className={`cm-link ${tone} orn`}>
      <div className="cm-link-head">{who ? <TeamCrest name={who} className="cm-crest lg" /> : <Eye size={28} />}<span><em>{title}</em><b>{who ?? "Spectators & stream"}</b></span></div>
      {qr && <img className="cm-qr" src={qr} alt="" />}
      <code>{url.replace(/^https?:\/\//, "")}</code>
      <div className="cm-link-act"><CopyBtn text={url} /><a className="cm-chip" href={url} target="_blank" rel="noreferrer"><Link2 size={14} /> Open</a></div>
    </div>
  );
}

function Share({ d, onBack }: { d: SeriesDraft; onBack: () => void }) {
  const base = `${SITE}/draft?d=${d.draft_id}`;
  return (
    <section className="cm-share">
      <button className="cm-back" onClick={onBack}><ChevronLeft size={16} /> All sets</button>
      <p className="cm-kicker">{d.kind === "maps" ? "Map draft" : "Civ draft"}{d.practice ? " · practice" : ""}{d.voided_at ? " · reset (replaced)" : " ready"}</p>
      <h1 className="cm-vs-h">{d.host} <img className="cm-vs" src="/brand/vs.webp" alt="versus" /> {d.guest}</h1>
      <p className="cm-lead">Each captain opens their own link (or scans it). The draft starts when both press Ready. Each turn has 30 seconds, then aoe2cm picks at random.</p>
      <div className="cm-links">
        <LinkCard tone="a" title="Team A captain" who={d.host} url={`${base}&as=a`} />
        <LinkCard tone="b" title="Team B captain" who={d.guest} url={`${base}&as=b`} />
        <LinkCard tone="spec" title="Watch" who={null} url={base} />
      </div>
      <p className="cm-muted center">{d.practice ? "Practice drafts stay off the stream." : "This draft is on the stream’s Draft scene now."} Draft code <code>{d.draft_id}</code> <CopyBtn text={d.draft_id} label="Copy code" /></p>
    </section>
  );
}

// ------------------------------------------------------------------ the draft room
// Captains: a compact bar (both teams' bans and picks, clock, turn order) and the whole
// pool on one screen, sized to the window; one click locks a choice in.
// Spectators (and the stream): only what was banned and picked, big. The pool is tucked away.
// Civs show as round medallions: aoe2cm's unique-unit portrait with the civ's emblem.

type Opt = { id: string; name: string; img: string; badge?: string; sub?: string };
const mapOpt = (n: string): Opt => { const m = findMap(n); return { id: mapId(n), name: n, img: m ? mapIcon(m.slug) : "", sub: m ? KIND_LABEL[m.kind] : "" }; };
const MAP_OPTS: Opt[] = DRAFT_MAPS.map(mapOpt);
/** Every map either pool uses (the show match keeps the older one), so any draft's choices can be shown. */
const ALL_MAP_OPTS: Opt[] = [...new Set([...DRAFT_MAPS, ...SHOW_DRAFT_MAPS])].map(mapOpt);
/** The maps in this draft's own pool (the tournament's or the show match's). */
const poolOpts = (state: CmState): Opt[] => {
  const ids = (state.preset.pools?.[0]?.draftOptions as { id: string }[] | undefined)?.map((o) => o.id);
  return ids?.length ? ALL_MAP_OPTS.filter((o) => ids.includes(o.id)) : MAP_OPTS;
};
const CIV_OPTS: Opt[] = CIVS.map((c) => ({ id: c, name: c, img: civPortrait(c), badge: civEmblem(c) }));
const optOf = (isMaps: boolean, id: string): Opt =>
  (isMaps ? ALL_MAP_OPTS : CIV_OPTS).find((o) => o.id === id) ?? { id, name: id, img: isMaps ? "" : civPortrait(id), badge: isMaps ? undefined : civEmblem(id) };

/** "Karachi Kings" → "Karachi Kings'", "Lahore" → "Lahore's". */
const poss = (n: string) => (/s$/i.test(n) ? `${n}'` : `${n}'s`);
const sideOf = (p: string) => (p === "HOST" ? "a" : "b");
const verb = (a?: string) => ((a ?? "").toLowerCase() === "ban" ? "ban" : "pick");

/** A round medallion for a civ or map. */
function Medal({ o, isMaps, kind, label = true, random }: { o: Opt | null; isMaps: boolean; kind?: "ban" | "pick"; label?: boolean; random?: boolean }) {
  return (
    <span className={`md ${isMaps ? "map" : "civ"} ${kind ?? ""} ${o ? "md-full" : "md-empty"}`} title={o ? `${kind === "ban" ? "Banned: " : ""}${o.name}` : undefined}>
      <span className="md-disc">
        {o ? <img className="md-img" src={o.img} alt="" /> : kind === "ban" ? <Shield className="md-q" /> : <Crown className="md-q" />}
        {o?.badge && <img className="md-badge" src={o.badge} alt="" />}
        {kind === "ban" && o && <img className="md-seal" src="/brand/seal-oxblood.webp" alt="" />}
      </span>
      {label && <span className="md-name">{o ? o.name : kind === "ban" ? "Ban" : "Pick"}{random && o ? <i> · random</i> : null}</span>}
    </span>
  );
}

/** ?demo: a made-up draft at a fixed moment, to preview the screens without aoe2cm. */
function demoState(): CmState | null {
  const kind = q.get("demo");
  if (kind !== "civs" && kind !== "maps") return null;
  const bo = Number(q.get("bo")) || 3, size = Number(q.get("size")) || 3;
  const preset = { ...cmPreset(kind, bo, size), name: `LOS6 M1 · ${kind === "maps" ? "Map" : "Civ"} draft · demo` } as unknown as CmState["preset"];
  const pool = kind === "maps" ? draftMaps(size).map(mapId) : [...CIVS].sort((x, y) => ((x.length * 7 + x.charCodeAt(1)) % 13) - ((y.length * 7 + y.charCodeAt(1)) % 13));
  const step = Math.min(preset.turns.length, Math.max(0, Number(q.get("step") ?? 5)));
  const events: CmEvent[] = preset.turns.slice(0, step).map((t, i) => ({ player: t.player, executingPlayer: t.player, actionType: t.action.toLowerCase(), chosenOptionId: pool[i], isRandomlyChosen: i === 7 }));
  return { nameHost: "Lahore Samurai", nameGuest: "Peshawar Huskarls", hostConnected: true, guestConnected: true, hostReady: true, guestReady: true, events, preset };
}

function Room({ id, want }: { id: string; want: Role }) {
  const demo = useMemo(demoState, []);
  const room = useCmRoom(demo ? "" : id, want);
  const state = demo ?? room.state;
  const me: Role = demo ? want : room.me;
  const clock = demo ? 21 : room.clock;
  const conn = demo ? "live" : room.conn;
  const auth = useAuth();
  const isAdmin = isStaff(auth.profile);
  const teams = useTeamsOrPlaceholders(6);
  const [sending, setSending] = useState<string | null>(null); // option being locked in
  const [showPool, setShowPool] = useState(false);
  const rec = useDraftRecord(id);

  const isMaps = isMapDraft(state);
  const turn = nextTurn(state);
  const done = isDone(state);
  const started = !!state && state.hostReady && state.guestReady;
  const captain = me !== "SPEC";
  const myTurn = !!turn && started && captain && turn.executingPlayer === me;
  const showTeams = useShowTeams();
  const color = (name?: string) => [...teams, ...showTeams].find((t) => t.name === name)?.color;

  if (!state) return (<><TopBar /><div className="cm-wait">{conn === "lost" ? <><WifiOff /> Can't reach aoe2cm.net. Retrying…</> : <><Loader2 className="spin" /> Joining the draft…</>}</div></>);

  const taken = new Map<string, CmEvent>();
  state.events.forEach((e) => e.chosenOptionId && taken.set(e.chosenOptionId, e));
  const names = { a: state.nameHost, b: state.nameGuest };
  const whoTurn = turn ? names[sideOf(turn.player)] : "";
  const as = want === "HOST" ? "&as=a" : want === "GUEST" ? "&as=b" : "";
  const missing = (["a", "b"] as const).filter((s) => !(s === "a" ? state.hostReady : state.guestReady));

  /** One click locks the option in: no confirm step. */
  async function choose(optionId: string) {
    if (sending) return;
    setSending(optionId);
    await room.act(optionId);
    setSending(null);
  }

  const status = done ? <span className="dr-status done"><Check size={16} /> Draft complete</span>
    : !started ? <span className="dr-status">{state.events.length ? "Paused" : "Starting"}: waiting for {missing.map((s) => names[s]).join(" and ")}</span>
    : myTurn ? <span className="dr-status mine">Your turn: <b>{verb(turn!.action)}</b> a {isMaps ? "map" : "civ"}</span>
    : <span className="dr-status"><b>{whoTurn}</b> {verb(turn!.action) === "ban" ? "is banning" : "is picking"}</span>;
  const thing = isMaps ? "map" : "civ";
  // a captain's own count: "pick 4 of 9"
  const mine = (k: "ban" | "pick") => {
    const all = state.preset.turns.map((t, i) => ({ t, i })).filter(({ t }) => t.player === me && verb(t.action) === k);
    return { n: all.filter(({ i }) => i < state.events.length).length + 1, of: all.length };
  };
  const myNext = captain && turn ? state.preset.turns.findIndex((t, i) => i >= state.events.length && t.player === me) : -1;

  return (
    <div className={`dr ${captain && !done ? "captain" : "watch"} ${isMaps ? "maps" : "civs"}`}>
      <TopBar back={!captain}>
        <span className={`cm-conn ${conn}`}>{conn === "live" || conn === "final" ? <Wifi size={14} /> : <WifiOff size={14} />}{conn === "live" ? "Live" : conn === "final" ? "Final" : conn === "lost" ? "Reconnecting" : "Connecting"}</span>
        {captain ? <span className={`cm-chip you ${sideOf(me)}`}><Crown size={14} /> {me === "HOST" ? names.a : names.b} captain</span> : <span className="cm-chip"><Eye size={14} /> Watching</span>}
      </TopBar>

      {rec?.voided_at && (
        <div className="cm-reset" role="alert">
          <RotateCcw size={18} />
          <span><b>The organisers reset this draft.</b> It no longer counts.</span>
          {rec.replaced_by && <a className="cm-btn gold" href={`/draft?d=${rec.replaced_by}${as}`}>Go to the new draft</a>}
        </div>
      )}

      <section className="dr-bar">
        <TeamPanel side="a" name={names.a} color={color(names.a)} state={state} isMaps={isMaps} active={!!turn && started && sideOf(turn.player) === "a"} compact={captain && !done} />
        <div className="dr-mid">
          {!(captain && !done) && <img className="dr-vs" src="/brand/vs.webp" alt="versus" />}
          <span className="dr-title">{state.preset.name.replace(/^LOS6 /, "").split(" · ").slice(0, 2).join(" · ")}{rec?.practice && <span className="cm-practice-tag">Practice</span>}</span>
          {started && !done && <Clock value={clock} />}
          {!(captain && !done) && status}
          <Steps state={state} names={names} me={captain ? me : null} />
        </div>
        <TeamPanel side="b" name={names.b} color={color(names.b)} state={state} isMaps={isMaps} active={!!turn && started && sideOf(turn.player) === "b"} compact={captain && !done} />
      </section>

      {room.seatTaken && <p className="cm-err center">That captain's seat is already open on another device. You're watching instead.</p>}
      {room.error && <p className="cm-err center" onClick={room.clearError}>{room.error} <X size={14} /></p>}
      {!captain && !started && !done && isAdmin && missing.length > 0 && (
        <div className="dr-sitin">
          <span>{state.events.length ? "The draft is paused because a captain left." : "Waiting for the captains."} You can sit in: the draft then runs on, and a turn nobody takes is picked at random after 30 seconds.</span>
          {missing.map((s) => <a key={s} className="cm-btn ghost" href={`/draft?d=${id}&as=${s}`}>Sit in for {names[s]}</a>)}
        </div>
      )}

      {captain && !done && (
        <div className={`dr-turn ${!started ? "wait" : myTurn ? `mine ${verb(turn!.action)}` : "theirs"}`} role="status" aria-live="polite">
          {!started ? <><b>Not started yet</b><span>Waiting for {missing.map((s) => names[s]).join(" and ")} to join. It starts by itself.</span></>
            : myTurn && verb(turn!.action) === "ban" ? <><b>Your turn: BAN a {thing}</b><span>Ban {mine("ban").n} of {mine("ban").of}. A banned {thing} is gone for both teams. Click one below.</span></>
            : myTurn ? <><b>Your turn: PICK a {thing}</b><span>{isMaps ? `Pick ${mine("pick").n} of ${mine("pick").of}: your team's map for a game.` : `Pick ${mine("pick").n} of ${mine("pick").of} for your team: a civ for each player in each game. A taken civ is gone for the other team.`} Click one below.</span></>
            : <><b>Wait: {whoTurn} {verb(turn!.action) === "ban" ? "is banning" : "is picking"} a {thing}</b><span>{myNext < 0 ? "You have no turns left." : myNext === state.events.length + 1 ? `You're next: ${verb(state.preset.turns[myNext].action)}.` : `Your next turn (${verb(state.preset.turns[myNext].action)}) is in ${myNext - state.events.length} turns.`}</span></>}
        </div>
      )}

      {captain && !done ? (
        <section className={`dr-pool ${myTurn ? `armed act-${verb(turn!.action)}` : ""}`} aria-label={isMaps ? "Maps" : "Civilisations"}>
          {isMaps && (
            <div className="dr-opt admin" aria-disabled>
              <Medal o={{ id: "arabia", name: ADMIN_MAP, img: mapIcon("arabia") }} isMaps label={false} />
              <b>{ADMIN_MAP}</b><em><Lock size={11} /> Game 1 · admin</em>
            </div>
          )}
          {(isMaps ? poolOpts(state) : CIV_OPTS).map((o) => {
            const t = taken.get(o.id);
            return (
              <button key={o.id} className={`dr-opt ${t ? `${verb(t.actionType)} ${sideOf(t.player)}` : ""} ${sending === o.id ? "sending" : ""}`}
                disabled={!!t || !myTurn || !!sending} onClick={() => choose(o.id)}
                aria-label={t ? `${o.name}: ${verb(t.actionType) === "ban" ? "banned" : "picked"} by ${names[sideOf(t.player)]}` : myTurn ? `${verb(turn!.action) === "ban" ? "Ban" : "Pick"} ${o.name}` : o.name}>
                <Medal o={o} isMaps={isMaps} kind={t ? verb(t.actionType) : undefined} label={false} />
                <b>{o.name}</b>
                {o.sub && <em>{o.sub}</em>}
                {myTurn && !t && <span className="dr-opt-act">{verb(turn!.action) === "ban" ? "Ban" : "Pick"}</span>}
                {sending === o.id && <Loader2 className="spin dr-spin" size={16} />}
              </button>
            );
          })}
        </section>
      ) : (
        <Stage state={state} isMaps={isMaps} color={color} done={done} active={turn && started && !done ? sideOf(turn.player) : null} />
      )}

      {!captain && !done && (
        <div className="dr-poolwrap">
          <button className="cm-chip" aria-expanded={showPool} onClick={() => setShowPool(!showPool)}>{showPool ? "Hide" : "Show"} what's still available</button>
          {showPool && (
            <div className="dr-mini">
              {(isMaps ? poolOpts(state) : CIV_OPTS).filter((o) => !taken.has(o.id)).map((o) => <Medal key={o.id} o={o} isMaps={isMaps} />)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Clock({ value }: { value: number | null }) {
  const v = value ?? 30;
  return (
    <div className={`cm-clock ${v <= 10 ? "low" : ""}`} style={{ "--p": `${(v / 30) * 100}%` } as React.CSSProperties} aria-label={`${v} seconds left`}>
      <Timer size={13} /><b>{value ?? "–"}</b>
    </div>
  );
}

/** The turn order in words: this turn and the next two ("Lahore Samurai · Ban"), and how far along. */
function Steps({ state, names, me }: { state: CmState; names: { a: string; b: string }; me: Role | null }) {
  const at = state.events.length, all = state.preset.turns;
  if (at >= all.length) return <p className="dr-steps-n">All {all.length} turns done</p>;
  const next = all.slice(at, at + 3);
  return (
    <div className="dr-steps">
      <p className="dr-steps-n">Turn {at + 1} of {all.length}</p>
      <ol aria-label="Next turns">
        {next.map((t, k) => (
          <li key={t.id} className={`${sideOf(t.player)} ${verb(t.action)}${k === 0 ? " now" : ""}`}>
            <em>{k === 0 ? "Now" : k === 1 ? "Next" : "Then"}</em>
            <span className="dr-steps-who">{me === t.player ? "You" : names[sideOf(t.player)]}</span>
            <b>{verb(t.action) === "ban" ? "Ban" : "Pick"}</b>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** A team's header: crest, name, captain status, and its ban and pick slots. */
function TeamPanel({ side, name, color, state, isMaps, active, compact }: { side: "a" | "b"; name: string; color?: string; state: CmState; isMaps: boolean; active: boolean; compact: boolean }) {
  const player = side === "a" ? "HOST" : "GUEST";
  const slots = state.preset.turns.map((t, i) => ({ t, e: state.events[i] })).filter(({ t }) => t.player === player);
  const ready = side === "a" ? state.hostReady : state.guestReady;
  const online = side === "a" ? state.hostConnected : state.guestConnected;
  const row = (k: "ban" | "pick") => slots.filter(({ t }) => verb(t.action) === k).map(({ e }, i) => (
    <Medal key={k + i} o={e?.chosenOptionId ? optOf(isMaps, e.chosenOptionId) : null} isMaps={isMaps} kind={k} label={!compact || !!e} random={e?.isRandomlyChosen} />
  ));
  const count = (k: "ban" | "pick") => { const l = slots.filter(({ t }) => verb(t.action) === k); return `${l.filter(({ e }) => e).length}/${l.length}`; };
  const nPicks = slots.filter(({ t }) => verb(t.action) === "pick").length;
  return (
    <div className={`dr-team orn ${side} ${active ? "active" : ""} ${compact ? "compact" : ""} ${nPicks > 6 ? "many" : ""}`} style={color ? ({ "--team": color } as React.CSSProperties) : undefined}>
      <div className="dr-team-head">
        <TeamCrest name={name} className="dr-crest" />
        <div><em>Team {side.toUpperCase()}</em><b>{name}</b><span className={`cm-dot ${ready ? "ready" : online ? "on" : ""}`}>{ready ? "Captain ready" : online ? "Captain joining" : "Captain not here"}</span></div>
      </div>
      <div className="dr-slots">
        <div className="dr-slot-row bans"><span className="dr-slot-l">Bans <i>{count("ban")}</i></span><span className="dr-slot-list">{row("ban")}</span></div>
        <div className="dr-slot-row picks"><span className="dr-slot-l">Picks <i>{count("pick")}</i></span><span className="dr-slot-list">{row("pick")}</span></div>
      </div>
    </div>
  );
}

/** What spectators (and everyone, once done) see: the picks big, the bans below. */
function Stage({ state, isMaps, color, done, active }: { state: CmState; isMaps: boolean; color: (n?: string) => string | undefined; done: boolean; active: "a" | "b" | null }) {
  const names = { HOST: state.nameHost, GUEST: state.nameGuest } as Record<string, string>;
  const evs = state.events.filter((e) => e.chosenOptionId && (e.player === "HOST" || e.player === "GUEST"));
  if (isMaps) {
    const picks = evs.filter((e) => verb(e.actionType) === "pick");
    const bans = evs.filter((e) => verb(e.actionType) === "ban");
    const slots = state.preset.turns.filter((t) => t.player !== "NONE" && verb(t.action) === "pick").length; // 2 in a Bo3, 4 in the Bo5 final
    return (
      <section className="dr-stage maps">
        <div className={`dr-maps n${slots + 1}`}>
          <div className="dr-mapcard admin orn"><em>Game 1</em><Medal o={{ id: "arabia", name: ADMIN_MAP, img: mapIcon("arabia") }} isMaps label={false} /><b>{ADMIN_MAP}</b><span>Admin map</span></div>
          {Array.from({ length: slots }, (_, i) => i).map((i) => {
            const e = picks[i];
            return (
              <div key={i} className={`dr-mapcard ${e ? sideOf(e.player) : "empty"}`}>
                <em>{done ? `Games 2–${slots + 1}` : "Pick"}</em>
                <Medal o={e ? optOf(true, e.chosenOptionId!) : null} isMaps kind="pick" label={false} />
                <b>{e ? optOf(true, e.chosenOptionId!).name : " "}</b>
                <span>{e ? `${poss(names[e.player])} pick` : "Still to pick"}</span>
              </div>
            );
          })}
        </div>
        {bans.length > 0 && <div className="dr-banline"><span>Banned</span>{bans.map((e) => <span key={e.chosenOptionId} className={`dr-banchip ${sideOf(e.player)}`}><Medal o={optOf(true, e.chosenOptionId!)} isMaps kind="ban" label={false} />{optOf(true, e.chosenOptionId!).name}<i>by {names[e.player]}</i></span>)}</div>}
      </section>
    );
  }
  return (
    <section className="dr-stage civs">
      {(["HOST", "GUEST"] as const).map((p) => {
        const side = sideOf(p);
        const slots = state.preset.turns.map((t, i) => ({ t, e: state.events[i] })).filter(({ t }) => t.player === p);
        const picks = slots.filter(({ t }) => verb(t.action) === "pick");
        return (
          <div key={p} className={`dr-col orn ${side} ${active === side ? "active" : ""} ${picks.length > 9 ? "lots" : picks.length > 4 ? "many" : ""}`} style={color(names[p]) ? ({ "--team": color(names[p]) } as React.CSSProperties) : undefined}>
            <div className="dr-col-head"><span>{names[p]}</span><b>Picks <i>{picks.filter(({ e }) => e).length}/{picks.length}</i></b></div>
            <div className="dr-col-picks">{picks.map(({ e }, i) => <Medal key={i} o={e?.chosenOptionId ? optOf(false, e.chosenOptionId) : null} isMaps={false} kind="pick" random={e?.isRandomlyChosen} />)}</div>
            <div className="dr-col-bans"><span className="dr-bans-l">Bans</span>{slots.filter(({ t }) => verb(t.action) === "ban").map(({ e }, i) => <Medal key={i} o={e?.chosenOptionId ? optOf(false, e.chosenOptionId) : null} isMaps={false} kind="ban" />)}</div>
          </div>
        );
      })}
    </section>
  );
}
