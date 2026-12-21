// Plateau en Three.js : île low-poly, cases en dalles, pièces des joueurs,
// marqueurs de construction et animations (dés, production, pose, brume).

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng } from '../../shared/board';
import type { Board, GameEvent, GameView, Resource, Terrain } from '../../shared/types';
import { RESOURCE_COLOR, RESOURCE_LABEL, TRACK_COLOR, TRACKS } from '../../shared/types';

export type Mode =
  | { kind: 'none' }
  | { kind: 'settlement' | 'city'; vertices: number[] }
  | { kind: 'road'; edges: number[]; shipEdges?: number[] }
  | { kind: 'robber'; tiles: number[] }
  /** Choix libre d'un sommet (chevaliers, remparts…) ; `high` : au-dessus des pièces. */
  | { kind: 'vertex'; vertices: number[]; high?: boolean };

export interface BoardHandlers {
  /** `touch` : au doigt, l'interface demande de confirmer avant de poser. */
  onVertex(id: number, touch?: boolean): void;
  onEdge(id: number, touch?: boolean): void;
  onTile(id: number, touch?: boolean): void;
}

const TOP = 0.32; // hauteur du dessus des cases
// Les teintes du logo : verts francs, blé doré, roche froide, terre chaude.
const PALETTE: Record<Terrain, { top: string; body: string; side: string }> = {
  fields: { top: '#efb53c', body: '#d9a546', side: '#94602f' },
  forest: { top: '#5f9440', body: '#6a9a4c', side: '#6f4a30' },
  pasture: { top: '#9cc24b', body: '#9abb5c', side: '#805835' },
  hills: { top: '#dc8450', body: '#cc7d51', side: '#86492d' },
  mountains: { top: '#a7a9a4', body: '#a8a49b', side: '#666468' },
  desert: { top: '#c8a17c', body: '#b69379', side: '#785646' },
  gold: { top: '#94bd55', body: '#8cb157', side: '#805835' },
  fog: { top: '#e6e3dc', body: '#cbc7c0', side: '#a19b96' },
  sea: { top: '#2f97b8', body: '#2f97b8', side: '#2f97b8' },
};

const matCache = new Map<string, THREE.MeshStandardMaterial>();
function mat(color: string, opts: Partial<THREE.MeshStandardMaterialParameters> = {}) {
  const key = color + JSON.stringify(opts);
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.85, metalness: 0, ...opts });
    matCache.set(key, m);
  }
  return m;
}

function hexPrism(radius: number, height: number) {
  const g = new THREE.CylinderGeometry(radius, radius, height, 6, 1);
  g.rotateY(Math.PI / 2);
  return g;
}

/** Galet hexagonal : coins arrondis et arête douce, posé de y = 0 à y = height. */
function pebbleHex(radius: number, height: number, corner: number, bevel: number) {
  const r = radius - bevel;
  const at = (k: number) => new THREE.Vector2(Math.cos((k * Math.PI) / 3) * r, Math.sin((k * Math.PI) / 3) * r);
  const shape = new THREE.Shape();
  for (let k = 0; k < 6; k++) {
    const c = at(k);
    const from = c.clone().lerp(at(k - 1), corner);
    const to = c.clone().lerp(at(k + 1), corner);
    if (k) shape.lineTo(from.x, from.y);
    else shape.moveTo(from.x, from.y);
    shape.quadraticCurveTo(c.x, c.y, to.x, to.y);
  }
  shape.closePath();
  const flat = new THREE.ExtrudeGeometry(shape, { depth: height - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 4, curveSegments: 5 });
  flat.translate(0, 0, bevel);
  flat.rotateX(-Math.PI / 2);
  // Normales lissées, et texture projetée d'en haut.
  const g = mergeVertices(flat.deleteAttribute('normal').deleteAttribute('uv'), 1e-3);
  g.computeVertexNormals();
  const pos = g.getAttribute('position');
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) uv.set([pos.getX(i) / 2 + 0.5, pos.getZ(i) / 2 + 0.5], i * 2);
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/** Forme tournée au profil adouci : un cône dont la pointe et l'ourlet sont ronds. */
function softCone(radius: number, height: number, tip = 0.22, segments = 12) {
  const pts = [
    [0, 0.02], [radius * 0.72, 0], [radius * 0.94, height * 0.04], [radius, height * 0.13], [radius * 0.93, height * 0.24],
    [radius * (0.42 + tip * 0.5), height * 0.66], [radius * tip, height * 0.92], [radius * tip * 0.55, height * 0.985], [0, height],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const g = new THREE.LatheGeometry(pts, segments);
  g.deleteAttribute('uv');
  return g;
}

const GEO = {
  shipHull: (() => {
    const g = new THREE.BoxGeometry(0.42, 0.1, 0.16);
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      // Coque effilée à l'avant et resserrée en bas.
      if (p.getY(i) < 0) p.setZ(i, p.getZ(i) * 0.55);
      if (p.getX(i) > 0) p.setZ(i, p.getZ(i) * 0.35);
    }
    g.computeVertexNormals();
    return g;
  })(),
  shipMast: new THREE.CylinderGeometry(0.012, 0.012, 0.36, 5),
  sail: (() => {
    // Une voile gonflée : un quart de cylindre, plus large en bas.
    const g = new THREE.PlaneGeometry(0.26, 0.26, 6, 4);
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) / 0.13;
      p.setX(i, p.getX(i) * (1 - (p.getY(i) + 0.13) * 1.1));
      p.setZ(i, (1 - u * u) * 0.055);
    }
    g.rotateY(Math.PI / 2);
    g.computeVertexNormals();
    return g;
  })(),
  flag: new THREE.BoxGeometry(0.1, 0.05, 0.01),
  trunk: new THREE.CylinderGeometry(0.025, 0.035, 0.1, 5),
  tree: new THREE.ConeGeometry(0.11, 0.3, 5),
  tree2: new THREE.ConeGeometry(0.08, 0.2, 5),
  sheepBody: new THREE.IcosahedronGeometry(0.075, 0),
  sheepHead: new THREE.BoxGeometry(0.045, 0.05, 0.05),
  bush: new THREE.IcosahedronGeometry(0.07, 0),
  bale: new THREE.BoxGeometry(0.22, 0.07, 0.1),
  brick: new THREE.CylinderGeometry(0.13, 0.17, 0.12, 6),
  brickTop: new THREE.CylinderGeometry(0.07, 0.11, 0.1, 6),
  peak: new THREE.ConeGeometry(0.28, 0.55, 5),
  peakSmall: new THREE.ConeGeometry(0.18, 0.34, 5),
  snow: new THREE.ConeGeometry(0.1, 0.2, 5),
  rock: new THREE.DodecahedronGeometry(0.07, 0),
  token: pebbleHex(0.35, 0.075, 0.25, 0.018),
  tokenTop: pebbleHex(0.31, 0.04, 0.25, 0.01),
  tokenFace: new THREE.PlaneGeometry(0.58, 0.58),
  slab: pebbleHex(0.96, 0.17, 0.2, 0.05),
  earth: pebbleHex(0.93, 0.24, 0.2, 0.05),
  beach: pebbleHex(1.09, 0.16, 0.24, 0.05),
  road: new RoundedBoxGeometry(0.6, 0.1, 0.13, 3, 0.035),
  door: new RoundedBoxGeometry(0.055, 0.085, 0.02, 2, 0.008),
  window: new RoundedBoxGeometry(0.045, 0.045, 0.02, 2, 0.008),
  chimney: new RoundedBoxGeometry(0.045, 0.12, 0.045, 2, 0.01),
  houseBody: new RoundedBoxGeometry(0.24, 0.17, 0.22, 3, 0.03),
  houseRoof: gable(0.3, 0.29, 0.23),
  cityBody: new RoundedBoxGeometry(0.36, 0.19, 0.26, 3, 0.03),
  cityTower: new RoundedBoxGeometry(0.17, 0.34, 0.17, 3, 0.03),
  cityRoof: new THREE.ConeGeometry(0.155, 0.15, 4),
  vertexMarker: new THREE.CylinderGeometry(0.12, 0.12, 0.05, 24),
  edgeMarker: new RoundedBoxGeometry(0.5, 0.05, 0.1, 3, 0.024),
  hull: new THREE.CylinderGeometry(0.2, 0.13, 0.1, 4, 1),
  mast: new THREE.CylinderGeometry(0.012, 0.012, 0.38, 4),
  mist: new THREE.SphereGeometry(0.2, 7, 5),
  cloak: new THREE.ConeGeometry(0.13, 0.36, 6),
  hood: new THREE.IcosahedronGeometry(0.08, 0),
  plank: new RoundedBoxGeometry(0.42, 0.045, 0.12, 2, 0.015),
  pile: new THREE.CylinderGeometry(0.03, 0.03, 0.26, 8),
  knightBase: new THREE.CylinderGeometry(0.14, 0.155, 0.045, 20),
  knightBody: new THREE.CapsuleGeometry(0.085, 0.1, 6, 14),
  knightHead: new THREE.SphereGeometry(0.078, 14, 10),
  knightShield: new THREE.CylinderGeometry(0.085, 0.085, 0.03, 6),
  wallSide: new THREE.BoxGeometry(0.5, 0.12, 0.06),
  wallTower: new THREE.CylinderGeometry(0.06, 0.07, 0.18, 6),
  metroTower: new THREE.CylinderGeometry(0.075, 0.09, 0.62, 6),
  metroRoof: new THREE.ConeGeometry(0.13, 0.22, 6),
  merchantBody: new THREE.ConeGeometry(0.12, 0.34, 7),
  merchantHat: new THREE.CylinderGeometry(0.1, 0.1, 0.03, 9),
};

/** Déforme légèrement une géométrie, sommets fusionnés, pour un rendu moins « primitive ». */
function rough(geo: THREE.BufferGeometry, amount: number, seed: number, keepBase = true) {
  const g = mergeVertices(geo.deleteAttribute('normal').deleteAttribute('uv'));
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  g.computeBoundingBox();
  const minY = g.boundingBox!.min.y;
  const rng = new Rng(seed);
  for (let i = 0; i < p.count; i++) {
    if (keepBase && p.getY(i) - minY < 1e-4) continue;
    p.setXYZ(i, p.getX(i) + (rng.next() - 0.5) * amount, p.getY(i) + (rng.next() - 0.5) * amount * 0.6, p.getZ(i) + (rng.next() - 0.5) * amount);
  }
  g.computeVertexNormals();
  return g;
}

