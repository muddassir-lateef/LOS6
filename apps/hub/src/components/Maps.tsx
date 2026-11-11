// Maps for the sign-up flow: a location picker (search + tap/drag a pin) and an
// admin overview of everyone's pickup points.
//
// MapLibre GL with OpenFreeMap vector tiles (free, no API key). Labels are forced
// to English / Latin script (OSM's default for Pakistan is Urdu). Photon does the
// search and reverse geocoding. The map follows the app's light/dark theme.

import * as maplibregl from "maplibre-gl";
import type { Map as MlMap, Marker } from "maplibre-gl";
// Bundle MapLibre's web worker ourselves and hand it the URL: its default
// "worker next to my module" lookup breaks under Vite (dev and build).
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import { LocateFixed, MapPin, Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { EVENT } from "../lib/event";
import "./maps.css";

maplibregl.setWorkerUrl(workerUrl);

export type Place = { lat: number; lng: number; label: string };

const LAHORE: [number, number] = [74.3587, 31.5204]; // [lng, lat]
const PHOTON = "https://photon.komoot.io";
const style = (dark: boolean) => `https://tiles.openfreemap.org/styles/${dark ? "dark" : "positron"}`;
const isDark = () => getComputedStyle(document.documentElement).colorScheme === "dark";
const isTouch = () => matchMedia("(pointer: coarse)").matches;

/** English name if mapped, else the Latin transliteration, never the local script. */
const LATIN_LABEL = ["coalesce", ["get", "name:en"], ["get", "name_en"], ["get", "name:latin"], ["get", "name"]];
function forceLatinLabels(map: MlMap) {
  // The stock dark style's labels are dim grey; give every label solid ink and a halo.
  const dark = isDark();
  for (const layer of map.getStyle().layers ?? []) {
    if (layer.type !== "symbol") continue;
    const tf = map.getLayoutProperty(layer.id, "text-field");
    if (!tf) continue;
    if (JSON.stringify(tf).includes("name")) map.setLayoutProperty(layer.id, "text-field", LATIN_LABEL as any);
    map.setPaintProperty(layer.id, "text-color", dark ? "#dde8e1" : "#24302a");
    map.setPaintProperty(layer.id, "text-halo-color", dark ? "rgba(6,17,12,0.92)" : "rgba(255,253,247,0.95)");
    map.setPaintProperty(layer.id, "text-halo-width", 1.4);
  }
}

/** A map that keeps its style in step with the app theme and always shows Latin labels. */
function useThemedMap(
  box: React.RefObject<HTMLDivElement | null>,
  init: { center: [number, number]; zoom: number },
  onReady: (m: MlMap) => void,
  onStyle?: (m: MlMap) => void,
) {
  const map = useRef<MlMap | null>(null);
  useEffect(() => {
    if (!box.current || map.current) return;
    let dark = isDark();
    const m = new maplibregl.Map({
      container: box.current,
      style: style(dark),
      center: init.center,
      zoom: init.zoom,
      attributionControl: { compact: true },
      // Phones: one finger scrolls the page, two fingers move the map. Desktop: ctrl+scroll zooms.
      cooperativeGestures: true,
    });
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-left");
    m.on("styledata", () => forceLatinLabels(m));
    // Custom layers are dropped when the style changes (theme switch): add them back each time.
    if (onStyle) m.on("style.load", () => onStyle(m));
    m.on("error", (e) => console.warn("[map]", e.error?.message ?? e));
    // The OpenFreeMap styles reference a few pattern images they don't ship; fill them with a blank pixel.
    m.on("styleimagemissing", (e) => { if (!m.hasImage(e.id)) m.addImage(e.id, { width: 1, height: 1, data: new Uint8Array(4) }); });
    m.once("load", () => {
      // Keep the credits as the small (i) button on phones instead of a big open box.
      box.current?.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
      onReady(m);
    });
    map.current = m;

    // The page may switch theme after mount (and the theme is applied in an effect), so watch it.
    const sync = () => {
      const now = isDark();
      if (now !== dark) {
        dark = now;
        m.setStyle(style(now));
      }
    };
    // Re-measure when the container changes size (lazy layout, cards reflowing, phone rotation).
    const ro = new ResizeObserver(() => m.resize());
    ro.observe(box.current);
    const mo = new MutationObserver(sync);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const mq = matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", sync);
    requestAnimationFrame(sync);
    return () => {
      ro.disconnect();
      mo.disconnect();
      mq.removeEventListener("change", sync);
      m.remove();
      map.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return map;
}

/**
 * Pakistan highlighted in brand green with a border, under the labels.
 * Outline: Natural Earth 1:10m, Pakistan point of view (public domain), simplified.
 */
function highlightPakistan(m: MlMap) {
  const dark = isDark();
  if (!m.getSource("pakistan")) m.addSource("pakistan", { type: "geojson", data: "/geo/pakistan.json" });
  const firstLabel = m.getStyle().layers?.find((l) => l.type === "symbol")?.id;
  if (!m.getLayer("pakistan-fill")) {
    m.addLayer({ id: "pakistan-fill", type: "fill", source: "pakistan", paint: { "fill-color": "#1f9d63", "fill-opacity": ["interpolate", ["linear"], ["zoom"], 4, dark ? 0.18 : 0.14, 9, dark ? 0.07 : 0.06, 12, 0.02] } }, firstLabel);
  }
  if (!m.getLayer("pakistan-line")) {
    m.addLayer({ id: "pakistan-line", type: "line", source: "pakistan", paint: { "line-color": dark ? "#e2b456" : "#01411c", "line-width": 1.6, "line-opacity": 0.75 } }, firstLabel);
  }
}

/** The venue: a labelled gold pin, shown on every map once EVENT.venue has coordinates. */
const VENUE = EVENT.venue.lat != null && EVENT.venue.lng != null ? { lat: EVENT.venue.lat, lng: EVENT.venue.lng } : null;
function addVenue(m: MlMap) {
  if (!VENUE) return null;
  const el = document.createElement("div");
  el.className = "map-venue";
  el.innerHTML = `<img class="map-venue-pin" src="/brand/pin-venue.webp" alt="" width="34" height="52">`;
  el.title = `${EVENT.venue.name}, ${EVENT.venue.city} (venue)`;
  return new maplibregl.Marker({ element: el, anchor: "bottom" })
    .setLngLat([VENUE.lng, VENUE.lat])
    .setPopup(new maplibregl.Popup({ offset: 46 }).setHTML(`<b>${EVENT.venue.name}</b><br>${EVENT.venue.city} · tournament venue<br><a href="https://www.google.com/maps?q=${VENUE.lat},${VENUE.lng}" target="_blank" rel="noreferrer">Open in Google Maps</a>`))
    .addTo(m);
}

/** Admin map marker: the person's Discord avatar in a ring (gold = looking for a ride, green = driving) + name tag. */
function personElement(p: { title: string; avatar?: string | null; kind?: "driver" }) {
  const el = document.createElement("div");
  el.className = `map-person ${p.kind === "driver" ? "is-driver" : "is-rider"}`;
  const face = document.createElement(p.avatar ? "img" : "span");
  face.className = "map-person-face";
  if (p.avatar) {
    (face as HTMLImageElement).src = p.avatar;
    (face as HTMLImageElement).alt = "";
    (face as HTMLImageElement).referrerPolicy = "no-referrer";
    face.addEventListener("error", () => {
      const fb = document.createElement("span");
      fb.className = "map-person-face";
      fb.textContent = p.title.slice(0, 1).toUpperCase();
      face.replaceWith(fb);
    });
  } else face.textContent = p.title.slice(0, 1).toUpperCase();
  const name = document.createElement("span");
  name.className = "map-person-name";
  name.textContent = p.title;
  el.append(face, name);
  return el;
}

function pinElement(kind?: "driver") {
  const el = document.createElement("div");
  el.className = kind === "driver" ? "map-pin map-pin-driver" : "map-pin";
  el.innerHTML = "<span></span>";
  return el;
}

type PhotonFeature = {
  geometry: { coordinates: [number, number] };
  properties: { name?: string; street?: string; housenumber?: string; district?: string; locality?: string; city?: string; county?: string };
};

function placeLabel(p: PhotonFeature["properties"]) {
  const street = [p.housenumber, p.street].filter(Boolean).join(" ");
  const parts = [p.name, street !== p.name ? street : null, p.locality ?? p.district, p.city, p.county?.replace(" District", "")];
  return [...new Set(parts.filter(Boolean) as string[])].slice(0, 4).join(", ") || "Dropped pin";
}

async function search(q: string): Promise<Place[]> {
  const r = await fetch(`${PHOTON}/api/?q=${encodeURIComponent(q)}&limit=6&lang=en&lat=${LAHORE[1]}&lon=${LAHORE[0]}`);
  if (!r.ok) return [];
  const j = (await r.json()) as { features: PhotonFeature[] };
  return j.features.map((f) => ({ lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], label: placeLabel(f.properties) }));
}

async function reverse(lat: number, lng: number): Promise<string> {
  try {
    const r = await fetch(`${PHOTON}/reverse?lat=${lat}&lon=${lng}&lang=en`);
    const j = (await r.json()) as { features: PhotonFeature[] };
    return j.features[0] ? placeLabel(j.features[0].properties) : "Dropped pin";
  } catch {
    return "Dropped pin";
  }
}

/** Search box + map. Tap the map to drop the pin, drag it to fine-tune. */
export function LocationPicker({ value, onChange }: { value: Place | null; onChange: (p: Place | null) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const marker = useRef<Marker | null>(null);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Place[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const latest = useRef(onChange);
  latest.current = onChange;

  const resolve = async (lat: number, lng: number) => {
    latest.current({ lat, lng, label: "Finding address…" });
    latest.current({ lat, lng, label: await reverse(lat, lng) });
  };

  const map = useThemedMap(box, { center: value ? [value.lng, value.lat] : LAHORE, zoom: value ? 15 : 10.5 }, (m) => {
    addVenue(m);
    m.on("click", (e) => {
      placePin(e.lngLat.lat, e.lngLat.lng);
      resolve(e.lngLat.lat, e.lngLat.lng);
    });
    if (value) placePin(value.lat, value.lng, 15);
  });

  function placePin(lat: number, lng: number, zoom?: number) {
    const m = map.current;
    if (!m) return;
    if (!marker.current) {
      const mk = new maplibregl.Marker({ element: pinElement(), draggable: true, anchor: "bottom" }).setLngLat([lng, lat]).addTo(m);
      mk.on("dragend", () => {
        const ll = mk.getLngLat();
        resolve(ll.lat, ll.lng);
      });
      marker.current = mk;
    } else marker.current.setLngLat([lng, lat]);
    m.easeTo({ center: [lng, lat], zoom: zoom ?? Math.max(m.getZoom(), 14) });
  }

  // search-as-you-type (debounced; Photon is a shared free service)
  useEffect(() => {
    const term = q.trim();
    if (term.length < 3) {
      setResults([]);
      return;
    }
    const t = setTimeout(async () => {
      setBusy(true);
      try {
        setResults(await search(term));
        setOpen(true);
      } finally {
        setBusy(false);
      }
    }, 450);
    return () => clearTimeout(t);
  }, [q]);

  const choose = (p: Place) => {
    setOpen(false);
    setQ("");
    placePin(p.lat, p.lng, 15);
    onChange(p);
  };

  const locate = () => {
    setGeoError(null);
    if (!navigator.geolocation) return setGeoError("Your browser can’t share location.");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        placePin(pos.coords.latitude, pos.coords.longitude, 16);
        resolve(pos.coords.latitude, pos.coords.longitude);
      },
      () => setGeoError("Couldn’t get your location. Search or tap the map instead."),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  return (
    <div className="lp">
      <div className="lp-search">
        <Search size={16} className="lp-search-icon" aria-hidden="true" />
        <input className="input" value={q} onChange={(e) => setQ(e.target.value)} onFocus={() => results.length && setOpen(true)}
          placeholder="Search an area or address, e.g. DHA Phase 5" aria-label="Search pickup location" autoComplete="off" />
        {busy && <span className="lp-spin" aria-hidden="true" />}
        {open && results.length > 0 && (
          <ul className="lp-results" role="listbox">
            {results.map((r, i) => (
              <li key={i}>
                <button type="button" role="option" aria-selected="false" onClick={() => choose(r)}><MapPin size={15} /> {r.label}</button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="lp-map" ref={box} />
      <div className="lp-foot">
        {value ? (
          <span className="lp-chosen"><MapPin size={15} /> {value.label}</span>
        ) : (
          <span className="muted xs">{isTouch() ? "Tap the map to drop a pin. Two fingers move the map." : "Click the map to drop a pin, drag it to adjust."}</span>
        )}
        <span className="spacer" />
        <button type="button" className="btn btn-sm btn-ghost" onClick={locate}><LocateFixed size={14} /> Use my location</button>
        {value && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => { marker.current?.remove(); marker.current = null; onChange(null); }}>
            <X size={14} /> Clear
          </button>
        )}
      </div>
      {geoError && <p className="error-text xs">{geoError}</p>}
    </div>
  );
}

/** Admin: all pickup points on one map. */
export function PickupMap({ points }: { points: { lat: number; lng: number; title: string; sub?: string; kind?: "driver"; avatar?: string | null }[] }) {
  const box = useRef<HTMLDivElement>(null);
  const markers = useRef<Marker[]>([]);
  const [ready, setReady] = useState(false);
  // Starts on all of Pakistan; fits to the pins once there are some.
  const map = useThemedMap(box, { center: [69.3, 30.2], zoom: 4.3 }, (m) => { addVenue(m); setReady(true); }, highlightPakistan);
  // fit to the pins and the venue together
  const fitPoints = VENUE ? [...points, VENUE] : points;
  // Only redraw/refit when the pins actually change, not on every parent render
  // (otherwise any re-render resets the admin's zoom).
  const pinsKey = JSON.stringify(points.map((p) => [p.lat, p.lng, p.title, p.sub, p.kind, p.avatar]));

  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    markers.current.forEach((mk) => mk.remove());
    const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
    // People at the same spot (e.g. one bus terminal) would hide each other: fan them
    // out in a small ring around the point, a fixed number of pixels at any zoom.
    const spot = (p: { lat: number; lng: number }) => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`; // ~10 m
    const groups = new Map<string, number>();
    points.forEach((p) => groups.set(spot(p), (groups.get(spot(p)) ?? 0) + 1));
    const seen = new Map<string, number>();
    markers.current = points.map((p) => {
      const n = groups.get(spot(p))!;
      const i = seen.get(spot(p)) ?? 0;
      seen.set(spot(p), i + 1);
      const r = n > 1 ? 24 + 4 * n : 0;
      const a = (2 * Math.PI * i) / n - Math.PI / 2;
      return new maplibregl.Marker({ element: personElement(p), anchor: "center", offset: [Math.round(r * Math.cos(a)), Math.round(r * Math.sin(a))] })
        .setLngLat([p.lng, p.lat])
        .setPopup(new maplibregl.Popup({ offset: 24 }).setHTML(
          `<b>${esc(p.title)}</b>${p.sub ? `<br>${esc(p.sub)}` : ""}<br><a href="https://www.google.com/maps?q=${p.lat},${p.lng}" target="_blank" rel="noreferrer">Open in Google Maps</a>`,
        ))
        .addTo(m);
    });
    m.resize(); // measure the real container size before fitting
    if (fitPoints.length === 1) m.jumpTo({ center: [fitPoints[0].lng, fitPoints[0].lat], zoom: 10.5 });
    else if (fitPoints.length > 1) {
      const b = new maplibregl.LngLatBounds();
      fitPoints.forEach((p) => b.extend([p.lng, p.lat]));
      // extra top padding: pins stand up from their point
      m.fitBounds(b, { padding: { top: 60, bottom: 50, left: 40, right: 140 }, maxZoom: 12, duration: 0 });
    }
  }, [pinsKey, ready, map]);

  // A late container resize would leave the pins off-centre; refit once it settles.
  useEffect(() => {
    const el = box.current;
    const m = map.current;
    if (!el || !m || !ready || fitPoints.length < 2) return;
    let t: ReturnType<typeof setTimeout>;
    let w = el.clientWidth, h = el.clientHeight;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth === w && el.clientHeight === h) return;
      w = el.clientWidth; h = el.clientHeight;
      clearTimeout(t);
      t = setTimeout(() => {
        const b = new maplibregl.LngLatBounds();
        fitPoints.forEach((p) => b.extend([p.lng, p.lat]));
        m.resize();
        m.fitBounds(b, { padding: { top: 60, bottom: 50, left: 40, right: 140 }, maxZoom: 12, duration: 0 });
      }, 150);
    });
    ro.observe(el);
    return () => { ro.disconnect(); clearTimeout(t); };
  }, [pinsKey, ready, map]);

  return <div className="lp-map lp-map-lg" ref={box} />;
}

export type FoodSpot = { id: string; lat: number; lng: number; n: number; title: string; tag?: string; sub?: string; url?: string | null; day?: string };

/**
 * Players' food guide: numbered pins for every meal plus the venue, fitted to all
 * of them. `day` fades the other days' pins; `selected` flies to one spot and
 * `onSelect` reports taps on a pin.
 */
export function FoodMap({ spots, day, selected, onSelect }: { spots: FoodSpot[]; day?: string | null; selected?: string | null; onSelect?: (id: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const markers = useRef<{ id: string; el: HTMLElement; mk: Marker }[]>([]);
  const [ready, setReady] = useState(false);
  const map = useThemedMap(box, { center: VENUE ? [VENUE.lng, VENUE.lat] : LAHORE, zoom: 13 }, (m) => { addVenue(m); setReady(true); });
  const key = JSON.stringify(spots.map((s) => [s.id, s.lat, s.lng, s.n, s.title]));
  const fit = (m: MlMap) => {
    const pts = VENUE ? [...spots, VENUE] : spots;
    if (!pts.length) return;
    const b = new maplibregl.LngLatBounds();
    pts.forEach((p) => b.extend([p.lng, p.lat]));
    m.resize();
    m.fitBounds(b, { padding: { top: 70, bottom: 40, left: 50, right: 50 }, maxZoom: 15.5, duration: 600 });
  };

  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    markers.current.forEach((x) => x.mk.remove());
    const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
    markers.current = spots.map((s) => {
      const el = document.createElement("button");
      el.type = "button";
      el.className = "map-food";
      el.innerHTML = `<span class="map-food-n">${s.n}</span><span class="map-food-name">${s.tag ? `<small>${esc(s.tag)}</small> ` : ""}${esc(s.title)}</span>`;
      el.addEventListener("click", () => onSelect?.(s.id));
      const mk = new maplibregl.Marker({ element: el, anchor: "left", offset: [-17, 0] })
        .setLngLat([s.lng, s.lat])
        .setPopup(new maplibregl.Popup({ offset: 22 }).setHTML(
          `<b>${esc(s.title)}</b>${s.sub ? `<br>${esc(s.sub)}` : ""}<br><a href="${s.url ?? `https://www.google.com/maps?q=${s.lat},${s.lng}`}" target="_blank" rel="noreferrer">Open in Google Maps</a>`,
        ))
        .addTo(m);
      return { id: s.id, el, mk };
    });
    // Places a few metres apart (e.g. two next to the venue) would hide each other:
    // at every zoom, step a label up or down until it's clear of the ones before it
    // and of the venue pin, with a thin line back to its real spot.
    const declutter = () => {
      const boxes: { x0: number; y0: number; x1: number; y1: number }[] = [];
      if (VENUE) { const v = m.project([VENUE.lng, VENUE.lat]); boxes.push({ x0: v.x - 18, y0: v.y - 54, x1: v.x + 18, y1: v.y }); }
      const hit = (b: (typeof boxes)[number]) => boxes.some((o) => b.x0 < o.x1 && o.x0 < b.x1 && b.y0 < o.y1 && o.y0 < b.y1);
      const order = [...markers.current].sort((a, b) => (spots.find((x) => x.id === a.id)?.n ?? 0) - (spots.find((x) => x.id === b.id)?.n ?? 0));
      for (const x of order) {
        const pt = m.project(x.mk.getLngLat());
        const w = x.el.offsetWidth || 160;
        const at = (dy: number) => ({ x0: pt.x - 17, y0: pt.y + dy - 19, x1: pt.x - 17 + w, y1: pt.y + dy + 19 });
        const dy = [0, -42, 42, -84, 84, -126, 126, -168, 168].find((d) => !hit(at(d))) ?? 0;
        boxes.push(at(dy));
        x.mk.setOffset([-17, dy]);
        x.el.classList.toggle("is-moved", dy !== 0);
        x.el.style.setProperty("--lead-top", dy < 0 ? "50%" : `calc(50% - ${dy}px)`);
        x.el.style.setProperty("--lead-len", `${Math.abs(dy)}px`);
        x.el.style.setProperty("--dot-top", `calc(50% - ${dy}px - 4px)`);
      }
    };
    m.on("zoom", declutter);
    m.once("idle", declutter);
    fit(m);
    declutter();
    return () => { m.off("zoom", declutter); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ready]);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    markers.current.forEach((x) => {
      x.el.classList.toggle("is-on", x.id === selected);
      const s = spots.find((p) => p.id === x.id);
      x.el.classList.toggle("is-dim", !!day && !!s?.day && s.day !== day && x.id !== selected);
    });
    const s = spots.find((x) => x.id === selected);
    if (s) m.flyTo({ center: [s.lng, s.lat], zoom: Math.max(m.getZoom(), 15), duration: 800 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, day, ready, key]);

  return <div ref={box} className="lp-map food-map" />;
}
