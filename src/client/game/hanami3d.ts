// Hanami : décor, gares, train et volcan, modelés ici avec les mêmes outils que le reste du plateau.

import * as THREE from 'three';
import { Rng } from '../../shared/board';
import type { Board, HanamiState, Terrain, Tile } from '../../shared/types';
import { decor, fade, leafTree, mountain, pineTree, puff, turned } from './decor3d';
import { modelShape, modelsReady } from './models3d';
import { box, Kit, lightness, modelMesh, shade } from './pieces3d';

const TOP = 0.32;
const Y0 = TOP + 0.015;
const LACQUER = '#c8402f';
const TIMBER = '#5b4032';
const STONE = '#a7a59d';
const GLOW = '#ffdf8a';

/** Teintes de printemps : rizières, bambouseraies, érables, roche bleutée. */
export const SPRING_TINTS: Partial<Record<Terrain, { top: string; side: string }>> = {
  fields: { top: '#c3cf5e', side: '#80633c' },
  forest: { top: '#7fae55', side: '#6b4d35' },
  pasture: { top: '#a9d06a', side: '#7d5d3b' },
  hills: { top: '#dc8d5f', side: '#84492f' },
  mountains: { top: '#a3acb4', side: '#626873' },
  desert: { top: '#7d6a62', side: '#4d3f3b' },
};
export const SPA_TINT = { top: '#c2ccb4', side: '#76695a' };

// ───────────────────────── Modèles de décor ─────────────────────────

function cherry(pink: string) {
  const k = new Kit();
  k.add(turned([[0.045, 0], [0.028, 0.04], [0.022, 0.13], [0.016, 0.2], [0, 0.21]], 8), '#5a3d38', 0, 0, 0, 0, 0, 0.1);
  for (const [ry, rz] of [[0.3, -0.85], [2.4, -0.75], [4.4, -0.9]]) k.add(new THREE.CylinderGeometry(0.008, 0.014, 0.15, 5, 1, true).translate(0, 0.075, 0), '#5a3d38', -0.012, 0.13, 0, 0, ry, rz);
  // Une couronne large et basse, comme un nuage.
  const cloud: [number, number, number, number, number][] = [[0.105, 3, 0, 0.27, 0], [0.085, 14, 0.12, 0.225, 0.03], [0.082, 21, -0.12, 0.23, 0.035], [0.078, 8, 0.03, 0.225, -0.11], [0.074, 30, -0.03, 0.225, 0.11], [0.064, 12, 0.07, 0.31, -0.04]];
  for (const [r, seed, x, y, z] of cloud) k.add(puff(r, seed), fade(shade(pink, 0.8), new THREE.Color(pink).lerp(new THREE.Color('#ffffff'), 0.45), -r, r * 0.8), x, y, z);
  // Pétales tombés au pied.
  const rng = new Rng(7);
  for (let i = 0; i < 12; i++) {
    const [a, r] = [rng.next() * 6.3, 0.05 + rng.next() * 0.13];
    k.add(new THREE.CircleGeometry(0.011, 5).rotateX(-Math.PI / 2), '#fbd3df', Math.cos(a) * r, 0.006, Math.sin(a) * r);
  }
  return k.merge();
}

function bamboo() {
  const k = new Kit();
  const leaf = new THREE.ConeGeometry(0.024, 0.12, 4, 1, true).scale(1, 1, 0.4);
  for (const [i, [x, z, h, lean]] of ([[0, 0, 0.5, 0.05], [0.055, 0.03, 0.42, -0.1], [-0.05, 0.035, 0.46, 0.12], [0.015, -0.055, 0.38, -0.05], [-0.04, -0.045, 0.34, 0.16]] as const).entries()) {
    const n = 4;
    for (let j = 0; j < n; j++) {
      const y = (j + 0.5) * (h / n);
      k.add(new THREE.CylinderGeometry(0.0135, 0.0145, h / n - 0.006, 4, 1, true), j % 2 ? '#93c84a' : '#b0d862', x - lean * y, y, z, 0, 0, lean);
      k.add(new THREE.CylinderGeometry(0.0125, 0.0172, 0.011, 4, 1, true), '#5c8a35', x - lean * y, y + h / n / 2, z, 0, 0, lean);
    }
    for (let j = 0; j < 7; j++) {
      const a = j * 0.9 + i;
      const y = h * (0.55 + (j % 4) * 0.15);
      k.add(leaf.clone().translate(0, 0.062, 0), j % 2 ? '#5fa336' : '#a2d45a', x - lean * y, y, z, 0, a, -1.15 - (j % 3) * 0.3);
    }
  }
  return k.merge();
}

/** Rizières en terrasses : bassins d'eau bordés d'herbe, et rangs de jeunes pousses. */
function paddies() {
  const k = new Kit();
  const levels: [number, number, number, number][] = [[0.235, 0, 0.0, 0.035], [0.165, -0.03, 0.035, 0.045], [0.09, -0.055, 0.08, 0.045]];
  for (const [r, z, y, h] of levels) {
    const rim = turned([[r * 0.98, 0], [r, h * 0.7], [r * 0.93, h + 0.014], [r * 0.84, h]], 18, (a) => [1 + Math.sin(a * 3 + r * 30) * 0.05, 0]);
    k.add(rim, fade('#7a6238', '#86b545', 0, h * 0.8), 0, y, z);
    k.add(new THREE.CylinderGeometry(r * 0.9, r * 0.9, 0.008, 18), '#a6dfe8', 0, y + h - 0.003, z);
  }
  const sprout = new THREE.ConeGeometry(0.011, 0.048, 4).translate(0, 0.024, 0);
  for (const [r0, r1, z, y] of [[0.2, 0.2, 0, 0.035], [0.13, 0.13, -0.03, 0.08], [0.045, 0.045, -0.055, 0.125]])
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + r0;
      const r = i % 2 ? r0 : r1;
      k.add(sprout, i % 3 ? '#5f9e2f' : '#8cc63f', Math.cos(a) * r * 0.86, y, z + Math.sin(a) * r * 0.86);
    }
  return k.merge();
}

