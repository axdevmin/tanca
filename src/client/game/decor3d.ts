// Le décor des cases, modelé ici : sapins à jupes dentelées, chaumières, moulin, four, montagnes enneigées.
// Chaque modèle est une seule forme, couleurs dans les sommets ; le plateau fusionne ensuite ceux d'une même case.
// Les couleurs restent celles du terrain : seules les constructions des joueurs doivent attirer l'œil.

import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng } from '../../shared/board';
import { box, Kit, shade, soften, type Paint } from './pieces3d';

const TIMBER = '#7a5238';
const STONE = '#a59c8e';
const GLOW = '#ffd977';

/** Dégradé vertical entre deux hauteurs. */
export function fade(low: THREE.ColorRepresentation, high: THREE.ColorRepresentation, y0: number, y1: number): Paint {
  const [a, b] = [new THREE.Color(low), new THREE.Color(high)];
  const c = new THREE.Color();
  return (_x, y) => c.lerpColors(a, b, THREE.MathUtils.clamp((y - y0) / (y1 - y0), 0, 1));
}

/** Forme tournée dont chaque point peut être déplacé selon son angle ; normales adoucies. */
export function turned(profile: [number, number][], segments: number, bend?: (a: number, k: number) => [number, number]) {
  const g = new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), segments);
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const n = profile.length;
  if (bend)
    for (let i = 0; i < p.count; i++) {
      const a = ((Math.floor(i / n) % segments) / segments) * Math.PI * 2;
      const [r, dy] = bend(a, (i % n) / (n - 1));
      p.setXYZ(i, p.getX(i) * r, p.getY(i) + dy, p.getZ(i) * r);
    }
  const m = mergeVertices(g, 1e-4);
  // Sans les triangles écrasés sur l'axe, et retourné si le profil descend.
  const down = profile[0][1] > profile[n - 1][1];
  const src = m.getIndex()!;
  const idx: number[] = [];
  for (let i = 0; i < src.count; i += 3) {
    const [a, b, c] = [src.getX(i), src.getX(i + 1), src.getX(i + 2)];
    if (a !== b && b !== c && a !== c) idx.push(...(down ? [a, c, b] : [a, b, c]));
  }
  m.setIndex(idx);
  m.computeVertexNormals();
  return m;
}

/** Boule de feuillage ou de laine, un peu irrégulière. */
export function puff(r: number, seed: number, detail = r > 0.08 ? 2 : 1) {
  const g = mergeVertices(new THREE.IcosahedronGeometry(r, detail).deleteAttribute('normal').deleteAttribute('uv'));
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const rng = new Rng(seed);
  for (let i = 0; i < p.count; i++) {
    const k = 1 + (rng.next() - 0.5) * 0.16;
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return g;
}

/** Facettes nettes, pour la roche. */
function facet(geo: THREE.BufferGeometry) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  return g;
}

function pine(color: string, tiers: number) {
  const k = new Kit();
  k.add(new THREE.CylinderGeometry(0.02, 0.034, 0.12, 8), '#6b4630', 0, 0.05, 0);
  const shapes = tiers === 2 ? [[0.142, 0.21, 0.05], [0.1, 0.21, 0.19]] : [[0.158, 0.19, 0.06], [0.13, 0.18, 0.17], [0.1, 0.16, 0.275], [0.066, 0.145, 0.37]];
  shapes.forEach(([r, h, y], i) => {
    // Une jupe à sept pointes, qui retombe comme des branches chargées.
    const skirt = turned([[0, h], [r * 0.2, h * 0.76], [r * 0.52, h * 0.38], [r * 0.86, h * 0.1], [r, -0.012], [r * 0.8, 0], [0, h * 0.16]], 14, (a, t) => {
      const w = t > 0.3 && t < 0.95 ? Math.min(1, (t - 0.3) * 2.4) : 0;
      return [1 + Math.cos(a * 7) * 0.1 * w, -Math.cos(a * 7) * 0.014 * w];
    });
    k.add(skirt, fade(shade(color, 0.74), new THREE.Color(color).lerp(new THREE.Color('#b9cf6a'), 0.16 + i * 0.05), -0.01, h * 0.7), 0, y, 0, 0, i * 0.9);
  });
  return k.merge();
}

