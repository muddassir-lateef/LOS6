import { useEffect, useRef, useState } from "react";
import { supabase } from "./auth";
import { PUBLIC_SITE, SITE_URL } from "./site";

export type Camera = {
  id: string;
  name: string;
  /** "test" renders a moving test pattern so layouts can be tried without real cameras. */
  kind: "test" | "vdo";
  streamId: string;
  color: string;
  /** Which room it's in (groups the cameras in Setup and On air). */
  room?: string;
  /** A player webcam: the seat it faces (A1–A3, B1–B3). The player-cam strip names it after whoever sits there. */
  seat?: string;
  /** "light": 720p at ~2 Mbps, for webcams shown small (the player cams). Default: full (1080p, 6 Mbps). */
  quality?: "full" | "light";
  /** Sends its mic too (for a team's comms). Off: video only, so a cabin's other webcams don't double the voices. Default on. */
  mic?: boolean;
};

/** The rooms, in the order they're listed. */
export const ROOMS = ["Cabin A", "Cabin B", "Room 3", "Casting room", "Lounge"] as const;
/** Cameras grouped by room (the kit's order; cameras with no room last, as "Other"). */
export function camerasByRoom(cams: Camera[]): { room: string; cams: Camera[] }[] {
  const rooms = [...ROOMS, ...new Set(cams.map((c) => c.room).filter((r): r is string => !!r && !(ROOMS as readonly string[]).includes(r)))];
  const out = rooms.map((room) => ({ room, cams: cams.filter((c) => c.room === room) }));
  const other = cams.filter((c) => !c.room);
  return [...out, { room: "Other", cams: other }].filter((g) => g.cams.length);
}
export const SEATS = ["A1", "A2", "A3", "B1", "B2", "B3"] as const;
export type Seat = (typeof SEATS)[number];

/**
 * A team room's voice comms, as a VDO.Ninja audio feed. By default it's the mic
 * of that room's camera device (same stream id); set a separate stream id to use
 * another device, e.g. a laptop in the team's Discord call sharing its audio.
 */
export type Comms = {
  team: "A" | "B";
  source: "camera" | "custom";
  cameraId: string;       // which camera's mic, when source = camera
  streamId: string;       // when source = custom
};

/** Smooth program monitor: OBS Virtual Camera -> VDO.Ninja -> dashboard, instead of screenshots. */
export type Monitor = { enabled: boolean; streamId: string };

export type HubConfig = {
  cameras: Camera[];
  monitor: Monitor;
  comms: Comms[];
  vdoPassword: string;
  /** Where OBS / TVs load overlays from. Must be reachable from the OBS machine. */
  overlayBase: string;
  obs: { host: string; port: number; password: string; remote?: string };
  /** Which OBS audio input plays which part (caster mics, game sound, music). See lib/sceneProfiles.ts. */
  audioRoles?: Record<string, "casters" | "game" | "music" | "none">;
  /** Per-scene audio, overriding the defaults: scene label → role → live or muted. */
  sceneAudio?: Record<string, Partial<Record<"casters" | "game" | "music", boolean>>>;
  /** Per-scene, per-input exceptions to the roles: scene label → OBS input name → always live (true) or muted (false). */
  sceneInputs?: Record<string, Record<string, boolean>>;
  /** Switching a scene also sets the mics (default on). */
  autoAudio?: boolean;
  /** Per-scene volume: scene label → OBS input name → dB, set when the scene goes on air (missing: the fader is left alone). */
  sceneVolumes?: Record<string, Record<string, number>>;
  /** Per-scene fade: scene label → ms for sounds coming up and going down on a cut to it (missing/0: instant). */
  sceneFades?: Record<string, number>;
  /** Per-scene transition into it: stinger / fade / cut (missing: the stinger). The Replay scene always cuts. See lib/sceneProfiles.ts. */
  sceneTransitions?: Record<string, "stinger" | "fade" | "cut">;
  /**
   * Where the caster mic comes from. "pc" (default): a mic plugged into the OBS PC (USB, or
   * XLR through an interface), added in OBS by hand. "vdo": a phone/laptop at the desk sends it
   * over VDO.Ninja, and Setup adds "LOS6 Caster Mic" to every scene. Either way it's tagged
   * "Caster mics" and follows the scenes (lib/sceneProfiles.ts).
   */
  casterMic?: { source: "pc" | "vdo"; streamId: string };
  /** During a replay something stays on in the top-right corner (default on): the live game, */
  replayPip?: boolean;
  /** ...or, with "casters", the casters' camera (the Desk slot) instead. */
  replayCornerCam?: "game" | "casters";
};

