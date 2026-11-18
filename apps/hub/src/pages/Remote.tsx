// /remote: the phone replay remote. Big buttons for whoever runs replays from the venue floor:
// save the last 10/20/30 s, replay them (optionally at half speed), replay a game's last clip,
// stop, and star the latest clips for the reel. The phone never talks to OBS: it writes a
// command (lib/remote.ts) and the dashboard connected to OBS runs it. Crew sign-in needed.

import { Film, Gauge, Loader2, Mic, MicOff, Play, Repeat, Square, Star, Undo2, Wifi, WifiOff, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { displayName, isCaster, isStaff, supabase, useAuth } from "../lib/auth";
import { pickTarget, PRESENCE, STALE_MS, type Listener, type RemoteCmd, type RemoteRow } from "../lib/remote";
import "../styles/theme.css";
import "./remote.css";
import { useHubState } from "../lib/state";
import { useOnCastingDesk } from "../lib/casting";
import { featureOn } from "../lib/features";
import { NetBanner } from "../components/NetBanner";

type Clip = { id: string; label: string | null; created_at: string; starred: boolean; game: number | null };
type Done = { text: string; ok: boolean | null; undo?: () => Promise<void> };
const LENGTHS = [10, 20, 30];

export function RemotePage() {
  const auth = useAuth();
  const [listeners, setListeners] = useState<Listener[]>([]);
  // which OBS this phone sends to (kept on the phone; the default is the one that's streaming)
  const [chosen, setChosen] = useState<string | null>(() => { try { return localStorage.getItem("los6.remoteTarget"); } catch { return null; } });
  const choose = (id: string) => { setChosen(id); try { localStorage.setItem("los6.remoteTarget", id); } catch {} };
  const [slow, setSlow] = useState(false);
  const [sending, setSending] = useState<string | null>(null);
  const [last, setLast] = useState<Done | null>(null);
  const [clips, setClips] = useState<Clip[]>([]);
  const signedIn = !!auth.session;
  // the casting manager and everyone on the casting desk (the casters) may use the remote;
  // the clip list (starring for the reel) stays with the crew
  const onDesk = useOnCastingDesk(auth.profile?.id);
  const crew = isCaster(auth.profile) || onDesk;
  const staff = isStaff(auth.profile);
  const { state } = useHubState();

  useEffect(() => { document.title = "LOS6 · Replay remote"; }, []);

  // which dashboard (with OBS) is listening
  useEffect(() => {
    if (!crew) return;
    const ch = supabase.channel(PRESENCE);
    const sync = () => setListeners(Object.values(ch.presenceState()).flat().filter((p) => typeof (p as Partial<Listener>).obsId === "string") as unknown as Listener[]);
    ch.on("presence", { event: "sync" }, sync).on("presence", { event: "join" }, sync).on("presence", { event: "leave" }, sync).subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [crew]);

  // the latest clips, live
  useEffect(() => {
    if (!staff) return;
    let alive = true;
    const load = () => supabase.from("highlights").select("id,label,created_at,starred,game").order("created_at", { ascending: false }).limit(6)
      .then(({ data }) => { if (alive && data) setClips(data as Clip[]); });
    load();
    const ch = supabase.channel("remote-hl-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "*", schema: "public", table: "highlights" }, load).subscribe((s) => s === "SUBSCRIBED" && load());
    return () => { alive = false; supabase.removeChannel(ch); };
  }, [staff]);

  /** Sends a command and waits (up to 20 s) for the dashboard's answer. */
  const send = async (cmd: RemoteCmd, args: Record<string, unknown>, key: string) => {
    setSending(key);
    setLast(null);
    if (!target) { setSending(null); return setLast({ text: "Pick which OBS to send to first (above).", ok: false }); }
    const { data, error } = await supabase.from("remote_commands").insert({ cmd, args: { ...args, target } }).select().single();
    if (error) { setSending(null); return setLast({ text: error.message, ok: false }); }
    const id = (data as RemoteRow).id;
    const row = await new Promise<RemoteRow | null>((resolve) => {
      const ch = supabase.channel("remote-cmd-" + id)
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "remote_commands", filter: `id=eq.${id}` }, (m) => {
          const r = m.new as RemoteRow;
          if (r.done_at) { cleanup(); resolve(r); }
        }).subscribe();
      const t = setTimeout(() => { cleanup(); resolve(null); }, STALE_MS);
      const cleanup = () => { clearTimeout(t); supabase.removeChannel(ch); };
    });
    setSending(null);
    if (!row) return setLast({ text: `No dashboard on ${targetName} answered. Is its dashboard open and connected to OBS?`, ok: false });
    const clipId = row.args?.clipId as string | undefined;
    setLast({
      text: row.result ?? (row.ok ? "Done." : "Failed."), ok: row.ok,
      // a saved clip can be taken off the list again (the file stays on the OBS PC)
      undo: row.ok && clipId && cmd === "clip" ? async () => {
        const { error } = await supabase.from("highlights").delete().eq("id", clipId);
        setLast({ text: error ? error.message : "Clip removed from the list.", ok: !error });
      } : undefined,
    });
  };

  const star = async (c: Clip) => {
    const to = !c.starred;
    setClips((l) => l.map((x) => (x.id === c.id ? { ...x, starred: to } : x)));
    const { error } = await supabase.from("highlights").update({ starred: to }).eq("id", c.id);
    if (error) return setLast({ text: error.message, ok: false });
    setLast({
      text: `${to ? "Starred" : "Unstarred"} “${c.label || "Highlight"}”${to ? " for the reel" : ""}.`, ok: true,
      undo: async () => {
        await supabase.from("highlights").update({ starred: !to }).eq("id", c.id);
        setClips((l) => l.map((x) => (x.id === c.id ? { ...x, starred: !to } : x)));
        setLast({ text: "Undone.", ok: true });
      },
    });
  };

  if (auth.loading) return <main className="rmt"><p className="rmt-note"><Loader2 className="spin" size={18} /> Loading…</p></main>;
  if (!signedIn || !crew) {
    return (
      <main className="rmt rmt-gate">
        <h1><Film size={22} /> Replay remote</h1>
        <p className="rmt-note">{signedIn ? `Signed in as ${displayName(auth.profile)}, but the replay remote is for the crew, the casting manager and the casters.` : "For the LOS6 crew and casters: sign in with Discord to run replays and mute the casters from your phone."}</p>
        {!signedIn && <button className="rmt-btn rmt-primary" onClick={auth.signIn}>Sign in with Discord</button>}
        {auth.error && <p className="rmt-err">{auth.error}</p>}
      </main>
    );
  }

  if (!featureOn(state, "remote")) {
    return (
      <main className="rmt rmt-gate">
        <h1><Film size={22} /> Replay remote</h1>
        <p className="rmt-note">The phone remote is switched off for this event (Settings → Features on the dashboard).</p>
      </main>
    );
  }
  const busy = sending !== null;
  const online = listeners.length > 0;
  // one entry per OBS (several dashboards can sit on the same one)
  const targets = [...new Map(listeners.map((l) => [l.obsId, l])).values()].map((l) => ({
    ...l, streaming: listeners.some((x) => x.obsId === l.obsId && x.streaming), who: [...new Set(listeners.filter((x) => x.obsId === l.obsId).map((x) => x.who))].join(", "),
  })).sort((a, b) => Number(b.streaming) - Number(a.streaming) || a.obsName.localeCompare(b.obsName));
  const target = pickTarget(listeners, chosen);
  const targetName = targets.find((t) => t.obsId === target)?.obsName ?? "that OBS";
  const castersMuted = !!state.show.castersMuted;
  return (
    <main className="rmt">
      <NetBanner />
      <header className="rmt-top">
        <h1><Film size={20} /> Replay remote</h1>
        <span className={`rmt-status ${online ? "is-on" : "is-off"}`}>
          {online ? <Wifi size={14} /> : <WifiOff size={14} />} {target ? targetName : online ? "Pick an OBS" : "No dashboard with OBS"}
        </span>
      </header>
      {targets.length > 1 && (
        <section className="rmt-sec" aria-label="Which OBS">
          <h2>Send to</h2>
          <div className="rmt-targets">
            {targets.map((t) => (
              <button key={t.obsId} className={`rmt-target ${t.obsId === target ? "is-on" : ""}`} aria-pressed={t.obsId === target} onClick={() => choose(t.obsId)}>
                <b>{t.obsName}{t.streaming && <span className="rmt-live">Live</span>}</b>
                <small>{t.who}</small>
              </button>
            ))}
          </div>
          {!target && <p className="rmt-note">More than one OBS is connected and none (or several) are streaming: pick the one to control.</p>}
        </section>
      )}
      {!online && <p className="rmt-note">Open the dashboard on the stream PC and connect it to OBS. Buttons still send, but nothing will run until it’s there.</p>}

      <section className="rmt-sec" aria-label="Instant replay">
        <h2><Zap size={16} /> Instant replay <label className="rmt-slow"><input type="checkbox" checked={slow} onChange={(e) => setSlow(e.target.checked)} /> <Gauge size={14} /> ½ speed</label></h2>
        <div className="rmt-row">
          {LENGTHS.map((n) => (
            <button key={n} className="rmt-btn rmt-primary" disabled={busy} onClick={() => send("replay", { seconds: n, slow }, `r${n}`)}>
              {sending === `r${n}` ? <Loader2 className="spin" size={18} /> : <Play size={18} />} {n} s
            </button>
          ))}
        </div>
      </section>

      <section className="rmt-sec" aria-label="Save a clip">
        <h2><Star size={16} /> Save a clip (no replay)</h2>
        <div className="rmt-row">
          {LENGTHS.map((n) => (
            <button key={n} className="rmt-btn" disabled={busy} onClick={() => send("clip", { seconds: n }, `c${n}`)}>
              {sending === `c${n}` ? <Loader2 className="spin" size={18} /> : null} Last {n} s
            </button>
          ))}
        </div>
      </section>

      <div className="rmt-row">
        <button className="rmt-btn" disabled={busy} onClick={() => send("last", { slow }, "last")}><Repeat size={18} /> Replay the last clip</button>
        <button className="rmt-btn rmt-stop" disabled={busy} onClick={() => send("stop", {}, "stop")}><Square size={16} fill="currentColor" /> Stop</button>
      </div>

      <section className="rmt-sec" aria-label="Casters">
        <h2><Mic size={16} /> Casters</h2>
        <button className={`rmt-btn ${castersMuted ? "rmt-muted" : ""}`} disabled={busy} aria-pressed={castersMuted} onClick={() => send("mute", { on: !castersMuted }, "mute")}>
          {sending === "mute" ? <Loader2 className="spin" size={18} /> : castersMuted ? <MicOff size={18} /> : <Mic size={18} />}
          {castersMuted ? "Casters muted · tap to unmute" : "Mute casters"}
        </button>
      </section>

      {last && (
        <p className={`rmt-result ${last.ok === false ? "is-bad" : ""}`} role="status">
          <span>{last.text}</span>
          {last.undo && <button className="rmt-undo" onClick={last.undo}><Undo2 size={15} /> Undo</button>}
        </p>
      )}

      {staff && <section className="rmt-sec" aria-label="Latest clips">
        <h2>Latest clips · star the good ones for the reel</h2>
        <ul className="rmt-clips">
          {clips.map((c) => (
            <li key={c.id}>
              <span>{new Date(c.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}{c.game ? ` · G${c.game}` : ""} · {c.label || "Highlight"}</span>
              <button className={`rmt-star ${c.starred ? "is-on" : ""}`} aria-pressed={c.starred} aria-label={c.starred ? "Unstar" : "Star for the reel"} onClick={() => star(c)}>
                <Star size={20} fill={c.starred ? "currentColor" : "none"} />
              </button>
            </li>
          ))}
          {!clips.length && <li className="rmt-note">No clips yet.</li>}
        </ul>
      </section>}
    </main>
  );
}
