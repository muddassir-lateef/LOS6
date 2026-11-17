// The Indy Coin in three.js: both faces are the coin artwork (brand-raw/coin), with a reeded gold
// edge and raised lips, lit by a soft room light so the relief catches the light as it turns.
// Loaded on demand (IndyCoin.tsx), so pages without a 3D coin never download three.js.
//   mountCoin    one coin turning in its own canvas; flip() tosses it
//   mountShower  a burst of coins thrown up the screen that fall away (a payout)

import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

const FACE = "/brand/coin-512.webp";
const R = 1;
const T = 0.13;

let faceTex: THREE.Texture | null = null;
let edgeTex: THREE.Texture | null = null;
function textures() {
  if (!faceTex) {
    faceTex = new THREE.TextureLoader().load(FACE);
    faceTex.colorSpace = THREE.SRGBColorSpace;
    faceTex.anisotropy = 4;
    // the artwork's coin fills the square to within ~1%
    faceTex.repeat.set(0.985, 0.985);
    faceTex.offset.set(0.0075, 0.0075);
  }
  if (!edgeTex) {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 8;
    const g = c.getContext("2d")!;
    for (let x = 0; x < 512; x += 4) {
      g.fillStyle = "#fff";
      g.fillRect(x, 0, 2, 8);
      g.fillStyle = "#555";
      g.fillRect(x + 2, 0, 2, 8);
    }
    edgeTex = new THREE.CanvasTexture(c);
    edgeTex.wrapS = THREE.RepeatWrapping;
    edgeTex.repeat.set(3, 1);
  }
  return { face: faceTex, edge: edgeTex };
}

function materials() {
  const { face, edge } = textures();
  const faceMat = new THREE.MeshStandardMaterial({ color: 0xf2d2a2, map: face, bumpMap: face, bumpScale: 3, metalness: 0.45, roughness: 0.5 });
  const edgeMat = new THREE.MeshStandardMaterial({ color: 0xb98a46, bumpMap: edge, bumpScale: 4, metalness: 1, roughness: 0.32 });
  const lipMat = new THREE.MeshStandardMaterial({ color: 0xc39553, metalness: 1, roughness: 0.28 });
  return { faceMat, edgeMat, lipMat };
}

/** One coin, facing +z. */
function coin() {
  const { faceMat, edgeMat, lipMat } = materials();
  const g = new THREE.Group();
  const faceGeo = new THREE.CircleGeometry(R * 0.995, 128);
  const front = new THREE.Mesh(faceGeo, faceMat);
  front.position.z = T / 2;
  const back = new THREE.Mesh(faceGeo, faceMat);
  back.position.z = -T / 2;
  back.rotation.y = Math.PI; // reads the right way round from behind
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(R, R, T, 128, 1, true), edgeMat);
  rim.rotation.x = Math.PI / 2;
  g.add(front, back, rim);
  for (const s of [-1, 1]) {
    const lip = new THREE.Mesh(new THREE.TorusGeometry(R * 0.985, T * 0.16, 10, 128), lipMat);
    lip.position.z = (s * T) / 2;
    g.add(lip);
  }
  return g;
}

function stage(canvas: HTMLCanvasElement, fov: number) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  scene.environmentIntensity = 0.7;
  const key = new THREE.DirectionalLight(0xffe2b0, 1.5);
  key.position.set(-3, 4, 5);
  const fill = new THREE.DirectionalLight(0xffc98a, 0.6);
  fill.position.set(4, -2, 3);
  scene.add(key, fill);
  const camera = new THREE.PerspectiveCamera(fov, 1, 0.1, 100);
  const size = () => {
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  size();
  const dispose = () => {
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      (Array.isArray(m.material) ? m.material : m.material ? [m.material] : []).forEach((x) => x.dispose());
    });
    scene.environment?.dispose();
    renderer.dispose();
  };
  return { renderer, scene, camera, size, dispose };
}

const reduced = () => { try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; } };

export type CoinHandle = { flip: () => void; dispose: () => void };

/**
 * A coin turning slowly in `canvas`. Pauses while off screen or in a background tab; with reduced
 * motion it stands still at a slight angle (flip still works, as one quick turn).
 */
