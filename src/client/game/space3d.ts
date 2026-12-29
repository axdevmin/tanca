// Formes du mode Constellations : petites planètes habitées, fusées, bases, stations,
// trou noir, trou de ver et ciel étoilé. Tout est modelé ici, sans fichier externe.

import * as THREE from 'three';
import { Rng } from '../../shared/board';
import type { Terrain } from '../../shared/types';
import { decor, fade, leafTree, mountain, pineTree, puff, turned } from './decor3d';
import { box, Kit, lightness, lifted, modelMesh, shade } from './pieces3d';

const cache = new Map<string, THREE.BufferGeometry>();
/** Une forme par modèle et par couleur, partagée entre toutes ses pièces. */
function piece(key: string, build: () => Kit) {
  let g = cache.get(key);
  if (!g) cache.set(key, (g = build().merge()));
  return modelMesh(g);
}
/** Tôle claire, teintée de la couleur du joueur ; plus soutenue pour les blancs. */
const hullOf = (c: string) => (lightness(c) > 0.6 ? new THREE.Color('#b9afc4') : new THREE.Color(c).lerp(new THREE.Color('#fff6e8'), 0.8));

export const PLANET_R = 0.8;
const WORLD: Record<Terrain, string> = {
  forest: '#6fae45',
  hills: '#ee8a3c',
  pasture: '#3aa6d8',
  fields: '#d86fc0',
  mountains: '#9b9aa6',
  desert: '#3a2f4a',
  gold: '#f3c13f',
  fog: '#8d7fd0',
  sea: '#000000',
};

/** Bruit continu sur la sphère : pas de couture ni de pincement aux pôles. */
function hash(x: number, y: number, z: number) {
  const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return n - Math.floor(n);
}
/**
 * Les huit coins des mailles déjà tirées : d'un point au suivant on reste presque toujours dans la même,
 * et tirer un coin coûte bien plus que de le relire.
 */
const SLOTS = 1024;
const cellAt = new Int32Array(SLOTS * 3).fill(0x7fffffff);
const cellOf = new Float64Array(SLOTS * 8);
const ease = (v: number) => v * v * (3 - 2 * v);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
function noise(x: number, y: number, z: number) {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const k = Math.floor(z);
  const slot = (Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ Math.imul(k, 83492791)) & (SLOTS - 1);
  const at = slot * 3;
  const o = slot * 8;
  if (cellAt[at] !== i || cellAt[at + 1] !== j || cellAt[at + 2] !== k) {
    cellAt[at] = i;
    cellAt[at + 1] = j;
    cellAt[at + 2] = k;
    for (let c = 0; c < 8; c++) cellOf[o + c] = hash(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2));
  }
  const u = ease(x - i);
  const v = ease(y - j);
  const low = mix(mix(cellOf[o], cellOf[o + 1], u), mix(cellOf[o + 2], cellOf[o + 3], u), v);
  const high = mix(mix(cellOf[o + 4], cellOf[o + 5], u), mix(cellOf[o + 6], cellOf[o + 7], u), v);
  return mix(low, high, ease(z - k));
}
const fbm = (x: number, y: number, z: number, n = 4) => {
  let [sum, amp, f] = [0, 0.5, 1];
  for (let i = 0; i < n; i++, amp /= 2, f *= 2.03) sum += amp * noise(x * f + i * 7.3, y * f, z * f);
  return sum / (1 - 0.5 ** n);
};

