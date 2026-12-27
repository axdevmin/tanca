// Énergies : centrales, vieille usine et phare, modelés avec les mêmes outils que le reste du plateau.

import * as THREE from 'three';
import { fade, turned } from './decor3d';
import { markOf, model, modelsReady } from './models3d';
import { box, Kit, lightness, modelMesh, shade } from './pieces3d';

const STONE = '#a7a59d';
const BRICK = '#a5583f';
const STEEL = '#eef2f1';
const GLOW = '#ffb04a';

const cache = new Map<string, THREE.BufferGeometry>();
const once = (key: string, build: () => THREE.BufferGeometry) => {
  let g = cache.get(key);
  if (!g) cache.set(key, (g = build()));
  return g;
};
const FILE = 'energies';

/** Haut de la cheminée, d'où part la fumée. */
export const coalFlue = () => (modelsReady(FILE) ? markOf(FILE, 'coal', 'flue') : new THREE.Vector3(0.1, 0.5, -0.06));

export const coalMesh = (color: string) => model(FILE, 'coal', color);

/** Panneaux solaires : ils se posent sur le toit de la construction, dans le même repère qu'elle. */
export const roofMesh = (kind: 'settlement' | 'city', color: string) => model(FILE, `${kind}-sun`, color);

export function windMesh(color: string) {
  const g = new THREE.Group();
  const blades = model(FILE, 'rotor', color);
  blades.position.copy(markOf(FILE, 'mast', 'hub'));
  g.add(model(FILE, 'mast', color), blades);
  g.userData.rotor = blades;
  return g;
}

/** Rue de quartier : chaussée à la couleur du joueur, bordures claires, tirets blancs et un lampadaire. */
export const streetMesh = (color: string, length: number) =>
  modelMesh(
    once(`rue${color}${length.toFixed(3)}`, () => {
      const k = new Kit();
      const pale = lightness(color) > 0.6;
      const kerb = pale ? '#8f9aa3' : '#f4efe2';
      k.add(box(length, 0.075, 0.15, 0.02), shade(color, 0.98), 0, 0.008, 0);
      for (const z of [-0.079, 0.079]) k.add(box(length, 0.09, 0.022, 0.008), kerb, 0, 0.012, z);
      const n = Math.max(2, Math.round(length / 0.17));
      for (let i = 0; i < n; i++) k.add(box((length / n) * 0.5, 0.008, 0.02, 0.003), pale ? '#6c7780' : '#fffaf0', (i + 0.5) * (length / n) - length / 2, 0.047, 0);
      // Un lampadaire au milieu, penché sur la chaussée.
      const post = '#4b5660';
      k.add(new THREE.CylinderGeometry(0.007, 0.01, 0.2, 7), post, 0, 0.12, -0.085);
      k.add(box(0.014, 0.012, 0.07, 0.004), post, 0, 0.22, -0.058);
      k.add(new THREE.SphereGeometry(0.017, 8, 6), '#ffe9a3', 0, 0.21, -0.03);
      return k.merge();
    }),
  );

// ───────────────────────── Décor ─────────────────────────

/** La vieille usine : une tour de refroidissement ébréchée, reprise par les herbes. */
export function oldPlant() {
  return once('old', () => {
    const k = new Kit();
    const wall = turned([[0.2, 0], [0.165, 0.12], [0.14, 0.25], [0.145, 0.36], [0.16, 0.43], [0.15, 0.43], [0.125, 0.25], [0.18, 0]], 26, (a, i) => [1, i === 4 || i === 5 ? Math.sin(a * 2 + 0.6) * 0.035 + Math.sin(a * 5) * 0.012 : 0]);
    k.add(wall, fade('#8f8a80', '#cfc8ba', 0, 0.4), -0.42, 0, -0.33);
    for (const [y, r] of [[0.33, 0.1455], [0.27, 0.1425]]) k.add(new THREE.CylinderGeometry(r, r, 0.024, 26, 1, true), '#b5614a', -0.42, y, -0.33);
    k.add(box(0.26, 0.12, 0.17, 0.01), '#a9785f', 0.38, 0.055, -0.45);
    k.add(box(0.28, 0.022, 0.12, 0.006), '#6d6660', 0.38, 0.125, -0.47, 0.1);
    k.add(turned([[0.03, 0], [0.024, 0.26], [0.016, 0.26]], 10), '#8d5a47', 0.53, 0, -0.33);
    for (const x of [0.31, 0.38, 0.45]) k.add(box(0.035, 0.045, 0.01, 0.003), '#4b4c50', x, 0.06, -0.364);
    for (const [x, z, r] of [[-0.15, -0.55, 0.05], [0.62, -0.05, 0.045], [-0.65, 0.08, 0.05], [0.1, 0.62, 0.035], [-0.3, 0.58, 0.04]]) k.add(new THREE.DodecahedronGeometry(r, 0), '#a39a8c', x, r * 0.4, z, r * 40, x * 9);
    return k.merge();
  });
}

export function lighthouseMesh() {
  return modelMesh(
    once('phare', () => {
      const k = new Kit();
      for (const [x, z, r] of [[0, 0, 0.24], [0.19, 0.08, 0.14], [-0.18, 0.09, 0.15], [0.05, 0.2, 0.12], [-0.05, -0.17, 0.15]]) k.add(new THREE.DodecahedronGeometry(r, 1).scale(1, 0.5, 1), fade('#6f7a7c', '#b3b0a4', -0.05, 0.1), x, 0, z, 0, r * 20);
      for (let i = 0; i < 4; i++) k.add(new THREE.CylinderGeometry(0.105 - (i + 1) * 0.011, 0.105 - i * 0.011, 0.125, 18), i % 2 ? '#fbf4e6' : '#cf4a3a', 0, 0.155 + i * 0.125, 0);
      k.add(new THREE.CylinderGeometry(0.085, 0.075, 0.02, 18), '#4d5560', 0, 0.6, 0);
      k.add(new THREE.CylinderGeometry(0.045, 0.045, 0.08, 12), '#ffe79a', 0, 0.65, 0);
      k.add(new THREE.ConeGeometry(0.068, 0.07, 14), '#cf4a3a', 0, 0.725, 0);
      k.add(box(0.05, 0.075, 0.02, 0.01), '#5b4032', 0, 0.135, 0.1);
      return k.merge();
    }),
    false,
  );
}

// ───────────────────────── Images du menu ─────────────────────────

export function boltMesh() {
  const s = new THREE.Shape([[0.05, 0.5], [-0.24, -0.06], [-0.03, -0.06], [-0.09, -0.5], [0.25, 0.1], [0.04, 0.1], [0.19, 0.5]].map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3 }), new THREE.MeshStandardMaterial({ color: '#ffc62e', roughness: 0.45 }));
}
export function smogMesh() {
  const g = new THREE.Group();
  for (const [x, y, z, r, c] of [[-0.3, 0, 0, 0.24, '#8b7f79'], [0.02, 0.12, 0, 0.32, '#a2968e'], [0.34, 0, 0.02, 0.23, '#857973'], [0.05, -0.05, 0.16, 0.24, '#94877f'], [-0.14, -0.06, 0.14, 0.2, '#7d716c']] as const) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 18), new THREE.MeshStandardMaterial({ color: c, roughness: 0.95 }));
    m.position.set(x, y, z);
    g.add(m);
  }
  return g;
}