/** Facettes nettes, pour la roche : chaque triangle garde sa propre normale. */
function facet(geo: THREE.BufferGeometry) {
  const g = geo.toNonIndexed();
  g.computeVertexNormals();
  return g;
}

/** Ruban ondulant posé à plat, d'un bord à l'autre de la case (ruisseau et ses rives). */
function ribbon(width: number, height: number) {
  const mid = (x: number) => 0.53 + Math.sin(x * 5.2) * 0.045;
  const pts: THREE.Vector2[] = [];
  const n = 16;
  // Les bouts suivent la pente des bords de l'hexagone.
  const end = (z: number) => (0.81 - z * 0.5) / 0.866;
  for (let i = 0; i <= n; i++) {
    const x = -0.62 + (1.24 * i) / n;
    const z = mid(x) - width / 2;
    pts.push(new THREE.Vector2(i === 0 ? -end(z) : i === n ? end(z) : x, -z));
  }
  for (let i = n; i >= 0; i--) {
    const x = -0.56 + (1.12 * i) / n;
    const z = mid(x) + width / 2;
    pts.push(new THREE.Vector2(i === 0 ? -end(z) : i === n ? end(z) : x, -z));
  }
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: height, bevelEnabled: false });
  g.rotateX(-Math.PI / 2);
  return g;
}

/** Toit à deux pans, faîte dans l'axe des x. */
function gable(length: number, depth: number, height: number) {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-depth / 2, 0), new THREE.Vector2(depth / 2, 0), new THREE.Vector2(0, height)]), { depth: length, bevelEnabled: false });
  g.translate(0, 0, -length / 2);
  g.rotateY(Math.PI / 2);
  return g;
}

/** Coque un peu plus grande que la forme : vue de dos, elle dessine le contour. */
const HULLS = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();
function hullOf(geo: THREE.BufferGeometry) {
  let g = HULLS.get(geo);
  if (!g) {
    g = mergeVertices(geo.clone().deleteAttribute('normal').deleteAttribute('uv'), 1e-3);
    g.computeVertexNormals();
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + n.getX(i) * 0.022, p.getY(i) + n.getY(i) * 0.022, p.getZ(i) + n.getZ(i) * 0.022);
    HULLS.set(geo, g);
  }
  return g;
}

/** Contour des pièces : crème autour des couleurs vives, brun autour du blanc. Aucun terrain ne les avale. */
const RIMS = {
  light: new THREE.MeshBasicMaterial({ color: '#fff3d6', side: THREE.BackSide }),
  dark: new THREE.MeshBasicMaterial({ color: '#3a2417', side: THREE.BackSide }),
};
function outline(obj: THREE.Object3D, color: string) {
  const { r, g, b } = new THREE.Color(color);
  const rim = 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.6 ? RIMS.dark : RIMS.light;
  const meshes: THREE.Mesh[] = [];
  obj.traverse((o) => o instanceof THREE.Mesh && o.geometry !== GEO.door && o.geometry !== GEO.window && meshes.push(o));
  for (const m of meshes) m.add(new THREE.Mesh(hullOf(m.geometry), rim));
}

const puff = (r: number, seed: number) => rough(new THREE.IcosahedronGeometry(r, 2), r * 0.16, seed, false);

const DECO = {
  trunk: new THREE.CylinderGeometry(0.02, 0.032, 0.09, 8),
  pineSkirt: softCone(0.15, 0.2),
  pineLow: softCone(0.122, 0.19),
  pineHigh: softCone(0.088, 0.17, 0.16),
  crown: puff(0.11, 3),
  puff: puff(0.075, 15),
  tuft: softCone(0.05, 0.075, 0.3, 7),
  wool: puff(0.052, 5),
  head: new RoundedBoxGeometry(0.06, 0.055, 0.05, 2, 0.02),
  leg: new THREE.CylinderGeometry(0.01, 0.01, 0.05, 6),
  sheaf: rough(new THREE.CylinderGeometry(0.036, 0.016, 0.13, 7), 0.008, 14),
  mill: new THREE.CylinderGeometry(0.066, 0.1, 0.28, 14),
  millRoof: softCone(0.1, 0.13, 0.18, 14),
  blade: new RoundedBoxGeometry(0.036, 0.36, 0.01, 1, 0.004),
  post: new RoundedBoxGeometry(0.024, 0.1, 0.024, 2, 0.008),
  rail: new RoundedBoxGeometry(1, 0.018, 0.014, 1, 0.006),
  flower: new THREE.IcosahedronGeometry(0.018, 1),
  pond: new THREE.CylinderGeometry(0.13, 0.14, 0.012, 20),
  row: new THREE.BoxGeometry(1, 0.07, 0.12),
  bale: new THREE.CylinderGeometry(0.065, 0.065, 0.11, 16),
  log: new THREE.CylinderGeometry(0.026, 0.026, 0.17, 10),
  bank: ribbon(0.2, 0.008),
  stream: ribbon(0.13, 0.014),
  wall: new RoundedBoxGeometry(0.17, 0.12, 0.13, 2, 0.012),
  gable: gable(0.21, 0.19, 0.1),
  deck: new RoundedBoxGeometry(0.03, 0.016, 0.24, 1, 0.005),
  terrace: pebbleHex(0.3, 0.1, 0.3, 0.03),
  brick: new RoundedBoxGeometry(0.058, 0.036, 0.1, 2, 0.008),
  kiln: softCone(0.11, 0.2, 0.42, 14),
  tent: new THREE.ConeGeometry(0.13, 0.17, 4),
  peak: facet(rough(new THREE.ConeGeometry(0.35, 0.66, 8, 4).translate(0, 0.33, 0), 0.085, 9)),
  snow: facet(rough(new THREE.ConeGeometry(0.152, 0.25, 8, 2).translate(0, 0.125, 0), 0.03, 10, false)),
  rock: facet(rough(new THREE.IcosahedronGeometry(0.07, 1), 0.03, 11, false)),
  pit: new THREE.CylinderGeometry(0.3, 0.3, 0.012, 28),
  crater: rough(new THREE.TorusGeometry(0.36, 0.085, 10, 26), 0.03, 12, false),
};

/** Matière commune des décors fusionnés : la couleur est portée par les sommets. */
const BAKED = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });

/**
 * Fusionne les décors opaques d'une case en un seul maillage. Une case en compte
 * jusqu'à cent : sans cela, le téléphone paierait un appel de dessin pour chacun.
 */
function bake(group: THREE.Group): THREE.Mesh | null {
  group.updateMatrixWorld(true);
  const parts: THREE.BufferGeometry[] = [];
  const done: THREE.Mesh[] = [];
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    const material = m.material as THREE.MeshStandardMaterial;
    if (!m.isMesh || material.transparent || material.metalness > 0 || material.emissive.getHex()) return;
    const src = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', src.getAttribute('position'));
    g.setAttribute('normal', src.getAttribute('normal'));
    g.applyMatrix4(m.matrixWorld);
    const n = g.getAttribute('position').count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) material.color.toArray(col, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    parts.push(g);
    done.push(m);
  });
  if (!parts.length) return null;
  for (const m of done) m.removeFromParent();
  const geo = mergeGeometries(parts);
  const mesh = new THREE.Mesh(geo, BAKED);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** Sol peint : des taches et de petits traits autour de la teinte du terrain. */
const groundTextures = new Map<Terrain, THREE.CanvasTexture>();
function groundTexture(terrain: Terrain) {
  let t = groundTextures.get(terrain);
  if (t) return t;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const rng = new Rng(terrain.length * 97 + terrain.charCodeAt(0));
  const base = new THREE.Color(PALETTE[terrain].top);
  const tint = (dl: number, dh = 0) => `#${base.clone().offsetHSL(dh, 0, dl).getHexString()}`;
  g.fillStyle = tint(0);
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 46; i++) {
    g.globalAlpha = 0.35;
    g.fillStyle = tint((rng.next() - 0.5) * 0.12, (rng.next() - 0.5) * 0.03);
    g.beginPath();
    g.ellipse(rng.next() * 256, rng.next() * 256, 14 + rng.next() * 34, 10 + rng.next() * 20, rng.next() * 3, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 0.5;
  g.lineWidth = 2;
  g.lineCap = 'round';
  for (let i = 0; i < 150; i++) {
    const x = rng.next() * 256;
    const y = rng.next() * 256;
    g.strokeStyle = tint(rng.next() < 0.5 ? -0.07 : 0.06);
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (rng.next() - 0.5) * 7, y - 3 - rng.next() * 6);
    g.stroke();
  }
  // Le bord s'assombrit un peu : la case se détache de sa voisine.
  g.globalAlpha = 1;
  const edge = g.createRadialGradient(128, 128, 74, 128, 128, 128);
  edge.addColorStop(0, 'rgba(40,28,12,0)');
  edge.addColorStop(1, 'rgba(70,40,12,.36)');
  g.fillStyle = edge;
  g.fillRect(0, 0, 256, 256);
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  groundTextures.set(terrain, t);
  return t;
}

/** Pierre taillée du cadre : gris chaud, moucheté. */
function stoneTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const rng = new Rng(77);
  g.fillStyle = '#a79c8a';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 420; i++) {
    g.globalAlpha = 0.16 + rng.next() * 0.2;
    g.fillStyle = rng.pick(['#8a7f6f', '#c0b5a2', '#978b79', '#74695b']);
    g.beginPath();
    g.ellipse(rng.next() * 256, rng.next() * 256, 2 + rng.next() * 15, 1 + rng.next() * 6, rng.next() * 3, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(0.5, 0.5);
  t.anisotropy = 4;
  return t;
}

const SEA_R = 6.5;
const SEA_FAR = 3;
const SEA_TEX = 256;

type Tween = { t0: number; dur: number; update: (k: number) => void; done?: () => void };

function easeOutBack(k: number) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2);
}
const easeInOut = (k: number) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);

