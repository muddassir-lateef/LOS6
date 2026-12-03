// The venue floor plan: rooms, furniture, PCs, TVs, cameras, sockets and cable runs,
// in metres (x right, y down). Shared between admins through venue_layout.
// The built-in starting point is the sketch of GG Gaming Zone; sizes are estimates
// until someone measures on site.

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "./auth";

export type ItemType =
  | "pc" | "tv" | "sofa" | "counter" | "table" | "door" | "glass" | "camera"
  | "socket" | "router" | "ac" | "speaker" | "mic" | "light" | "note" | "zone" | "chair" | "monitor";
export type PcRole = "player" | "spare" | "caster" | "stream" | "observer" | "admin";
export type CableKind = "hdmi" | "network" | "power";
export type Layer = "structure" | "furniture" | "stations" | "broadcast" | "power" | "notes";

export type Room = { id: string; name: string; x: number; y: number; w: number; h: number; color: string; /** name in the bottom-left corner (when furniture covers the top) */ nameBottom?: boolean };
export type Item = {
  id: string; type: ItemType; x: number; y: number; w: number; h: number; rot: number;
  label?: string; role?: PcRole; notes?: string;
  /** move the label away from the item (metres), for tight spots */
  lo?: [number, number];
  /** cameras: which hub camera this is (cameras.ts id) */
  cameraId?: string;
};
export type Cable = { id: string; kind: CableKind; points: [number, number][]; label?: string };
export type Layout = { version: 1; rooms: Room[]; items: Item[]; cables: Cable[]; note?: string };

export const TYPES: Record<ItemType, { label: string; w: number; h: number; layer: Layer }> = {
  pc: { label: "PC station", w: 0.9, h: 0.6, layer: "stations" },
  tv: { label: "TV", w: 1.6, h: 0.12, layer: "broadcast" },
  sofa: { label: "Sofa", w: 2.2, h: 0.85, layer: "furniture" },
  counter: { label: "Counter", w: 3.2, h: 0.7, layer: "furniture" },
  table: { label: "Table / desk", w: 1.6, h: 0.7, layer: "furniture" },
  door: { label: "Door", w: 0.9, h: 0.9, layer: "structure" },
  glass: { label: "Glass wall", w: 3, h: 0.08, layer: "structure" },
  camera: { label: "Camera", w: 0.25, h: 0.25, layer: "broadcast" },
  socket: { label: "Power socket", w: 0.2, h: 0.2, layer: "power" },
  router: { label: "Router / network", w: 0.35, h: 0.25, layer: "power" },
  ac: { label: "Air conditioner", w: 0.6, h: 0.4, layer: "furniture" },
  speaker: { label: "Speaker", w: 0.35, h: 0.35, layer: "broadcast" },
  mic: { label: "Mic", w: 0.2, h: 0.2, layer: "broadcast" },
  light: { label: "Light", w: 0.3, h: 0.3, layer: "broadcast" },
  note: { label: "Note", w: 2, h: 0.4, layer: "notes" },
  zone: { label: "Area", w: 3, h: 2, layer: "notes" },
  chair: { label: "Chair", w: 0.5, h: 0.5, layer: "furniture" },
  monitor: { label: "Monitor", w: 0.6, h: 0.08, layer: "furniture" },
};
export const ROLES: Record<PcRole, { label: string; color: string }> = {
  player: { label: "Player", color: "#2563eb" },
  spare: { label: "Spare", color: "#6b7280" },
  caster: { label: "Caster", color: "#7c3aed" },
  stream: { label: "Streaming PC (OBS)", color: "#dc2626" },
  observer: { label: "Observer (CaptureAge)", color: "#0891b2" },
  admin: { label: "Admin / hub", color: "#b8893a" },
};
export const CABLES: Record<CableKind, { label: string; color: string; layer: Layer }> = {
  hdmi: { label: "HDMI", color: "#dc2626", layer: "broadcast" },
  network: { label: "Network", color: "#2563eb", layer: "power" },
  power: { label: "Power", color: "#d97706", layer: "power" },
};
export const LAYERS: Record<Layer, string> = {
  structure: "Walls & doors", furniture: "Furniture", stations: "PC stations", broadcast: "Broadcast", power: "Power & network", notes: "Areas & notes",
};

