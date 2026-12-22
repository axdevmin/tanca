// Les bateaux et leurs pontons, modelés ici : coques bordées, voiles gonflées, gréement.
// L'avant regarde vers les x positifs ; la flottaison est à y = 0,03.

import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { box, Kit, lightness, modelMesh, shade, type Paint } from './pieces3d';

const WOOD = '#8a5f3e';
const SPAR = '#5e3f2a';
const DECK = '#c79a66';

interface HullShape {
  length: number;
  width: number;
  depth: number;
  /** Hauteur gagnée par l'étrave et par la poupe. */
  bow: number;
  stern: number;
}

/** Ligne du plat-bord : u va de la poupe (0) à l'étrave (1). */
const beam = (h: HullShape, u: number) => (h.width / 2) * (u < 0.45 ? 0.74 + 0.26 * Math.sin((u / 0.45) * Math.PI * 0.5) : Math.sqrt(Math.max(0, 1 - Math.pow((u - 0.45) / 0.55, 2.3))));
const sheer = (h: HullShape, u: number) => h.depth + h.stern * Math.pow(Math.max(0, 1 - u * 2.4), 1.6) + h.bow * Math.pow(Math.max(0, u * 1.9 - 0.9), 1.8);

function hull(k: Kit, h: HullShape, paint: Paint, rim: THREE.ColorRepresentation, deck = DECK) {
  const [U, V] = [18, 10];
  const x = (u: number) => (u - 0.5) * h.length;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= U; i++) {
    const u = i / U;
    const [w, top] = [Math.max(beam(h, u), 0.002), sheer(h, u)];
    for (let j = 0; j <= V; j++) {
      const a = (j / V - 0.5) * Math.PI;
      const down = Math.cos(a);
      // Section en U ; l'étrave et la poupe rentrent vers la quille.
      const tuck = down * (u > 0.6 ? (u - 0.6) * 0.17 : u < 0.2 ? -(0.2 - u) * 0.2 : 0);
      pos.push(x(u) - tuck, top * (1 - Math.pow(down, 0.62)), Math.sign(a) * w * Math.pow(Math.abs(Math.sin(a)), 0.55));
      if (i < U && j < V) {
        const p = i * (V + 1) + j;
        idx.push(p, p + V + 1, p + 1, p + 1, p + V + 1, p + V + 2);
      }
    }
  }
  // Le tableau arrière ferme la coque.
  for (let j = 1; j < V; j++) idx.push(0, j, j + 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  k.add(g, paint);
  // Paroi intérieure, visible au-dessus du pont vers la poupe et l'étrave.
  const inner = g.clone().scale(0.985, 1, 0.96);
  const back = Array.from(idx);
  for (let i = 0; i < back.length; i += 3) [back[i + 1], back[i + 2]] = [back[i + 2], back[i + 1]];
  inner.setIndex(back);
  inner.computeVertexNormals();
  k.add(inner, shade(deck, 0.72));

  // Pont, un peu sous le plat-bord.
  const s = new THREE.Shape();
  for (let i = 0; i <= U; i++) s[i ? 'lineTo' : 'moveTo'](x(i / U) * 0.995, beam(h, i / U) * 0.995);
  for (let i = U; i >= 0; i--) s.lineTo(x(i / U) * 0.995, -beam(h, i / U) * 0.995);
  k.add(new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2), (px) => shade(deck, Math.floor((px + 1) / 0.026) % 2 ? 1 : 0.88), 0, h.depth - 0.012, 0);

  for (const side of [-1, 1]) {
    const line = Array.from({ length: 13 }, (_, i) => new THREE.Vector3(x(i / 12), sheer(h, i / 12), side * beam(h, i / 12)));
    k.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(line), 14, 0.0095, 5), rim);
  }
  k.add(new THREE.CapsuleGeometry(0.0085, beam(h, 0) * 2, 3, 6), rim, x(0), sheer(h, 0), 0, Math.PI / 2);
  k.add(new THREE.CapsuleGeometry(0.011, 0.03, 3, 6), rim, x(1), sheer(h, 1) + 0.008, 0, 0, 0, -0.3);
}

/** Bordés : la coque s'assombrit d'un rang sur deux, et sous la flottaison. */
const strakes = (color: string, depth: number): Paint => {
  const tones = [0.62, 0.82, 1, 0.86, 1].map((v) => shade(color, v));
  return (_x, y) => tones[Math.min(4, Math.max(0, Math.floor((y / depth) * 4)))];
};

