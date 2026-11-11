// Versus intro: two cloth banners in the team colours drop in on gold poles
// and unfurl (~1.6 s), then sway in a light breeze. Transparent background:
// team names and players are DOM text layered on top, in the centre column.

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { clamp01, easeInOut, easeOutBack, easeOutCubic, pxToWorld, useThreeScene } from "./runtime";

const COLS = 22;
const ROWS = 44;
const TEX_W = 512;
const TEX_H = 1152;

/** Brand art painted onto the cloth (loaded once, the banner repaints when each arrives). */
type Art = { swords?: HTMLImageElement; header?: HTMLImageElement; flourish?: HTMLImageElement };

const INK = "#1a110b";

/** Draw a single-colour SVG (used as a shape, like the CSS masks in overlays.css) in a gold gradient. */
function goldShape(g: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.ceil(w);
  c.height = Math.ceil(h);
  const cg = c.getContext("2d")!;
  cg.drawImage(img, 0, 0, w, h);
  cg.globalCompositeOperation = "source-in";
  const gr = cg.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, "#f0d48f");
  gr.addColorStop(0.6, "#d4ac5a");
  gr.addColorStop(1, "#9c7425");
  cg.fillStyle = gr;
  cg.fillRect(0, 0, w, h);
  g.drawImage(c, x, y);
}

/**
 * Banner cloth in the LOS6 look (flat faceted vector, ink outlines, antique gold,
 * aged): the team colour deepened towards ink, broad facets instead of a glossy
 * gradient, a header ornament, the team's crest (or, without one, the crossed swords
 * in a dark medallion) and a gold flourish near the swallowtail.
 */
function drawCloth(canvas: HTMLCanvasElement, color: string, art: Art, logo?: HTMLImageElement | null) {
  const g = canvas.getContext("2d")!;
  const w = TEX_W;
  const h = TEX_H;
  const tail = 150;
  g.clearRect(0, 0, w, h);
  const shape = (inset: number) => {
    g.beginPath();
    g.moveTo(inset, inset);
    g.lineTo(w - inset, inset);
    g.lineTo(w - inset, h - inset * 1.4);
    g.lineTo(w / 2, h - tail - inset * 1.1);
    g.lineTo(inset, h - inset * 1.4);
    g.closePath();
  };

  // team colour pulled towards the brand: less saturated, a touch of ink and oxblood
  const base = new THREE.Color(color).lerp(new THREE.Color("#2c1e14"), 0.28);
  const hsl = { h: 0, s: 0, l: 0 };
  base.getHSL(hsl);
  const tone = (dl: number) => `hsl(${hsl.h * 360} ${Math.min(100, hsl.s * 82)}% ${Math.max(5, Math.min(70, (hsl.l + dl) * 100))}%)`;

  shape(0);
  g.save();
  g.clip();
  g.fillStyle = tone(0);
  g.fillRect(0, 0, w, h);
  // facets: big flat planes, light from the upper left
  const facet = (pts: number[], dl: number) => {
    g.beginPath();
    g.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
    g.closePath();
    g.fillStyle = tone(dl);
    g.fill();
  };
  facet([0, 0, w * 0.55, 0, w * 0.2, h * 0.45, 0, h * 0.6], 0.06);
  facet([w * 0.55, 0, w, 0, w, h * 0.3, w * 0.62, h * 0.42], -0.03);
  facet([0, h * 0.6, w * 0.2, h * 0.45, w * 0.5, h * 0.75, 0, h], 0.02);
  facet([w * 0.62, h * 0.42, w, h * 0.3, w, h, w * 0.5, h * 0.75], -0.07);
  facet([w * 0.2, h * 0.45, w * 0.62, h * 0.42, w * 0.5, h * 0.75], 0.0);
  // aged: fine speckle and burnt edges
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.fillStyle = INK;
  for (let i = 0; i < 2600; i++) {
    g.globalAlpha = 0.05 + rnd() * 0.08;
    g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2);
  }
  g.globalAlpha = 1;
  const burn = g.createRadialGradient(w / 2, h * 0.42, w * 0.2, w / 2, h * 0.45, h * 0.62);
  burn.addColorStop(0, "rgba(26,17,11,0)");
  burn.addColorStop(1, "rgba(26,17,11,0.55)");
  g.fillStyle = burn;
  g.fillRect(0, 0, w, h);
  const top = g.createLinearGradient(0, 0, 0, 90);
  top.addColorStop(0, "rgba(0,0,0,0.5)");
  top.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = top;
  g.fillRect(0, 0, w, 90);
  g.restore();

  // trim: thick ink outline, antique gold band, ink inner line, fine gold line
  const gold = g.createLinearGradient(0, 0, w, h);
  gold.addColorStop(0, "#f0d48f");
  gold.addColorStop(0.5, "#d4ac5a");
  gold.addColorStop(1, "#9c7425");
  g.lineJoin = "miter";
  g.strokeStyle = INK;
  g.lineWidth = 14;
  shape(7);
  g.stroke();
  g.strokeStyle = gold;
  g.lineWidth = 16;
  shape(20);
  g.stroke();
  g.strokeStyle = INK;
  g.lineWidth = 5;
  shape(31);
  g.stroke();
  g.strokeStyle = gold;
  g.lineWidth = 3;
  shape(46);
  g.stroke();

  // header ornament
  if (art.header) {
    const hw = 380;
    goldShape(g, art.header, (w - hw) / 2, 150, hw, hw * (art.header.height / art.header.width || 0.25));
  }
  const cx = w / 2, cy = 560, R = 165;
  if (logo) {
    // the team crest, as large as the medallion area allows
    const lw = Math.min(340, 380 * (logo.width / logo.height));
    const lh = lw * (logo.height / logo.width);
    g.save();
    g.shadowColor = "rgba(0,0,0,0.65)";
    g.shadowBlur = 18;
    g.shadowOffsetY = 8;
    g.drawImage(logo, cx - lw / 2, cy - lh / 2, lw, lh);
    g.restore();
  } else {
  // medallion: ink disc, gold ring, swords inside
  g.beginPath();
  g.arc(cx, cy, R, 0, Math.PI * 2);
  g.fillStyle = INK;
  g.fill();
  g.lineWidth = 12;
  g.strokeStyle = gold;
  g.stroke();
  g.beginPath();
  g.arc(cx, cy, R - 20, 0, Math.PI * 2);
  g.lineWidth = 3;
  g.stroke();
  if (art.swords) {
    const s = 250;
    g.save();
    g.shadowColor = "rgba(0,0,0,0.6)";
    g.shadowBlur = 12;
    g.shadowOffsetY = 5;
    g.drawImage(art.swords, cx - s / 2, cy - (s * (art.swords.height / art.swords.width)) / 2, s, s * (art.swords.height / art.swords.width));
    g.restore();
  }
  }
  // flourish towards the tail
  if (art.flourish) {
    const fw = 320;
    goldShape(g, art.flourish, (w - fw) / 2, 800, fw, fw * (art.flourish.height / art.flourish.width || 0.4));
  }
}