/** Lanterne de pierre. */
function lantern() {
  const k = new Kit();
  k.add(new THREE.CylinderGeometry(0.03, 0.036, 0.016, 6), STONE, 0, 0.008, 0);
  k.add(new THREE.CylinderGeometry(0.012, 0.015, 0.07, 6), STONE, 0, 0.05, 0);
  k.add(new THREE.CylinderGeometry(0.027, 0.02, 0.012, 6), STONE, 0, 0.09, 0);
  k.add(box(0.03, 0.03, 0.03, 0.004), GLOW, 0, 0.11, 0);
  k.add(new THREE.ConeGeometry(0.043, 0.03, 6), shade(STONE, 0.8), 0, 0.14, 0);
  return k.merge();
}

/** Toit à quatre pans relevés aux coins. */
function hipRoof(w: number, d: number, h: number) {
  const g = new THREE.BufferGeometry();
  const steps = 5;
  const pos: number[] = [];
  const idx: number[] = [];
  const per = 32;
  for (let j = 0; j <= steps; j++) {
    const t = j / steps;
    // Pente creuse : raide en haut, douce au bord.
    const y = h * Math.pow(1 - t, 1.7);
    for (let i = 0; i < per; i++) {
      const a = (i / per) * 4;
      const side = Math.floor(a);
      const u = (a - side) * 2 - 1;
      const [cx, cz] = side === 0 ? [u, 1] : side === 1 ? [1, -u] : side === 2 ? [-u, -1] : [-1, u];
      const ridge = Math.max(0, w - d) / 2;
      const x = cx * (d / 2) * t + Math.sign(cx) * Math.min(1, Math.abs(cx) * 1.2) * ridge * (0.55 + 0.45 * t) + cx * (w - d - 2 * ridge) * 0.5 * t;
      pos.push(x, y + Math.pow(Math.abs(u), 4) * 0.03 * t * t, cz * (d / 2) * t);
    }
  }
  for (let j = 0; j < steps; j++)
    for (let i = 0; i < per; i++) {
      const [a, b] = [j * per + i, j * per + ((i + 1) % per)];
      idx.push(a, a + per, b, b, a + per, b + per);
    }
  // Dessous du toit.
  const base = pos.length / 3;
  pos.push(0, 0, 0);
  for (let i = 0; i < per; i++) idx.push(base, steps * per + ((i + 1) % per), steps * per + i);
  g.setIndex(idx);
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

const wallOf = (color: string) => (lightness(color) > 0.6 ? new THREE.Color('#dcc39a') : new THREE.Color(color).lerp(new THREE.Color('#fff4dc'), 0.8));

/** Maison de bois sur pilotis courts, cloisons claires et toit relevé. */
function house(color: string) {
  const k = new Kit();
  const [w, d, h] = [0.27, 0.22, 0.13];
  k.add(box(w + 0.05, 0.03, d + 0.05, 0.01), '#a9825a', 0, 0.03, 0);
  for (const x of [-1, 1]) for (const z of [-1, 1]) k.add(box(0.025, 0.04, 0.025, 0.006), STONE, (x * w) / 2, 0.01, (z * d) / 2);
  k.add(box(w, h, d, 0.008), wallOf(color), 0, 0.045 + h / 2, 0);
  for (const x of [-0.5, -0.17, 0.17, 0.5]) k.add(box(0.016, h, 0.014, 0.003), TIMBER, x * (w - 0.016), 0.045 + h / 2, d / 2 + 0.002);
  k.add(box(0.075, h * 0.62, 0.008, 0.002), GLOW, -0.088, 0.045 + h * 0.48, d / 2 + 0.002);
  k.add(box(0.075, h * 0.62, 0.008, 0.002), '#fff6df', 0, 0.045 + h * 0.48, d / 2 + 0.002);
  k.add(hipRoof(w + 0.17, d + 0.17, 0.17), fade(shade(color, 0.72), color, 0, 0.13), 0, 0.17, 0);
  k.add(new THREE.CapsuleGeometry(0.019, 0.1, 3, 8), shade(color, 0.6), 0, 0.342, 0, 0, 0, Math.PI / 2);
  return k.merge();
}

/** Pagode à trois étages. */
function pagoda(color: string) {
  const k = new Kit();
  k.add(box(0.36, 0.045, 0.36, 0.012), STONE, 0, 0.02, 0);
  let y = 0.042;
  for (const [i, w] of [0.23, 0.185, 0.14].entries()) {
    const h = i ? 0.1 : 0.14;
    k.add(box(w, h, w, 0.006), wallOf(color), 0, y + h / 2, 0);
    for (const x of [-0.5, 0.5]) for (const z of [-0.5, 0.5]) k.add(box(0.02, h, 0.02, 0.004), TIMBER, x * w, y + h / 2, z * w);
    for (const a of [0, Math.PI / 2]) k.add(box(w * 0.4, h * 0.6, w + 0.012, 0.003), GLOW, 0, y + h * 0.5, 0, 0, a);
    y += h;
    k.add(hipRoof(w + 0.2 - i * 0.02, w + 0.2 - i * 0.02, i === 2 ? 0.14 : 0.1), fade(shade(color, 0.7), color, 0, 0.07), 0, y - 0.008, 0);
    y += i === 2 ? 0.12 : 0.045;
  }
  k.add(new THREE.CylinderGeometry(0.006, 0.009, 0.12, 6), '#d9a83c', 0, y + 0.05, 0);
  for (const j of [0, 1, 2]) k.add(new THREE.CylinderGeometry(0.02 - j * 0.004, 0.02 - j * 0.004, 0.007, 10), '#f2c14e', 0, y + 0.03 + j * 0.026, 0);
  return k.merge();
}

/** Portique de laque, les pieds dans l'eau. */
function gate() {
  const k = new Kit();
  for (const s of [-1, 1]) {
    k.add(new THREE.CylinderGeometry(0.03, 0.038, 0.62, 12), LACQUER, s * 0.2, 0.31, 0, 0, 0, s * 0.045);
    k.add(new THREE.CylinderGeometry(0.044, 0.05, 0.05, 12), '#3b3433', s * 0.212, 0.02, 0);
  }
  k.add(box(0.5, 0.036, 0.04, 0.008), LACQUER, 0, 0.47, 0);
  k.add(box(0.04, 0.09, 0.03, 0.006), LACQUER, 0, 0.53, 0);
  const beam = box(0.66, 0.045, 0.07, 0.01);
  const p = beam.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + p.getX(i) ** 2 * 0.32);
  beam.computeVertexNormals();
  k.add(beam, LACQUER, 0, 0.6, 0);
  k.add(beam.clone().scale(1.06, 0.7, 1.15), '#37302f', 0, 0.638, 0);
  return k.merge();
}

