// Grande traversée : grands espaces dorés, bourgs, chariots et arche du Bout du monde,
// modelés avec les mêmes outils que le reste du plateau.

import * as THREE from 'three';
import { Rng } from '../../shared/board';
import type { Tile } from '../../shared/types';
import { decor, fade, leafTree, palmTree, pineTree, turned } from './decor3d';
import { cherryTree } from './hanami3d';
import type { Mood } from './moods';
import { modelShape, modelsReady } from './models3d';
import { box, Kit, lightness, modelMesh, shade } from './pieces3d';

const TOP = 0.32;
const Y0 = TOP + 0.015;
const WHITE = '#ffffff';
const TIMBER = '#7a5238';
const GLOW = '#ffdf8a';

const cache = new Map<string, THREE.BufferGeometry>();
const once = (key: string, build: () => THREE.BufferGeometry) => {
  let g = cache.get(key);
  if (!g) cache.set(key, (g = build()));
  return g;
};
const cloth = (color: string) => (lightness(color) > 0.6 ? '#d8cdb4' : color);

// ───────────────────────── Décor ─────────────────────────

/** Butte de roche rouge, en strates. */
function mesa(seed: number) {
  const rng = new Rng(seed);
  const k = new Kit();
  const wob = [rng.next() * 6, rng.next() * 6];
  const bend = (a: number): [number, number] => [1 + Math.sin(a * 3 + wob[0]) * 0.1 + Math.sin(a * 5 + wob[1]) * 0.06, 0];
  const strata: [number, number, number, string][] = [[0.2, 0, 0.07, '#a94f35'], [0.158, 0.07, 0.09, '#d77a4c'], [0.146, 0.16, 0.05, '#b85a3b'], [0.138, 0.21, 0.09, '#e08e5c'], [0.146, 0.3, 0.035, '#c2643f']];
  for (const [r, y, h, c] of strata) k.add(turned([[r * 1.08, 0], [r, h * 0.5], [r * 0.97, h], [0, h]], 14, bend), c, 0, y, 0);
  for (let i = 0; i < 4; i++) k.add(new THREE.DodecahedronGeometry(0.03 + rng.next() * 0.02, 0), '#b2573a', Math.cos(i * 1.7 + wob[0]) * 0.23, 0.015, Math.sin(i * 1.7 + wob[0]) * 0.23, i, i * 2);
  return k.merge();
}

function cactus() {
  const k = new Kit();
  const green = fade('#3f7a48', '#7db35c', 0, 0.2);
  k.add(new THREE.CapsuleGeometry(0.022, 0.15, 2, 8), green, 0, 0.095, 0);
  for (const [s, y, h] of [[1, 0.09, 0.05], [-1, 0.07, 0.07]]) {
    k.add(new THREE.CapsuleGeometry(0.014, 0.03, 1, 6), green, s * 0.03, y, 0, 0, 0, Math.PI / 2);
    k.add(new THREE.CapsuleGeometry(0.014, h, 2, 6), green, s * 0.052, y + h / 2 + 0.006, 0);
  }
  k.add(new THREE.IcosahedronGeometry(0.012, 0), '#f0729a', 0, 0.198, 0);
  return k.merge();
}

function sunflower() {
  const k = new Kit();
  k.add(new THREE.CylinderGeometry(0.006, 0.008, 0.15, 4, 1, true), '#6d9440', 0, 0.075, 0);
  for (const s of [1, -1]) k.add(new THREE.OctahedronGeometry(0.022, 0).scale(1.4, 0.25, 0.7), '#7fae48', s * 0.022, 0.07, 0, 0, 0, s * 0.5);
  k.add(new THREE.CylinderGeometry(0.036, 0.03, 0.01, 9), '#ffbf00', 0, 0.156, 0.012, 1.05);
  k.add(new THREE.CylinderGeometry(0.017, 0.017, 0.014, 7, 1), '#6b4325', 0, 0.158, 0.015, 1.05);
  return k.merge();
}