export const uid = () => Math.random().toString(36).slice(2, 10);
export const cableLength = (c: Cable) => c.points.slice(1).reduce((a, p, i) => a + Math.hypot(p[0] - c.points[i][0], p[1] - c.points[i][1]), 0);
/** What to buy for a run of this length (metres, already measured along walls). */
export function cableAdvice(kind: CableKind, len: number) {
  const buy = Math.ceil((len * 1.15 + 1) / 5) * 5; // 15% slack + 1 m for drops, rounded up to 5 m
  if (kind === "hdmi") return { buy, tip: buy <= 10 ? "normal HDMI cable" : buy <= 30 ? "fibre (AOC) HDMI cable" : "HDMI-over-Ethernet extender + Cat6" };
  if (kind === "network") return { buy, tip: buy <= 90 ? "Cat6 cable" : "too long for one run: add a switch" };
  return { buy, tip: "extension lead, heavy-duty" };
}

// ---------- the sketch ----------
const pcRow = (prefix: string, n: number, x0: number, y: number, rot: number, role: (i: number) => PcRole, vertical = false): Item[] =>
  Array.from({ length: n }, (_, i) => ({
    id: uid(), type: "pc" as const, w: 0.9, h: 0.6, rot, label: `${prefix}${i + 1}`, role: role(i),
    ...(vertical ? { x: x0, y: y + i * 0.95 } : { x: x0 + i * 0.95, y }),
  }));

