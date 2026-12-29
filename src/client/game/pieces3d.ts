// Les constructions des joueurs, modelées ici : toits courbes à bardeaux, colombages, tour ronde.
// Chaque modèle est fondu en une seule forme, couleurs dans les sommets : un seul dessin par pièce.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Un seul pan d’arrondi : à cette taille, davantage ne se voit pas et triple le poids des maisons. */
export const box = (x: number, y: number, z: number, r = 0.012) => {
  const round = Math.min(r, x / 2.1, y / 2.1, z / 2.1);
  // Un arrondi de moins de quatre millièmes ne se voit pas : une boîte simple a neuf fois moins de triangles.
  return round < 0.004 ? new THREE.BoxGeometry(x, y, z) : new RoundedBoxGeometry(x, y, z, 1, round);
};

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

/** Ajoute à `g` un attribut « glow » uni : 1 pour ce qui brille de soi-même. */
const lit = (g: THREE.BufferGeometry, k: number) => g.setAttribute('glow', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(k), 1));

export class Kit {
  private parts: THREE.BufferGeometry[] = [];

  /** Fenêtre, braise ou lanterne : reste claire à l'ombre, et porte un halo. */
  glow(...args: Parameters<Kit['add']>) {
    this.add(...args);
    lit(this.parts.at(-1)!, 1);
    return this;
  }