function broadleaf(color: string) {
  const k = new Kit();
  k.add(turned([[0.04, 0], [0.026, 0.04], [0.021, 0.12], [0, 0.17]], 8), '#6b4630');
  k.add(new THREE.CylinderGeometry(0.009, 0.014, 0.1, 6), '#6b4630', 0.03, 0.12, 0.01, 0, 0, -0.7);
  const leaf = (r: number, seed: number, x: number, y: number, z: number) =>
    k.add(puff(r, seed), fade(shade(color, 0.72), new THREE.Color(color).lerp(new THREE.Color('#fff2a8'), 0.2), -r, r), x, y, z);
  leaf(0.098, 3, 0, 0.215, 0);
  leaf(0.07, 15, 0.082, 0.175, 0.04);
  leaf(0.066, 21, -0.078, 0.18, 0.035);
  leaf(0.066, 8, 0.02, 0.17, -0.075);
  leaf(0.07, 30, -0.02, 0.29, 0.01);
  leaf(0.05, 12, 0.055, 0.262, 0.04);
  return k.merge();
}

function bush() {
  const k = new Kit();
  for (const [r, seed, x, y, z] of [[0.066, 15, 0, 0.05, 0], [0.056, 4, 0.066, 0.036, 0.026], [0.05, 9, -0.06, 0.034, 0.026], [0.04, 11, 0.012, 0.028, 0.062]])
    k.add(puff(r, seed), fade('#56833a', '#88b750', -r, r), x, y, z);
  return k.merge();
}

/** Touffe d'herbe : quelques brins courbés qui s'écartent. */
function tuft() {
  const k = new Kit();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + (i % 2) * 0.4;
    const lean = 0.35 + (i % 3) * 0.16;
    const h = 0.062 + (i % 2) * 0.02;
    k.add(new THREE.ConeGeometry(0.012, h, 4, 1).translate(0, h / 2, 0), fade('#b9b9b9', '#ffffff', 0, h), Math.sin(a) * 0.012, 0, Math.cos(a) * 0.012, Math.cos(a) * lean, 0, -Math.sin(a) * lean);
  }
  return k.merge();
}

function flower() {
  const k = new Kit();
  k.add(new THREE.CylinderGeometry(0.003, 0.003, 0.024, 4), '#5f8f3a', 0, -0.008, 0);
  for (let i = 0; i < 5; i++) k.add(new THREE.IcosahedronGeometry(0.0095, 0), '#ffffff', Math.sin(i * 1.257) * 0.013, 0.006, Math.cos(i * 1.257) * 0.013);
  k.add(new THREE.IcosahedronGeometry(0.0085, 0), '#e9a83a', 0, 0.011, 0);
  return k.merge();
}

/** Trois épis lourds sur leurs tiges, penchés chacun de son côté. */
function wheat() {
  const k = new Kit();
  const ear = turned([[0, -0.042], [0.0215, -0.01], [0.0165, 0.024], [0, 0.05]], 5);
  for (const [a, lean, h] of [[0.4, 0.2, 0.082], [2.4, 0.26, 0.07], [4.5, 0.24, 0.076]]) {
    const [rx, rz] = [Math.cos(a) * lean, -Math.sin(a) * lean];
    const up = new THREE.Vector3(0, h + 0.022, 0).applyEuler(new THREE.Euler(rx, 0, rz));
    k.add(new THREE.CylinderGeometry(0.0045, 0.006, h, 3, 1, true).translate(0, h / 2, 0), '#b9a070', 0, 0, 0, rx, 0, rz);
    k.add(ear, fade('#cfb58f', '#ffffff', -0.03, 0.02), up.x, up.y, up.z, rx * 1.7, a, rz * 1.7);
  }
  return k.merge();
}

function bale() {
  const k = new Kit();
  k.add(new THREE.CapsuleGeometry(0.02, 0.001, 2, 6), '#c08f30', 0, 0, 0);
  k.add(turned([[0, -0.056], [0.05, -0.056], [0.064, -0.044], [0.067, 0], [0.064, 0.044], [0.05, 0.056], [0, 0.056]], 20), '#e0b047');
  for (const y of [-0.024, 0.024]) k.add(new THREE.TorusGeometry(0.0665, 0.004, 5, 20), '#a87a2a', 0, y, 0, Math.PI / 2);
  for (const s of [-1, 1]) for (const r of [0.018, 0.038]) k.add(new THREE.TorusGeometry(r, 0.0035, 4, 16), '#b98a33', 0, s * 0.056, 0, Math.PI / 2);
  return k.merge();
}