export function sketchLayout(): Layout {
  const it = (type: ItemType, x: number, y: number, extra: Partial<Item> = {}): Item => ({ id: uid(), type, x, y, w: TYPES[type].w, h: TYPES[type].h, rot: 0, ...extra });
  return {
    version: 1,
    note: "Drawn from a hand sketch and photos. Sizes are estimates: measure on site and adjust.",
    rooms: [
      { id: "hall", name: "Lounge", x: 0, y: 0, w: 14, h: 12, color: "#efe6d2" },
      { id: "cabinA", name: "Cabin A · Team A", x: 8.5, y: 0, w: 5.5, h: 3, color: "#e7d8d8" },
      { id: "cabinB", name: "Cabin B · Team B", x: 8.5, y: 3, w: 5.5, h: 3, color: "#d9dfe9", nameBottom: true },
      { id: "cast", name: "Casting room", x: 7.5, y: 12, w: 5, h: 7, color: "#e3dcec" },
      // behind the counter, next to the casting room: the team playing next warms up here, and the captains draft here
      { id: "room3", name: "Room 3 · Warm-up", x: 2, y: 12, w: 5.5, h: 5, color: "#e9e0cf" },
    ],
    items: [
      // ---- lounge: crowd, TVs, interview spot
      it("zone", 3.5, 3.45, { w: 5.6, h: 3.1, label: "Crowd area", notes: "Sofas face the TV wall. The Insta360 sees their faces from the corner by TV 3." }),
      it("zone", 7.05, 1.3, { w: 2.1, h: 1.6, label: "Interview spot", notes: "In front of TV 3 and the green hex lights, with the stream or the /tv page on TV 3 behind. Bring the roaming camera here in breaks; the host uses the handheld mic." }),
      it("tv", 2.6, 0.12, { label: "TV 1 · /tv page", notes: "Scores, schedule, next match: the /tv page in the TV's browser or from a laptop." }),
      it("tv", 4.5, 0.12, { label: "TV 2 · /tv page" }),
      it("tv", 7.05, 0.12, { w: 2.0, label: "TV 3 · live stream", notes: "Big TV with the green hex lights above it. Fed straight from the streaming PC (OBS fullscreen projector), so no delay." }),
      it("sofa", 2.1, 2.6, { label: "Sofa" }), it("sofa", 4.9, 2.6, { label: "Sofa" }),
      it("sofa", 2.1, 4.3, { label: "Sofa" }), it("sofa", 4.9, 4.3, { label: "Sofa" }),
      it("mic", 7.05, 1.45, { label: "Host mic", notes: "Wireless handheld for interviews and ceremonies. Plug its receiver into whatever sends the roaming camera's feed, so voice and picture stay in sync." }),
      it("light", 5.85, 2.35, { label: "LED light", notes: "Small LED panel or ring light on a stand, warm white, for faces at the interview spot." }),
      it("camera", 8.2, 0.45, { rot: 225, label: "Insta360", cameraId: "crowd", notes: "High in the corner by TV 3, looking over the crowd. Reframe live or later. In breaks, take it off the stand for walk-around clips." }),
      it("counter", 1.6, 9.4, { label: "Counter" }),
      it("note", 2.3, 10.25, { w: 3.6, label: "Purple neon logo: backup interview spot" }),
      it("door", 0, 6.6, { w: 1.6, h: 1.6, rot: 90, label: "Entrance" }),
      it("ac", 0.4, 1.2, { rot: 90, label: "AC" }),
      // ---- cabins: both rows face the glass, so the teams face each other through it
      it("glass", 11.25, 3, { w: 5.5, notes: "Glass partition between the cabins." }),
      it("door", 8.5, 1.3, { rot: 90, label: "Cabin A door" }),
      it("door", 8.5, 4.7, { rot: 90, label: "Cabin B door" }),
      ...pcRow("A", 5, 9.35, 2.55, 180, (i) => (i < 4 ? "player" : "spare")),
      ...pcRow("B", 5, 9.35, 3.45, 0, (i) => (i < 4 ? "player" : "spare")),
      // a webcam on each player's monitor, facing them (the player-cam strip); only A2's and B2's mics are on: they carry the comms
      ...[1, 2, 3].flatMap((n) => [
        it("camera", 9.35 + (n - 1) * 0.95, 2.82, { rot: 0, label: `Seat A${n}`, lo: [0, -0.55], cameraId: `a${n}`, notes: `Webcam on the A${n} monitor, facing the player. Light quality (720p).${n === 2 ? " Its mic carries Team A's voices (comms)." : " Mic off."}` }),
        it("camera", 9.35 + (n - 1) * 0.95, 3.18, { rot: 180, label: `Seat B${n}`, lo: [0, 0.55], cameraId: `b${n}`, notes: `Webcam on the B${n} monitor, facing the player. Light quality (720p).${n === 2 ? " Its mic carries Team B's voices (comms)." : " Mic off."}` }),
      ]),
      // the wall cams: one per cabin at the door end of the glass, looking along it at the same height and zoom;
      // the Wall View scene joins them at the glass, as if one camera saw through it
      ...(["A", "B"] as const).flatMap((t) => [
        it("camera", 8.85, t === "A" ? 2.78 : 3.22, { rot: 90, label: `Wall cam ${t}`, lo: [-0.8, t === "A" ? -0.15 : 0.15], cameraId: `wall${t}`, notes: `Cabin ${t}'s wall cam: tight against the glass at the door end, looking ALONG the glass toward the far wall, chest height, level. Cabin ${t === "A" ? "B" : "A"}'s wall cam mirrors it on the other side (same height, same zoom, same distance from the glass): the Wall View scene puts ${t === "A" ? "this one's right half on the left of the screen" : "this one's left half on the right of the screen"}, so the glass sits on the edge of the picture next to the other cabin. Full quality, video only.` }),
        // the back cams: the whole room from behind the players, for a quick interview
        it("camera", 11.25, t === "A" ? 0.2 : 5.8, { rot: t === "A" ? 180 : 0, label: `Back cam ${t}`, lo: [1.0, 0], cameraId: `back${t}`, notes: `Cabin ${t}'s back cam: on the back wall behind the players at head height (about 1.8 m), wide, seeing all three players, their screens and anyone who walks in for an interview. Full quality, video only (the A2/B2 webcam carries the room's voices).` }),
      ]),
      it("camera", 7.05, 2.45, { rot: 0, label: "Roaming cam", lo: [-1.0, 0.3], cameraId: "roaming", notes: "Good camera on a tripod, facing the interview spot. Pick it up for walk-around clips in breaks." }),
      // ---- Room 3: warm-up for the team playing next (the captains draft beforehand, each in their own cabin)
      it("door", 4.6, 12, { label: "Room 3 door" }),
      ...pcRow("W", 4, 2.9, 13.2, 180, () => "spare"),
      it("zone", 4.75, 15.4, { w: 4.6, h: 2.2, label: "Warm-up", notes: "The team playing next warms up on W1–W4. The Room 3 cam is on the Break scene (the next team warming up). The captains draft beforehand, each in their own cabin, not here." }),
      it("camera", 7.2, 16.6, { rot: 315, label: "Room 3 cam", cameraId: "room3", notes: "Good camera or webcam in the corner, seeing the warm-up PCs. Full quality." }),
      // ---- casting room: casters sit with their backs to the neon wall
      it("door", 8.4, 12, { label: "Casting room door" }),
      ...pcRow("C", 5, 12.15, 13.5, 90, (i) => (["observer", "admin", "spare", "spare", "spare"] as PcRole[])[i], true),
      it("pc", 7.85, 16.8, { rot: 270, label: "C6", role: "stream", notes: "Streaming PC: OBS, the LOS6 Connector, the DJI receiver, HDMI out to TV 3." }),
      it("zone", 10.2, 15.95, { w: 2.5, h: 2.3, label: "Caster set", notes: "Backdrop: the neon line and the RGB PCs C3–C5. Keep C3–C5 empty while casting." }),
      it("table", 10.3, 15.95, { rot: 90, notes: "Caster desk: casters sit with their backs to the neon wall, facing the camera." }),
      it("monitor", 10.1, 15.55, { rot: 90, notes: "Game view for the casters (from the observer PC or the OBS preview)." }),
      it("monitor", 10.1, 16.35, { rot: 90 }),
      it("chair", 11.0, 15.55, { rot: 270, label: "Caster 1", notes: "DJI Mic transmitter 1 clipped on." }),
      it("chair", 11.0, 16.35, { rot: 270, label: "Caster 2", notes: "DJI Mic transmitter 2 clipped on." }),
      it("camera", 8.9, 15.95, { rot: 90, label: "Casters cam", cameraId: "casters", notes: "Good camera on a tripod, chest-up, neon line across the top third. Manual white balance ~4500 K, shutter 1/50." }),
      it("light", 9.2, 14.45, { label: "Key light", notes: "LED panel or 18-inch ring light, warm white, off to one side." }),
      it("mic", 8.4, 17.85, { label: "DJI receiver", notes: "Plugs into the streaming PC (C6). Transmitters on Caster 1 and Caster 2." }),
    ],
    cables: [
      { id: uid(), kind: "hdmi", label: "Stream PC → TV 3", points: [[7.7, 16.8], [7.7, 12.3], [8.3, 11.7], [8.3, 0.35], [7.05, 0.35]] },
    ],
  };
}

