import { useEffect, useState } from "react";

export type Camera = {
  id: string;
  name: string;
  /** "test" renders a moving test pattern so layouts can be tried without real cameras. */
  kind: "test" | "vdo";
  streamId: string;
  color: string;
};

export type HubConfig = {
  cameras: Camera[];
  vdoPassword: string;
  /** Where OBS / TVs load overlays from. Must be reachable from the OBS machine. */
  overlayBase: string;
  obs: { host: string; port: number; password: string };
};

const KEY = "los6.config";

const DEFAULT_CAMERAS: Camera[] = [
  { id: "podA", name: "Pod A", kind: "test", streamId: "los6_podA", color: "#2563eb" },
  { id: "podB", name: "Pod B", kind: "test", streamId: "los6_podB", color: "#dc2626" },
  { id: "casters", name: "Casters", kind: "test", streamId: "los6_casters", color: "#7c3aed" },
  { id: "crowd", name: "Crowd", kind: "test", streamId: "los6_crowd", color: "#059669" },
  { id: "roaming", name: "Roaming", kind: "test", streamId: "los6_roaming", color: "#d97706" },
];

function defaults(): HubConfig {
  return {
    cameras: DEFAULT_CAMERAS,
    vdoPassword: "",
    overlayBase: location.origin,
    obs: { host: "localhost", port: 4455, password: "" },
  };
}

export function useConfig() {
  const [config, setConfig] = useState<HubConfig>(() => {
    try {
      const raw = localStorage.getItem(KEY);
      return raw ? { ...defaults(), ...JSON.parse(raw) } : defaults();
    } catch {
      return defaults();
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(config));
    } catch {}
  }, [config]);
  return [config, setConfig] as const;
}

export const camInputName = (c: Camera) => `LOS6 Cam · ${c.name}`;

function vdo(params: Record<string, string | true>) {
  const q = Object.entries(params)
    .map(([k, v]) => (v === true ? k : `${k}=${encodeURIComponent(v)}`))
    .join("&");
  return `https://vdo.ninja/?${q}`;
}

/** URL OBS loads for this camera. */
export function viewUrl(c: Camera, cfg: HubConfig) {
  if (c.kind === "test") {
    return `${cfg.overlayBase}/placeholder?label=${encodeURIComponent(c.name)}&color=${encodeURIComponent(c.color)}`;
  }
  return vdo({
    view: c.streamId,
    ...(cfg.vdoPassword ? { password: cfg.vdoPassword } : {}),
    cleanoutput: true,
    noaudio: true,
  });
}

/** Link to open on the phone/laptop that *is* the camera. */
export function pushUrl(c: Camera, cfg: HubConfig) {
  return vdo({
    push: c.streamId,
    ...(cfg.vdoPassword ? { password: cfg.vdoPassword } : {}),
    webcam: true,
    quality: "1", // 720p: plenty for pod cams, keeps OBS decoding load sane
    label: c.name,
  });
}