function log() {
  const k = new Kit();
  k.add(new THREE.CylinderGeometry(0.026, 0.026, 0.17, 10), '#8a5d3a');
  for (const s of [-1, 1]) {
    k.add(new THREE.CylinderGeometry(0.021, 0.021, 0.004, 10), '#e3bb84', 0, s * 0.086, 0);
    k.add(new THREE.CylinderGeometry(0.009, 0.009, 0.004, 8), '#c4935a', 0, s * 0.088, 0);
  }
  return k.merge();
}

/** Sortie de la cheminée, d'où monte la fumée. */
export const HAMLET_FLUE = [0.052, 0.3, -0.035] as const;

/** Chaumière : toit de paille épais et rond, faîte dans l'axe des x. Volontairement loin des toits à bardeaux des joueurs. */
function hamlet() {
  const k = new Kit();
  const [w, d, h] = [0.18, 0.15, 0.12];
  k.add(box(w + 0.02, 0.03, d + 0.02, 0.01), STONE, 0, 0.012, 0);
  k.add(box(w, h, d, 0.014), '#f3e3c3', 0, h / 2 + 0.01, 0);
  // Coupe du chaume : dessus bombé, égout épais et retroussé.
  const s = new THREE.Shape();
  s.moveTo(-0.102, 0.102);
  s.quadraticCurveTo(-0.116, 0.12, -0.094, 0.138);
  s.quadraticCurveTo(-0.05, 0.176, -0.026, 0.222);
  s.quadraticCurveTo(0, 0.248, 0.026, 0.222);
  s.quadraticCurveTo(0.05, 0.176, 0.094, 0.138);
  s.quadraticCurveTo(0.116, 0.12, 0.102, 0.102);
  s.lineTo(0.06, 0.13);
  s.lineTo(-0.06, 0.13);
  const len = w + 0.05;
  const raw = new THREE.ExtrudeGeometry(s, { depth: len, steps: 14, bevelEnabled: false, curveSegments: 5 });
  raw.deleteAttribute('uv');
  raw.deleteAttribute('normal');
  const thatch = mergeVertices(raw.translate(0, 0, -len / 2).rotateY(Math.PI / 2), 1e-4);
  // Les deux bouts s'arrondissent en croupe.
  const p = thatch.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const e = Math.max(0, (Math.abs(p.getX(i)) - (len / 2 - 0.07)) / 0.07);
    p.setXYZ(i, p.getX(i), 0.115 + (p.getY(i) - 0.115) * (1 - e * e * 0.7), p.getZ(i) * (1 - e * e * 0.16));
  }
  thatch.computeVertexNormals();
  k.add(thatch, fade('#8c6638', '#dcb573', 0.11, 0.215));
  k.add(new THREE.CapsuleGeometry(0.015, len - 0.12, 4, 8), '#9a703f', 0, 0.232, 0, 0, 0, Math.PI / 2);
  // Façade : porte en arc, fenêtre éclairée et volets, colombages.
  const f = d / 2;
  k.add(box(0.044, 0.056, 0.014, 0.004), '#6b4630', -0.036, 0.042, f + 0.002);
  k.add(new THREE.CylinderGeometry(0.022, 0.022, 0.014, 12), '#6b4630', -0.036, 0.07, f + 0.002, Math.PI / 2);
  k.add(box(0.036, 0.034, 0.012, 0.004), GLOW, 0.038, 0.074, f + 0.003);
  for (const x of [0.013, 0.063]) k.add(box(0.012, 0.038, 0.014, 0.003), '#7d9a8c', x, 0.074, f + 0.004);
  for (const x of [-w / 2 + 0.007, w / 2 - 0.007]) k.add(box(0.014, h, 0.012, 0.004), TIMBER, x, h / 2 + 0.01, f + 0.002);
  k.add(box(0.038, 0.13, 0.038, 0.008), STONE, 0.052, 0.215, -0.035);
  k.add(box(0.05, 0.016, 0.05, 0.006), shade(STONE, 0.78), 0.052, 0.283, -0.035);
  return k.merge();
}

