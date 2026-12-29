// Le décor des cases, modelé ici : sapins à jupes dentelées, chaumières, moulin, four, montagnes enneigées.
// Chaque modèle est une seule forme, couleurs dans les sommets ; le plateau fusionne ensuite ceux d'une même case.
// Les couleurs restent celles du terrain : seules les constructions des joueurs doivent attirer l'œil.

import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng } from '../../shared/board';
import { box, indexed, Kit, shade, soften, type Paint } from './pieces3d';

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

/**
 * Une seule peau tendue sur un groupe de boules ([x, y, z, rayon]), aux plis fondus : feuillages, laine, nuages.
 * Rien n'est caché dessous, et la lumière y glisse sans coupure.
 */
export function lump(balls: number[][], detail = 3, melt = 0.02) {
  const g = mergeVertices(new THREE.IcosahedronGeometry(1, detail).deleteAttribute('normal').deleteAttribute('uv'), 1e-4);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const mass = balls.reduce((s, b) => s + b[3], 0);
  const mid = [0, 1, 2].map((k) => balls.reduce((s, b) => s + b[k] * b[3], 0) / mass);
  const reach = Math.max(...balls.map(([x, y, z, r]) => Math.hypot(x - mid[0], y - mid[1], z - mid[2]) + r)) * 1.15;
  const out = (dx: number, dy: number, dz: number, t: number) => {
    let s = 0;
    for (const [x, y, z, r] of balls) {
      const [a, b, c] = [mid[0] + dx * t - x, mid[1] + dy * t - y, mid[2] + dz * t - z];
      s += Math.exp((r - Math.sqrt(a * a + b * b + c * c)) / melt);
    }
    return s < 1;
  };
  // Au-delà de cette marge autour de chaque boule, on est dehors à coup sûr : inutile de le calculer.
  const slack = melt * Math.log(balls.length) + 1e-6;
  const enter = (dx: number, dy: number, dz: number) => {
    let far = 0;
    for (const [x, y, z, r] of balls) {
      const [a, b, c] = [x - mid[0], y - mid[1], z - mid[2]];
      const along = a * dx + b * dy + c * dz;
      const h = (r + slack) ** 2 - (a * a + b * b + c * c - along * along);
      if (h > 0) far = Math.max(far, along + Math.sqrt(h));
    }
    return far + 1e-6;
  };
  for (let i = 0; i < p.count; i++) {
    const [dx, dy, dz] = [p.getX(i), p.getY(i), p.getZ(i)];
    // On vient du dehors à grands pas, puis on affine.
    const step = reach / 26;
    let t = reach;
    const near = enter(dx, dy, dz);
    while (t > step && (t > near || out(dx, dy, dz, t))) t -= step;
    let [a, b] = [t, t + step];
    for (let k = 0; k < 7; k++) {
      const m = (a + b) / 2;
      if (out(dx, dy, dz, m)) b = m;
      else a = m;
    }
    p.setXYZ(i, mid[0] + dx * a, mid[1] + dy * a, mid[2] + dz * a);
  }
  g.computeVertexNormals();
  return g;
}

/** Normales tirées vers l'extérieur du volume : la lumière glisse sur l'ensemble au lieu d'accrocher chaque bosse. */
export function pillow(g: THREE.BufferGeometry, amount = 0.5, cx = 0, cy = 0, cz = 0) {
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal') as THREE.BufferAttribute;
  const [a, b] = [new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < p.count; i++) {
    a.set(p.getX(i) - cx, p.getY(i) - cy, p.getZ(i) - cz).normalize();
    b.fromBufferAttribute(n, i).lerp(a, amount).normalize();
    n.setXYZ(i, b.x, b.y, b.z);
  }
  return g;
}

/** Feuillage : sombre dessous, réchauffé dessus, moucheté comme au pinceau sec. */
export function foliage(color: THREE.ColorRepresentation, y0: number, y1: number, warm = '#fff0a0'): Paint {
  const base = new THREE.Color(color);
  const low = base.clone().multiplyScalar(0.58).lerp(new THREE.Color('#2f4a5a'), 0.12);
  const high = base.clone().lerp(new THREE.Color(warm), 0.26);
  return (x, y, z) => {
    const k = THREE.MathUtils.clamp((y - y0) / (y1 - y0), 0, 1);
    const speck = 1 + Math.sin(x * 83 + y * 41) * Math.sin(z * 79 - y * 37) * 0.1;
    return (k < 0.5 ? low.clone().lerp(base, k * 2) : base.clone().lerp(high, k * 2 - 1)).multiplyScalar(speck);
  };
}

