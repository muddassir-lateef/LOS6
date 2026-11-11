// Live 3D backdrop: a low-poly valley at golden hour with a castle on the
// right, trees, drifting dust and a slow camera drift that loops every 60 s.
// Built to sit dimmed under UI panels, so the centre stays calm.

import { useRef } from "react";
import * as THREE from "three";
import { glowSprite, rand, useThreeScene } from "./runtime";

const LOOP = 60; // seconds per camera loop
const STONE = 0x9a8669;
const STONE_DARK = 0x6f604c;
const ROOF = 0x7a1414;
const RED = 0x9b1c1f;

const riverX = (z: number) => -9 + Math.sin(z * 0.07) * 7 + z * 0.15;

/** Rolling hills, flat around the castle, rising into a ring of mountains far away. */
function height(x: number, z: number) {
  let h = Math.sin(x * 0.09) * 1.6 + Math.cos(z * 0.11 + x * 0.04) * 1.4 + Math.sin(x * 0.23 + z * 0.19) * 0.5;
  const castle = Math.hypot(x - 15, z + 16);
  h *= THREE.MathUtils.smoothstep(castle, 6, 14);
  h += 2.2 * (1 - THREE.MathUtils.smoothstep(castle, 9, 13)); // the castle sits on a low mound
  const d = Math.hypot(x, z + 10);
  const ridge = Math.abs(Math.sin(x * 0.07 + z * 0.03)) * 9 + Math.sin(x * 0.31 + z * 0.27) * 2.2 + Math.sin(x * 0.53 - z * 0.41) * 1.2;
  h += THREE.MathUtils.smoothstep(d, 45, 90) * (8 + ridge + Math.sin(x * 0.13) * 4);
  // a river winding from the foreground toward the far hills
  const r = Math.abs(x - riverX(z));
  h -= 5.5 * (1 - THREE.MathUtils.smoothstep(r, 1.8, 5.5)) * (1 - THREE.MathUtils.smoothstep(d, 40, 60));
  return h;
}

function terrain() {
  const g = new THREE.PlaneGeometry(220, 220, 70, 70).toNonIndexed();
  g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const low = new THREE.Color(0x4a3a22);
  const mid = new THREE.Color(0x7d6236);
  const high = new THREE.Color(0x9c8a6e);
  const c = new THREE.Color();
  // colour per triangle (flat): from its average height, with a little variation
  for (let i = 0; i < pos.count; i += 3) {
    let ys = 0;
    for (let j = 0; j < 3; j++) {
      const y = height(pos.getX(i + j), pos.getZ(i + j));
      pos.setY(i + j, y);
      ys += y;
    }
    const y = ys / 3;
    const n = (rand(i) - 0.5) * 0.12;
    if (y < 3) c.copy(low).lerp(mid, THREE.MathUtils.clamp(y / 3 + 0.35 + n, 0, 1));
    else c.copy(mid).lerp(high, THREE.MathUtils.clamp((y - 3) / 14 + n, 0, 1));
    for (let j = 0; j < 3; j++) c.toArray(colors, (i + j) * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1 }));
  m.receiveShadow = true;
  return m;
}