/** Bassin fumant, rochers et cabane de bain. */
function bath() {
  const k = new Kit();
  k.add(new THREE.CylinderGeometry(0.33, 0.35, 0.02, 24), '#d8cfb2', 0, 0.004, 0);
  k.add(new THREE.CylinderGeometry(0.28, 0.28, 0.02, 24), '#6fc9c4', 0, 0.014, 0);
  k.add(new THREE.CylinderGeometry(0.17, 0.17, 0.02, 20), '#a5e4da', 0.03, 0.016, 0.02);
  const rng = new Rng(19);
  for (let i = 0; i < 15; i++) {
    const a = (i / 15) * Math.PI * 2;
    const s = 0.8 + rng.next() * 0.7;
    k.add(new THREE.IcosahedronGeometry(0.042, 1).scale(s, 0.75 * s, s * 0.9), rng.pick(['#8f8d88', '#a5a29a', '#7d7f80']), Math.cos(a) * 0.31, 0.022, Math.sin(a) * 0.31, 0, a);
  }
  return k.merge();
}

function bathhouse() {
  const k = new Kit();
  k.add(box(0.24, 0.02, 0.2, 0.006), '#a9825a', 0, 0.02, 0);
  k.add(box(0.2, 0.11, 0.14, 0.006), '#efe0c0', 0, 0.085, -0.01);
  for (const x of [-0.055, 0.055]) k.add(box(0.09, 0.055, 0.008, 0.002), '#3f6f9c', x, 0.11, 0.065);
  k.add(hipRoof(0.34, 0.29, 0.12), fade('#4d5560', '#76808c', 0, 0.1), 0, 0.135, 0);
  return k.merge();
}

/** Le volcan : flancs ravinés, neige en haut, cratère ouvert. */
function volcano() {
  const k = new Kit();
  const g = turned([[0.72, 0], [0.56, 0.1], [0.42, 0.25], [0.3, 0.45], [0.2, 0.66], [0.145, 0.76], [0.115, 0.75], [0.09, 0.66], [0, 0.63]], 36, (a, t) => {
    const w = t < 0.62 ? 1 : 0.4;
    return [1 + (Math.sin(a * 7) * 0.05 + Math.sin(a * 13 + 1) * 0.03) * w, Math.sin(a * 5) * 0.012 * w];
  });
  const [low, mid, snow, core] = ['#5f4a45', '#7d655d', '#f6f3f4', '#3a2623'].map((c) => new THREE.Color(c));
  k.add(g, (x, y, z) => {
    const a = Math.atan2(z, x);
    const line = 0.56 + Math.sin(a * 7) * 0.035 + Math.sin(a * 11 + 2) * 0.02;
    if (Math.hypot(x, z) < 0.118 && y < 0.76 && y > 0.5) return core;
    return y > line ? snow : new THREE.Color().lerpColors(low, mid, y / 0.5);
  });
  return k.merge();
}

const lavaGeo = () => {
  const k = new Kit();
  k.add(new THREE.CylinderGeometry(0.1, 0.1, 0.02, 18), '#ffb03a', 0, 0.665, 0);
  // Trois coulées qui suivent la pente.
  for (const a of [1.2, 2.1, 0.35])
    for (const [r, y, s] of [[0.15, 0.745, 0.026], [0.2, 0.665, 0.032], [0.255, 0.56, 0.036], [0.31, 0.455, 0.036], [0.37, 0.35, 0.034], [0.44, 0.25, 0.028]] as const)
      k.add(new THREE.SphereGeometry(1, 8, 6).scale(s * 1.7, s * 1.5, s), y > 0.5 ? '#ffc04a' : '#f4702a', Math.cos(a) * r, y - 0.006, Math.sin(a) * r, 0, -a);
  return k.merge();
};