/** Petit pont en dos d'âne, dans l'axe des z. */
function bridge() {
  const k = new Kit();
  const arch = (z: number) => 0.022 + Math.cos((z / 0.13) * 1.35) * 0.03;
  for (let i = -4; i <= 4; i++) {
    const z = i * 0.029;
    k.add(box(0.17, 0.014, 0.026, 0.005), i % 2 ? '#a3754d' : '#b98a5e', 0, arch(z), z, (i / 4) * 0.36);
  }
  for (const x of [-0.08, 0.08]) {
    for (const z of [-0.105, 0, 0.105]) k.add(new THREE.CylinderGeometry(0.0085, 0.01, 0.07, 7), TIMBER, x, arch(z) + 0.022, z);
    const rail = new THREE.CatmullRomCurve3([-0.125, -0.06, 0, 0.06, 0.125].map((z) => new THREE.Vector3(x, arch(z) + 0.052, z)));
    k.add(new THREE.TubeGeometry(rail, 10, 0.0075, 6), '#8a5f3e');
  }
  return k.merge();
}

function sheep() {
  const k = new Kit();
  const wool = (r: number, seed: number, x: number, y: number, z: number) => k.add(puff(r, seed, 1), fade('#e3d6c4', '#fffdf6', -r, r * 0.5), x, y, z);
  wool(0.062, 5, 0, 0.092, 0);
  wool(0.05, 6, 0.045, 0.1, 0.012);
  wool(0.052, 7, -0.048, 0.092, 0.01);
  wool(0.046, 8, 0.004, 0.112, -0.03);
  wool(0.046, 9, -0.01, 0.112, 0.032);
  wool(0.026, 10, 0.092, 0.137, 0);
  wool(0.02, 11, -0.1, 0.1, 0);
  const skin = '#5d4a44';
  k.add(new THREE.CapsuleGeometry(0.0245, 0.026, 2, 8), skin, 0.112, 0.108, 0, 0, 0, 0.75);
  for (const s of [-1, 1]) {
    k.add(new THREE.CapsuleGeometry(0.0085, 0.02, 1, 5), skin, 0.098, 0.124, s * 0.032, s * 1.25);
    k.add(new THREE.IcosahedronGeometry(0.0055, 0), '#fff6e4', 0.124, 0.12, s * 0.018);
    for (const x of [-0.045, 0.045]) k.add(new THREE.CylinderGeometry(0.0095, 0.008, 0.055, 5, 1, true), skin, x, 0.028, s * 0.03);
  }
  return k.merge();
}

function mill() {
  const k = new Kit();
  k.add(turned([[0.118, 0], [0.114, 0.03], [0.1, 0.045], [0, 0.045]], 18), STONE);
  k.add(turned([[0.1, 0.04], [0.086, 0.12], [0.073, 0.21], [0.068, 0.275], [0, 0.275]], 18), fade('#e9d8b8', '#fdf3e0', 0.04, 0.24));
  // Galerie de bois, puis bonnet en cloche à trois rangs.
  k.add(turned([[0.07, 0.258], [0.09, 0.27], [0.09, 0.284], [0, 0.284]], 18), TIMBER);
  const roof = '#c75a43';
  for (const [b, t, y, h, c] of [[0.099, 0.074, 0.28, 0.042, 1], [0.08, 0.05, 0.315, 0.045, 0.86], [0.056, 0.02, 0.352, 0.048, 1]])
    k.add(turned([[b * 0.8, 0], [b, 0.002], [b * 0.985, 0.01], [t, h], [0, h + 0.004]], 18), shade(roof, c), 0, y, 0);
  k.add(new THREE.SphereGeometry(0.013, 10, 8), '#f2c14e', 0, 0.41, 0);
  k.add(box(0.044, 0.056, 0.02, 0.004), '#7d5537', 0, 0.066, 0.094, -0.12);
  k.add(new THREE.CylinderGeometry(0.022, 0.022, 0.02, 12), '#7d5537', 0, 0.093, 0.091, Math.PI / 2 - 0.12);
  k.add(box(0.026, 0.032, 0.014, 0.004), GLOW, 0.03, 0.17, 0.073, -0.1, 0.38);
  return k.merge();
}