/** Éolienne de puits : tour de bois et roue à pales, comme dans les grandes plaines. */
function pump() {
  const k = new Kit();
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) k.add(new THREE.CylinderGeometry(0.005, 0.007, 0.3, 5), TIMBER, x * 0.026, 0.15, z * 0.026, z * -0.11, 0, x * 0.11);
  for (const y of [0.08, 0.17]) k.add(box(0.07 - y * 0.1, 0.008, 0.07 - y * 0.1, 0.002), TIMBER, 0, y, 0);
  for (let i = 0; i < 10; i++) k.add(box(0.024, 0.055, 0.004, 0.001), i % 2 ? '#e9e2d0' : '#c9513b', Math.sin((i / 10) * Math.PI * 2) * 0.042, 0.31 + Math.cos((i / 10) * Math.PI * 2) * 0.042, 0.03, 0, 0, (-i / 10) * Math.PI * 2);
  k.add(box(0.05, 0.04, 0.005, 0.001), '#c9513b', 0, 0.31, -0.055, 0, Math.PI / 2);
  k.add(new THREE.CylinderGeometry(0.045, 0.045, 0.03, 12), '#8d6a4a', 0.09, 0.015, 0.03);
  k.add(new THREE.CylinderGeometry(0.038, 0.038, 0.004, 12), '#5fb3c4', 0.09, 0.031, 0.03);
  return k.merge();
}

/** Bourg : une place, une tour d'horloge et des maisons à façade haute, étals devant. */
function town(leaves: string) {
  const k = new Kit();
  k.add(turned([[0.6, 0], [0.58, 0.018], [0, 0.02]], 24, (a) => [1 + Math.sin(a * 4) * 0.03, 0]), '#dcbf90', 0, 0, 0.02);
  // Tour d'horloge.
  k.add(box(0.15, 0.36, 0.15, 0.012), '#f2e2c0', 0, 0.2, -0.3);
  k.add(box(0.17, 0.02, 0.17, 0.004), '#a5553c', 0, 0.27, -0.3);
  k.add(new THREE.CylinderGeometry(0.047, 0.047, 0.012, 18), '#4b3a30', 0, 0.33, -0.222, Math.PI / 2);
  k.add(new THREE.CylinderGeometry(0.04, 0.04, 0.016, 18), '#fffaf0', 0, 0.33, -0.221, Math.PI / 2);
  k.add(box(0.006, 0.03, 0.006, 0.001), '#3b2f2a', 0, 0.342, -0.211);
  k.add(box(0.022, 0.006, 0.006, 0.001), '#3b2f2a', 0.01, 0.33, -0.211);
  k.add(new THREE.ConeGeometry(0.135, 0.16, 4).rotateY(Math.PI / 4), '#3f7f86', 0, 0.46, -0.3);
  k.glow(new THREE.SphereGeometry(0.014, 8, 6), GLOW, 0, 0.547, -0.3);
  k.add(box(0.055, 0.085, 0.012, 0.004), TIMBER, 0, 0.062, -0.224);
  // Maisons à fausse façade.
  const houses: [number, number, number, string, string][] = [[-0.35, -0.27, 0.42, '#d98a5b', '#8c4a34'], [0.36, -0.27, -0.42, '#8fb3a5', '#4c6f68'], [-0.53, 0.09, 0.95, '#efd9a5', '#a97a3e'], [0.54, 0.09, -0.95, '#d9a0a0', '#8d4e55']];
  for (const [x, z, ry, wall, trim] of houses) {
    const h = new Kit();
    h.add(box(0.19, 0.16, 0.15, 0.008), wall, 0, 0.09, 0);
    h.add(box(0.21, 0.075, 0.022, 0.005), wall, 0, 0.2, 0.07);
    h.add(box(0.226, 0.016, 0.034, 0.004), trim, 0, 0.243, 0.07);
    h.add(box(0.2, 0.014, 0.16, 0.004), trim, 0, 0.173, -0.005);
    h.add(box(0.21, 0.01, 0.07, 0.003), trim, 0, 0.115, 0.11, 0.22);
    for (const p of [-0.09, 0.09]) h.add(new THREE.CylinderGeometry(0.005, 0.005, 0.11, 5), TIMBER, p, 0.055, 0.137);
    h.add(box(0.042, 0.075, 0.01, 0.003), TIMBER, 0, 0.05, 0.077);
    for (const p of [-0.06, 0.06]) h.glow(box(0.036, 0.036, 0.01, 0.003), GLOW, p, 0.066, 0.077);
    k.include(h.merge().scale(1.3, 1.3, 1.3).rotateY(ry).translate(x, 0.015, z));
  }
  for (const [x, z, s] of [[-0.18, -0.52, 0.8], [0.2, -0.54, 0.95], [0.62, 0.3, 0.55]]) k.include(leafTree(leaves).clone().scale(s, s, s).translate(x, 0, z));
  // Étal rayé et marchandises.
  for (let i = 0; i < 5; i++) k.add(box(0.042, 0.01, 0.13, 0.003), i % 2 ? '#fff6e4' : '#d5533f', -0.2 + i * 0.04, 0.142, 0.4, 0.24);
  for (const x of [-0.21, -0.03]) for (const z of [0.35, 0.45]) k.add(new THREE.CylinderGeometry(0.005, 0.005, 0.13, 5), TIMBER, x, 0.07, z);
  k.add(box(0.18, 0.05, 0.07, 0.006), '#a9744a', -0.12, 0.04, 0.4);
  for (const [x, z, s] of [[0.12, 0.42, 0.055], [0.19, 0.38, 0.045], [0.15, 0.36, 0.04]]) k.add(box(s, s, s, 0.006), '#b98452', x, s / 2 + 0.018, z, 0, x * 20);
  return k.merge();
}