const cache = new Map<string, THREE.BufferGeometry>();
const once = (key: string, build: () => THREE.BufferGeometry) => {
  let g = cache.get(key);
  if (!g) cache.set(key, (g = build()));
  return g;
};

export const homeMesh = (kind: 'settlement' | 'city', color: string) => modelMesh(once(`${kind}${color}`, () => (kind === 'city' ? pagoda(color) : house(color))));
/** Allée de dalles à la couleur du joueur, posées sur un lit de gravier ratissé. */
export const pathMesh = (color: string, length: number) =>
  modelMesh(
    once(`allee${color}${length.toFixed(3)}`, () => {
      const k = new Kit();
      const rng = new Rng(7);
      k.add(box(length, 0.05, 0.16, 0.022), '#efe6d2', 0, 0, 0);
      for (const z of [-0.082, 0.082]) k.add(box(length, 0.066, 0.018, 0.007), shade(color, 0.62), 0, 0.006, z);
      const n = Math.max(3, Math.round(length / 0.115));
      const step = length / n;
      for (let i = 0; i < n; i++) k.add(box(step * 0.9, 0.034, 0.128, 0.013), shade(color, 0.9 + rng.next() * 0.16), (i + 0.5) * step - length / 2, 0.034, (rng.next() - 0.5) * 0.008, 0, (rng.next() - 0.5) * 0.09);
      return k.merge();
    }),
  );
export const volcanoMesh = () => modelMesh(once('volcano', volcano));
export const gateMesh = () => modelMesh(once('gate', gate), false);

// ───────────────────────── Décor des cases ─────────────────────────

type Add = (geo: THREE.BufferGeometry, color: string, x: number, y: number, z: number, sx?: number, sy?: number, sz?: number, ry?: number) => THREE.Mesh;
const WHITE = '#ffffff';
const PINKS = ['#f291b0', '#f7adc3', '#ea7a9f'];
/** La gare tient dans un coin de la case, entre deux passages de rail. */
const STATION = { x: -0.3, z: -0.52, ry: Math.atan2(0.3, 0.52) };

/** Étirement du volcan : il domine tout l'archipel. */
const VOLCANO_H = 1.35;

/** `side` : la carte est vue de côté (écran en largeur), le devant des cases est alors vers les x. */
const SCENES: Partial<Record<Terrain, string>> = { forest: 'gates', mountains: 'shrine', fields: 'farm', pasture: 'pond', hills: 'kilns' };

