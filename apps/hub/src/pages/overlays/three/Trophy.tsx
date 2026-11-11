// Grand final reveal: a gold cup rises out of the dark on a plinth, a light
// sweeps across it, sparks burst at ~1.2 s, then it turns slowly under god
// rays with embers drifting up. Solid dark background; the lower ~300 px are
// left clear for the champions' name (DOM, layered on top).

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { clamp01, easeInOut, easeOutCubic, glowSprite, H, rand, useThreeScene, W } from "./runtime";

const BURST_AT = 1.2;
const BURST_N = 700;
const EMBER_N = 220;

function cup() {
  const gold = new THREE.MeshStandardMaterial({ color: 0xe0b354, metalness: 1, roughness: 0.18 });
  const goldDark = new THREE.MeshStandardMaterial({ color: 0xb88a35, metalness: 1, roughness: 0.32 });
  const g = new THREE.Group();
  // profile (radius, height) from the foot up to the lip
  const prof: [number, number][] = [
    [0, 0], [1.25, 0], [1.28, 0.08], [1.2, 0.2], [0.95, 0.26], [0.9, 0.36], [0.62, 0.5], [0.34, 0.66],
    [0.26, 0.9], [0.24, 1.3], [0.42, 1.45], [0.46, 1.55], [0.3, 1.66], [0.24, 1.8], [0.3, 1.98],
    [0.55, 2.1], [0.95, 2.3], [1.25, 2.65], [1.42, 3.1], [1.5, 3.6], [1.55, 3.95], [1.66, 4.05], [1.62, 4.12],
    [1.48, 4.05], [1.4, 3.7], [0, 3.6],
  ];
  const body = new THREE.Mesh(new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 96), gold);
  body.castShadow = true;
  g.add(body);
  // decorative rings
  for (const [y, r] of [[2.62, 1.24], [3.95, 1.56], [1.5, 0.47]]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.045, 12, 96), goldDark);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y;
    g.add(ring);
  }
  // handles
  for (const s of [-1, 1]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * 1.4, 3.55, 0), new THREE.Vector3(s * 2.15, 3.75, 0), new THREE.Vector3(s * 2.45, 3.2, 0),
      new THREE.Vector3(s * 2.1, 2.55, 0), new THREE.Vector3(s * 1.45, 2.35, 0), new THREE.Vector3(s * 1.2, 2.55, 0),
    ]);
    const h = new THREE.Mesh(new THREE.TubeGeometry(curve, 64, 0.1, 14), gold);
    g.add(h);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.14, 20, 14), gold);
    knob.position.set(s * 2.45, 3.2, 0);
    g.add(knob);
  }
  // finial gem on a small lid
  const lid = new THREE.Mesh(new THREE.SphereGeometry(1.4, 64, 20, 0, Math.PI * 2, 0, Math.PI * 0.28), gold);
  lid.position.y = 2.75;
  g.add(lid);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.16, 0.5, 16), gold);
  stem.position.y = 4.2;
  g.add(stem);
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), new THREE.MeshStandardMaterial({ color: 0xff3b30, metalness: 0.2, roughness: 0.05, emissive: 0x5a0808 }));
  gem.position.y = 4.6;
  gem.scale.y = 1.4;
  g.add(gem);
  return { group: g, gem };
}

function plinth(color: THREE.Color) {
  const g = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ color: 0x140d0a, roughness: 0.45, metalness: 0 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xc9a14a, metalness: 1, roughness: 0.3 });
  const band = new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.1, emissive: color, emissiveIntensity: 0.25 });
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, y: number) => { const x = new THREE.Mesh(geo, m); x.position.y = y; x.receiveShadow = true; g.add(x); return x; };
  add(new THREE.CylinderGeometry(2.3, 2.6, 0.6, 64), stone, -0.3);
  const rimTop = new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.045, 10, 96), gold);
  rimTop.rotation.x = Math.PI / 2;
  rimTop.position.y = 0;
  g.add(rimTop);
  add(new THREE.CylinderGeometry(2.62, 2.62, 0.05, 64), gold, -0.6);
  const ribbon = add(new THREE.CylinderGeometry(2.45, 2.52, 0.16, 64, 1, true), band, -0.32);
  return { group: g, band, ribbon };
}