const townShape = (leaves = '#ffb01f') => once(`town${leaves}`, () => town(leaves));
export const townMesh = () => modelMesh(townShape(), false);

type Add = (geo: THREE.BufferGeometry, color: string, x: number, y: number, z: number, sx?: number, sy?: number, sz?: number, ry?: number) => THREE.Mesh;
type Spots = (n: number, rMin?: number, rMax?: number) => [number, number][];

/** Vrai si la case a reçu son décor ; les autres gardent celui du jeu classique. */
export function decorate(tile: Tile, add: Add, spots: Spots, side: boolean, mood: Mood): boolean {
  const autumn = mood.name === 'autumn';
  const rng = new Rng(900 + tile.id * 41);
  // Le devant de la case, là où le décor cacherait le numéro.
  const low = (x: number, z: number) => (side ? x : z) > 0.3;
  if (tile.town) {
    add(townShape(autumn ? undefined : mood.trees.leaf[0]), WHITE, 0, Y0 - 0.004, 0, 1.12, 1.12, 1.12, side ? Math.PI / 2 : 0);
    return true;
  }
  // La scène du terrain, au fond de la case et tournée vers le joueur : scierie, grange, mine.
  const rich = modelsReady('traversee');
  const scene = (name: string, u: number, v: number, s: number, turn: number) => {
    if (rich) add(modelShape('traversee', name), WHITE, side ? v : u, Y0, side ? -u : v, s, s, s, turn + (side ? Math.PI / 2 : 0));
    return ([x, z]: [number, number]) => !rich || Math.hypot(x - (side ? v : u), z - (side ? -u : v)) > 0.27;
  };
  switch (tile.terrain) {
    case 'forest':
      for (const [x, z] of spots(13, 0.5, 0.76).filter(scene('sawmill', -0.34, -0.44, 1.15, 0.3))) {
        const s = (low(x, z) ? 0.62 : 0.92) + rng.next() * 0.34;
        const gold = rng.next() < (autumn ? 0.62 : 1 - mood.trees.share);
        const pine = () => pineTree(rng.pick(autumn ? ['#4d7a45', '#5c8748'] : mood.trees.pine));
        const leafy = () => (autumn ? leafTree(rng.pick(['#f4a83a', '#f6c552', '#e9853a', '#dc6a38'])) : mood.name === 'spring' ? cherryTree(rng.int(3)) : mood.name === 'tropics' ? palmTree(rng.int(4)) : leafTree(rng.pick(mood.trees.leaf)));
        add(gold ? leafy() : pine(), WHITE, x, Y0, z, s, s * (gold ? 1.2 : 1), s, rng.next() * 6);
      }
      return true;
    case 'fields':
      for (const [x, z] of spots(30, 0.43, 0.8).filter(scene('barn', -0.36, -0.47, 1.12, 0.35))) add(once('sunflower', sunflower), WHITE, x, Y0, z, 1.15, low(x, z) ? 0.8 : 1.25, 1.15, (side ? Math.PI / 2 : 0) + (rng.next() - 0.5) * 0.7);
      add(once('pump', pump), WHITE, side ? -0.5 : 0.42, Y0, side ? 0.36 : -0.48, 1.25);
      // La récolte attend au coin du champ.
      add(decor('pumpkins'), WHITE, side ? 0.5 : -0.34, Y0, side ? 0.34 : 0.56, 1.35, 1.35, 1.35, rng.next() * 6);
      return true;
    case 'hills': {
      const big: [number, number, number][] = side ? [[-0.5, -0.34, 1.1], [-0.52, 0.32, 0.86]] : [[-0.36, -0.48, 1.1], [0.36, -0.5, 0.86]];
      const shaft = scene('headframe', 0.4, -0.42, 1.1, -0.35);
      big.filter(([x, z]) => shaft([x, z])).forEach(([x, z, s], i) => add(once(`mesa${(tile.id + i) % 3}`, () => mesa(11 + ((tile.id + i) % 3) * 5)), WHITE, x, Y0 - 0.01, z, s, s * 0.9, s, rng.next() * 6));
      for (const [x, z] of spots(9, 0.5, 0.76).filter(([x, z]) => (side ? x : z) > -0.2).slice(0, 5)) add(once('cactus', cactus), WHITE, x, Y0, z, low(x, z) ? 0.85 : 1.15, low(x, z) ? 0.7 : 1.15, 1, rng.next() * 6);
      add(decor('bricks'), WHITE, side ? 0.45 : 0.4, Y0, side ? 0.4 : 0.48, 1, 1, 1, 0.5);
      return true;
    }
    case 'desert':
      add(once('mesa1', () => mesa(16)), WHITE, side ? -0.42 : -0.1, Y0 - 0.01, side ? 0 : -0.44, 1.5, 1.1, 1.3);
      for (const [x, z] of spots(8, 0.45, 0.76).filter(([x, z]) => (side ? x : z) > -0.25)) add(rng.next() < 0.6 ? once('cactus', cactus) : decor('tuft'), WHITE, x, Y0, z, 1, 0.9, 1, rng.next() * 6);
      return true;
  }
  return false;
}