function castle(flags: THREE.Mesh[]) {
  const group = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ color: STONE, flatShading: true, roughness: 0.95 });
  const dark = new THREE.MeshStandardMaterial({ color: STONE_DARK, flatShading: true, roughness: 1 });
  const roof = new THREE.MeshStandardMaterial({ color: ROOF, flatShading: true, roughness: 0.8 });
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, ry = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    m.castShadow = m.receiveShadow = true;
    group.add(m);
    return m;
  };
  const S = 7; // half size of the curtain wall
  const wallH = 3.2;
  // curtain walls with merlons
  for (const [x, z, ry] of [[0, -S, 0], [0, S, 0], [-S, 0, Math.PI / 2], [S, 0, Math.PI / 2]] as const) {
    add(new THREE.BoxGeometry(2 * S, wallH, 0.9), stone, x, wallH / 2, z, ry);
    for (let i = -S + 0.6; i <= S - 0.6; i += 1.2) {
      const dx = ry ? 0 : i;
      const dz = ry ? i : 0;
      add(new THREE.BoxGeometry(0.55, 0.6, 0.9), stone, x + dx, wallH + 0.3, z + dz, ry);
    }
  }
  // gatehouse
  add(new THREE.BoxGeometry(3.4, 4.6, 1.8), stone, 0, 2.3, S);
  add(new THREE.BoxGeometry(1.4, 2.2, 0.3), dark, 0, 1.1, S + 0.92);
  // corner towers
  for (const [x, z] of [[-S, -S], [S, -S], [-S, S], [S, S]]) {
    add(new THREE.CylinderGeometry(1.35, 1.5, 5.2, 8), stone, x, 2.6, z);
    add(new THREE.ConeGeometry(1.75, 2.4, 8), roof, x, 6.4, z);
  }
  // keep
  add(new THREE.BoxGeometry(5, 8, 5), stone, -0.5, 4, -1.5);
  for (let i = 0; i < 4; i++) {
    for (let j = -2; j <= 2; j++) {
      const a = (i * Math.PI) / 2;
      add(new THREE.BoxGeometry(0.6, 0.7, 0.6), stone, -0.5 + Math.sin(a) * 2.2 + Math.cos(a) * j * 1, 8.35, -1.5 + Math.cos(a) * 2.2 - Math.sin(a) * j * 1);
    }
  }
  add(new THREE.CylinderGeometry(1, 1.1, 4, 8), stone, 1.6, 10, 0.5);
  add(new THREE.ConeGeometry(1.4, 2.8, 8), roof, 1.6, 13.4, 0.5);
  // flags on the keep tower and two corner towers
  const flagMat = new THREE.MeshStandardMaterial({ color: RED, side: THREE.DoubleSide, roughness: 0.7, flatShading: true });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x3a2a1a });
  for (const [x, y, z] of [[1.6, 14.8, 0.5], [-S, 7.6, S], [S, 7.6, S]]) {
    add(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 5), poleMat, x, y, z);
    const g = new THREE.PlaneGeometry(1.8, 1, 8, 3);
    g.translate(0.9, 0, 0);
    const f = add(g, flagMat, x + 0.05, y + 0.65, z);
    f.userData.rest = Float32Array.from(g.attributes.position.array);
    flags.push(f);
  }
  return group;
}

function trees() {
  const spots: [number, number, number][] = [];
  let seed = 1;
  while (spots.length < 110 && seed < 5000) {
    seed++;
    const x = (rand(seed) - 0.5) * 120;
    const z = -rand(seed + 9000) * 70 + 12;
    const nearCastle = Math.hypot(x - 15, z + 16) < 11 || Math.abs(x - riverX(z)) < 4;
    const centre = Math.abs(x + 2) < 11 && z > -14; // keep the middle of the frame calm
    const far = Math.hypot(x, z + 10) > 48;
    if (nearCastle || centre || far) continue;
    spots.push([x, z, 0.7 + rand(seed + 77) * 0.7]);
  }
  const group = new THREE.Group();
  const leaf = new THREE.InstancedMesh(new THREE.ConeGeometry(1.1, 2.6, 6), new THREE.MeshStandardMaterial({ color: 0x3f4a24, flatShading: true }), spots.length * 2);
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.14, 0.2, 1, 5), new THREE.MeshStandardMaterial({ color: 0x3b2a18, flatShading: true }), spots.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const tint = new THREE.Color();
  spots.forEach(([x, z, s], i) => {
    const y = height(x, z);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand(i) * 6);
    m.compose(new THREE.Vector3(x, y + 0.5 * s, z), q, new THREE.Vector3(s, s, s));
    trunk.setMatrixAt(i, m);
    m.compose(new THREE.Vector3(x, y + 1.9 * s, z), q, new THREE.Vector3(s, s, s));
    leaf.setMatrixAt(i * 2, m);
    m.compose(new THREE.Vector3(x, y + 2.9 * s, z), q, new THREE.Vector3(s * 0.75, s * 0.8, s * 0.75));
    leaf.setMatrixAt(i * 2 + 1, m);
    tint.setHSL(0.17 + rand(i + 3) * 0.06, 0.35, 0.18 + rand(i + 5) * 0.08);
    leaf.setColorAt(i * 2, tint);
    leaf.setColorAt(i * 2 + 1, tint);
  });
  leaf.castShadow = trunk.castShadow = true;
  group.add(leaf, trunk);
  return group;
}

