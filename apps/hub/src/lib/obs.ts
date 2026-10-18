import OBSWebSocket, { EventSubscription } from "obs-websocket-js";
import { useCallback, useEffect, useRef, useState } from "react";

export const SLOT_PREFIX = "LOS6 [slot] ";
/** Camera slot + decorative frame, grouped so they move and resize as one item. */
export const FRAME_PREFIX = "LOS6 [frame] ";
export const SCENE_PREFIX = "LOS6 · ";

export type SlotItem = { id: number; source: string; enabled: boolean };
export type Slot = { scene: string; label: string; items: SlotItem[] };
export type AudioInput = { name: string; kind: string; muted: boolean; volumeDb: number };

export type ObsInfo = {
  scenes: string[];          // in OBS UI order (top first), slot scenes excluded
  program: string | null;
  preview: string | null;
  studioMode: boolean;
  transitions: string[];
  transition: string | null;
  streaming: boolean;
  recording: boolean;
  /** null = the Replay Buffer isn't enabled in OBS settings (Output → Replay Buffer). */
  replayBuffer: boolean | null;
  streamTime: string | null;
  slots: Slot[];
  audio: AudioInput[];
  canvas: { width: number; height: number };
};

const EMPTY: ObsInfo = {
  scenes: [], program: null, preview: null, studioMode: false, transitions: [], transition: null,
  streaming: false, recording: false, replayBuffer: null, streamTime: null, slots: [], audio: [], canvas: { width: 1920, height: 1080 },
};

export type ObsStatus = "disconnected" | "connecting" | "connected";

export type ObsConnection = { host: string; port: number; password: string };

export function useObs() {
  const obsRef = useRef(new OBSWebSocket());
  const obs = obsRef.current;
  const [status, setStatus] = useState<ObsStatus>("disconnected");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<ObsInfo>(EMPTY);
  const set = (p: Partial<ObsInfo>) => setInfo((i) => ({ ...i, ...p }));

  const refreshScenes = useCallback(async () => {
    const r = await obs.call("GetSceneList");
    // OBS returns the bottom scene first; flip to match the OBS UI.
    const names = (r.scenes as { sceneName: string; sceneIndex: number }[])
      .sort((a, b) => b.sceneIndex - a.sceneIndex)
      .map((s) => s.sceneName);
    set({
      scenes: names.filter((n) => !n.startsWith(SLOT_PREFIX) && !n.startsWith(FRAME_PREFIX)),
      program: r.currentProgramSceneName as string,
      preview: (r.currentPreviewSceneName as string) ?? null,
    });
    const slots: Slot[] = [];
    for (const scene of names.filter((n) => n.startsWith(SLOT_PREFIX))) {
      const { sceneItems } = await obs.call("GetSceneItemList", { sceneName: scene });
      slots.push({
        scene,
        label: scene.slice(SLOT_PREFIX.length),
        items: (sceneItems as any[]).map((it) => ({ id: it.sceneItemId, source: it.sourceName, enabled: it.sceneItemEnabled })),
      });
    }
    set({ slots });
  }, [obs]);

  const refreshAudio = useCallback(async () => {
    const { inputs } = await obs.call("GetInputList");
    const audio: AudioInput[] = [];
    for (const inp of inputs as { inputName: string; inputKind: string }[]) {
      try {
        const { inputMuted } = await obs.call("GetInputMute", { inputName: inp.inputName });
        const { inputVolumeDb } = await obs.call("GetInputVolume", { inputName: inp.inputName });
        audio.push({ name: inp.inputName, kind: inp.inputKind, muted: inputMuted, volumeDb: inputVolumeDb });
      } catch {
        // not an audio source
      }
    }
    set({ audio });
  }, [obs]);

  const refreshTransitions = useCallback(async () => {
    const r = await obs.call("GetSceneTransitionList");
    set({
      transitions: (r.transitions as { transitionName: string }[]).map((t) => t.transitionName),
      transition: r.currentSceneTransitionName as string,
    });
  }, [obs]);

  const refreshAll = useCallback(async () => {
    const [studio, stream, record, video] = await Promise.all([
      obs.call("GetStudioModeEnabled"),
      obs.call("GetStreamStatus"),
      obs.call("GetRecordStatus"),
      obs.call("GetVideoSettings"),
    ]);
    let replayBuffer: boolean | null = null;
    try {
      replayBuffer = (await obs.call("GetReplayBufferStatus")).outputActive;
    } catch {
      // not enabled in OBS settings
    }
    set({
      studioMode: studio.studioModeEnabled,
      streaming: stream.outputActive,
      recording: record.outputActive,
      replayBuffer,
      canvas: { width: video.baseWidth, height: video.baseHeight },
    });
    await Promise.all([refreshScenes(), refreshTransitions(), refreshAudio()]);
  }, [obs, refreshScenes, refreshTransitions, refreshAudio]);

  // OBS events -> local mirror
  useEffect(() => {
    const on = (ev: string, fn: (d: any) => void) => {
      obs.on(ev as any, fn);
      return () => obs.off(ev as any, fn);
    };
    const offs = [
      on("CurrentProgramSceneChanged", (d) => set({ program: d.sceneName })),
      on("CurrentPreviewSceneChanged", (d) => set({ preview: d.sceneName })),
      on("StudioModeStateChanged", async (d) => {
        set({ studioMode: d.studioModeEnabled });
        if (d.studioModeEnabled) refreshScenes();
      }),
      on("SceneListChanged", () => refreshScenes()),
      on("SceneNameChanged", () => refreshScenes()),
      on("SceneItemCreated", () => refreshScenes()),
      on("SceneItemRemoved", () => refreshScenes()),
      on("SceneItemEnableStateChanged", (d) =>
        setInfo((i) => ({
          ...i,
          slots: i.slots.map((s) =>
            s.scene !== d.sceneName ? s : { ...s, items: s.items.map((it) => (it.id === d.sceneItemId ? { ...it, enabled: d.sceneItemEnabled } : it)) },
          ),
        })),
      ),
      on("CurrentSceneTransitionChanged", (d) => set({ transition: d.transitionName })),
      on("StreamStateChanged", (d) => set({ streaming: d.outputActive, ...(d.outputActive ? {} : { streamTime: null }) })),
      on("RecordStateChanged", (d) => set({ recording: d.outputActive })),
      on("ReplayBufferStateChanged", (d) => set({ replayBuffer: d.outputActive })),
      on("InputCreated", () => refreshAudio()),
      on("InputRemoved", () => refreshAudio()),
      on("InputMuteStateChanged", (d) =>
        setInfo((i) => ({ ...i, audio: i.audio.map((a) => (a.name === d.inputName ? { ...a, muted: d.inputMuted } : a)) })),
      ),
      on("InputVolumeChanged", (d) =>
        setInfo((i) => ({ ...i, audio: i.audio.map((a) => (a.name === d.inputName ? { ...a, volumeDb: d.inputVolumeDb } : a)) })),
      ),
      on("ConnectionClosed", (e) => {
        setStatus("disconnected");
        if (e?.code && e.code !== 1000) setError(`Connection closed (${e.code}${e.message ? `: ${e.message}` : ""})`);
      }),
    ];
    return () => offs.forEach((f) => f());
  }, [obs, refreshScenes, refreshAudio]);

  // Stream clock while live
  useEffect(() => {
    if (status !== "connected" || !info.streaming) return;
    const t = setInterval(async () => {
      try {
        const s = await obs.call("GetStreamStatus");
        set({ streamTime: (s.outputTimecode as string).split(".")[0] });
      } catch {}
    }, 1000);
    return () => clearInterval(t);
  }, [obs, status, info.streaming]);

  const connect = useCallback(
    async (c: ObsConnection) => {
      setStatus("connecting");
      setError(null);
      // The online hub (https) may only open ws:// to this same computer: browsers block
      // insecure connections from https pages to anything else.
      if (location.protocol === "https:" && !isLoopback(c.host)) {
        setStatus("disconnected");
        setError(REMOTE_FROM_HTTPS);
        return;
      }
      // "localhost" can resolve to IPv6 (::1) first, where OBS may not listen: try 127.0.0.1 too.
      const hosts = c.host.trim().toLowerCase() === "localhost" ? ["127.0.0.1", "localhost"] : [c.host.trim()];
      let last: any;
      for (const host of hosts) {
        try {
          await obs.connect(`ws://${host}:${c.port}`, c.password || undefined, {
            eventSubscriptions: EventSubscription.All,
          });
          setStatus("connected");
          await refreshAll();
          return;
        } catch (e: any) {
          last = e;
          if (e?.code === 4009 || e?.code === 4008 || e?.code === 4007) break; // reached OBS: password problem
        }
      }
      setStatus("disconnected");
      setError(explain(last, c));
    },
    [obs, refreshAll],
  );

  const disconnect = useCallback(() => obs.disconnect(), [obs]);

  return { obs, status, error, info, connect, disconnect, refreshAll };
}