type Ink = (x: number, y: number, z: number) => [color: THREE.Color, alpha?: number];
/** Peint une sphère point par point. */
function paintBall(ink: Ink, w = 384) {
  const h = w / 2;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  const img = g.createImageData(w, h);
  const rgb = new THREE.Color();
  for (let y = 0, o = 0; y < h; y++) {
    const [sy, cy] = [Math.sin(((y + 0.5) / h) * Math.PI), Math.cos(((y + 0.5) / h) * Math.PI)];
    for (let x = 0; x < w; x++, o += 4) {
      const a = (x / w) * Math.PI * 2;
      const [col, alpha = 1] = ink(Math.cos(a) * sy, cy, Math.sin(a) * sy);
      rgb.copy(col).convertLinearToSRGB();
      img.data[o] = rgb.r * 255;
      img.data[o + 1] = rgb.g * 255;
      img.data[o + 2] = rgb.b * 255;
      img.data[o + 3] = alpha * 255;
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
const col = (c: string) => new THREE.Color(c);
/** Dégradé à paliers doux. */
function ramp(stops: [number, string][]) {
  const list = stops.map(([k, c]) => [k, col(c)] as const);
  const out = new THREE.Color();
  return (v: number) => {
    let i = 1;
    while (i < list.length - 1 && v > list[i][0]) i++;
    const [[a, ca], [b, cb]] = [list[i - 1], list[i]];
    return out.lerpColors(ca, cb, THREE.MathUtils.smoothstep(v, a, b));
  };
}

const skins = new Map<string, THREE.CanvasTexture>();
const kept = (key: string, make: () => THREE.CanvasTexture) => {
  let t = skins.get(key);
  if (!t) skins.set(key, (t = make()));
  return t;
};

const SKINS: Partial<Record<Terrain, () => Ink>> = {
  forest: () => {
    const r = ramp([[0.3, '#4f9fb8'], [0.42, '#83cfd2'], [0.45, '#f6e6b8'], [0.485, '#a9d27c'], [0.6, '#7fb968'], [0.75, '#5e9c62']]);
    return (x, y, z) => [r(fbm(x * 1.7 + 3, y * 1.7, z * 1.7, 3))];
  },
  pasture: () => {
    const r = ramp([[0.25, '#4a8fc4'], [0.45, '#6dbbe0'], [0.56, '#a2e2e4'], [0.615, '#dcf6e8'], [0.635, '#f8e9bf'], [0.7, '#a6d47c']]);
    return (x, y, z) => [r(fbm(x * 2.1 + 9, y * 2.1, z * 2.1, 3))];
  },
  hills: () => {
    const r = ramp([[0, '#d98560'], [0.25, '#f2ab78'], [0.42, '#fbd9ab'], [0.55, '#eb9a72'], [0.72, '#ffe9c8'], [0.86, '#e08d6c'], [1, '#f7c08c']]);
    return (x, y, z) => {
      const swirl = fbm(x * 1.8, y * 3, z * 1.8, 3) - 0.5;
      // Grande tempête, comme un œil dans les bandes.
      const eye = Math.hypot(x - 0.55, (y - 0.2) * 1.9, z - 0.72);
      const v = eye < 0.42 ? 0.5 + Math.sin(eye * 26) * 0.2 : 0.5 + 0.5 * Math.sin((y + swirl * 0.26) * 10);
      return [r(v)];
    };
  },
  fields: () => {
    const r = ramp([[0.25, '#a274bd'], [0.42, '#c994cf'], [0.55, '#e8b6dc'], [0.7, '#fbdcec']]);
    // De larges remous, comme de la glace à la framboise.
    return (x, y, z) => {
      const turn = fbm(x * 1.4 + 5, y * 1.4, z * 1.4, 3);
      return [r(0.48 + 0.2 * Math.sin((y * 1.6 + turn * 2.4 + x * 0.5) * 5.2) + (turn - 0.5) * 0.3)];
    };
  },
  mountains: () => {
    const r = ramp([[0.25, '#8d8aa8'], [0.45, '#aba8c2'], [0.6, '#c8c5d8'], [0.75, '#e2e0ec']]);
    const rng = new Rng(61);
    const holes = Array.from({ length: 26 }, () => {
      const [u, a] = [rng.next() * 2 - 1, rng.next() * 6.283];
      const s = Math.sqrt(1 - u * u);
      return [s * Math.cos(a), u, s * Math.sin(a), 0.07 + rng.next() * 0.15];
    });
    return (x, y, z) => {
      const c = r(fbm(x * 2, y * 2, z * 2, 3) + 0.02);
      for (const [a, b, d, k] of holes) {
        const e = Math.hypot(x - a, y - b, z - d) / k;
        if (e < 1.12) return [c.multiplyScalar(e > 0.88 ? 1.12 : 0.76 + THREE.MathUtils.smoothstep(e, 0.3, 0.88) * 0.16)];
      }
      return [c];
    };
  },
  gold: () => {
    const r = ramp([[0.25, '#d69a4c'], [0.42, '#efc068'], [0.56, '#fadd8c'], [0.72, '#fff3c8']]);
    const lake = ramp([[0, '#7fd8c8'], [0.6, '#a9ecd8'], [1, '#fff6d8']]);
    // Dunes dorées et petits lacs de menthe.
    return (x, y, z) => {
      const pond = fbm(x * 2.3 + 4, y * 2.3, z * 2.3, 2);
      if (pond > 0.66) return [lake(1 - Math.min(1, (pond - 0.66) * 22))];
      return [r(fbm(x * 1.7, y * 1.7, z * 1.7, 3) + Math.sin((y + x * 0.4) * 17) * 0.028)];
    };
  },
};
const cloudSkin = () => {
  const white = col('#ffffff');
  return paintBall((x, y, z) => [white, THREE.MathUtils.smoothstep(fbm(x * 2.2 + 20, y * 4.4, z * 2.2), 0.55, 0.7) * 0.88], 256);
};

const SPHERE = new THREE.SphereGeometry(PLANET_R, 36, 24);
/** Air : liseré clair devant, lueur diffuse derrière. */
const AIR: Record<string, string> = { forest: '#c8f2cf', pasture: '#bfe8f7', hills: '#ffd9ae', fields: '#f6c6ea', mountains: '#d8d6f7', gold: '#ffeab0', desert: '#ffb48c' };
const airs = new Map<string, THREE.ShaderMaterial>();
function air(t: Terrain, back: boolean) {
  const key = t + back;
  let m = airs.get(key);
  if (!m) {
    m = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: col(AIR[t] ?? '#ffffff') } },
      vertexShader: 'varying vec3 vN; varying vec3 vV; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
      fragmentShader: back
        ? 'varying vec3 vN; varying vec3 vV; uniform vec3 uColor; void main() { float k = max(dot(-normalize(vN), normalize(vV)), 0.0); gl_FragColor = vec4(uColor, pow(k, 2.8) * 0.62);\n#include <colorspace_fragment>\n}'
        : 'varying vec3 vN; varying vec3 vV; uniform vec3 uColor; void main() { float k = 1.0 - max(dot(normalize(vN), normalize(vV)), 0.0); gl_FragColor = vec4(uColor, pow(k, 2.6) * 0.6);\n#include <colorspace_fragment>\n}',
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: back ? THREE.BackSide : THREE.FrontSide,
    });
    airs.set(key, m);
  }
  return m;
}
const mute = <T extends THREE.Object3D>(o: T) => ((o.raycast = () => {}), o);