export function decorate(parent: THREE.Group, tile: Tile, add: Add, side = false) {
  const rng = new Rng(500 + tile.id * 37);
  // Six coins libres : rien ne pousse là où le rail peut passer, ni dans la gare.
  const corners = [0, 1, 2, 3, 4, 5].filter((c) => !tile.station || c !== 4).map((c) => (c * Math.PI) / 3);
  const at = (a: number, r: number): [number, number] => [Math.cos(a) * r, Math.sin(a) * r];
  const each = (f: (x: number, z: number, i: number) => void, r = 0.56, spread = 0.1) =>
    corners.forEach((c, i) => {
      const [x, z] = at(c + (rng.next() - 0.5) * spread, r);
      // Vu de côté, un coin est juste devant le numéro : rien n'y dépasse.
      if (side && c === 0 && !tile.volcano) return front(x * 1.12, z);
      // Un coin du fond porte la scène du terrain : portiques, sanctuaire, ferme, bassin ou four de potier.
      const place = SCENES[tile.terrain];
      if (place && i === (side ? 3 : corners.length - 1) && modelsReady('hanami')) return void add(modelShape('hanami', place), WHITE, x * 1.04, Y0, z * 1.04, 1.3, 1.3, 1.3, (side ? Math.PI / 2 : -0.35) + (place === 'farm' ? 0.7 : place === 'gates' ? 0.35 : 0));
      f(x, z, i);
    });
  const front = (x: number, z: number) => {
    if (tile.terrain === 'fields') return void add(once('paddies', paddies), WHITE, x, Y0 - 0.004, z, 0.92, 0.75, 0.92, 1);
    if (tile.terrain === 'pasture') add(decor('sheep'), WHITE, x, Y0, z + 0.16, 1.15, 1.15, 1.15, 2);
    if (tile.terrain === 'hills') return void add(decor('bricks'), WHITE, x, Y0, z, 1, 1, 1, 0.6);
    if (tile.terrain === 'mountains') {
      for (const [dz, s] of [[0.24, 0.5], [-0.26, 0.42]]) tree(pineTree('#4f8054', 2), x + 0.04, z + dz, s);
      return void add(decor('rock'), '#8c919a', x, Y0 + 0.03, z, 0.9, 0.7, 1.1);
    }
    add(once('lantern', lantern), WHITE, x, Y0, z - 0.14);
    for (let j = 0; j < 7; j++) add(decor('flower'), rng.pick(['#fff6dc', '#f7b6c8', '#f7d35e']), x + (rng.next() - 0.5) * 0.24, Y0 + 0.018, z + (rng.next() - 0.5) * 0.4);
  };
  const tree = (geo: THREE.BufferGeometry, x: number, z: number, s: number) => add(geo, WHITE, x, Y0, z, s, s, s, rng.next() * 6);
  // Devant le numéro, tout reste bas.
  const tall = (z: number) => (!side && z > 0.3 ? 0.68 : 1);
  if (tile.volcano) {
    add(once('volcano', volcano), WHITE, 0, Y0 - 0.02, 0, 1, VOLCANO_H, 1);
    for (const [x, z] of [at(1.05, 0.72), at(2.1, 0.72), at(0, 0.76)]) tree(pineTree('#4f7d4d', 2), x, z, 0.5);
    return;
  }
  if (tile.spring) {
    add(once('bath', bath), WHITE, 0.02, Y0, 0.1);
    if (!tile.station) add(once('bathhouse', bathhouse), WHITE, -0.34, Y0, -0.46, 1.1, 1.1, 1.1, 0.45);
    tree(once(`cherry${PINKS[0]}`, () => cherry(PINKS[0])), 0.36, -0.5, 1.15);
    tree(leafTree('#d2583a'), 0.62, 0.02, 0.9);
    add(once('lantern', lantern), WHITE, -0.55, Y0, 0.12, 1.2);
    add(decor('bush'), WHITE, 0.4, Y0, 0.56, 0.8);
    (parent.userData.flues ??= []).push(new THREE.Vector3(-0.08, Y0 + 0.05, 0.05), new THREE.Vector3(0.12, Y0 + 0.05, 0.18), new THREE.Vector3(0.05, Y0 + 0.05, 0));
    return;
  }
  switch (tile.terrain) {
    case 'forest':
      each((x, z, i) => {
        const s = tall(z);
        const [tx, tz] = [-z / 0.56, x / 0.56];
        if (i % 3 === 1) {
          tree(once(`cherry${PINKS[i % 3]}`, () => cherry(PINKS[i % 3])), x * 1.05, z * 1.05, 1.3 * s);
          return void tree(once('bamboo', bamboo), x * 1.3, z * 1.18, 0.85 * s);
        }
        tree(once('bamboo', bamboo), x + tx * 0.1, z + tz * 0.1, 1.05 * s);
        tree(once('bamboo', bamboo), x - tx * 0.1, z - tz * 0.1, 0.95 * s);
        tree(once('bamboo', bamboo), x * 1.3, z * 1.24, 1.05 * s);
        tree(pineTree('#4a8a49', 2), x * 1.18 + tx * 0.15, z * 1.12 + tz * 0.15, 0.62 * s);
      });
      break;
    case 'fields':
      each((x, z, i) => {
        if (i === 1 && !modelsReady('hanami')) {
          const home = add(decor('hamlet'), WHITE, x, Y0, z, 1, 1, 1, -0.3);
          home.updateMatrix();
          return;
        }
        add(once('paddies', paddies), WHITE, x, Y0 - 0.004, z, 0.92, z > 0.3 ? 0.75 : 1.15, 0.92, rng.next() * 6);
      }, 0.57, 0.05);
      break;
    case 'pasture':
      each((x, z, i) => {
        if (i === 0 || i === 4) {
          add(decor('bush'), WHITE, x * 1.32, Y0, z * 1.2 + 0.06, 0.8);
          return void tree(once(`cherry${PINKS[i % 3]}`, () => cherry(PINKS[i % 3])), x * 1.05, z * 1.05, 1.4 * tall(z));
        }
        add(decor('sheep'), WHITE, x, Y0, z, 1.15, 1.15, 1.15, rng.next() * 6);
        if (i % 2) add(decor('sheep'), WHITE, x * 1.2 + 0.08, Y0, z * 0.86, 1, 1, 1, rng.next() * 6);
        else add(once('lantern', lantern), WHITE, x * 1.18, Y0, z * 1.1);
        add(decor('tuft'), '#8fc052', x * 0.86, Y0 - 0.005, z * 1.18, 1.2);
        for (let j = 0; j < 5; j++) add(decor('flower'), rng.pick(['#fff6dc', '#f7b6c8', '#f7d35e']), x + (rng.next() - 0.5) * 0.22, Y0 + 0.018, z + (rng.next() - 0.5) * 0.2);
      });
      break;
    case 'hills':
      each((x, z, i) => {
        if (i === 3 && !modelsReady('hanami')) return void add(decor('kiln'), WHITE, x, Y0, z, 0.95);
        if (i === 1 || i === 2) return void add(decor('bricks'), WHITE, x, Y0, z, 1, 1, 1, rng.next() * 3);
        tree(leafTree(rng.pick(['#d4502f', '#e0762f', '#c23f34'])), x, z, 1.35 * tall(z));
        tree(leafTree('#e49a3a'), x * 1.24, z * 1.18, 0.95 * tall(z));
        tree(leafTree('#b8392f'), x + (z / 0.56) * 0.14, z - (x / 0.56) * 0.14, 0.8 * tall(z));
      });
      break;
    case 'mountains':
      each((x, z, i) => {
        if (!side && z > 0.3) {
          tree(pineTree('#4f8054', 2), x, z, 0.72);
          tree(pineTree('#5d8f5c', 2), x * 1.35, z * 1.12, 0.55);
          return void add(decor('rock'), '#8c919a', x * 1.25, Y0 + 0.03, z * 1.05, 0.9, 0.7, 1);
        }
        const s = (side ? x < -0.3 : z < -0.3) ? 0.76 : 0.56;
        add(mountain(i % 3), WHITE, x * 1.06, Y0 - 0.02, z * 1.06, s, s * 1.12, s, rng.next() * 3);
      });
      break;
  }
}

// ───────────────────────── Le train ─────────────────────────