export const DEFAULT_CASTER_MIC = { source: "pc" as const, streamId: "los6_castermic" };
/** OBS input for the VDO.Ninja caster mic, and for the game's own sound (Application Audio Capture). */
export const CASTER_MIC_INPUT = "LOS6 Caster Mic";
export const GAME_SOUND_INPUT = "LOS6 Game Sound";

const KEY = "los6.config";

/**
 * The LOS6 kit: 11 cameras in 5 rooms. A webcam on each player's monitor (A1–A3, B1–B3, light
 * quality, only A2's and B2's mics on: they carry the comms), the face-off camera at the end of
 * the glass between the cabins, Room 3 (warm-up and the captains' draft), the casters, and in the
 * lounge the crowd Insta360 and the roaming camera. The OBS slots pick their camera by id
 * (lib/setup.ts SLOTS).
 */
const seatCam = (seat: Seat, color: string): Camera =>
  ({ id: seat.toLowerCase(), name: `Seat ${seat}`, kind: "vdo", streamId: `los6_seat_${seat.toLowerCase()}`, color, room: seat[0] === "A" ? "Cabin A" : "Cabin B", seat, quality: "light", mic: seat.endsWith("2") });
export const LOS6_CAMERAS: Camera[] = [
  seatCam("A1", "#1d4ed8"), seatCam("A2", "#2563eb"), seatCam("A3", "#60a5fa"),
  { id: "faceoff", name: "Face-off cam", kind: "vdo", streamId: "los6_faceoff", color: "#0f766e", room: "Cabin A" },
  seatCam("B1", "#b91c1c"), seatCam("B2", "#dc2626"), seatCam("B3", "#f87171"),
  { id: "room3", name: "Room 3 cam", kind: "vdo", streamId: "los6_room3", color: "#b45309", room: "Room 3" },
  { id: "casters", name: "Casters cam", kind: "vdo", streamId: "los6_casters", color: "#7c3aed", room: "Casting room" },
  { id: "crowd", name: "Crowd Insta360", kind: "vdo", streamId: "los6_crowd", color: "#059669", room: "Lounge" },
  { id: "roaming", name: "Roaming cam", kind: "vdo", streamId: "los6_roaming", color: "#be185d", room: "Lounge" },
];

const TEST_CAMERAS: Camera[] = LOS6_CAMERAS.map((c) => ({ ...c, kind: "test" }));

export const DEFAULT_COMMS: Comms[] = [
  // the middle seat's webcam: closest to all three voices (the other webcams send no sound)
  { team: "A", source: "camera", cameraId: "a2", streamId: "los6_commsA" },
  { team: "B", source: "camera", cameraId: "b2", streamId: "los6_commsB" },
];

/**
 * VDO.Ninja stream ids are global: every hub using "los6_a_main" would fight over the
 * same stream. A password makes VDO.Ninja hash the ids, so each hub gets its own
 * private namespace. Generated once per browser; the push/view links include it.
 */
export function newVdoPassword() {
  const b = new Uint8Array(8);
  crypto.getRandomValues(b);
  return "los6" + [...b].map((x) => x.toString(36).padStart(2, "0")).join("").slice(0, 10);
}