/** Anneaux d'une géante : bandes fines, trouées, plus claires vers le milieu. */
const ringSkin = () => {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 4;
  const g = c.getContext('2d')!;
  const rng = new Rng(12);
  for (let x = 0; x < 256; x++) {
    const k = x / 255;
    const gap = Math.abs(k - 0.62) < 0.03 ? 0.08 : 1;
    const fine = 0.55 + 0.45 * Math.sin(x * 0.42) * Math.sin(x * 0.13) + (rng.next() - 0.5) * 0.25;
    const edge = Math.min(1, k * 9, (1 - k) * 9);
    g.fillStyle = `rgba(${255 - k * 20}, ${226 - k * 50}, ${182 - k * 40}, ${Math.max(0, Math.min(1, (0.45 + fine * 0.5) * gap * edge))})`;
    g.fillRect(x, 0, 1, 4);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
};
const RING = (() => {
  const g = new THREE.RingGeometry(PLANET_R * 1.16, PLANET_R * 1.56, 72, 1);
  const [p, uv] = [g.getAttribute('position'), g.getAttribute('uv')];
  for (let i = 0; i < p.count; i++) uv.setXY(i, (Math.hypot(p.getX(i), p.getY(i)) / PLANET_R - 1.16) / 0.4, 0.5);
  return g.rotateX(-Math.PI / 2);
})();

/** Petits modèles posés sur les planètes, assemblés en une seule forme par planète. */
const prop = {
  palm() {
    const k = new Kit();
    for (let i = 0; i < 4; i++) k.add(new THREE.CylinderGeometry(0.018, 0.023, 0.075, 7), '#a9794a', i * i * 0.007, 0.035 + i * 0.068, 0, 0, 0, -i * 0.09);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      k.add(new THREE.SphereGeometry(0.1, 8, 5).scale(1, 0.16, 0.34).translate(0.09, 0, 0).rotateZ(-0.35), i % 2 ? '#5fb544' : '#3f9340', 0.066, 0.29, 0, 0, a);
    }
    return k.merge();
  },
  islet() {
    const k = new Kit();
    k.add(puff(0.2, 5).scale(1.35, 0.26, 1), fade('#f0d690', '#fff0be', -0.02, 0.05));
    k.add(puff(0.12, 9).scale(1.3, 0.42, 1), '#7cc04c', 0.02, 0.03, 0);
    k.include(prop.palm().translate(-0.02, 0.06, 0));
    k.include(prop.palm().scale(0.72, 0.72, 0.72).rotateY(2.4).translate(0.12, 0.05, 0.03));
    return k.merge();
  },
  beacon() {
    const k = new Kit();
    k.add(puff(0.13, 3).scale(1.2, 0.35, 1), '#8f8b99');
    for (let i = 0; i < 4; i++) k.add(new THREE.CylinderGeometry(0.05 - i * 0.006, 0.056 - i * 0.006, 0.085, 12), i % 2 ? '#e5574a' : '#fff6e8', 0, 0.07 + i * 0.085, 0);
    k.add(new THREE.CylinderGeometry(0.03, 0.03, 0.05, 10), '#ffe27a', 0, 0.39, 0);
    k.add(new THREE.ConeGeometry(0.047, 0.05, 12), '#c9443a', 0, 0.44, 0);
    return k.merge();
  },
  crystals(seed: number) {
    const k = new Kit();
    const rng = new Rng(seed);
    const n = 4 + rng.int(3);
    for (let i = 0; i < n; i++) {
      const h = i ? 0.12 + rng.next() * 0.17 : 0.4;
      const w = i ? 0.035 + rng.next() * 0.02 : 0.062;
      const a = (i / n) * 6.283;
      const g = turned([[0, 0], [w * 0.8, 0], [w, h * 0.7], [0, h]], 6);
      k.add(g.toNonIndexed(), fade('#b878c6', i % 2 ? '#ffe9f7' : '#f9bfe6', 0, h), i ? Math.cos(a) * 0.075 : 0, -0.02, i ? Math.sin(a) * 0.075 : 0, i ? Math.sin(a) * 0.5 : 0, 0, i ? -Math.cos(a) * 0.5 : 0);
    }
    return k.merge();
  },
  rig() {
    const k = new Kit();
    k.add(box(0.2, 0.05, 0.16, 0.012), '#565a70', 0, 0.02, 0);
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.add(new THREE.CylinderGeometry(0.009, 0.012, 0.34, 6), '#f0a23a', x * 0.036, 0.2, z * 0.036, -z * 0.17, 0, x * 0.17);
    for (const y of [0.13, 0.23]) k.add(box(0.09 - y * 0.1, 0.014, 0.09 - y * 0.1, 0.004), '#d9822a', 0, y, 0);
    k.add(new THREE.CylinderGeometry(0.014, 0.014, 0.32, 8), '#cfd3e0', 0, 0.18, 0);
    k.add(new THREE.SphereGeometry(0.024, 10, 8), '#ff5a4a', 0, 0.38, 0);
    k.add(box(0.1, 0.09, 0.09, 0.015), '#8d93ad', 0.1, 0.08, 0.03);
    k.add(box(0.03, 0.03, 0.012, 0.004), '#ffe9a8', 0.1, 0.09, 0.078);
    return k.merge();
  },
  /** Ballon qui récolte le gaz des géantes. */
  balloon() {
    const k = new Kit();
    k.add(new THREE.SphereGeometry(0.12, 18, 12).scale(1.35, 0.92, 0.92), (x) => col(Math.floor((x + 1) * 13) % 2 ? '#fff3dc' : '#e5574a'), 0, 0.16, 0);
    k.add(box(0.12, 0.05, 0.06, 0.014), '#7d5a86', 0, 0.02, 0);
    for (const x of [-0.045, 0.045]) k.add(new THREE.CylinderGeometry(0.004, 0.004, 0.07, 4), '#584c66', x, 0.06, 0);
    return k.merge();
  },
  /** Vestige inconnu des planètes rares. */
  relic() {
    const k = new Kit();
    k.add(turned([[0, 0], [0.13, 0], [0.12, 0.04], [0, 0.04]], 6), '#a87525');
    k.add(new THREE.CylinderGeometry(0.035, 0.066, 0.34, 4), fade('#c98a24', '#fff0a6', -0.17, 0.17), 0, 0.2, 0, 0, 0.78);
    k.add(new THREE.OctahedronGeometry(0.06).scale(1, 1.4, 1), '#8dffe8', 0, 0.48, 0);
    return k.merge();
  },
};
const props = new Map<string, THREE.BufferGeometry>();
const once = (key: string, make: () => THREE.BufferGeometry) => {
  let g = props.get(key);
  if (!g) props.set(key, (g = make()));
  return g;
};

/** Pose un modèle debout sur la planète : `a` autour, `down` depuis le sommet. */
function plant(k: Kit, g: THREE.BufferGeometry, a: number, down: number, scale: number, turn = 0, up = -0.012) {
  const n = new THREE.Vector3(Math.sin(down) * Math.cos(a), Math.cos(down), Math.sin(down) * Math.sin(a));
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn));
  const c = g.clone().applyMatrix4(new THREE.Matrix4().compose(n.multiplyScalar(PLANET_R + up), q, new THREE.Vector3(scale, scale, scale)));
  c.deleteAttribute('uv');
  k.include(c);
}