const LOOP = 0.375;
const RAIL_Y = TOP + 0.035;
const seaTile = (t: Tile) => t.terrain === 'sea';

/** Hauteur de la voie le long d'un tronçon (0 à 1) : elle enjambe la route qui borde les cases. */
const railHeight = (k: number) => RAIL_Y + Math.sin(Math.PI * k) ** 2 * 0.085;

function sleepersAndRails(points: THREE.Vector3[], color: string, tie: THREE.ColorRepresentation) {
  const k = new Kit();
  const dir = new THREE.Vector3();
  for (let i = 0; i + 1 < points.length; i++) {
    const [a, b] = [points[i], points[i + 1]];
    dir.subVectors(b, a);
    const len = dir.length();
    const yaw = -Math.atan2(dir.z, dir.x);
    const pitch = Math.asin(dir.y / len);
    const [x, y, z] = [(a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2];
    k.add(new THREE.BoxGeometry(len * 0.62, 0.026, 0.12), i % 2 ? shade(color, 0.86) : color, x, y, z, 0, yaw, pitch);
    for (const s of [-0.034, 0.034]) k.add(new THREE.BoxGeometry(len * 1.06, 0.022, 0.012), tie, x + Math.sin(yaw) * s, y + 0.022, z + Math.cos(yaw) * s, 0, yaw, pitch);
  }
  return k;
}

/** Tronçon entre deux cases, traverses à la couleur de celui qui l'a posé ; pilotis au-dessus de l'eau. */
export function trackMesh(a: Tile, b: Tile, color: string) {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  const u = { x: (b.x - a.x) / d, z: (b.y - a.y) / d };
  const n = 10;
  const pts = Array.from({ length: n + 1 }, (_, i) => {
    const k = i / n;
    const s = LOOP + (d - 2 * LOOP) * k;
    return new THREE.Vector3(a.x + u.x * s, railHeight(k), a.y + u.z * s);
  });
  const kit = sleepersAndRails(pts, color, '#5d6067');
  for (const [i, t] of [[2, a], [4, a], [6, b], [8, b]] as const)
    if (seaTile(t)) {
      kit.add(new THREE.CylinderGeometry(0.03, 0.042, pts[i].y + 0.1, 8), '#b9b2a4', pts[i].x, pts[i].y / 2 - 0.06, pts[i].z);
      kit.add(box(0.09, 0.03, 0.15, 0.008), '#a29b8d', pts[i].x, pts[i].y - 0.03, pts[i].z, 0, -Math.atan2(u.z, u.x));
    }
  return modelMesh(kit.merge());
}

/** Boucle autour du numéro : le train y tourne avant de repartir. */
export function loopMesh(t: Tile) {
  const n = 24;
  const pts = Array.from({ length: n + 1 }, (_, i) => new THREE.Vector3(Math.cos((i / n) * Math.PI * 2) * LOOP, RAIL_Y, Math.sin((i / n) * Math.PI * 2) * LOOP));
  const kit = sleepersAndRails(pts, '#a08a70', '#7d7f84');
  if (seaTile(t)) for (let i = 0; i < 6; i++) kit.add(new THREE.CylinderGeometry(0.03, 0.042, RAIL_Y + 0.1, 8), '#b9b2a4', Math.cos((i * Math.PI) / 3) * LOOP, RAIL_Y / 2 - 0.06, Math.sin((i * Math.PI) / 3) * LOOP);
  const m = modelMesh(kit.merge());
  m.position.set(t.x, 0, t.y);
  return m;
}

/** Gare : fermée, elle est grise et sans lumière ; ouverte, elle s'éclaire et hisse la bannière de son chef. */
export function stationMesh(t: Tile, open: boolean, color: string) {
  const geo = once(`station${open}${color}`, () => {
    const k = new Kit();
    const roof = open ? '#46525f' : '#9a9c9d';
    k.add(box(0.44, 0.04, 0.17, 0.01), '#cfc7b4', 0, 0.02, 0.015);
    k.add(box(0.44, 0.008, 0.02, 0.002), open ? '#f3c944' : '#b8b2a2', 0, 0.044, 0.085);
    k.add(box(0.25, 0.13, 0.1, 0.006), open ? '#f7ead0' : '#cfcac0', 0, 0.1, -0.02);
    for (const x of [-0.19, 0.19]) k.add(box(0.016, 0.13, 0.016, 0.004), open ? LACQUER : '#7c746b', x, 0.1, 0.05);
    for (const x of [-0.07, 0, 0.07]) k.add(box(0.045, 0.065, 0.008, 0.002), open ? GLOW : '#8f979c', x, 0.105, 0.032);
    k.add(hipRoof(0.5, 0.25, 0.12), fade(shade(roof, 0.74), roof, 0, 0.09), 0, 0.16, 0.005);
    if (color)
      for (const x of [-0.25, 0.25]) {
        k.add(new THREE.CylinderGeometry(0.009, 0.011, 0.5, 6), '#4a3a30', x, 0.25, 0.03);
        k.add(new THREE.CylinderGeometry(0.006, 0.006, 0.11, 6), '#4a3a30', x + Math.sign(x) * 0.045, 0.48, 0.03, 0, 0, Math.PI / 2);
        k.add(box(0.095, 0.3, 0.014, 0.004), color, x + Math.sign(x) * 0.055, 0.32, 0.03);
        k.add(box(0.095, 0.035, 0.018, 0.004), '#fff6df', x + Math.sign(x) * 0.055, 0.42, 0.03);
      }
    if (open)
      for (const x of [-0.13, 0.13]) {
        k.add(new THREE.SphereGeometry(0.02, 10, 8).scale(1, 1.2, 1), '#ff7a55', x, 0.135, 0.095);
        k.add(new THREE.CylinderGeometry(0.009, 0.009, 0.006, 8), '#3b3433', x, 0.162, 0.095);
      }
    return k.merge();
  });
  const m = modelMesh(geo);
  m.position.set(t.x + STATION.x, Y0, t.y + STATION.z);
  m.rotation.y = STATION.ry;
  m.scale.setScalar(1.12);
  return m;
}

function wagon(front: boolean) {
  const k = new Kit();
  k.add(box(0.19, 0.075, 0.092, 0.022), '#fbf6ea', 0, 0.075, 0);
  k.add(box(0.194, 0.022, 0.096, 0.008), LACQUER, 0, 0.055, 0);
  for (const x of [-0.055, 0, 0.055]) k.add(box(0.036, 0.026, 0.098, 0.004), '#35566b', x, 0.09, 0);
  k.add(box(0.17, 0.016, 0.07, 0.006), '#cdd3d4', 0, 0.118, 0);
  k.add(box(0.15, 0.02, 0.06, 0.004), '#3b3c42', 0, 0.026, 0);
  if (front) for (const z of [-0.026, 0.026]) k.add(new THREE.SphereGeometry(0.01, 8, 6), GLOW, 0.094, 0.058, z);
  return k.merge();
}

/** La rame va d'une gare ouverte à l'autre, en contournant les numéros. */
export class Train {
  readonly group = new THREE.Group();
  private cars = [true, false, false].map((f) => modelMesh(once(`wagon${f}`, () => wagon(f))));
  private path: THREE.Vector3[] = [];
  private length = 0;
  private at = 0;
  private stop = 0;
  private here = -1;
  private last = 0;
  private board!: Board;
  private state!: HanamiState;
  private rng = new Rng(3);

  constructor() {
    this.group.add(...this.cars);
  }

  set(board: Board, state: HanamiState) {
    this.board = board;
    this.state = state;
    if (this.here < 0) {
      this.here = state.open[0];
      this.park();
    }
  }

  /** À quai, le long de la gare. */
  private park() {
    const t = this.board.tiles[this.here];
    this.path = this.arc(t, -Math.PI * 1.1, -Math.PI * 0.5);
    this.measure();
    this.at = this.length;
    this.place();
  }

  private arc(t: Tile, a0: number, a1: number) {
    const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / 0.16));
    return Array.from({ length: n + 1 }, (_, i) => {
      const a = a0 + ((a1 - a0) * i) / n;
      return new THREE.Vector3(t.x + Math.cos(a) * LOOP, RAIL_Y, t.y + Math.sin(a) * LOOP);
    });
  }

  private measure() {
    this.length = 0;
    for (let i = 1; i < this.path.length; i++) this.length += this.path[i].distanceTo(this.path[i - 1]);
  }

  private depart() {
    const goals = this.state.open.filter((o) => o !== this.here);
    if (!goals.length) return;
    const goal = this.rng.pick(goals);
    const next = (i: number) => this.state.track.flatMap((s) => (s.from === i ? [s.to] : s.to === i ? [s.from] : []));
    const prev = new Map<number, number>([[this.here, -1]]);
    const queue = [this.here];
    while (queue.length) {
      const c = queue.shift()!;
      for (const o of next(c)) if (!prev.has(o)) prev.set(o, c), queue.push(o);
    }
    if (!prev.has(goal)) return;
    const stops = [goal];
    while (stops[0] !== this.here) stops.unshift(prev.get(stops[0])!);
    const tiles = stops.map((i) => this.board.tiles[i]);
    // Il quitte le quai, longe chaque boucle dans le même sens, et s'arrête devant la gare suivante.
    const path: THREE.Vector3[] = [];
    let angle = -Math.PI * 0.5;
    let from = -Math.PI * 1.1;
    const turn = (t: Tile, to: number) => {
      while (to <= angle) to += Math.PI * 2;
      path.push(...this.arc(t, from, to));
    };
    tiles.forEach((t, i) => {
      const n = tiles[i + 1];
      if (!n) {
        turn(t, -Math.PI * 0.5);
        return;
      }
      const a = Math.atan2(n.y - t.y, n.x - t.x);
      turn(t, a);
      const d = Math.hypot(n.x - t.x, n.y - t.y);
      for (let j = 1; j < 10; j++) {
        const s = LOOP + (d - 2 * LOOP) * (j / 10);
        path.push(new THREE.Vector3(t.x + Math.cos(a) * s, railHeight(j / 10), t.y + Math.sin(a) * s));
      }
      from = angle = a + Math.PI;
    });
    this.path = path;
    this.measure();
    this.at = 0.5;
    this.here = goal;
  }

  private point(d: number) {
    let left = THREE.MathUtils.clamp(d, 0, this.length);
    for (let i = 1; i < this.path.length; i++) {
      const s = this.path[i].distanceTo(this.path[i - 1]);
      if (left <= s && s > 0) return this.path[i - 1].clone().lerp(this.path[i], left / s);
      left -= s;
    }
    return this.path[this.path.length - 1].clone();
  }

  private place() {
    this.cars.forEach((c, i) => {
      const d = this.at - i * 0.205;
      const [a, b] = [this.point(d - 0.16), this.point(d)];
      c.position.copy(a).add(b).multiplyScalar(0.5);
      const v = b.sub(a);
      if (v.lengthSq() > 1e-6) c.rotation.set(0, -Math.atan2(v.z, v.x), Math.asin(THREE.MathUtils.clamp(v.y / v.length(), -1, 1)), 'YXZ');
    });
  }

  update(t: number) {
    const dt = Math.min(0.1, t - this.last);
    this.last = t;
    if (!this.path.length) return;
    if (this.at >= this.length) {
      this.stop += dt;
      if (this.stop < 2.6) return;
      this.stop = 0;
      this.depart();
      return;
    }
    // Départ et arrivée en douceur.
    const pace = Math.min(1, 0.18 + (this.length - this.at) * 1.1, 0.18 + this.at * 0.9);
    this.at = Math.min(this.length, this.at + dt * 0.85 * pace);
    this.place();
  }
}