export type Obs = ReturnType<typeof useObs>;

const isLoopback = (host: string) => /^(localhost|127\.\d+\.\d+\.\d+|\[?::1\]?)$/i.test(host.trim());

const REMOTE_FROM_HTTPS =
  "The online hub can only connect to OBS running on this same computer (host: localhost). " +
  "Browsers block it from reaching other PCs on the network. Open the hub on the OBS computer, " +
  "or run the hub locally (npm run dev) to control OBS on another PC.";

function explain(e: any, c: ObsConnection) {
  const code = e?.code;
  if (code === 4009) return "Wrong password. Copy it from OBS → Tools → WebSocket Server Settings → Show Connect Info.";
  if (code === 4008 || code === 4007) return "OBS needs a password. Enter the one from Show Connect Info.";
  if (code === 1006 || !e?.message) {
    const base = `Couldn't reach OBS at ws://${c.host}:${c.port}. Check: OBS is open (version 28 or newer), Tools → WebSocket Server Settings → “Enable WebSocket server” is ticked, and the port matches.`;
    return location.protocol === "https:"
      ? `${base} On the online hub the browser also has to allow it: click the icon left of the address bar → allow “Local network access” (Chrome/Edge), then reload the page. Brave: turn Shields off for this site.`
      : base;
  }
  return e.message;
}

/** Grab a JPEG of a scene or source as a data URL (null if it can't render). */
export async function screenshot(obs: OBSWebSocket, sourceName: string, width: number): Promise<string | null> {
  try {
    const r = await obs.call("GetSourceScreenshot", {
      sourceName,
      imageFormat: "jpg",
      imageWidth: width,
      imageCompressionQuality: 60,
    });
    return r.imageData as string;
  } catch {
    return null;
  }
}