/** Facettes nettes, pour la roche. */
function facet(geo: THREE.BufferGeometry) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  return g;
}

/**
 * Relief à facettes sur un socle ovale (demi-axes `rx`, `rz`) : `h` donne la hauteur en chaque point,
 * `paint` la couleur de chaque facette selon sa hauteur et sa pente (1 : à plat).
 */
function relief(rx: number, rz: number, rings: number, seed: number, h: (x: number, z: number) => number, paint: (y: number, flat: number, r: number, x: number, z: number) => THREE.ColorRepresentation, wobble = 0.35) {
  const rng = new Rng(seed);
  const at: THREE.Vector3[] = [];
  const row = (k: number) => (k ? 1 + 3 * k * (k - 1) : 0);
  for (let k = 0; k <= rings; k++)
    for (let i = 0; i < Math.max(1, 6 * k); i++) {
      const a = k ? (i / (6 * k)) * Math.PI * 2 : 0;
      const j = k === rings ? 0 : wobble / rings;
      const [x, z] = [(Math.cos(a) * k) / rings + (rng.next() - 0.5) * j, (Math.sin(a) * k) / rings + (rng.next() - 0.5) * j];
      at.push(new THREE.Vector3(x * rx, k === rings ? -0.03 : h(x * rx, z * rz), z * rz));
    }
  const tris: number[][] = [];
  for (let k = 1; k <= rings; k++)
    for (let s = 0; s < 6; s++)
      for (let i = 0; i < k; i++) {
        const [o, q] = [row(k), row(k - 1)];
        const [a, b] = [o + s * k + i, o + ((s * k + i + 1) % (6 * k))];
        const inner = Math.max(1, 6 * (k - 1));
        const c = q + ((s * (k - 1) + i) % inner);
        tris.push([a, c, b]);
        if (i < k - 1) tris.push([b, c, q + ((s * (k - 1) + i + 1) % inner)]);
      }
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const [u, v, n] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const c = new THREE.Color();
  for (const t of tris) {
    const [a, b, d] = t.map((i) => at[i]);
    n.crossVectors(u.subVectors(b, a), v.subVectors(d, a)).normalize();
    c.set(paint((a.y + b.y + d.y) / 3, n.y, rng.next(), (a.x + b.x + d.x) / 3, (a.z + b.z + d.z) / 3));
    for (const q of [a, b, d]) pos.push(...q.toArray()), nor.push(...n.toArray()), col.push(...c.toArray());
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return indexed(g);
}

/** Sapin dodu : des jupes en cloche dont le bord ondule, la pointe un peu penchée. */
function pine(color: string, tiers: number) {
  const k = new Kit();
  k.add(turned([[0.036, 0], [0.024, 0.03], [0.02, 0.11]], 7), '#6b4735');
  const shapes = tiers === 2 ? [[0.142, 0.2, 0.05, 0], [0.1, 0.2, 0.17, 0.006]] : [[0.165, 0.22, 0.06, 0], [0.13, 0.21, 0.185, 0.005], [0.09, 0.2, 0.31, 0.014]];
  shapes.forEach(([r, h, y, lean], i) => {
    const skirt = turned([[0, h], [r * 0.3, h * 0.74], [r * 0.64, h * 0.4], [r * 0.93, h * 0.1], [r, -0.008], [r * 0.86, -0.012], [0, h * 0.14]], 14, (a, t) => {
      const w = t > 0.3 && t < 0.98 ? Math.min(1, (t - 0.3) * 2.2) : 0;
      return [1 + Math.cos(a * 7) * 0.075 * w, -Math.cos(a * 7) * 0.013 * w];
    });
    k.add(pillow(skirt, 0.42, 0, -r * 0.5, 0), foliage(shade(color, 1 + i * 0.07), -0.02, h * 0.85, '#d8e07a'), lean, y, 0, 0, i * 1.3, -lean * 3);
  });
  return k.merge();
}

/** Arbre rond : une couronne d'un seul tenant, tout en bosses douces. */
function broadleaf(color: string, fruit?: string) {
  const k = new Kit();
  k.add(turned([[0.042, 0], [0.026, 0.035], [0.02, 0.12], [0.012, 0.18]], 8), '#74503c');
  k.add(new THREE.CylinderGeometry(0.008, 0.013, 0.1, 6), '#74503c', 0.03, 0.12, 0.01, 0, 0, -0.7);
  const balls = [[0, 0.235, 0, 0.098], [0.08, 0.2, 0.035, 0.066], [-0.078, 0.205, 0.03, 0.064], [0.015, 0.2, -0.08, 0.064], [-0.01, 0.19, 0.075, 0.056], [-0.025, 0.312, 0.005, 0.066], [0.052, 0.29, 0.03, 0.05]];
  k.add(pillow(lump(balls, 4, 0.012), 0.35, 0, 0.21, 0), foliage(color, 0.13, 0.36));
  if (fruit) for (const [a, y, r] of [[0.4, 0.2, 0.125], [1.5, 0.25, 0.122], [2.6, 0.2, 0.125], [0.95, 0.31, 0.085], [2.1, 0.31, 0.08], [-0.3, 0.27, 0.115]]) k.add(new THREE.IcosahedronGeometry(0.015, 1), fruit, Math.cos(a) * r, y, Math.sin(a) * r);
  return k.merge();
}

/** Cyprès : une flamme sombre et serrée. */
function cypress() {
  const k = new Kit();
  k.add(new THREE.CylinderGeometry(0.012, 0.016, 0.05, 6), '#6b4735', 0, 0.02, 0);
  k.add(pillow(turned([[0, 0.44], [0.022, 0.37], [0.046, 0.25], [0.056, 0.15], [0.046, 0.06], [0, 0.03]], 9, (a, t) => [1 + Math.sin(a * 4 + t * 9) * 0.07, 0]), 0.3, 0, 0.2, 0), foliage('#56803f', 0.03, 0.42, '#c8d66a'));
  return k.merge();
}

/** Palmier : un tronc annelé qui se penche, sept palmes pliées en gouttière et deux noix. */
function palm(seed: number) {
  const rng = new Rng(seed);
  const k = new Kit();
  const h = 0.36 + rng.next() * 0.08;
  const lean = 0.07 + rng.next() * 0.05;
  const at = (t: number) => new THREE.Vector3(lean * t * t * 1.5, h * t, 0);
  const n = 7;
  for (let i = 0; i < n; i++) {
    const [a, b] = [at(i / n), at((i + 1) / n)];
    const r = 0.026 - 0.011 * (i / n);
    k.add(new THREE.CylinderGeometry(r * 1.08, r * 0.86, a.distanceTo(b) + 0.004, 7), i % 2 ? '#a57c54' : '#b78f63', (a.x + b.x) / 2, (a.y + b.y) / 2, 0, 0, 0, -Math.atan2(b.x - a.x, b.y - a.y));
  }
  const top = at(1);
  for (let i = 0; i < 7; i++) {
    const long = 0.2 + rng.next() * 0.035;
    const pos: number[] = [];
    const idx: number[] = [];
    const steps = 5;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const w = 0.043 * Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.12)) * (s === steps ? 0.1 : 1);
      const [x, y] = [long * (t - t * t * 0.12), 0.055 * Math.sin(t * 2.1) - 0.15 * t * t * t];
      pos.push(x, y, 0, x, y - w * 0.55, w, x, y - w * 0.55, -w);
      if (!s) continue;
      const [p, q] = [(s - 1) * 3, s * 3];
      for (const [a, b, c, d] of [[p, p + 1, q, q + 1], [p + 2, p, q + 2, q]]) idx.push(a, b, c, c, b, d, c, b, a, d, b, c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    // Les deux faces portent la même lumière, venue d'en haut.
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, j) => (j % 3 === 1 ? 1 : 0)), 3));
    k.add(g, fade(i % 2 ? '#4f9a4c' : '#3f8a4a', i % 2 ? '#a3cf5c' : '#86c057', -0.1, 0.05), top.x, top.y, top.z, 0, (i / 7) * Math.PI * 2 + rng.next() * 0.3, 0);
  }
  for (const [x, z] of [[0.02, 0.018], [-0.008, 0.026], [0.012, -0.024]]) k.add(new THREE.IcosahedronGeometry(0.019, 1), '#8a5a3c', top.x + x, top.y - 0.012, z);
  return k.merge();
}