/** Voile gonflée vers l'avant, avec une vraie épaisseur. `cut` resserre le haut ; `paint` reçoit des coordonnées de -1 à 1. */
function sail(k: Kit, w: number, h: number, belly: number, cut: number, paint: (u: number, v: number) => THREE.Color, x: number, y: number, brace: number, fine = 1) {
  const [N, M] = [12 * fine, 8 * fine];
  const colors: THREE.Color[] = [];
  const parts = [1, -1].map((face) => {
    const g = new THREE.PlaneGeometry(2, 2, N, M).toNonIndexed();
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i += 3) {
      const u = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3;
      const v = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3;
      const c = paint(u, v);
      if (face === 1) colors.push(c, c, c);
    }
    for (let i = 0; i < p.count; i++) {
      const [u, v] = [p.getX(i), p.getY(i)];
      const out = (1 - u * u * 0.85) * (1 - Math.pow(v, 2) * 0.75) * belly;
      p.setXYZ(i, u * (w / 2) * (1 - (v + 1) * 0.5 * cut), v * (h / 2) + (v < 0 ? (1 - u * u) * 0.018 * -v : 0), out + face * 0.004);
    }
    g.deleteAttribute('normal');
    g.deleteAttribute('uv');
    const m = mergeVertices(g, 1e-5);
    m.computeVertexNormals();
    if (face === -1) {
      const id = Array.from(m.getIndex()!.array);
      for (let i = 0; i < id.length; i += 3) [id[i + 1], id[i + 2]] = [id[i + 2], id[i + 1]];
      m.setIndex(id);
      m.computeVertexNormals();
    }
    return m;
  });
  for (const [f, g] of parts.entries()) {
    let i = 0;
    // Au dos, l'ordre des sommets a changé dans chaque triangle, pas l'ordre des triangles.
    k.add(g, () => colors[i++].clone().multiplyScalar(f ? 0.9 : 1), x, y, 0, 0, Math.PI / 2 + brace, 0);
  }
}
/** Flamme en tête de mât, qui ondule vers l'arrière. */
function pennant(k: Kit, x: number, y: number, len: number, color: THREE.ColorRepresentation) {
  const s = new THREE.Shape();
  s.moveTo(0, 0.02);
  s.quadraticCurveTo(-len * 0.5, 0.034, -len, 0.004);
  s.quadraticCurveTo(-len * 0.5, -0.004, 0, -0.02);
  k.add(new THREE.ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: false, curveSegments: 6 }), color, x, y, -0.003);
}

/** Mât et vergue en travers, tournée de `brace` pour que la voile se voie de partout. */
function yardMast(k: Kit, x: number, base: number, h: number, yard: number, yardY: number, brace: number) {
  k.add(new THREE.CylinderGeometry(0.007, 0.012, h, 8), SPAR, x, base + h / 2, 0);
  k.add(new THREE.SphereGeometry(0.011, 8, 6), '#f2c14e', x, base + h, 0);
  k.add(new THREE.CapsuleGeometry(0.0065, yard, 3, 6).rotateX(Math.PI / 2), SPAR, x + 0.008, yardY, 0, 0, brace, 0);
}

const CREAM = new THREE.Color('#fff6e2');

/** Navire d'un joueur : coque, voile et château à sa couleur, bande crème. `brace` : sens où la voile est brassée. */
function playerShip(color: string, brace: number) {
  const k = new Kit();
  const pale = lightness(color) > 0.6;
  const h: HullShape = { length: 0.44, width: 0.17, depth: 0.095, bow: 0.05, stern: 0.05 };
  hull(k, h, strakes(color, h.depth), pale ? '#c9ab78' : shade(color, 0.62), pale ? '#f0dfbd' : DECK);
  // Château arrière, écoutille et tonneau.
  k.add(box(0.085, 0.035, 0.115, 0.01), WOOD, -0.155, 0.104, 0);
  k.add(box(0.095, 0.014, 0.125, 0.005), color, -0.155, 0.126, 0);
  k.add(new THREE.CylinderGeometry(0.017, 0.017, 0.034, 10), WOOD, 0.09, 0.1, 0.022);
  k.add(new THREE.CylinderGeometry(0.0055, 0.008, 0.12, 6), SPAR, 0.235, 0.165, 0, 0, 0, -1.05);
  const [cloth, band] = [new THREE.Color(color), pale ? new THREE.Color('#c9ab78') : CREAM];
  yardMast(k, 0.01, 0.08, 0.37, 0.27, 0.4, brace);
  sail(k, 0.28, 0.24, 0.065, 0.16, (u) => (Math.abs(u) < 0.2 ? band : cloth), 0.016, 0.276, brace);
  pennant(k, 0.004, 0.43, 0.1, pale ? band : cloth);
  return k.merge();
}

