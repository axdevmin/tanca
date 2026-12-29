// Le royaume de Cités et Remparts : une île ceinte d'une muraille, des routes pavées et des quais de pierre.

import * as THREE from 'three';
import type { Board } from '../../shared/types';
import { Kit, lightness, modelMesh, shade } from './pieces3d';

const STONE = '#b3aeb0';
const DARK = '#86818a';
const PALE = '#d5d0cc';
const FLAG = '#c2b39c';
/** Bannières du royaume : ocre et crème, jamais la couleur d'un joueur. */
const CLOTH = '#d9a04a';
const CLOTH2 = '#f4e6c6';
const IRON = '#4a4a52';

const made = new Map<string, THREE.BufferGeometry>();
const once = (key: string, make: () => THREE.BufferGeometry) => {
  let g = made.get(key);
  if (!g) made.set(key, (g = make()));
  return g;
};

/** Suite de tons qui se répète sans se voir : tous les joueurs ont les mêmes pierres. */
const TONES = [1, 0.9, 1.05, 0.95, 0.86, 1.02, 0.92];

/** Pierre taillée, arêtes du dessus rabattues : six fois moins de triangles qu'une boîte arrondie, et on ne voit que ce côté-là. */
function hewn(w: number, h: number, d: number, b = 0.007) {
  const [x, y, z] = [w / 2, h / 2, d / 2];
  const ring = (i: number, up: number): [number, number, number][] => [[-x + i, up, z - i], [x - i, up, z - i], [x - i, up, -z + i], [-x + i, up, -z + i]];
  const [low, mid, top] = [ring(0, -y), ring(0, y - b), ring(b, y)];
  const p: number[] = [];
  const face = (a: number[], c: number[], e: number[], f: number[]) => p.push(...a, ...c, ...e, ...a, ...e, ...f);
  for (let i = 0; i < 4; i++) {
    const n = (i + 1) % 4;
    face(low[i], low[n], mid[n], mid[i]);
    face(mid[i], mid[n], top[n], top[i]);
  }
  face(top[0], top[1], top[2], top[3]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3));
  g.computeVertexNormals();
  return g;
}

/** Route pavée à la couleur du joueur, entre deux bordures de pierre. */
export const cobbleMesh = (color: string, length: number) =>
  modelMesh(
    once(`pave${color}${length.toFixed(3)}`, () => {
      const k = new Kit();
      const pale = lightness(color) > 0.6;
      k.add(new THREE.BoxGeometry(length - 0.02, 0.05, 0.15), pale ? '#8d8376' : shade(color, 0.5), 0, -0.012, 0);
      const n = Math.max(3, Math.round(length / 0.082));
      const step = length / n;
      // Trois pavés de front, décalés d'un rang à l'autre.
      for (let i = 0; i < n; i++)
        for (let j = 0; j < 3; j++) {
          const wide = (i + j) % 2 ? 0.05 : 0.041;
          k.add(hewn(step * 0.88, 0.036, wide), shade(color, TONES[(i * 3 + j * 2) % 7]), (i + 0.5) * step - length / 2, 0.024 + ((i + j) % 3) * 0.002, (j - 1) * 0.046);
        }
      const m = Math.max(2, Math.round(length / 0.15));
      for (const z of [-0.086, 0.086])
        for (let i = 0; i < m; i++) k.add(hewn((length / m) * 0.94, 0.062, 0.026), pale ? (i % 2 ? '#8d8376' : '#9b9183') : i % 2 ? '#cbc2b2' : '#ddd4c3', (i + 0.5) * (length / m) - length / 2, 0.01, z);
      return k.merge();
    }),
  );

/** Jetée de pierre, à la place des pontons de bois. */
export const jettyMesh = (length: number) =>
  modelMesh(
    once(`jetee${length.toFixed(2)}`, () => {
      const k = new Kit();
      k.add(new THREE.BoxGeometry(length, 0.12, 0.11), DARK, 0, -0.055, 0);
      const n = Math.max(2, Math.round(length / 0.085));
      for (let i = 0; i < n; i++) k.add(hewn((length / n) * 0.93, 0.024, 0.128, 0.005), shade(STONE, TONES[(i * 5) % 7]), (i + 0.5) * (length / n) - length / 2, 0.012, 0);
      return k.merge();
    }),
    false,
  );

/** Distance de la muraille au bord des cases : au-delà des routes, et sous le niveau des terres. */
const OUT = 0.15;
const WALK = 0.2;

const MASONRY = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });

/**
 * La muraille : un chemin de ronde tout autour de l'île, une tour à chaque pointe, un feu sur une tour de
 * chaque côté, et un passage ouvert devant les ports. Un seul dessin ; `fires` : où brûlent les feux.
 */