// ───────────────────────── Pions ─────────────────────────

/** Piste de terre à la couleur du joueur : deux ornières, de l'herbe au milieu, des piquets au bord. */
export const trailMesh = (color: string, length: number) =>
  modelMesh(
    once(`piste${color}${length.toFixed(3)}`, () => {
      const k = new Kit();
      const pale = lightness(color) > 0.6;
      const rut = pale ? '#b99f78' : shade(color, 0.55);
      k.add(box(length, 0.07, 0.165, 0.03), shade(color, 0.96), 0, 0.006, 0);
      for (const z of [-0.042, 0.042]) k.add(box(length - 0.02, 0.012, 0.03, 0.005), rut, 0, 0.038, z);
      const n = Math.max(3, Math.round(length / 0.13));
      for (let i = 0; i < n; i++) {
        const x = (i + 0.5) * (length / n) - length / 2;
        if (i % 2 === 0) k.add(new THREE.ConeGeometry(0.014, 0.034, 5), '#a9ad4e', x, 0.055, ((i * 7) % 3 - 1) * 0.006);
        for (const z of [-0.088, 0.088]) k.add(new THREE.CylinderGeometry(0.009, 0.011, 0.085, 6), '#8a5f3c', x, 0.045, z, 0, 0, ((i * 5) % 3 - 1) * 0.08);
      }
      return k.merge();
    }),
  );

