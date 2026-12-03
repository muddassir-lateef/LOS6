import OBSWebSocket, { EventSubscription } from "obs-websocket-js";
import { useCallback, useEffect, useRef, useState } from "react";

export const SLOT_PREFIX = "LOS6 [slot] ";
/** Camera slot + decorative frame, grouped so they move and resize as one item. */
export const FRAME_PREFIX = "LOS6 [frame] ";
/** The rotating centre camera's fade layer (lib/centerCam.ts): the same cameras, faded in over the slot on a change. */
export const CENTER_FADE_SCENE = "LOS6 [fade] Center";
export const CENTER_FADE_FILTER = "LOS6 Fade";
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

/** host is a name/IP (ws://host:port) or a full ws:// or wss:// address; remote = obs_hosts id (LOS6 Connector). */
export type ObsConnection = { host: string; port: number; password: string; remote?: string };

export function useObs() {
  const obsRef = useRef(new OBSWebSocket());
  const obs = obsRef.current;
  const [status, setStatus] = useState<ObsStatus>("disconnected");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<ObsInfo>(EMPTY);
  const set = (p: Partial<ObsInfo>) => setInfo((i) => ({ ...i, ...p }));
  // obs-websocket-js closes the old socket at the start of every connect(), and a failed
  // attempt closes too: those fire ConnectionClosed like a real drop. While we're inside
  // our own attempt (or disconnecting on purpose), closes are expected and ignored.
  const inAttempt = useRef(false);

  const refreshScenes = useCallback(async () => {
    const r = await obs.call("GetSceneList");
    // OBS returns the bottom scene first; flip to match the OBS UI.
    const names = (r.scenes as { sceneName: string; sceneIndex: number }[])
      .sort((a, b) => b.sceneIndex - a.sceneIndex)
      .map((s) => s.sceneName);
    set({
      // our building blocks (slots, frames, the fade layer) aren't scenes to put on air
      scenes: names.filter((n) => !n.startsWith("LOS6 [")),
      program: r.currentProgramSceneName as string,
      preview: (r.currentPreviewSceneName as string) ?? null,
    });
    const slots: Slot[] = [];
    for (const scene of names.filter((n) => n.startsWith(SLOT_PREFIX))) {
      // a rebuild removes scenes while this runs: skip any that just went away
      const sceneItems = await obs.call("GetSceneItemList", { sceneName: scene }).then((r) => r.sceneItems, () => null);
      if (!sceneItems) continue;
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
        if (inAttempt.current) return;
        setStatus("disconnected");
        if (e?.code && e.code !== 1000) setError(`Connection closed (${e.code}${e.message ? `: ${e.message}` : ""})`);
      }),
    ];
    return () => offs.forEach((f) => f());
  }, [obs, refreshScenes, refreshAudio]);

  // Keep-alive: proxies (the connector's Cloudflare tunnel) drop websockets that sit
  // idle for ~100 s, e.g. while an admin is just looking at the Setup tab.
  useEffect(() => {
    if (status !== "connected") return;
    const t = setInterval(() => { obs.call("GetVersion").catch(() => {}); }, 25_000);
    return () => clearInterval(t);
  }, [obs, status]);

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

  // For a remote OBS PC (LOS6 Connector): looks up its current tunnel address, so a
  // dropped connection can follow the connector to a new address on its own.
  const resolver = useRef<null | (() => Promise<ObsConnection | null>)>(null);
  const retry = useRef<ReturnType<typeof setTimeout>>(undefined);
  const retrying = useRef(false); // only one reconnect loop at a time
  const lastCode = useRef<number | null>(null); // the last failed attempt's close code (4007–4009: OBS said no to the password)

  /** One attempt; true when connected. */
  const attempt = useCallback(
    async (c: ObsConnection): Promise<boolean> => {
      const direct = /^wss?:\/\//i.test(c.host.trim());
      // The online hub (https) may only open insecure ws:// to this same computer;
      // anything else needs a secure wss:// address (e.g. a connector tunnel).
      if (location.protocol === "https:" && !direct && !isLoopback(c.host)) {
        setError(REMOTE_FROM_HTTPS);
        return false;
      }
      if (location.protocol === "https:" && /^ws:\/\//i.test(c.host.trim())) {
        setError(REMOTE_FROM_HTTPS);
        return false;
      }
      // "localhost" can resolve to IPv6 (::1) first, where OBS may not listen: try 127.0.0.1 too.
      const urls = direct
        ? [c.host.trim().replace(/\/$/, "")]
        : (c.host.trim().toLowerCase() === "localhost" ? ["127.0.0.1", "localhost"] : [c.host.trim()]).map((h) => `ws://${h}:${c.port}`);
      let last: any;
      inAttempt.current = true;
      try {
        for (const url of urls) {
          try {
            // All + the level meters (for the mic meters and the "mic silent" warning, lib/meters.ts)
            await obs.connect(url, c.password || undefined, { eventSubscriptions: EventSubscription.All | EventSubscription.InputVolumeMeters });
            inAttempt.current = false;
            setStatus("connected");
            setError(null);
            await refreshAll();
            return true;
          } catch (e: any) {
            last = e;
            if (e?.code === 4009 || e?.code === 4008 || e?.code === 4007) break; // reached OBS: password problem
          }
        }
      } finally {
        inAttempt.current = false;
      }
      lastCode.current = last?.code ?? null;
      setError(explain(last, c));
      return false;
    },
    [obs, refreshAll],
  );

  const connect = useCallback(
    async (c: ObsConnection, follow?: () => Promise<ObsConnection | null>) => {
      clearTimeout(retry.current);
      retrying.current = false;
      resolver.current = follow ?? null;
      setStatus("connecting");
      setError(null);
      if (await attempt(c)) return;
      // A remote OBS PC that didn't answer: a connector that has just started has a brand-new tunnel address,
      // which can take up to a minute to work (and a browser that looked it up too early keeps failing for a
      // bit). Keep trying for ~90 s, looking up its latest address each time. A password problem stops at once.
      const pw = lastCode.current === 4007 || lastCode.current === 4008 || lastCode.current === 4009;
      if (!follow || pw) { setStatus("disconnected"); return; }
      retrying.current = true;
      let tries = 1;
      const again = async () => {
        if (resolver.current !== follow || !retrying.current) return;
        tries++;
        const next = await follow().catch(() => null);
        if (next && (await attempt(next))) { retrying.current = false; return; }
        const nopw = lastCode.current === 4007 || lastCode.current === 4008 || lastCode.current === 4009;
        if (nopw || tries >= 18) {
          retrying.current = false;
          setStatus("disconnected");
          if (!nopw) setError(next
            ? "Couldn't reach the OBS PC for 90 seconds. Check the LOS6 Connector window there shows “Online”; if it does, close it and run it again (it gets a fresh address), then Connect."
            : "That OBS PC is offline: its LOS6 Connector window isn't running (or lost the internet).");
          return;
        }
        waiting(tries);
        retry.current = setTimeout(again, 5000);
      };
      const waiting = (n: number) => setError(`The OBS PC didn't answer yet: a connector that just started can take up to a minute. Trying again (${n + 1} of 18)…`);
      waiting(tries);
      retry.current = setTimeout(again, 5000);
    },
    [attempt],
  );

  const disconnect = useCallback(() => {
    resolver.current = null;
    retrying.current = false;
    clearTimeout(retry.current);
    obs.disconnect();
  }, [obs]);

  // Lost a remote OBS PC: keep looking up its address and reconnecting for a while.
  useEffect(() => {
    const onClosed = () => {
      // our own connect()/failed attempt, or already reconnecting: not a new drop
      if (!resolver.current || inAttempt.current || retrying.current) return;
      retrying.current = true;
      let tries = 0;
      const again = async () => {
        if (!resolver.current || !retrying.current) {
          retrying.current = false;
          return;
        }
        tries++;
        setStatus("connecting");
        setError(`Lost the connection to OBS. Reconnecting (try ${tries})…`);
        const c = await resolver.current().catch(() => null);
        if (c && (await attempt(c))) {
          retrying.current = false;
          return;
        }
        if (tries >= 40) {
          retrying.current = false;
          setStatus("disconnected");
          setError("Couldn't reconnect to the OBS PC. Check that the LOS6 Connector window is still open there.");
          resolver.current = null;
          return;
        }
        retry.current = setTimeout(again, 4000);
      };
      retry.current = setTimeout(again, 2000);
    };
    obs.on("ConnectionClosed", onClosed);
    return () => {
      obs.off("ConnectionClosed", onClosed);
      clearTimeout(retry.current);
    };
  }, [obs, attempt]);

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
    return /^wss:/i.test(c.host.trim())
      ? `Couldn't reach OBS through ${c.host}. Check the LOS6 Connector window on the OBS PC is open and shows “Online”.`
      : location.protocol === "https:"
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