// ---------- shared copy ----------
/** The floor plan, shared live between admins; edits save ~0.7 s after the last change. */
export function useVenueLayout() {
  const [layout, setLocal] = useState<Layout | null>(null);
  const [status, setStatus] = useState<"loading" | "saved" | "saving" | "error">("loading");
  const last = useRef<string>("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const saving = useRef(false);

  useEffect(() => {
    let alive = true;
    supabase.from("venue_layout").select("layout").eq("id", 1).maybeSingle().then(({ data, error }) => {
      if (!alive) return;
      if (error) { setStatus("error"); setLocal(sketchLayout()); return; }
      const l = (data?.layout as Layout | null) ?? sketchLayout();
      last.current = JSON.stringify(l);
      setLocal(l);
      setStatus("saved");
    });
    const ch = supabase.channel("venue_layout")
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "venue_layout", filter: "id=eq.1" }, (msg) => {
        const remote = (msg.new as { layout: Layout | null }).layout;
        const s = JSON.stringify(remote);
        if (remote && s !== last.current) { last.current = s; setLocal(remote); }
      })
      // back after a dropped connection: catch up on changes made meanwhile (not while an edit here waits to save)
      .subscribe((st) => {
        if (st !== "SUBSCRIBED" || !last.current || saving.current) return;
        supabase.from("venue_layout").select("layout").eq("id", 1).maybeSingle().then(({ data, error }) => {
          const remote = (data?.layout as Layout | null) ?? null;
          const s = JSON.stringify(remote);
          if (alive && !error && remote && !saving.current && s !== last.current) { last.current = s; setLocal(remote); }
        });
      });
    return () => { alive = false; supabase.removeChannel(ch); };
  }, []);

  const setLayout = useCallback((l: Layout) => {
    setLocal(l);
    clearTimeout(timer.current);
    setStatus("saving");
    saving.current = true;
    const t = setTimeout(async () => {
      const s = JSON.stringify(l);
      last.current = s;
      const { data: u } = await supabase.auth.getUser();
      const { error } = await supabase.from("venue_layout").update({ layout: l, updated_at: new Date().toISOString(), updated_by: u.user?.id ?? null }).eq("id", 1);
      if (timer.current === t) saving.current = false; // (not if another edit is already waiting)
      setStatus(error ? "error" : "saved");
    }, 700);
    timer.current = t;
  }, []);

  return { layout, setLayout, status };
}
