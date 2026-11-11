// 3D standings: one stone tower per team, in the team colour, growing to its
// share of the leader's value. Towers are centred in equal columns across
// x 160–1760 with their bases at y 860 (stage px), so DOM labels can sit
// underneath in a plain flex row. Transparent background.

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { useThreeScene } from "./runtime";

export type TowerTeam = { name: string; color: string; value: number; label?: string };

const LEFT = 160;
const RIGHT = 1760;
const BASE_Y = 860;
const MAX_PX = 560; // tallest tower, in stage px
const MIN_PX = 46;

function bricks() {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#e9e4da";
  g.fillRect(0, 0, 128, 128);
  for (let row = 0; row < 4; row++) {
    for (let col = -1; col < 3; col++) {
      const x = col * 64 + (row % 2) * 32;
      const shade = 225 + Math.round(Math.sin(row * 7 + col * 3) * 14);
      g.fillStyle = `rgb(${shade},${shade - 4},${shade - 12})`;
      g.fillRect(x + 2, row * 32 + 2, 60, 28);
    }
  }
  g.fillStyle = "rgba(60,45,30,0.55)";
  for (let row = 0; row <= 4; row++) g.fillRect(0, row * 32 - 1, 128, 3);
  for (let row = 0; row < 4; row++) for (let col = 0; col < 3; col++) g.fillRect(col * 64 + (row % 2) * 32 - 1, row * 32, 3, 32);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

type Tower = {
  group: THREE.Group;
  body: THREE.Mesh;
  top: THREE.Group;
  tex: THREE.Texture;
  mat: THREE.MeshStandardMaterial;
  flag: THREE.Mesh;
  flagRest: Float32Array;
  h: number; // current height (world)
  target: number;
};

export function StandingsTowers({ teams }: { teams: TowerTeam[] }) {
  const mount = useRef<HTMLDivElement>(null);
  const api = useRef<((teams: TowerTeam[]) => void) | null>(null);
  const latest = useRef(teams);
  latest.current = teams;

  useThreeScene(mount, ({ scene, camera, renderer }) => {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // Slightly above, looking down a touch. Bases sit on y=0, z=0; the view is
    // shifted so that line lands on BASE_Y, and x is solved from the projection
    // so the towers centre exactly in their DOM columns.
    camera.position.set(0, 7, 26);
    camera.lookAt(0, 4.4, 0);
    camera.updateMatrixWorld();
    const probe = new THREE.Vector3(1, 0, 0).project(camera);
    camera.setViewOffset(1920, 1080, 0, ((1 - (2 * BASE_Y) / 1080 - probe.y) / 2) * 1080, 1920, 1080);
    const c = probe.x; // NDC x per world unit along the base line
    const px = { k: 1 / (960 * c), x: (p: number) => (p / 960 - 1) / c };
    const baseY = 0;

    const key = new THREE.DirectionalLight(0xfff0d8, 2.4);
    key.position.set(-10, 18, 14);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 1024);
    Object.assign(key.shadow.camera, { left: -24, right: 24, top: 16, bottom: -6, near: 1, far: 60 });
    const rim = new THREE.DirectionalLight(0xffc477, 1.2);
    rim.position.set(12, 6, -10);
    scene.add(key, rim, new THREE.HemisphereLight(0xfff4e0, 0x3a2a1a, 0.9));
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    scene.environmentIntensity = 0.4;

    // shadow catcher under the row
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 14), new THREE.ShadowMaterial({ opacity: 0.35 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, baseY, 0);
    ground.receiveShadow = true;
    scene.add(ground);

    const stoneTex = bricks();
    const gold = new THREE.MeshStandardMaterial({ color: 0xd2a650, metalness: 0.9, roughness: 0.3 });
    const capMat = new THREE.MeshStandardMaterial({ color: 0x5b4d3e, roughness: 0.9 });
    let towers: Tower[] = [];

    const build = (list: TowerTeam[]) => {
      for (const t of towers) scene.remove(t.group);
      towers = [];
      const n = Math.max(1, list.length);
      const colW = (RIGHT - LEFT) / n;
      const w = Math.min(colW * 0.48, 150) * px.k;
      list.forEach((team, i) => {
        const group = new THREE.Group();
        group.position.set(px.x(LEFT + colW * (i + 0.5)), baseY, 0);
        const tex = stoneTex.clone();
        tex.needsUpdate = true;
        const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(team.color), map: tex, roughness: 0.85 });
        const geo = new THREE.BoxGeometry(w, 1, w);
        geo.translate(0, 0.5, 0);
        const body = new THREE.Mesh(geo, mat);
        body.castShadow = body.receiveShadow = true;
        // plinth
        const plinth = new THREE.Mesh(new THREE.BoxGeometry(w * 1.3, 0.35, w * 1.3), capMat);
        plinth.position.y = 0.175;
        plinth.castShadow = plinth.receiveShadow = true;
        // top: overhanging ledge, gold band, merlons, flag
        const top = new THREE.Group();
        const light = new THREE.MeshStandardMaterial({ color: new THREE.Color(team.color).lerp(new THREE.Color(0xf3e7cf), 0.3), map: tex, roughness: 0.8 });
        const ledge = new THREE.Mesh(new THREE.BoxGeometry(w * 1.18, 0.3, w * 1.18), light);
        ledge.position.y = 0.15;
        ledge.castShadow = true;
        const band = new THREE.Mesh(new THREE.BoxGeometry(w * 1.2, 0.07, w * 1.2), gold);
        band.position.y = 0.02;
        top.add(ledge, band);
        // merlons: four corners and the middle of each side
        const m = w * 0.24;
        const e = w * 0.47;
        for (const [x, z] of [[-e, -e], [e, -e], [-e, e], [e, e], [0, -e], [0, e], [-e, 0], [e, 0]]) {
          const mer = new THREE.Mesh(new THREE.BoxGeometry(m, m * 1.15, m), light);
          mer.position.set(x, 0.3 + m * 0.575, z);
          mer.castShadow = true;
          top.add(mer);
        }
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.6, 6), gold);
        pole.position.y = 0.3 + 0.8;
        const fg = new THREE.PlaneGeometry(0.9, 0.5, 10, 3);
        fg.translate(0.45, 0, 0);
        const flag = new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ color: new THREE.Color(team.color), side: THREE.DoubleSide, roughness: 0.6 }));
        flag.position.set(0.04, 0.3 + 1.35, 0);
        top.add(pole, flag);
        group.add(plinth, body, top);
        scene.add(group);
        towers.push({ group, body, top, tex, mat, flag, flagRest: Float32Array.from(fg.attributes.position.array), h: MIN_PX * px.k, target: MIN_PX * px.k });
      });
      setTargets(list);
    };
    const setTargets = (list: TowerTeam[]) => {
      const max = Math.max(1e-6, ...list.map((t) => t.value));
      list.forEach((team, i) => {
        const tw = towers[i];
        if (!tw) return;
        const frac = Math.max(0, team.value) / max;
        tw.target = (MIN_PX + (MAX_PX - MIN_PX) * frac) * px.k;
        tw.mat.color.set(team.color);
        (tw.flag.material as THREE.MeshStandardMaterial).color.set(team.color);
      });
    };
    let shape = "";
    api.current = (list) => {
      const s = list.map((t) => t.name).join("|");
      if (s !== shape) { shape = s; build(list); } else setTargets(list);
    };
    api.current(latest.current);

    return {
      frame(t, dt) {
        const k = 1 - Math.exp(-dt * 2.2); // smooth approach
        towers.forEach((tw, i) => {
          tw.h += (tw.target - tw.h) * k;
          const plinthH = 0.35;
          tw.body.scale.y = Math.max(0.01, tw.h - plinthH);
          tw.body.position.y = plinthH;
          tw.top.position.y = tw.h;
          tw.tex.repeat.set(1, Math.max(1, tw.h / 1.4));
          const g = tw.flag.geometry.attributes.position as THREE.BufferAttribute;
          for (let j = 0; j < g.count; j++) {
            const x = tw.flagRest[j * 3];
            g.setZ(j, Math.sin(x * 5 - t * 5 + i) * 0.07 * x * 2);
          }
          g.needsUpdate = true;
          tw.flag.geometry.computeVertexNormals();
          tw.group.rotation.y = -0.35 + Math.sin(t * 0.3 + i) * 0.03;
        });
      },
      dispose() { api.current = null; stoneTex.dispose(); },
    };
  }, { fov: 30 });

  useEffect(() => { api.current?.(teams); }, [teams]);

  return <div ref={mount} style={{ position: "absolute", inset: 0, pointerEvents: "none" }} />;
}