export function rampartsOf(board: Board, snow: boolean) {
  const k = new Kit();
  const fires: [number, number, number][] = [];
  const land = (tiles: number[]) => tiles.filter((t) => board.tiles[t].terrain !== 'sea');
  const shore = board.edges.filter((e) => land(e.tiles).length === 1);
  const open = new Set(board.ports.map((p) => p.edge));
  const out = (id: number, d: number) => {
    const v = board.vertices[id];
    const near = land(v.tiles);
    const [mx, mz] = [near.reduce((s, t) => s + board.tiles[t].x, 0) / near.length, near.reduce((s, t) => s + board.tiles[t].y, 0) / near.length];
    const l = Math.hypot(v.x - mx, v.y - mz);
    const k = (d * 1.1547) / l;
    return { x: v.x + (v.x - mx) * k, z: v.y + (v.y - mz) * k, a: Math.atan2(v.x - mx, v.y - mz) };
  };
  const seen = new Map<number, number>();
  shore.forEach((e, i) => {
    for (const v of [e.a, e.b]) seen.set(v, (seen.get(v) ?? 0) + (open.has(e.id) ? 1 : 0));
    const [a, b] = [out(e.a, OUT), out(e.b, OUT)];
    const [va, vb] = [board.vertices[e.a], board.vertices[e.b]];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const ry = -Math.atan2(b.z - a.z, b.x - a.x);
    const [mx, mz] = [(a.x + b.x) / 2, (a.z + b.z) / 2];
    const [ex, ez] = [(va.x + vb.x) / 2, (va.y + vb.y) / 2];
    const l = Math.hypot(mx - ex, mz - ez);
    const [nx, nz] = [(mx - ex) / l, (mz - ez) / l];
    // Le chemin dallé, entre la terre et le parapet ; devant un port, il descend jusqu'au quai.
    const gate = open.has(e.id);
    const y = gate ? 0.075 : WALK;
    const w = OUT + 0.1;
    const flags = 7;
    for (let f = 0; f < flags; f++) {
      const u = ((f + 0.5) / flags - 0.5) * (len + 0.02);
      const d = OUT - w / 2;
      k.add(new THREE.BoxGeometry(len / flags - 0.006, 0.24, w), shade(FLAG, TONES[(f * 3 + i) % 7]), ex + nx * d + Math.cos(ry) * u, y - 0.12, ez + nz * d - Math.sin(ry) * u, 0, ry);
    }
    if (gate) return;
    // Le mur : pied sombre et mouillé, parement clair, merlons réguliers.
    k.add(new THREE.BoxGeometry(len + 0.03, 0.17, 0.085), shade(DARK, 0.86), mx, 0.02, mz, 0, ry);
    k.add(new THREE.BoxGeometry(len + 0.02, 0.18, 0.066), STONE, mx, 0.17, mz, 0, ry);
    const teeth = Math.round(len / 0.135);
    for (let t = 0; t < teeth; t++) {
      const u = ((t + 0.5) / teeth - 0.5) * len;
      k.add(new THREE.BoxGeometry((len / teeth) * 0.56, 0.05, 0.07), PALE, mx + Math.cos(ry) * u, 0.283, mz - Math.sin(ry) * u, 0, ry);
    }
    for (const [u, h] of [[-0.34, 0.2], [-0.12, 0.13], [0.16, 0.21], [0.36, 0.14]])
      k.add(new THREE.BoxGeometry(0.07, 0.028, 0.008), DARK, mx + Math.cos(ry) * u + nx * 0.034, h, mz - Math.sin(ry) * u + nz * 0.034, 0, ry);
  });
  for (const [id, ports] of seen) {
    const tip = land(board.vertices[id].tiles).length === 1;
    if (!tip && !ports) continue;
    const { x, z, a } = out(id, OUT);
    // Une tour sur trois, au milieu de chaque côté de l'île, porte un feu.
    const lit = tip && shore.filter((e) => e.a === id || e.b === id).every((e) => e.tiles.length && land(board.vertices[e.a === id ? e.b : e.a].tiles).length === 2);
    const r = lit ? 0.105 : tip ? 0.08 : 0.055;
    const top = lit ? 0.42 : tip ? 0.35 : 0.29;
    k.add(new THREE.CylinderGeometry(r * 1.02, r * 1.22, 0.2, 14), shade(DARK, 0.9), x, 0, z);
    k.add(new THREE.CylinderGeometry(r * 0.96, r * 1.02, top - 0.08, 14), STONE, x, 0.08 + (top - 0.08) / 2, z);
    k.add(new THREE.CylinderGeometry(r * 1.2, r * 0.98, 0.04, 14), PALE, x, top, z);
    const teeth = lit ? 7 : tip ? 6 : 0;
    for (let i = 0; i < teeth; i++) {
      const t = a + (i / teeth) * Math.PI * 2;
      k.add(new THREE.BoxGeometry(r * 0.5, 0.044, 0.026), PALE, x + Math.sin(t) * r * 1.04, top + 0.04, z + Math.cos(t) * r * 1.04, 0, t);
    }
    if (tip && !lit) {
      // Une bannière au mât, tournée vers le joueur.
      k.add(new THREE.CylinderGeometry(0.006, 0.006, 0.26, 5), IRON, x, top + 0.13, z);
      for (const [u, c] of [[0.027, CLOTH], [0.073, CLOTH2], [0.119, CLOTH]] as const) k.add(new THREE.BoxGeometry(0.046, 0.075 - u * 0.12, 0.008), c, x + u, top + 0.215 - u * 0.1, z);
    }
    if (!lit) continue;
    k.add(new THREE.CylinderGeometry(0.052, 0.03, 0.05, 10), IRON, x, top + 0.045, z);
    k.add(new THREE.ConeGeometry(0.044, 0.12, 7), '#ff9f43', x, top + 0.125, z);
    k.add(new THREE.ConeGeometry(0.026, 0.085, 6), '#ffe08a', x + 0.006, top + 0.115, z + 0.026);
    fires.push([x, top + 0.12, z]);
  }
  const g = k.merge();
  if (snow) {
    const [n, c] = [g.getAttribute('normal'), g.getAttribute('color')];
    const p = g.getAttribute('position');
    // La neige tient sur le dessus des pierres, pas sur les feux.
    for (let i = 0; i < n.count; i++)
      if (n.getY(i) > 0.8 && p.getY(i) < 0.47 && p.getY(i) > 0.05) c.setXYZ(i, c.getX(i) * 0.25 + 0.68, c.getY(i) * 0.25 + 0.7, c.getZ(i) * 0.25 + 0.75);
  }
  const m = new THREE.Mesh(g, MASONRY);
  m.castShadow = m.receiveShadow = true;
  m.userData.own = true;
  return { mesh: m, fires };
}
