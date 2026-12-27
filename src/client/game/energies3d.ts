// Énergies : centrales, vieille usine et phare, modelés avec les mêmes outils que le reste du plateau.

import * as THREE from 'three';
import { fade, turned } from './decor3d';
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
/** Bandes de couleur : le blanc se fond dans l'acier, on l'assombrit un peu. */
const band = (color: string) => (lightness(color) > 0.6 ? '#cfc6b2' : color);

/** Haut de la cheminée, d'où part la fumée. */
export const COAL_FLUE = [0.075, 0.44, -0.03] as const;

function coal(color: string) {
  const k = new Kit();
  k.add(box(0.31, 0.03, 0.24, 0.01), STONE, 0, 0.015, 0);
  k.add(box(0.17, 0.13, 0.18, 0.012), BRICK, -0.055, 0.09, 0);
  // Toit en dents de scie, à la couleur du joueur.
  const tooth = new THREE.ExtrudeGeometry(new THREE.Shape([[0, 0], [0.062, 0], [0, 0.055]].map(([x, y]) => new THREE.Vector2(x, y))), { depth: 0.2, bevelEnabled: false });
  for (const x of [-0.15, -0.087, -0.024]) k.add(tooth, x < -0.1 ? color : shade(color, 0.86), x, 0.152, -0.1);
  k.add(turned([[0.042, 0], [0.034, 0.16], [0.028, 0.4], [0.033, 0.405], [0.033, 0.425], [0.02, 0.425]], 14), fade(shade(BRICK, 0.75), BRICK, 0, 0.3), COAL_FLUE[0], 0.03, COAL_FLUE[2]);
  for (const y of [0.3, 0.37]) k.add(new THREE.CylinderGeometry(0.0335, 0.0345, 0.03, 14), band(color), COAL_FLUE[0], 0.03 + y, COAL_FLUE[2]);
  // Bouche du four, et le tas de charbon devant.
  k.add(box(0.05, 0.055, 0.02, 0.008), '#3c2f2b', -0.055, 0.06, 0.09);
  k.add(box(0.034, 0.034, 0.024, 0.006), GLOW, -0.055, 0.054, 0.091);
  for (const [x, z, r] of [[0.08, 0.075, 0.034], [0.115, 0.05, 0.027], [0.05, 0.09, 0.022], [0.092, 0.098, 0.02]]) k.add(new THREE.IcosahedronGeometry(r, 0), r > 0.03 ? '#2f2c31' : '#45414a', x, 0.032, z, x * 9, z * 7);
  return k.merge();
}

const HUB = 0.5;
function mast(color: string) {
  const k = new Kit();
  k.add(new THREE.CylinderGeometry(0.062, 0.075, 0.03, 14), STONE, 0, 0.015, 0);
  k.add(turned([[0.032, 0], [0.023, 0.2], [0.016, HUB - 0.03]], 12), STEEL, 0, 0.02, 0);
  for (const y of [0.09, 0.15]) k.add(new THREE.CylinderGeometry(0.0315 - y * 0.03, 0.033 - y * 0.03, 0.035, 12), band(color), 0, y, 0);
  k.add(box(0.05, 0.046, 0.11, 0.018), band(color), 0, HUB, -0.012);
  return k.merge();
}
function rotor(color: string) {
  const k = new Kit();
  k.add(new THREE.SphereGeometry(0.023, 12, 8), band(color), 0, 0, 0.008);
  const blade = new THREE.ExtrudeGeometry(new THREE.Shape([[-0.012, 0.012], [0.017, 0.035], [0.012, 0.2], [0.001, 0.25], [-0.008, 0.2]].map(([x, y]) => new THREE.Vector2(x, y))), { depth: 0.008, bevelEnabled: false });
  const tip = new THREE.ExtrudeGeometry(new THREE.Shape([[-0.0085, 0.196], [0.0125, 0.196], [0.0015, 0.252]].map(([x, y]) => new THREE.Vector2(x, y))), { depth: 0.011, bevelEnabled: false });
  for (let i = 0; i < 3; i++) {
    k.add(blade, STEEL, 0, 0, 0, 0, 0, (i * Math.PI * 2) / 3);
    k.add(tip, band(color), 0, 0, -0.0015, 0, 0, (i * Math.PI * 2) / 3);
  }
  return k.merge();
}

function panels(color: string) {
  const k = new Kit();
  k.add(box(0.36, 0.022, 0.27, 0.01), '#9fb375', 0, 0.011, 0);
  for (const z of [-0.075, 0.062]) {
    for (const x of [-0.12, 0.12]) k.add(new THREE.CylinderGeometry(0.008, 0.008, 0.1, 6), '#8a8f94', x, 0.06, z - 0.03);
    k.add(box(0.335, 0.016, 0.125, 0.005), band(color), 0, 0.09, z, 0.62);
    for (let i = 0; i < 4; i++) k.add(box(0.07, 0.006, 0.103, 0.002), i % 2 ? '#24518f' : '#2f66ab', -0.117 + i * 0.078, 0.0985, z + 0.0068, 0.62);
  }
  return k.merge();
}

export function coalMesh(color: string) {
  return modelMesh(once(`coal${color}`, () => coal(color)));
}
/** Vent près de la mer, soleil dans les terres : même règle, deux images. */
export function cleanMesh(color: string, wind: boolean) {
  if (!wind) return modelMesh(once(`sun${color}`, () => panels(color)));
  const g = new THREE.Group();
  const blades = modelMesh(once(`rotor${color}`, () => rotor(color)));
  blades.position.set(0, HUB, 0.05);
  g.add(modelMesh(once(`mast${color}`, () => mast(color))), blades);
  g.userData.rotor = blades;
  return g;
}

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
