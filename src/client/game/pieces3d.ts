// Les constructions des joueurs, modelées ici : toits courbes à bardeaux, colombages, tour ronde.
// Chaque modèle est fondu en une seule forme, couleurs dans les sommets : un seul dessin par pièce.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Un seul pan d’arrondi : à cette taille, davantage ne se voit pas et triple le poids des maisons. */
export const box = (x: number, y: number, z: number, r = 0.012) => new RoundedBoxGeometry(x, y, z, 1, Math.min(r, x / 2.1, y / 2.1, z / 2.1));

/** Une couleur unie, ou une couleur calculée en chaque point de la forme (dégradés, neige, strates). */
export type Paint = THREE.ColorRepresentation | ((x: number, y: number, z: number) => THREE.Color);

/** Donne un index à une forme qui n'en a pas, pour pouvoir la fusionner avec celles qui en ont un. */
export function indexed(g: THREE.BufferGeometry) {
  if (!g.index) {
    const n = g.getAttribute('position').count;
    const ids = new Uint32Array(n);
    for (let i = 0; i < n; i++) ids[i] = i;
    g.setIndex(new THREE.BufferAttribute(ids, 1));
  }
  return g;
}

export class Kit {
  private parts: THREE.BufferGeometry[] = [];

  add(geo: THREE.BufferGeometry, color: Paint, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    // L'index est gardé : les sommets partagés ne sont calculés qu'une fois.
    const g = indexed(geo.clone());
    g.deleteAttribute('uv');
    const n = g.getAttribute('position').count;
    const a = new Float32Array(n * 3);
    const flat = typeof color === 'function' ? null : new THREE.Color(color);
    const p = g.getAttribute('position');
    for (let i = 0; i < n; i++) (flat ?? (color as (x: number, y: number, z: number) => THREE.Color)(p.getX(i), p.getY(i), p.getZ(i))).toArray(a, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
    this.parts.push(g);
    return this;
  }

  merge(dx = 0, dy = 0, dz = 0, ry = 0) {
    const g = mergeGeometries(this.parts)!;
    if (ry) g.rotateY(ry);
    g.translate(dx, dy, dz);
    return g;
  }

  include(g: THREE.BufferGeometry) {
    this.parts.push(indexed(g));
  }
}

export const shade = (color: string, k: number) => new THREE.Color(color).multiplyScalar(k);
export const lightness = (color: string) => {
  const c = new THREE.Color(color);
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
};
/** Murs crème teintés de la couleur du joueur ; plus soutenus quand le toit est blanc. */
const wallOf = (color: string) => (lightness(color) > 0.6 ? new THREE.Color('#d9bd92') : new THREE.Color(color).lerp(new THREE.Color('#fff0d0'), 0.72));
const TIMBER = '#6b4630';
const STONE = '#a59c8e';
const GLOW = '#ffdf8a';

/** Une maison : l'entrée est dans le pignon, face au joueur. `w` façade, `d` profondeur, `h` murs. */
function cottage(color: string, w: number, d: number, h: number) {
  const k = new Kit();
  const wall = wallOf(color);
  k.add(box(w + 0.03, 0.05, d + 0.03, 0.015), STONE, 0, 0.022, 0);
  k.add(box(w, h, d, 0.02), wall, 0, h / 2 + 0.02, 0);

  // Le toit descend du faîte en s'adoucissant vers l'égout.
  const rows = 4;
  const tilt = [1.02, 0.9, 0.74, 0.5];
  const run = (w / 2 + 0.075) / tilt.reduce((s, a) => s + Math.cos(a), 0);
  const rise = tilt.reduce((s, a) => s + Math.sin(a), 0) * run;
  const eave = h - 0.012;
  const profile: THREE.Vector2[] = [];
  for (const side of [1, -1]) {
    let x = 0;
    let y = eave + rise;
    if (side === 1) profile.push(new THREE.Vector2(0, y));
    const line: THREE.Vector2[] = [];
    for (let i = 0; i < rows; i++) {
      const a = tilt[i];
      const nx = x + Math.cos(a) * run;
      const ny = y - Math.sin(a) * run;
      // Chaque rang déborde un peu sur le suivant : c'est ce qui dessine les bardeaux.
      k.add(box(run * 1.3, 0.036, d + 0.1 + i * 0.008, 0.014), shade(color, i % 2 ? 0.86 : 1), side * (x + nx + 0.012) / 2, (y + ny) / 2 + 0.008 - i * 0.002, 0, 0, 0, -side * (a - 0.09));
      x = nx;
      y = ny;
      if (x < w / 2) line.push(new THREE.Vector2(side * x, y));
    }
    line.push(new THREE.Vector2(side * (w / 2), h - 0.01));
    if (side === 1) profile.push(...line);
    else profile.push(...line.reverse());
  }
  const gable = new THREE.ExtrudeGeometry(new THREE.Shape(profile), { depth: d - 0.01, bevelEnabled: false });
  k.add(gable, wall, 0, 0.005, -d / 2 + 0.005);
  const ridge = new THREE.CapsuleGeometry(0.024, d + 0.08, 4, 10);
  k.add(ridge, shade(color, 0.72), 0, eave + rise + 0.012, 0, Math.PI / 2);

  // Façade : porte en arc, colombages, fenêtre ronde éclairée.
  const f = d / 2;
  k.add(box(0.085, 0.1, 0.03, 0.01), TIMBER, 0, 0.075, f + 0.004);
  k.add(new THREE.CylinderGeometry(0.0425, 0.0425, 0.03, 14), TIMBER, 0, 0.125, f + 0.004, Math.PI / 2);
  k.add(box(0.12, 0.025, 0.06, 0.008), STONE, 0, 0.012, f + 0.035);
  for (const x of [-w / 2 + 0.012, w / 2 - 0.012]) k.add(box(0.024, h, 0.02, 0.006), TIMBER, x, h / 2 + 0.02, f + 0.004);
  k.add(box(w, 0.022, 0.02, 0.006), TIMBER, 0, h + 0.012, f + 0.004);
  k.add(new THREE.CylinderGeometry(0.034, 0.034, 0.024, 14), TIMBER, 0, h + rise * 0.42, f + 0.002, Math.PI / 2);
  k.add(new THREE.CylinderGeometry(0.024, 0.024, 0.03, 14), GLOW, 0, h + rise * 0.42, f + 0.003, Math.PI / 2);
  // Fenêtres sur les longs pans.
  for (const s of [-1, 1]) {
    k.add(box(0.02, 0.07, 0.085, 0.006), TIMBER, s * (w / 2 + 0.002), h * 0.62, 0.01);
    k.add(box(0.024, 0.048, 0.062, 0.006), GLOW, s * (w / 2 + 0.003), h * 0.62, 0.01);
  }
  // Cheminée de pierre et son chapeau.
  const cx = w * 0.27;
  k.add(box(0.066, 0.2, 0.066, 0.012), STONE, cx, eave + rise * 0.68, -d * 0.2);
  k.add(box(0.086, 0.03, 0.086, 0.01), shade(STONE, 0.8), cx, eave + rise * 0.68 + 0.1, -d * 0.2);
  // Un buisson au coin.
  k.add(new THREE.IcosahedronGeometry(0.04, 2), '#6f9f42', -w / 2 - 0.02, 0.04, f - 0.02);
  k.add(new THREE.IcosahedronGeometry(0.029, 2), '#86b552', -w / 2 + 0.03, 0.032, f + 0.03);
  return k;
}

function city(color: string) {
  const k = new Kit();
  k.include(cottage(color, 0.27, 0.3, 0.19).merge(0.1, 0, 0.03));
  // Tour ronde, base évasée et toit en cloche.
  const [tx, tz] = [-0.15, -0.03];
  const wall = wallOf(color);
  k.add(new THREE.CylinderGeometry(0.118, 0.135, 0.06, 20), STONE, tx, 0.03, tz);
  k.add(new THREE.CylinderGeometry(0.098, 0.11, 0.42, 20), wall, tx, 0.25, tz);
  k.add(new THREE.CylinderGeometry(0.122, 0.1, 0.05, 20), TIMBER, tx, 0.45, tz);
  const bell: [number, number, number, number][] = [
    [0.112, 0.168, 0.075, 1],
    [0.078, 0.124, 0.075, 0.86],
    [0.045, 0.088, 0.08, 1],
    [0.006, 0.054, 0.11, 0.86],
  ];
  let y = 0.47;
  for (const [top, bottom, h, s] of bell) {
    k.add(new THREE.CylinderGeometry(top, bottom, h, 20), shade(color, s), tx, y + h / 2, tz);
    y += h * 0.86;
  }
  k.add(new THREE.SphereGeometry(0.02, 12, 8), '#f2c14e', tx, y + 0.02, tz);
  for (const [a, h] of [[0.15, 0.33], [-0.95, 0.24]] as const) {
    k.add(box(0.05, 0.08, 0.03, 0.01), TIMBER, tx + Math.sin(a) * 0.1, h, tz + Math.cos(a) * 0.1, 0, a);
    k.add(box(0.034, 0.06, 0.036, 0.008), GLOW, tx + Math.sin(a) * 0.1, h, tz + Math.cos(a) * 0.1, 0, a);
  }
  return k;
}

/** De combien une pièce passe devant le décor, en unités de plateau (une case en fait deux). */
export const LIFT = 0.95;

/**
 * Les pièces priment sur le décor : leur profondeur, et elle seule, est avancée vers la caméra.
 * Un sapin planté au pied d'une colonie ne la recouvre plus ; entre elles, les pièces gardent leur ordre.
 */
export function lifted<M extends THREE.Material>(m: M): M {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace(
      '#include <logdepthbuf_vertex>',
      `#include <logdepthbuf_vertex>
      vec4 front = projectionMatrix * vec4(mvPosition.xy, mvPosition.z + ${LIFT.toFixed(2)}, 1.0);
      gl_Position.z = front.z / front.w * gl_Position.w;`,
    );
  };
  m.customProgramCacheKey = () => 'lifted';
  return m;
}