/** Moyeu des ailes, sur la façade du moulin. */
export const MILL_HUB = [0, 0.262, 0.112] as const;

/** Ailes, centrées sur leur moyeu pour pouvoir tourner : une perche, une voile crème tendue sur des lattes. */
function millSails() {
  const k = new Kit();
  const hub = [0, 0, 0] as const;
  k.add(new THREE.CylinderGeometry(0.014, 0.014, 0.06, 10), '#5e3f2a', hub[0], hub[1], hub[2] - 0.016, Math.PI / 2);
  k.add(new THREE.SphereGeometry(0.018, 10, 8), '#5e3f2a', ...hub);
  for (let i = 0; i < 4; i++) {
    const a = 0.5 + (i * Math.PI) / 2;
    const at = (u: number, v: number): [number, number, number] => [hub[0] + Math.cos(a) * u - Math.sin(a) * v, hub[1] + Math.sin(a) * u + Math.cos(a) * v, hub[2]];
    k.add(box(0.19, 0.011, 0.011, 0.004), TIMBER, ...at(0.1, 0), 0, 0, a);
    k.add(box(0.13, 0.042, 0.005, 0.002), '#fff3d9', ...at(0.122, 0.024), 0.16, 0, a);
    for (const u of [0.064, 0.108, 0.152, 0.184]) k.add(box(0.006, 0.05, 0.011, 0.002), '#9a7048', ...at(u, 0.022), 0, 0, a);
  }
  return k.merge();
}

/** Four à briques en ruche : assises alternées, gueule en arc et braises. */
function kiln() {
  const k = new Kit();
  const rows = 7;
  const R = (t: number) => 0.122 * Math.sqrt(1 - Math.pow(t * 0.93, 2.3));
  const h = 0.215;
  for (let i = 0; i < rows; i++) {
    const [a, b] = [i / rows, (i + 1) / rows];
    k.add(turned([[R(a) * 0.97, a * h], [R(a) + 0.003, a * h + 0.005], [R(b) + 0.003, b * h - 0.003], [R(b) * 0.96, b * h], [0, b * h]], 18), i % 2 ? '#cf835f' : '#dd9a75');
  }
  k.add(turned([[0.036, 0.2], [0.032, 0.265], [0.04, 0.268], [0.04, 0.284], [0.024, 0.284], [0.02, 0.262], [0, 0.262]], 14), '#a9603f');
  const arch = (w: number, y: number, z: number, c: string) => {
    k.add(box(w, y, 0.04, 0.004), c, 0, y / 2, z);
    k.add(new THREE.CylinderGeometry(w / 2, w / 2, 0.04, 16), c, 0, y, z, Math.PI / 2);
  };
  arch(0.098, 0.052, 0.108, '#a9603f');
  arch(0.064, 0.05, 0.114, '#4a2a20');
  arch(0.04, 0.022, 0.118, '#ff9a3c');
  return k.merge();
}

/** Carrière : trois paliers irréguliers, strates claires et sombres. */
function quarry() {
  const k = new Kit();
  const step = (r: number, h: number, seed: number, c: string, x: number, y: number, z: number) => {
    const wob = (a: number) => 1 + Math.sin(a * 3 + seed) * 0.075 + Math.sin(a * 5 + seed * 2.3) * 0.045;
    const g = turned([[r * 1.08, 0], [r * 1.05, h * 0.3], [r * 0.99, h * 0.36], [r, h * 0.66], [r * 0.95, h * 0.72], [r * 0.94, h * 0.93], [r * 0.87, h], [0, h]], 24, (a) => [wob(a), 0]);
    const [dark, base, light] = [shade(c, 0.78), new THREE.Color(c), new THREE.Color(c).lerp(new THREE.Color('#ffd9b0'), 0.32)];
    k.add(g, (_x, py) => (py > h * 0.9 ? light : py > h * 0.68 ? base : py > h * 0.33 ? dark : base), x, y, z);
  };
  step(0.27, 0.105, 1, '#cb7850', 0, 0, 0);
  step(0.185, 0.095, 2.6, '#d98a5e', -0.035, 0.1, -0.035);
  step(0.1, 0.085, 4.1, '#e59d70', -0.055, 0.19, -0.055);
  // Blocs tombés au pied du front de taille.
  for (const [x, y, z, s, a] of [[0.13, 0.12, 0.1, 0.05, 0.4], [0.19, 0.115, 0.04, 0.036, 1.1], [0.05, 0.212, 0.03, 0.036, 0.8]]) k.add(box(s * 1.2, s, s, 0.008), '#e9a67c', x, y, z, 0, a);
  return k.merge();
}