/** Additive fan of light shafts behind the cup. */
function rays() {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 512;
  const g = c.getContext("2d")!;
  const gr = g.createLinearGradient(0, 512, 0, 0);
  gr.addColorStop(0, "rgba(255,210,130,0.9)");
  gr.addColorStop(1, "rgba(255,170,60,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 512);
  const side = g.createLinearGradient(0, 0, 64, 0);
  side.addColorStop(0, "rgba(0,0,0,1)");
  side.addColorStop(0.5, "rgba(0,0,0,0)");
  side.addColorStop(1, "rgba(0,0,0,1)");
  g.globalCompositeOperation = "destination-out";
  g.fillStyle = side;
  g.fillRect(0, 0, 64, 512);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const group = new THREE.Group();
  const mats: THREE.MeshBasicMaterial[] = [];
  for (let i = 0; i < 14; i++) {
    const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.12 + rand(i) * 0.12, side: THREE.DoubleSide });
    mats.push(m);
    const geo = new THREE.PlaneGeometry(0.9 + rand(i + 4) * 1.8, 16);
    geo.translate(0, 8, 0);
    const mesh = new THREE.Mesh(geo, m);
    mesh.rotation.z = (i / 14 - 0.5) * Math.PI * 1.1 + (rand(i + 9) - 0.5) * 0.2;
    group.add(mesh);
  }
  return { group, mats };
}