/** Le corsaire : deux mâts, voiles noires, crâne clair et fanal allumé. */
function corsair() {
  const k = new Kit();
  const h: HullShape = { length: 0.52, width: 0.19, depth: 0.11, bow: 0.06, stern: 0.085 };
  hull(k, h, strakes('#4a3a44', h.depth), '#b23a30');
  k.add(box(0.11, 0.06, 0.13, 0.012), '#3a2c34', -0.185, 0.128, 0);
  k.add(box(0.12, 0.012, 0.14, 0.005), '#8a6a4c', -0.185, 0.163, 0);
  k.add(new THREE.CylinderGeometry(0.006, 0.009, 0.15, 6), SPAR, 0.28, 0.19, 0, 0, 0, -1.05);
  k.add(new THREE.SphereGeometry(0.018, 10, 8), '#ffcf5e', -0.255, 0.215, 0);
  for (const z of [-0.088, 0.088]) for (const x of [-0.07, 0, 0.07]) k.add(new THREE.CylinderGeometry(0.011, 0.011, 0.03, 8), '#1c161c', x, 0.075, z, Math.PI / 2);
  const [black, seam, bone] = ['#2b2530', '#3b3340', '#f3ead8'].map((c) => new THREE.Color(c));
  yardMast(k, 0.06, 0.09, 0.42, 0.27, 0.44, -0.45);
  sail(k, 0.27, 0.25, 0.065, 0.14, (u, v) => {
    const skull = Math.hypot(u, (v - 0.12) * 1.05) < 0.4 || (Math.abs(u) < 0.2 && v > -0.5 && v < -0.1);
    const eye = Math.hypot(Math.abs(u) - 0.17, v - 0.08) < 0.12;
    return skull && !eye ? bone : Math.abs(u) > 0.8 ? seam : black;
  }, 0.066, 0.31, -0.45, 3);
  yardMast(k, -0.11, 0.12, 0.3, 0.19, 0.38, -0.45);
  sail(k, 0.19, 0.17, 0.045, 0.14, (u) => (Math.abs(u) > 0.8 ? seam : black), -0.104, 0.292, -0.45);
  pennant(k, 0.054, 0.49, 0.12, '#d9473b');
  return k.merge();
}

/** Barque marchande d'un port : la voile dit la ressource échangée. */
function trader(sailColor: string) {
  const k = new Kit();
  const h: HullShape = { length: 0.4, width: 0.18, depth: 0.08, bow: 0.045, stern: 0.025 };
  hull(k, h, strakes('#a06c42', h.depth), '#6b4630');
  k.add(box(0.05, 0.045, 0.05, 0.006), '#c08f58', -0.12, 0.092, -0.026, 0, 0.2);
  k.add(box(0.038, 0.036, 0.038, 0.006), '#a87443', -0.122, 0.087, 0.032, 0, -0.3);
  for (const z of [-0.028, 0.022]) k.add(new THREE.CylinderGeometry(0.018, 0.018, 0.04, 10), WOOD, 0.1, 0.088, z);
  const [main, stripe] = [new THREE.Color(sailColor), new THREE.Color(sailColor).lerp(new THREE.Color('#fff6e2'), 0.45)];
  yardMast(k, 0, 0.07, 0.33, 0.23, 0.36, -0.45);
  sail(k, 0.24, 0.21, 0.055, 0.2, (u) => (Math.floor((u + 1) * 2.99) % 2 ? stripe : main), 0.006, 0.252, -0.45);
  return k.merge();
}

/** Ponton : planches une à une sur deux longerons, dans l'axe des x. */
function pier(length: number) {
  const k = new Kit();
  const n = Math.max(2, Math.round(length / 0.055));
  const step = length / n;
  for (let i = 0; i < n; i++) k.add(new THREE.BoxGeometry(step * 0.86, 0.02, 0.135 + ((i * 7) % 3) * 0.008), ['#a3754d', '#94683f', '#b18457'][(i * 5) % 3], (i + 0.5) * step - length / 2, 0.012 + ((i * 3) % 2) * 0.003, ((i * 11) % 3) * 0.003, 0, (((i * 13) % 5) - 2) * 0.016);
  for (const z of [-0.045, 0.045]) k.add(new THREE.BoxGeometry(length, 0.024, 0.02), '#6b4630', 0, -0.008, z);
  return k.merge();
}

function bollard() {
  const k = new Kit();
  k.add(new THREE.CylinderGeometry(0.024, 0.03, 0.26, 10), '#6b4630');
  k.add(new THREE.CylinderGeometry(0.02, 0.025, 0.012, 10), '#b98f63', 0, 0.134, 0);
  k.add(new THREE.TorusGeometry(0.0275, 0.0075, 6, 14), '#e0c694', 0, 0.082, 0, Math.PI / 2);
  return k.merge();
}

const cache = new Map<string, THREE.BufferGeometry>();
function model(key: string, build: () => THREE.BufferGeometry, piece = true) {
  let g = cache.get(key);
  if (!g) cache.set(key, (g = build()));
  return modelMesh(g, piece);
}

export const shipMesh = (color: string, brace: number) => model(`ship${color}${brace}`, () => playerShip(color, brace));
export const corsairMesh = () => model('corsair', corsair);
export const traderMesh = (sailColor: string) => model(`trader${sailColor}`, () => trader(sailColor), false);
export const pierMesh = (length: number) => model(`pier${length.toFixed(2)}`, () => pier(length), false);
export const bollardMesh = () => model('bollard', bollard, false);