/** Planète, centre à l'origine, avec son petit monde dessus ; la matière du sol est propre à chaque case. */
export function planetMesh(terrain: Terrain, id: number, ground: THREE.MeshStandardMaterial) {
  const g = new THREE.Group();
  const rng = new Rng(500 + id * 37);
  ground.map = kept(terrain, () => paintBall(SKINS[terrain]!()));
  ground.roughness = terrain === 'pasture' ? 0.45 : 0.85;
  const ball = new THREE.Mesh(SPHERE, ground);
  ball.rotation.set(0.25, terrain === 'hills' ? 0.9 + rng.next() * 0.8 : rng.next() * 6, 0.2);
  ball.castShadow = ball.receiveShadow = true;
  g.add(ball);

  const k = new Kit();
  // Places réparties en couronnes, sans se marcher dessus ; le sommet reste au numéro.
  const spread = (n: number, down: number, wide: number, put: (a: number, d: number, i: number) => void) => {
    const off = rng.next() * 6.283;
    for (let i = 0; i < n; i++) put(off + ((i + (rng.next() - 0.5) * 0.5) / n) * 6.283, down + (rng.next() - 0.5) * wide, i);
  };
  let glowing = 0;
  if (terrain === 'forest') {
    const tree = (i: number) => (i % 4 === 3 ? leafTree(i % 8 === 3 ? '#f0bd72' : '#a4d07a') : pineTree(i % 2 ? '#4a8a5c' : '#64a266'));
    spread(13, 0.82, 0.12, (a, d, i) => plant(k, tree(i), a, d, 0.5 + rng.next() * 0.16, i));
    spread(15, 1.12, 0.16, (a, d, i) => plant(k, i % 7 === 2 ? decor('hamlet') : tree(i + 1), a, d, i % 7 === 2 ? 0.62 : 0.55 + rng.next() * 0.2, -a + 1.57));
    spread(11, 1.45, 0.2, (a, d, i) => plant(k, tree(i), a, d, 0.46 + rng.next() * 0.14, i));
  } else if (terrain === 'mountains') {
    spread(6, 0.86, 0.1, (a, d, i) => plant(k, peakOf(i % 3, '#8f8aae', '#f4f2fb'), a, d, 0.36 + rng.next() * 0.1, i));
    spread(9, 1.18, 0.14, (a, d, i) => (i % 3 === 1 ? plant(k, once('rig', prop.rig), a, d, 0.95, -a + 1.57) : plant(k, peakOf(i % 3, '#8f8aae', '#f4f2fb'), a, d, 0.3 + rng.next() * 0.16, i)));
    spread(6, 1.5, 0.12, (a, d, i) => plant(k, peakOf((i + 1) % 3, '#8f8aae', '#f4f2fb'), a, d, 0.28 + rng.next() * 0.1, i));
  } else if (terrain === 'fields') {
    glowing = 0.26;
    for (const [n, d, s] of [[7, 0.84, 0.72], [9, 1.14, 0.95], [7, 1.45, 0.72]]) spread(n, d, 0.12, (a, dn, i) => plant(k, once(`gem${i % 4}`, () => prop.crystals(70 + (i % 4))), a, dn, s * (0.8 + rng.next() * 0.45), i));
  } else if (terrain === 'pasture') {
    spread(5, 0.98, 0.2, (a, d, i) => plant(k, i === 1 ? once('beacon', prop.beacon) : once('islet', prop.islet), a, d, 0.85 + rng.next() * 0.25, -a + 1.57));
    spread(4, 1.42, 0.16, (a, d, i) => plant(k, once('islet', prop.islet), a, d, 0.75, i));
  } else if (terrain === 'hills') {
    spread(4, 1.05, 0.2, (a, d) => plant(k, once('balloon', prop.balloon), a, d, 1, -a + 1.57, 0.09));
  } else if (terrain === 'gold') {
    glowing = 0.2;
    spread(5, 0.98, 0.1, (a, d) => plant(k, once('relic', prop.relic), a, d, 0.85, 0));
    spread(8, 1.3, 0.14, (a, d, i) => plant(k, peakOf(i % 3, '#d3964a', '#fff3c2'), a, d, 0.36 + rng.next() * 0.1, i));
  }
  const deco = new THREE.Mesh(k.merge(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: glowing ? 0.35 : 0.85, emissive: glowing ? (terrain === 'gold' ? '#c08a3c' : '#a85a9c') : '#000000', emissiveIntensity: glowing }));
  deco.receiveShadow = true;
  g.add(mute(deco));

  if (terrain === 'hills') {
    const ring = new THREE.Mesh(RING, new THREE.MeshStandardMaterial({ map: kept('ring', ringSkin), transparent: true, side: THREE.DoubleSide, roughness: 1, depthWrite: false }));
    ring.rotation.set(0.24, 0, 0.16);
    ring.receiveShadow = true;
    g.add(mute(ring));
  }
  if (terrain === 'forest' || terrain === 'pasture') {
    const clouds = new THREE.Mesh(SPHERE, new THREE.MeshStandardMaterial({ map: kept('clouds', cloudSkin), transparent: true, depthWrite: false, roughness: 1, opacity: 0.85 }));
    clouds.scale.setScalar(terrain === 'forest' ? 1.2 : 1.1);
    clouds.rotation.y = rng.next() * 6;
    clouds.renderOrder = 1;
    clouds.userData.fancy = true;
    g.userData.clouds = mute(clouds);
    g.add(clouds);
  }
  const rim = mute(new THREE.Mesh(SPHERE, air(terrain, false)));
  rim.scale.setScalar(1.015);
  const halo = mute(new THREE.Mesh(SPHERE, air(terrain, true)));
  halo.scale.setScalar(1.3);
  rim.userData.fancy = true;
  g.add(rim, halo);
  return g;
}
const peakOf = (i: number, low: string, high: string) =>
  once(`peak${low}${i}`, () => {
    const g = mountain(i).clone();
    const c = (g.getAttribute('color') as THREE.BufferAttribute).clone();
    const to = [col(low), col(high)];
    const mix = new THREE.Color();
    for (let n = 0; n < c.count; n++) {
      mix.lerpColors(to[0], to[1], THREE.MathUtils.clamp(c.getY(n) * 1.4, 0, 1));
      c.setXYZ(n, mix.r, mix.g, mix.b);
    }
    g.setAttribute('color', c);
    return g;
  });

/** Fusée couchée, nez vers +x. */
export const rocketMesh = (color: string) => piece(`rocket${color}`, () => rocket(color));
function rocket(color: string) {
  const k = new Kit();
  const hull = hullOf(color);
  const dark = shade(color, lightness(color) > 0.6 ? 0.72 : 0.7);
  const lay = (geo: THREE.BufferGeometry) => geo.rotateZ(-Math.PI / 2);
  k.add(lay(turned([[0, -0.2], [0.062, -0.2], [0.098, -0.08], [0.1, 0.06], [0.074, 0.18], [0, 0.18]], 16)), hull, 0, 0.13, 0);
  k.add(lay(turned([[0.0765, 0.172], [0.05, 0.25], [0.018, 0.3], [0, 0.306]], 16)), color, 0, 0.13, 0);
  k.add(lay(turned([[0.1, -0.055], [0.106, -0.045], [0.106, 0.005], [0.1, 0.015]], 16)), color, 0, 0.13, 0);
  k.add(lay(turned([[0, -0.25], [0.07, -0.25], [0.045, -0.19], [0, -0.19]], 14)), '#584c66', 0, 0.13, 0);
  for (const a of [0.6, 0.6 + (Math.PI * 2) / 3, 0.6 + (Math.PI * 4) / 3]) {
    const fin = new THREE.Shape([[-0.24, 0.05], [-0.07, 0.09], [-0.17, 0.2], [-0.28, 0.21]].map(([x, y]) => new THREE.Vector2(x, y)));
    k.add(new THREE.ExtrudeGeometry(fin, { depth: 0.022, bevelEnabled: false }).translate(0, 0, -0.011).rotateX(a), dark, 0, 0.13, 0);
  }
  // Hublot, tourné vers le joueur et vers le haut.
  k.add(new THREE.SphereGeometry(0.047, 14, 10), '#ffe9a8', 0.085, 0.185, 0.045);
  k.add(new THREE.TorusGeometry(0.047, 0.012, 6, 16), dark, 0.085, 0.185, 0.045, -0.75);
  return k;
}

/** Base : dôme vitré sur sa plateforme, serre et antenne. */
export const domeMesh = (color: string) => piece(`dome${color}`, () => dome(color));
function dome(color: string) {
  const k = new Kit();
  const hull = hullOf(color);
  k.add(turned([[0, 0], [0.2, 0], [0.23, 0.035], [0.215, 0.07], [0, 0.07]], 8), hull);
  k.add(turned([[0.165, 0.07], [0.16, 0.12], [0.125, 0.19], [0.07, 0.232], [0, 0.245]], 18), color);
  k.add(new THREE.TorusGeometry(0.168, 0.014, 6, 20), '#fff3d6', 0, 0.076, 0, Math.PI / 2);
  k.add(box(0.1, 0.105, 0.08, 0.015), hull, 0, 0.115, 0.15);
  k.add(box(0.05, 0.065, 0.02, 0.008), '#ffdf8a', 0, 0.105, 0.19);
  for (const s of [-1, 1]) k.add(new THREE.SphereGeometry(0.03, 10, 8), '#ffe9a8', s * 0.1, 0.165, 0.085);
  k.add(new THREE.CylinderGeometry(0.007, 0.009, 0.14, 6), '#584c66', -0.05, 0.29, -0.02);
  k.add(new THREE.SphereGeometry(0.022, 10, 8), '#ffcf5e', -0.05, 0.365, -0.02);
  return k;
}