// ───────────────────────── Volcan et pétales ─────────────────────────

/** Panache et lave du volcan, selon la fumée. */
export class Volcano {
  readonly group = new THREE.Group();
  private lava = new THREE.Mesh(once('lava', lavaGeo), new THREE.MeshBasicMaterial({ vertexColors: true }));
  private puffs: THREE.Sprite[] = [];
  private level = 0;
  private ash = false;

  constructor(puffOf: (opacity: number) => THREE.Sprite) {
    this.group.add(this.lava);
    this.lava.scale.y = VOLCANO_H;
    for (let i = 0; i < 9; i++) {
      const p = puffOf(0);
      this.puffs.push(p);
      this.group.add(p);
    }
    this.set(0, false);
  }

  /** Au moment de l'éruption, le panache enfle puis retombe. */
  burst = 0;

  set(smoke: number, ash: boolean) {
    this.level = ash ? 3 : smoke;
    this.ash = ash;
    this.lava.visible = ash || smoke > 1;
    this.lava.geometry.setDrawRange(0, ash ? Infinity : new THREE.CylinderGeometry(0.1, 0.1, 0.02, 18).index!.count);
    for (const p of this.puffs) p.material.color.set(ash ? '#6d6266' : smoke > 1 ? '#a99fa6' : '#e9e3ea');
    this.update(3);
  }