  add(geo: THREE.BufferGeometry, color: Paint, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    // L'index est gardé : les sommets partagés ne sont calculés qu'une fois.
    const g = indexed(geo.clone());
    g.deleteAttribute('uv');
    const n = g.getAttribute('position').count;
    const a = new Float32Array(n * 3);
    const flat = typeof color === 'function' ? null : new THREE.Color(color);
    const p = g.getAttribute('position');
    for (let i = 0, o = 0; i < n; i++, o += 3) {
      const c = flat ?? (color as (x: number, y: number, z: number) => THREE.Color)(p.getX(i), p.getY(i), p.getZ(i));
      a[o] = c.r;
      a[o + 1] = c.g;
      a[o + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
    this.parts.push(g);
    return this;
  }

  merge(dx = 0, dy = 0, dz = 0, ry = 0) {
    if (this.parts.some((p) => p.getAttribute('glow'))) for (const p of this.parts) if (!p.getAttribute('glow')) lit(p, 0);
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
  k.glow(new THREE.CylinderGeometry(0.024, 0.024, 0.03, 14), GLOW, 0, h + rise * 0.42, f + 0.003, Math.PI / 2);
  // Fenêtres sur les longs pans.
  for (const s of [-1, 1]) {
    k.add(box(0.02, 0.07, 0.085, 0.006), TIMBER, s * (w / 2 + 0.002), h * 0.62, 0.01);
    k.glow(box(0.024, 0.048, 0.062, 0.006), GLOW, s * (w / 2 + 0.003), h * 0.62, 0.01);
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
    k.glow(box(0.034, 0.06, 0.036, 0.008), GLOW, tx + Math.sin(a) * 0.1, h, tz + Math.cos(a) * 0.1, 0, a);
  }
  return k;
}

/** De combien une pièce passe devant le décor, en unités de plateau (une case en fait deux). */
export const LIFT = 0.95;

/**
 * Verre, métal et fenêtres allumées, d'après l'attribut `surf` (reflet, lumière) : le ciel se reflète sans
 * image d'environnement, pour presque rien. Une forme qui n'a pas cet attribut reste mate.
 */
function surfaced(sh: { vertexShader: string; fragmentShader: string }) {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 surf;\nvarying vec2 vSurf;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = surf;');
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec2 vSurf;')
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * (1.0 - 0.72 * vSurf.x);')
    .replace(
      '#include <opaque_fragment>',
      `vec3 toEye = normalize(vViewPosition);
      vec3 bounce = (vec4(reflect(-toEye, normal), 0.0) * viewMatrix).xyz;
      float rim = 0.16 + 0.84 * pow(1.0 - max(dot(toEye, normal), 0.0), 4.0);
      // Le ciel : clair à l'horizon, plus bleu en haut, avec un nuage qui passe selon l'angle.
      vec3 heavenly = mix(vec3(0.86, 0.95, 1.0), vec3(0.34, 0.62, 0.92), smoothstep(0.1, 0.95, bounce.y));
      heavenly += vec3(0.3) * smoothstep(0.7, 1.0, sin(bounce.x * 7.0 + bounce.z * 5.0 + bounce.y * 2.0));
      outgoingLight += heavenly * step(0.0, bounce.y) * vSurf.x * rim * 1.15;
      outgoingLight = mix(outgoingLight, diffuseColor.rgb * 1.25, vSurf.y);
      #include <opaque_fragment>`,
    );
}

/**
 * Les pièces priment sur le décor : leur profondeur, et elle seule, est avancée vers la caméra.
 * Un sapin planté au pied d'une colonie ne la recouvre plus ; entre elles, les pièces gardent leur ordre.
 */
export function lifted<M extends THREE.Material>(m: M): M {
  const shiny = m.userData.surf === true;
  const snow = m.userData.snow as number | undefined;
  m.onBeforeCompile = (sh) => {
    if (shiny) surfaced(sh);
    // Un liseré de neige sur les faîtes et les cheminées : le toit garde la couleur du joueur.
    if (snow)
      sh.fragmentShader = sh.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.965, 1.0), smoothstep(${snow.toFixed(3)}, ${(snow + (1 - snow) / 2).toFixed(3)}, (vec4(normal, 0.0) * viewMatrix).y));`,
      );
    sh.vertexShader = sh.vertexShader.replace(
      '#include <logdepthbuf_vertex>',
      `#include <logdepthbuf_vertex>
      vec4 front = projectionMatrix * vec4(mvPosition.xy, mvPosition.z + ${LIFT.toFixed(2)}, 1.0);
      gl_Position.z = front.z / front.w * gl_Position.w;`,
    );
  };
  m.customProgramCacheKey = () => `lifted${shiny ? '-surf' : ''}${snow ? `-neige${snow}` : ''}`;
  return m;
}

const MATERIAL = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 });
const PIECE = lifted(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, userData: { surf: true } }));
/** Neige sur les pièces : `snow` dit à partir de quelle pente elle tient, de 0 (à pic) à 1 (à plat). */
const snowy = (snow: number) => lifted(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, userData: { surf: true, snow } }));
const [STEEP, LOW] = [snowy(0.86), snowy(0.965)];
/** Pose un peu de neige sur une construction ; `low` : toits peu pentus, où elle cacherait la couleur du joueur. */
export function snowed(m: THREE.Mesh, low = false) {
  if (m.material === PIECE) m.material = low ? LOW : STEEP;
}
/** Taille des bâtiments sur le plateau : bien visibles, sans que leur toit avale les routes. */
export const BUILDING_SCALE = { settlement: 1.08, city: 0.98 } as const;
/** Sorties de cheminée, d'où monte la fumée. */
export const FLUES = { settlement: [0.073, 0.42, -0.064], city: [0.173, 0.45, -0.03] } as const;

/**
 * Tronçon de route, dans l'axe des x : un chemin de planches larges à la couleur du joueur, posées à la main,
 * serrées entre deux rondins. Bas sur le sol, il se lit d'un seul trait de loin.
 */
function roadPiece(color: string, length: number) {
  const k = new Kit();
  const pale = lightness(color) > 0.6;
  const tone = [1, 0.9, 1.07, 0.95, 1.03, 0.88, 1.05];
  const n = Math.max(3, Math.round(length / 0.125));
  const step = length / n;
  const edge = pale ? new THREE.Color('#c4a27a') : shade(color, 0.62);
  k.add(new THREE.BoxGeometry(length - 0.03, 0.05, 0.13), pale ? '#a98560' : shade(color, 0.42), 0, -0.014, 0);
  for (let i = 0; i < n; i++) {
    const j = (i * 5) % 7;
    k.add(new RoundedBoxGeometry(step * 0.9, 0.042, 0.142 + (j % 3) * 0.006, 1, 0.008), shade(color, tone[j]), (i + 0.5) * step - length / 2, 0.026 + (j % 2) * 0.004, 0, (j - 3) * 0.012, (j - 3) * 0.016, 0);
  }
  for (const z of [-0.081, 0.081]) k.add(new THREE.CapsuleGeometry(0.0125, length - 0.04, 3, 7), edge, 0, 0.021, z, 0, 0, Math.PI / 2);
  return k.merge();
}

const cache = new Map<string, THREE.BufferGeometry>();

const softened = new WeakSet<THREE.BufferGeometry>();
/** Où chaque sommet regarde autour de lui : huit directions, trois distances. */
const LOOK = Array.from({ length: 8 }, (_, a) => [0.035, 0.075, 0.13].flatMap((d) => [Math.cos(a * 0.7854) * d, Math.sin(a * 0.7854) * d, d])).flat();
/**
 * Ombre des creux pour les modèles faits ici : on relève la hauteur du modèle vu de dessus, puis chaque
 * sommet regarde ce qui le domine autour de lui. Quelques millisecondes, une fois par modèle.
 */
export function soften(g: THREE.BufferGeometry) {
  if (softened.has(g) || g.getAttribute('surf') || !g.getAttribute('color')) return g;
  softened.add(g);
  const [p, n, c] = ['position', 'normal', 'color'].map((k) => g.getAttribute(k).array);
  const count = p.length / 3;
  const glow = g.getAttribute('glow');
  g.computeBoundingBox();
  const { min, max } = g.boundingBox!;
  const span = Math.max(max.x - min.x, max.z - min.z);
  if (span < 0.05 || count > 20_000) return g;
  const N = 44;
  const top = new Float32Array(N * N).fill(-1);
  const cell = (v: number, from: number) => Math.floor(((v - from) / span) * (N - 1));
  const at = (x: number, z: number) => {
    const i = cell(x, min.x);
    const j = cell(z, min.z);
    return i < 0 || j < 0 || i >= N || j >= N ? -1 : top[j * N + i];
  };
  const ix = g.index!.array;
  for (let t = 0; t < ix.length; t += 3) {
    const [a, b, d] = [ix[t] * 3, ix[t + 1] * 3, ix[t + 2] * 3];
    const [ax, ay, az, bx, by, bz, dx, dy, dz] = [p[a], p[a + 1], p[a + 2], p[b], p[b + 1], p[b + 2], p[d], p[d + 1], p[d + 2]];
    const steps = Math.min(12, 1 + Math.ceil((Math.max(Math.hypot(ax - bx, az - bz), Math.hypot(ax - dx, az - dz), Math.hypot(bx - dx, bz - dz)) / span) * N));
    for (let u = 0; u <= steps; u++)
      for (let v = 0; v <= steps - u; v++) {
        const i = u / steps;
        const j = v / steps;
        const w = 1 - i - j;
        const k = cell(az * w + bz * i + dz * j, min.z) * N + cell(ax * w + bx * i + dx * j, min.x);
        const y = ay * w + by * i + dy * j;
        if (y > top[k]) top[k] = y;
      }
  }
  for (let i = 0, o = 0; i < count; i++, o += 3) {
    if (glow?.getX(i)) continue;
    const x = p[o] + n[o] * 0.025;
    const y = p[o + 1] + 0.012;
    const z = p[o + 2] + n[o + 2] * 0.025;
    let hid = 0;
    for (let a = 0; a < LOOK.length; ) {
      let high = 0;
      for (let r = 0; r < 3; r++, a += 3) high = Math.max(high, (at(x + LOOK[a], z + LOOK[a + 1]) - y) / LOOK[a + 2]);
      hid += high / Math.sqrt(1 + high * high) / 8;
    }
    // Sous un débord de toit, et au pied des murs.
    const under = at(x, z) - y > 0.03 ? 0.16 : 0;
    const foot = n[o + 1] < 0.5 ? 0.2 * Math.exp(-Math.max(0, p[o + 1] - Math.max(0, min.y)) / 0.05) : 0;
    const k = Math.max(0.5, 1 - 0.42 * hid - under - foot);
    for (let a = 0; a < 3; a++) c[o + a] *= k;
  }
  return g;
}

/** Maillage d'un modèle dont les couleurs sont dans les sommets. `piece` : passe devant le décor. */
export function modelMesh(g: THREE.BufferGeometry, piece = true) {
  soften(g);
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