function bush() {
  const balls = [[0, 0.05, 0, 0.062], [0.062, 0.034, 0.024, 0.05], [-0.058, 0.032, 0.024, 0.046], [0.012, 0.026, 0.056, 0.036]];
  return new Kit().add(pillow(lump(balls, 3, 0.01), 0.35, 0, 0.03, 0), foliage('#79a94b', 0, 0.11)).merge();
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

/** Fleur des champs : cinq pétales ouverts d'un seul tenant, un cœur doré. */
function flower() {
  const pos = [0, 0.004, 0];
  const idx: number[] = [];
  for (let i = 0; i < 10; i++) {
    const [a, r] = [(i / 10) * Math.PI * 2, i % 2 ? 0.011 : 0.025];
    pos.push(Math.cos(a) * r, i % 2 ? 0.002 : 0.009, Math.sin(a) * r);
    idx.push(0, 1 + ((i + 1) % 10), 1 + i);
  }
  const petals = new THREE.BufferGeometry();
  petals.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  petals.setIndex(idx);
  petals.computeVertexNormals();
  return new Kit()
    .add(petals, '#ffffff')
    .add(new THREE.ConeGeometry(0.0085, 0.009, 5), '#e9a83a', 0, 0.009, 0)
    .add(new THREE.CylinderGeometry(0.003, 0.003, 0.02, 3, 1, true), '#6f9a45', 0, -0.007, 0)
    .merge();
}

/** Une touffe de blé : le pied serré, quatre épis dodus qui s'écartent. */
function wheat() {
  const k = new Kit();
  k.add(turned([[0.022, 0], [0.034, 0.05], [0, 0.1]], 5), fade('#b39a68', '#ecd7a6', 0, 0.09));
  const ear = turned([[0, -0.05], [0.0165, -0.012], [0.0145, 0.026], [0, 0.066]], 4);
  for (const [a, lean, h] of [[0.5, 0.36, 0.105], [1.75, 0.3, 0.118], [3, 0.38, 0.1], [4.3, 0.3, 0.114], [5.5, 0.34, 0.102]]) {
    const [rx, rz] = [Math.cos(a) * lean, -Math.sin(a) * lean];
    const up = new THREE.Vector3(0, h, 0).applyEuler(new THREE.Euler(rx, 0, rz));
    k.add(ear, fade('#e6cd9c', '#fffdf4', -0.04, 0.03), up.x, up.y, up.z, rx * 1.5, a, rz * 1.5);
  }
  return k.merge();
}

/** Gerbe liée, laissée debout sur le chaume. */
function sheaf() {
  const k = new Kit();
  k.add(turned([[0.062, 0], [0.05, 0.03], [0.03, 0.075], [0.044, 0.115], [0.068, 0.15], [0.03, 0.165], [0, 0.168]], 12, (a, t) => [1 + Math.cos(a * 6) * 0.09 * (t < 0.4 || t > 0.6 ? 1 : 0.2), 0]), fade('#c79440', '#f8dc86', 0, 0.16));
  k.add(new THREE.TorusGeometry(0.032, 0.007, 5, 12), '#a5703a', 0, 0.075, 0, Math.PI / 2);
  return k.merge();
}

/** Épouvantail débonnaire, chapeau de paille et chemise de toile. */
function scarecrow() {
  const k = new Kit();
  k.add(new THREE.CylinderGeometry(0.008, 0.01, 0.2, 6), TIMBER, 0, 0.1, 0);
  k.add(new THREE.CylinderGeometry(0.007, 0.007, 0.19, 6), TIMBER, 0, 0.165, 0, 0, 0, Math.PI / 2);
  k.add(turned([[0.05, 0.08], [0.042, 0.13], [0.03, 0.185], [0, 0.195]], 9), '#c98a5c');
  for (const s of [-1, 1]) k.add(new THREE.CylinderGeometry(0.021, 0.026, 0.075, 7), '#c98a5c', s * 0.055, 0.163, 0, 0, 0, s * 1.4);
  k.add(new THREE.IcosahedronGeometry(0.03, 2), '#f0d6a4', 0, 0.22, 0);
  k.add(turned([[0.066, 0.236], [0.03, 0.246], [0.028, 0.272], [0, 0.284]], 10), '#dcae5c');
  return k.merge();
}

/** Barrière de bois rustique, dans l'axe des x. */
function fence() {
  const k = new Kit();
  for (const x of [-0.15, 0, 0.15]) k.add(box(0.017, 0.1, 0.017, 0.004), '#a57a52', x, 0.045, 0, 0, x * 3, 0.03);
  for (const [y, r] of [[0.038, 0.02], [0.074, -0.025]]) k.add(box(0.34, 0.013, 0.009, 0.003), '#b98d62', 0, y, 0.009, 0, 0, r);
  return k.merge();
}

function mushrooms() {
  const k = new Kit();
  for (const [x, z, s] of [[0, 0, 1], [0.035, 0.014, 0.7], [-0.022, 0.026, 0.55]]) {
    k.add(new THREE.CylinderGeometry(0.008 * s, 0.011 * s, 0.032 * s, 6), '#f6ead2', x, 0.014 * s, z);
    k.add(turned([[0.026 * s, 0], [0.021 * s, 0.013 * s], [0, 0.021 * s]], 8), '#cf7f4e', x, 0.028 * s, z);
  }
  return k.merge();
}

/** Feu de camp : bûches, galets et flammes. */
function campfire() {
  const k = new Kit();
  for (let i = 0; i < 7; i++) k.add(new THREE.IcosahedronGeometry(0.017, 1).scale(1, 0.75, 1), i % 2 ? '#a79c93' : '#8f857e', Math.cos(i * 0.9) * 0.06, 0.008, Math.sin(i * 0.9) * 0.06);
  for (const a of [0.3, 1.35, 2.4]) k.add(new THREE.CylinderGeometry(0.01, 0.012, 0.09, 6), '#7a5038', 0, 0.018, 0, Math.PI / 2 - 0.15, a, 0);
  const tongue = turned([[0, 0], [0.024, 0.02], [0.016, 0.05], [0, 0.088]], 7);
  for (const [x, z, s, c] of [[0, 0, 1, '#ff9a3c'], [0.016, 0.01, 0.7, '#ffb84d'], [-0.014, 0.012, 0.62, '#ffd977']] as const) k.glow(tongue.clone().scale(s, s, s), c, x, 0.022, z);
  return k.merge();
}

/** Souche où l'on s'assied. */
function stump() {
  const k = new Kit();
  k.add(turned([[0.045, 0], [0.034, 0.02], [0.031, 0.05], [0, 0.05]], 9), '#80583d');
  k.add(new THREE.CylinderGeometry(0.026, 0.026, 0.004, 9), '#e2bd8b', 0, 0.051, 0);
  return k.merge();
}

/** Guirlande de lampions entre deux mâts, dans l'axe des x. */
function lampions() {
  const k = new Kit();
  for (const s of [-1, 1]) k.add(new THREE.CylinderGeometry(0.007, 0.009, 0.26, 6), TIMBER, s * 0.21, 0.13, 0);
  const line = new THREE.CatmullRomCurve3([-0.21, -0.105, 0, 0.105, 0.21].map((x) => new THREE.Vector3(x, 0.2 + (x / 0.21) ** 2 * 0.055, 0)));
  k.add(new THREE.TubeGeometry(line, 10, 0.003, 3), '#6b4735');
  for (const x of [-0.135, -0.045, 0.045, 0.135]) k.glow(new THREE.IcosahedronGeometry(0.017, 1).scale(1, 1.15, 1), GLOW, x, 0.182 + (x / 0.21) ** 2 * 0.055, 0);
  return k.merge();
}

/** Bonhomme de neige, écharpe au cou. */
function snowman() {
  const k = new Kit();
  for (const [y, r] of [[0.045, 0.052], [0.112, 0.038], [0.163, 0.027]]) k.add(new THREE.IcosahedronGeometry(r, 3), fade('#d5def0', '#ffffff', -r, r * 0.4), 0, y, 0);
  k.add(new THREE.TorusGeometry(0.026, 0.009, 6, 12), '#d8934e', 0, 0.14, 0, Math.PI / 2);
  k.add(box(0.014, 0.045, 0.008, 0.003), '#d8934e', 0.02, 0.12, 0.028, 0, 0, 0.2);
  k.add(new THREE.ConeGeometry(0.0065, 0.03, 6), '#f08a3c', 0, 0.163, 0.038, Math.PI / 2);
  for (const s of [-1, 1]) {
    k.add(new THREE.IcosahedronGeometry(0.0045, 0), '#33281f', s * 0.01, 0.173, 0.024);
    k.add(new THREE.CylinderGeometry(0.003, 0.004, 0.07, 4), TIMBER, s * 0.058, 0.125, 0, 0, 0, s * -1.1);
  }
  k.add(new THREE.CylinderGeometry(0.021, 0.021, 0.03, 10), '#5a4a55', 0, 0.2, 0);
  k.add(new THREE.CylinderGeometry(0.033, 0.033, 0.005, 12), '#5a4a55', 0, 0.187, 0);
  return k.merge();
}

/** Grand sapin de place, ses lumières et son étoile. */
function festiveTree() {
  const k = new Kit();
  k.include(pine('#4c8264', 4).scale(1.35, 1.35, 1.35));
  const spots = [[0.2, 0.12], [0.155, 0.3], [0.108, 0.46]];
  spots.forEach(([r, y], t) => {
    for (let i = 0; i < 6 - t; i++) {
      const a = (i / (6 - t)) * Math.PI * 2 + t * 0.6;
      k.glow(new THREE.IcosahedronGeometry(0.0125, 1), i % 2 ? GLOW : '#ffb27a', Math.cos(a) * r, y + 0.01, Math.sin(a) * r);
    }
  });
  k.glow(new THREE.OctahedronGeometry(0.032, 0), '#ffe08a', 0.014, 0.7, 0);
  return k.merge();
}

/** Parasol de toile, planté de biais. */
function parasol() {
  const k = new Kit();
  k.add(new THREE.CylinderGeometry(0.006, 0.006, 0.24, 6), '#f4e6cd', 0, 0.12, 0);
  const [a, b] = [new THREE.Color('#ffe9c4'), new THREE.Color('#f0a878')];
  k.add(turned([[0, 0.05], [0.06, 0.038], [0.115, 0.004], [0.11, 0], [0, 0.03]], 16, (g, t) => [1 + Math.cos(g * 8) * 0.03 * t, 0]), (x, _y, z) => (Math.floor(((Math.atan2(z, x) + Math.PI + 0.05) / (Math.PI * 2)) * 8) % 2 ? a : b), 0, 0.215, 0);
  return k.merge(0, 0, 0).rotateZ(0.2);
}

/** Hamac tendu, dans l'axe des x, entre deux points d'attache à 0,2 du centre. */
function hammock() {
  const k = new Kit();
  const n = 8;
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n - 0.5) * 0.27;
    const sag = (x / 0.135) ** 2;
    k.add(box(0.036, 0.009, 0.085 - sag * 0.035, 0.003), i % 2 ? '#f2b98a' : '#fff0d8', x, 0.075 + sag * 0.05, 0, 0, 0, x * 5);
  }
  for (const s of [-1, 1]) k.add(new THREE.CylinderGeometry(0.003, 0.003, 0.09, 4), '#e9d9ba', s * 0.168, 0.148, 0, 0, 0, s * -0.95);
  return k.merge();
}