function textSprite(text: string, color: string, opts: { size?: number; bg?: string; font?: string; dot?: string } = {}) {
  const c = document.createElement('canvas');
  const scale = 2;
  const font = opts.font ?? `600 ${44 * scale}px "Fredoka", sans-serif`;
  const ctx = c.getContext('2d')!;
  ctx.font = font;
  const lead = opts.dot ? 40 * scale : 0;
  const w = Math.ceil(ctx.measureText(text).width) + 36 * scale + lead;
  c.width = w;
  c.height = 64 * scale;
  const g = c.getContext('2d')!;
  if (opts.bg) {
    g.fillStyle = opts.bg;
    const r = 18 * scale;
    g.beginPath();
    g.roundRect(0, 0, c.width, c.height, r);
    g.fill();
  }
  g.font = font;
  g.fillStyle = color;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, (c.width + lead) / 2, c.height / 2 + 2);
  if (opts.dot) {
    // La pastille de la ressource, cernée comme dans l'interface.
    g.beginPath();
    g.arc(33 * scale, c.height / 2, 14 * scale, 0, Math.PI * 2);
    g.fillStyle = opts.dot;
    g.fill();
    g.lineWidth = 2.5 * scale;
    g.strokeStyle = 'rgba(51,40,31,.6)';
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  const h = opts.size ?? 0.32;
  sp.scale.set((h * c.width) / c.height, h, 1);
  return sp;
}

const tokenTextures = new Map<number, THREE.CanvasTexture>();
function tokenTexture(n: number) {
  let t = tokenTextures.get(n);
  if (t) return t;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const hot = n === 6 || n === 8;
  g.fillStyle = hot ? '#a5342a' : '#33281f';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '600 150px "Fredoka", sans-serif';
  g.fillText(String(n), 128, 112);
  const pips = 6 - Math.abs(7 - n);
  for (let i = 0; i < pips; i++) {
    g.beginPath();
    g.arc(128 + (i - (pips - 1) / 2) * 22, 196, 8, 0, Math.PI * 2);
    g.fill();
  }
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  tokenTextures.set(n, t);
  return t;
}

interface TileObj {
  group: THREE.Group;
  lift: THREE.Group;
  top: THREE.Mesh;
  token: THREE.Group | null;
  hover: number;
  liftTarget: number;
}

export class BoardView {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2(-9, -9);
  private board: Board | null = null;
  private boardKey = '';
  private world = new THREE.Group();
  private tiles: TileObj[] = [];
  private pieces = new THREE.Group();
  private markers = new THREE.Group();
  private fx = new THREE.Group();
  private sea!: THREE.Mesh;
  private seaUniforms = {
    uTime: { value: 0 },
    uScale: { value: 1 },
    uCoast: { value: new THREE.DataTexture(new Uint16Array(SEA_TEX * SEA_TEX), SEA_TEX, SEA_TEX, THREE.RedFormat, THREE.HalfFloatType) },
  };
  private calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private seaGroup = new THREE.Group();
  private seaScale = 1;
  private pirate = new THREE.Group();
  private pirateTile = -1;
  private boats: THREE.Group[] = [];
  private robber = new THREE.Group();
  private robberTile = -1;
  private pieceKeys = new Map<string, THREE.Object3D>();
  private tweens: Tween[] = [];
  private mode: Mode = { kind: 'none' };
  private hovered: THREE.Object3D | null = null;
  private selectedTile: number | null = null;
  private raf = 0;
  private clock = new THREE.Clock();
  private ro: ResizeObserver;
  /** Le joueur a bougé la vue : on ne la recadre plus tout seul. */
  private moved = false;
  private down: { x: number; y: number } | null = null;
  private colors: string[] = [];
  onSelectTile: (id: number | null) => void = () => {};