// ───────────────────────── Convoi ─────────────────────────

/** Chariot bâché tiré par deux bœufs, tourné vers +x ; la bâche dit à qui il est. */
function wagon(color: string) {
  const k = new Kit();
  const c = cloth(color);
  k.add(box(0.27, 0.05, 0.13, 0.012), '#8a5a36', -0.07, 0.1, 0);
  k.add(box(0.29, 0.014, 0.15, 0.004), '#6b4429', -0.07, 0.128, 0);
  // Bâche en arceaux : le profil du chariot, étiré bande par bande.
  const arc = Array.from({ length: 13 }, (_, i) => new THREE.Vector2(Math.cos((i / 12) * Math.PI) * 0.084, Math.sin((i / 12) * Math.PI) * 0.12));
  const hoop = new THREE.ExtrudeGeometry(new THREE.Shape(arc), { depth: 0.064, bevelEnabled: false }).rotateY(Math.PI / 2);
  for (let i = 0; i < 4; i++) k.add(hoop, i === 1 || i === 2 ? c : '#fff4dd', -0.198 + i * 0.062, 0.133, 0);
  for (const x of [-0.198, 0.052]) k.add(new THREE.TorusGeometry(0.085, 0.009, 6, 16, Math.PI).rotateY(Math.PI / 2).scale(1, 1.42, 1), shade(c, 0.72), x, 0.135, 0);
  const wheel = (x: number, r: number) => {
    for (const z of [-0.08, 0.08]) {
      k.add(new THREE.TorusGeometry(r, 0.0085, 6, 16), '#4f3423', x, r + 0.006, z);
      for (let i = 0; i < 3; i++) k.add(box(r * 1.9, 0.008, 0.006, 0.002), '#c08a55', x, r + 0.006, z, 0, 0, (i * Math.PI) / 3);
      k.add(new THREE.CylinderGeometry(0.013, 0.013, 0.02, 8), '#4f3423', x, r + 0.006, z, Math.PI / 2);
    }
  };
  wheel(-0.16, 0.062);
  wheel(0.03, 0.05);
  k.add(box(0.2, 0.01, 0.012, 0.003), '#6b4429', 0.16, 0.075, 0);
  for (const z of [-0.042, 0.042]) {
    const hide = z < 0 ? '#a8683f' : '#e8d6b8';
    k.add(new THREE.CapsuleGeometry(0.035, 0.065, 4, 10), hide, 0.185, 0.082, z, 0, 0, Math.PI / 2);
    k.add(box(0.046, 0.044, 0.04, 0.012), hide, 0.262, 0.1, z);
    k.add(box(0.02, 0.026, 0.034, 0.008), '#f2ddc4', 0.288, 0.092, z);
    for (const s of [-1, 1]) k.add(new THREE.ConeGeometry(0.006, 0.026, 5), '#fff6e4', 0.262, 0.126, z + s * 0.02, s * 0.6);
    for (const [x, dz] of [[0.145, -0.016], [0.145, 0.016], [0.222, -0.016], [0.222, 0.016]]) k.add(new THREE.CylinderGeometry(0.008, 0.007, 0.05, 6), shade(hide, 0.75), x, 0.025, z + dz);
  }
  k.add(box(0.014, 0.014, 0.13, 0.004), '#6b4429', 0.215, 0.124, 0);
  return k.merge();
}
export const wagonMesh = (color: string) => modelMesh(once(`wagon${color}`, () => wagon(color)));