const MATERIAL = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 });
const PIECE = lifted(MATERIAL.clone());
/** Taille des bâtiments sur le plateau : bien visibles, sans que leur toit avale les routes. */
export const BUILDING_SCALE = { settlement: 1.08, city: 0.98 } as const;
/** Sorties de cheminée, d'où monte la fumée. */
export const FLUES = { settlement: [0.073, 0.42, -0.064], city: [0.173, 0.45, -0.03] } as const;

/**
 * Tronçon de route, dans l'axe des x : traverses à la couleur du joueur, chacune d'un ton un peu différent,
 * entre deux longerons plus sombres.
 */
function roadPiece(color: string, length: number) {
  const k = new Kit();
  const slab = (x: number, y: number, z: number) => new RoundedBoxGeometry(x, y, z, 1, 0.014);
  const tone = [1, 0.88, 1.06, 0.93, 1.02, 0.86, 1.04, 0.92, 1];
  const n = Math.max(4, Math.round(length / 0.09));
  const step = length / n;
  for (let i = 0; i < n; i++)
    k.add(slab(step * 0.93, 0.08, 0.138 + (i % 3) * 0.006), shade(color, tone[i % tone.length]), (i + 0.5) * step - length / 2, 0.012 + ((i * 5) % 3) * 0.004, 0, 0, (((i * 7) % 5) - 2) * 0.018);
  const rail = lightness(color) > 0.6 ? new THREE.Color('#c9ab78') : shade(color, 0.6);
  for (const z of [-0.054, 0.054]) k.add(slab(length, 0.03, 0.02), rail, 0, 0.064, z);
  k.add(new THREE.BoxGeometry(length - 0.02, 0.07, 0.12), rail, 0, -0.012, 0);
  return k.merge();
}