/** Six briques en pyramide, chacune d'une cuisson un peu différente. */
function bricks() {
  const k = new Kit();
  const tint = ['#c4683f', '#d0744a', '#b85c36', '#d9805a', '#cb6e45', '#dd8a62'];
  let c = 0;
  [3, 2, 1].forEach((n, level) => {
    for (let i = 0; i < n; i++) k.add(box(0.058, 0.035, 0.1, 0.008), tint[c++], (i - (n - 1) / 2) * 0.062, 0.02 + level * 0.037, Math.sin(c * 2.1) * 0.006, 0, Math.sin(c * 3.7) * 0.07);
  });
  return k.merge();
}

/** Montagne à arêtes : la neige coule dans les creux au lieu de former un chapeau. */
function peak(seed: number) {
  const k = new Kit();
  const crest = (R: number, H: number, s: number) => {
    const rng = new Rng(s);
    const seg = 14;
    const ridge = Array.from({ length: seg }, (_, i) => (i % 2 ? 0.9 : 1.08) + (rng.next() - 0.5) * 0.14);
    const rings: [number, number][] = [[0, 1], [0.1, 0.9], [0.23, 0.74], [0.38, 0.56], [0.56, 0.36], [0.78, 0.16], [1, 0]];
    const g = turned(rings.map(([r, y]) => [r * R, y * H]), seg, (a, t) => {
      const i = Math.round((a / (Math.PI * 2)) * seg) % seg;
      return [t === 0 ? 1 : ridge[i] * (0.94 + rng.next() * 0.12), t === 0 || t === 1 ? 0 : (rng.next() - 0.5) * 0.045 * H];
    });
    const f = facet(g);
    // Une couleur par facette : neige, roche claire ou roche sombre.
    const p = f.getAttribute('position');
    const colors: THREE.Color[] = [];
    const [snow, lit, dark, foot] = ['#fffaf0', '#a3a8b0', '#8b919b', '#8f8c84'].map((c) => new THREE.Color(c));
    for (let i = 0; i < p.count; i += 3) {
      const y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3 / H;
      const c = y > 0.5 + (rng.next() - 0.5) * 0.14 ? snow : y < 0.14 ? foot : rng.next() < 0.5 ? lit : dark;
      colors.push(c, c, c);
    }
    let i = 0;
    return { f, paint: (() => colors[i++]) as Paint };
  };
  const main = crest(0.33, 0.67, seed);
  k.add(main.f, main.paint);
  const side = crest(0.2, 0.36, seed + 5);
  k.add(side.f, side.paint, 0.2, 0, 0.09);
  return k.merge();
}

function rock() {
  const g = puff(0.07, 11, 1);
  return new Kit().add(facet(g), fade('#c4c4c4', '#ffffff', -0.03, 0.05)).merge();
}

/** Tente de toile tendue, entrée relevée, face au joueur. */
function tent() {
  const k = new Kit();
  const cloth = turned([[0, 0.2], [0.018, 0.176], [0.05, 0.112], [0.1, 0.04], [0.13, 0]], 16, (a, t) => [1 + Math.cos(a * 8) * 0.06 * t, 0]);
  const [light, dark] = [new THREE.Color('#efdcb4'), new THREE.Color('#cf9a6a')];
  k.add(cloth, (x, _y, z) => (Math.floor(((Math.atan2(x, z) + Math.PI * 2 + 0.2) / (Math.PI * 2)) * 8) % 2 ? light : dark));
  const flap = new THREE.Shape([new THREE.Vector2(-0.04, 0), new THREE.Vector2(0.04, 0), new THREE.Vector2(0, 0.1)]);
  k.add(new THREE.ExtrudeGeometry(flap, { depth: 0.012, bevelEnabled: false }), '#5b3f2d', 0, 0, 0.122, -0.52);
  k.add(new THREE.CylinderGeometry(0.005, 0.005, 0.07, 6), TIMBER, 0, 0.215, 0);
  k.add(box(0.045, 0.024, 0.005, 0.002), '#cf8a3a', 0.024, 0.236, 0);
  return k.merge();
}