/** Station orbitale : tour centrale, grand anneau et panneaux solaires. */
export const stationMesh = (color: string) => piece(`station${color}`, () => station(color));
function station(color: string) {
  const k = new Kit();
  const hull = hullOf(color);
  const dark = shade(color, 0.72);
  k.add(turned([[0, 0], [0.09, 0], [0.12, 0.05], [0.1, 0.13], [0.1, 0.3], [0.13, 0.34], [0.12, 0.42], [0, 0.42]], 14), hull);
  k.add(turned([[0.122, 0.42], [0.1, 0.49], [0.05, 0.55], [0, 0.57]], 14), color);
  k.add(new THREE.TorusGeometry(0.27, 0.05, 10, 30), color, 0, 0.2, 0, Math.PI / 2);
  k.add(new THREE.TorusGeometry(0.27, 0.053, 6, 30, 0.16), '#ffe9a8', 0, 0.2, 0, Math.PI / 2, 0, -1.2);
  for (let i = 0; i < 4; i++) k.add(box(0.2, 0.035, 0.045, 0.01), hull, Math.cos((i * Math.PI) / 2 + 0.785) * 0.17, 0.2, -Math.sin((i * Math.PI) / 2 + 0.785) * 0.17, 0, (i * Math.PI) / 2 + 0.785);
  for (const s of [-1, 1]) {
    k.add(box(0.13, 0.018, 0.018, 0.005), dark, s * 0.17, 0.38, 0);
    k.add(box(0.17, 0.014, 0.13, 0.005), '#33508f', s * 0.31, 0.38, 0, 0.5);
    for (const d of [-0.042, 0.042]) k.add(box(0.012, 0.018, 0.132, 0.004), '#9fc0f2', s * 0.31 + d, 0.381, 0, 0.5);
  }
  for (let i = 0; i < 5; i++) k.add(new THREE.SphereGeometry(0.019, 8, 6), '#ffe9a8', Math.sin(i * 0.6 - 1.2) * 0.122, 0.38, Math.cos(i * 0.6 - 1.2) * 0.122);
  k.add(new THREE.SphereGeometry(0.026, 10, 8), '#ffcf5e', 0, 0.59, 0);
  return k;
}

/** Vaisseau pirate : soucoupe noire, œil rouge. */
export const saucerMesh = () => piece('saucer', saucer);
function saucer() {
  const k = new Kit();
  k.add(turned([[0, -0.03], [0.1, -0.03], [0.2, 0.02], [0.19, 0.045], [0.09, 0.075], [0, 0.075]], 18), fade('#241d2e', '#4b3f5c', -0.03, 0.07));
  k.add(turned([[0.09, 0.07], [0.07, 0.125], [0, 0.145]], 14), '#e2483c');
  for (let i = 0; i < 6; i++) k.add(new THREE.SphereGeometry(0.02, 8, 6), '#ffb13d', Math.cos(i * 1.047) * 0.165, 0.048, Math.sin(i * 1.047) * 0.165);
  return k;
}

/** Lueur ronde ou spirale, dessinée une fois. */
const glows = new Map<string, THREE.CanvasTexture>();
export function glow(kind: 'halo' | 'spiral' | 'disk', color = '#ffffff') {
  const key = kind + color;
  let tex = glows.get(key);
  if (tex) return tex;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const rgb = new THREE.Color(color).getStyle().slice(4, -1);
  if (kind === 'halo') {
    const f = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    f.addColorStop(0, `rgba(${rgb},.95)`);
    f.addColorStop(0.35, `rgba(${rgb},.42)`);
    f.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = f;
    g.fillRect(0, 0, 256, 256);
  } else {
    g.translate(128, 128);
    const arms = kind === 'disk' ? 5 : 3;
    for (let a = 0; a < arms; a++) {
      g.rotate((Math.PI * 2) / arms);
      for (let i = 0; i < 90; i++) {
        const k = i / 90;
        const [ang, r] = [k * (kind === 'disk' ? 2.4 : 4.6), (kind === 'disk' ? 52 : 8) + k * (kind === 'disk' ? 66 : 108)];
        const s = 5 + (1 - k) * 13;
        const f = g.createRadialGradient(Math.cos(ang) * r, Math.sin(ang) * r, 0, Math.cos(ang) * r, Math.sin(ang) * r, s);
        f.addColorStop(0, `rgba(${rgb},${0.5 * (1 - k)})`);
        f.addColorStop(1, `rgba(${rgb},0)`);
        g.fillStyle = f;
        g.fillRect(-128, -128, 256, 256);
      }
    }
  }
  tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  glows.set(key, tex);
  return tex;
}

const flat = (size: number, map: THREE.Texture, o: Partial<THREE.MeshBasicMaterialParameters> = {}) =>
  new THREE.Mesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, ...o }));

/** Trou noir : boule sans lumière, anneau de feu qui tourne (`userData.spin`). */
export function blackHole() {
  const g = new THREE.Group();
  const halo = new THREE.Sprite(lifted(new THREE.SpriteMaterial({ map: glow('halo', '#ff9a4a'), transparent: true, opacity: 0.75, depthWrite: false })));
  halo.scale.setScalar(1.05);
  halo.position.y = 0.3;
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.2, 24, 16), lifted(new THREE.MeshBasicMaterial({ color: '#0b0714' })));
  ball.position.y = 0.3;
  const disk = flat(1.15, glow('disk', '#ffc06a'), { side: THREE.DoubleSide });
  lifted(disk.material as THREE.Material);
  disk.position.y = 0.3;
  const tilt = new THREE.Group();
  tilt.rotation.x = 0.35;
  tilt.add(disk);
  g.add(halo, ball, tilt);
  g.userData.spin = disk;
  return g;
}

/** Bouche du trou de ver. */
export function wormholeMesh() {
  const g = new THREE.Group();
  const swirl = flat(1.5, glow('spiral', '#7ff0e0'));
  const halo = flat(2, glow('halo', '#5b7cff'), { opacity: 0.55 });
  halo.position.y = -0.03;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.035, 8, 40).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#c9fff6', emissive: '#39bfae', emissiveIntensity: 0.8 }));
  g.add(halo, swirl, rim);
  g.userData.spin = swirl;
  return g;
}

