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
import { Check, ChevronLeft, Copy, Crown, Dices, Eye, Link2, Loader2, Lock, Map as MapIcon, Plus, RotateCcw, Shield, Swords, Timer, Wifi, WifiOff, X } from "lucide-react";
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
// aoe2cm's layout in LOS6 colours, the same for captains and spectators: the title, every turn
// in a row, the two captains facing each other with their picks and bans as square tiles, a line
// saying whose turn it is (with the clock), then the pool as a box of tiles. For captains it fits
// one screen, sized to the window; one click locks a choice in.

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

const sideOf = (p: string) => (p === "HOST" ? "a" : "b");
const verb = (a?: string) => ((a ?? "").toLowerCase() === "ban" ? "ban" : "pick");

/** A long name (Burgundians, Lithuanians) is set a little smaller so it fits on its tile instead of being cut. */
const fitName = (name: string) => (name.length > 8 ? { fontSize: `${Math.max(0.8, 8.5 / name.length).toFixed(2)}em` } : undefined);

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
  const rec = useDraftRecord(id);
  const allSeries = useSeries() ?? [];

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

  const thing = isMaps ? "map" : "civ";
  // a captain's own count: "pick 4 of 9"
  const mine = (k: "ban" | "pick") => {
    const all = state.preset.turns.map((t, i) => ({ t, i })).filter(({ t }) => t.player === me && verb(t.action) === k);
    return { n: all.filter(({ i }) => i < state.events.length).length + 1, of: all.length };
  };
  const myNext = captain && turn ? state.preset.turns.findIndex((t, i) => i >= state.events.length && t.player === me) : -1;
  const active = turn && started && !done ? sideOf(turn.player) : null;
  const act = turn ? verb(turn.action) : "pick";
  const title = state.preset.name.replace(/^LOS6 /, "").split(" · ").slice(0, 2).join(" · ");

  // the line under the captains (aoe2cm's message): whose turn it is and what a click does
  const msg = done
    ? { tone: "done", big: "Draft complete", small: isMaps ? `Game 1 is ${ADMIN_MAP}. The loser of each game picks the next map from the picks above.` : "The civs above are locked in for this set." }
    : !started
      ? { tone: "wait", big: state.events.length ? "Paused" : "Waiting for the captains", small: `Waiting for ${missing.map((s) => names[s]).join(" and ")}. It starts by itself.` }
      : myTurn
        ? { tone: `mine ${act}`, big: `Your turn: ${act.toUpperCase()} a ${thing}`, small: act === "ban" ? `Ban ${mine("ban").n} of ${mine("ban").of}. A banned ${thing} is gone for both teams.` : isMaps ? `Pick ${mine("pick").n} of ${mine("pick").of}: your team's map for a game.` : `Pick ${mine("pick").n} of ${mine("pick").of}: a civ for one of your players. A taken civ is gone for the other team.` }
        : { tone: "theirs", big: `${whoTurn} ${act === "ban" ? "is banning" : "is picking"} a ${thing}`, small: !captain ? "" : myNext < 0 ? "You have no turns left." : myNext === state.events.length + 1 ? `You're next: ${verb(state.preset.turns[myNext].action)}.` : `Your next turn (${verb(state.preset.turns[myNext].action)}) is in ${myNext - state.events.length} turns.` };

  return (
    <div className={`rm ${captain && !done ? "captain" : "watch"} ${isMaps ? "maps" : "civs"}`}>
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

      <header className="rm-head">
        <h1 className="rm-title">
          <span>{title}{rec?.practice && <span className="cm-practice-tag">Practice</span>}</span>
          <small><b style={{ color: color(names.a) }}>{names.a}</b> <i>vs</i> <b style={{ color: color(names.b) }}>{names.b}</b></small>
        </h1>
        <Timeline state={state} names={names} me={captain ? me : null} />
      </header>

      <section className="rm-panels">
        <Captain side="a" name={names.a} color={color(names.a)} state={state} isMaps={isMaps} active={active === "a"} you={captain && me === "HOST"} />
        <Captain side="b" name={names.b} color={color(names.b)} state={state} isMaps={isMaps} active={active === "b"} you={captain && me === "GUEST"} />
      </section>

      <div className={`rm-msg ${msg.tone}`} role="status" aria-live="polite">
        {started && !done && <Clock value={clock} />}
        <div><b>{msg.tone === "done" && <Check size={20} />} {msg.big}</b>{msg.small && <span>{msg.small}</span>}</div>
      </div>

      {room.seatTaken && <p className="cm-err center">That captain's seat is already open on another device. You're watching instead.</p>}
      {room.error && <p className="cm-err center" onClick={room.clearError}>{room.error} <X size={14} /></p>}
      {!captain && !started && !done && isAdmin && missing.length > 0 && (
        <div className="rm-sitin">
          <span>{state.events.length ? "The draft is paused because a captain left." : "Waiting for the captains."} You can sit in: the draft then runs on, and a turn nobody takes is picked at random after 30 seconds.</span>
          {missing.map((s) => <a key={s} className="cm-btn ghost" href={`/draft?d=${id}&as=${s}`}>Sit in for {names[s]}</a>)}
        </div>
      )}

      <section className={`rm-pool${myTurn ? ` armed act-${act}` : ""}`} aria-label={isMaps ? "Maps" : "Civilisations"}>
        <div className="rm-grid">
          {isMaps && (
            <span className="rm-opt admin" aria-disabled title={`${ADMIN_MAP}: game 1, chosen by the admins`}>
              <Tile o={{ id: "arabia", name: ADMIN_MAP, img: mapIcon("arabia"), sub: "Game 1" }} isMaps />
              <Lock className="rm-lock" size={14} />
            </span>
          )}
          {(isMaps ? poolOpts(state) : CIV_OPTS).map((o) => {
            const t = taken.get(o.id);
            return (
              <button key={o.id} className={`rm-opt${t ? ` taken ${verb(t.actionType)} ${sideOf(t.player)}` : ""}${sending === o.id ? " sending" : ""}`}
                disabled={!!t || !myTurn || !!sending} onClick={() => choose(o.id)}
                aria-label={t ? `${o.name}: ${verb(t.actionType) === "ban" ? "banned" : "picked"} by ${names[sideOf(t.player)]}` : myTurn ? `${act === "ban" ? "Ban" : "Pick"} ${o.name}` : o.name}>
                <Tile o={o} isMaps={isMaps} kind={t ? verb(t.actionType) : undefined} />
                {myTurn && !t && <span className="rm-act">{act === "ban" ? "Ban" : "Pick"}</span>}
                {sending === o.id && <Loader2 className="spin rm-spin" size={22} />}
              </button>
            );
          })}
        </div>
      </section>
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

/** "Lahore Samurai" → "LS": the team on each turn chip */
const abbr = (name: string) => name.split(/\s+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 3).toUpperCase();

/** Every turn in a row, like aoe2cm's: who (team or "You") and ban or pick; done, now, still to come. */
function Timeline({ state, names, me }: { state: CmState; names: { a: string; b: string }; me: Role | null }) {
  const at = state.events.length, all = state.preset.turns;
  return (
    <ol className={`rm-line${all.length > 24 ? " long" : ""}`} aria-label={at >= all.length ? `All ${all.length} turns done` : `Turn ${at + 1} of ${all.length}`}>
      <li className="rm-end">Start</li>
      {all.map((t, i) => {
        const side = t.player === "HOST" ? "a" : t.player === "GUEST" ? "b" : "n";
        const v = verb(t.action);
        const who = side === "n" ? "Admin" : names[side];
        return (
          <li key={i} className={`rm-step ${side} ${v}${i < at ? " done" : i === at ? " now" : ""}`} title={`Turn ${i + 1}: ${who} ${v === "ban" ? "bans" : "picks"}`}>
            <b>{me && t.player === me ? "You" : side === "n" ? "–" : abbr(who)}</b><span>{v === "ban" ? "Ban" : "Pick"}</span>
          </li>
        );
      })}
      <li className="rm-end">End</li>
    </ol>
  );
}

/** A square portrait (civ) or map tile with its name across the bottom, like aoe2cm's; gold edge for a pick, red for a ban. */
function Tile({ o, isMaps, kind, random, next }: { o: Opt | null; isMaps: boolean; kind?: "ban" | "pick"; random?: boolean; next?: boolean }) {
  return (
    <span className={`tl ${isMaps ? "map" : "civ"} ${kind ?? ""} ${o ? "tl-full" : "tl-empty"}${next ? " next" : ""}`} title={o ? `${kind === "ban" ? "Banned: " : ""}${o.name}${random ? " (random)" : ""}` : undefined}>
      {o ? <img className="tl-img" src={o.img} alt="" loading="lazy" /> : kind === "ban" ? <Shield className="tl-q" /> : <Crown className="tl-q" />}
      {o?.sub && <i className="tl-sub">{o.sub}</i>}
      {random && o && <Dices className="tl-rand" aria-label="random" />}
      {o && <span className="tl-name"><span style={fitName(o.name)}>{o.name}</span></span>}
    </span>
  );
}

/** One captain's side: status, team name, then its picks and bans as tiles (empty slots dashed, the one on turn glowing). */
function Captain({ side, name, color, state, isMaps, active, you }: { side: "a" | "b"; name: string; color?: string; state: CmState; isMaps: boolean; active: boolean; you: boolean }) {
  const player = side === "a" ? "HOST" : "GUEST";
  const at = state.events.length;
  const slots = state.preset.turns.map((t, i) => ({ t, i, e: state.events[i] })).filter(({ t }) => t.player === player);
  const ready = side === "a" ? state.hostReady : state.guestReady;
  const online = side === "a" ? state.hostConnected : state.guestConnected;
  const of = (k: "ban" | "pick") => slots.filter(({ t }) => verb(t.action) === k);
  const row = (k: "ban" | "pick") => of(k).map(({ e, i }) => (
    <Tile key={i} o={e?.chosenOptionId ? optOf(isMaps, e.chosenOptionId) : null} isMaps={isMaps} kind={k} random={e?.isRandomlyChosen} next={active && i === at} />
  ));
  const count = (k: "ban" | "pick") => `${of(k).filter(({ e }) => e).length}/${of(k).length}`;
  // picks in one row (two once there are more than 9, the Bo5 final), sized to the panel and the screen height
  const nPicks = of("pick").length, per = Math.max(1, nPicks > 9 ? Math.ceil(nPicks / 2) : nPicks);
  return (
    <div className={`rm-cap orn ${side}${active ? " active" : ""}`} style={{ ...(color ? { "--team": color } : {}), "--per": per } as React.CSSProperties}>
      <div className="rm-cap-in">
      <p className="rm-cap-who"><i className={`rm-dot${ready ? " ready" : online ? " on" : ""}`} />{side === "a" ? "Host" : "Guest"}<span> captain · {ready ? "ready" : online ? "joining" : "not here"}</span>{you ? " · you" : ""}</p>
      <h2 className="rm-cap-name"><TeamCrest name={name} className="rm-crest" /><span>{name}</span></h2>
      <p className="rm-lbl">Picks <i>{count("pick")}</i></p>
      <div className="rm-tiles picks">{row("pick")}</div>
      {of("ban").length > 0 && <><p className="rm-lbl">Bans <i>{count("ban")}</i></p><div className="rm-tiles bans">{row("ban")}</div></>}
      </div>
    </div>
  );
}