const cache = new Map<string, THREE.BufferGeometry>();

/** Maillage d'un modèle dont les couleurs sont dans les sommets. `piece` : passe devant le décor. */
export function modelMesh(g: THREE.BufferGeometry, piece = true) {
  const m = new THREE.Mesh(g, piece ? PIECE : MATERIAL);
  m.castShadow = m.receiveShadow = true;
  return m;
}

/**
 * Place qu'une route laisse à ce qui occupe son bout, depuis le sommet. Un côté de case mesure 1 :
 * la route s’arrête un peu avant la construction, pour ne pas passer sous son toit, et rejoint presque la suivante quand le sommet est libre.
 */
export const ROAD_GAP = { free: 0.1, settlement: 0.28, city: 0.31, wall: 0.4, knight: 0.25 } as const;

export function roadMesh(color: string, length = 0.7) {
  const key = `road${color}${length.toFixed(3)}`;
  let g = cache.get(key);
  if (!g) cache.set(key, (g = roadPiece(color, length)));
  return modelMesh(g);
}

/** Colonie ou ville, posée sur l'origine, à la couleur du joueur. */
export function buildingMesh(kind: 'settlement' | 'city', color: string) {
  const key = kind + color;
  let g = cache.get(key);
  if (!g) {
    g = kind === 'city' ? city(color).merge() : cottage(color, 0.27, 0.32, 0.16).merge();
    cache.set(key, g);
  }
  return modelMesh(g);
}
