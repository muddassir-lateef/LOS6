import { Film, ListVideo, PictureInPicture2, Snail, Play, Repeat, Square, Star, Timer, Trash2, Trophy, Video, Volume2, VolumeX, Zap } from "lucide-react";
import { featureOn, toolOn } from "../lib/features";
import { ask } from "../lib/confirm";
import { applySceneAudio, sceneLabel } from "../lib/actions";
import type { HubConfig } from "../lib/cameras";
import { cutTo, growPip, preparePip, shrinkPip, togglePipNow, transitionDone, type CornerCam } from "../lib/replayPip";
import { clipWinner, openClipVote } from "../lib/votes";
import { usePolls } from "../lib/series";
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase, type Auth } from "../lib/auth";
import { SCENE_PREFIX, type Obs } from "../lib/obs";
import { REPLAY_PLAYER, REPLAY_SCENE } from "../lib/setup";
import { ensurePlayers, play, resetPlayers, seekToLast, settle, show, startOffscreen, type Player } from "../lib/replayPlayers";
import type { useHubState } from "../lib/state";
import { useSeries, useTeamsOrPlaceholders, type Series } from "../lib/series";
import { parseTagValue, showcaseClips, showcaseCounts, tagTeams, tagText, tagValue } from "../lib/showcase";
import { teamAt } from "../lib/series";
import { clipGame, useSeriesClock } from "../lib/seriesClock";
import { offerUndo } from "../lib/undo";
import { SeriesClock } from "../components/SeriesClock";
import { notePlayback } from "../lib/resume";
import { HelpLink } from "../components/HelpDrawer";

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
  seconds: number | null;   // clip length asked for; playback starts that far before the end
  series_id: string | null; // the series on air when it was clipped (older clips: only match_label)
  game: number | null;      // the game running then (lib/seriesClock); null = draft / between games
  play_team: number | null; // a good play by this team (lib/showcase; null = not tagged)
  play_player: string | null; // ...and by this player of it (profile id), if it's one player's play
};

/** Clip buttons ("last N seconds"). The buffer itself stays long; see BufferLength. */
export const CLIP_LENGTHS = [5, 10, 15, 20, 25, 30, 45, 60];
const DEFAULT_CLIP = 20;

const REPLAY = SCENE_PREFIX + REPLAY_SCENE;
const tc = (s: string | null | undefined) => (s ? s.split(".")[0] : null);
const tcOf = tc;

/**
 * Clips come from OBS's Replay Buffer, so each one is exactly what was on
 * stream (program video + stream audio). The buffer is kept long (e.g. 2 min) and
 * OBS always saves all of it; a clip remembers how many seconds were asked for, and
 * playback starts that far before the end of the file, then cuts back when it ends.
 */