  constructor(
    private el: HTMLElement,
    private handlers: BoardHandlers,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.setClearColor('#6b4a33');
    el.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.touchAction = 'none';

    this.camera = new THREE.PerspectiveCamera(34, 1, 0.1, 200);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 10;
    this.controls.maxDistance = 30;
    this.controls.minPolarAngle = 0.15;
    this.controls.maxPolarAngle = 1.12;
    this.controls.screenSpacePanning = false;
    this.controls.addEventListener('start', () => (this.moved = true));
    this.resetCamera(false);

    this.buildEnvironment();
    this.scene.add(this.world);
    this.world.add(this.pieces, this.markers, this.fx, this.robber, this.pirate);
    this.buildPirate();
    this.buildRobber();

    const dom = this.renderer.domElement;
    dom.addEventListener('pointermove', this.onMove);
    dom.addEventListener('pointerdown', this.onDown);
    dom.addEventListener('pointerup', this.onUp);
    dom.addEventListener('pointerleave', () => this.pointer.set(-9, -9));

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(el);
    this.resize();
    this.loop();
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  /** Cadre toutes les terres au plus près ; sur un écran en hauteur, une carte en largeur est vue de côté. */
  resetCamera(animate = true) {
    this.moved = false;
    const land = this.board?.tiles.filter((t) => t.terrain !== 'sea') ?? [];
    const xs = land.length ? land.map((t) => t.x) : [-3.5, 3.5];
    const zs = land.length ? land.map((t) => t.y) : [-3.5, 3.5];
    const [x0, x1, z0, z1] = [Math.min(...xs) - 1.3, Math.max(...xs) + 1.3, Math.min(...zs) - 1.3, Math.max(...zs) + 1.3];
    const narrow = this.camera.aspect < 0.9;
    const side = narrow && x1 - x0 > (z1 - z0) * 1.15;
    const tilt = narrow ? 0.52 : 0.7;
    const dir = new THREE.Vector3(side ? Math.sin(tilt) : 0, Math.cos(tilt), side ? 0 : Math.sin(tilt));
    const target = new THREE.Vector3((x0 + x1) / 2, 0, (z0 + z1) / 2);
    const points = (land.length ? land : [{ x: 3.5, y: 3.5 }, { x: -3.5, y: -3.5 }]).flatMap((t) =>
      [[1.3, 0], [-1.3, 0], [0.65, 1.1], [-0.65, 1.1], [0.65, -1.1], [-0.65, -1.1]].map(([dx, dz]) => new THREE.Vector3(t.x + dx, TOP, t.y + dz)),
    );
    for (const p of this.board?.ports ?? []) points.push(...[-0.75, 0.75].map((d) => new THREE.Vector3(p.x + (side ? 0 : d), TOP, p.y + (side ? d : 0))));
    // Dichotomie sur la distance, puis recentrage de ce que la perspective décale.
    const probe = this.camera.clone();
    const v = new THREE.Vector3();
    let far = 120;
    for (let pass = 0; pass < 3; pass++) {
      let near = 5;
      far = 120;
      for (let k = 0; k < 20; k++) {
        const d = (near + far) / 2;
        probe.position.copy(target).addScaledVector(dir, d);
        probe.lookAt(target);
        probe.updateMatrixWorld();
        if (points.every((q) => (v.copy(q).project(probe), Math.abs(v.x) < 0.97 && Math.abs(v.y) < 0.93))) far = d;
        else near = d;
      }
      probe.position.copy(target).addScaledVector(dir, far);
      probe.lookAt(target);
      probe.updateMatrixWorld();
      const ys = points.map((q) => v.copy(q).project(probe).y);
      const off = ((Math.min(...ys) + Math.max(...ys)) / 2) * far * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
      target.x -= side ? off : 0;
      target.z -= side ? 0 : off;
    }
    const pos = target.clone().addScaledVector(dir, far);
    this.controls.maxDistance = far * 1.6;
    if (!animate) {
      this.camera.position.copy(pos);
      this.controls.target.copy(target);
      this.controls.update();
      return;
    }
    const p0 = this.camera.position.clone();
    const t0 = this.controls.target.clone();
    this.tween(700, (k) => {
      const e = easeInOut(k);
      this.camera.position.lerpVectors(p0, pos, e);
      this.controls.target.lerpVectors(t0, target, e);
    });
  }

  // ───────────────────── Décor ─────────────────────

  private buildEnvironment() {
    const hemi = new THREE.HemisphereLight('#fff1dc', '#a77e5c', 1.75);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight('#ffe2b4', 2.35);
    sun.position.set(-8, 12, 5);
    sun.shadow.radius = 4;
    sun.shadow.intensity = 0.72;
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = sc.bottom = -9;
    sc.right = sc.top = 9;
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.02;
    this.scene.add(sun);

    // La table en bois.
    const table = new THREE.Group();
    const planks = ['#6f4b32', '#69462f', '#755036', '#64422c'];
    for (let i = -16; i < 16; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(60, 0.2, 0.96), mat(planks[(i + 16) % 4], { roughness: 1 }));
      m.position.set(0, -0.6, i);
      m.receiveShadow = true;
      table.add(m);
    }
    this.scene.add(table);

    // La mer : un hexagone plat, comme l'emblème, dont tout le relief est peint par le GPU, à partir
    // d'une carte de distance à la côte (voir mapCoast).
    const R = SEA_R;
    const g = new THREE.CircleGeometry(R + 0.05, 6, Math.PI / 6);
    g.rotateX(-Math.PI / 2);
    const coast = this.seaUniforms.uCoast.value;
    coast.magFilter = coast.minFilter = THREE.LinearFilter;
    this.sea = new THREE.Mesh(g, this.seaMaterial());
    this.sea.position.y = -0.06;
    this.sea.receiveShadow = true;
    this.seaGroup.add(this.sea);
    this.scene.add(this.seaGroup);

    // Le cadre de pierre du logo.
    const hex = (r: number) => Array.from({ length: 6 }, (_, k) => new THREE.Vector2(Math.cos(Math.PI / 6 + (k * Math.PI) / 3) * r, Math.sin(Math.PI / 6 + (k * Math.PI) / 3) * r));
    const ring = (outer: number, inner: number, depth: number, bevel: number) => {
      const shape = new THREE.Shape(hex(outer));
      shape.holes.push(new THREE.Path(hex(inner).reverse()));
      const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2 });
      geo.rotateX(-Math.PI / 2);
      return geo;
    };
    const stone = new THREE.MeshStandardMaterial({ map: stoneTexture(), roughness: 0.95, flatShading: true });
    const frame = new THREE.Mesh(ring(R + 0.42, R + 0.08, 0.5, 0.08), stone);
    frame.position.y = -0.42;
    const step = new THREE.Mesh(ring(R + 0.62, R + 0.4, 0.26, 0.06), mat('#756a5c'));
    step.position.y = -0.46;
    for (const m of [frame, step]) {
      m.castShadow = m.receiveShadow = true;
      this.seaGroup.add(m);
    }
  }

  /** Lagon turquoise, large profond, houle, reflets et vagues qui viennent mourir sur le sable. */
  private seaMaterial() {
    const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.44, metalness: 0 });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.seaUniforms);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vSea;\nuniform float uScale;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSea = position.xz * uScale;');
      sh.fragmentShader = sh.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec2 vSea;
          uniform float uTime;
          uniform float uScale;
          uniform sampler2D uCoast;
          float hash2(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
          float vnoise(vec2 p) {
            vec2 i = floor(p), f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x), f.y);
          }
          float swell(vec2 p) {
            return vnoise(p * 1.5 + vec2(uTime * 0.16, uTime * 0.09)) + 0.5 * vnoise(p * 3.4 - vec2(uTime * 0.14, uTime * 0.2));
          }`,
        )
        .replace(
          '#include <color_fragment>',
          `float coast = texture2D(uCoast, vSea / (${(SEA_R * 2).toFixed(1)} * uScale) + 0.5).r;
          float drift = vnoise(vSea * 1.3 + uTime * 0.07);
          vec3 water = mix(vec3(0.17, 0.66, 0.64), vec3(0.035, 0.33, 0.46), smoothstep(0.02, 0.8, coast + (drift - 0.5) * 0.3));
          water = mix(water, vec3(0.012, 0.15, 0.27), smoothstep(0.7, 2.5, coast + (drift - 0.5) * 0.5));
          // Filets de lumière, plus vifs là où l'on voit le fond.
          float web = 1.0 - abs(vnoise(vSea * 3.1 + uTime * 0.17) - vnoise(vSea * 3.1 + 7.3 - uTime * 0.13));
          water += vec3(0.35, 0.5, 0.42) * smoothstep(0.93, 1.0, web) * mix(0.3, 0.05, smoothstep(0.0, 1.3, coast));
          // Écume : un ourlet sur le sable, puis des vagues qui s'en approchent et se défont.
          float ragged = vnoise(vSea * 5.0 + 3.0);
          float hem = 1.0 - smoothstep(0.1, 0.15, coast - 0.05 * sin(uTime * 0.9 + ragged * 5.0));
          float crest = smoothstep(0.88, 0.98, sin(coast * 15.0 + uTime * 0.75 + drift * 3.0));
          float wave = crest * smoothstep(0.38, 0.62, ragged) * (1.0 - smoothstep(0.25, 0.95, coast));
          water = mix(water, vec3(0.9, 0.96, 0.93), max(hem * 0.88, wave * 0.6));
          diffuseColor.rgb = water;`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `float s0 = swell(vSea);
          vec3 up = normalize(vec3(s0 - swell(vSea + vec2(0.05, 0.0)), 0.26, s0 - swell(vSea + vec2(0.0, 0.05))));
          normal = normalize((viewMatrix * vec4(up, 0.0)).xyz);`,
        );
    };
    return m;
  }

  /** Distance de chaque point de la mer à la terre la plus proche. */
  private mapCoast(board: Board) {
    const { uCoast, uScale } = this.seaUniforms;
    uScale.value = this.seaScale;
    const land = board.tiles.filter((t) => t.terrain !== 'sea');
    const data = uCoast.value.image.data as Uint16Array;
    const span = SEA_R * 2 * this.seaScale;
    for (let j = 0; j < SEA_TEX; j++) {
      for (let i = 0; i < SEA_TEX; i++) {
        const x = ((i + 0.5) / SEA_TEX - 0.5) * span;
        const z = ((j + 0.5) / SEA_TEX - 0.5) * span;
        let d = SEA_FAR;
        for (const t of land) {
          // Distance exacte à un hexagone dont deux sommets sont sur l'axe des x.
          let px = Math.abs(x - t.x);
          let pz = Math.abs(z - t.y);
          if (px - 1 > d || pz - 1 > d) continue;
          const k = 2 * Math.min(-0.8660254 * px + 0.5 * pz, 0);
          px += k * 0.8660254;
          pz -= k * 0.5;
          px -= Math.max(-0.5, Math.min(0.5, px));
          pz -= 0.8660254;
          d = Math.min(d, Math.hypot(px, pz) * Math.sign(pz));
        }
        data[j * SEA_TEX + i] = THREE.DataUtils.toHalfFloat(d);
      }
    }
    uCoast.value.needsUpdate = true;
  }

  /** Un petit navire : coque, mât et voile aux couleurs du joueur. */
  private boat(sail: string, hull = '#6b4630', scale = 1) {
    const g = new THREE.Group();
    const h = new THREE.Mesh(GEO.shipHull, mat(hull));
    h.position.y = 0.05;
    const mast = new THREE.Mesh(GEO.shipMast, mat('#4a3324'));
    mast.position.y = 0.22;
    const s = new THREE.Mesh(GEO.sail, mat(sail, { side: THREE.DoubleSide, flatShading: false }));
    s.position.set(0.0, 0.25, 0);
    g.add(h, mast, s);
    g.scale.setScalar(scale);
    g.traverse((o) => (o.castShadow = true));
    return g;
  }

  private buildPirate() {
    const b = this.boat('#1d1a22', '#2a2026', 1.5);
    const flag = new THREE.Mesh(GEO.flag, mat('#d9473b'));
    flag.position.set(0, 0.62, 0);
    b.add(flag);
    this.pirate.add(b);
    this.pirate.visible = false;
  }

  /** Position d'une pièce sur une arête : un navire glisse vers le large. */
  private edgeSpot(edge: number, sea: boolean) {
    const board = this.board!;
    const e = board.edges[edge];
    const a = board.vertices[e.a];
    const b = board.vertices[e.b];
    let x = (a.x + b.x) / 2;
    let z = (a.y + b.y) / 2;
    if (sea) {
      const land = e.tiles.map((t) => board.tiles[t]).filter((t) => t.terrain !== 'sea' && t.terrain !== 'fog');
      const water = e.tiles.map((t) => board.tiles[t]).filter((t) => t.terrain === 'sea');
      if (land.length && water.length) {
        x += (water[0].x - x) * 0.28;
        z += (water[0].y - z) * 0.28;
      }
    }
    return { x, z, rot: -Math.atan2(b.y - a.y, b.x - a.x), y: sea ? 0.0 : TOP };
  }

  private buildRobber() {
    const cloak = new THREE.Mesh(GEO.cloak, mat('#2a2233'));
    cloak.position.y = 0.18;
    const hood = new THREE.Mesh(GEO.hood, mat('#3b3046'));
    hood.position.y = 0.4;
    cloak.castShadow = hood.castShadow = true;
    this.robber.add(cloak, hood);
    const mistMat = new THREE.MeshStandardMaterial({ color: '#e6e1f5', transparent: true, opacity: 0.55, flatShading: true, depthWrite: false });
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(GEO.mist, mistMat);
      const a = (i / 4) * Math.PI * 2;
      m.position.set(Math.cos(a) * 0.28, 0.1 + (i % 2) * 0.08, Math.sin(a) * 0.22);
      m.scale.set(1.4, 0.45, 0.9);
      m.userData.phase = a;
      this.robber.add(m);
    }
    this.robber.visible = false;
  }

  // ───────────────────── Plateau ─────────────────────

  setBoard(board: Board) {
    const tileKey = (t: Board['tiles'][number]) => `${t.terrain}${t.number}`;
    const layout = board.tiles.map((t) => `${t.q},${t.r}`).join(';') + board.ports.map((p) => p.kind + p.edge).join(',');
    const key = layout + '|' + board.tiles.map(tileKey).join(',');
    if (key === this.boardKey) return;
    // Même carte, quelques cases révélées : on ne remplace que celles-ci.
    if (this.board && this.boardKey.startsWith(layout + '|') && this.tiles.length === board.tiles.length) {
      const old = this.board;
      this.boardKey = key;
      this.board = board;
      board.tiles.forEach((t, i) => {
        if (tileKey(t) === tileKey(old.tiles[i])) return;
        this.world.remove(this.tiles[i].group);
        const obj = this.buildTile(t.id, t.terrain, t.number);
        obj.group.position.set(t.x, -0.8, t.y);
        this.tween(700, (k) => (obj.group.position.y = -0.8 + 0.8 * easeOutBack(k)));
        this.world.add(obj.group);
        this.tiles[i] = obj;
      });
      this.mapCoast(board);
      return;
    }
    this.boardKey = key;
    this.board = board;
    // Mer et caméra s'adaptent à la taille de l'île.
    // Largeur utile de l'hexagone de mer : les terres gardent la place de leurs ports.
    const need = Math.max(...board.tiles.map((t) => Math.max(Math.abs(t.x), Math.abs(t.x) * 0.5 + Math.abs(t.y) * 0.866) + (t.terrain === 'sea' ? 1.1 : 2.1)));
    this.seaScale = need / (SEA_R * 0.866);
    this.seaGroup.scale.set(this.seaScale, 1, this.seaScale);
    this.resetCamera(false);
    this.mapCoast(board);
    for (const t of this.tiles) this.world.remove(t.group);
    for (const b of this.boats) this.world.remove(b);
    this.tiles = [];
    this.boats = [];
    this.pieceKeys.forEach((o) => this.pieces.remove(o));
    this.pieceKeys.clear();

    board.tiles.forEach((t, i) => {
      const obj = this.buildTile(t.id, t.terrain, t.number);
      obj.group.position.set(t.x, 0, t.y);
      // Entrée en scène : les cases montent de la mer l'une après l'autre.
      const delay = i * 35;
      obj.group.position.y = -1.2;
      this.tween(
        650,
        (k) => {
          obj.group.position.y = -1.2 + 1.2 * easeOutBack(k);
        },
        undefined,
        delay,
      );
      this.world.add(obj.group);
      this.tiles.push(obj);
    });

    for (const p of board.ports) this.buildPort(board, p.id);
  }

  private buildTile(id: number, terrain: Terrain, num: number | null): TileObj {
    const pal = PALETTE[terrain];
    const group = new THREE.Group();
    const lift = new THREE.Group();
    group.add(lift);

    if (terrain === 'sea') {
      // Case de mer : invisible, mais cliquable (corsaire) ; un léger reflet au survol.
      const top = new THREE.Mesh(hexPrism(0.98, 0.02), new THREE.MeshStandardMaterial({ color: '#bfefff', transparent: true, opacity: 0, depthWrite: false, emissive: '#000000' }));
      top.position.y = 0.0;
      top.userData = { kind: 'tile', id };
      lift.add(top);
      return { group, lift, top, token: null, hover: 0, liftTarget: 0 };
    }

    const sand = new THREE.Mesh(GEO.beach, mat('#f2dfae', { flatShading: false }));
    sand.position.y = -0.08;
    sand.receiveShadow = true;
    group.add(sand);

    // Un socle de terre, coiffé d'une dalle épaisse aux bords ronds.
    const body = new THREE.Mesh(GEO.earth, mat(pal.side, { flatShading: false }));
    body.position.y = 0;
    body.castShadow = body.receiveShadow = true;
    const ground = mat('#ffffff', { emissive: '#000000', flatShading: false }).clone();
    ground.map = groundTexture(terrain);
    const top = new THREE.Mesh(GEO.slab, ground);
    top.position.y = TOP + 0.015 - 0.17;
    top.castShadow = top.receiveShadow = true;
    top.userData = { kind: 'tile', id };
    body.userData = { kind: 'tile', id };
    lift.add(body, top);

    const deco = new THREE.Group();
    this.decorate(deco, id, terrain);
    const baked = bake(deco);
    if (baked) lift.add(baked);
    if (deco.children.length) lift.add(deco);

    let token: THREE.Group | null = null;
    if (num !== null) {
      token = new THREE.Group();
      const disc = new THREE.Mesh(GEO.token, mat('#7a5539', { flatShading: false }));
      disc.position.y = -0.04;
      const plate = new THREE.Mesh(GEO.tokenTop, mat('#fbf0d8', { flatShading: false }));
      plate.receiveShadow = true;
      disc.castShadow = true;
      const face = new THREE.Mesh(GEO.tokenFace, new THREE.MeshBasicMaterial({ map: tokenTexture(num), transparent: true }));
      face.rotation.x = -Math.PI / 2;
      face.position.y = 0.043;
      token.add(disc, plate, face);
      token.userData.face = face;
      token.position.y = TOP + 0.08;
      lift.add(token);
    }
    return { group, lift, top, token, hover: 0, liftTarget: 0 };
  }

  /** Décors low-poly, placés en couronne pour laisser le jeton visible. */
  private decorate(parent: THREE.Group, id: number, terrain: Terrain) {
    const rng = new Rng(1000 + id * 31);
    const spots = (n: number, rMin = 0.42, rMax = 0.7) => {
      const out: [number, number][] = [];
      let guard = 0;
      while (out.length < n && guard++ < 400) {
        const a = rng.next() * Math.PI * 2;
        const r = rMin + rng.next() * (rMax - rMin);
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        // À l'intérieur de l'hexagone, et pas trop serrés.
        if (Math.abs(z) > 0.74 || Math.abs(x) * 0.866 + Math.abs(z) * 0.5 > 0.74) continue;
        if (out.some(([px, pz]) => Math.hypot(px - x, pz - z) < 0.17)) continue;
        out.push([x, z]);
      }
      return out;
    };
    const add = (geo: THREE.BufferGeometry, color: string, x: number, y: number, z: number, sx = 1, sy = sx, sz = sx, ry = 0) => {
      const m = new THREE.Mesh(geo, mat(color));
      m.position.set(x, y, z);
      m.scale.set(sx, sy, sz);
      m.rotation.y = ry;
      m.castShadow = true;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    };
    const y0 = TOP + 0.015;
    switch (terrain) {
      case 'forest': {
        const greens = ['#35703c', '#437f42', '#2d6338', '#558d45', '#3d783a'];
        for (const [x, z] of spots(14, 0.5, 0.76)) {
          // Les plus hauts au fond, pour ne pas masquer le jeton.
          const s = (z > 0.3 ? 0.62 : 0.88) + rng.next() * 0.36;
          add(DECO.trunk, '#6b4630', x, y0 + 0.04 * s, z, s);
          if (rng.next() < 0.82) {
            const g = rng.pick(greens);
            const ry = rng.next() * 3;
            add(DECO.pineSkirt, g, x, y0 + 0.05 * s, z, s, s, s, ry);
            add(DECO.pineLow, g, x, y0 + 0.17 * s, z, s, s, s, ry + 0.5);
            add(DECO.pineHigh, g, x, y0 + 0.29 * s, z, s, s, s, ry + 1);
          } else {
            const leaf = rng.pick(['#7fb045', '#98bd4d', '#dd9c38']);
            add(DECO.crown, leaf, x, y0 + 0.18 * s, z, s, s * 0.95, s, rng.next() * 3);
            add(DECO.puff, leaf, x + 0.07 * s, y0 + 0.15 * s, z + 0.05 * s, s);
            add(DECO.puff, leaf, x - 0.05 * s, y0 + 0.24 * s, z + 0.03 * s, s);
          }
        }
        // Un petit tas de bûches, devant.
        const lx = 0.3 * (rng.next() < 0.5 ? -1 : 1);
        for (const [dx, dy] of [[-0.028, 0], [0.028, 0], [0, 0.046]]) add(DECO.log, '#a8744a', lx + dx, y0 + 0.026 + dy, 0.62).rotation.x = Math.PI / 2;
        break;
      }
      case 'pasture': {
        for (const [x, z] of spots(7, 0.45, 0.72)) add(DECO.tuft, rng.pick(['#9cc25f', '#aed06f', '#8db553']), x, y0 - 0.005, z, 0.8 + rng.next() * 0.6, 1, 1, rng.next() * 3);
        for (const [x, z] of spots(10, 0.42, 0.74).filter(([, z]) => z < 0.4)) add(DECO.flower, rng.pick(['#fff6dc', '#f7d35e', '#f0a08c']), x, y0 + 0.018, z);
        for (const [dx, dy, dz, ds] of [[0, 0.07, 0, 1], [0.07, 0.05, 0.03, 0.9], [-0.06, 0.045, 0.03, 0.8]]) add(DECO.puff, '#6f9f42', dx, y0 + dy, -0.42 + dz, ds * 0.8);
        {
          // Le hameau du logo : deux maisons, un ruisseau et son petit pont.
          const side = rng.next() < 0.5 ? -1 : 1;
          const water = (geo: THREE.BufferGeometry, color: string) => add(geo, color, 0, y0 - 0.002, 0);
          water(DECO.bank, '#d8c48c');
          water(DECO.stream, '#3fa0b4');
          for (const [hx, hz, hs, hr] of [[0.47 * side, -0.4, 1.15, -0.35 * side], [0.17 * side, -0.6, 0.95, 0.12 * side]]) {
            const house = new THREE.Group();
            const part = (geo: THREE.BufferGeometry, color: string, x: number, y: number, z: number) => {
              const m = new THREE.Mesh(geo, mat(color));
              m.position.set(x, y, z);
              house.add(m);
            };
            part(DECO.wall, '#f3e3c3', 0, 0.06, 0);
            part(DECO.gable, '#94714f', 0, 0.112, 0);
            part(GEO.chimney, '#8f8a84', 0.055, 0.17, -0.03);
            part(GEO.door, '#6b4630', -0.035, 0.042, 0.063);
            part(GEO.window, '#ffd977', 0.045, 0.068, 0.063);
            house.position.set(hx, y0, hz);
            house.scale.setScalar(hs * 0.84);
            house.rotation.y = hr;
            parent.add(house);
          }
          const bx = -0.12;
          const bz = 0.53 + Math.sin(-0.12 * 5.2) * 0.045;
          for (let i = -2; i <= 2; i++) add(DECO.deck, i % 2 ? '#a3754d' : '#b5855a', bx + i * 0.033, y0 + 0.034, bz);
          for (const d of [-0.085, 0.085]) add(DECO.rail, '#7a5238', bx + d, y0 + 0.075, bz, 0.24, 1, 1, Math.PI / 2);
          for (const d of [-0.085, 0.085]) for (const e of [-0.1, 0.1]) add(DECO.post, '#7a5238', bx + d, y0 + 0.045, bz + e, 0.9);
          for (const [rx, rz] of [[0.3, 0.42], [-0.42, 0.66], [0.16, 0.66]]) add(DECO.rock, '#a5a39c', rx, y0 + 0.012, rz, 0.45, 0.4, 0.45);
        }
        for (const [x, z] of spots(9, 0.45, 0.66).filter(([x, z]) => z > -0.3 && z < 0.36).slice(0, 4)) {
          const ry = rng.next() * Math.PI * 2;
          const sheep = new THREE.Group();
          for (const [wx, wy, wz, ws] of [[0, 0.09, 0, 1.25], [0.05, 0.1, 0.02, 0.95], [-0.055, 0.088, 0.015, 1], [0, 0.105, -0.035, 0.9], [-0.01, 0.1, 0.04, 0.9]]) {
            const wool = new THREE.Mesh(DECO.wool, mat('#fffaf0'));
            wool.position.set(wx, wy, wz);
            wool.scale.setScalar(ws);
            sheep.add(wool);
          }
          const head = new THREE.Mesh(DECO.head, mat('#5d4a44'));
          head.position.set(0.115, 0.105, 0);
          for (const [lx, lz] of [[0.05, 0.035], [0.05, -0.035], [-0.05, 0.035], [-0.05, -0.035]]) {
            const leg = new THREE.Mesh(DECO.leg, mat('#5d4a44'));
            leg.position.set(lx, 0.025, lz);
            sheep.add(leg);
          }
          sheep.add(head);
          sheep.scale.setScalar(1.12);
          sheep.traverse((o) => (o.castShadow = true));
          sheep.position.set(x, y0, z);
          sheep.rotation.y = ry;
          parent.add(sheep);
        }
        break;
      }
      case 'fields': {
        // Des rangées de blé parallèles, coupées au bord de l'hexagone.
        const ang = (rng.next() - 0.5) * 0.9;
        const rows = new THREE.Group();
        const [mx, mz] = [0.42 * (rng.next() < 0.5 ? -1 : 1), -0.42];
        const cos = Math.cos(ang);
        const sin = Math.sin(ang);
        for (let i = -5; i <= 5; i++) {
          for (let k = -10; k <= 10; k++) {
            const u = k * 0.074 + (i % 2) * 0.03;
            const v = i * 0.14;
            const x = u * cos + v * sin;
            const z = -u * sin + v * cos;
            if (Math.abs(z) > 0.7 || Math.abs(x) * 0.866 + Math.abs(z) * 0.5 > 0.7) continue;
            if (Math.hypot(x, z) < 0.4 || Math.hypot(x - mx, z - mz) < 0.16) continue;
            const h = 0.8 + rng.next() * 0.45;
            const sheaf = new THREE.Mesh(DECO.sheaf, mat(rng.pick(['#f8d15c', '#f2bf42', '#e5aa33', '#fbdf80'])));
            sheaf.position.set(x, y0 + 0.06 * h, z);
            sheaf.scale.set(1, h, 1);
            sheaf.rotation.y = rng.next() * 3;
            rows.add(sheaf);
          }
        }
        parent.add(rows);
        // Le moulin : corps chaulé et toit rouge, comme les maisons du logo.
        add(DECO.mill, '#fbf0dc', mx, y0 + 0.14, mz);
        add(GEO.door, '#8a5f3e', mx, y0 + 0.045, mz + 0.092);
        add(DECO.millRoof, '#cf5b43', mx, y0 + 0.26, mz);
        for (const r of [0.5, 0.5 + Math.PI / 2]) add(DECO.blade, '#7a5238', mx, y0 + 0.25, mz + 0.095).rotation.z = r;
        for (const [x, z] of spots(1, 0.5, 0.66).filter(([x, z]) => z > 0)) {
          const bale = add(DECO.bale, '#d9a83c', x, y0 + 0.07, z, 1, 1, 1, rng.next() * 3);
          bale.rotation.z = Math.PI / 2;
        }
        break;
      }
      case 'hills': {
        // Une carrière en gradins et des piles de briques.
        const [qx, qz] = spots(1, 0.38, 0.45)[0] ?? [0.4, 0];
        add(DECO.terrace, '#c9754c', qx, y0 - 0.01, qz, 1, 1, 0.85);
        add(DECO.terrace, '#d98a5e', qx - 0.03, y0 + 0.07, qz - 0.03, 0.7, 1, 0.6);
        add(DECO.terrace, '#e9a478', qx - 0.05, y0 + 0.15, qz - 0.05, 0.4, 0.8, 0.36);
        // Le four à briques et sa bouche de feu.
        const kx = qx > 0 ? -0.46 : 0.46;
        add(DECO.kiln, '#d88f6a', kx, y0, -0.36, 1.1);
        add(GEO.door, '#5b3527', kx, y0 + 0.045, -0.255, 1.1, 0.9, 1);
        for (const [x, z] of spots(3, 0.45, 0.7).filter(([x, z]) => Math.hypot(x - qx, z - qz) > 0.34 && Math.hypot(x - kx, z + 0.36) > 0.22)) {
          const ry = rng.next() * Math.PI;
          const pile = new THREE.Group();
          const rowsOf = [3, 2, 1];
          rowsOf.forEach((n, level) => {
            for (let i = 0; i < n; i++) {
              const b = new THREE.Mesh(DECO.brick, mat(level % 2 ? '#d9805a' : '#c4683f'));
              b.position.set((i - (n - 1) / 2) * 0.062, 0.02 + level * 0.038, 0);
              b.castShadow = true;
              pile.add(b);
            }
          });
          pile.position.set(x, y0, z);
          pile.rotation.y = ry;
          parent.add(pile);
        }
        break;
      }
      case 'mountains': {
        const peaks: [number, number, number][] = [
          [-0.27, -0.56, 0.84],
          [0.25, -0.57, 0.66],
          [0.62, 0.02, 0.5],
          [-0.63, 0.0, 0.54],
          [-0.02, -0.64, 0.5],
        ];
        for (const [x, z, sc] of peaks) {
          const ry = rng.next() * Math.PI;
          add(DECO.peak, sc > 0.8 ? '#8e949e' : '#9ba0a8', x, y0 - 0.02, z, sc, sc, sc, ry);
          add(DECO.snow, '#fffaf0', x, y0 + 0.42 * sc, z, sc, sc, sc, ry);
        }
        for (const [x, z] of spots(6, 0.52, 0.74).filter(([, z]) => z > -0.2)) {
          const s = 0.5 + rng.next() * 0.2;
          add(DECO.pineSkirt, '#5b8d58', x, y0, z, s, s, s, rng.next() * 3);
          add(DECO.pineLow, '#679a60', x, y0 + 0.13 * s, z, s, s, s, rng.next() * 3);
        }
        for (const [x, z] of spots(3, 0.55, 0.72)) add(DECO.rock, '#958f8a', x, y0 + 0.03, z, 0.8 + rng.next() * 0.6, 0.7, 1, rng.next() * 3);
        break;
      }
      case 'gold': {
        // Une rivière d'or qui serpente et quelques pépites.
        const river = new THREE.Group();
        for (let i = -3; i <= 3; i++) {
          const seg = new THREE.Mesh(DECO.row, mat('#f3c443', { emissive: '#7a5410' }));
          const x = i * 0.16;
          seg.scale.set(0.2, 0.35, 0.9);
          seg.position.set(x, y0 + 0.012, 0.47 + Math.sin(i * 0.9) * 0.1);
          seg.rotation.y = -Math.cos(i * 0.9) * 0.5;
          river.add(seg);
        }
        // Le jeton reste lisible : la rivière longe l'un des six bords.
        river.rotation.y = (rng.int ? rng.int(6) : 0) * (Math.PI / 3);
        parent.add(river);
        for (const [x, z] of spots(6, 0.45, 0.72)) {
          const n = add(DECO.rock, '#f1c232', x, y0 + 0.04, z, 0.7 + rng.next() * 0.4, 0.7, 0.8, rng.next() * 3);
          (n.material as THREE.MeshStandardMaterial).metalness = 0.6;
        }
        for (const [x, z] of spots(3, 0.5, 0.72)) add(DECO.tuft, '#83ad50', x, y0 - 0.005, z, 1, 1, 1, rng.next() * 3);
        break;
      }
      case 'fog': {
        const mist = new THREE.MeshStandardMaterial({ color: '#eef0f6', transparent: true, opacity: 0.85, flatShading: true });
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2 + rng.next();
          const r = i === 0 ? 0 : 0.3 + rng.next() * 0.3;
          const m = new THREE.Mesh(GEO.mist, mist);
          m.position.set(Math.cos(a) * r, y0 + 0.08 + rng.next() * 0.1, Math.sin(a) * r);
          m.scale.set(1.6 + rng.next(), 0.7, 1.3 + rng.next() * 0.6);
          parent.add(m);
        }
        break;
      }
      case 'desert': {
        // Un vieux cratère, où quelqu'un a planté sa tente.
        const pit = new THREE.Mesh(DECO.pit, mat('#7d5a4c'));
        pit.position.y = y0 + 0.002;
        const ring = new THREE.Mesh(DECO.crater, mat('#b98f76'));
        ring.rotation.x = Math.PI / 2;
        ring.position.y = y0 + 0.015;
        parent.add(pit, ring);
        add(DECO.tent, '#e9d3a8', -0.56, y0 + 0.08, -0.34, 1, 1, 1, Math.PI / 4);
        add(GEO.door, '#8a5f3e', -0.56, y0 + 0.03, -0.245, 0.9, 0.7, 1).rotation.x = -0.5;
        for (const [x, z] of spots(8, 0.58, 0.76).filter(([x, z]) => Math.hypot(x + 0.56, z + 0.34) > 0.2)) add(DECO.rock, rng.pick(['#a98a78', '#bfa08a']), x, y0 + 0.025, z, 0.7 + rng.next() * 0.5, 0.6, 0.8, rng.next() * 3);
        for (const [x, z] of spots(4, 0.6, 0.76)) add(DECO.tuft, '#b3b268', x, y0 - 0.005, z, 0.9);
        break;
      }
    }
  }

  private buildPort(board: Board, id: number) {
    const p = board.ports[id];
    const e = board.edges[p.edge];
    const va = board.vertices[e.a];
    const vb = board.vertices[e.b];
    const group = new THREE.Group();

    // Pontons reliant les deux sommets du port au bateau.
    for (const v of [va, vb]) {
      const mx = (v.x + p.x) / 2;
      const mz = (v.y + p.y) / 2;
      const plank = new THREE.Mesh(GEO.plank, mat('#9a6b43'));
      plank.position.set(mx, 0.08, mz);
      plank.rotation.y = -Math.atan2(p.y - v.y, p.x - v.x);
      plank.scale.x = Math.hypot(p.x - v.x, p.y - v.y) / 0.42;
      plank.castShadow = true;
      this.world.add(plank);
      this.boats.push(plank as unknown as THREE.Group);
      for (const k of [0.35, 0.75]) {
        const pile = new THREE.Mesh(GEO.pile, mat('#6b4630', { flatShading: false }));
        pile.position.set(v.x + (p.x - v.x) * k, 0.02, v.y + (p.y - v.y) * k);
        pile.castShadow = true;
        this.world.add(pile);
        this.boats.push(pile as unknown as THREE.Group);
      }
    }

    const sail = p.kind === 'any' ? '#f7f3ea' : RESOURCE_COLOR[p.kind as Resource];
    const ship = this.boat(sail, '#8a5a36', 1.75);
    ship.rotation.y = 0.5;
    group.add(ship);
    group.position.set(p.x, 0.02, p.y);
    group.rotation.y = -p.angle + Math.PI / 2;
    group.userData.phase = id;

    const label = textSprite(p.kind === 'any' ? '3:1' : `2:1 ${RESOURCE_LABEL[p.kind as Resource]}`, '#33281f', { bg: '#fbf0d8', size: 0.3, dot: p.kind === 'any' ? undefined : sail });
    label.position.set(0, 0.78, 0);
    group.add(label);
    this.world.add(group);
    this.boats.push(group);
  }

  // ───────────────────── Pièces ─────────────────────

  /** Une porte et une fenêtre allumée, sur la façade tournée vers le joueur. */
  private facade(x: number, z: number) {
    const door = new THREE.Mesh(GEO.door, mat('#5b3a29'));
    door.position.set(x - 0.045, 0.045, z);
    const light = new THREE.Mesh(GEO.window, mat('#ffe9a8', { emissive: '#e0a030' }));
    light.position.set(x + 0.05, 0.095, z);
    return [door, light];
  }

  sync(view: GameView) {
    this.setBoard(view.board);
    this.colors = view.players.map((p) => p.color);
    const board = view.board;
    const seen = new Set<string>();

    for (const [eid, owner] of Object.entries(view.roads)) {
      const key = `r${eid}:${owner}`;
      seen.add(key);
      if (this.pieceKeys.has(key)) continue;
      const e = board.edges[Number(eid)];
      const a = board.vertices[e.a];
      const b = board.vertices[e.b];
      const m = new THREE.Mesh(GEO.road, mat(this.colors[owner], { flatShading: false }));
      m.castShadow = true;
      m.position.set((a.x + b.x) / 2, TOP + 0.05, (a.y + b.y) / 2);
      m.rotation.y = -Math.atan2(b.y - a.y, b.x - a.x);
      m.scale.set(1, 1.25, 1.3);
      outline(m, this.colors[owner]);
      this.addPiece(key, m);
    }
    for (const [eid, owner] of Object.entries(view.ships ?? {})) {
      const key = `s${eid}:${owner}`;
      seen.add(key);
      if (this.pieceKeys.has(key)) continue;
      const spot = this.edgeSpot(Number(eid), true);
      const color = this.colors[owner];
      // Coque aux couleurs du joueur, voile claire : lisible de loin.
      const boat = this.boat('#fbf7ee', color, 1.55);
      boat.position.set(spot.x, spot.y, spot.z);
      boat.rotation.y = spot.rot;
      this.addPiece(key, boat);
    }
    for (const [vid, b] of Object.entries(view.buildings)) {
      const key = `${b.kind}${vid}:${b.owner}`;
      seen.add(key);
      if (this.pieceKeys.has(key)) continue;
      const v = board.vertices[Number(vid)];
      const g = new THREE.Group();
      const color = mat(this.colors[b.owner]);
      if (b.kind === 'settlement') {
        const body = new THREE.Mesh(GEO.houseBody, mat(this.colors[b.owner], { flatShading: false }));
        body.position.y = 0.085;
        // Murs plus clairs que le toit : la maison se lit même vue de haut.
        body.material = mat('#' + new THREE.Color(this.colors[b.owner]).lerp(new THREE.Color('#fff3d6'), 0.55).getHexString(), { flatShading: false });
        const roof = new THREE.Mesh(GEO.houseRoof, color);
        roof.position.y = 0.155;
        const chimney = new THREE.Mesh(GEO.chimney, mat('#8a5f4a'));
        chimney.position.set(0.08, 0.31, -0.06);
        g.add(body, roof, chimney, ...this.facade(0, 0.112));
      } else {
        const body = new THREE.Mesh(GEO.cityBody, color);
        body.position.set(0.04, 0.085, 0);
        const tower = new THREE.Mesh(GEO.cityTower, color);
        tower.position.set(-0.1, 0.16, 0);
        const roof = new THREE.Mesh(GEO.cityRoof, color);
        roof.position.set(-0.1, 0.405, 0);
        roof.rotation.y = Math.PI / 4;
        g.add(body, tower, roof, ...this.facade(0.09, 0.132));
      }
      g.traverse((o) => (o.castShadow = true));
      outline(g, this.colors[b.owner]);
      // De biais, pour montrer façade et pignon ; une ville fortifiée reste dans l'axe de ses remparts.
      if (b.kind === 'settlement') g.rotation.y = -0.7;
      g.scale.setScalar(b.kind === 'settlement' ? 1.4 : 1.35);
      g.position.set(v.x, TOP, v.y);
      this.addPiece(key, g);
    }
    if (view.ck) this.syncCk(view, seen);
    for (const [key, obj] of this.pieceKeys) {
      if (!seen.has(key)) {
        this.pieces.remove(obj);
        this.pieceKeys.delete(key);
      }
    }

    const rt = board.tiles[view.robber];
    if (this.robberTile !== view.robber) {
      const to = new THREE.Vector3(rt.x + 0.42, TOP, rt.y + 0.34);
      if (this.robberTile < 0 || !this.robber.visible) {
        this.robber.position.copy(to);
        this.robber.visible = true;
      } else {
        const from = this.robber.position.clone();
        this.tween(900, (k) => {
          const e = easeInOut(k);
          this.robber.position.lerpVectors(from, to, e);
          this.robber.position.y = TOP + Math.sin(k * Math.PI) * 1.4;
        });
      }
      this.robberTile = view.robber;
    }

    const pt = view.pirate ?? null;
    if (pt === null) this.pirate.visible = false;
    else if (this.pirateTile !== pt) {
      const t = board.tiles[pt];
      const to = new THREE.Vector3(t.x, 0.0, t.y);
      if (!this.pirate.visible) {
        this.pirate.position.copy(to);
        this.pirate.visible = true;
      } else {
        const from = this.pirate.position.clone();
        this.tween(1100, (k) => {
          this.pirate.position.lerpVectors(from, to, easeInOut(k));
          this.pirate.rotation.y = Math.sin(k * Math.PI) * 0.6;
        });
      }
      this.pirateTile = pt;
    }
  }

  /** Cités et Remparts : chevaliers, remparts, métropoles et marchand. */
  private syncCk(view: GameView, seen: Set<string>) {
    const ck = view.ck!;
    const at = (v: number) => view.board.vertices[v];
    const put = (key: string, make: () => THREE.Group, x: number, z: number) => {
      seen.add(key);
      if (this.pieceKeys.has(key)) return;
      const g = make();
      g.traverse((o) => (o.castShadow = !(o instanceof THREE.Sprite)));
      g.position.set(x, TOP, z);
      this.addPiece(key, g);
    };
    const mesh = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
      const o = new THREE.Mesh(geo, m);
      o.position.set(x, y, z);
      return o;
    };
    for (const [vid, k] of Object.entries(ck.knights)) {
      const v = at(Number(vid));
      put(
        `k${vid}:${k.owner}:${k.level}:${k.active}`,
        () => {
          const g = new THREE.Group();
          const color = mat(this.colors[k.owner], { flatShading: false });
          // Actif : casque et écu dorés ; inactif : acier terne.
          const metal = mat(k.active ? '#f2c14e' : '#8d8f94', { flatShading: false });
          const h = 0.85 + k.level * 0.18;
          const body = mesh(GEO.knightBody, color, 0, 0.05 + 0.1 * h, 0);
          body.scale.y = h;
          g.add(mesh(GEO.knightBase, color, 0, 0.025, 0), body, mesh(GEO.knightHead, metal, 0, 0.09 + 0.2 * h, 0));
          const shield = mesh(GEO.knightShield, metal, 0, 0.05 + 0.1 * h, 0.11);
          shield.rotation.x = Math.PI / 2;
          g.add(shield);
          outline(g, this.colors[k.owner]);
          g.scale.setScalar(1.2);
          const badge = textSprite(String(k.level), '#33281f', { bg: k.active ? '#f6c650' : '#e0d6c4', size: 0.26 });
          badge.position.set(0, 0.34 + 0.2 * h, 0);
          g.add(badge);
          return g;
        },
        v.x,
        v.y,
      );
    }
    for (const vid of ck.walls) {
      const v = at(vid);
      put(
        `w${vid}`,
        () => {
          const g = new THREE.Group();
          const stone = mat('#b9b4a8');
          for (const [x, z, r] of [[0, 0.24, 0], [0, -0.24, 0], [0.24, 0, Math.PI / 2], [-0.24, 0, Math.PI / 2]] as const) {
            const w = mesh(GEO.wallSide, stone, x, 0.06, z);
            w.rotation.y = r;
            g.add(w);
          }
          for (const x of [-0.24, 0.24]) for (const z of [-0.24, 0.24]) g.add(mesh(GEO.wallTower, stone, x, 0.09, z));
          g.scale.setScalar(1.25);
          return g;
        },
        v.x,
        v.y,
      );
    }
    for (const t of TRACKS) {
      const vid = ck.metropolis[t];
      if (vid === null) continue;
      const v = at(vid);
      put(
        `m${t}${vid}`,
        () => {
          const g = new THREE.Group();
          g.add(mesh(GEO.metroTower, mat('#f3ead6'), 0.13, 0.31, -0.06), mesh(GEO.metroRoof, mat(TRACK_COLOR[t]), 0.13, 0.73, -0.06));
          g.scale.setScalar(1.3);
          return g;
        },
        v.x,
        v.y,
      );
    }
    if (ck.merchant) {
      const t = view.board.tiles[ck.merchant.tile];
      const owner = ck.merchant.player;
      put(
        `merchant${t.id}:${owner}`,
        () => {
          const g = new THREE.Group();
          g.add(mesh(GEO.merchantBody, mat(this.colors[owner]), 0, 0.17, 0), mesh(GEO.knightHead, mat('#e9c9a0'), 0, 0.37, 0), mesh(GEO.merchantHat, mat('#e2b23c'), 0, 0.43, 0));
          const tag = textSprite('2:1', '#1d1608', { bg: '#e2b23c', size: 0.22 });
          tag.position.set(0, 0.62, 0);
          g.add(tag);
          return g;
        },
        t.x - 0.36,
        t.y + 0.3,
      );
    }
  }

  private addPiece(key: string, obj: THREE.Object3D) {
    this.pieceKeys.set(key, obj);
    this.pieces.add(obj);
    const y = obj.position.y;
    const fresh = this.boardKeyAge() > 1.5;
    if (!fresh) return;
    obj.position.y = y + 1.6;
    this.tween(600, (k) => {
      obj.position.y = y + 1.6 * (1 - easeOutBack(k));
    });
  }

  private bornAt = performance.now();
  private boardKeyAge() {
    return (performance.now() - this.bornAt) / 1000;
  }

  // ───────────────────── Modes et marqueurs ─────────────────────

  /** Repère visé, en attente de confirmation. */
  private aim: number | null = null;
  setAim(id: number | null) {
    this.aim = id;
  }

  setMode(mode: Mode, color = '#ffb938') {
    this.mode = mode;
    this.aim = null;
    this.markers.clear();
    if (!this.board) return;
    // Sur une pièce du joueur, un repère à sa couleur se perdrait : on le met en blanc.
    if (mode.kind === 'vertex' && mode.high) color = '#ffffff';
    const markMat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.45 });
    // Un liseré crème sous chaque repère : il se détache du blé comme de l'argile.
    const haloMat = new THREE.MeshBasicMaterial({ color: '#fffaf0' });
    const halo = (geo: THREE.BufferGeometry, sx: number, sz: number) => {
      const h = new THREE.Mesh(geo, haloMat);
      h.scale.set(sx, 0.9, sz);
      h.position.y = -0.012;
      h.raycast = () => {};
      return h;
    };
    const seaMat = new THREE.MeshStandardMaterial({ color: '#e8fbff', emissive: '#9be7ff', emissiveIntensity: 0.6, transparent: true, opacity: 0.9 });
    if (mode.kind === 'settlement' || mode.kind === 'city' || mode.kind === 'vertex') {
      const y = mode.kind === 'city' ? 0.36 : mode.kind === 'vertex' && mode.high ? 0.62 : 0.04;
      for (const id of mode.vertices) {
        const v = this.board.vertices[id];
        const m = new THREE.Mesh(GEO.vertexMarker, markMat);
        m.position.set(v.x, TOP + y, v.y);
        m.add(halo(GEO.vertexMarker, 1.35, 1.35));
        m.userData = { kind: 'vertex', id, pulse: true };
        this.markers.add(m);
      }
    } else if (mode.kind === 'road') {
      const sea = new Set(mode.shipEdges ?? []);
      for (const id of [...mode.edges, ...(mode.shipEdges ?? []).filter((e) => !mode.edges.includes(e))]) {
        const onSea = sea.has(id) && !mode.edges.includes(id);
        const spot = this.edgeSpot(id, onSea);
        const m = new THREE.Mesh(GEO.edgeMarker, onSea ? seaMat : markMat);
        m.position.set(spot.x, spot.y + 0.04, spot.z);
        m.rotation.y = spot.rot;
        m.add(halo(GEO.edgeMarker, 1.12, 1.6));
        m.userData = { kind: 'edge', id, pulse: true };
        this.markers.add(m);
      }
    }
  }

  selectTile(id: number | null) {
    this.selectedTile = id;
  }

  // ───────────────────── Événements animés ─────────────────────

  playEvents(events: GameEvent[], view: GameView) {
    for (const ev of events) {
      if (ev.type === 'produce') {
        for (const tid of ev.tiles) this.pulseTile(tid);
        let i = 0;
        for (const [p, gains] of Object.entries(ev.gains)) {
          for (const [res, n] of Object.entries(gains)) {
            if (!n) continue;
            // On cherche une case de ce joueur qui a produit cette ressource.
            const tid = ev.tiles.find((t) => view.board.tiles[t].vertices.some((v) => view.buildings[v]?.owner === Number(p))) ?? ev.tiles[0];
            if (tid === undefined) continue;
            const t = view.board.tiles[tid];
            this.floatText(`+${n} ${RESOURCE_LABEL[res as Resource]}`, view.players[Number(p)].color, t.x, t.y, i++ * 140);
          }
        }
      } else if (ev.type === 'roll') {
        const sum = ev.dice[0] + ev.dice[1];
        for (const t of view.board.tiles) if (t.number === sum) this.bounceToken(t.id);
      }
    }
  }

  private pulseTile(id: number) {
    const t = this.tiles[id];
    if (!t) return;
    const m = t.top.material as THREE.MeshStandardMaterial;
    this.tween(1400, (k) => {
      const s = Math.sin(k * Math.PI);
      m.emissive.setRGB(s * 0.35, s * 0.28, s * 0.1);
      t.liftTarget = s * 0.12;
    });
  }

  private bounceToken(id: number) {
    const tok = this.tiles[id]?.token;
    if (!tok) return;
    this.tween(700, (k) => {
      tok.position.y = TOP + 0.08 + Math.sin(k * Math.PI) * 0.35;
      tok.rotation.y = k * Math.PI * 2;
    });
  }

  private floatText(text: string, color: string, x: number, z: number, delay: number) {
    const sp = textSprite(text, color, { bg: '#452f22', size: 0.34 });
    sp.position.set(x, TOP + 0.6, z);
    sp.material.opacity = 0;
    this.fx.add(sp);
    this.tween(
      1800,
      (k) => {
        sp.position.y = TOP + 0.6 + k * 0.9;
        sp.material.opacity = k < 0.15 ? k / 0.15 : k > 0.75 ? (1 - k) / 0.25 : 1;
      },
      () => {
        this.fx.remove(sp);
        sp.material.map?.dispose();
        sp.material.dispose();
      },
      delay,
    );
  }

  // ───────────────────── Boucle et interactions ─────────────────────

  private tween(dur: number, update: (k: number) => void, done?: () => void, delay = 0) {
    this.tweens.push({ t0: performance.now() + delay, dur, update, done });
  }

  private resize() {
    const w = this.el.clientWidth;
    const h = this.el.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.camera.aspect = w / h;
    // Sur un écran étroit, on recule pour voir toute l'île.
    this.camera.fov = w / h < 0.9 ? 30 : 22;
    this.camera.updateProjectionMatrix();
    if (!this.moved) this.resetCamera(false);
  }

  private onMove = (e: PointerEvent) => {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  };

  private onDown = (e: PointerEvent) => {
    this.down = { x: e.clientX, y: e.clientY };
    this.onMove(e);
  };

  private onUp = (e: PointerEvent) => {
    if (!this.down) return;
    const moved = Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y);
    this.down = null;
    if (moved > (e.pointerType === 'touch' ? 12 : 6)) return;
    this.onMove(e);
    const hit = this.pick();
    if (!hit) {
      this.selectedTile = null;
      this.onSelectTile(null);
      return;
    }
    const { kind, id } = hit.userData as { kind: string; id: number };
    const touch = e.pointerType === 'touch';
    if (kind === 'vertex') this.handlers.onVertex(id, touch);
    else if (kind === 'edge') this.handlers.onEdge(id, touch);
    else if (kind === 'tile') {
      if (this.mode.kind === 'robber') {
        if (this.mode.tiles.includes(id)) this.handlers.onTile(id, touch);
      } else {
        this.selectedTile = this.selectedTile === id ? null : id;
        this.onSelectTile(this.selectedTile);
      }
    }
  };

  private pick(): THREE.Object3D | null {
    this.raycaster.setFromCamera(this.pointer, this.camera);
    if (this.markers.children.length) {
      const hits = this.raycaster.intersectObjects(this.markers.children, false);
      if (hits.length) return hits[0].object;
      // Tolérance au doigt : le marqueur le plus proche du rayon.
      let best: THREE.Object3D | null = null;
      let bestD = matchMedia('(pointer: coarse)').matches ? 0.42 : 0.22;
      const ray = this.raycaster.ray;
      for (const m of this.markers.children) {
        const d = ray.distanceToPoint(m.position);
        if (d < bestD) {
          bestD = d;
          best = m;
        }
      }
      if (best) return best;
      if (this.mode.kind !== 'robber') return null;
    }
    const targets = this.tiles.flatMap((t) => t.lift.children.filter((c) => c.userData.kind === 'tile'));
    const hits = this.raycaster.intersectObjects(targets, false);
    return hits[0]?.object ?? null;
  }

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    const t = this.clock.getElapsedTime();

    // Interpolations en cours.
    this.tweens = this.tweens.filter((tw) => {
      if (now < tw.t0) return true;
      const k = Math.min(1, (now - tw.t0) / tw.dur);
      tw.update(k);
      if (k >= 1) {
        tw.done?.();
        return false;
      }
      return true;
    });

    // Survol.
    const hit = this.down ? null : this.pick();
    if (hit !== this.hovered) {
      this.hovered = hit;
      this.renderer.domElement.style.cursor = hit ? 'pointer' : 'grab';
    }
    const hoverTile = hit?.userData.kind === 'tile' ? (hit.userData.id as number) : -1;
    const facing = this.controls.getAzimuthalAngle();
    this.tiles.forEach((obj, i) => {
      // Les numéros restent droits quand on tourne autour du plateau.
      if (obj.token) (obj.token.userData.face as THREE.Mesh).rotation.z = facing;
      const robberable = this.mode.kind === 'robber' && this.mode.tiles.includes(i);
      const target = i === this.selectedTile || (robberable && i === this.aim) ? 0.2 : i === hoverTile && (this.mode.kind === 'none' || robberable) ? 0.14 : robberable ? 0.05 : 0;
      obj.hover += (target - obj.hover) * 0.18;
      obj.lift.position.y = obj.hover + obj.liftTarget;
    });

    // Marqueurs qui respirent.
    for (const m of this.markers.children) {
      const aimed = this.aim !== null && m.userData.id === this.aim;
      const s = this.aim !== null ? (aimed ? 1.75 : 0.62) : 1 + Math.sin(t * 4) * 0.12 + (m === hit ? 0.35 : 0);
      m.scale.set(s, 1, s);
    }

    // Vagues et bateaux.
    if (!this.calm) this.seaUniforms.uTime.value = t;
    for (const b of this.boats) {
      if (b.userData.phase === undefined) continue;
      b.position.y = 0.02 + Math.sin(t * 1.4 + b.userData.phase) * 0.025;
      b.rotation.z = Math.sin(t * 1.1 + b.userData.phase) * 0.05;
    }

    // La brume tourne lentement.
    this.robber.children.forEach((c) => {
      if (c.userData.phase === undefined) return;
      const a = c.userData.phase + t * 0.6;
      c.position.x = Math.cos(a) * 0.3;
      c.position.z = Math.sin(a) * 0.24;
    });

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };
}