/** Fanion planté dans un bourg par chaque joueur qui l'a livré ; celui du premier est plus grand. */
export function pennant(color: string, first: boolean) {
  return modelMesh(
    once(`fanion${color}${first}`, () => {
      const k = new Kit();
      const h = first ? 0.42 : 0.3;
      k.add(new THREE.CylinderGeometry(0.008, 0.01, h, 6), TIMBER, 0, h / 2, 0);
      k.add(new THREE.SphereGeometry(0.015, 8, 6), first ? '#ffc933' : '#e9e2d0', 0, h, 0);
      const flag = new THREE.ExtrudeGeometry(new THREE.Shape([[0, 0], [0.17, -0.055], [0, -0.115]].map(([x, y]) => new THREE.Vector2(x, y))), { depth: 0.01, bevelEnabled: false });
      k.add(flag, cloth(color), 0.006, h - 0.015, -0.005);
      return k.merge();
    }),
  );
}

/** Arche de pierre au large de la côte est, avec un fanal : le Bout du monde. */
export function archMesh() {
  return modelMesh(
    once('arche', () => {
      const k = new Kit();
      const rock = fade('#a34d36', '#eba06a', 0, 1);
      for (const s of [-1, 1]) {
        k.add(turned([[0.2, -0.1], [0.17, 0.12], [0.13, 0.4], [0.15, 0.62], [0, 0.66]], 12, (a) => [1 + Math.sin(a * 3 + s) * 0.13, 0]), rock, s * 0.36, 0, 0);
        for (const [dx, dz, r] of [[0.16, 0.12, 0.08], [-0.05, 0.19, 0.06]]) k.add(new THREE.DodecahedronGeometry(r, 0), '#b85a3b', s * 0.36 + dx * s, 0, dz, r * 40);
      }
      k.add(new THREE.TorusGeometry(0.36, 0.135, 8, 18, Math.PI).scale(1, 0.72, 1), rock, 0, 0.58, 0);
      k.add(new THREE.CylinderGeometry(0.03, 0.04, 0.03, 10), '#4d5560', 0, 0.97, 0);
      k.glow(new THREE.SphereGeometry(0.036, 12, 8), GLOW, 0, 1.02, 0);
      k.add(new THREE.ConeGeometry(0.045, 0.04, 10), '#4d5560', 0, 1.07, 0);
      return k.merge();
    }),
    false,
  );
}

/** Bouffée de poussière derrière un chariot. */
export const DUST = '#e3c592';

/** Ballots d'herbes sèches qui roulent dans le vent, sur les cases blondes. */
export class Tumbleweeds {
  readonly group = new THREE.Group();
  private runs: { m: THREE.Mesh; x: number; z: number; off: number }[] = [];
  constructor(spots: { x: number; y: number }[]) {
    const geo = once('ballot', () => {
      const k = new Kit();
      for (let i = 0; i < 7; i++) k.add(new THREE.TorusGeometry(0.036 + (i % 3) * 0.004, 0.0035, 4, 12), i % 2 ? '#b98f4e' : '#8f6b38', 0, 0, 0, i * 0.9, i * 1.3, i);
      return k.merge();
    });
    spots.forEach((s, i) => {
      const m = modelMesh(geo, false);
      this.group.add(m);
      this.runs.push({ m, x: s.x, z: s.y, off: i * 0.37 });
    });
  }
  update(t: number) {
    for (const r of this.runs) {
      // Ils traversent le devant de la case, puis attendent la rafale suivante.
      const k = (t * 0.07 + r.off) % 1.6;
      r.m.visible = k < 1;
      if (k >= 1) continue;
      r.m.position.set(r.x - 0.62 + k * 1.24, TOP + 0.055 + Math.abs(Math.sin(k * 17)) * 0.045, r.z + 0.63 + Math.sin(k * 5) * 0.04);
      r.m.rotation.set(0.4, 0, -k * 26);
      r.m.scale.setScalar(Math.min(1, k * 12, (1 - k) * 12));
    }
  }
}