/** Pépite : un éclat d'or à facettes. */
function nugget() {
  const g = facet(puff(0.04, 23, 0));
  return new Kit().add(g, fade('#d18f1c', '#ffe27a', -0.025, 0.035)).merge();
}

/** Rivière d'or : elle jaillit d'un rocher veiné, contourne le jeton et s'étale en bassin devant lui. */
function goldRiver() {
  const k = new Kit();
  const path = new THREE.CatmullRomCurve3([[-0.3, -0.4], [-0.45, -0.24], [-0.56, -0.02], [-0.47, 0.24], [-0.27, 0.42], [-0.02, 0.5], [0.2, 0.53]].map(([x, z]) => new THREE.Vector3(x, 0, z)));
  // Demi-largeur du lit, de la source au bassin.
  const half = (t: number) => 0.048 + Math.sin(t * 15) * 0.007 + t * 0.012 + Math.exp(-(((t - 0.93) / 0.075) ** 2)) * 0.07;
  const bed = (extra: number, y: number, t0 = 0, t1 = 1, shift = 0) => {
    const [left, right]: THREE.Vector2[][] = [[], []];
    const n = Math.max(6, Math.round(44 * (t1 - t0)));
    for (let i = 0; i <= n; i++) {
      const t = t0 + ((t1 - t0) * i) / n;
      const c = path.getPoint(t);
      const d = path.getTangent(t);
      // Les reflets s'effilent à leurs deux bouts.
      const w = shift || t1 - t0 < 1 ? extra * Math.sin((Math.PI * i) / n) : half(t) + extra;
      const o = shift * half(t);
      left.push(new THREE.Vector2(c.x - d.z * (o + w), -(c.z + d.x * (o + w))));
      right.push(new THREE.Vector2(c.x - d.z * (o - w), -(c.z + d.x * (o - w))));
    }
    // Bout du bassin arrondi.
    const end = path.getPoint(t1);
    const round = t1 === 1 && t0 === 0 ? Array.from({ length: 9 }, (_, i) => new THREE.Vector2(end.x + Math.sin(((i + 1) / 10) * Math.PI) * (half(1) + extra) * 0.8, -(end.z + Math.cos(((i + 1) / 10) * Math.PI) * (half(1) + extra)))) : [];
    return new THREE.ExtrudeGeometry(new THREE.Shape([...left, ...round, ...right.reverse()]), { depth: y, bevelEnabled: false }).rotateX(-Math.PI / 2);
  };
  k.add(bed(0.036, 0.007), '#dcc68c');
  k.add(bed(0.012, 0.011), '#b9812f');
  k.add(bed(0, 0.014), '#f2b42c');
  for (const [a, b, o] of [[0.1, 0.26, 0.35], [0.2, 0.4, -0.4], [0.36, 0.55, 0.3], [0.5, 0.7, -0.35], [0.66, 0.84, 0.35], [0.84, 0.97, -0.45], [0.86, 0.98, 0.4]]) k.add(bed(0.009, 0.0165, a, b, o), '#fff0a6');

  // Le rocher de la source, en deux gradins, et ses veines.
  const crag = (r: number, h: number, seed: number, c: string, x: number, y: number, z: number) => {
    const g = facet(turned([[r * 1.1, 0], [r * 1.02, h * 0.45], [r * 0.86, h * 0.92], [r * 0.5, h], [0, h * 1.04]], 11, (a) => [1 + Math.sin(a * 3 + seed) * 0.13 + Math.sin(a * 5 + seed * 2) * 0.07, 0]));
    k.add(g, fade(shade(c, 0.8), new THREE.Color(c).lerp(new THREE.Color('#fff3dc'), 0.3), 0, h), x, y, z);
  };
  crag(0.2, 0.16, 1.2, '#9c8f84', -0.3, 0, -0.56);
  crag(0.13, 0.15, 3.1, '#a89b8f', -0.34, 0.14, -0.6);
  crag(0.11, 0.12, 5.2, '#93877d', -0.08, 0, -0.62);
  // La cascade : elle saute les gradins et tombe dans le lit.
  const fall = new THREE.CatmullRomCurve3([[0.272, -0.565], [0.235, -0.475], [0.165, -0.42], [0.075, -0.365], [0.012, -0.345]].map(([y, z]) => new THREE.Vector3(-0.32, y, z)));
  // Une nappe large et pleine, avec deux filets plus clairs.
  k.add(new THREE.TubeGeometry(fall, 16, 0.024, 10).translate(0.32, 0, 0).scale(2.1, 1, 1).translate(-0.32, 0, 0), fade('#eda826', '#f9c640', 0.02, 0.27));
  for (const dx of [-0.022, 0.017]) k.add(new THREE.TubeGeometry(fall, 16, 0.008, 6).translate(dx, 0.014, 0.012), '#fff0a6');
  for (const [x, z, r] of [[-0.37, -0.33, 0.026], [-0.31, -0.31, 0.03], [-0.26, -0.34, 0.022]]) k.add(new THREE.SphereGeometry(r, 9, 6), '#fff3bd', x, 0.016, z);
  const chip = facet(puff(0.028, 5, 0));
  for (const [x, y, z, s] of [[-0.16, 0.1, -0.44, 1], [-0.47, 0.09, -0.46, 1.1], [-0.42, 0.22, -0.5, 0.9], [-0.06, 0.09, -0.53, 1], [-0.24, 0.23, -0.51, 0.8]]) k.add(chip.clone().scale(s, s, s), '#ffce45', x, y, z);
  return k.merge();
}

