// Le sol des cases : une motte de terre à strates sous un tapis qui déborde en festons, et un dessus peint à la
// gouache, case par case. Les chemins, sillons et ombres de contact suivent le décor qui s'y pose.

import * as THREE from 'three';
import { Rng } from '../../shared/board';
import type { Terrain } from '../../shared/types';
import type { Ground, Mood } from './moods';

const APOTHEM = 0.8660254;
/** Rayon d'un hexagone aux coins ronds (deux sommets sur l'axe des x), pour un côté de 1. */
export function hexReach(a: number, round = 15) {
  let s = 0;
  for (const k of [Math.PI / 6, Math.PI / 2, (Math.PI * 5) / 6]) s += Math.abs(Math.cos(a - k)) ** round;
  return APOTHEM * s ** (-1 / round);
}
/** Place dans la case, de 0 au centre à 1 au bord. */
export const inHex = (x: number, z: number) => Math.hypot(x, z) / Math.max(1e-6, hexReach(Math.atan2(z, x)));

/** Forme pleine en anneaux hexagonaux, du centre du dessus jusqu'en bas ; `tone` : clarté de chaque point. */
function skin(rings: ((a: number) => [reach: number, y: number, tone: number])[], seg: number, y0: number) {
  const pos: number[] = [0, y0, 0];
  const uv: number[] = [0.5, 0.5];
  const col: number[] = [1, 1, 1];
  const idx: number[] = [];
  for (const [i, ring] of rings.entries())
    for (let s = 0; s < seg; s++) {
      const a = (s / seg) * Math.PI * 2;
      const [k, y, tone] = ring(a);
      const r = hexReach(a) * k;
      const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
      pos.push(x, y, z);
      uv.push(x / 2 + 0.5, z / 2 + 0.5);
      col.push(tone, tone, tone);
      const next = (s + 1) % seg;
      const [p, q] = [1 + i * seg + s, 1 + i * seg + next];
      if (!i) idx.push(0, q, p);
      else idx.push(p - seg, q - seg, p, q - seg, q, p);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Le tapis : dessus plat, lèvre ronde, puis des festons de longueur inégale sur la terre. Le dessus est à y = 0. */
function turf() {
  const lobes = 22;
  const drip = (a: number) => {
    const u = (a / (Math.PI * 2)) * lobes;
    const i = Math.floor(u);
    const own = Math.sin(i * 12.99) * 43758.5;
    const long = own - Math.floor(own);
    return (0.4 + long * 0.6) * Math.sqrt(Math.sin((u - i) * Math.PI) * 0.94 + 0.06);
  };
  return skin(
    [
      () => [0.9, 0, 1],
      () => [0.938, -0.004, 1.05],
      () => [0.96, -0.017, 1.03],
      () => [0.968, -0.038, 0.94],
      (a) => [0.968 + 0.006 * drip(a), -0.045 - drip(a) * 0.05, 0.86],
      (a) => [0.956, -0.05 - drip(a) * 0.062, 0.7],
      () => [0.93, -0.05, 0.6],
    ],
    lobes * 4,
    0,
  );
}

/** La motte de terre, dessus à y = 0 : un lit clair, un lit sombre, et un pied qui s'évase. */
function earth() {
  const wob = (a: number, k: number) => 1 + Math.sin(a * 7 + k * 2.1) * 0.006 + Math.sin(a * 13 + k) * 0.004;
  const beds: [number, number, number][] = [
    [0.925, 0, 0.7],
    [0.93, -0.05, 0.74],
    [0.936, -0.085, 1.02],
    [0.945, -0.12, 1.08],
    [0.93, -0.128, 0.82],
    [0.938, -0.17, 0.92],
    [0.95, -0.2, 1.18],
    [0.936, -0.21, 0.76],
    [0.95, -0.28, 0.66],
  ];
  return skin(beds.map(([r, y, t], k) => (a: number) => [r * wob(a, k), y, t]), 36, 0);
}

/** La plage, qui descend en pente douce sous l'eau. */
function beach() {
  return skin(
    [
      () => [1.02, 0, 1],
      (a) => [1.075 + Math.sin(a * 5 + 1) * 0.006, -0.012, 1.02],
      (a) => [1.125 + Math.sin(a * 5 + 1) * 0.012, -0.05, 0.96],
      (a) => [1.17 + Math.sin(a * 5 + 1) * 0.014, -0.12, 0.8],
    ],
    36,
    0,
  );
}

export const SOIL = { turf: turf(), earth: earth(), beach: beach() };

const plain = new Map<string, THREE.MeshStandardMaterial>();
/** Toutes les terres déjà servies, à libérer avec le plateau. */
export const soils = () => plain.values();
/** Matière unie d'une motte ou d'une plage, ombrée par ses strates. */
export function soilMat(color: string) {
  let m = plain.get(color);
  if (!m) plain.set(color, (m = new THREE.MeshStandardMaterial({ color, roughness: 0.95, vertexColors: true })));
  return m;
}

// ───────────────────────── Pinceau ─────────────────────────

const rgba = (c: THREE.ColorRepresentation, a: number) => {
  const { r, g, b } = new THREE.Color(c).convertLinearToSRGB();
  return `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${a})`;
};
export const tinted = (color: string, dl: number, dh = 0, ds = 0) => `#${new THREE.Color(color).offsetHSL(dh, ds, dl).getHexString()}`;

/** Peint dans le repère de la case : x vers la droite, z vers le joueur, le bord à un peu moins de 1. */
export class Brush {
  constructor(
    readonly g: CanvasRenderingContext2D,
    readonly rng: Rng,
  ) {}
  /** Touche de gouache, aux bords francs. */
  dab(x: number, z: number, rx: number, rz: number, turn: number, color: THREE.ColorRepresentation, alpha = 1) {
    const { g } = this;
    g.fillStyle = rgba(color, alpha);
    g.beginPath();
    g.ellipse(x, z, rx, rz, turn, 0, Math.PI * 2);
    g.fill();
  }
  /** Tache fondue. */
  soft(x: number, z: number, r: number, color: THREE.ColorRepresentation, alpha = 1, flat = 1) {
    const { g } = this;
    g.save();
    g.translate(x, z);
    g.scale(1, flat);
    const f = g.createRadialGradient(0, 0, 0, 0, 0, r);
    f.addColorStop(0, rgba(color, alpha));
    f.addColorStop(0.45, rgba(color, alpha * 0.62));
    f.addColorStop(1, rgba(color, 0));
    g.fillStyle = f;
    g.fillRect(-r, -r, r * 2, r * 2);
    g.restore();
  }
  line(pts: number[][], width: number, color: THREE.ColorRepresentation, alpha = 1) {
    const { g } = this;
    g.strokeStyle = rgba(color, alpha);
    g.lineWidth = width;
    g.lineCap = g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) g.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
    g.lineTo(pts.at(-1)![0], pts.at(-1)![1]);
    g.stroke();
  }
  /** Sentier battu : une bande claire, des bords rongés et quelques cailloux. */
  path(pts: number[][], width: number, color: string) {
    this.line(pts, width * 1.35, tinted(color, -0.09), 0.35);
    this.line(pts, width, color, 0.95);
    this.line(pts.map(([x, z]) => [x, z - width * 0.16]), width * 0.4, tinted(color, 0.06), 0.55);
    for (let i = 0; i < 26; i++) {
      const k = this.rng.next() * (pts.length - 1);
      const [a, b] = [pts[Math.floor(k)], pts[Math.min(pts.length - 1, Math.floor(k) + 1)]];
      const f = k % 1;
      const off = () => (this.rng.next() - 0.5) * width * 1.3;
      this.dab(a[0] + (b[0] - a[0]) * f + off(), a[1] + (b[1] - a[1]) * f + off(), 0.008 + this.rng.next() * 0.012, 0.007 + this.rng.next() * 0.007, this.rng.next() * 3, tinted(color, this.rng.next() < 0.5 ? -0.07 : 0.07), 0.8);
    }
  }
  /** Des touches semées dans la case, hors du centre si `rMin` est donné. */
  sow(n: number, put: (x: number, z: number, r: () => number) => void, rMin = 0, rMax = 0.94) {
    const r = () => this.rng.next();
    for (let i = 0, guard = 0; i < n && guard < n * 8; guard++) {
      const [x, z] = [r() * 2 - 1, r() * 2 - 1];
      const k = inHex(x, z);
      if (k < rMin || k > rMax) continue;
      put(x, z, r);
      i++;
    }
  }
}
export type Painter = (b: Brush) => void;

/** Traits propres à chaque sol : herbe rase, sillons, éclats de roche, rides de sable. */
const TEXTURE: Record<Terrain, (b: Brush, top: string) => void> = {
  pasture: (b, top) => {
    b.sow(150, (x, z, r) => b.line([[x, z], [x + (r() - 0.5) * 0.03, z - 0.022 - r() * 0.028]], 0.011, tinted(top, r() < 0.55 ? -0.075 : 0.07), 0.7));
    b.sow(34, (x, z, r) => b.dab(x, z, 0.009, 0.008, 0, r() < 0.6 ? '#fffbe9' : '#ffe07a', 0.95), 0.42);
  },
  forest: (b, top) => {
    b.sow(24, (x, z, r) => b.soft(x, z, 0.1 + r() * 0.12, tinted(top, -0.1, 0.02), 0.5, 0.7));
    b.sow(120, (x, z, r) => b.line([[x, z], [x + (r() - 0.5) * 0.03, z - 0.02 - r() * 0.025]], 0.012, tinted(top, r() < 0.6 ? -0.09 : 0.06), 0.65));
    b.sow(46, (x, z, r) => b.dab(x, z, 0.014, 0.008, r() * 3, r() < 0.5 ? tinted(top, 0.13, -0.05) : tinted(top, -0.05, -0.12), 0.6));
  },
  fields: (b, top) => {
    b.sow(150, (x, z, r) => b.line([[x, z], [x + (r() - 0.5) * 0.02, z - 0.02 - r() * 0.02]], 0.01, tinted(top, r() < 0.5 ? -0.09 : 0.08), 0.6));
  },
  hills: (b, top) => {
    b.sow(20, (x, z, r) => b.dab(x, z, 0.08 + r() * 0.12, 0.02 + r() * 0.02, (r() - 0.5) * 0.5, tinted(top, r() < 0.5 ? -0.06 : 0.055), 0.45));
    b.sow(60, (x, z, r) => b.dab(x, z, 0.008 + r() * 0.013, 0.007 + r() * 0.008, r() * 3, tinted(top, r() < 0.5 ? -0.11 : 0.1), 0.7));
  },
  mountains: (b, top) => {
    b.sow(18, (x, z, r) => b.soft(x, z, 0.1 + r() * 0.12, '#93ab6c', 0.42, 0.7));
    b.sow(90, (x, z, r) => b.dab(x, z, 0.009 + r() * 0.017, 0.007 + r() * 0.01, r() * 3, tinted(top, r() < 0.5 ? -0.1 : 0.1), 0.65));
  },
  desert: (b, top) => {
    for (let i = -6; i < 7; i++) {
      const z = i * 0.15 + (b.rng.next() - 0.5) * 0.05;
      const pts = Array.from({ length: 9 }, (_, k) => [-1 + k * 0.25, z + Math.sin(k * 1.1 + i * 1.7) * 0.035]);
      b.line(pts, 0.022, tinted(top, -0.06), 0.4);
      b.line(pts.map(([x, y]) => [x, y - 0.016]), 0.012, tinted(top, 0.07), 0.5);
    }
    b.sow(40, (x, z, r) => b.dab(x, z, 0.008 + r() * 0.01, 0.007 + r() * 0.006, r() * 3, tinted(top, r() < 0.5 ? -0.12 : 0.08), 0.6));
  },
  gold: (b, top) => TEXTURE.pasture(b, top),
  fog: () => {},
  sea: () => {},
};

/** Traces du décor au sol : ce qui le touche y laisse une ombre douce. */
export function footprint(deco: THREE.BufferGeometry | null, floor: number, N = 72) {
  if (!deco) return null;
  const p = deco.getAttribute('position');
  let a = new Float32Array(N * N);
  for (let i = 0; i < p.count; i++) {
    const h = p.getY(i) - floor;
    if (h > 0.16) continue;
    const u = Math.floor((p.getX(i) / 2 + 0.5) * N);
    const v = Math.floor((p.getZ(i) / 2 + 0.5) * N);
    if (u < 0 || v < 0 || u >= N || v >= N) continue;
    // Un objet plaqué au sol (pont, ruisseau) ne doit pas noircir toute sa surface.
    a[v * N + u] = Math.max(a[v * N + u], h < 0.012 ? 0.3 : 1 - h * 4.5);
  }
  for (let pass = 0; pass < 2; pass++) {
    const b = new Float32Array(N * N);
    for (let v = 1; v < N - 1; v++)
      for (let u = 1; u < N - 1; u++) {
        let s = 0;
        for (let dv = -1; dv <= 1; dv++) for (let du = -1; du <= 1; du++) s += a[(v + dv) * N + u + du];
        b[v * N + u] = s / 9;
      }
    a = b;
  }
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d')!;
  const img = g.createImageData(N, N);
  for (let i = 0, o = 0; i < N * N; i++, o += 4) {
    img.data[o] = 62;
    img.data[o + 1] = 38;
    img.data[o + 2] = 58;
    img.data[o + 3] = Math.min(1, a[i] * 1.25) * 118;
  }
  g.putImageData(img, 0, 0);
  return c;
}

/** Peint le dessus d'une case. `marks` : ce que le décor ajoute (chemins, sillons, mares…). */
export function paintGround(terrain: Terrain, id: number, pal: Ground, mood: Mood, marks: Painter[], shadow: HTMLCanvasElement | null, size: number) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.setTransform(size / 2, 0, 0, size / 2, size / 2, size / 2);
  const b = new Brush(g, new Rng(id * 53 + 17));
  const { top } = pal;
  g.fillStyle = top;
  g.fillRect(-1, -1, 2, 2);
  // De larges touches voisines de la teinte : la gouache n'est jamais unie.
  b.sow(30, (x, z, r) => b.dab(x, z, 0.12 + r() * 0.2, 0.07 + r() * 0.12, r() * 3, tinted(top, (r() - 0.5) * 0.09, (r() - 0.5) * 0.035), 0.4), 0, 1.1);
  TEXTURE[terrain](b, top);
  for (const m of marks) m(b);

  // La lumière vient du fond à gauche.
  const wash = g.createLinearGradient(-0.75, -0.75, 0.75, 0.75);
  wash.addColorStop(0, rgba(mood.sun, 0.24));
  wash.addColorStop(0.45, rgba(mood.sun, 0));
  wash.addColorStop(0.6, 'rgba(70,40,80,0)');
  wash.addColorStop(1, 'rgba(70,40,80,.16)');
  g.fillStyle = wash;
  g.fillRect(-1, -1, 2, 2);

  if (mood.snow && terrain !== 'fog') snowfall(b, mood.snow);
  if (mood.air === 'rain' && terrain !== 'fog') puddles(b, mood);
  if (mood.air === 'leaves' && terrain !== 'fog') litter(b, terrain === 'forest' ? 130 : terrain === 'pasture' ? 60 : 26);
  if (shadow) {
    g.globalCompositeOperation = 'multiply';
    g.imageSmoothingQuality = 'high';
    g.drawImage(shadow, -1, -1, 2, 2);
    g.globalCompositeOperation = 'source-over';
  }
  // Une lèvre claire suit le bord, comme un trait de craie.
  g.beginPath();
  for (let i = 0; i <= 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const r = hexReach(a) * 0.925;
    g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
  }
  g.closePath();
  g.lineWidth = 0.03;
  g.strokeStyle = rgba(mood.snow ? '#ffffff' : tinted(top, 0.12), 0.5);
  g.stroke();

  const t = new THREE.CanvasTexture(c);
  t.flipY = false;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Flaques : un creux sombre, le ciel dedans, et des ronds de pluie. */
function puddles(b: Brush, mood: Mood) {
  const { g } = b;
  b.sow(7, (x, z, r) => {
    const s = 0.055 + r() * 0.055;
    const drops = [0, 1, 2].map(() => [x + (r() - 0.5) * s * 1.7, z + (r() - 0.5) * s * 0.8, s * (0.65 + r() * 0.45)]);
    for (const [px, pz, pr] of drops) b.dab(px, pz, pr + 0.014, pr * 0.62 + 0.012, 0, '#4c5a58', 0.34);
    for (const [px, pz, pr] of drops) b.dab(px, pz, pr, pr * 0.62, 0, '#a9c9cf', 1);
    b.dab(drops[0][0] - s * 0.15, drops[0][1] - s * 0.14, s * 0.5, s * 0.16, 0, mood.sky, 0.75);
    g.strokeStyle = 'rgba(255,255,255,.75)';
    g.lineWidth = 0.007;
    g.beginPath();
    g.ellipse(drops[1][0], drops[1][1], s * 0.36, s * 0.22, 0, 0, Math.PI * 2);
    g.stroke();
  }, 0.5, 0.84);
  g.globalAlpha = 1;
}

/** Feuilles mortes : poussées en petits tas au bord des cases. */
function litter(b: Brush, n: number) {
  const hues = ['#d9762e', '#e8a03a', '#b9502c', '#c98a3a'];
  b.sow(n, (x, z, r) => b.dab(x, z, 0.015 + r() * 0.01, 0.009, r() * 3, hues[Math.floor(r() * hues.length)], 0.9), 0.4);
}

/** Neige : épaisse au bord des cases, en plaques ailleurs ; la teinte du terrain reste au milieu. */
function snowfall(b: Brush, depth: number) {
  const { g } = b;
  const flake = (x: number, z: number, r: number, turn: number) => {
    b.dab(x + 0.012, z + 0.016, r, r * 0.66, turn, '#93a6c4', 0.3);
    b.dab(x, z, r, r * 0.66, turn, '#fbfcff', 0.96);
  };
  for (let i = 0; i < 84; i++) {
    const a = ((i + b.rng.next() * 0.8) / 84) * Math.PI * 2;
    const r = hexReach(a) * (0.9 + b.rng.next() * 0.1);
    flake(Math.cos(a) * r, Math.sin(a) * r, 0.05 + b.rng.next() * 0.06 * depth, a + Math.PI / 2);
  }
  b.sow(Math.round(13 * depth), (x, z, r) => {
    const s = 0.05 + r() * 0.07;
    for (let k = 0; k < 4; k++) flake(x + (r() - 0.5) * s * 2.2, z + (r() - 0.5) * s * 1.2, s * (0.6 + r() * 0.6), (r() - 0.5) * 0.7);
  }, 0.5, 0.84);
  g.globalAlpha = 1;
}
