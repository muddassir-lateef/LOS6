import { Film, ListVideo, Play, Square, Star, Timer, Trash2, Zap } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase, type Auth } from "../lib/auth";
import { SCENE_PREFIX, type Obs } from "../lib/obs";
import { REPLAY_PLAYER, REPLAY_SCENE } from "../lib/setup";
import type { useHubState } from "../lib/state";

type Hub = ReturnType<typeof useHubState>;

export type Highlight = {
  id: string;
  created_at: string;
  file_path: string;
  label: string | null;
  match_label: string | null;
  game_number: number | null;
  scene: string | null;
  stream_timecode: string | null;
  record_timecode: string | null;
  starred: boolean;
};

const REPLAY = SCENE_PREFIX + REPLAY_SCENE;
const tc = (s: string | null | undefined) => (s ? s.split(".")[0] : null);

/**
 * Clips come from OBS's Replay Buffer, so each one is exactly what was on
 * stream (program video + stream audio) for the last N seconds. Playback loads
 * the file into the Replay scene's media source and cuts back when it ends.
 */
export function useHighlights(obs: Obs, hub: Hub, auth: Auth) {
  const [items, setItems] = useState<Highlight[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState<Highlight | null>(null);
  const stopRef = useRef<(() => void) | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from("highlights").select("*").order("created_at", { ascending: false }).limit(300);
    if (error) setError(error.message);
    else setItems(data as Highlight[]);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  /** Resolve with the saved clip's path (from the ReplayBufferSaved event, or ask OBS as a fallback). */
  const saveReplay = () =>
    new Promise<string>((resolve, reject) => {
      const onSaved = (d: { savedReplayPath: string }) => {
        cleanup();
        resolve(d.savedReplayPath);
      };
      const timer = setTimeout(async () => {
        cleanup();
        try {
          resolve((await obs.obs.call("GetLastReplayBufferReplay")).savedReplayPath as string);
        } catch (e) {
          reject(e);
        }
      }, 6000);
      const cleanup = () => {
        clearTimeout(timer);
        obs.obs.off("ReplayBufferSaved" as any, onSaved as any);
      };
      obs.obs.on("ReplayBufferSaved" as any, onSaved as any);
      obs.obs.call("SaveReplayBuffer").catch((e) => {
        cleanup();
        reject(e);
      });
    });

  const clip = useCallback(async () => {
    if (busy) return;
    if (obs.info.replayBuffer !== true) {
      setError("The Replay Buffer isn’t running, so there’s nothing to clip yet.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const path = await saveReplay();
      const s = hub.state.scoreboard;
      const [stream, record] = await Promise.all([
        obs.info.streaming ? obs.obs.call("GetStreamStatus").catch(() => null) : null,
        obs.info.recording ? obs.obs.call("GetRecordStatus").catch(() => null) : null,
      ]);
      const row = {
        created_by: auth.profile?.id ?? null,
        file_path: path,
        match_label: `${s.teamA} vs ${s.teamB}`,
        game_number: s.scoreA + s.scoreB + 1,
        scene: obs.info.program?.replace(SCENE_PREFIX, "") ?? null,
        stream_timecode: tc(stream?.outputTimecode as string | undefined),
        record_timecode: tc(record?.outputTimecode as string | undefined),
      };
      const { data, error } = await supabase.from("highlights").insert(row).select().single();
      if (error) throw new Error(error.message);
      setItems((l) => [data as Highlight, ...l]);
    } catch (e: any) {
      setError(`Couldn’t save the clip: ${e?.message ?? e}`);
    } finally {
      setBusy(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy, obs.info.replayBuffer, obs.info.streaming, obs.info.recording, obs.info.program, hub.state.scoreboard, auth.profile?.id]);

  const update = async (id: string, patch: Partial<Highlight>) => {
    setItems((l) => l.map((h) => (h.id === id ? { ...h, ...patch } : h)));
    const { error } = await supabase.from("highlights").update(patch).eq("id", id);
    if (error) setError(error.message);
  };

  const remove = async (h: Highlight) => {
    if (!confirm("Remove this highlight from the list? (The video file stays on the OBS PC.)")) return;
    setItems((l) => l.filter((x) => x.id !== h.id));
    const { error } = await supabase.from("highlights").delete().eq("id", h.id);
    if (error) setError(error.message);
  };

  /** Play clips back-to-back on the Replay scene, then return to where we were. */
  const playList = async (list: Highlight[]) => {
    if (!list.length) return;
    stopRef.current?.();
    const back = obs.info.program && obs.info.program !== REPLAY ? obs.info.program : SCENE_PREFIX + "Game";
    let stopped = false;
    let wake: () => void = () => {};
    const onEnded = (d: { inputName: string }) => d.inputName === REPLAY_PLAYER && wake();
    obs.obs.on("MediaInputPlaybackEnded" as any, onEnded as any);
    stopRef.current = () => {
      stopped = true;
      wake();
    };
    try {
      for (const [i, h] of list.entries()) {
        if (stopped) break;
        setPlaying(h);
        hub.patch({ replay: { label: h.label || "Highlight", sub: [h.match_label, h.game_number && `Game ${h.game_number}`].filter(Boolean).join(" · ") } });
        await obs.obs.call("SetInputSettings", { inputName: REPLAY_PLAYER, inputSettings: { local_file: h.file_path } });
        if (i === 0) await obs.obs.call("SetCurrentProgramScene", { sceneName: REPLAY });
        await obs.obs.call("TriggerMediaInputAction", { inputName: REPLAY_PLAYER, mediaAction: "OBS_WEBSOCKET_MEDIA_INPUT_ACTION_RESTART" });
        // Wait for the clip to end (or Stop); a cap in case OBS never reports the end.
        await new Promise<void>((r) => {
          wake = r;
          setTimeout(r, 5 * 60_000);
        });
      }
    } catch (e: any) {
      setError(`Playback failed: ${e?.message ?? e}. Was the Replay scene built? (Setup → Rebuild)`);
    } finally {
      obs.obs.off("MediaInputPlaybackEnded" as any, onEnded as any);
      stopRef.current = null;
      setPlaying(null);
      obs.obs.call("SetCurrentProgramScene", { sceneName: back }).catch(() => {});
    }
  };

  const stop = () => stopRef.current?.();

  return { items, busy, error, playing, clip, update, remove, playList, stop, reload: load };
}

type HL = ReturnType<typeof useHighlights>;

export function HighlightsPanel({ obs, hl, hub }: { obs: Obs; hl: HL; hub: Hub }) {
  const [filter, setFilter] = useState<"match" | "starred" | "all">("match");
  const rb = obs.info.replayBuffer;
  const s = hub.state.scoreboard;
  const current = `${s.teamA} vs ${s.teamB}`;
  const shown = hl.items.filter((h) => (filter === "all" ? true : filter === "starred" ? h.starred : h.match_label === current));
  const starred = hl.items.filter((h) => h.starred).sort((a, b) => a.created_at.localeCompare(b.created_at));

  return (
    <section className="card">
      <div className="card-head">
        <h2 className="card-title"><Film size={16} /> Highlights</h2>
        <span className={`pill ${rb ? "pill-ok" : rb === false ? "pill-warn" : "pill-live"}`}>
          <span className={`dot ${rb ? "dot-pulse" : ""}`} /> Replay buffer {rb ? "recording" : rb === false ? "stopped" : "not enabled"}
        </span>
        {rb === false && <button className="btn btn-sm" onClick={() => obs.obs.call("StartReplayBuffer")}>Start</button>}
      </div>
      <div className="card-body stack">
        {rb === null && (
          <p className="muted small">
            Turn on OBS’s Replay Buffer once: <b>Settings → Output → Replay Buffer → Enable</b>, then reconnect.
            After that the hub starts it for you, and you set the clip length here.
          </p>
        )}

        {rb !== null && <ClipLength obs={obs} />}

        <div className="hl-actions">
          <button className="btn btn-primary btn-lg hl-clip" disabled={!rb || hl.busy} onClick={hl.clip}>
            <Zap size={20} /> {hl.busy ? "Saving…" : "Clip it"} <span className="kbd hl-kbd">H</span>
          </button>
          {hl.playing ? (
            <div className="hl-playing">
              <span className="pill pill-live"><span className="dot dot-pulse" /> On air: {hl.playing.label || "Highlight"}</span>
              <button className="btn btn-danger" onClick={hl.stop}><Square size={14} fill="currentColor" /> Stop replay</button>
            </div>
          ) : (
            <button className="btn" disabled={!starred.length} onClick={() => hl.playList(starred)}>
              <ListVideo size={16} /> Play reel ({starred.length} starred)
            </button>
          )}
        </div>
        <p className="muted xs">Saves the last few seconds of exactly what was on stream. Click right after the moment.</p>
        {hl.error && <p className="error-text small" role="alert">{hl.error}</p>}

        <div className="row">
          <div className="seg" role="group" aria-label="Show highlights">
            <button aria-pressed={filter === "match"} onClick={() => setFilter("match")}>This match</button>
            <button aria-pressed={filter === "starred"} onClick={() => setFilter("starred")}>Starred</button>
            <button aria-pressed={filter === "all"} onClick={() => setFilter("all")}>All ({hl.items.length})</button>
          </div>
        </div>

        {shown.length === 0 ? (
          <p className="muted small">{filter === "match" ? `No clips for ${current} yet.` : "Nothing here yet."}</p>
        ) : (
          <ul className="hl-list">
            {shown.map((h) => (
              <li key={h.id} className={`hl-row ${hl.playing?.id === h.id ? "is-playing" : ""}`}>
                <span className="hl-time mono">{new Date(h.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                <div className="hl-main">
                  <LabelInput value={h.label ?? ""} onCommit={(v) => hl.update(h.id, { label: v || null })} />
                  <span className="muted xs">
                    {[h.match_label, h.game_number && `Game ${h.game_number}`, h.scene, h.stream_timecode && `stream ${h.stream_timecode}`].filter(Boolean).join(" · ")}
                  </span>
                </div>
                <button className="btn btn-sm" disabled={!!hl.playing} onClick={() => hl.playList([h])} aria-label="Play on stream"><Play size={14} /> Play</button>
                <button className={`btn btn-icon btn-sm ${h.starred ? "hl-star-on" : "btn-ghost"}`} aria-pressed={h.starred} aria-label={h.starred ? "Unstar" : "Star for the reel"}
                  onClick={() => hl.update(h.id, { starred: !h.starred })}>
                  <Star size={16} fill={h.starred ? "currentColor" : "none"} />
                </button>
                <button className="btn btn-ghost btn-icon btn-sm" aria-label="Remove" onClick={() => hl.remove(h)}><Trash2 size={15} /></button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

const LENGTHS = [10, 15, 20, 30, 45, 60, 90, 120];

/**
 * Clip length = OBS's "Maximum Replay Time" (a profile setting). OBS reads it
 * when the Replay Buffer starts, so changing it restarts the buffer (what it
 * had recorded so far is dropped).
 */
function ClipLength({ obs }: { obs: Obs }) {
  const [cat, setCat] = useState<"SimpleOutput" | "AdvOut" | null>(null);
  const [secs, setSecs] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const call = obs.obs.call.bind(obs.obs);

  useEffect(() => {
    (async () => {
      try {
        const mode = (await call("GetProfileParameter", { parameterCategory: "Output", parameterName: "Mode" })).parameterValue;
        const c = mode === "Advanced" ? "AdvOut" : "SimpleOutput";
        setCat(c);
        const v = (await call("GetProfileParameter", { parameterCategory: c, parameterName: "RecRBTime" })).parameterValue;
        setSecs(Number(v ?? 0) || 20);
      } catch (e: any) {
        setMsg(`Couldn’t read the clip length: ${e?.message ?? e}`);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [obs.obs]);

  const waitFor = (active: boolean) =>
    new Promise<void>((resolve) => {
      const on = (d: { outputActive: boolean }) => {
        if (d.outputActive === active) {
          obs.obs.off("ReplayBufferStateChanged" as any, on as any);
          resolve();
        }
      };
      obs.obs.on("ReplayBufferStateChanged" as any, on as any);
      setTimeout(() => {
        obs.obs.off("ReplayBufferStateChanged" as any, on as any);
        resolve();
      }, 8000);
    });

  const apply = async (next: number) => {
    if (!cat || next === secs) return;
    const running = obs.info.replayBuffer === true;
    if (running && !confirm(`Change clip length to ${next} s? The Replay Buffer restarts, so the last few seconds it recorded are dropped.`)) return;
    setBusy(true);
    setMsg(null);
    try {
      await call("SetProfileParameter", { parameterCategory: cat, parameterName: "RecRBTime", parameterValue: String(next) });
      // Make sure the memory cap can hold the longer clip (~1.5 MB/s covers high-bitrate 1080p60).
      const size = Number((await call("GetProfileParameter", { parameterCategory: cat, parameterName: "RecRBSize" })).parameterValue ?? 0);
      const need = Math.ceil(next * 1.5);
      if (size < need) await call("SetProfileParameter", { parameterCategory: cat, parameterName: "RecRBSize", parameterValue: String(need) });
      if (running) {
        const off = waitFor(false);
        await call("StopReplayBuffer");
        await off;
        const on = waitFor(true);
        await call("StartReplayBuffer");
        await on;
      }
      setSecs(next);
      setMsg(running ? `Clips are now ${next} s. The buffer restarted, so full-length clips are available after ${next} s.` : `Clips will be ${next} s.`);
    } catch (e: any) {
      setMsg(`Couldn’t change it: ${e?.message ?? e}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="hl-length">
      <span className="hl-length-label"><Timer size={15} /> Clip length</span>
      <div className="seg" role="group" aria-label="Clip length in seconds">
        {LENGTHS.map((n) => (
          <button key={n} aria-pressed={secs === n} disabled={busy || !cat} onClick={() => apply(n)}>{n}s</button>
        ))}
      </div>
      {secs !== null && !LENGTHS.includes(secs) && <span className="muted xs">currently {secs} s</span>}
      {msg && <span className="muted xs hl-length-msg">{msg}</span>}
    </div>
  );
}

function LabelInput({ value, onCommit }: { value: string; onCommit: (v: string) => void }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const commit = () => v !== value && onCommit(v.trim());
  return (
    <input className="input hl-label" value={v} placeholder="Name this moment (e.g. Castle drop, huge fight mid)" aria-label="Highlight name"
      onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && (e.currentTarget.blur())} />
  );
}