/** Bouffée de gaz : un rond doux, déchiré par le bruit. */
const gas = (seed: number) => {
  const n = 160;
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d')!;
  const img = g.createImageData(n, n);
  for (let y = 0, o = 0; y < n; y++)
    for (let x = 0; x < n; x++, o += 4) {
      const [u, v] = [(x / n) * 2 - 1, (y / n) * 2 - 1];
      const w = fbm(u * 1.6 + seed, v * 1.6, seed * 3) * 1.5;
      const f = fbm(u * 2.4 + w, v * 2.4 + w, seed);
      const k = Math.max(0, 1 - Math.hypot(u, v) - (0.55 - f) * 0.9);
      const lit = 0.72 + 0.28 * THREE.MathUtils.smoothstep(f, 0.35, 0.7);
      img.data[o] = img.data[o + 1] = img.data[o + 2] = 255 * lit;
      img.data[o + 3] = 255 * Math.min(1, k * 1.7) * Math.min(1, (1 - Math.hypot(u, v)) * 4 > 0 ? (1 - Math.hypot(u, v)) * 4 : 0);
    }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
};

/** Nébuleuse qui cache un système : nuages colorés et jeunes étoiles prises dedans. */
export function nebula(id: number) {
  const g = new THREE.Group();
  const rng = new Rng(900 + id);
  const tints = [['#a48fe8', '#f3a5cf', '#ffd0a6'], ['#8fa9ee', '#bd9bea', '#f7b4da'], ['#86c9dc', '#9f9cec', '#dfa8ea']][id % 3];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * 6.283 + rng.next() * 0.5;
    const r = i < 3 ? 0.2 : 0.62;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: kept(`gas${i % 4}`, () => gas(3 + (i % 4) * 5)), color: tints[i % 3], transparent: true, opacity: i < 3 ? 0.95 : 0.8, depthWrite: false, rotation: rng.next() * 6 }));
    s.position.set(Math.cos(a) * r, -0.15 + rng.next() * 0.35, Math.sin(a) * r);
    s.scale.setScalar(1.35 + rng.next() * 0.55);
    g.add(mute(s));
  }
  for (let i = 0; i < 4; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: kept('spark', spark), color: i % 2 ? '#fff0c8' : '#ffffff', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    s.position.set((rng.next() - 0.5) * 1.2, 0.35 + rng.next() * 0.2, (rng.next() - 0.5) * 1.2);
    s.scale.setScalar(0.22 + rng.next() * 0.28);
    g.add(mute(s));
  }
  return g;
}

/** Étoile à quatre branches. */
function spark() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.translate(64, 64);
  const f = g.createRadialGradient(0, 0, 0, 0, 0, 40);
  f.addColorStop(0, 'rgba(255,255,255,1)');
  f.addColorStop(0.18, 'rgba(255,255,255,.55)');
  f.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = f;
  g.fillRect(-64, -64, 128, 128);
  g.fillStyle = 'rgba(255,255,255,.9)';
  for (let i = 0; i < 4; i++) {
    g.rotate(Math.PI / 2);
    g.beginPath();
    g.moveTo(-3, 0);
    g.quadraticCurveTo(0, -8, 0, -62);
    g.quadraticCurveTo(0, -8, 3, 0);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export const SKY = '#1b1a4d';
const GLSL_FBM = `
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.1; a *= 0.46; } return s; }`;
const SKY_SIZE = 66;
/** Le ciel peint se prolonge en miroir, sans raccord, jusqu'à se fondre dans la nuit. */
const SKY_REACH = 11;
const STAR_FIELD = 58;

/** Fond du ciel, calculé une seule fois : grands voiles de gaz, sillons de poussière. */
function bakeSky(renderer: THREE.WebGLRenderer) {
  const target = new THREE.WebGLRenderTarget(1536, 1536, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  target.texture.wrapS = target.texture.wrapT = THREE.MirroredRepeatWrapping;
  const quad = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `varying vec2 vUv; ${GLSL_FBM}
        void main() {
          vec2 p = (vUv - 0.5) * 7.0;
          vec2 q = vec2(fbm(p * 0.55 + 1.7), fbm(p * 0.55 + 8.3));
          float f = fbm(p * 0.6 + q * 1.7);
          float g = fbm(p * 0.7 - q * 1.4 + 14.0);
          float h = fbm(p * 0.4 + 31.0);
          // De l'indigo à la prune, avec des nuages mauves, un peu de rose et de bleu canard.
          vec3 c = mix(vec3(0.022, 0.022, 0.092), vec3(0.052, 0.044, 0.165), smoothstep(0.3, 0.7, h));
          c = mix(c, vec3(0.135, 0.085, 0.300), smoothstep(0.36, 0.68, f) * 0.95);
          c = mix(c, vec3(0.040, 0.160, 0.270), smoothstep(0.46, 0.72, g) * 0.75);
          c += vec3(0.300, 0.105, 0.190) * pow(smoothstep(0.46, 0.76, f * 0.62 + q.x * 0.5), 1.5);
          c += vec3(0.300, 0.165, 0.090) * pow(smoothstep(0.54, 0.82, f * 0.6 + q.y * 0.5), 2.0);
          // Les nuages se posent en couches, bord clair en haut.
          c *= 0.94 + 0.12 * smoothstep(0.02, 0.0, abs(fract(f * 5.0) - 0.5) - 0.46);
          gl_FragColor = vec4(sqrt(clamp(c, 0.0, 1.0)), 1.0);
        }`,
      depthTest: false,
      depthWrite: false,
    }),
  );
  quad.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(quad);
  renderer.setRenderTarget(target);
  renderer.render(scene, new THREE.Camera());
  renderer.setRenderTarget(null);
  quad.geometry.dispose();
  quad.material.dispose();
  return target;
}

/** Grande raie stellaire : glisse sous les planètes en battant lentement des ailes. */
function rayGeometry() {
  const g = new THREE.PlaneGeometry(2, 1, 24, 10).rotateX(-Math.PI / 2);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const [u, v] = [p.getX(i), p.getZ(i) * 2];
    const a = Math.abs(u);
    // Avant arrondi, ailes en flèche, arrière creusé.
    const front = -0.62 * Math.cos(a * 1.35) + a * 0.22;
    const back = 0.5 * (1 - a) ** 1.5 + a * 0.2 - 0.02;
    p.setXYZ(i, u, 0.1 * (1 - a) ** 2 * (1 - v * v), front + ((v + 1) / 2) * (back - front));
  }
  return g;
}