/** Warm dusk sky as a screen-space gradient with a soft sun glow. */
function sky() {
  const c = document.createElement("canvas");
  c.width = 16;
  c.height = 512;
  const g = c.getContext("2d")!;
  const gr = g.createLinearGradient(0, 0, 0, 512);
  gr.addColorStop(0, "#120a06");
  gr.addColorStop(0.12, "#2e1b0f");
  gr.addColorStop(0.24, "#8a5428");
  gr.addColorStop(0.32, "#d99a50");
  gr.addColorStop(0.4, "#efc07a");
  gr.addColorStop(1, "#b77a3e");
  g.fillStyle = gr;
  g.fillRect(0, 0, 16, 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function Battlefield3D({ intensity = 1, vignette = true }: { intensity?: number; vignette?: boolean }) {
  const mount = useRef<HTMLDivElement>(null);
  useThreeScene(mount, ({ renderer, scene, camera }) => {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMappingExposure = 1.05;
    scene.background = sky();
    scene.fog = new THREE.Fog(0xa86b36, 30, 120);
    camera.far = 300;
    camera.updateProjectionMatrix();

    scene.add(new THREE.HemisphereLight(0xffd9a0, 0x3a2614, 1.3));
    const sun = new THREE.DirectionalLight(0xffb766, 3.2);
    sun.position.set(-40, 22, -60); // low, behind the castle: long shadows toward the camera, rim light
    sun.target.position.set(5, 0, -10);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 160 });
    sun.shadow.bias = -0.0008;
    scene.add(sun, sun.target);
    const fill = new THREE.DirectionalLight(0xffe3c0, 0.6);
    fill.position.set(20, 15, 30);
    scene.add(fill);

    scene.add(terrain(), trees());
    // the river: a warm sheet of light reflecting the sky
    const water = new THREE.Mesh(new THREE.PlaneGeometry(220, 220), new THREE.MeshStandardMaterial({ color: 0xf3c987, emissive: 0xb0662a, emissiveIntensity: 0.55, roughness: 0.2, metalness: 0.3 }));
    water.rotation.x = -Math.PI / 2;
    water.position.y = -3.6;
    scene.add(water);
    const flags: THREE.Mesh[] = [];
    const c = castle(flags);
    c.position.set(15, 2.2, -16);
    c.rotation.y = -0.5;
    scene.add(c);

    // the sun itself, low in the sky between the hills
    const sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowSprite(128, "rgba(255,226,170,1)", "rgba(255,150,60,0)"), blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    sunGlow.position.set(-55, 22, -110);
    sunGlow.scale.set(70, 70, 1);
    scene.add(sunGlow);

    // dust motes drifting in the light
    const N = 260;
    const base = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) base.set([(rand(i) - 0.5) * 50, rand(i + 500) * 9 + 0.5, -rand(i + 900) * 30 + 8], i * 3);
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute("position", new THREE.BufferAttribute(base.slice(), 3));
    const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ size: 0.16, map: glowSprite(), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    scene.add(dust);

    // shadows never move: draw the shadow map once
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;

    const look = new THREE.Vector3();
    return {
      frame(t) {
        const a = (t / LOOP) * Math.PI * 2;
        camera.position.set(-4 + Math.sin(a) * 6, 8.5 + Math.sin(a * 2) * 0.8, 30 + Math.cos(a) * 3);
        look.set(3 + Math.sin(a) * 2.5, 3.5, -12);
        camera.lookAt(look);

        const p = dustGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < N; i++) {
          const s = rand(i + 33);
          p.setXYZ(i,
            base[i * 3] + Math.sin(t * 0.21 + s * 40) * 1.6 + ((t * 0.35 * (0.5 + s)) % 12) - 6,
            base[i * 3 + 1] + Math.sin(t * 0.33 + s * 17) * 0.6,
            base[i * 3 + 2] + Math.cos(t * 0.18 + s * 23) * 1.2);
        }
        p.needsUpdate = true;

        for (const f of flags) {
          const g = f.geometry.attributes.position as THREE.BufferAttribute;
          const rest = f.userData.rest as Float32Array;
          for (let i = 0; i < g.count; i++) {
            const x = rest[i * 3];
            g.setZ(i, Math.sin(x * 2.6 - t * 5 + f.position.x) * 0.16 * x);
            g.setY(i, rest[i * 3 + 1] - x * x * 0.03);
          }
          g.needsUpdate = true;
          f.geometry.computeVertexNormals();
        }
      },
    };
  }, { alpha: false, fov: 40 });

  return (
    <div className="three-stage" style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
      <div ref={mount} style={{ position: "absolute", inset: 0 }} />
      {vignette && (
        <div style={{ position: "absolute", inset: 0, pointerEvents: "none", background: "radial-gradient(ellipse 75% 70% at 50% 48%, transparent 40%, rgba(12,7,4,0.72) 100%)" }} />
      )}
      {intensity < 1 && <div style={{ position: "absolute", inset: 0, pointerEvents: "none", background: "#0c0704", opacity: 1 - intensity }} />}
    </div>
  );
}
