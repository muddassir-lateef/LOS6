// Shared plumbing for the three.js overlays: a renderer sized to the 1920x1080
// stage, a 30 fps loop that pauses while OBS isn't showing the source, and a
// deterministic clock (?t=<ms>, window.__set3dT) so scenes can be exported to
// video frame by frame (scripts/render-3d.mjs).

import { useEffect, useRef, useState, type RefObject } from "react";
import * as THREE from "three";

export const W = 1920;
export const H = 1080;

// ---------- OBS visibility ----------

declare global {
  interface Window {
    obsstudio?: unknown;
    __set3dT?: (ms: number | null) => void;
  }
}

/**
 * False while the OBS browser source is hidden or not in the program/preview.
 * Outside OBS it's always true. The LOS6 sources keep running when hidden
 * (shutdown: false), so 3D scenes use this to stop rendering.
 */
export function useObsActive() {
  const [active, setActive] = useState(true);
  useEffect(() => {
    if (!window.obsstudio) return;
    let visible = true;
    let live = true;
    const update = () => setActive(visible && live);
    const onVisible = (e: Event) => { visible = !!(e as CustomEvent<{ visible: boolean }>).detail?.visible; update(); };
    const onActive = (e: Event) => { live = !!(e as CustomEvent<{ active: boolean }>).detail?.active; update(); };
    addEventListener("obsSourceVisibleChanged", onVisible);
    addEventListener("obsSourceActiveChanged", onActive);
    return () => {
      removeEventListener("obsSourceVisibleChanged", onVisible);
      removeEventListener("obsSourceActiveChanged", onActive);
    };
  }, []);
  return active;
}

// ---------- fixed time (export) ----------

let fixedMs: number | null = (() => {
  const t = new URLSearchParams(location.search).get("t");
  return t === null ? null : Number(t);
})();
window.__set3dT = (ms) => { fixedMs = ms; };

// ---------- renderer ----------

export type Ctx = {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  /** Load a texture and count it as pending until it's ready (render-3d waits for these). */
  texture: (url: string, then?: (t: THREE.Texture) => void) => THREE.Texture;
};

export type Scene = {
  /** t: seconds since the scene (re)started; dt: seconds since the last frame. */
  frame: (t: number, dt: number) => void;
  /** Custom draw (e.g. post-processing). Defaults to renderer.render(scene, camera). */
  render?: () => void;
  dispose?: () => void;
};

let pending = 0;
/** For the exporter: resolves once every texture the scenes asked for has loaded. */
(window as any).__3dReady = () => new Promise<void>((r) => { const c = () => (pending ? setTimeout(c, 50) : r()); c(); });

/**
 * Mount a three.js scene in `mount`. `setup` builds it once; `restartKey`
 * changing resets the scene clock to 0 (replays an intro) without rebuilding.
 */
export function useThreeScene(
  mount: RefObject<HTMLDivElement | null>,
  setup: (ctx: Ctx) => Scene,
  { restartKey, alpha = true, fov = 35 }: { restartKey?: unknown; alpha?: boolean; fov?: number } = {},
) {
  const active = useObsActive();
  const activeRef = useRef(active);
  activeRef.current = active;
  const t0 = useRef(performance.now());
  useEffect(() => { t0.current = performance.now(); }, [restartKey]);
  // A source becoming visible in OBS replays its intro too.
  useEffect(() => { if (active) t0.current = performance.now(); }, [active]);

  useEffect(() => {
    const el = mount.current;
    if (!el) return;
    const renderer = new THREE.WebGLRenderer({ alpha, antialias: true, powerPreference: "high-performance", preserveDrawingBuffer: fixedMs !== null });
    renderer.setPixelRatio(1);
    renderer.setSize(W, H, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0x000000, 0);
    Object.assign(renderer.domElement.style, { position: "absolute", inset: "0", width: `${W}px`, height: `${H}px` });
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(fov, W / H, 0.1, 400);
    const loader = new THREE.TextureLoader();
    const texture = (url: string, then?: (t: THREE.Texture) => void) => {
      pending++;
      return loader.load(url, (t) => { pending--; then?.(t); }, undefined, () => { pending--; });
    };
    const s = setup({ renderer, scene, camera, texture });
    const draw = s.render ?? (() => renderer.render(scene, camera));

    let raf = 0;
    let last = performance.now();
    let lastDraw = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (fixedMs !== null) {
        // export: every animation frame shows exactly the requested moment
        s.frame(fixedMs / 1000, 1); // a big dt snaps eased values (tower heights) to their targets
        draw();
        return;
      }
      if (!activeRef.current) { last = now; return; }
      if (now - lastDraw < 1000 / 31) return; // ~30 fps: OBS browser sources run at 30
      lastDraw = now;
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      s.frame((now - t0.current) / 1000, dt);
      draw();
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      s.dispose?.();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
        for (const mat of mats) {
          for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose();
          mat.dispose();
        }
      });
      if (scene.background instanceof THREE.Texture) scene.background.dispose();
      scene.environment?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
    // the scene is built once; restartKey only resets the clock
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

// ---------- small helpers ----------

/** World units per stage pixel on the z=0 plane for a camera at distance d. */
export function pxToWorld(camera: THREE.PerspectiveCamera, d: number) {
  const visibleH = 2 * d * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const k = visibleH / H;
  return { k, x: (px: number) => (px - W / 2) * k, y: (py: number) => (H / 2 - py) * k };
}

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const easeOutCubic = (x: number) => 1 - Math.pow(1 - clamp01(x), 3);
export const easeInOut = (x: number) => { const c = clamp01(x); return c * c * (3 - 2 * c); };
export const easeOutBack = (x: number) => { const c = clamp01(x); const k = 1.6; return 1 + (k + 1) * Math.pow(c - 1, 3) + k * Math.pow(c - 1, 2); };

/** Deterministic pseudo-random in [0, 1) from an integer seed. */
export function rand(seed: number) {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/** Soft round sprite for particles. */
export function glowSprite(size = 64, inner = "rgba(255,240,200,1)", outer = "rgba(255,180,60,0)") {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gr.addColorStop(0, inner);
  gr.addColorStop(0.25, inner.replace(/[\d.]+\)$/, "0.6)"));
  gr.addColorStop(1, outer);
  g.fillStyle = gr;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