/** Brouette de chercheur d'or, chargée à ras bord. */
function barrow() {
  const k = new Kit();
  k.add(box(0.15, 0.012, 0.11, 0.004), '#8f6440', 0, 0.062, 0);
  for (const z of [-0.056, 0.056]) {
    k.add(box(0.165, 0.055, 0.011, 0.004), '#a97a4e', 0, 0.088, z);
    k.add(box(0.27, 0.013, 0.013, 0.004), TIMBER, -0.045, 0.054, z);
    k.add(box(0.013, 0.055, 0.013, 0.003), TIMBER, -0.06, 0.027, z);
  }
  for (const x of [-0.077, 0.077]) k.add(box(0.011, 0.055, 0.11, 0.004), '#b98a5e', x, 0.088, 0);
  k.add(new THREE.CylinderGeometry(0.04, 0.04, 0.018, 14), '#5f4330', 0.115, 0.04, 0, Math.PI / 2);
  k.add(new THREE.CylinderGeometry(0.014, 0.014, 0.026, 8), '#c9a06c', 0.115, 0.04, 0, Math.PI / 2);
  const lump = facet(puff(0.034, 8, 0));
  for (const [x, y, z, s] of [[-0.042, 0.112, -0.02, 1], [0.03, 0.112, 0.022, 1.05], [0.036, 0.11, -0.028, 0.9], [-0.036, 0.11, 0.03, 0.9], [0, 0.138, 0, 1.1]]) k.add(lump.clone().scale(s, s, s), fade('#dd9c22', '#ffe27a', -0.02, 0.03), x, y, z, 0, x * 40);
  return k.merge();
}

const cache = new Map<string, THREE.BufferGeometry>();
const MODELS = { tuft, flower, wheat, bale, log, hamlet, bridge, sheep, mill, millSails, kiln, quarry, bricks, rock, tent, goldRiver, nugget, barrow, bush };

const once = (key: string, build: () => THREE.BufferGeometry) => {
  let g = cache.get(key);
  if (!g) cache.set(key, (g = soften(build())));
  return g;
};

/** Modèle de décor posé sur l'origine. Partagé : ne pas le modifier. */
export const decor = (name: keyof typeof MODELS) => once(name, MODELS[name]);
export const pineTree = (color: string, tiers = 4) => once(`pine${color}${tiers}`, () => pine(color, tiers));
export const leafTree = (color: string) => once(`leaf${color}`, () => broadleaf(color));
export const mountain = (variant: number) => once(`peak${variant}`, () => peak(40 + variant * 7));