type Banner = {
  group: THREE.Group;
  cloth: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshPhysicalMaterial>;
  canvas: HTMLCanvasElement;
  tex: THREE.CanvasTexture;
  rest: Float32Array;
  side: 1 | -1;
  home: THREE.Vector3;
};

/** `logoA` / `logoB`: team crest images painted on the cloth (crossed swords when missing). */
export function VersusBanners({ colorA, colorB, logoA, logoB, playKey }: { colorA: string; colorB: string; logoA?: string | null; logoB?: string | null; playKey?: unknown }) {
  const mount = useRef<HTMLDivElement>(null);
  const banners = useRef<Banner[]>([]);
  const art = useRef<Art>({});
  const logos = useRef<(HTMLImageElement | null)[]>([null, null]);
  const colors = useRef([colorA, colorB]);
  colors.current = [colorA, colorB];
  const paint = (b: Banner, i: number) => { drawCloth(b.canvas, colors.current[i], art.current, logos.current[i]); b.tex.needsUpdate = true; };

  useThreeScene(mount, ({ renderer, scene, camera, texture }) => {
    const D = 20;
    camera.position.set(0, 0, D);
    camera.lookAt(0, 0, 0);
    const px = pxToWorld(camera, D);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    scene.environmentIntensity = 0.35;

    const key = new THREE.DirectionalLight(0xffdcae, 2.1);
    key.position.set(-9, 8, 7); // raking light so the folds read
    const rim = new THREE.DirectionalLight(0xffc477, 1.6);
    rim.position.set(8, 4, -6);
    scene.add(key, rim, new THREE.AmbientLight(0xfff0dd, 0.12));

    const gold = new THREE.MeshStandardMaterial({ color: 0xc9a14a, metalness: 0.9, roughness: 0.42 });
    const clothW = 380 * px.k;
    const clothH = 800 * px.k;
    const make = (side: 1 | -1, color: string): Banner => {
      const group = new THREE.Group();
      const cx = side === -1 ? px.x(320) : px.x(1600);
      const topY = px.y(150);
      const home = new THREE.Vector3(cx, topY, 0);
      group.position.copy(home);
      // pole on the outer side, crossbar on top, finials
      const poleX = side * (clothW / 2 + 0.28);
      const poleLen = clothH + 1.3;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, poleLen, 16), gold);
      pole.position.set(poleX, 0.85 - poleLen / 2, 0);
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, clothW + 0.9, 12), gold);
      bar.rotation.z = Math.PI / 2;
      bar.position.set(0, 0.05, 0.05);
      const finial = new THREE.Mesh(new THREE.SphereGeometry(0.2, 20, 14), gold);
      finial.position.set(poleX, 0.85, 0);
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.5, 14), gold);
      spike.position.set(poleX, 1.25, 0);
      const caps = [-1, 1].map((s) => {
        const m = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), gold);
        m.position.set(s * (clothW / 2 + 0.45), 0.05, 0.05);
        return m;
      });
      group.add(pole, bar, finial, spike, ...caps);

      const canvas = document.createElement("canvas");
      canvas.width = TEX_W;
      canvas.height = TEX_H;
      drawCloth(canvas, color, art.current, logos.current[side === -1 ? 0 : 1]);
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      const geo = new THREE.PlaneGeometry(clothW, clothH, COLS, ROWS);
      geo.translate(0, -clothH / 2, 0); // hang from the top edge
      const mat = new THREE.MeshPhysicalMaterial({
        map: tex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.92, sheen: 0.45, sheenRoughness: 0.8,
        sheenColor: new THREE.Color(color).lerp(new THREE.Color(0xf0d48f), 0.6),
      });
      const cloth = new THREE.Mesh(geo, mat);
      cloth.position.z = 0.12;
      group.add(cloth);
      scene.add(group);
      return { group, cloth, canvas, tex, rest: Float32Array.from(geo.attributes.position.array), side, home };
    };
    banners.current = [make(-1, colors.current[0]), make(1, colors.current[1])];

    // brand art on the cloth: repaint both banners as each piece arrives
    const repaint = () => banners.current.forEach(paint);
    texture("/brand/crossed-swords.webp", (t) => {
      art.current.swords = t.image as HTMLImageElement;
      repaint();
      t.dispose();
    });
    for (const [k, src] of [["header", "/brand/header-2.svg"], ["flourish", "/brand/flourish-gold-2.svg"]] as const) {
      const img = new Image();
      img.onload = () => { art.current[k] = img; repaint(); };
      img.src = src;
    }

    return {
      frame(t) {
        for (const b of banners.current) {
          // drop in from above with a little overshoot, then unfurl
          const drop = easeOutBack(t / 0.7);
          b.group.position.set(b.home.x + b.side * (1 - easeOutCubic(t / 0.7)) * 3, b.home.y + (1 - drop) * 9, 0);
          b.group.rotation.z = b.side * (1 - easeOutCubic(t / 0.9)) * 0.12;
          const unfurl = easeInOut((t - 0.35) / 1.25);
          const L = Math.max(0.05, unfurl) * clothH;
          const r = 0.22; // radius of the rolled-up part
          const settle = clamp01((t - 1.2) / 1.2);
          const geo = b.cloth.geometry;
          const p = geo.attributes.position as THREE.BufferAttribute;
          for (let i = 0; i < p.count; i++) {
            const x = b.rest[i * 3];
            const d = -b.rest[i * 3 + 1]; // distance down from the top edge
            const u = d / clothH;
            let y = -d;
            let z = 0;
            if (d > L) {
              // rolled part: wraps around a cylinder at the unfurled edge
              const a = (d - L) / r;
              y = -L - Math.sin(a) * r;
              z = (1 - Math.cos(a)) * r;
            } else {
              // flutter grows down the cloth, plus a slow sway; strong while it unrolls
              const wave = Math.sin(x * 1.6 + d * 0.9 - t * 2.4 + b.side) * 0.15 + Math.sin(d * 1.7 - t * 3.6 + x * 0.6) * 0.08 + Math.sin(x * 3.1 - t * 1.3) * 0.05;
              const swing = (1 - settle) * Math.sin(t * 6) * 0.25 * (1 - unfurl * 0.5);
              z = (wave + swing) * u * 1.4 + Math.sin(t * 0.9 + b.side) * 0.15 * u * u;
              y -= Math.abs(Math.sin(x * 2 + t)) * 0.015 * u;
            }
            p.setXYZ(i, x + Math.sin(t * 0.8 + d * 0.4 + b.side) * 0.05 * u * u, y, z);
          }
          p.needsUpdate = true;
          geo.computeVertexNormals();
        }
      },
      dispose() {
        banners.current = [];
      },
    };
  }, { restartKey: playKey });

  // team colours changed: repaint the cloth
  useEffect(() => {
    banners.current.forEach((b, i) => {
      paint(b, i);
      b.cloth.material.sheenColor.set(colors.current[i]).lerp(new THREE.Color(0xf0d48f), 0.6);
    });
  }, [colorA, colorB]);

  // team crests: load, then repaint that banner
  useEffect(() => {
    let alive = true;
    [logoA, logoB].forEach((src, i) => {
      logos.current[i] = null;
      if (!src) return;
      const img = new Image();
      img.onload = () => {
        if (!alive) return;
        logos.current[i] = img;
        const b = banners.current[i];
        if (b) paint(b, i);
      };
      img.src = src;
    });
    banners.current.forEach(paint);
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [logoA, logoB]);

  return <div ref={mount} style={{ position: "absolute", inset: 0, pointerEvents: "none" }} />;
}