export function mountCoin(canvas: HTMLCanvasElement, opts: { speed?: number } = {}): CoinHandle {
  const { renderer, scene, camera, size, dispose } = stage(canvas, 30);
  camera.position.set(0, 0, 5);
  const c = coin();
  scene.add(c);
  const still = reduced();
  const speed = opts.speed ?? 1;
  let flipAt = -1;
  let visible = true;
  let raf = 0;
  const t0 = performance.now();
  const draw = (now: number) => {
    const t = (now - t0) / 1000;
    const base = still ? 0.45 : t * 1.1 * speed;
    c.rotation.set(still ? -0.12 : Math.sin(t * 0.7) * 0.16, base, still ? 0 : Math.sin(t * 0.5) * 0.06);
    c.position.y = still ? 0 : Math.sin(t * 1.4) * 0.05;
    if (flipAt >= 0) {
      // a toss: up and back down, three turns end over end
      const k = (now - flipAt) / (still ? 400 : 950);
      if (k >= 1) flipAt = -1;
      else {
        const e = 1 - Math.pow(1 - k, 3);
        c.rotation.x += e * Math.PI * (still ? 2 : 6);
        c.position.y += Math.sin(k * Math.PI) * (still ? 0 : 0.55);
        c.scale.setScalar(1 - Math.sin(k * Math.PI) * 0.12);
      }
      if (flipAt < 0) c.scale.setScalar(1);
    }
    renderer.render(scene, camera);
  };
  const loop = (now: number) => {
    raf = 0;
    draw(now);
    if (visible && !document.hidden && (!still || flipAt >= 0)) raf = requestAnimationFrame(loop);
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(loop); };
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) kick(); });
  io.observe(canvas);
  const ro = new ResizeObserver(() => { size(); kick(); });
  ro.observe(canvas);
  const onVis = () => kick();
  document.addEventListener("visibilitychange", onVis);
  // the face texture arrives after the first frame
  const wait = setInterval(() => { if (textures().face.image) { clearInterval(wait); kick(); } }, 100);
  kick();
  return {
    flip: () => { flipAt = performance.now(); kick(); },
    dispose: () => {
      cancelAnimationFrame(raf);
      clearInterval(wait);
      io.disconnect();
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      dispose();
    },
  };
}

/**
 * Coins thrown up from (x, y) (0..1 of the canvas, default the bottom middle) that tumble and fall
 * off the screen. More coins for a bigger amount. Resolves when the last one is gone.
 */
export function mountShower(canvas: HTMLCanvasElement, opts: { amount?: number; x?: number; y?: number } = {}): Promise<void> & { dispose: () => void } {
  const { renderer, scene, camera, dispose } = stage(canvas, 40);
  camera.position.set(0, 0, 20);
  const halfH = 20 * Math.tan((20 * Math.PI) / 180);
  const halfW = halfH * camera.aspect;
  const n = Math.max(18, Math.min(60, Math.round((opts.amount ?? 200) / 12)));
  const { faceMat, edgeMat } = materials();
  // a cylinder's caps are its faces: one draw call for every coin
  const geo = new THREE.CylinderGeometry(R, R, T, 48);
  geo.rotateX(Math.PI / 2);
  const mesh = new THREE.InstancedMesh(geo, [edgeMat, faceMat, faceMat], n);
  scene.add(mesh);
  const ox = ((opts.x ?? 0.5) * 2 - 1) * halfW;
  const oy = -((opts.y ?? 1) * 2 - 1) * halfH;
  const coins = Array.from({ length: n }, (_, i) => ({
    p: new THREE.Vector3(ox + (Math.random() - 0.5) * 1.5, oy - 0.5, (Math.random() - 0.5) * 4),
    v: new THREE.Vector3((Math.random() - 0.5) * halfW * 1.3, halfH * (1.9 + Math.random() * 0.9), (Math.random() - 0.5) * 3),
    r: new THREE.Euler(Math.random() * 6, Math.random() * 6, 0),
    w: new THREE.Vector3((Math.random() - 0.5) * 16, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 4),
    s: 0.45 + Math.random() * 0.3,
    delay: (i / n) * 0.45,
  }));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sv = new THREE.Vector3();
  let raf = 0;
  let done = () => {};
  const t0 = performance.now();
  let last = t0;
  const g = halfH * 3.2;
  const loop = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const t = (now - t0) / 1000;
    let alive = 0;
    coins.forEach((c, i) => {
      if (t > c.delay) {
        c.v.y -= g * dt;
        c.p.addScaledVector(c.v, dt);
        c.r.x += c.w.x * dt;
        c.r.y += c.w.y * dt;
        c.r.z += c.w.z * dt;
      }
      if (c.p.y > -halfH - 2 || c.v.y > 0) alive++;
      q.setFromEuler(c.r);
      sv.setScalar(t > c.delay ? c.s : 0.0001);
      m.compose(c.p, q, sv);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
    renderer.render(scene, camera);
    if (alive && t < 5) raf = requestAnimationFrame(loop);
    else done();
  };
  const p = new Promise<void>((res) => {
    done = () => { cancelAnimationFrame(raf); res(); };
    // wait for the face, so the coins aren't blank as they go up
    const start = () => { raf = requestAnimationFrame(loop); };
    const tex = textures().face;
    if (tex.image) start();
    else { const w = setInterval(() => { if (tex.image) { clearInterval(w); start(); } }, 50); setTimeout(() => { clearInterval(w); if (!raf) start(); }, 1500); }
  });
  return Object.assign(p, { dispose: () => { cancelAnimationFrame(raf); dispose(); } });
}