export function TrophyReveal({ playKey, color = "#c9a14a" }: { playKey?: unknown; color?: string }) {
  const mount = useRef<HTMLDivElement>(null);
  const teamColor = useRef(new THREE.Color(color));
  const tinted = useRef<{ band?: THREE.MeshStandardMaterial; rim?: THREE.PointLight }>({});

  useThreeScene(mount, ({ renderer, scene, camera }) => {
    renderer.setClearColor(0x080504, 1);
    renderer.toneMappingExposure = 1.1;
    renderer.shadowMap.enabled = true;
    scene.background = (() => {
      const c = document.createElement("canvas");
      c.width = 512;
      c.height = 288;
      const g = c.getContext("2d")!;
      const gr = g.createRadialGradient(256, 120, 10, 256, 140, 330);
      gr.addColorStop(0, "#3a2414");
      gr.addColorStop(0.5, "#140c07");
      gr.addColorStop(1, "#050302");
      g.fillStyle = gr;
      g.fillRect(0, 0, 512, 288);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    })();
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    scene.environmentIntensity = 0.6;

    camera.position.set(0, 3.4, 18);
    camera.lookAt(0, 2.2, 0);
    // lift the subject so the lower ~300 px stay free for the champions' name
    camera.setViewOffset(W, H, 0, 125, W, H);

    const { group: trophy, gem } = cup();
    const base = plinth(teamColor.current);
    tinted.current.band = base.band;
    const stand = new THREE.Group();
    stand.add(base.group, trophy);
    scene.add(stand);

    const key = new THREE.SpotLight(0xffe2b0, 0, 40, 0.5, 0.6, 1.2);
    key.position.set(-4, 12, 8);
    key.target = trophy;
    key.castShadow = true;
    const sweep = new THREE.PointLight(0xfff1d0, 0, 14, 1.5);
    const rim = new THREE.PointLight(teamColor.current.getHex(), 0, 20, 1.2);
    rim.position.set(3, 4, -4);
    tinted.current.rim = rim;
    const top = new THREE.PointLight(0xffc066, 0, 18, 1.4);
    top.position.set(0, 9, 3);
    scene.add(key, sweep, rim, top, new THREE.AmbientLight(0xffe0b0, 0.08));

    const ray = rays();
    ray.group.position.set(0, 2.2, -5);
    scene.add(ray.group);

    // floor glow
    const floor = new THREE.Mesh(new THREE.CircleGeometry(5.5, 64), new THREE.MeshBasicMaterial({ map: glowSprite(256, "rgba(255,190,100,0.35)", "rgba(255,140,40,0)"), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.62;
    scene.add(floor);

    // sparks: one burst, every particle's path is a function of time (exportable)
    const spark = glowSprite(64, "rgba(255,244,214,1)", "rgba(255,170,50,0)");
    const burstGeo = new THREE.BufferGeometry();
    burstGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(BURST_N * 3), 3));
    const burstMat = new THREE.PointsMaterial({ size: 0.16, map: spark, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, color: 0xffd27a });
    const burst = new THREE.Points(burstGeo, burstMat);
    scene.add(burst);
    const vel = Array.from({ length: BURST_N }, (_, i) => {
      const a = rand(i) * Math.PI * 2;
      const up = rand(i + 1000) * 0.9 + 0.1;
      const sp = 4 + rand(i + 2000) * 9;
      return new THREE.Vector3(Math.cos(a) * sp * (1 - up * 0.5), up * sp * 1.1, Math.sin(a) * sp * (1 - up * 0.5) * 0.6);
    });
    const emberGeo = new THREE.BufferGeometry();
    emberGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(EMBER_N * 3), 3));
    const emberMat = new THREE.PointsMaterial({ size: 0.09, map: spark, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, color: 0xffb54d, opacity: 0 });
    scene.add(new THREE.Points(emberGeo, emberMat));

    const composer = new EffectComposer(renderer);
    composer.setPixelRatio(1);
    composer.setSize(W, H);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(W / 2, H / 2), 0.5, 0.45, 0.88));
    composer.addPass(new OutputPass());

    return {
      frame(t) {
        const rise = easeOutCubic(t / 1.3);
        stand.position.y = -8 * (1 - rise);
        stand.rotation.y = -0.9 * (1 - rise) + t * 0.32;
        const on = easeInOut(t / 1.4);
        key.intensity = 55 * on;
        scene.environmentIntensity = 0.6 * (0.1 + 0.9 * on); // rises out of the dark
        top.intensity = 10 * on;
        rim.intensity = 22 * easeInOut((t - 0.6) / 1.2);
        // light sweep across the front, once
        const s = clamp01((t - 0.5) / 1.4);
        sweep.position.set(-6 + 12 * s, 3.2, 3);
        sweep.intensity = Math.sin(s * Math.PI) * 30;
        gem.rotation.y = t * 1.5;

        const ro = easeInOut((t - 0.8) / 1.5);
        ray.group.rotation.z = Math.sin(t * 0.15) * 0.12;
        ray.mats.forEach((m, i) => { m.opacity = ro * (0.1 + 0.1 * (0.5 + 0.5 * Math.sin(t * 0.7 + i * 1.7))); });
        (floor.material as THREE.MeshBasicMaterial).opacity = on;

        const bt = t - BURST_AT;
        const bp = burstGeo.attributes.position as THREE.BufferAttribute;
        if (bt > 0) {
          for (let i = 0; i < BURST_N; i++) {
            const v = vel[i];
            const drag = (1 - Math.exp(-bt * 1.6)) / 1.6;
            bp.setXYZ(i, v.x * drag, 3.8 + v.y * drag - 2.2 * bt * bt * 0.5, v.z * drag);
          }
          burstMat.opacity = Math.max(0, 1 - bt / 2.6);
          burstMat.size = 0.16 * (1 - bt / 4);
        } else burstMat.opacity = 0;
        bp.needsUpdate = true;

        const ep = emberGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < EMBER_N; i++) {
          const ph = (t * (0.06 + rand(i + 7) * 0.08) + rand(i)) % 1;
          ep.setXYZ(i, (rand(i + 50) - 0.5) * 16 + Math.sin(t * 0.5 + i) * 0.6, -1 + ph * 12, (rand(i + 80) - 0.5) * 8 - 2);
        }
        ep.needsUpdate = true;
        emberMat.opacity = 0.8 * easeInOut((t - 1.4) / 1.5);
      },
      render: () => composer.render(),
      dispose: () => composer.dispose(),
    };
  }, { restartKey: playKey, alpha: false, fov: 32 });

  useEffect(() => {
    teamColor.current.set(color);
    tinted.current.band?.color.set(color);
    tinted.current.band?.emissive.set(color);
    tinted.current.rim?.color.set(color);
  }, [color]);

  return <div ref={mount} style={{ position: "absolute", inset: 0 }} />;
}