/** Tout ce qui vit autour du plateau. `update` : à chaque image, en secondes. */
export function heavens(renderer: THREE.WebGLRenderer) {
  const group = new THREE.Group();
  const life = new THREE.Group();
  const uTime = { value: 0 };
  const target = bakeSky(renderer);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(SKY_SIZE * SKY_REACH, SKY_SIZE * SKY_REACH).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      uniforms: { uSky: { value: target.texture }, uTime, uNight: { value: col(SKY) } },
      vertexShader: `varying vec2 vUv; void main() { vUv = (uv - 0.5) * ${SKY_REACH}.0 + 0.5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      // Les voiles respirent à peine : on décale la lecture, on ne recalcule rien.
      fragmentShader: `varying vec2 vUv; uniform sampler2D uSky; uniform float uTime; uniform vec3 uNight;
        void main() {
          vec2 w = vec2(sin(vUv.y * 9.0 + uTime * 0.11), cos(vUv.x * 8.0 + uTime * 0.09)) * 0.0035;
          vec3 c = texture2D(uSky, vUv + w).rgb; c *= c;
          c *= 1.0 + 0.12 * sin(uTime * 0.25 + vUv.x * 6.0 + vUv.y * 4.0);
          c = mix(c, uNight, smoothstep(0.75, 3.2, length(vUv - 0.5)));
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    }),
  );
  floor.position.y = -6;
  group.add(floor);

  // Étoiles à plusieurs profondeurs, qui scintillent chacune à son rythme.
  const rng = new Rng(77);
  const n = 1500;
  const [pos, look, tint] = [new Float32Array(n * 3), new Float32Array(n * 2), new Float32Array(n * 3)];
  const hues = ['#fff8ea', '#dfe6ff', '#ffe6bf', '#ffd6e4', '#fff1cf'].map(col);
  for (let i = 0; i < n; i++) {
    const big = i % 24 === 0;
    pos.set([(rng.next() - 0.5) * STAR_FIELD, -5.6 + rng.next() * 3.6, (rng.next() - 0.5) * STAR_FIELD], i * 3);
    look.set([big ? 0.5 + rng.next() * 0.45 : 0.1 + rng.next() * 0.2, rng.next() * 40], i * 2);
    hues[rng.int(hues.length)].toArray(tint, i * 3);
  }
  const stars = new THREE.BufferGeometry();
  stars.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  stars.setAttribute('look', new THREE.BufferAttribute(look, 2));
  stars.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
  const uScale = { value: 800 };
  const twinkle = new THREE.ShaderMaterial({
        uniforms: { uTime, uScale, uMap: { value: kept('spark', spark) } },
        vertexShader: `attribute vec2 look; attribute vec3 tint; varying vec3 vTint; varying float vA; uniform float uTime, uScale;
          void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); vTint = tint;
            float k = 0.5 + 0.5 * sin(uTime * (0.7 + fract(look.y) * 1.8) + look.y * 6.0);
            vA = (0.45 + 0.55 * k) * (1.0 - smoothstep(${STAR_FIELD.toFixed(1)}, ${(STAR_FIELD * 2.4).toFixed(1)}, length((modelMatrix * vec4(position, 1.0)).xz))); gl_PointSize = look.x * (0.8 + 0.3 * k) * uScale / -p.z; gl_Position = projectionMatrix * p; }`,
        fragmentShader: `varying vec3 vTint; varying float vA; uniform sampler2D uMap;
          void main() { gl_FragColor = vec4(vTint, texture2D(uMap, gl_PointCoord).a * vA);
          #include <colorspace_fragment>
          }`,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
  });
  // Le même champ d'étoiles, répété tout autour ; les plus lointaines s'éteignent.
  for (let x = -2; x <= 2; x++)
    for (let z = -2; z <= 2; z++) {
      const field = new THREE.Points(stars, twinkle);
      field.position.set(x * STAR_FIELD, 0, z * STAR_FIELD);
      group.add(field);
    }

  // Au loin : deux galaxies et une géante dans la pénombre.
  const far: THREE.Object3D[] = [];
  for (const [x, z, s, c, tilt] of [[-11, -5, 7, '#b79bff', 0.5], [11.5, 7, 8.5, '#7fd4ff', -0.4], [-9, 12, 5, '#ffb3d9', 0.3]] as [number, number, number, string, number][]) {
    const holder = new THREE.Group();
    holder.position.set(x, -4.4, z);
    holder.rotation.set(tilt, 0, tilt * 0.6);
    const disc = flat(s, glow('spiral', c), { opacity: 0.6, blending: THREE.AdditiveBlending });
    const core = flat(s * 0.42, glow('halo', '#fff0dc'), { opacity: 0.75, blending: THREE.AdditiveBlending });
    core.position.y = 0.02;
    holder.add(disc, core);
    far.push(disc);
    group.add(holder);
  }
  for (const [x, z, r, t] of [[14.5, -10.5, 2.9, 'pasture'], [-15, 5, 1.6, 'fields']] as [number, number, number, Terrain][]) {
    const moon = new THREE.Mesh(SPHERE, new THREE.MeshStandardMaterial({ map: kept(t, () => paintBall(SKINS[t]!())), color: '#7f7fb8', roughness: 1 }));
    moon.position.set(x, -4.2 - r * 0.4, z);
    moon.scale.setScalar(r / PLANET_R);
    const h = new THREE.Mesh(SPHERE, air(t, true));
    h.scale.setScalar(1.25);
    moon.add(h);
    far.push(moon);
    group.add(moon);
  }

  // Raies stellaires.
  const wing = rayGeometry();
  const rays = [['#5cc9ff', '#2a2f8f', 9, 0.05, 0], ['#ff9be0', '#4a2a8c', 7.4, -0.043, 2.2], ['#8dffe0', '#1f4b86', 10.5, 0.036, 4.1]].map(([a, b, radius, speed, phase]) => {
    const m = new THREE.Mesh(
      wing,
      new THREE.ShaderMaterial({
        uniforms: { uTime, uPhase: { value: phase }, uA: { value: col(a as string) }, uB: { value: col(b as string) } },
        vertexShader: `varying vec2 vP; uniform float uTime, uPhase;
          void main() { vec3 p = position; float a = abs(p.x); vP = p.xz;
            p.y += sin(uTime * 1.5 + uPhase - a * 2.4) * a * a * 0.42;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
        fragmentShader: `varying vec2 vP; uniform float uTime, uPhase; uniform vec3 uA, uB;
          void main() { float a = abs(vP.x);
            vec3 c = mix(uB, uA, smoothstep(0.25, 1.0, a) * 0.85 + smoothstep(-0.2, -0.62, vP.y) * 0.4);
            vec2 g = fract(vec2(a * 6.0, vP.y * 6.0)) - 0.5;
            float dots = smoothstep(0.2, 0.08, length(g)) * smoothstep(0.85, 0.2, a);
            c += uA * dots * (0.55 + 0.45 * sin(uTime * 2.0 - a * 7.0 + uPhase));
            gl_FragColor = vec4(c, 0.92);
            #include <colorspace_fragment>
          }`,
        side: THREE.DoubleSide,
        transparent: true,
      }),
    );
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.025, 1.1, 6).rotateX(Math.PI / 2).translate(0, 0, 0.95), new THREE.MeshBasicMaterial({ color: a as string, transparent: true, opacity: 0.8 }));
    m.add(tail);
    life.add(m);
    return { m, radius: radius as number, speed: speed as number, phase: phase as number };
  });

  // Comètes : une traînée étirée, de temps en temps.
  const streak = (() => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 32;
    const g = c.getContext('2d')!;
    for (let x = 0; x < 256; x++) {
      const k = (x / 255) ** 2.2;
      const w = 1 + k * 11;
      const f = g.createLinearGradient(0, 16 - w, 0, 16 + w);
      f.addColorStop(0, 'rgba(160,220,255,0)');
      f.addColorStop(0.5, `rgba(235,248,255,${k * Math.min(1, (255 - x) / 8)})`);
      f.addColorStop(1, 'rgba(160,220,255,0)');
      g.fillStyle = f;
      g.fillRect(x, 0, 1, 32);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const comets = [[11, 0], [17, 6]].map(([every, shift]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(5, 0.45).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: streak, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    m.position.y = -3;
    m.visible = false;
    life.add(m);
    return { m, every, shift };
  });
  group.add(life);
  group.traverse((o) => void mute(o));

  return {
    group,
    life,
    /** Pixels par unité à une unité de distance : garde aux étoiles la même taille à toutes les résolutions. */
    scale: (v: number) => void (uScale.value = v),
    update(t: number) {
      uTime.value = t;
      far.forEach((o, i) => (o.rotation.y = t * (i < 3 ? 0.02 : 0.012)));
      for (const r of rays) {
        const a = r.phase + t * r.speed;
        const at = (x: number) => [Math.cos(x) * r.radius, Math.sin(x * 1.0) * r.radius * 1.05 + Math.sin(x * 3) * 1.2];
        const [[x, z], [x2, z2]] = [at(a), at(a + Math.sign(r.speed) * 0.02)];
        r.m.position.set(x, -1.9 + Math.sin(t * 0.4 + r.phase) * 0.25, z);
        r.m.rotation.set(0, Math.atan2(-(x2 - x), -(z2 - z)), Math.sin(t * 0.3 + r.phase) * 0.12);
      }
      for (const { m, every, shift } of comets) {
        const k = (t + shift) / every;
        const f = (k % 1) * every;
        m.visible = f < 2.4;
        const a = hash(Math.floor(k), shift, 3) * 6.283;
        const side = (hash(Math.floor(k), shift, 9) - 0.5) * 16;
        const run = (f / 2.4 - 0.5) * 34;
        m.position.set(Math.cos(a) * run - Math.sin(a) * side, -3, Math.sin(a) * run + Math.cos(a) * side);
        m.rotation.y = -a;
      }
    },
    dispose: () => target.dispose(),
  };
}

/** Champs d'astéroïdes, sous les couloirs de vol. */
export function asteroids(spots: { x: number; y: number }[], y: number) {
  const n = spots.length * 5;
  const rock = puff(1, 23, 1);
  const m = new THREE.InstancedMesh(rock, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, flatShading: true }), n);
  const rng = new Rng(41);
  const [mx, q, e] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Euler()];
  const tones = ['#8b7fa8', '#a08aa0', '#6f6c96', '#b59a92'].map(col);
  for (let i = 0; i < n; i++) {
    const s = spots[Math.floor(i / 5)];
    const r = i % 5 ? 0.05 + rng.next() * 0.09 : 0.17 + rng.next() * 0.1;
    const [a, d] = [rng.next() * 6.283, i % 5 ? 0.3 + rng.next() * 0.55 : rng.next() * 0.2];
    q.setFromEuler(e.set(rng.next() * 6, rng.next() * 6, rng.next() * 6));
    m.setMatrixAt(i, mx.compose(new THREE.Vector3(s.x + Math.cos(a) * d, y - 0.5 - rng.next() * 0.5, s.y + Math.sin(a) * d), q, new THREE.Vector3(r, r * (0.7 + rng.next() * 0.3), r)));
    m.setColorAt(i, tones[rng.int(tones.length)]);
  }
  m.userData.fancy = true;
  return mute(m);
}

/** Étoile mourante, au centre de la carte. */
export function deadStar() {
  const g = new THREE.Group();
  const r = ramp([[0.3, '#e07a52'], [0.45, '#f5a463'], [0.6, '#ffcf86'], [0.75, '#fff0c4']]);
  const ball = new THREE.Mesh(SPHERE, new THREE.MeshBasicMaterial({ map: kept('star', () => paintBall((x, y, z) => [r(fbm(x * 1.9 + fbm(x * 1.5, y * 1.5, z * 1.5, 3) * 1.6, y * 1.9, z * 1.9, 3))], 256)) }));
  ball.scale.setScalar(0.62);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow('halo', '#ffb070'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.75 }));
  halo.scale.setScalar(3);
  g.add(halo, ball);
  g.traverse((o) => void mute(o));
  g.userData.clouds = ball;
  return g;
}

/** Flamme d'un réacteur, à l'arrière d'une fusée. */
export function flame() {
  const g = new THREE.Group();
  for (const [c, r, l, o] of [['#ff8a2c', 0.055, 0.24, 0.75], ['#fff0b0', 0.03, 0.14, 1]] as [string, number, number, number][]) {
    const m = new THREE.Mesh(new THREE.ConeGeometry(r, l, 12).rotateZ(Math.PI / 2).translate(-l / 2, 0, 0), lifted(new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, blending: THREE.AdditiveBlending })));
    g.add(m);
  }
  g.position.set(-0.24, 0.13, 0);
  return g;
}

/** Lueur posée sous une base ou une station, à la couleur du joueur. */
export function groundGlow(color: string) {
  return mute(flat(1.15, glow('halo', color), { opacity: 0.6, blending: THREE.AdditiveBlending }));
}
export function trailPuff(color: string) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow('halo', color), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  return mute(s);
}

/** Constellations : de fins traits entre les points de passage. */
export function laneLines(pairs: [{ x: number; y: number }, { x: number; y: number }][], y: number) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pairs.flatMap(([a, b]) => [a.x + (b.x - a.x) * 0.16, y, a.y + (b.y - a.y) * 0.16, a.x + (b.x - a.x) * 0.84, y, a.y + (b.y - a.y) * 0.84])), 3));
  return mute(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: '#aebcff', transparent: true, opacity: 0.2, depthWrite: false })));
}

/** Points de passage : discrets partout, cerclés là où une base peut se fonder. */
export function laneDots(points: { x: number; y: number }[], y: number) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(points.flatMap((p) => [p.x, y, p.y])), 3));
  const m = new THREE.Points(geo, new THREE.PointsMaterial({ map: glow('halo'), color: '#c3cdff', size: 0.26, transparent: true, opacity: 0.8, depthWrite: false }));
  m.raycast = () => {};
  return m;
}
export function siteRing() {
  const m = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.018, 6, 28).rotateX(Math.PI / 2), SITE);
  m.raycast = () => {};
  return m;
}
const SITE = lifted(new THREE.MeshBasicMaterial({ color: '#ffe9a8', transparent: true, opacity: 0.85 }));