/** The deployed hub. Overlays work from there on any OBS PC (their state is in Supabase). */
export const PUBLIC_HUB = PUBLIC_SITE;
const isLocal = (url: string) => /^https?:\/\/(localhost|127\.|\[::1\])/.test(url);
const defaultOverlayBase = () => (isLocal(location.origin) ? PUBLIC_HUB : SITE_URL);

/** JSON with sorted keys: Postgres jsonb reorders keys, so plain JSON.stringify of the
 * same config differs between what we sent and what comes back. */
const stable = (v: unknown): string =>
  JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));

/** Everything but the OBS connection is shared between admins (hub_config). */
type Shared = Omit<HubConfig, "obs">;
const shared = ({ obs: _obs, ...rest }: HubConfig): Shared => rest;

function defaults(): HubConfig {
  return {
    cameras: TEST_CAMERAS,
    comms: DEFAULT_COMMS,
    monitor: { enabled: false, streamId: "los6_program" },
    vdoPassword: newVdoPassword(),
    overlayBase: defaultOverlayBase(),
    obs: { host: "localhost", port: 4455, password: "" },
  };
}

/**
 * The broadcast setup (cameras, comms, VDO.Ninja password, overlay address) is one
 * shared row for all admins, kept in sync live, so two dashboards never fight over
 * OBS. Only the OBS connection (host/port/password) stays on this device.
 * localStorage keeps a copy so the page opens instantly and works offline.
 */
export function useConfig() {
  const [config, setConfig] = useState<HubConfig>(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return defaults();
      const saved = { ...defaults(), ...JSON.parse(raw) } as HubConfig;
      if (!saved.vdoPassword) saved.vdoPassword = newVdoPassword();
      return saved;
    } catch {
      return defaults();
    }
  });
  const ready = useRef(false);    // shared copy loaded (or seeded)
  const lastSync = useRef("");    // shared JSON last seen in / sent to the database

  useEffect(() => {
    let alive = true;
    const adopt = (remote: Shared) => {
      lastSync.current = stable(remote);
      setConfig((c) => (stable(shared(c)) === lastSync.current ? c : { ...c, ...remote, obs: c.obs }));
    };
    supabase.from("hub_config").select("config").eq("id", 1).maybeSingle().then(async ({ data, error }) => {
      if (!alive || error || !data) return; // offline or not an admin: keep the local copy
      if (data.config) adopt(data.config as Shared);
      else {
        // first admin to open the new version: their setup becomes the shared one
        setConfig((c) => {
          const seed = shared({ ...c, overlayBase: isLocal(c.overlayBase) ? PUBLIC_HUB : c.overlayBase });
          lastSync.current = stable(seed);
          supabase.from("hub_config").update({ config: seed, updated_at: new Date().toISOString() }).eq("id", 1).then(() => {});
          return { ...c, ...seed };
        });
      }
      ready.current = true;
    });
    const channel = supabase
      .channel("hub_config")
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "hub_config", filter: "id=eq.1" }, (msg) => {
        const remote = (msg.new as { config: Shared | null }).config;
        if (remote && stable(remote) !== lastSync.current) adopt(remote);
      })
      // back after a dropped connection: catch up on changes made meanwhile (as if they'd come in live)
      .subscribe((st) => {
        if (st !== "SUBSCRIBED" || !ready.current) return;
        supabase.from("hub_config").select("config").eq("id", 1).maybeSingle().then(({ data, error }) => {
          const remote = (data as { config: Shared | null } | null)?.config;
          if (alive && !error && remote && stable(remote) !== lastSync.current) adopt(remote);
        });
      });
    return () => {
      alive = false;
      supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(config));
    } catch {}
    if (!ready.current) return;
    const next = stable(shared(config));
    if (next === lastSync.current) return;
    const t = setTimeout(() => {
      lastSync.current = next;
      supabase.from("hub_config").update({ config: shared(config), updated_at: new Date().toISOString() }).eq("id", 1).then(({ error }) => {
        if (error) console.warn("[config]", error.message);
      });
    }, 600);
    return () => clearTimeout(t);
  }, [config]);

  return [config, setConfig] as const;
}