export function useHighlights(obs: Obs, hub: Hub, auth: Auth, config: HubConfig, setConfig: (c: HubConfig) => void) {
  // "Clip sound" (shared): the replay on screen plays with its own sound; read live during playback
  const sound = !!hub.state.show.replaySound;
  const soundRef = useRef(sound);
  soundRef.current = sound;
  // the player on screen during playback (so switching the sound applies to it at once)
  const frontRef = useRef<string | null>(null);
  useEffect(() => {
    if (frontRef.current && obs.status === "connected") obs.obs.call("SetInputMute", { inputName: frontRef.current, inputMuted: !sound }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sound]);
  const [items, setItems] = useState<Highlight[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState<Highlight | null>(null);
  const [looping, setLooping] = useState<string | null>(null);
  const series = useSeries();
  const clock = useSeriesClock();
  const polls = usePolls();
  const live = series?.find((x) => x.status === "live") ?? null;
  // for the replay's caption ("Good play: Nadir (Lahore Samurai)"), read during playback
  const teams = useTeamsOrPlaceholders();
  const teamsRef = useRef(teams);
  teamsRef.current = teams;
  const stopRef = useRef<(() => void) | null>(null);
  /** The replay's caption, a short line each: who made the play, the match, the game. */
  const caption = (h: Highlight, slow: boolean) => {
    const by = tagText(h, teamsRef.current);
    return { label: h.label || "Highlight", by: by ? `Good play · ${by}` : "", sub: h.match_label ?? "", meta: [h.game_number && `Game ${h.game_number}`, slow && "Slow motion"].filter(Boolean).join(" · ") };
  };
  // "Live game in the corner" (shared setting, default on); the ref is what the playing replay reads
  // what the corner shows: the live game, or the casters' camera instead (shared, like the switch)
  const cornerOn = config.replayPip !== false;
  const cornerCam: CornerCam = config.replayCornerCam === "casters" ? "casters" : "game";
  const pipOn = cornerOn && cornerCam === "game";
  const castersOn = cornerOn && cornerCam === "casters";
  const pipRef = useRef(cornerOn);
  pipRef.current = cornerOn;
  const camRef = useRef(cornerCam);
  camRef.current = cornerCam;
  const pipShown = useRef(false);
  const playGen = useRef(0);
  const cfgRef = useRef(config);
  cfgRef.current = config;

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

  // A clip never holds replay footage (a replay of a replay of a replay…): no clip while a replay is on air
  // (from any dashboard: OBS's program is the Replay scene), nor until a clip of that length would start
  // after the replay ended.
  const onReplay = !!playing || obs.info.program === REPLAY;
  const offReplayAt = useRef(0);
  const wasOnReplay = useRef(false);
  const [, setTick] = useState(0);
  useEffect(() => {
    if (wasOnReplay.current && !onReplay) offReplayAt.current = Date.now();
    wasOnReplay.current = onReplay;
    if (onReplay) return;
    // tick (for the buttons' countdown) until even the longest clip is clear of the replay
    const until = offReplayAt.current + Math.max(...CLIP_LENGTHS) * 1000;
    if (Date.now() >= until) return;
    const t = setInterval(() => { setTick((x) => x + 1); if (Date.now() >= until) clearInterval(t); }, 500);
    return () => clearInterval(t);
  }, [onReplay]);
  /** seconds until a clip of `secs` holds no replay (Infinity while one is on air; 0 = go) */
  const replayWait = (secs: number) => (onReplay ? Infinity : Math.max(0, Math.ceil((offReplayAt.current + secs * 1000 - Date.now()) / 1000)));
  /** why a clip of `secs` can't be taken now, or null */
  const replayBlock = (secs: number) => {
    const w = replayWait(secs);
    return w === Infinity ? "A replay is on air: wait until it ends (a clip now would record the replay itself)."
      : w > 0 ? `Wait ${w} s: a ${secs} s clip now would still have the replay in it.` : null;
  };

  const [lastLen, setLastLen] = useState(() => {
    try { return Number(localStorage.getItem("los6.clipLen")) || DEFAULT_CLIP; } catch { return DEFAULT_CLIP; }
  });
  /** Saves the last N seconds as a highlight; returns it (null if it couldn't). */
  const clip = useCallback(async (seconds?: number): Promise<Highlight | null> => {
    const secs = seconds ?? lastLen;
    if (seconds) { setLastLen(seconds); try { localStorage.setItem("los6.clipLen", String(seconds)); } catch {} }
    if (busy) return null;
    const blocked = replayBlock(secs);
    if (blocked) { setError(blocked); return null; }
    if (obs.info.replayBuffer !== true) {
      setError("The Replay Buffer isn’t running, so there’s nothing to clip yet.");
      return null;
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
      // the game that's running (or ended a moment ago: the last fight, the instant replay)
      const game = clipGame(clock, live);
      const row = {
        created_by: auth.profile?.id ?? null,
        file_path: path,
        match_label: `${s.teamA} vs ${s.teamB}`,
        series_id: live?.id ?? null,
        game,
        game_number: game,
        scene: obs.info.program?.replace(SCENE_PREFIX, "") ?? null,
        stream_timecode: tc(stream?.outputTimecode as string | undefined),
        record_timecode: tc(record?.outputTimecode as string | undefined),
        seconds: secs,
      };
      const { data, error } = await supabase.from("highlights").insert(row).select().single();
      if (error) throw new Error(error.message);
      setItems((l) => [data as Highlight, ...l]);
      return data as Highlight;
    } catch (e: any) {
      setError(`Couldn’t save the clip: ${e?.message ?? e}`);
      return null;
    } finally {
      setBusy(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy, lastLen, onReplay, obs.info.replayBuffer, obs.info.streaming, obs.info.recording, obs.info.program, hub.state.scoreboard, auth.profile?.id, clock, live]);

  /** Changes a clip; with `text`, offers an undo that puts the changed fields back. */
  const update = async (id: string, patch: Partial<Highlight>, text?: string) => {
    const was = items.find((h) => h.id === id);
    setItems((l) => l.map((h) => (h.id === id ? { ...h, ...patch } : h)));
    const { error } = await supabase.from("highlights").update(patch).eq("id", id);
    if (error) return setError(error.message);
    if (text && was) {
      const before = Object.fromEntries(Object.keys(patch).map((k) => [k, (was as Record<string, unknown>)[k] ?? null])) as Partial<Highlight>;
      offerUndo(text, () => update(id, before));
    }
  };

  /** Takes a clip off the list (the file stays on the OBS PC); undo puts it back as it was. */
  const remove = async (h: Highlight) => {
    setItems((l) => l.filter((x) => x.id !== h.id));
    const { error } = await supabase.from("highlights").delete().eq("id", h.id);
    if (error) { setError(error.message); return load(); }
    offerUndo(`Clip “${h.label || "Highlight"}” removed`, async () => {
      const { data, error } = await supabase.from("highlights").insert(h).select().single();
      if (error) throw new Error(error.message);
      setItems((l) => [data as Highlight, ...l].sort((a, b) => b.created_at.localeCompare(a.created_at)));
    });
  };

  /**
   * Play clips back-to-back on the Replay scene, then return to where we were. With
   * `loop`, it starts over after the last one until Stop, or until someone cuts to
   * another scene (then it stays on their scene). Two players take turns: each clip loads off
   * screen and only comes on once it shows a picture, so there's no black at the start or between
   * clips; a long loop still holds only two files at a time.
   */
  const playList = async (list: Highlight[], opts: { loop?: string; slow?: boolean; reel?: string } = {}) => {
    if (!list.length) return;
    stopRef.current?.();
    // a newer playList replaces this one: then this one's clean-up mustn't cut back or stop its players
    const gen = ++playGen.current;
    const back = obs.info.program && obs.info.program !== REPLAY ? obs.info.program : SCENE_PREFIX + "Game";
    let stopped = false, leftByHand = false, onReplay = false;
    const alive = () => !stopped && playGen.current === gen;
    // localStorage "los6.debugReplay" = "1": each step in the console, with times
    const T0 = Date.now();
    const dbg = (...a: unknown[]) => { try { if (localStorage.getItem("los6.debugReplay") === "1") console.log("[replay]", Date.now() - T0, ...a); } catch {} };
    let pip: Awaited<ReturnType<typeof preparePip>> = null;
    // a Stop or the clip's end can come before the wait for it starts: remembered, never lost
    let early = false;
    let wake: () => void = () => { early = true; };
    // two players taking turns (lib/replayPlayers.ts): a clip only comes on screen once it shows a picture
    const ps = await ensurePlayers(obs).catch(() => null);
    let two = !!ps?.b; // falls back to one player if the second one turns out broken
    let front: Player = ps?.a ?? { name: REPLAY_PLAYER, id: -1 };
    const other = (p: Player) => (ps?.b && p.name === ps.a.name ? ps.b : ps!.a);
    let ready: { h: Highlight; to: Player; done: Promise<boolean> } | null = null;
    const onEnded = (d: { inputName: string }) => d.inputName === front.name && wake();
    const onScene = (d: { sceneName: string }) => {
      if (d.sceneName === REPLAY) onReplay = true;
      else if (onReplay) { leftByHand = true; stopped = true; wake(); }
    };
    obs.obs.on("MediaInputPlaybackEnded" as any, onEnded as any);
    obs.obs.on("CurrentProgramSceneChanged" as any, onScene as any);
    stopRef.current = () => {
      stopped = true;
      wake();
    };
    setLooping(opts.loop ?? null);
    const slow = !!opts.slow;
    // one clip (instant replay, Play on air): a plain cut in and back, never the stinger. From the game
    // with the corner on, the live game shrinking into the corner (and growing back) is the transition.
    const single = list.length === 1 && !opts.loop;
    const plain = () => single;
    // the first clip actually put on screen (one that never shows a picture is skipped)
    let started = false;
    try {
      for (let pass = 0; !stopped; pass++) {
        const t0 = Date.now();
        let shownThisPass = 0;
        for (const [j, h] of list.entries()) {
        const i = pass * list.length + j;
        if (stopped) break;
        let cut: Promise<void> | null = null;
        if (i === 0) {
          // the live game: full size (to shrink after the cut), already in the corner, or hidden
          pip = await preparePip(obs, pipRef.current, obs.info.program, camRef.current).catch(() => null);
          pipShown.current = !!pip;
          await applySceneAudio(obs, cfgRef.current, "Replay", "before");
        }
        if (two && ps) twoPlayers: {
          // the clip loads off screen and only comes on once it shows a picture: never a black frame
          const to = other(front); // front starts as player A, so the first clip goes into B
          let lit = ready?.h === h && ready.to.name === to.name ? await ready.done : false;
          dbg("clip", i, "ready?", !!ready, "lit", lit);
          if (!lit && alive()) {
            try { lit = await startOffscreen(obs, to, h.file_path, h.seconds, slow, alive); }
            catch (e) {
              // the second player isn't usable (removed, or not a media source): the one-player way from here on
              if (to.name !== ps.b?.name) throw e;
              console.warn("[replay] the second player failed, using one player:", e);
              two = false;
              front = ps.a;
              frontRef.current = front.name;
            }
          }
          if (!two) { ready = null; break twoPlayers; } // this clip goes the one-player way below
          dbg("clip", i, "on", to.name, "lit", lit);
          if (!alive()) break;
          // never put a clip with no picture on screen: skip it (the last clip holds its frame meanwhile)
          if (!lit) {
            console.warn("[replay] skipped, it didn't show a picture:", h.file_path);
            ready = null;
            continue;
          }
          const first = !started;
          started = true;
          shownThisPass++;
          setPlaying(h);
          hub.patch({ replay: { ...caption(h, slow), reel: opts.reel ?? "", of: opts.reel ? `${j + 1} of ${list.length}` : "", pip: !first && pipShown.current, corner: pipShown.current, cam: camRef.current, out: false } });
          // the first clip holds its first frame while the live game shrinks into the corner, so nothing is missed under it
          const was = front;
          await show(obs, ps, to, first ? ps.a : front, !(first && pip?.shrink), soundRef.current);
          dbg("shown", to.name);
          front = to;
          frontRef.current = front.name;
          early = false; // an end heard so far was the clip before's
          // the clip before holds its last frame until this one surely has a picture
          if (!first) await settle(obs, ps, to, was, alive);
          if (first) {
            if (plain()) { await cutTo(obs, REPLAY); cut = Promise.resolve(); }
            else {
              cut = transitionDone(obs);
              await obs.obs.call("SetCurrentProgramScene", { sceneName: REPLAY });
            }
            // a reload from here on would leave OBS on the Replay scene: the resume banner offers the way back
            notePlayback({ back, label: h.label || "Highlight" });
          }
        }
        if (!two) {
          // one player only (scenes built before the second one, and it couldn't be added)
          const first = !started;
          started = true;
          setPlaying(h);
          hub.patch({ replay: { ...caption(h, slow), reel: opts.reel ?? "", of: opts.reel ? `${j + 1} of ${list.length}` : "", pip: !first && pipShown.current, corner: pipShown.current, cam: camRef.current, out: false } });
          await obs.obs.call("SetInputSettings", { inputName: front.name, inputSettings: { local_file: h.file_path, speed_percent: slow ? 50 : 100 } });
          frontRef.current = front.name;
          await obs.obs.call("SetInputMute", { inputName: front.name, inputMuted: !soundRef.current }).catch(() => {}); // silent unless "Clip sound"
          if (first) {
            if (plain()) { await cutTo(obs, REPLAY); cut = Promise.resolve(); }
            else {
              cut = transitionDone(obs);
              await obs.obs.call("SetCurrentProgramScene", { sceneName: REPLAY });
            }
            notePlayback({ back, label: h.label || "Highlight" });
          }
          early = false; // a new clip in the one player: an end heard so far was the last one's
          await obs.obs.call("TriggerMediaInputAction", { inputName: front.name, mediaAction: "OBS_WEBSOCKET_MEDIA_INPUT_ACTION_RESTART" });
          await seekToLast(obs, front, h.seconds);
        }
        if (cut) {
          await cut;
          dbg("cut done");
          applySceneAudio(obs, cfgRef.current, "Replay", "after").catch(() => {});
          if (pip?.shrink) {
            await shrinkPip(obs, pip).catch(() => {});
            if (two) await play(obs, front).catch(() => {});
          }
          // the LIVE frame forms only now, around the live game already in its corner
          if (pipShown.current && playGen.current === gen) hub.patch({ replay: { pip: true } });
          dbg("corner done");
        }
        // the next clip loads off screen now and waits on its first frame
        const next = j + 1 < list.length ? list[j + 1] : opts.loop ? list[0] : null;
        if (two && ps && next && alive()) {
          const to = other(front), from = front;
          dbg("loading next into", to.name, "while", from.name, "plays");
          ready = { h: next, to, done: startOffscreen(obs, to, next.file_path, next.seconds, slow, alive).then((x) => { dbg("next ready", x); return x; }, (e) => { dbg("next failed", String(e)); return false; }) };
        } else ready = null;
        // Wait for the clip to end (or Stop); a cap in case OBS never reports the end.
        await new Promise<void>((r) => {
          if (early || !alive()) { early = false; r(); return; }
          wake = () => r();
          setTimeout(r, 5 * 60_000);
        });
        wake = () => { early = true; };
        dbg("clip", i, "ended");
        }
        if (two && !shownThisPass && !stopped) throw new Error("none of the clips showed a picture; are the files still on the OBS PC?");
        if (!opts.loop || stopped) break;
        // a whole pass in under 2 s means the files aren't playing (moved or deleted): don't spin
        if (Date.now() - t0 < 2000) throw new Error("the clips ended straight away; are the files still on the OBS PC?");
      }
    } catch (e: any) {
      dbg("failed", String(e?.message ?? e));
      setError(`Playback failed: ${e?.message ?? e}. Was the Replay scene built? (Setup → Rebuild)`);
    } finally {
      obs.obs.off("MediaInputPlaybackEnded" as any, onEnded as any);
      obs.obs.off("CurrentProgramSceneChanged" as any, onScene as any);
      // replaced by a newer replay: leave the stage to it
      const current = playGen.current === gen;
      if (current) {
        stopRef.current = null;
        frontRef.current = null; // nothing on screen any more: the sound switch has nothing to change
        notePlayback(null);
        setPlaying(null);
        setLooping(null);
        const shown = pipShown.current;
        pipShown.current = false;
        // the badge and the LIVE frame leave first, then the live scene grows back
        hub.patch({ replay: { pip: false, out: true } });
        if (!leftByHand) {
          if (shown && pip) await new Promise((r) => setTimeout(r, 260));
          // the live game grows back to full screen, then the cut back looks like one move
          if (shown && pip) await growPip(obs, pip, back).catch(() => {});
          await applySceneAudio(obs, cfgRef.current, sceneLabel(back), "before").catch(() => {});
          // grown back to full screen it already looks like the game: a plain cut, no stinger
          if (plain()) await cutTo(obs, back).catch(() => {});
          else await obs.obs.call("SetCurrentProgramScene", { sceneName: back }).catch(() => {});
          setTimeout(() => applySceneAudio(obs, cfgRef.current, sceneLabel(back), "after").catch(() => {}), 700);
        }
        // players back to normal once we're off the Replay scene (after the cut, so nothing blinks on air)
        if (ps) setTimeout(() => { if (playGen.current === gen) resetPlayers(obs, ps).catch(() => {}); }, 1500);
      }
    }
  };

  /**
   * The replay corner (shared; undoable): the live game, the casters' camera, or nothing. Both take the
   * same corner, so turning one on turns the other off. While a replay plays it changes at once.
   */
  const setCorner = async (kind: CornerCam | "off", undoable = true): Promise<string> => {
    const was: CornerCam | "off" = cfgRef.current.replayPip === false ? "off" : cfgRef.current.replayCornerCam === "casters" ? "casters" : "game";
    const on = kind !== "off";
    setConfig({ ...cfgRef.current, replayPip: on, replayCornerCam: kind === "casters" ? "casters" : "game" });
    pipRef.current = on;
    if (on) camRef.current = kind;
    if (playing && obs.status === "connected" && was !== kind) {
      if (was !== "off") await togglePipNow(obs, false).catch(() => false);
      if (on) await togglePipNow(obs, true, kind).catch(() => false);
      pipShown.current = on;
      hub.patch({ replay: { pip: on, corner: on, ...(on ? { cam: kind } : {}) } });
    }
    const name = (k: CornerCam | "off") => (k === "casters" ? "Casters camera" : "Live game");
    const text = on ? `${name(kind)} in the corner` : `${name(was)} in the corner off`;
    if (undoable && was !== kind) offerUndo(text, () => setCorner(was, false));
    return `${on ? `The replay corner shows the ${kind === "casters" ? "casters' camera" : "live game"}` : "The replay corner is off"}${playing ? " (changed on the replay playing now)" : ""}.`;
  };
  /** "Live game in the corner" on/off. */
  const setPip = (on: boolean, undoable = true) => setCorner(on ? "game" : "off", undoable);
  /** "Casters camera" in the corner on/off. */
  const setCasters = (on: boolean, undoable = true) => setCorner(on ? "casters" : "off", undoable);

  const stop = () => stopRef.current?.();
  /** "½ speed" for single replays started from this dashboard (remembered here only). */
  const [slow, setSlowState] = useState(() => { try { return localStorage.getItem("los6.slowReplay") === "1"; } catch { return false; } });
  const setSlow = (on: boolean) => { setSlowState(on); try { localStorage.setItem("los6.slowReplay", on ? "1" : "0"); } catch {} };
  /** Instant replay: clip the last N seconds and put it straight on air, then cut back. slow = half speed (default: the ½ speed switch). */
  const instant = async (seconds?: number, o: { slow?: boolean } = {}) => {
    const h = await clip(seconds);
    if (h) await playList([{ ...h, label: h.label || "Instant replay" }], { slow: o.slow ?? slow });
    return h;
  };
  const playStarred = () => playList(items.filter((h) => h.starred).sort((a, b) => a.created_at.localeCompare(b.created_at)));

  /**
   * Loops one game's clips (null = the draft / between games; "all" = the whole series),
   * oldest first. Series: a code like "M3", or the one on air. Returns how many clips.
   */
  const loop = (seriesRef?: string | null, game: number | null | "all" = "all") => {
    const q = String(seriesRef ?? "").trim().toLowerCase();
    const s = q ? series?.find((x) => x.code.toLowerCase() === q || x.id === seriesRef) : live;
    if (!s) throw new Error(q ? `No series “${seriesRef}”. Use a code like M3.` : "No series is on air: say which one (e.g. M3).");
    const list = clipsOf(items, s, game);
    if (!list.length) throw new Error(`No clips for ${loopName(s, game)} yet.`);
    playList(list, { loop: loopName(s, game) });
    return `Looping ${list.length} clip${list.length === 1 ? "" : "s"} of ${loopName(s, game)} until stopped.`;
  };

  /**
   * Showcase: every clip tagged as a good play by one team (its players' too) or one player, oldest
   * first, with "Showcase · <name>" on the Replay badge. Loops until Stop with `loop`.
   */
  const showcaseName = (who: { team: number } | { player: string }) => {
    const ts = teamsRef.current;
    if ("team" in who) return teamAt(ts, who.team)?.name ?? `Team ${who.team + 1}`;
    for (const t of ts) { const p = t.players.find((x) => x.user_id === who.player); if (p) return p.name; }
    return "this player";
  };
  const showcase = (who: { team: number } | { player: string }, o: { loop?: boolean } = {}) => {
    const name = showcaseName(who);
    const list = showcaseClips(items, who);
    if (!list.length) throw new Error(`No clips tagged as a good play by ${name} yet (Good play by… on a clip).`);
    const reel = `Showcase · ${name}`;
    playList(list, { reel, loop: o.loop ? reel : undefined });
    return `${o.loop ? "Looping" : "Playing"} ${name}'s showcase: ${list.length} good play${list.length === 1 ? "" : "s"}${o.loop ? " until stopped" : ", then cutting back"}.`;
  };

  /** Plays the latest clip of a game (or of the series) once, then cuts back. */
  const playLast = (seriesRef?: string | null, game?: number | null, o: { slow?: boolean } = {}) => {
    const q = String(seriesRef ?? "").trim().toLowerCase();
    const s = q ? series?.find((x) => x.code.toLowerCase() === q || x.id === seriesRef) : live;
    const pool = s ? clipsOf(items, s, game ?? "all") : [...items].sort((a, b) => a.created_at.localeCompare(b.created_at));
    const h = pool[pool.length - 1];
    if (!h) throw new Error(`No clips${s ? ` for ${loopName(s, game ?? "all")}` : ""} yet.`);
    playList([h], { slow: o.slow });
    return `Playing “${h.label || "Highlight"}”${o.slow ? " at half speed" : ""} on the Replay scene, then cutting back.`;
  };
  /** Opens the clip of the day vote from today's starred clips. */
  const clipVote = () => openClipVote(hub, items);
  /** Plays the clip that's winning (or won) the latest clip of the day vote. */
  const playClipWinner = () => {
    const w = clipWinner(polls ?? []);
    if (!w) throw new Error("There's no clip of the day vote yet.");
    if (!w.clipId) throw new Error("Nobody has voted in the clip of the day vote yet.");
    const h = items.find((x) => x.id === w.clipId);
    if (!h) throw new Error("The winning clip was removed from the list.");
    playList([{ ...h, label: `Clip of the day: ${h.label || "Highlight"}` }]);
    return `Playing the clip of the day: “${h.label || "Highlight"}” (${w.votes} of ${w.total} votes).`;
  };

  const setSound = (on: boolean) => hub.patch({ show: { replaySound: on } });
  return { items, busy, error, playing, looping, clip, instant, replayWait, replayBlock, playStarred, loop, playLast, showcase, showcaseName, clipVote, playClipWinner, lastLen, update, remove, playList, stop, reload: load, series, clock, live, polls, pipOn, setPip, castersOn, setCasters, setCorner, slow, setSlow, sound, setSound, teams };
}

type HL = ReturnType<typeof useHighlights>;

/** A series' clips, oldest first: one game, the draft / between games (null), or all of them. */
export const clipsOf = (items: Highlight[], s: Series, game: number | null | "all") =>
  items.filter((h) => h.series_id === s.id && (game === "all" || h.game === game)).sort((a, b) => a.created_at.localeCompare(b.created_at));
const loopName = (s: Series, game: number | null | "all") => `${s.code} ${game === "all" ? "whole series" : game === null ? "draft & between games" : `game ${game}`}`;

export function HighlightsPanel({ obs, hl, hub }: { obs: Obs; hl: HL; hub: Hub }) {
  const [filter, setFilter] = useState<"match" | "starred" | "plays" | "all">("match");
  const [note, setNote] = useState<string | null>(null);
  const rb = obs.info.replayBuffer;
  const s = hub.state.scoreboard;
  const current = `${s.teamA} vs ${s.teamB}`;
  const live = hl.live;
  const starred = hl.items.filter((h) => h.starred).sort((a, b) => a.created_at.localeCompare(b.created_at));
  // where we are in the stream right now, stored when a game starts (for VOD chapters)
  const tc = async () => (obs.info.streaming ? tcOf((await obs.obs.call("GetStreamStatus")).outputTimecode as string) : null);

  // The list: clips grouped by series, then by game (oldest game first, newest clip first).
  const seriesOf = (id: string | null) => hl.series?.find((x) => x.id === id) ?? null;
  type Group = { key: string; title: string; s: Series | null; game: number | null | "old"; clips: Highlight[] };
  const groups: Group[] = [];
  const shown = hl.items.filter((h) => (filter === "starred" ? h.starred : filter === "plays" ? h.play_team !== null : filter === "all" ? true : live ? h.series_id === live.id : h.match_label === current));
  const plays = hl.items.filter((h) => h.play_team !== null).length;
  const counts = showcaseCounts(hl.items);
  for (const h of shown) {
    const sr = seriesOf(h.series_id);
    const game = sr ? h.game : "old";
    const key = sr ? `${sr.id}:${h.game ?? "between"}` : `old:${h.match_label ?? ""}`;
    let g = groups.find((x) => x.key === key);
    if (!g) {
      const title = sr ? `${filter === "match" ? "" : `${sr.code} · `}${h.game ? `Game ${h.game}` : "Draft & between games"}` : `Earlier clips · ${h.match_label ?? "no match"}`;
      groups.push((g = { key, title, s: sr, game, clips: [] }));
    }
    g.clips.push(h);
  }
  const order = (g: Group) => [g.s ? g.s.position : 1e6, g.game === "old" ? 99 : g.game === null ? 0 : g.game] as const;
  groups.sort((a, b) => { const x = order(a), y = order(b); return x[0] - y[0] || x[1] - y[1]; });
  const loop = (s: Series, game: number | null | "all") => { try { hl.loop(s.id, game); } catch (e) { alert((e as Error).message); } };

  return (
    <section className="card">
      <div className="card-head">
        <h2 className="card-title"><Film size={16} /> Replays</h2>
        <HelpLink slug="on-air" label="Replays" />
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

        <div className="hl-clips" role="group" aria-label="Instant replay">
          <span className="hl-length-label"><Play size={15} /> Instant replay</span>
          {hl.playing ? (
            <button className="btn btn-danger" onClick={hl.stop} title="Stop and cut back"><Square size={14} fill="currentColor" /> Stop {hl.looping ? "loop" : "replay"}</button>
          ) : [10, 20, 30].map((n) => {
            const w = hl.replayWait(n);
            return (
              <button key={n} className="btn btn-primary hl-clip-btn" disabled={!rb || hl.busy || w > 0} onClick={() => hl.instant(n)}
                title={w > 0 ? hl.replayBlock(n)! : `Save the last ${n} seconds and play them on air now, then cut back${n === hl.lastLen ? " (also the R key; Shift+R for slow motion)" : ""}`}>
                Last {n}s{w > 0 && w !== Infinity && <small className="hl-wait"> · {w}</small>}
              </button>
            );
          })}
          <label className="hl-pip" title="Instant replays and Play on air from this dashboard run at half speed (OBS media speed). Loops and reels stay normal. Shift+R is always a slow replay.">
            <input type="checkbox" checked={hl.slow} onChange={(e) => hl.setSlow(e.target.checked)} />
            <Snail size={15} /> ½ speed
          </label>
          <label className="hl-pip" style={{ marginLeft: 0 }} title="Replays and highlight loops play with their own game sound. Off by default (the casters talk over them). Same setting for everyone; switching it during a replay applies at once.">
            <input type="checkbox" checked={hl.sound} onChange={(e) => hl.setSound(e.target.checked)} />
            {hl.sound ? <Volume2 size={15} /> : <VolumeX size={15} />} Clip sound
          </label>
          <label className="hl-pip" style={{ marginLeft: 0 }} title="While a replay or a loop plays, the live game stays on in the top-right corner (it shrinks there after the cut and grows back before cutting back). Same setting for everyone.">
            <input type="checkbox" checked={hl.pipOn} onChange={(e) => hl.setPip(e.target.checked)} />
            <PictureInPicture2 size={15} /> Live game in the corner
          </label>
          <label className="hl-pip" style={{ marginLeft: 0 }} title="While a replay or a loop plays, the casters' camera sits in the top-right corner instead of the live game (the same corner, so only one of the two is on). Same setting for everyone.">
            <input type="checkbox" checked={hl.castersOn} onChange={(e) => hl.setCasters(e.target.checked)} />
            <Video size={15} /> Casters camera in the corner
          </label>
        </div>
        <div className="hl-clips" role="group" aria-label="Save a clip of the last N seconds">
          <span className="hl-length-label"><Zap size={15} /> Save a clip</span>
          {CLIP_LENGTHS.map((n) => (
            <button key={n} className={`btn ${n === hl.lastLen ? "btn-primary" : ""} hl-clip-btn`} disabled={!rb || hl.busy || hl.replayWait(n) > 0} onClick={() => hl.clip(n)}
              title={hl.replayBlock(n) ?? (n === hl.lastLen ? "Also on the H key" : undefined)}>
              {n}s{n === hl.lastLen && <span className="kbd hl-kbd">H</span>}
            </button>
          ))}
          {hl.busy && <span className="muted xs">Saving…</span>}
          {!hl.busy && hl.replayWait(5) > 0 && <span className="muted xs">{hl.replayWait(5) === Infinity ? "No new clips while a replay is on air" : "Clips open up once the replay is out of them"}</span>}
        </div>
        <div className="hl-actions">
          {hl.playing ? (
            <div className="hl-playing">
              <span className="pill pill-live"><span className="dot dot-pulse" /> {hl.looping ? <>Looping {hl.looping}: {hl.playing.label || "Highlight"}</> : <>On air: {hl.playing.label || "Highlight"}</>}</span>
            </div>
          ) : (
            <>
              <button className="btn" disabled={!starred.length} onClick={() => hl.playList(starred)}>
                <ListVideo size={16} /> Play reel ({starred.length} starred)
              </button>
              <ShowcasePicker hl={hl} counts={counts} onNote={setNote} />
              {featureOn(hub.state, "clipOfDay") && <>
                <button className="btn" title="Today's starred clips (up to 6) become a spectator poll on stream; voters earn Indy Coins"
                  onClick={() => hl.clipVote().then((m) => setNote(m), (e) => setNote((e as Error).message))}><Trophy size={16} /> Clip of the day vote</button>
                <button className="btn" title="Play the clip with the most votes in the latest clip of the day vote"
                  onClick={() => { try { setNote(hl.playClipWinner()); } catch (e) { setNote((e as Error).message); } }}><Play size={16} /> Play the clip of the day</button>
              </>}
            </>
          )}
        </div>
        <p className="muted xs">Clips are exactly what was on stream, tagged with the game that’s running: click right after the moment. <b>Good play</b> on a clip says which team or player made it, for their showcase reel later. <span className="kbd">R</span> instant replay, <span className="kbd">H</span> save a clip (the length you used last). No clips while a replay is on air, nor until the replay is out of the last N seconds (no replays of replays). <b>Loop</b> plays a game’s clips over and over until Stop, or until you cut to another scene.</p>
        <SeriesClock live={live} tc={tc} compact />
        {rb !== null && <BufferLength obs={obs} />}
        {note && <p className="muted small">{note}</p>}
        {hl.error && <p className="error-text small" role="alert">{hl.error}</p>}

        <div className="row">
          <div className="seg" role="group" aria-label="Show highlights">
            <button aria-pressed={filter === "match"} onClick={() => setFilter("match")}>{live ? live.code : "This match"}</button>
            <button aria-pressed={filter === "starred"} onClick={() => setFilter("starred")}>Starred</button>
            <button aria-pressed={filter === "plays"} onClick={() => setFilter("plays")} title="Clips tagged as a good play by a team or a player">Good plays ({plays})</button>
            <button aria-pressed={filter === "all"} onClick={() => setFilter("all")}>All ({hl.items.length})</button>
          </div>
          <span className="spacer" />
          {filter === "match" && live && <button className="btn btn-sm" disabled={!!hl.playing || !clipsOf(hl.items, live, "all").length} onClick={() => loop(live, "all")}><Repeat size={14} /> Loop whole series</button>}
        </div>

        {groups.length === 0 ? (
          <p className="muted small">{filter === "match" ? `No clips for ${live?.code ?? current} yet.` : "Nothing here yet."}</p>
        ) : groups.map((g) => (
          <div key={g.key} className="hl-group">
            <div className="hl-group-head">
              <b>{g.title}</b>
              <span className="muted xs">{g.clips.length} clip{g.clips.length === 1 ? "" : "s"}</span>
              <span className="spacer" />
              {g.s && g.game !== "old" && (
                <button className="btn btn-sm" disabled={!!hl.playing} onClick={() => loop(g.s!, g.game as number | null)} title="Play these clips over and over until Stop">
                  <Repeat size={14} /> Loop
                </button>
              )}
            </div>
            <ul className="hl-list">
              {g.clips.map((h) => {
                const sr = seriesOf(h.series_id);
                return (
                  <li key={h.id} className={`hl-row ${hl.playing?.id === h.id ? "is-playing" : ""}`}>
                    <span className="hl-time mono">{new Date(h.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                    <div className="hl-main">
                      <LabelInput value={h.label ?? ""} onCommit={(v) => hl.update(h.id, { label: v || null })} />
                      <span className="muted xs">
                        {[h.seconds && `${h.seconds}s`, !sr && h.match_label, !sr && h.game_number && `Game ${h.game_number}`, h.scene, h.stream_timecode && `stream ${h.stream_timecode}`].filter(Boolean).join(" · ")}
                      </span>
                    </div>
                    <PlayTagSelect h={h} s={sr} hl={hl} counts={counts} />
                    {sr && (
                      <select className="select hl-game" value={h.game ?? 0} aria-label="Which game this clip is from" title="Tagged wrong? Move it to another game"
                        onChange={(e) => { const n = Number(e.target.value) || null; hl.update(h.id, { game: n, game_number: n }, `Clip moved to ${sr.code} ${n ? `game ${n}` : "between games"}`); }}>
                        <option value={0}>Between games</option>
                        {Array.from({ length: sr.best_of }, (_, i) => <option key={i} value={i + 1}>Game {i + 1}</option>)}
                      </select>
                    )}
                    <button className="btn btn-sm" disabled={!!hl.playing} onClick={() => hl.playList([h], { slow: hl.slow })} aria-label="Play on stream"><Play size={14} /> Play on air</button>
                    <button className={`btn btn-icon btn-sm ${h.starred ? "hl-star-on" : "btn-ghost"}`} aria-pressed={h.starred} aria-label={h.starred ? "Unstar" : "Star for the reel"}
                      onClick={() => hl.update(h.id, { starred: !h.starred })}>
                      <Star size={16} fill={h.starred ? "currentColor" : "none"} />
                    </button>
                    <button className="btn btn-ghost btn-icon btn-sm" aria-label="Remove (can be undone)" title="Remove from the list (Undo brings it back; the file stays on the OBS PC)" onClick={() => hl.remove(h)}><Trash2 size={15} /></button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * "Good play by…": the team (a team play) or the player who made the play. Only the clip's two teams
 * (every team for clips without a series). Undo puts the old tag back.
 */
/**
 * Showcase: pick a team or a player with good plays, or a whole set or one game of it (every clip saved
 * in it), then Play (once) or Loop.
 */
function ShowcasePicker({ hl, counts, onNote }: { hl: HL; counts: ReturnType<typeof showcaseCounts>; onNote: (m: string) => void }) {
  const [v, setV] = useState("");
  const teamOpts = [...counts.teams.entries()].map(([team, n]) => ({ v: `t:${team}`, label: `${hl.showcaseName({ team })} (${n})` }));
  const playerOpts = [...counts.players.entries()].map(([player, n]) => ({ v: `p:${player}`, label: `${hl.showcaseName({ player })} (${n})` }));
  // sets with clips (the one on air first, then in schedule order), each followed by its games that have clips
  const sets = (hl.series ?? [])
    .filter((s) => hl.items.some((h) => h.series_id === s.id))
    .sort((a, b) => Number(b.id === hl.live?.id) - Number(a.id === hl.live?.id) || a.position - b.position)
    .map((s) => ({
      s, n: clipsOf(hl.items, s, "all").length,
      games: Array.from({ length: s.best_of }, (_, i) => i + 1).map((g) => ({ g, n: clipsOf(hl.items, s, g).length })).filter((x) => x.n > 0),
    }));
  if (!teamOpts.length && !sets.length) return null;
  const go = (loop: boolean) => {
    try {
      if (v.startsWith("t:") || v.startsWith("p:")) {
        onNote(hl.showcase(v.startsWith("t:") ? { team: Number(v.slice(2)) } : { player: v.slice(2) }, { loop }));
        return;
      }
      // s:<series id> (the whole set) or g:<series id>:<game>
      const [kind, id, g] = v.split(":");
      const s = hl.series?.find((x) => x.id === id);
      if (!s) return;
      const game = kind === "g" ? Number(g) : "all";
      if (loop) { onNote(hl.loop(s.id, game)); return; }
      const list = clipsOf(hl.items, s, game);
      if (!list.length) throw new Error(`No clips for ${loopName(s, game)} yet.`);
      hl.playList(list, { reel: `Highlights · ${loopName(s, game)}` });
      onNote(`Playing ${list.length} clip${list.length === 1 ? "" : "s"} of ${loopName(s, game)}, then cutting back.`);
    } catch (e) { onNote((e as Error).message); }
  };
  return (
    <span className="hl-showcase" title="A team's or player's good plays (clips tagged Good play by…), or every clip of a set or of one game: oldest first, with the name on the replay badge">
      <select className="input input-sm" value={v} onChange={(e) => setV(e.target.value)} aria-label="Showcase">
        <option value="">Showcase…</option>
        {teamOpts.length > 0 && <optgroup label="Teams (good plays)">{teamOpts.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}</optgroup>}
        {playerOpts.length > 0 && <optgroup label="Players (good plays)">{playerOpts.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}</optgroup>}
        {sets.length > 0 && <optgroup label="Sets and games (every clip)">
          {sets.flatMap(({ s, n, games }) => [
            <option key={s.id} value={`s:${s.id}`}>{s.code} · whole set ({n})</option>,
            ...games.map(({ g, n: gn }) => <option key={`${s.id}:${g}`} value={`g:${s.id}:${g}`}>{"   "}{s.code} · game {g} ({gn})</option>),
          ])}
        </optgroup>}
      </select>
      <button className="btn" disabled={!v} onClick={() => go(false)}><Play size={14} /> Play</button>
      <button className="btn" disabled={!v} onClick={() => go(true)} title="Over and over until Stop"><Repeat size={14} /> Loop</button>
    </span>
  );
}

function PlayTagSelect({ h, s, hl, counts }: { h: Highlight; s: Series | null; hl: HL; counts: ReturnType<typeof showcaseCounts> }) {
  const opts = tagTeams(s, hl.series ?? [], hl.teams);
  const value = tagValue(h);
  const text = tagText(h, hl.teams);
  const n = (x: number) => (x ? ` · ${x}` : "");
  return (
    <select className={`select hl-play${value ? " is-set" : ""}`} value={value} aria-label="Good play by (team or player)"
      title={text ? `Good play: ${text}. It goes into their showcase reel.` : "Tag a good play: which team or player made it (for their showcase reel)"}
      onChange={(e) => {
        const tag = parseTagValue(e.target.value);
        const patch = { play_team: tag?.team ?? null, play_player: tag?.player ?? null };
        const name = h.label || "Highlight";
        hl.update(h.id, patch, tag ? `“${name}” tagged as a good play by ${tagText(patch, hl.teams)}` : `“${name}”: good play tag removed`);
      }}>
      <option value="">Good play by…</option>
      {value && !opts.some((o) => value === `t:${o.team}` || value.startsWith(`p:${o.team}:`)) && <option value={value}>{text}</option>}
      {opts.map(({ team, t }) => (
        <optgroup key={team} label={t.name}>
          <option value={`t:${team}`}>{t.name} (team play){n(counts.teams.get(team) ?? 0)}</option>
          {t.players.map((p) => <option key={p.user_id} value={`p:${team}:${p.user_id}`}>{p.name}{n(counts.players.get(p.user_id) ?? 0)}</option>)}
        </optgroup>
      ))}
      {value && <option value="">Remove the tag</option>}
    </select>
  );
}

const LENGTHS = [60, 90, 120, 180, 300];

/**
 * How much the buffer keeps = OBS's "Maximum Replay Time" (a profile setting): the
 * longest clip possible. Set it once (2 min is plenty); clip buttons pick the length.
 * OBS reads it when the buffer starts, so changing it restarts the buffer.
 */
function BufferLength({ obs }: { obs: Obs }) {
  const [secs, setSecs] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const call = obs.obs.call.bind(obs.obs);

  /** Which settings section OBS uses (Simple / Advanced output) and the current length. */
  const read = async () => {
    const mode = (await call("GetProfileParameter", { parameterCategory: "Output", parameterName: "Mode" })).parameterValue;
    const c = mode === "Advanced" ? "AdvOut" : "SimpleOutput";
    const v = (await call("GetProfileParameter", { parameterCategory: c, parameterName: "RecRBTime" })).parameterValue;
    setSecs(Number(v ?? 0) || 20);
    return c;
  };
  // Re-read whenever OBS (re)connects: a read before the connection was up used to
  // leave every button disabled until a page reload.
  useEffect(() => {
    if (obs.status !== "connected") return;
    setMsg(null);
    read().catch((e: any) => setMsg(`Couldn’t read the clip length: ${e?.message ?? e}`));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [obs.obs, obs.status]);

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
    if (next === secs) return;
    const running = obs.info.replayBuffer === true;
    if (running && !(await ask(`Keep the last ${next} s in the buffer? It restarts, so what it recorded so far is dropped.`))) return;
    setBusy(true);
    setMsg(null);
    try {
      const cat = (await read().catch(() => null)) ?? "SimpleOutput";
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
        // another dashboard may already have restarted it (that's fine: the new length is set)
        await call("StartReplayBuffer").catch(async (e) => {
          if (!(await call("GetReplayBufferStatus")).outputActive) throw e;
        });
        await on;
      }
      setSecs(next);
      setMsg(running ? `The buffer now keeps ${next} s (restarted just now).` : `The buffer will keep ${next} s.`);
    } catch (e: any) {
      setMsg(`Couldn’t change it: ${e?.message ?? e}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="hl-length">
      <span className="hl-length-label"><Timer size={15} /> Buffer keeps</span>
      <div className="seg" role="group" aria-label="Replay buffer length">
        {LENGTHS.map((n) => (
          <button key={n} aria-pressed={secs === n} disabled={busy || obs.status !== "connected"} onClick={() => apply(n)}>{n >= 120 ? `${n / 60} min` : `${n}s`}</button>
        ))}
      </div>
      {secs !== null && secs < Math.max(...CLIP_LENGTHS) && <span className="pill pill-warn">Only {secs}s: longer clips get cut short</span>}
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