/** Citrouilles au bord du champ. */
function pumpkins() {
  const k = new Kit();
  for (const [x, z, s] of [[0, 0, 1], [0.075, 0.03, 0.74], [-0.05, 0.05, 0.6]]) {
    k.add(turned([[0, 0], [0.036, 0.004], [0.046, 0.026], [0.032, 0.05], [0, 0.046]], 16, (a) => [1 + Math.abs(Math.cos(a * 4)) * 0.13, 0]).scale(s, s, s), fade('#d9702a', '#f8a544', 0, 0.05), x, 0, z);
    k.add(new THREE.CylinderGeometry(0.004, 0.007, 0.022, 5), '#7f8a45', x, 0.054 * s, z, 0, 0, 0.3);
  }
  return k.merge();
}

/** Cristaux d'un bleu-vert laiteux, comme sur la carte de la pierre. */
function crystals() {
  const k = new Kit();
  for (const [x, z, h, rx, rz] of [[0, 0, 0.1, 0.05, 0.1], [0.034, 0.012, 0.07, 0.1, -0.35], [-0.03, 0.016, 0.062, 0.2, 0.4], [0.006, 0.034, 0.045, 0.5, 0]]) {
    const g = new THREE.CylinderGeometry(0.0145, 0.017, h, 5, 1).translate(0, h / 2, 0).toNonIndexed();
    const tip = new THREE.ConeGeometry(0.0145, 0.026, 5).translate(0, h + 0.013, 0).toNonIndexed();
    for (const q of [g, tip]) q.computeVertexNormals(), k.add(q, fade('#6fb0b4', '#d6f6ee', 0, 0.12), x, 0, z, rx, 0, rz);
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
  k.glow(box(0.036, 0.034, 0.012, 0.004), GLOW, 0.038, 0.074, f + 0.003);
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

/** Mouton en boule de laine, museau sombre et pattes courtes. */
function sheep() {
  const k = new Kit();
  const fleece = lump([[0, 0.092, 0, 0.058], [0.044, 0.1, 0.006, 0.046], [-0.048, 0.094, 0, 0.05], [0, 0.12, -0.024, 0.04], [-0.006, 0.12, 0.026, 0.04], [0.016, 0.075, 0.034, 0.036], [0.01, 0.075, -0.034, 0.036]], 3, 0.007);
  k.add(pillow(fleece, 0.3, 0, 0.09, 0), fade('#d9cbbd', '#fffdf6', 0.04, 0.12));
  k.add(puff(0.024, 10, 1), '#fffdf6', 0.088, 0.142, 0);
  k.add(puff(0.018, 11, 1), '#f3e9dc', -0.1, 0.104, 0);
  const skin = '#5d4a48';
  k.add(new THREE.CapsuleGeometry(0.025, 0.024, 2, 8), skin, 0.11, 0.11, 0, 0, 0, 0.75);
  for (const s of [-1, 1]) {
    k.add(new THREE.CapsuleGeometry(0.0085, 0.02, 1, 5), skin, 0.096, 0.126, s * 0.033, s * 1.25);
    k.add(new THREE.IcosahedronGeometry(0.0055, 0), '#fff6e4', 0.123, 0.122, s * 0.018);
    for (const x of [-0.042, 0.042]) k.add(new THREE.CylinderGeometry(0.0095, 0.008, 0.055, 5, 1, true), skin, x, 0.028, s * 0.03);
  }
  return k.merge();
}

function mill() {
  const k = new Kit();
  k.add(turned([[0.118, 0], [0.114, 0.03], [0.1, 0.045], [0, 0.045]], 18), STONE);
  k.add(turned([[0.1, 0.04], [0.086, 0.12], [0.073, 0.21], [0.068, 0.275], [0, 0.275]], 18), fade('#e9d8b8', '#fdf3e0', 0.04, 0.24));
  // Galerie de bois, puis bonnet en cloche à trois rangs.
  k.add(turned([[0.07, 0.258], [0.09, 0.27], [0.09, 0.284], [0, 0.284]], 18), TIMBER);
  // Du bardeau blond : le rouge appartient aux joueurs.
  const roof = '#b98452';
  for (const [b, t, y, h, c] of [[0.099, 0.074, 0.28, 0.042, 1], [0.08, 0.05, 0.315, 0.045, 0.86], [0.056, 0.02, 0.352, 0.048, 1]])
    k.add(turned([[b * 0.8, 0], [b, 0.002], [b * 0.985, 0.01], [t, h], [0, h + 0.004]], 18), shade(roof, c), 0, y, 0);
  k.add(new THREE.SphereGeometry(0.013, 10, 8), '#f2c14e', 0, 0.41, 0);
  k.add(box(0.044, 0.056, 0.02, 0.004), '#7d5537', 0, 0.066, 0.094, -0.12);
  k.add(new THREE.CylinderGeometry(0.022, 0.022, 0.02, 12), '#7d5537', 0, 0.093, 0.091, Math.PI / 2 - 0.12);
  k.glow(box(0.026, 0.032, 0.014, 0.004), GLOW, 0.03, 0.17, 0.073, -0.1, 0.38);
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

const [ROCK, ROCK_DIM, ROCK_FOOT, SNOW] = ['#cbc4c1', '#97929d', '#9fa77f', '#ffffff'].map((c) => new THREE.Color(c));
/** Teinte d'une facette de montagne : pied moussu, roche à deux tons, neige sur les hauteurs peu pentues. */
const rocky = (H: number, snow = 0.5) => (y: number, flat: number, r: number) => (y > H * (snow + (r - 0.5) * 0.12) - flat * H * 0.12 ? SNOW : y < H * 0.13 ? ROCK_FOOT : r < 0.5 ? ROCK : ROCK_DIM);
const cone = (x: number, z: number, cx: number, cz: number, r: number, h: number) => h * Math.max(0, 1 - Math.hypot(x - cx, z - cz) / r) ** 1.12;

/** Montagne isolée, à deux sommets. */
function peak(seed: number) {
  const a = seed * 1.7;
  return relief(0.36, 0.36, 5, seed, (x, z) => Math.max(cone(x, z, 0, 0, 0.34, 0.68), cone(x, z, Math.cos(a) * 0.17, Math.sin(a) * 0.17, 0.2, 0.34)), rocky(0.68), 0.5);
}

/** Massif d'un seul tenant, au fond de la case : trois sommets, des épaules et des névés. */
function massif(seed: number) {
  const rng = new Rng(seed);
  const [l, r] = [0.36 + rng.next() * 0.12, 0.36 + rng.next() * 0.12];
  const tops = [[-0.02 + rng.next() * 0.06, -0.02, 0.36, 0.66 + rng.next() * 0.08], [-0.33, 0.02, 0.28, l], [0.32, 0, 0.28, r], [-0.16, 0.1, 0.18, 0.2], [0.17, 0.11, 0.17, 0.19]];
  return relief(0.6, 0.27, 8, seed, (x, z) => Math.max(...tops.map(([cx, cz, w, h]) => cone(x, z * 1.3, cx, cz, w, h))), rocky(0.66, 0.46), 0.62);
}

/** Carrière d'argile : des gradins taillés dans la colline, couronnés d'herbe. */
function terraces(seed: number) {
  const steps = [0, 0.085, 0.175, 0.265, 0.34];
  const tones = ['#cf7d52', '#e39a6c', '#c26e47', '#eaa97c'].map((c) => new THREE.Color(c));
  const grass = new THREE.Color('#a9bd62');
  const h = (x: number, z: number) => {
    const d = Math.hypot(x / 0.5, (z + 0.1) / 0.3) + Math.sin(x * 9 + seed) * 0.07 + Math.sin(z * 13 + seed * 2) * 0.05;
    const k = THREE.MathUtils.clamp((1 - d) * 5.2, 0, 4);
    const i = Math.floor(k);
    // Palier large, front de taille raide.
    return THREE.MathUtils.lerp(steps[i], steps[Math.min(4, i + 1)], THREE.MathUtils.smoothstep(k - i, 0, 0.3));
  };
  return relief(0.56, 0.32, 13, seed, h, (y, flat, r) => (y > 0.3 && flat > 0.6 ? grass : flat > 0.75 ? new THREE.Color('#efb488').lerp(tones[1], r * 0.6) : tones[THREE.MathUtils.clamp(Math.floor(y / 0.09), 0, 3)].clone().multiplyScalar(0.94 + r * 0.1)), 0.12);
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
const MODELS = {
  tuft, flower, wheat, bale, log, hamlet, bridge, sheep, mill, millSails, kiln, quarry, bricks, rock, tent, goldRiver, nugget, barrow, bush,
  sheaf, scarecrow, fence, mushrooms, campfire, stump, lampions, snowman, festiveTree, parasol, hammock, pumpkins, crystals, cypress,
};

const once = (key: string, build: () => THREE.BufferGeometry) => {
  let g = cache.get(key);
  if (!g) cache.set(key, (g = soften(build())));
  return g;
};

/** Modèle de décor posé sur l'origine. Partagé : ne pas le modifier. */
export const decor = (name: keyof typeof MODELS) => once(name, MODELS[name]);
export const pineTree = (color: string, tiers = 4) => once(`pine${color}${tiers}`, () => pine(color, tiers));
export const leafTree = (color: string, fruit?: string) => once(`leaf${color}${fruit ?? ''}`, () => broadleaf(color, fruit));
export const palmTree = (variant: number) => once(`palm${variant}`, () => palm(3 + variant * 5));
export const massifOf = (variant: number) => once(`massif${variant}`, () => massif(21 + variant * 9));
export const terracesOf = (variant: number) => once(`terraces${variant}`, () => terraces(5 + variant * 3));
export const mountain = (variant: number) => once(`peak${variant}`, () => peak(40 + variant * 7));