export const camInputName = (c: Camera) => `LOS6 Cam · ${c.name}`;
export const commsInputName = (team: "A" | "B") => `LOS6 Comms · Team ${team}`;

function vdo(params: Record<string, string | true>) {
  const q = Object.entries(params)
    .map(([k, v]) => (v === true ? k : `${k}=${encodeURIComponent(v)}`))
    .join("&");
  return `https://vdo.ninja/?${q}`;
}

const pw = (cfg: HubConfig): Record<string, string> => (cfg.vdoPassword ? { password: cfg.vdoPassword } : {});

/** URL OBS loads for this camera. Video only: room audio comes in through the comms feeds. */
export function viewUrl(c: Camera, cfg: HubConfig) {
  if (c.kind === "test") {
    return `${cfg.overlayBase}/placeholder?label=${encodeURIComponent(c.name)}&color=${encodeURIComponent(c.color)}`;
  }
  return vdo({
    view: c.streamId,
    ...pw(cfg),
    cleanoutput: true,
    noaudio: true,
    // it's all on the LAN: ask for much more than VDO.Ninja's ~2.5 Mbps default; a light webcam is shown small, 2 Mbps is plenty
    videobitrate: c.quality === "light" ? "2000" : "6000",
  });
}

/** Link to open on the phone/laptop that *is* the camera. Sends mic audio too, for comms. */
export function pushUrl(c: Camera, cfg: HubConfig) {
  return vdo({
    push: c.streamId,
    ...pw(cfg),
    webcam: true,
    quality: c.quality === "light" ? "1" : "0", // 720p : 1080p
    ...(c.mic === false ? { audiodevice: "0" } : {}), // no mic: video only
    label: c.name,
  });
}

/** VDO.Ninja stream id a team's comms come from. */
export function commsStreamId(cm: Comms, cfg: HubConfig) {
  if (cm.source === "custom") return cm.streamId;
  return cfg.cameras.find((c) => c.id === cm.cameraId)?.streamId ?? cm.streamId;
}

/** Audio-only view of a team's comms, loaded by OBS. */
export function commsViewUrl(cm: Comms, cfg: HubConfig) {
  return vdo({ view: commsStreamId(cm, cfg), ...pw(cfg), novideo: true, cleanoutput: true });
}

/** Push link for a dedicated comms device (source = custom): audio only, pick the mic or Discord output. */
export function commsPushUrl(cm: Comms, cfg: HubConfig) {
  return vdo({ push: cm.streamId, ...pw(cfg), videodevice: "0", label: `Team ${cm.team} comms` });
}

/** Audio-only view of the VDO.Ninja caster mic, loaded by OBS. */
export function casterMicViewUrl(cfg: HubConfig) {
  const m = cfg.casterMic ?? DEFAULT_CASTER_MIC;
  return vdo({ view: m.streamId, ...pw(cfg), novideo: true, cleanoutput: true });
}

/** Opened on the phone/laptop at the casters' desk: sends its mic only (pick the headset or desk mic). */
export function casterMicPushUrl(cfg: HubConfig) {
  const m = cfg.casterMic ?? DEFAULT_CASTER_MIC;
  return vdo({ push: m.streamId, ...pw(cfg), videodevice: "0", audiobitrate: "128", label: "Caster mic" });
}

/** Dashboard's view of the program feed (muted: you monitor audio in OBS / on your headphones). */
export function monitorViewUrl(cfg: HubConfig) {
  return vdo({ view: cfg.monitor.streamId, ...pw(cfg), cleanoutput: true, noaudio: true, videobitrate: "4000" });
}

/** Opened in a browser on the OBS PC: sends the OBS Virtual Camera (= Program) to the dashboard. */
export function monitorPushUrl(cfg: HubConfig) {
  return vdo({
    push: cfg.monitor.streamId, ...pw(cfg), videodevice: "OBS Virtual Camera", audiodevice: "0", quality: "1", autostart: true, label: "Program monitor",
  });
}
