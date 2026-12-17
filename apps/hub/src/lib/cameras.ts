import { useEffect, useRef, useState } from "react";
import { supabase } from "./auth";
import { PUBLIC_SITE, SITE_URL } from "./site";

export type Camera = {
  id: string;
  name: string;
  /**
   * "vdo": a VDO.Ninja feed (with this camera's sample picture under it until the feed arrives). "test": only
   * the sample picture, so layouts can be tried without real cameras. "join": two of the other cameras joined
   * into one picture (Wall View), see `join`.
   */
  kind: "test" | "vdo" | "join";
  /**
   * kind "join": the left and right cameras (ids), side by side at full size (3840 x 1080), and the soft glow over
   * the join: how wide (% of the width, 0–15), its colour and how strong (0–1).
   */
  /** mirror: flip each picture left to right (wall cams at the far end, looking back toward the door: mirrored, the glass meets in the middle and Team A stays on the left) */
  join?: { left: string; right: string; feather?: number; glowColor?: string; glowStrength?: number; mirror?: boolean };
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
export const ROOMS = ["Cabin A", "Cabin B", "Both cabins", "Room 3", "Casting room", "Lounge"] as const;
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
 * another device, e.g. a laptop in the team's Discord call sharing its audio. Or "discord": the stream PC's own
 * Discord app (Application Audio Capture, LOS6 Comms · Discord); the crew joins that team's voice channel.
 */
export type Comms = {
  team: "A" | "B";
  source: "camera" | "custom" | "discord";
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
  /**
   * Scenes set up by hand (the scene pane's "Sources on this scene"): scene label → the OBS inputs added to it. On such
   * a scene only those are live (each live or muted and at its level per sceneInputs / sceneVolumes); every other
   * sound source is muted. A scene not in here follows the roles (the automatic plan).
   */
  sceneManual?: Record<string, string[]>;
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
  /**
   * Music for the whole event (lib/music.ts): on unless switched off (the LOS6 trailer's music on a loop), its level
   * (and its lower level under the game), and whether it goes quieter while the casters talk, and by how much.
   */
  music?: { on?: boolean; volumeDb?: number; gameVolumeDb?: number; duck?: boolean; duckAmount?: "light" | "medium" | "strong" };
  /** During a replay something stays on in the top-right corner (default on): the live game, */
  replayPip?: boolean;
  /** ...or, with "casters", the casters' camera (the Desk slot) instead. */
  replayCornerCam?: "game" | "casters";
  /**
   * Saved sound setups (Live → Sound → Saved sound setups): a copy of every sound setting above plus the OBS fader
   * levels, to load back later. Kept in hub_config, which a tournament reset never touches.
   */
  soundPresets?: SoundPreset[];
  /** The saved setup that "Back to the default" goes back to (missing: the hub's built-in defaults). */
  soundDefault?: string;
};

/** The settings a saved sound setup holds (lib/soundPresets.ts). */
export const SOUND_KEYS = ["audioRoles", "sceneAudio", "sceneInputs", "sceneVolumes", "sceneFades", "sceneTransitions", "sceneManual", "autoAudio", "music"] as const;
export type SoundSettings = Pick<HubConfig, (typeof SOUND_KEYS)[number]>;
export type SoundPreset = { name: string; savedAt: string; sound: SoundSettings; faders?: Record<string, number> };

export const DEFAULT_CASTER_MIC = { source: "pc" as const, streamId: "los6_castermic" };
/** OBS input for the VDO.Ninja caster mic, and for the game's own sound (Application Audio Capture). */
export const CASTER_MIC_INPUT = "LOS6 Caster Mic";
export const GAME_SOUND_INPUT = "LOS6 Game Sound";
/** The event's music (lib/music.ts). */
export const MUSIC_INPUT = "LOS6 Music";

const KEY = "los6.config";

/**
 * The LOS6 kit: 12 cameras in 5 rooms. Each cabin has four: the wall cam (the cabin's one room camera: at the
 * far end of the glass, looking back along it toward the door, the whole team side-on; it is also the cabin's
 * camera for a quick interview, so there is no separate back cam. Wall View joins the two, mirrored, into one
 * picture, as if one camera saw through the glass) and a webcam on each player's monitor (A1–A3, B1–B3 on the
 * middle three PCs, light quality, only A2's and B2's mics on: they carry the comms). Then Room 3 (the next team's warm-up), the casters, and in the lounge the crowd
 * Insta360 and the roaming camera. Names say the room first, so OBS lists them together ("LOS6 Cam ·
 * Cabin A · Wall cam"). The OBS slots pick their camera by id (lib/setup.ts SLOTS); the floor plan shows
 * where each one stands (lib/venue.ts).
 */
const seatCam = (seat: Seat, color: string): Camera =>
  ({ id: seat.toLowerCase(), name: `Cabin ${seat[0]} · Seat ${seat}`, kind: "vdo", streamId: `los6_seat_${seat.toLowerCase()}`, color, room: seat[0] === "A" ? "Cabin A" : "Cabin B", seat, quality: "light", mic: seat.endsWith("2") });
const roomCam = (team: "A" | "B", color: string): Camera =>
  ({ id: `wall${team}`, name: `Cabin ${team} · Wall cam`, kind: "vdo", streamId: `los6_wall_${team.toLowerCase()}`, color, room: `Cabin ${team}`, mic: false });
export const LOS6_CAMERAS: Camera[] = [
  roomCam("A", "#1e3a8a"), seatCam("A1", "#1d4ed8"), seatCam("A2", "#2563eb"), seatCam("A3", "#60a5fa"),
  roomCam("B", "#7f1d1d"), seatCam("B1", "#b91c1c"), seatCam("B2", "#dc2626"), seatCam("B3", "#f87171"),
  // the two wall cams as one picture, joined at the glass with a soft blend (Wall View; any slot can show it)
  { id: "wall", name: "Both cabins · Wall cams joined", kind: "join", streamId: "", color: "#b8893a", room: "Both cabins", join: { left: "wallA", right: "wallB", feather: 3, mirror: true } },
  { id: "room3", name: "Room 3 · Warm-up cam", kind: "vdo", streamId: "los6_room3", color: "#b45309", room: "Room 3" },
  { id: "casters", name: "Casting room · Casters cam", kind: "vdo", streamId: "los6_casters", color: "#7c3aed", room: "Casting room" },
  { id: "crowd", name: "Lounge · Crowd Insta360", kind: "vdo", streamId: "los6_crowd", color: "#059669", room: "Lounge" },
  { id: "roaming", name: "Lounge · Roaming cam", kind: "vdo", streamId: "los6_roaming", color: "#be185d", room: "Lounge" },
];

const TEST_CAMERAS: Camera[] = LOS6_CAMERAS.map((c) => (c.kind === "join" ? c : { ...c, kind: "test" }));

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
/** The stream PC's Discord app sound (one source: the crew joins whichever team's voice channel is on). */
export const DISCORD_COMMS_INPUT = "LOS6 Comms · Discord";
/** The OBS source a team's comms play from. */
export const commsSourceName = (cfg: HubConfig, team: "A" | "B") =>
  (cfg.comms ?? []).find((c) => c.team === team)?.source === "discord" ? DISCORD_COMMS_INPUT : commsInputName(team);

function vdo(params: Record<string, string | true>) {
  const q = Object.entries(params)
    .map(([k, v]) => (v === true ? k : `${k}=${encodeURIComponent(v)}`))
    .join("&");
  return `https://vdo.ninja/?${q}`;
}

const pw = (cfg: HubConfig): Record<string, string> => (cfg.vdoPassword ? { password: cfg.vdoPassword } : {});

/**
 * The cameras OBS gets: the list, plus the joined wall camera when the list has none of its own but has the two
 * cameras it would join (the wall cams; in the older 6-camera kit, Team A Main and Team B Main). So Wall View
 * always shows both cabins as one picture, whatever list is loaded.
 */
export function effectiveCameras(cfg: HubConfig): Camera[] {
  const cams = cfg.cameras;
  if (cams.some((c) => c.kind === "join")) return cams;
  const pick = (...ids: string[]) => ids.map((id) => cams.find((c) => c.id === id)).find(Boolean);
  const l = pick("wallA", "aMain"), r = pick("wallB", "bMain");
  if (!l || !r) return cams;
  return [...cams, { id: "wall", name: "Both cabins · Wall cams joined", kind: "join", streamId: "", color: "#b8893a", room: "Both cabins", join: { left: l.id, right: r.id, feather: 3 } }];
}

/** Which sample picture a camera shows while it has no feed (pages/overlays/MockCam.tsx): from where the kit puts it. */
export function mockOf(c: Camera) {
  if (c.seat) return `seat${c.seat}`;
  if (/^(wall|back)[AB]$/.test(c.id) || ["casters", "crowd", "roaming", "room3"].includes(c.id)) return c.id;
  const n = c.name.toLowerCase();
  return /cast/.test(n) ? "casters" : /crowd/.test(n) ? "crowd" : /roam|interview/.test(n) ? "roaming" : /room 3|warm/.test(n) ? "room3"
    : /\bb\b.*(main|wall)|team b/.test(n) ? "wallB" : /team a|\ba\b.*(main|wall)/.test(n) ? "wallA" : "generic";
}

/**
 * URL OBS loads for this camera: our camera page (pages/overlays/MockCam.tsx) with the VDO.Ninja feed on top
 * of the camera's sample picture, so a camera that isn't sending yet still shows where it would be. A test
 * camera is the sample picture alone; a joined one is its two cameras side by side. Video only: room audio
 * comes in through the comms feeds.
 */
export function viewUrl(c: Camera, cfg: HubConfig, seen: string[] = []): string {
  const page = (v?: string) =>
    `${cfg.overlayBase}/overlay/cam?mock=${encodeURIComponent(mockOf(c))}&label=${encodeURIComponent(c.name)}${v ? `&v=${encodeURIComponent(v)}` : ""}`;
  if (c.kind === "join") {
    const j = c.join;
    const side = (id?: string) => { const x = cfg.cameras.find((y) => y.id === id && y.kind !== "join" && !seen.includes(y.id)); return x ? `${viewUrl(x, cfg, [...seen, c.id])}&tag=0` : ""; }; // no "Sample view" tags inside the joined picture
    return `${cfg.overlayBase}/overlay/joincam?l=${encodeURIComponent(side(j?.left))}&r=${encodeURIComponent(side(j?.right))}&f=${j?.feather ?? 3}&gc=${encodeURIComponent(j?.glowColor ?? "#f0be6e")}&gs=${j?.glowStrength ?? 0.22}${j?.mirror ? "&m=1" : ""}`;
  }
  if (c.kind === "test") return page();
  return page(vdoView(c, cfg));
}

/** The plain VDO.Ninja view link of a camera (what the camera page shows on top). */
export function vdoView(c: Camera, cfg: HubConfig) {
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
