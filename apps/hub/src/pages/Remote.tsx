// /remote: the phone replay remote. Big buttons for whoever runs replays from the venue floor:
// save the last 10/20/30 s, replay them (optionally at half speed), replay a game's last clip,
// stop, and star the latest clips for the reel. The phone never talks to OBS: it writes a
// command (lib/remote.ts) and the dashboard connected to OBS runs it. Crew sign-in needed.

import { Film, Gauge, Loader2, Play, Repeat, Square, Star, Undo2, Wifi, WifiOff, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { displayName, isStaff, supabase, useAuth } from "../lib/auth";
import { PRESENCE, STALE_MS, type RemoteCmd, type RemoteRow } from "../lib/remote";
import "../styles/theme.css";
import "./remote.css";
import { useHubState } from "../lib/state";
import { featureOn } from "../lib/features";
import { NetBanner } from "../components/NetBanner";

type Clip = { id: string; label: string | null; created_at: string; starred: boolean; game: number | null };
type Done = { text: string; ok: boolean | null; undo?: () => Promise<void> };
const LENGTHS = [10, 20, 30];

export function RemotePage() {
  const auth = useAuth();
  const [listeners, setListeners] = useState<string[]>([]);
  const [slow, setSlow] = useState(false);
  const [sending, setSending] = useState<string | null>(null);
  const [last, setLast] = useState<Done | null>(null);
  const [clips, setClips] = useState<Clip[]>([]);
  const signedIn = !!auth.session;
  const crew = isStaff(auth.profile);
  const { state } = useHubState();

  useEffect(() => { document.title = "LOS6 · Replay remote"; }, []);

  // which dashboard (with OBS) is listening
  useEffect(() => {
    if (!crew) return;
    const ch = supabase.channel(PRESENCE);
    const sync = () => setListeners(Object.values(ch.presenceState()).flat().map((p) => String((p as { name?: string }).name ?? "Dashboard")));
    ch.on("presence", { event: "sync" }, sync).on("presence", { event: "join" }, sync).on("presence", { event: "leave" }, sync).subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [crew]);

  // the latest clips, live
  useEffect(() => {
    if (!crew) return;
    let alive = true;
    const load = () => supabase.from("highlights").select("id,label,created_at,starred,game").order("created_at", { ascending: false }).limit(6)
      .then(({ data }) => { if (alive && data) setClips(data as Clip[]); });
    load();
    const ch = supabase.channel("remote-hl-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "*", schema: "public", table: "highlights" }, load).subscribe();
    return () => { alive = false; supabase.removeChannel(ch); };
  }, [crew]);

  /** Sends a command and waits (up to 20 s) for the dashboard's answer. */
  const send = async (cmd: RemoteCmd, args: Record<string, unknown>, key: string) => {
    setSending(key);
    setLast(null);
    const { data, error } = await supabase.from("remote_commands").insert({ cmd, args }).select().single();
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
    if (!row) return setLast({ text: "No dashboard with OBS answered. Is the stream PC's dashboard open and connected to OBS?", ok: false });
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
        <p className="rmt-note">{signedIn ? `Signed in as ${displayName(auth.profile)}, but the replay remote is for the crew.` : "For the LOS6 crew: sign in with Discord to save clips and run replays from your phone."}</p>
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
  return (
    <main className="rmt">
      <NetBanner />
      <header className="rmt-top">
        <h1><Film size={20} /> Replay remote</h1>
        <span className={`rmt-status ${online ? "is-on" : "is-off"}`}>
          {online ? <Wifi size={14} /> : <WifiOff size={14} />} {online ? `OBS via ${listeners[0]}` : "No dashboard with OBS"}
        </span>
      </header>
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

      {last && (
        <p className={`rmt-result ${last.ok === false ? "is-bad" : ""}`} role="status">
          <span>{last.text}</span>
          {last.undo && <button className="rmt-undo" onClick={last.undo}><Undo2 size={15} /> Undo</button>}
        </p>
      )}

      <section className="rmt-sec" aria-label="Latest clips">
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
      </section>
    </main>
  );
}