  update(t: number) {
    const n = this.level === 0 ? 2 : this.level * 3;
    this.puffs.forEach((p, i) => {
      p.visible = i < n;
      const k = (t * (this.ash ? 0.16 : 0.1) + i / n) % 1;
      const size = (0.22 + this.level * 0.12) * (0.5 + k * 1.7) * (1 + this.burst * 0.8);
      p.scale.set(size, size, 1);
      p.position.set(0.05 + k * k * 0.55 + Math.sin(i * 2.4 + k * 4) * 0.05, 0.98 * VOLCANO_H - 0.18 + k * (0.45 + this.level * 0.24), Math.cos(i * 1.7) * 0.06);
      p.material.opacity = Math.min(1, k * 6) * (1 - k) * (0.45 + this.level * 0.18);
    });
  }
}

/** Pétales portés par le vent, au-dessus de tout l'archipel. */
export class Petals {
  readonly points: THREE.Points;
  private uniforms = { uTime: { value: 0 }, uScale: { value: 1 } };

  constructor(board: Board, count = 150) {
    const land = board.tiles.filter((t) => t.terrain !== 'sea');
    const rng = new Rng(11);
    const pos: number[] = [];
    const seed: number[] = [];
    for (let i = 0; i < count; i++) {
      const t = rng.pick(land);
      pos.push(t.x + (rng.next() - 0.5) * 2.4, 0, t.y + (rng.next() - 0.5) * 2.4);
      seed.push(rng.next());
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('seed', new THREE.Float32BufferAttribute(seed, 1));
    this.points = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        transparent: true,
        depthWrite: false,
        vertexShader: `
          attribute float seed;
          uniform float uTime, uScale;
          varying float vSpin, vAlpha, vTint;
          void main() {
            float k = fract(uTime * (0.045 + seed * 0.03) + seed * 7.0);
            vec3 p = position;
            p.y = mix(2.1, 0.36, k);
            p.x += (k - 0.5) * 1.8 + sin(uTime * 0.9 + seed * 40.0) * 0.16;
            p.z += cos(uTime * 0.7 + seed * 60.0) * 0.14;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = (0.055 + seed * 0.03) * uScale / -mv.z;
            vSpin = uTime * (1.0 + seed * 1.6) + seed * 30.0;
            vAlpha = smoothstep(0.0, 0.12, k) * smoothstep(1.0, 0.86, k);
            vTint = fract(seed * 13.0);
          }`,
        fragmentShader: `
          varying float vSpin, vAlpha, vTint;
          void main() {
            vec2 q = gl_PointCoord - 0.5;
            float c = cos(vSpin), s = sin(vSpin);
            q = mat2(c, -s, s, c) * q;
            q.y /= 0.35 + 0.65 * abs(sin(vSpin * 0.7));
            float d = length(vec2(q.x * 1.0, q.y * 1.7));
            float notch = smoothstep(0.1, 0.0, length(q - vec2(0.42, 0.0)));
            float a = smoothstep(0.42, 0.34, d) * (1.0 - notch) * vAlpha;
            gl_FragColor = vec4(mix(vec3(1.0, 0.72, 0.81), vec3(1.0, 0.92, 0.95), vTint), a * 0.95);
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
  }

  update(t: number, scale: number) {
    this.uniforms.uTime.value = t;
    this.uniforms.uScale.value = scale;
  }
}
