// Plateau en Three.js : île low-poly, cases en dalles, pièces des joueurs,
// marqueurs de construction et animations (dés, production, pose, brume).

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { fogMesh, knightMesh, landmarkMesh, merchantMesh, prowlerMesh, rampartMesh } from './pawns3d';
import { indexed, snowed, BUILDING_SCALE, buildingMesh, FLUES, lifted, ROAD_GAP, roadMesh } from './pieces3d';
import { Smoke } from './smoke3d';
import { DRIFTS, NOISE, SEA_GLSL } from '../seaGlsl';
import { cloudShadows, Gulls } from './life3d';
import { bollardMesh, corsairMesh, pierMesh, shipMesh, traderMesh } from './boats3d';
import { cobbleMesh, jettyMesh, rampartsOf } from './remparts3d';
import { dressTile } from './scenery3d';
import { asteroids, blackHole, deadStar, domeMesh, flame, groundGlow, heavens, laneDots, laneLines, nebula, PLANET_R, planetMesh, rocketMesh, saucerMesh, siteRing, SKY, stationMesh, trailPuff, wormholeMesh } from './space3d';
import { gateMesh, ASH_TINT, homeMesh, loopMesh, pathMesh, SPA_TINT, stationMesh as gareMesh, trackMesh, Train, Volcano } from './hanami3d';
import { coalFlue, coalMesh, lighthouseMesh, roofMesh, streetMesh, windMesh } from './energies3d';
import { loadModels, markOf, model, modelsReady, packOf } from './models3d';
import { moodOf, SUMMER, waterOf, type Mood } from './moods';
import { archMesh, trailMesh, DUST, pennant, Tumbleweeds, wagonMesh } from './crossing3d';
import { Clouds, film, Halos, lampsOf, Veil, Weather } from './lofi3d';
import { footprint, hexReach, paintGround, SOIL, soilMat, soils, type Painter } from './ground3d';
import { eastShore } from '../../shared/crossing';
import { slopes } from '../../shared/hanami';
import { SMOG_MAX } from '../../shared/energies';
import { isSite } from '../../shared/space';
import { resLabel } from '../../shared/engine';
import type { Board, GameEvent, GameView, Resource, Terrain } from '../../shared/types';
import { RESOURCE_COLOR, TERRAIN_RESOURCE, TRACKS } from '../../shared/types';

export type Mode =
  | { kind: 'none' }
  /** `city` : on pose directement une ville (mise en place de Cités et Remparts). */
  | { kind: 'settlement' | 'city'; vertices: number[]; city?: boolean }
  /** `lay` : on y pose une route ou un navire, plutôt que d'en choisir un déjà là. */
  | { kind: 'road'; edges: number[]; shipEdges?: number[]; lay?: boolean }
  /** Choix d'une case ; `carry` : c'est la brume (ou le corsaire) qu'on déplace. */
  | { kind: 'robber'; tiles: number[]; carry?: boolean }
  /** Choix libre d'un sommet (chevaliers, remparts…) ; `high` : au-dessus des pièces ; `idle` : simple proposition, les cases se touchent toujours. */
  | { kind: 'vertex'; vertices: number[]; high?: boolean; idle?: boolean };

export interface BoardHandlers {
  /** `touch` : au doigt, l'interface demande de confirmer avant de poser. */
  onVertex(id: number, touch?: boolean): void;
  onEdge(id: number, touch?: boolean): void;
  onTile(id: number, touch?: boolean): void;
}

const TOP = 0.32; // hauteur du dessus des cases
const ON_TOKEN = TOP + 0.12; // dessus d'un jeton
/** Échelle des centrales. */
const PLANT = 1.12;
const ROBBER_BACK = -0.33; // le rôdeur se tient derrière le chiffre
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
  const flat = new THREE.ExtrudeGeometry(shape, { depth: height - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 4 });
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

/** Contour d'une case, à plat, juste à l'intérieur des routes. */
function hexRing(outer: number, inner: number) {
  const trace = <T extends THREE.Path>(into: T, r: number) => {
    const at = (k: number) => new THREE.Vector2(Math.cos((k * Math.PI) / 3) * r, Math.sin((k * Math.PI) / 3) * r);
    for (let k = 0; k < 6; k++) {
      const from = at(k).lerp(at(k - 1), 0.2);
      const to = at(k).lerp(at(k + 1), 0.2);
      if (k) into.lineTo(from.x, from.y);
      else into.moveTo(from.x, from.y);
      into.quadraticCurveTo(at(k).x, at(k).y, to.x, to.y);
    }
    into.closePath();
    return into;
  };
  const shape = trace(new THREE.Shape(), outer);
  shape.holes.push(trace(new THREE.Path(), inner));
  return new THREE.ShapeGeometry(shape, 6).rotateX(-Math.PI / 2);
}

/** Flèche plate vers le bas, élargie de `grow` pour son liseré. */
function arrowShape(grow: number) {
  const g = grow;
  const pts = [[0, -g * 1.5], [0.19 + g * 1.9, 0.19 + g * 0.45], [0.19 + g * 1.9, 0.19 + g], [0.08 + g, 0.19 + g], [0.08 + g, 0.38 + g], [-0.08 - g, 0.38 + g], [-0.08 - g, 0.19 + g], [-0.19 - g * 1.9, 0.19 + g], [-0.19 - g * 1.9, 0.19 + g * 0.45]];
  return new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))));
}

const GEO = {
  /** L'eau d'une case noyée, dans sa digue de sable. */
  pool: hexRing(0.79, 0.001),
  token: pebbleHex(0.35, 0.075, 0.25, 0.018),
  tokenTop: pebbleHex(0.31, 0.04, 0.25, 0.01),
  tokenFace: new THREE.PlaneGeometry(0.58, 0.58),
  vertexMarker: new THREE.CylinderGeometry(0.125, 0.125, 0.05, 24),
  edgeMarker: new RoundedBoxGeometry(0.52, 0.05, 0.12, 3, 0.024),
  /** Flèche qui désigne une pièce déjà posée, pointe en bas à l'origine. */
  arrow: arrowShape(0),
  arrowEdge: arrowShape(0.045),
  target: new THREE.CylinderGeometry(0.3, 0.3, 0.7, 10),
  tileRing: hexRing(0.93, 0.83),
  tileRingEdge: hexRing(0.955, 0.805),
  voidHex: hexPrism(0.98, 0.02),
};

/** Épaisseur du contour des pièces. */
const RIM = 0.0175;
/** Coque un peu plus grande que la forme : vue de dos, elle dessine le contour. */
const HULLS = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();
function hullOf(geo: THREE.BufferGeometry) {
  let g = HULLS.get(geo);
  if (!g) {
    // Une silhouette n'a pas besoin des petits détails : les points voisins se confondent en leur milieu.
    const cell = geo.getAttribute('surf') ? 0.011 : 0.004;
    const src = geo.getAttribute('position');
    const ids = new Map<number, number>();
    const sum: number[][] = [];
    const to = new Uint32Array(src.count);
    // Le carreau d'un point, en un seul nombre : 17 bits par axe.
    const step = (v: number) => Math.round(v / cell) + 65536;
    for (let i = 0; i < src.count; i++) {
      const [x, y, z] = [src.getX(i), src.getY(i), src.getZ(i)];
      const key = (step(x) * 131072 + step(y)) * 131072 + step(z);
      let id = ids.get(key);
      if (id === undefined) ids.set(key, (id = sum.push([0, 0, 0, 0]) - 1));
      const s = sum[id];
      s[0] += x;
      s[1] += y;
      s[2] += z;
      s[3]++;
      to[i] = id;
    }
    const pos = new Float32Array(sum.length * 3);
    sum.forEach((s, i) => {
      for (let k = 0; k < 3; k++) pos[i * 3 + k] = s[k] / s[3];
    });
    const ix = geo.index!.array;
    const kept: number[] = [];
    const faces: THREE.Vector3[][] = sum.map(() => []);
    const seen = new Set<number>();
    const [u, v, w] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (let i = 0; i < ix.length; i += 3) {
      const [a, b, c] = [to[ix[i]], to[ix[i + 1]], to[ix[i + 2]]];
      if (a === b || b === c || a === c) continue;
      const [low, high] = [Math.min(a, b, c), Math.max(a, b, c)];
      const key = (low * sum.length + (a + b + c - low - high)) * sum.length + high;
      if (seen.has(key)) continue;
      seen.add(key);
      kept.push(a, b, c);
      v.fromArray(pos, b * 3).sub(u.fromArray(pos, a * 3)).cross(w.fromArray(pos, c * 3).sub(u));
      if (v.lengthSq() < 1e-14) continue;
      const n = v.clone().normalize();
      // Une fois par orientation : dix triangles d'un même mur ne pèsent pas plus qu'un seul.
      for (const id of [a, b, c]) if (!faces[id].some((f) => f.dot(n) > 0.96)) faces[id].push(n);
    }
    // Décalage à épaisseur constante : aux arêtes vives, la pointe s'avance davantage.
    for (const [i, list] of faces.entries()) {
      const n = list.reduce((s, f) => s.add(f), new THREE.Vector3());
      if (n.lengthSq() < 1e-6) continue;
      n.normalize();
      const least = Math.max(0.74, Math.min(...list.map((f) => f.dot(n))));
      for (let k = 0; k < 3; k++) pos[i * 3 + k] += (n.getComponent(k) * RIM) / least;
    }
    g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(kept);
    HULLS.set(geo, g);
  }
  return g;
}

/** Contour des pièces : crème autour des couleurs vives, brun autour du blanc. Aucun terrain ne les avale. */
const RIMS = {
  light: lifted(new THREE.MeshBasicMaterial({ color: '#fff3d6', side: THREE.BackSide, depthWrite: false })),
  dark: lifted(new THREE.MeshBasicMaterial({ color: '#3a2417', side: THREE.BackSide, depthWrite: false })),
};
function outline(obj: THREE.Object3D, color: string, order = 1) {
  const { r, g, b } = new THREE.Color(color);
  const rim = 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.6 ? RIMS.dark : RIMS.light;
  const meshes: THREE.Mesh[] = [];
  obj.traverse((o) => o instanceof THREE.Mesh && meshes.push(o));
  // Le contour passe avant la pièce, sans profondeur : seule la silhouette reste cernée.
  for (const m of meshes) {
    const hull = new THREE.Mesh(hullOf(m.geometry), rim);
    hull.renderOrder = order;
    m.renderOrder = order + 0.5;
    m.add(hull);
  }
}

/** Copie translucide d'une pièce, pour montrer où elle irait. */
function ghostly(o: THREE.Object3D) {
  o.traverse((c) => {
    if (!(c instanceof THREE.Mesh)) return;
    const m = (c.material as THREE.Material).clone();
    m.transparent = true;
    m.opacity = 0.8;
    c.material = lifted(m);
    c.castShadow = false;
  });
  return o;
}

/** Matière commune des décors fusionnés : la couleur est portée par les sommets. */
/** Le jeu devant, le décor derrière : les pièces sont agrandies, les couleurs du décor adoucies. */
const PIECE = 1.2;
/** Où se dresse la tour d'une métropole, dans la cour de son château. */
const METRO_AT = [0.033, 0.1, -0.061] as const;

/** Décor fusionné ; `snow` : épaisseur de neige sur ce qui regarde le ciel. */
function bakedMat(snow = 0) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float glow;\nvarying float vGlow;\nvarying vec3 vSpot;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;\nvSpot = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlow;\nvarying vec3 vSpot;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), diffuseColor.rgb, 0.96);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        ${
          snow
            ? `float up = (vec4(normal, 0.0) * viewMatrix).y + sin(vSpot.x * 31.0 + vSpot.z * 17.0) * 0.05;
        float cover = smoothstep(0.5, 0.66, up) * smoothstep(0.352, 0.366, vSpot.y) * (1.0 - vGlow) * ${snow.toFixed(2)};
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.965, 1.0), min(1.0, cover * 1.5));`
            : ''
        }`)
      .replace('#include <opaque_fragment>', 'outgoingLight = mix(outgoingLight, diffuseColor.rgb * 1.2, vGlow);\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => `decor${snow}`;
  return m;
}
const BAKED = bakedMat();
/** Le même décor, sous la première neige. */
const SNOWY = bakedMat(0.62);
/** Le même décor, sous les cendres du volcan. */
const ASHEN = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, color: '#8b8583' });

/** Place vide d'une case qui attend d'être construite. */
function awaited(): TileObj {
  const group = new THREE.Group();
  const lift = new THREE.Group();
  group.add(lift);
  return { group, lift, top: new THREE.Mesh(undefined, new THREE.MeshStandardMaterial()), token: null, mist: null, sails: null, flues: [], hover: 0, liftTarget: 0, awaited: true };
}

/**
 * Fusionne les décors opaques d'une case en un seul maillage. Une case en compte
 * jusqu'à cent : sans cela, le téléphone paierait un appel de dessin pour chacun.
 */
function bake(group: THREE.Group, dress = BAKED): THREE.Mesh | null {
  group.updateMatrixWorld(true);
  const parts: THREE.BufferGeometry[] = [];
  const done: THREE.Mesh[] = [];
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    const material = m.material as THREE.MeshStandardMaterial;
    if (!m.isMesh || m.userData.spin || material.transparent || material.metalness > 0 || material.emissive.getHex()) return;
    const src = m.geometry.index ? m.geometry : indexed(m.geometry.clone());
    const g = new THREE.BufferGeometry();
    g.setIndex(src.index);
    g.setAttribute('position', src.getAttribute('position').clone());
    g.setAttribute('normal', src.getAttribute('normal').clone());
    g.applyMatrix4(m.matrixWorld);
    const n = g.getAttribute('position').count;
    const col = new Float32Array(n * 3);
    const own = src.getAttribute('color')?.array;
    const { r, g: green, b } = material.color;
    for (let o = 0; o < n * 3; o += 3) {
      col[o] = own ? r * own[o] : r;
      col[o + 1] = own ? green * own[o + 1] : green;
      col[o + 2] = own ? b * own[o + 2] : b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const [lit, surf] = [src.getAttribute('glow'), src.getAttribute('surf')];
    const glow = new Float32Array(n);
    if (lit || surf) for (let i = 0; i < n; i++) glow[i] = lit ? lit.getX(i) : surf.getY(i);
    g.setAttribute('glow', new THREE.BufferAttribute(glow, 1));
    parts.push(g);
    done.push(m);
  });
  if (!parts.length) return null;
  for (const m of done) m.removeFromParent();
  const geo = mergeGeometries(parts);
  const mesh = new THREE.Mesh(geo, dress);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

const SEA_FAR = 3;
const SEA_TEX = 256;
/** Étendue de la mer peinte, en largeurs de carte ; au-delà, un bleu uni. */
const SEA_BAKE = 1.5;

type Tween = { t0: number; dur: number; update: (k: number) => void; done?: () => void };

function easeOutBack(k: number) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2);
}
const easeInOut = (k: number) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);

/** Tache floue : la matière de la brume. */
let mistMap: THREE.CanvasTexture | null = null;
function mistTexture() {
  if (mistMap) return mistMap;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  for (const [x, y, r] of [[64, 66, 58], [42, 72, 38], [86, 70, 38], [60, 50, 34]]) {
    const f = g.createRadialGradient(x, y, 0, x, y, r);
    f.addColorStop(0, 'rgba(255,255,255,.55)');
    f.addColorStop(0.5, 'rgba(255,255,255,.26)');
    f.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = f;
    g.fillRect(0, 0, 128, 128);
  }
  return (mistMap = new THREE.CanvasTexture(c));
}

const mistPuff = (opacity: number) => new THREE.Sprite(lifted(new THREE.SpriteMaterial({ map: mistTexture(), color: '#ece8f7', transparent: true, opacity, depthWrite: false })));

function textSprite(text: string, color: string, opts: { size?: number; bg?: string; line?: string; font?: string; dot?: string; art?: string } = {}) {
  const c = document.createElement('canvas');
  const scale = 2;
  const font = opts.font ?? `600 ${44 * scale}px "Fredoka", sans-serif`;
  const ctx = c.getContext('2d')!;
  ctx.font = font;
  const lead = (opts.art ? 58 : opts.dot ? 40 : 0) * scale;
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
  if (opts.line) {
    // Sans fond, un contour net détache le texte de l'eau comme des voiles.
    g.strokeStyle = opts.line;
    g.lineWidth = 11 * scale;
    g.lineJoin = 'round';
    g.strokeText(text, (c.width + lead) / 2, c.height / 2 + 2);
  }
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
  if (opts.art) {
    // L'illustration remplace la pastille dès qu'elle est chargée.
    const img = new Image();
    img.onload = () => {
      if (opts.bg) {
        g.fillStyle = opts.bg;
        g.fillRect(14 * scale, 8 * scale, 48 * scale, 48 * scale);
      } else g.clearRect(0, 0, 62 * scale, c.height);
      if (opts.line) {
        g.shadowColor = opts.line;
        g.shadowBlur = 5 * scale;
        for (let i = 0; i < 3; i++) g.drawImage(img, 12 * scale, 5 * scale, 54 * scale, 54 * scale);
        g.shadowBlur = 0;
        g.shadowColor = 'transparent';
      }
      g.drawImage(img, 12 * scale, 5 * scale, 54 * scale, 54 * scale);
      tex.needsUpdate = true;
    };
    img.src = `/art/${opts.art}.webp`;
  }
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
  const h = opts.size ?? 0.32;
  sp.scale.set((h * c.width) / c.height, h, 1);
  return sp;
}

const tokenTextures = new Map<number, THREE.CanvasTexture>();
/** `far` : vu de loin, le chiffre prend toute la place des points, illisibles à cette taille. */
function tokenTexture(n: number, far = false) {
  const key = far ? -n : n;
  let t = tokenTextures.get(key);
  if (t) return t;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const hot = n === 6 || n === 8;
  // Un filet tracé à la plume, tout autour.
  g.lineWidth = 3;
  g.strokeStyle = hot ? 'rgba(165,52,42,.5)' : 'rgba(110,80,52,.38)';
  g.beginPath();
  for (let i = 0; i <= 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const r = hexReach(a) * 122;
    g[i ? 'lineTo' : 'moveTo'](128 + Math.cos(a) * r, 128 + Math.sin(a) * r);
  }
  g.closePath();
  g.stroke();
  g.fillStyle = hot ? '#a5342a' : '#33281f';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `600 ${far ? (n > 9 ? 178 : 214) : 150}px "Fredoka", sans-serif`;
  g.fillText(String(n), 128, far ? 138 : 112);
  // Des points comme sur les vrais jetons ; le pourcentage s'affiche en touchant la case.
  const pips = far ? 0 : 6 - Math.abs(7 - n);
  for (let i = 0; i < pips; i++) {
    g.beginPath();
    g.arc(128 + (i - (pips - 1) / 2) * 22, 196, 8, 0, Math.PI * 2);
    g.fill();
  }
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  tokenTextures.set(key, t);
  return t;
}

interface TileObj {
  group: THREE.Group;
  lift: THREE.Group;
  top: THREE.Mesh;
  token: THREE.Group | null;
  /** Banc de brume d'une terre inconnue. */
  mist: THREE.Object3D | null;
  /** Ailes du moulin. */
  sails: THREE.Object3D | null;
  /** Cheminées du hameau, dans le repère de la case. */
  flues: THREE.Vector3[];
  hover: number;
  liftTarget: number;
  /** Place vide : la case n'est pas encore construite. */
  awaited?: true;
}

/** La case d'où vient un gain : une case de ce joueur, du bon terrain s'il y en a une. */
export function sourceOf(view: GameView, tiles: number[], player: number, card: string): number | undefined {
  const from = { paper: 'wood', cloth: 'sheep', coin: 'ore' }[card] ?? card;
  const own = tiles.filter((t) => view.board.tiles[t].vertices.some((v) => view.buildings[v]?.owner === player));
  return own.find((t) => TERRAIN_RESOURCE[view.board.tiles[t].terrain] === from) ?? own[0] ?? tiles[0];
}

/** Cap des barques des ports : le même vent pour toutes. */
const SHIP_YAW = -0.6;

/** Où finissent les pontons d'un port et où s'amarre son bateau : assez loin pour que la coque ne touche pas le quai. */
function berth(p: { x: number; y: number; angle: number }) {
  const [dx, dz] = [Math.cos(p.angle), Math.sin(p.angle)];
  // Le port est à 0,55 du rivage ; le quai s'arrête un peu avant.
  const quay = { x: p.x - dx * 0.17, z: p.y - dz * 0.17 };
  // Encombrement de la coque (demi-longueur 0,32, demi-largeur 0,15) dans la direction du large.
  const off = p.angle + SHIP_YAW;
  const hull = Math.hypot(0.32 * Math.cos(off), 0.15 * Math.sin(off));
  const far = 0.13 + hull;
  return { quay, ship: { x: quay.x + dx * far, z: quay.z + dz * far } };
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
    ...NOISE,
    uTime: { value: 0 },
    uSpan: { value: 20 },
    uWater: { value: waterOf(SUMMER) },
    uFoam: { value: new THREE.Color(SUMMER.foam) },
    uWeb: { value: SUMMER.web },
    uDrift: { value: 0 as number },
    uCentre: { value: new THREE.Vector2() },
    uCoast: { value: new THREE.DataTexture(new Uint16Array(SEA_TEX * SEA_TEX), SEA_TEX, SEA_TEX, THREE.RedFormat, THREE.HalfFloatType) },
  };
  private calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  /**
   * Affichage simple : mer peinte une fois pour toutes, ni nuages ni oiseaux ni fumée, moins de
   * pixels, et surtout rien n'est redessiné tant que rien ne bouge.
   */
  private light = false;
  private sun!: THREE.DirectionalLight;
  private clouds!: THREE.Mesh;
  private veil = new Veil();
  private halos = new Halos();
  private puffs = new Clouds();
  private air: Weather[] = [];
  /** Matière des décors de ce plateau : à nu, ou sous la neige. */
  private dress = BAKED;
  private seas!: { full: THREE.Material; light: THREE.Material };
  private seaBake: THREE.WebGLRenderTarget | null = null;
  private uSea = { value: null as THREE.Texture | null };
  /** Jusqu'à quand dessiner à plein régime. */
  private busyUntil = 0;
  private lastDraw = 0;
  private turningUntil = 0;
  private pace = { from: 0, last: 0, frames: 0, bad: 0 };
  private touch = window.matchMedia('(pointer: coarse)').matches;
  /** Prévenu une fois si l'appareil ne suit pas. */
  onSlow: (() => void) | null = null;
  private gulls = new Gulls();
  private pirate = new THREE.Group();
  private pirateTile = -1;
  private boats: THREE.Object3D[] = [];
  private robber = new THREE.Group();
  private robberTile = -1;
  private robberFlying = false;
  /** Contours des cases à choisir, et pion fantôme sur celle qu'on vise. */
  private rings: { id: number; ring: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; edge: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> }[] = [];
  private ghost: { key: string; obj: THREE.Object3D; hides?: THREE.Object3D } | null = null;
  private view: GameView | null = null;
  private pieceColor = '#ffffff';
  private markColor = '#ffffff';
  private ghosts = { land: new THREE.Group(), sea: new THREE.Group() };
  private pieceKeys = new Map<string, THREE.Object3D>();
  private tweens: Tween[] = [];
  private mode: Mode = { kind: 'none' };
  private hovered: THREE.Object3D | null = null;
  private selectedTile: number | null = null;
  private raf = 0;
  private frame = 0;
  private smoke = new Smoke();
  private flueKey = '';
  private sky!: THREE.HemisphereLight;
  /** Étiquettes à garder lisibles quelle que soit la distance. */
  private labels: { sprite: THREE.Sprite; w: number; h: number; min: number }[] = [];
  private clock = new THREE.Clock();
  private ro: ResizeObserver;
  /** Le joueur a bougé la vue : on ne la recadre plus tout seul. */
  private moved = false;
  private dragFrom: THREE.Vector3 | null = null;
  /** Le joueur a déplacé la vue : on peut lui proposer de la recentrer. */
  onMoved?: (moved: boolean) => void;
  private down: { x: number; y: number } | null = null;
  private colors: string[] = [];
  onSelectTile: (id: number | null) => void = () => {};

  constructor(
    private el: HTMLElement,
    private handlers: BoardHandlers,
    light = false,
    /** Constellations : le ciel remplace la mer. */
    private space = false,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    film(this.renderer);
    // Relire le journal de chaque matière fait attendre la carte graphique : utile en développement seulement.
    this.renderer.debug.checkShaderErrors = !!import.meta.env?.DEV;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    const far = space ? SKY : SUMMER.water[3];
    this.renderer.setClearColor(far);
    this.scene.fog = new THREE.Fog(far, 60, 160);
    el.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.touchAction = 'none';

    this.camera = new THREE.PerspectiveCamera(34, 1, space ? 0.5 : 0.1, space ? 700 : 200);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 10;
    this.controls.maxDistance = 30;
    this.controls.minPolarAngle = 0.15;
    this.controls.maxPolarAngle = 1.12;
    this.controls.screenSpacePanning = false;
    this.controls.addEventListener('change', () => {
      this.stir();
      this.turningUntil = performance.now() + 250;
      // Un simple appui ne compte pas : il faut que la vue ait vraiment bougé.
      if (this.moved || !this.dragFrom || this.camera.position.distanceTo(this.dragFrom) < 0.15) return;
      this.moved = true;
      this.onMoved?.(true);
    });
    this.controls.addEventListener('start', () => (this.dragFrom = this.camera.position.clone()));
    this.resetCamera(false);

    this.buildEnvironment();
    this.scene.add(this.world);
    if (!this.calm && !space) this.world.add(this.smoke.points);
    this.world.add(this.pieces, this.markers, this.fx, this.robber, this.pirate, this.ghosts.land, this.ghosts.sea);
    this.pirate.visible = false;
    this.buildRobber();

    const dom = this.renderer.domElement;
    dom.addEventListener('pointermove', this.onMove);
    dom.addEventListener('pointerdown', this.onDown);
    dom.addEventListener('pointerup', this.onUp);
    dom.addEventListener('pointerleave', () => {
      this.pointer.set(-9, -9);
      this.stir();
    });

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(el);
    if (el.parentElement) this.ro.observe(el.parentElement);
    this.resize();
    this.setLight(light);
    this.loop();
  }

  /** Quelque chose a bougé : on dessine à plein régime pendant un instant. */
  private stir(ms = 700) {
    this.busyUntil = Math.max(this.busyUntil, performance.now() + ms);
  }

  /** Finesse la plus haute que l'appareil tient, en points par pixel. */
  private fine = 2;
  private setRatio(max: number) {
    const r = Math.min(window.devicePixelRatio, max);
    if (r !== this.renderer.getPixelRatio()) this.renderer.setPixelRatio(r);
  }

  setLight(on: boolean) {
    this.stir();
    if (on === this.light) return;
    this.light = on;
    this.setRatio(on ? 1.5 : this.fine);
    this.sun.shadow.mapSize.setScalar(on ? 1024 : 2048);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.plain();
    this.veil.mesh.visible = this.puffs.group.visible = !on;
    for (const a of this.air) a.points.visible = !on && !this.calm;
    this.lightLamps();
    if (this.space) return void (this.pace = { from: 0, last: 0, frames: 0, bad: 0 });
    this.clouds.visible = this.gulls.group.visible = this.smoke.points.visible = !on;
    this.sea.material = on ? this.seas.light : this.seas.full;
    this.bakeSea();
    this.pace = { from: 0, last: 0, frames: 0, bad: 0 };
  }

  /** L'appareil suit-il ? On mesure la cadence une fois le plateau posé, sur deux périodes de suite. */
  private gauge(now: number) {
    const p = this.pace;
    const dt = now - p.last;
    p.last = now;
    if (this.light || !this.onSlow) return;
    // Départ, ou retour d'un onglet caché : on laisse passer l'agitation du début.
    if (!p.from || dt > 1500) {
      p.from = now + 3000;
      p.frames = 0;
      return;
    }
    if (now < p.from) return;
    p.frames++;
    const span = now - p.from;
    if (span < 2500) return;
    // Un téléphone en économie d'énergie tient 30 images/s (33 ms) : ce n'est pas un appareil lent.
    const avg = span / p.frames;
    p.bad = avg > 40 ? p.bad + 1 : 0;
    p.from = now;
    p.frames = 0;
    // Une image un peu moins fine suffit souvent : on essaie avant de retirer quoi que ce soit.
    if (p.bad && this.fine > 1.5 && this.renderer.getPixelRatio() > 1.5) {
      this.setRatio((this.fine = 1.5));
      // Changer de finesse efface l'image : on la redessine aussitôt.
      this.stir();
      p.bad = 0;
      return;
    }
    if (p.bad > 1 || avg > 80) {
      const tell = this.onSlow;
      this.onSlow = null;
      tell();
    }
  }

  /**
   * Les formes et matières partagées entre plateaux gardent un lien vers chaque moteur qui les a
   * dessinées : sans ce passage, un plateau fermé resterait en mémoire. Un autre plateau ouvert
   * les renvoie simplement à la carte graphique à l'image suivante.
   */
  private release() {
    const seen = new Set<{ dispose(): void }>();
    const free = (x: unknown) => {
      if (x && typeof (x as { dispose?: unknown }).dispose === 'function' && !seen.has(x as { dispose(): void })) {
        seen.add(x as { dispose(): void });
        (x as { dispose(): void }).dispose();
      }
    };
    const material = (m: THREE.Material) => {
      for (const v of Object.values(m)) if (v instanceof THREE.Texture) free(v);
      if (m instanceof THREE.ShaderMaterial) for (const u of Object.values(m.uniforms)) if (u.value instanceof THREE.Texture) free(u.value);
      free(m);
    };
    this.scene.traverse((o) => {
      const d = o as THREE.Mesh;
      if (d.geometry) free(d.geometry);
      for (const m of [d.material, d.customDepthMaterial].flat()) if (m) material(m);
      if (o instanceof THREE.InstancedMesh || o instanceof THREE.Light) free(o);
    });
    for (const g of [...HULLS.keys(), ...HULLS.values()]) free(g);
    for (const m of [BAKED, SNOWY, ASHEN, ...matCache.values(), ...soils()]) material(m);
    free(this.seas.full);
    free(this.seas.light);
    free(this.seaBake);
    this.heaven?.dispose();
    free(this.scene.environment);
    free(this.scene.background);
  }

  /** `free` : rend tout de suite la carte graphique, pour une vue qui n'a servi qu'un instant. */
  dispose(free = false) {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.controls.dispose();
    this.release();
    this.renderer.dispose();
    if (free) this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }

  /** Vrai si la carte est vue depuis son grand côté. */
  private side = false;

  /** Cadre toutes les terres au plus près ; sur un écran en hauteur, une carte en largeur est vue de côté. */
  resetCamera(animate = true) {
    this.stir();
    this.moved = false;
    this.dragFrom = null;
    this.onMoved?.(false);
    const land = this.board?.tiles.filter((t) => t.terrain !== 'sea') ?? [];
    const xs = land.length ? land.map((t) => t.x) : [-3.5, 3.5];
    const zs = land.length ? land.map((t) => t.y) : [-3.5, 3.5];
    const [x0, x1, z0, z1] = [Math.min(...xs) - 1.3, Math.max(...xs) + 1.3, Math.min(...zs) - 1.3, Math.max(...zs) + 1.3];
    const free = { ...this.free };
    const narrow = free.aspect < 0.9;
    const side = narrow ? x1 - x0 > (z1 - z0) * 1.15 : (this.space || !!this.view?.hanami) && z1 - z0 > (x1 - x0) * 1.15;
    this.side = side;
    // Hanami, sur téléphone : la carte tient entre la consigne et la dernière nouvelle.
    if (narrow && (this.view?.hanami || this.view?.crossing)) {
      const px = 1 / Math.max(1, this.el.clientHeight);
      free.cy -= (92 - 52) * px;
      free.h -= (92 + 52) * px;
    }
    const tilt = narrow ? 0.52 : 0.7;
    const dir = new THREE.Vector3(side ? Math.sin(tilt) : 0, Math.cos(tilt), side ? 0 : Math.sin(tilt));
    const target = new THREE.Vector3((x0 + x1) / 2, 0, (z0 + z1) / 2);
    const points = (land.length ? land : [{ x: 3.5, y: 3.5 }, { x: -3.5, y: -3.5 }]).flatMap((t) =>
      [[1.3, 0], [-1.3, 0], [0.65, 1.1], [-0.65, 1.1], [0.65, -1.1], [-0.65, -1.1]].map(([dx, dz]) => new THREE.Vector3(t.x + dx, TOP, t.y + dz)),
    );
    for (const p of this.board?.ports ?? []) points.push(...(narrow ? [-0.72, 0.72] : [-0.5, 0.5]).map((d) => new THREE.Vector3(berth(p).ship.x + (side ? 0 : d), TOP, berth(p).ship.z + (side ? d : 0))));
    // Grande traversée : l'arche du Bout du monde est au large.
    if (this.view?.crossing) for (const d of [-0.5, 0.5]) points.push(new THREE.Vector3(x1 + 0.75, TOP + 0.9, (z0 + z1) / 2 + d));
    // Constellations : on vole aussi dans la bande de vide, elle doit rester à l'écran.
    if (this.space) points.push(...(this.board?.vertices ?? []).map((q) => new THREE.Vector3(q.x, TOP, q.y)));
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
        if (points.every((q) => (v.copy(q).project(probe), Math.abs(v.x - free.cx) < 0.97 * free.w && Math.abs(v.y - free.cy) < 0.93 * free.h))) far = d;
        else near = d;
      }
      probe.position.copy(target).addScaledVector(dir, far);
      probe.lookAt(target);
      probe.updateMatrixWorld();
      const ys = points.map((q) => v.copy(q).project(probe).y);
      const off = ((Math.min(...ys) + Math.max(...ys)) / 2 - free.cy) * far * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
      target.x -= side ? off : 0;
      target.z -= side ? 0 : off;
    }
    this.bounds.set(new THREE.Vector3(x0, 0, z0), new THREE.Vector3(x1, 0, z1)).expandByPoint(target);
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

  /** Lumière, eau et oiseaux du mode affiché. */
  private mood: Mood = SUMMER;
  private setMood(m: Mood) {
    if (m === this.mood) return;
    this.mood = m;
    this.sky.color.set(m.sky);
    this.sky.groundColor.set(m.bounce);
    this.sky.intensity = m.skyPower;
    this.sun.color.set(m.sun);
    this.sun.intensity = m.sunPower;
    if (this.space) return void this.veil.dress(m);
    this.sun.position.set(...m.sunAt);
    this.seaUniforms.uWater.value = waterOf(m);
    this.seaUniforms.uFoam.value.set(m.foam);
    this.seaUniforms.uWeb.value = m.web;
    this.seaUniforms.uDrift.value = DRIFTS[m.drift];
    this.renderer.setClearColor(m.water[3]);
    this.scene.fog?.color.set(m.water[3]);
    this.gulls.dress(m.birds);
    this.veil.dress(m);
    this.puffs.dress(m.clouds);
    this.dress = m.snow ? SNOWY : BAKED;
  }

  private buildEnvironment() {
    const m = this.mood;
    this.sky = new THREE.HemisphereLight(m.sky, m.bounce, m.skyPower);
    this.scene.add(this.sky);
    const sun = new THREE.DirectionalLight(m.sun, m.sunPower);
    sun.position.set(...m.sunAt);
    sun.shadow.radius = 4;
    sun.shadow.intensity = 0.66;
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = sc.bottom = -9;
    sc.right = sc.top = 9;
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.02;
    this.scene.add(sun);
    this.sun = sun;

    // La mer, jusqu'à l'horizon : tout son relief est peint par le GPU, à partir d'une carte de
    // distance à la côte (voir mapCoast).
    const coast = this.seaUniforms.uCoast.value;
    coast.magFilter = coast.minFilter = THREE.LinearFilter;
    this.sea = new THREE.Mesh(new THREE.PlaneGeometry(320, 320).rotateX(-Math.PI / 2), this.seaMaterial());
    this.seas = { full: this.sea.material as THREE.Material, light: this.paintedSea() };
    this.clouds = cloudShadows(this.seaUniforms.uTime);
    this.sea.position.y = -0.06;
    this.sea.receiveShadow = true;
    // Après les cases, qui la cachent en partie, et avant le contour des pièces.
    this.sea.renderOrder = 0.1;
    if (this.space) {
      this.heaven = heavens(this.renderer);
      this.heaven.life.visible = !this.light;
      this.scene.add(this.heaven.group, this.lanes);
      sc.left = sc.bottom = -12;
      sc.right = sc.top = 12;
    } else this.scene.add(this.sea, this.clouds, this.gulls.group, this.puffs.group);
    this.scene.add(this.veil.mesh, this.halos.points);
    this.veil.dress(m);
    this.puffs.dress(m.clouds);
    this.puffs.update(0);
    this.gulls.update(0);
  }

  /** Lagon turquoise, large profond, houle, reflets et vagues qui viennent mourir sur le sable. */
  private seaMaterial() {
    const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.52, metalness: 0 });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.seaUniforms);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vSea;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSea = position.xz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec2 vSea;\nuniform float uTime;\nuniform float uSpan;\nuniform vec2 uCentre;\nuniform sampler2D uCoast;\n${SEA_GLSL}`)
        .replace('#include <color_fragment>', 'diffuseColor.rgb = seaColor(vSea, texture2D(uCoast, (vSea - uCentre) / uSpan + 0.5).r, uTime);')
        .replace(
          '#include <normal_fragment_maps>',
          `normal = normalize((viewMatrix * vec4(swellUp(vSea, uTime), 0.0)).xyz);`,
        );
    };
    return m;
  }

  /** La même mer, immobile : une simple image, que le GPU n'a plus qu'à étaler. */
  private paintedSea() {
    const m = new THREE.MeshLambertMaterial({ color: '#ffffff' });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uSea: this.uSea, uSpan: this.seaUniforms.uSpan, uCentre: this.seaUniforms.uCentre, uWater: this.seaUniforms.uWater });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vSea;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSea = position.xz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vSea;\nuniform float uSpan;\nuniform vec2 uCentre;\nuniform vec3 uWater[4];\nuniform sampler2D uSea;').replace(
        '#include <color_fragment>',
        `vec2 at = (vSea - uCentre) / (uSpan * ${SEA_BAKE.toFixed(2)});
        vec3 painted = texture2D(uSea, at + 0.5).rgb;
        diffuseColor.rgb = mix(painted * painted, uWater[3], smoothstep(0.38, 0.5, max(abs(at.x), abs(at.y))));`,
      );
    };
    return m;
  }

  /** Peint la mer de l'affichage simple, avec sa houle et ses reflets figés. */
  private bakeSea() {
    if (this.space || !this.light || !this.board) return;
    this.seaBake ??= new THREE.WebGLRenderTarget(1536, 1536, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.uSea.value = this.seaBake.texture;
    const quad = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: { ...NOISE, uCoast: this.seaUniforms.uCoast, uSpan: this.seaUniforms.uSpan, uCentre: this.seaUniforms.uCentre, uWater: this.seaUniforms.uWater, uFoam: this.seaUniforms.uFoam, uWeb: this.seaUniforms.uWeb, uDrift: this.seaUniforms.uDrift },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        // La racine garde de la finesse dans les bleus sombres, sur 8 bits.
        fragmentShader: `varying vec2 vUv; uniform sampler2D uCoast; uniform float uSpan; uniform vec2 uCentre; ${SEA_GLSL}
          void main() {
            vec2 at = (vUv - 0.5) * ${SEA_BAKE.toFixed(2)};
            vec2 p = at * uSpan + uCentre;
            vec3 up = swellUp(p, 12.0);
            vec3 sun = normalize(vec3(${this.mood.sunAt.map((v) => v.toFixed(2)).join(', ')}));
            float k = mix(1.0, max(dot(up, sun), 0.0) / sun.y, 0.65);
            gl_FragColor = vec4(sqrt(clamp(seaColor(p, texture2D(uCoast, at + 0.5).r, 12.0) * k, 0.0, 1.0)), 1.0);
          }`,
        depthTest: false,
        depthWrite: false,
      }),
    );
    quad.frustumCulled = false;
    const scene = new THREE.Scene();
    scene.add(quad);
    this.renderer.setRenderTarget(this.seaBake);
    this.renderer.render(scene, new THREE.Camera());
    this.renderer.setRenderTarget(null);
    quad.geometry.dispose();
    quad.material.dispose();
  }

  /** Points de passage, places à prendre et bouches du trou de ver. */
  /** Affichage simple : le ciel et les planètes restent, les parures s'en vont. */
  private plain() {
    if (!this.heaven) return;
    this.heaven.life.visible = !this.light;
    this.scene.traverse((o) => void (o.userData.fancy && (o.visible = !this.light)));
  }
  private heaven: ReturnType<typeof heavens> | null = null;
  private lanes = new THREE.Group();
  private spinners: THREE.Object3D[] = [];
  private mapLanes(board: Board) {
    this.lanes.clear();
    this.spinners = [];
    const at = (v: number) => board.vertices[v];
    this.lanes.add(laneLines(board.edges.map((e) => [at(e.a), at(e.b)]), TOP - 0.02));
    const empty = board.tiles.filter((t) => t.terrain === 'sea' && t.id % 3 === 0);
    const rocks = asteroids(empty, TOP);
    rocks.visible = !this.light;
    this.lanes.add(rocks);
    this.lanes.add(laneDots(board.vertices.filter((v) => !isSite({ board } as GameView, v.id)), TOP));
    for (const v of board.vertices) {
      if (!isSite({ board } as GameView, v.id)) continue;
      const r = siteRing();
      r.position.set(v.x, TOP, v.y);
      this.lanes.add(r);
    }
    for (const id of board.wormhole ?? []) {
      const w = wormholeMesh();
      w.position.set(board.vertices[id].x, TOP - 0.05, board.vertices[id].y);
      this.spinners.push(w.userData.spin);
      this.lanes.add(w);
    }
  }

  /** Pollen, pétales, feuilles, flocons ou pluie : selon la saison, à la taille de la carte. */
  private setAir() {
    for (const a of this.air) a.dispose();
    const { air, also } = this.mood;
    this.air = [new Weather(air, this.gulls.span), ...(also ? [new Weather(also, this.gulls.span, 0.6)] : [])];
    for (const a of this.air) {
      a.points.visible = !this.light && !this.calm;
      this.scene.add(a.points);
    }
  }

  /** Halos des fenêtres et des lanternes, sur les pièces comme dans le décor. */
  private lightLamps() {
    const list: number[][] = [];
    if (!this.light) {
      const at = new THREE.Vector3();
      // Cases et pièces arrivent en mouvement : la lumière est posée à leur place finale.
      const collect = (root: THREE.Object3D, moving: THREE.Object3D, rest: number, reach: number) => {
        const y = moving.position.y;
        moving.position.y = rest;
        root.updateWorldMatrix(true, true);
        root.traverse((o) => {
          if (!(o instanceof THREE.Mesh) || o.material === RIMS.light || o.material === RIMS.dark) return;
          // Une grande façade a beaucoup de fenêtres : chacune éclaire un peu moins.
          const lamps = lampsOf(o.geometry);
          const each = 1 / Math.max(1, lamps.length) ** 0.6;
          for (const l of lamps) {
            at.fromArray(l).applyMatrix4(o.matrixWorld);
            list.push([at.x, at.y, at.z, reach, each]);
          }
        });
        moving.position.y = y;
      };
      for (const t of this.tiles) collect(t.lift, t.group, 0, 0.3);
      for (const f of this.fires) list.push([...f, 0.6, 1]);
      for (const [k, o] of this.pieceKeys) if (/^(settlement|city|p\d|m[a-z]|g\d)/.test(k)) collect(o, o, o.userData.rest ?? o.position.y, 0.42);
    }
    this.halos.set(list, this.mood.lamps);
  }

  /** Distance de chaque point de la mer à la terre la plus proche. */
  private mapCoast(board: Board) {
    if (this.space) return this.mapLanes(board);
    const { uCoast, uSpan, uCentre } = this.seaUniforms;
    const land = board.tiles.filter((t) => t.terrain !== 'sea');
    const [xs, zs] = [land.map((t) => t.x), land.map((t) => t.y)];
    const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    const [cx, cz] = [(x0 + x1) / 2, (z0 + z1) / 2];
    uCentre.value.set(cx, cz);
    this.gulls.span = this.puffs.span = { x: (x1 - x0) / 2 + 1, z: (z1 - z0) / 2 + 1, cx, cz };
    this.puffs.update(0);
    this.setAir();
    const data = uCoast.value.image.data as Uint16Array;
    // Au-delà des bords, le large.
    const span = (uSpan.value = Math.max(x1 - x0, z1 - z0) + 2 * (SEA_FAR + 1.3));
    for (let j = 0; j < SEA_TEX; j++) {
      const z = ((j + 0.5) / SEA_TEX - 0.5) * span + cz;
      const near = land.filter((t) => Math.abs(z - t.y) - 1 <= SEA_FAR);
      for (let i = 0; i < SEA_TEX; i++) {
        const x = ((i + 0.5) / SEA_TEX - 0.5) * span + cx;
        let d = SEA_FAR;
        for (const t of near) {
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
    this.bakeSea();
  }

  private buildPirate() {
    const b = corsairMesh();
    b.scale.setScalar(1.5);
    b.rotation.y = -0.6;
    this.pirate.add(b);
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
    if (this.space) {
      const hole = blackHole();
      hole.position.z = -0.5;
      this.robber.add(hole);
      this.robber.userData.spin = hole.userData.spin;
      this.robber.visible = false;
      const shade = blackHole();
      shade.position.z = -0.5;
      this.ghosts.land.add(shade);
      this.ghosts.land.visible = this.ghosts.sea.visible = false;
      return;
    }
    const prowler = prowlerMesh();
    prowler.scale.setScalar(1.25);
    // Debout au fond du jeton : le groupe suit la caméra, le numéro bloqué reste donc lisible à ses pieds.
    prowler.position.z = ROBBER_BACK;
    this.robber.add(prowler);
    // Des nappes douces qui tournent autour de lui, sans bord ni facette.
    for (let i = 0; i < 6; i++) {
      const m = mistPuff(0.62);
      const a = (i / 6) * Math.PI * 2;
      m.position.set(Math.cos(a) * 0.3, 0.1 + (i % 2) * 0.06, ROBBER_BACK + Math.sin(a) * 0.1);
      m.scale.set(0.62, 0.34, 1);
      m.userData.phase = a;
      this.robber.add(m);
    }
    this.robber.visible = false;

    const shade = ghostly(prowlerMesh());
    shade.scale.setScalar(1.25);
    shade.position.z = ROBBER_BACK;
    this.ghosts.land.add(shade);
    this.ghosts.land.visible = this.ghosts.sea.visible = false;
  }

  // ───────────────────── Plateau ─────────────────────

  setBoard(board: Board) {
    const tileKey = (t: Board['tiles'][number]) => `${t.terrain}${t.number}${t.pirates ?? ''}${t.flooded ? 'mer' : ''}`;
    const layout = board.tiles.map((t) => `${t.q},${t.r}`).join(';') + board.ports.map((p) => p.kind + p.edge).join(',');
    const key = layout + '|' + board.tiles.map(tileKey).join(',');
    if (key === this.boardKey) return;
    // Même carte, quelques cases révélées : on ne remplace que celles-ci.
    if (this.board && this.boardKey.startsWith(layout + '|') && this.tiles.length === board.tiles.length) {
      const old = this.board;
      this.boardKey = key;
      this.board = board;
      board.tiles.forEach((t, i) => {
        // Une case qui attend encore son tour sera construite d'après la nouvelle carte.
        if (tileKey(t) === tileKey(old.tiles[i]) || this.tiles[i].awaited) return;
        this.replace(i);
        const { group } = this.tiles[i];
        group.position.y = -0.8;
        this.tween(700, (k) => (group.position.y = -0.8 + 0.8 * easeOutBack(k)));
      });
      this.mapCoast(board);
      return;
    }
    this.boardKey = key;
    this.board = board;
    this.resetCamera(false);
    this.mapCoast(board);
    for (const t of this.tiles) this.drop(t);
    for (const b of this.boats) {
      this.world.remove(b);
      if (b.userData.own) (b as THREE.Mesh).geometry.dispose();
    }
    this.tiles = [];
    this.boats = [];
    this.fires = [];
    this.pieceKeys.forEach((o) => this.pieces.remove(o));
    this.pieceKeys.clear();

    // Entrée en scène : les terres montent de la mer l'une après l'autre, en un peu plus d'une seconde quelle que soit la carte.
    // Chacune n'est construite qu'à ce moment-là : la mer s'affiche tout de suite, et rien ne se fige.
    const step = Math.min(35, 650 / board.tiles.filter((t) => t.terrain !== 'sea').length);
    const now = performance.now();
    const { tiles } = this;
    const quays: THREE.Mesh[] = [];
    this.todo = board.ports.map((p) => () => void quays.push(...this.buildPort(board, p.id)));
    this.todo.push(() => this.mergeQuays(quays));
    if (this.mood.place === 'ck') this.todo.push(() => this.buildRamparts(board));
    this.rising = true;
    this.risen = 0;
    let rank = 0;
    for (const t of board.tiles) {
      const sea = t.terrain === 'sea';
      const obj = sea ? this.buildTile(t.id, t.terrain, t.number, t.pirates) : awaited();
      obj.group.position.set(t.x, sea ? 0 : -1.2, t.y);
      this.world.add(obj.group);
      tiles.push(obj);
      this.ringOn(t.id, obj);
      if (sea) continue;
      const rise = now + rank++ * step;
      this.todo.push(() => {
        this.replace(t.id);
        const wait = Math.max(0, rise - performance.now());
        this.risen = performance.now() + wait + 650;
        this.tween(650, (k) => (tiles[t.id].group.position.y = -1.2 + 1.2 * easeOutBack(k)), undefined, wait);
      });
    }
  }

  /** Ce qui reste à construire, dans l'ordre : un port ou une case à la fois. */
  private todo: (() => void)[] = [];

  /** Vrai tant que les terres ne sont pas toutes construites et montées ; `risen` : fin de la dernière montée. */
  private rising = false;
  private risen = 0;

  /** Construit ce qui attend pendant `ms` millisecondes au plus, puis pose les pièces quand tout est là. */
  private raise(ms: number) {
    const from = performance.now();
    do this.todo.shift()!();
    while (this.todo.length && performance.now() - from < ms);
    if (this.todo.length) return;
    const left = this.risen - performance.now();
    if (left > 0) this.tween(left, () => {}, () => this.land());
    else this.land();
  }

  /** Les terres sont en place : on y pose les pièces. */
  private land() {
    if (this.todo.length || !this.view) return;
    this.rising = false;
    this.flueKey = this.weather = '';
    this.bornAt = performance.now();
    this.sync(this.view);
  }

  /** Construit une case à la place de celle qui s'y trouve, sans la bouger. */
  private replace(id: number) {
    const t = this.board!.tiles[id];
    const old = this.tiles[id];
    const obj = this.buildTile(id, t.terrain, t.number, t.pirates);
    obj.group.position.copy(old.group.position);
    this.ringOn(id, obj);
    this.drop(old);
    this.world.add(obj.group);
    this.tiles[id] = obj;
  }

  /** Le contour d'une case à choisir passe sur celle qui la remplace. */
  private ringOn(id: number, t: TileObj) {
    for (const r of this.rings) if (r.id === id) t.lift.add(r.edge, r.ring);
  }

  /** Retire une case et libère ce qui n'appartient qu'à elle : son tapis peint et son décor assemblé. */
  private drop(t: TileObj) {
    this.world.remove(t.group);
    const ground = t.top.material as THREE.MeshStandardMaterial;
    if (ground.userData.own) {
      ground.map?.dispose();
      ground.dispose();
    }
    (t.group.getObjectByName('deco') as THREE.Mesh | undefined)?.geometry.dispose();
  }

  private buildTile(id: number, terrain: Terrain, num: number | null, pirates?: number): TileObj {
    if (this.space) return this.buildPlanet(id, terrain, num, pirates);
    const tile = this.board!.tiles[id];
    const spring = !!this.view?.hanami;
    const pal = spring && tile.spring ? SPA_TINT : tile.volcano ? ASH_TINT : this.mood.ground[terrain];
    const group = new THREE.Group();
    const lift = new THREE.Group();
    group.add(lift);

    if (terrain === 'sea') {
      // Case de mer : invisible, mais cliquable (corsaire) ; un léger reflet au survol.
      const top = new THREE.Mesh(hexPrism(0.98, 0.02), new THREE.MeshStandardMaterial({ color: '#bfefff', transparent: true, opacity: 0, depthWrite: false, emissive: '#000000' }));
      top.position.y = 0.0;
      top.userData = { kind: 'tile', id };
      lift.add(top);
      return { group, lift, top, token: null, mist: null, sails: null, flues: [], hover: 0, liftTarget: 0 };
    }

    const sand = new THREE.Mesh(SOIL.beach, soilMat(this.mood.sand));
    sand.position.y = 0.085;
    sand.receiveShadow = true;
    group.add(sand);

    const deco = new THREE.Group();
    this.decorate(deco, id);
    const baked = bake(deco, this.dress);
    if (baked) {
      baked.name = 'deco';
      lift.add(baked);
    }

    // Une motte de terre, coiffée d'un tapis peint qui déborde sur elle.
    const body = new THREE.Mesh(SOIL.earth, soilMat(pal.side));
    body.position.y = TOP - 0.03;
    body.castShadow = body.receiveShadow = true;
    const ground = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#000000', roughness: 0.95, vertexColors: true, userData: { own: true } });
    ground.map = paintGround(terrain, id, pal, this.mood, (deco.userData.marks as Painter[]) ?? [], footprint(baked?.geometry ?? null, TOP + 0.015), this.touch ? 256 : 384);
    const top = new THREE.Mesh(SOIL.turf, ground);
    top.position.y = TOP + 0.015;
    // La motte porte déjà la même ombre.
    top.receiveShadow = true;
    top.userData = { kind: 'tile', id };
    body.userData = { kind: 'tile', id };
    lift.add(body, top);
    if (deco.children.length) lift.add(deco);
    if (tile.flooded) {
      // La mer a pris la case : une digue de sable, et ce qui dépasse encore de l'eau.
      num = null;
      ground.map.dispose();
      ground.map = null;
      ground.color.set(this.mood.sand);
      if (baked) baked.position.y = -0.17;
      deco.position.y = -0.17;
      const water = new THREE.Mesh(GEO.pool, mat(this.mood.water[1], { flatShading: false, roughness: 0.35 }));
      water.position.y = TOP + 0.02;
      water.receiveShadow = true;
      lift.add(water);
    }

    let mist: THREE.Object3D | null = null;
    if (terrain === 'fog') {
      mist = fogMesh(id);
      mist.position.y = TOP;
      const veil = mistPuff(0.7);
      veil.position.set(0.25, 0.42, 0.3);
      veil.scale.set(1.7, 0.8, 1);
      mist.add(veil);
      lift.add(mist);
    }

    const token = num === null ? null : this.buildToken(num);
    if (token) lift.add(token);
    const sails = deco.children.find((c) => c.userData.spin) ?? null;
    return { group, lift, top, token, mist, sails, flues: deco.userData.flues ?? [], hover: 0, liftTarget: 0 };
  }

  private buildToken(num: number) {
    const token = new THREE.Group();
    const disc = new THREE.Mesh(GEO.token, mat(this.mood.token.rim, { flatShading: false }));
    disc.position.y = -0.04;
    const plate = new THREE.Mesh(GEO.tokenTop, mat(this.mood.token.face, { flatShading: false }));
    plate.receiveShadow = true;
    disc.castShadow = true;
    const face = new THREE.Mesh(GEO.tokenFace, new THREE.MeshBasicMaterial({ map: tokenTexture(num), transparent: true, toneMapped: false }));
    face.rotation.x = -Math.PI / 2;
    face.position.y = 0.043;
    token.add(disc, plate, face);
    token.userData.face = face;
    token.userData.num = num;
    token.position.y = TOP + 0.08;
    return token;
  }

  private decorate(parent: THREE.Group, id: number) {
    const v = this.view;
    dressTile(parent, this.board!.tiles[id], this.mood, { hanami: !!v?.hanami, plains: !!v?.crossing, modern: !!v?.energy, side: this.side, pack: v ? packOf(v) : '', dress: this.dress });
  }

  /** Les feux de la muraille, dans Cités et Remparts. */
  private fires: [number, number, number][] = [];
  /** La muraille du royaume monte de la mer avec les premières terres. */
  private buildRamparts(board: Board) {
    const { mesh, fires } = rampartsOf(board, this.mood.snow > 0);
    this.fires = fires;
    this.world.add(mesh);
    this.boats.push(mesh);
    mesh.position.y = -0.7;
    this.tween(900, (k) => (mesh.position.y = -0.7 + 0.7 * easeOutBack(k)));
  }

  /** Les pontons ne bougent pas : tous les ports tiennent en un seul dessin. */
  private mergeQuays(parts: THREE.Mesh[]) {
    if (!parts.length) return;
    const quays = new THREE.Mesh(
      mergeGeometries(parts.map((m) => (m.updateMatrix(), indexed(m.geometry.clone()).applyMatrix4(m.matrix)))),
      parts[0].material,
    );
    quays.castShadow = quays.receiveShadow = true;
    quays.userData.own = true;
    this.world.add(quays);
    this.boats.push(quays);
  }

  /** Pose la barque d'un port, et rend ses pontons à assembler. */
  private buildPort(board: Board, id: number): THREE.Mesh[] {
    const quays: THREE.Mesh[] = [];
    const deckOf = this.mood.place === 'ck' ? jettyMesh : pierMesh;
    const p = board.ports[id];
    const { quay, ship: mooring } = berth(p);
    const e = board.edges[p.edge];
    const va = board.vertices[e.a];
    const vb = board.vertices[e.b];
    const group = new THREE.Group();

    // Deux pontons partent des sommets du port et se rejoignent sur un petit quai ; le bateau est amarré derrière.
    for (const v of [va, vb]) {
      const plank = deckOf(Math.hypot(quay.x - v.x, quay.z - v.y));
      plank.position.set((v.x + quay.x) / 2, 0.09, (v.y + quay.z) / 2);
      plank.rotation.y = -Math.atan2(quay.z - v.y, quay.x - v.x);
      const pile = bollardMesh();
      const side = 0.075;
      pile.position.set(v.x + (quay.x - v.x) * 0.4 + Math.sin(plank.rotation.y) * side, 0.02, v.y + (quay.z - v.y) * 0.4 + Math.cos(plank.rotation.y) * side);
      quays.push(plank, pile);
    }
    const deck = deckOf(0.34);
    deck.position.set(quay.x, 0.1, quay.z);
    deck.rotation.y = Math.PI / 2 - p.angle;
    quays.push(deck);
    for (const k of [-0.15, 0.15]) {
      const pile = bollardMesh();
      pile.position.set(quay.x - Math.sin(p.angle) * k + Math.cos(p.angle) * 0.07, 0.02, quay.z + Math.cos(p.angle) * k + Math.sin(p.angle) * 0.07);
      quays.push(pile);
    }

    const sail = p.kind === 'any' ? '#f7f3ea' : RESOURCE_COLOR[p.kind as Resource];
    const ship = traderMesh(sail);
    ship.scale.setScalar(1.6);
    // Toutes les barques prennent le même vent : leur voile, qui dit la ressource, fait face au joueur.
    ship.rotation.y = p.angle - Math.PI / 2 + SHIP_YAW;
    group.add(ship);
    group.position.set(mooring.x, 0.02, mooring.z);
    group.rotation.y = -p.angle + Math.PI / 2;
    group.userData.phase = id;

    // Le taux et le dessin de la ressource : plus court qu'un mot, donc plus gros sur un téléphone.
    const label = textSprite(p.kind === 'any' ? '3:1' : '2:1', '#ffffff', { line: '#0d3a48', size: 0.36, dot: p.kind === 'any' ? undefined : sail, art: p.kind === 'any' ? undefined : this.view?.hanami && p.kind === 'wheat' ? 'hanami/wheat' : p.kind });
    this.keepLegible(label, 24);
    label.position.set(0, 0.78, 0);
    group.add(label);
    this.world.add(group);
    this.boats.push(group);
    return quays;
  }

  // ───────────────────── Pièces ─────────────────────

  /** Pions modelés du mode : tant qu'ils ne sont pas là, on attend pour montrer les pièces. */
  private models: 'none' | 'waiting' | 'ready' | 'failed' = 'none';
  private fetchModels(view: GameView) {
    const file = packOf(view);
    if (this.models !== 'none') return;
    if (modelsReady(file)) return void (this.models = 'ready');
    this.models = 'waiting';
    void loadModels(file).then((ok) => {
      this.models = ok ? 'ready' : 'failed';
      this.bornAt = performance.now();
      if (ok && !this.space) this.redecorate();
      if (this.view) this.sync(this.view);
    });
  }

  /** Les modèles du décor arrivent après les cases : on les remplace sur place, même si elles montent encore de la mer. */
  private redecorate() {
    if (!this.board) return;
    for (const t of this.board.tiles) if (t.terrain !== 'sea' && !this.tiles[t.id].awaited) this.todo.push(() => this.replace(t.id));
    this.rising = this.todo.length > 0;
  }

  sync(view: GameView) {
    this.stir();
    this.view = view;
    this.setMood(moodOf(view));
    this.fetchModels(view);
    this.setBoard(view.board);
    this.colors = view.players.map((p) => p.color);
    const board = view.board;
    const seen = new Set<string>();

    // Les pièces attendent leurs modèles, et que les terres soient sorties de l'eau.
    const ready = this.models !== 'waiting' && !this.rising;
    for (const [eid, owner] of Object.entries(ready ? view.roads : {})) {
      const e = board.edges[Number(eid)];
      const [ga, gb] = [this.roadGap(view, e.a), this.roadGap(view, e.b)];
      const base = `r${eid}:${owner}`;
      const key = `${base}:${ga}:${gb}`;
      seen.add(key);
      if (this.pieceKeys.has(key)) continue;
      const m = this.makeRoad(view, Number(eid), this.colors[owner]);
      // Une route qui se raccourcit devant une nouvelle construction ne retombe pas du ciel.
      this.addPiece(key, m, [...this.pieceKeys.keys()].some((k) => k.startsWith(`${base}:`)));
    }
    for (const [eid, owner] of Object.entries(view.ships ?? {})) {
      const key = `s${eid}:${owner}`;
      seen.add(key);
      if (this.pieceKeys.has(key)) continue;
      this.addPiece(key, this.makeShip(Number(eid), this.colors[owner]));
    }
    for (const [vid, b] of Object.entries(ready ? view.buildings : {})) {
      // Une ville devenue métropole change de château, et le retrouve si elle perd son titre.
      const key = `${b.kind}${vid}:${b.owner}${this.metroAt(Number(vid)) ? ':m' : ''}`;
      seen.add(key);
      if (this.pieceKeys.has(key)) continue;
      this.addPiece(key, this.makeBuilding(Number(vid), b.kind, this.colors[b.owner]));
    }
    if (view.ck) this.syncCk(view, seen);
    if (view.space) this.syncFleet(view, seen);
    if (view.hanami) this.syncSpring(view, seen);
    if (view.energy && ready) this.syncEnergy(view, seen);
    if (view.crossing && ready) this.syncCrossing(view, seen);
    for (const [key, obj] of this.pieceKeys) {
      if (!seen.has(key)) {
        this.pieces.remove(obj);
        this.pieceKeys.delete(key);
      }
    }

    this.lightFires(view);
    this.lightLamps();

    const rt = board.tiles[view.robber];
    // Au volcan, elle attend au pied de la pente.
    const foot = rt.volcano ? 0.62 : 0;
    if (!this.rising && this.robberTile !== view.robber) {
      const to = new THREE.Vector3(rt.x + (this.side ? foot : 0), ON_TOKEN, rt.y + (this.side ? 0 : foot));
      if (this.robberTile < 0 || !this.robber.visible) {
        this.robber.position.copy(to);
        this.robber.visible = true;
      } else {
        const from = this.robber.position.clone();
        this.robberFlying = true;
        this.tween(
          900,
          (k) => {
            this.robber.position.lerpVectors(from, to, easeInOut(k));
            this.robber.position.y += Math.sin(k * Math.PI) * 1.4;
          },
          () => (this.robberFlying = false),
        );
      }
      this.robberTile = view.robber;
    }

    const pt = view.pirate ?? null;
    if (pt === null) this.pirate.visible = false;
    else if (this.pirateTile !== pt) {
      if (!this.pirate.children.length) this.buildPirate();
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

  /** Où se tient un vaisseau : à l'intersection, ou à quai près de sa base. */
  private berthOf(view: GameView, ship: { id: number; at: number }) {
    const v = view.board.vertices[ship.at];
    if (!view.buildings[ship.at]) return new THREE.Vector3(v.x, TOP + 0.02, v.y);
    const mates = view.space!.ships.filter((x) => x.at === ship.at).map((x) => x.id);
    const a = 0.75 + mates.indexOf(ship.id) * 1.5;
    return new THREE.Vector3(v.x + Math.cos(a) * 0.62, TOP + 0.2, v.y + Math.sin(a) * 0.62);
  }

  private flying = new Set<number>();
  private syncFleet(view: GameView, seen: Set<string>) {
    for (const s of view.space!.ships) {
      const key = `v${s.id}`;
      seen.add(key);
      const at = this.berthOf(view, s);
      let g = this.pieceKeys.get(key);
      if (!g) {
        g = new THREE.Group();
        const hull = rocketMesh(this.colors[s.owner]);
        outline(hull, this.colors[s.owner]);
        hull.scale.setScalar(1.75);
        hull.rotation.y = 0.5;
        hull.add(flame());
        g.add(hull);
        g.position.copy(at);
        this.addPiece(key, g);
      } else if (!this.flying.has(s.id)) g.position.copy(at);
    }
  }

  /** Suit la route, intersection par intersection ; le trou de ver avale et recrache. */
  private fly(view: GameView, id: number, path: number[]) {
    const g = this.pieceKeys.get(`v${id}`);
    const ship = view.space!.ships.find((s) => s.id === id);
    if (!g || !ship || path.length < 2) return;
    const spots = path.map((v) => new THREE.Vector3(view.board.vertices[v].x, TOP + 0.1, view.board.vertices[v].y));
    spots[spots.length - 1] = this.berthOf(view, ship);
    const hull = g.children[0];
    this.flying.add(id);
    // Traînée lumineuse : des lueurs qui suivent avec retard, puis s'éteignent.
    const trail = this.calm || this.light ? [] : Array.from({ length: 16 }, () => trailPuff(this.colors[ship.owner]));
    for (const p of trail) this.world.add(p);
    const past: THREE.Vector3[] = [];
    this.tween(
      this.calm ? 1 : 420 * (path.length - 1),
      (k) => {
        const x = easeInOut(k) * (spots.length - 1);
        const i = Math.min(spots.length - 2, Math.floor(x));
        const [a, b] = [spots[i], spots[i + 1]];
        const f = x - i;
        const jump = a.distanceTo(b) > 1.6;
        if (jump) {
          g.position.copy(f < 0.5 ? a : b);
          g.scale.setScalar(Math.max(0.02, Math.abs(1 - f * 2)));
          return;
        }
        g.scale.setScalar(1);
        g.position.lerpVectors(a, b, f);
        g.position.y += Math.sin(k * Math.PI) * 0.35;
        hull.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
        past.unshift(g.position.clone().setY(g.position.y + 0.15));
        trail.forEach((p, n) => {
          const spot = past[Math.min(past.length - 1, 3 + n * 2)];
          const fresh = 1 - n / trail.length;
          p.position.copy(spot);
          p.scale.setScalar(0.12 + fresh * 0.34);
          (p.material as THREE.SpriteMaterial).opacity = past.length > 3 + n * 2 ? fresh * 0.7 : 0;
        });
      },
      () => {
        this.flying.delete(id);
        for (const p of trail) {
          p.removeFromParent();
          (p.material as THREE.Material).dispose();
        }
        g.scale.setScalar(1);
        g.position.copy(spots[spots.length - 1]);
      },
    );
  }

  /** Une fumée par cheminée : hameaux du décor, colonies et villes. */
  // ───────────────────── Hanami ─────────────────────

  private train: Train | null = null;
  private volcano: Volcano | null = null;
  private gate: THREE.Object3D | null = null;
  private weather = '';

  private syncSpring(view: GameView, seen: Set<string>) {
    const h = view.hanami!;
    const { tiles } = view.board;
    const put = (key: string, build: () => THREE.Object3D) => {
      seen.add(key);
      if (!this.pieceKeys.has(key)) this.addPiece(key, build());
    };
    for (const id of new Set([...h.open, ...h.track.flatMap((t) => [t.from, t.to])])) put(`l${id}`, () => loopMesh(tiles[id]));
    for (const t of h.track) put(`t${t.from}-${t.to}:${t.owner}`, () => trackMesh(tiles[t.from], tiles[t.to], this.colors[t.owner]));
    for (const t of tiles) {
      if (!t.station) continue;
      const open = h.open.includes(t.id);
      const color = open ? (this.colors[h.masters[t.id]] ?? '') : '';
      put(`g${t.id}:${open}${color}`, () => gareMesh(t, open, color));
    }
    if (!this.train) {
      this.train = new Train();
      this.volcano = new Volcano(mistPuff);
      const top = tiles.find((t) => t.volcano)!;
      this.volcano.group.position.set(top.x, TOP, top.y);
      // Un portique dans l'eau, au large de la gare de départ.
      const home = tiles[h.open[0]];
      const wet = tiles.filter((t) => t.terrain === 'sea' && !view.board.ports.some((q) => Math.hypot(q.x - t.x, q.y - t.y) < 1.1)).sort((a, b) => Math.hypot(a.x - home.x, a.y - home.y) - Math.hypot(b.x - home.x, b.y - home.y));
      const spot = wet.find((t) => Math.hypot(t.x - home.x, t.y - home.y) > 2);
      if (spot) {
        const gate = (this.gate = gateMesh());
        gate.position.set(spot.x, -0.02, spot.y);
        gate.scale.setScalar(1.5);
        this.world.add(gate);
      }
      this.world.add(this.train.group, this.volcano.group);
    }
    if (this.gate) this.gate.rotation.y = this.side ? Math.PI / 2 : 0;
    this.train.set(view.board, h);

    // Cendres : les pentes grisonnent. Terre fertile : elles verdissent, avec un « ×2 ».
    const weather = `${h.smoke}${h.ash}${h.rich.join()}`;
    if (weather === this.weather) return;
    this.weather = weather;
    this.volcano!.set(h.smoke, h.ash);
    for (const t of slopes(view.board)) {
      const obj = this.tiles[t.id];
      const rich = h.rich.includes(t.id);
      (obj.top.material as THREE.MeshStandardMaterial).color.set(h.ash ? '#8f8883' : rich ? '#e6ffc4' : '#ffffff');
      const deco = obj.lift.getObjectByName('deco') as THREE.Mesh | undefined;
      if (deco) deco.material = h.ash ? ASHEN : this.dress;
      obj.lift.getObjectByName('rich')?.removeFromParent();
      if (!rich) continue;
      const tag = textSprite('×2', '#ffffff', { bg: '#3f7d35', size: 0.24 });
      this.keepLegible(tag, 15);
      tag.name = 'rich';
      tag.position.set(this.side ? 0.62 : 0, TOP + 0.16, this.side ? 0 : 0.6);
      obj.lift.add(tag);
    }
  }

  // ───────────────────── Grande traversée ─────────────────────

  private weeds: Tumbleweeds | null = null;
  private arch: THREE.Object3D | null = null;
  private rolling = new Set<number>();

  /** Place d'un convoi : sur l'intersection, ou devant la maison qui l'occupe ; plusieurs convois s'y rangent. */
  private campOf(view: GameView, p: number) {
    const all = view.crossing!.convoys;
    const v = view.board.vertices[all[p].at];
    const mates = Object.keys(all).map(Number).filter((o) => all[o].at === v.id);
    const built = !!view.buildings[v.id];
    if (mates.length < 2 && !built) return new THREE.Vector3(v.x, TOP + 0.03, v.y);
    const i = mates.indexOf(p) - (mates.length - 1) / 2;
    const [across, front] = [i * 0.46, built ? 0.4 : 0];
    return new THREE.Vector3(v.x + (this.side ? front : across), TOP + 0.03, v.y + (this.side ? -across : front));
  }

  private syncCrossing(view: GameView, seen: Set<string>) {
    const x = view.crossing!;
    const { board } = view;
    for (const p of Object.keys(x.convoys).map(Number)) {
      const key = `w${p}`;
      seen.add(key);
      const at = this.campOf(view, p);
      const old = this.pieceKeys.get(key);
      if (old) {
        if (!this.rolling.has(p)) old.position.copy(at);
        continue;
      }
      const g = new THREE.Group();
      const m = wagonMesh(this.colors[p]);
      outline(m, this.colors[p], 1.6);
      m.rotation.y = this.side ? -1.2 : 0.35;
      g.add(m);
      g.scale.setScalar(1.3);
      g.position.copy(at);
      this.addPiece(key, g);
    }
    // Chaque bourg montre ce qu'il attend, et les fanions de ceux qui l'ont livré.
    for (const t of board.tiles) {
      if (!t.town) continue;
      const list = x.delivered[t.id];
      const done = view.me !== null && list.includes(view.me);
      const key = `b${t.id}:${done}:${this.side}`;
      seen.add(key);
      if (!this.pieceKeys.has(key)) {
        const g = new THREE.Group();
        const tag = textSprite(done ? '✓' : '', done ? '#3f7d35' : '#33281f', { bg: done ? '#dfeed2' : '#fffaf0', size: done ? 0.25 : 0.36, art: t.town.wants });
        this.keepLegible(tag, done ? 16 : 23);
        // Au milieu de la place, là où les autres cases ont leur numéro.
        tag.position.y = 0.2;
        tag.material.depthTest = false;
        tag.renderOrder = 0.4;
        g.add(tag);
        g.position.set(t.x, TOP, t.y);
        this.addPiece(key, g, true);
      }
      list.forEach((p, i) => {
        const flag = `f${t.id}:${p}`;
        seen.add(flag);
        if (this.pieceKeys.has(flag)) return;
        const m = pennant(this.colors[p], i === 0);
        const g = new THREE.Group();
        g.add(m);
        g.userData.faces = true;
        g.scale.setScalar(1.25);
        const across = -0.3 + i * 0.2;
        g.position.set(t.x + (this.side ? 0.56 : across), TOP, t.y + (this.side ? -across : 0.56));
        this.addPiece(flag, g);
      });
    }
    if (!this.arch) {
      const shore = eastShore(board).map((v) => board.vertices[v]);
      const z = shore.reduce((n, v) => n + v.y, 0) / shore.length;
      this.arch = archMesh();
      this.arch.position.set(Math.max(...shore.map((v) => v.x)) + 0.55, -0.02, z);
      this.arch.scale.setScalar(1.15);
      this.weeds = new Tumbleweeds(board.tiles.filter((t) => t.start && (t.terrain === 'pasture' || t.terrain === 'desert')).slice(0, 4));
      this.weeds.group.visible = !this.light && !this.calm;
      this.world.add(this.arch, this.weeds.group);
    }
    this.arch.rotation.y = Math.PI / 2 + (this.side ? 0 : 0.45);
    const end = `e${x.east}`;
    seen.add(end);
    if (!this.pieceKeys.has(end)) {
      const g = new THREE.Group();
      g.position.copy(this.arch.position);
      if (x.east === null) {
        const tag = textSprite('2 pts', '#33281f', { bg: '#fffaf0', size: 0.28 });
        this.keepLegible(tag, 18);
        tag.position.y = 1.55;
        g.add(tag);
      } else {
        const m = pennant(this.colors[x.east], true);
        m.scale.setScalar(1.8);
        m.position.y = 1.1;
        g.add(m);
        g.userData.faces = true;
      }
      this.addPiece(end, g, true);
    }
  }

  /** Le chariot suit la route, cahote un peu et soulève la poussière. */
  private drive(view: GameView, p: number, path: number[]) {
    const g = this.pieceKeys.get(`w${p}`);
    if (!g || path.length < 2) return;
    const spots = path.map((v) => new THREE.Vector3(view.board.vertices[v].x, TOP + 0.07, view.board.vertices[v].y));
    spots.push(this.campOf(view, p));
    const cart = g.children[0];
    this.rolling.add(p);
    let puffs = 0;
    this.tween(
      this.calm ? 1 : 620 * (path.length - 1) + 200,
      (k) => {
        const x = easeInOut(k) * (spots.length - 1);
        const i = Math.min(spots.length - 2, Math.floor(x));
        const [a, b] = [spots[i], spots[i + 1]];
        g.position.lerpVectors(a, b, x - i);
        if (a.distanceTo(b) > 0.5) cart.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
        cart.position.y = this.calm ? 0 : Math.abs(Math.sin(x * 11)) * 0.016;
        if (!this.calm && !this.light && k < 0.95 && x * 5 > puffs) {
          puffs++;
          this.puff(g.position.x, g.position.z);
        }
      },
      () => {
        this.rolling.delete(p);
        cart.position.y = 0;
      },
    );
  }

  private puff(x: number, z: number) {
    const m = mistPuff(0.5);
    m.material.color.set(DUST);
    m.position.set(x, TOP + 0.08, z);
    this.fx.add(m);
    this.tween(900, (k) => {
      m.scale.setScalar(0.12 + k * 0.42);
      m.position.y = TOP + 0.08 + k * 0.16;
      m.material.opacity = 0.5 * (1 - k);
    }, () => {
      m.removeFromParent();
      m.material.dispose();
    });
  }

  // ───────────────────── Énergies ─────────────────────

  private soot = new Smoke('#4d4541', 1.5);
  private phare: THREE.Object3D | null = null;
  private haze = 0;

  private syncEnergy(view: GameView, seen: Set<string>) {
    const e = view.energy!;
    const { board } = view;
    const flues: THREE.Vector3[] = [];
    for (const [vid, plant] of Object.entries(e.plants)) {
      const v = board.vertices[Number(vid)];
      // Loin de la mer, une centrale propre est un toit solaire : elle suit la construction qui la porte.
      const roof = plant.kind === 'clean' && v.tiles.every((t) => board.tiles[t].terrain !== 'sea') && v.tiles.length > 2 ? view.buildings[Number(vid)]?.kind : undefined;
      const key = `p${vid}:${plant.kind}:${plant.owner}${view.buildings[Number(vid)]?.kind ?? ''}`;
      seen.add(key);
      if (roof) {
        if (this.pieceKeys.has(key)) continue;
        const cells = roofMesh(roof, this.colors[plant.owner]);
        cells.renderOrder = 1.6;
        cells.position.set(v.x, TOP, v.y);
        cells.rotation.y = this.yawOf(roof);
        cells.scale.setScalar(this.sizeOf(roof));
        this.addPiece(key, cells);
        continue;
      }
      // À côté de la maison, sinon derrière elle : jamais devant, et toujours sur la terre.
      const around = v.tiles.map((t) => board.tiles[t]).filter((t) => t.terrain !== 'sea');
      const rank = (t: { x: number; y: number }) => (Math.abs(t.y - v.y) < 0.1 ? 0 : t.y < v.y ? 1 : 2);
      const to = around.sort((a, b) => rank(a) - rank(b))[0];
      const d = Math.hypot(to.x - v.x, to.y - v.y);
      const off = view.buildings[Number(vid)]?.kind === 'city' ? 0.56 : 0.5;
      const at = new THREE.Vector3(v.x + ((to.x - v.x) / d) * off, TOP + 0.01, v.y + ((to.y - v.y) / d) * off + 0.04);
      if (plant.kind === 'coal') flues.push(coalFlue().multiplyScalar(PLANT).add(at));
      if (this.pieceKeys.has(key)) continue;
      const color = this.colors[plant.owner];
      const g = new THREE.Group();
      g.add(plant.kind === 'coal' ? coalMesh(color) : windMesh(color));
      g.userData.rotor = g.children[0].userData.rotor;
      outline(g, color);
      g.userData.faces = true;
      g.scale.setScalar(PLANT);
      g.position.copy(at);
      this.addPiece(key, g);
    }
    this.soot.setFlues(flues);
    if (!this.phare) {
      this.world.add(this.soot.points);
      // Un phare dans la baie, là où aucun bateau n'accoste.
      const mid = board.tiles.filter((t) => t.terrain !== 'sea');
      const [cx, cz] = [mid.reduce((n, t) => n + t.x, 0) / mid.length, Math.max(...mid.map((t) => t.y))];
      const free = board.tiles.filter((t) => t.terrain === 'sea' && !board.ports.some((q) => Math.hypot(q.x - t.x, q.y - t.y) < 1));
      const spot = free.sort((a, b) => Math.hypot(a.x - cx, a.y - cz) - Math.hypot(b.x - cx, b.y - cz))[0];
      this.phare = lighthouseMesh();
      if (spot) {
        this.phare.position.set(spot.x, -0.04, spot.y);
        this.phare.scale.setScalar(1.35);
        this.world.add(this.phare);
      }
    }
    // L'air se voile à mesure que la jauge monte.
    const from = this.haze;
    const goal = e.smog / SMOG_MAX;
    if (from === goal) return;
    this.haze = goal;
    this.tween(1200, (k) => {
      const h = from + (goal - from) * k;
      this.sun.color.set(this.mood.sun).lerp(new THREE.Color('#e9b27a'), h * 0.6);
      this.sun.intensity = this.mood.sunPower - h * 0.45;
      this.sky.color.set(this.mood.sky).lerp(new THREE.Color('#d8c4ab'), h * 0.8);
      this.sky.intensity = this.mood.skyPower - h * 0.2;
    });
  }

  private lightFires(view: GameView) {
    if (this.space) return;
    const key = this.models + this.side + this.boardKey + Object.entries(view.buildings).map(([v, b]) => v + b.kind).join();
    if (key === this.flueKey) return;
    this.flueKey = key;
    const flues = this.tiles.flatMap((o, i) => o.flues.map((f) => f.clone().add(new THREE.Vector3(view.board.tiles[i].x, 0, view.board.tiles[i].y))));
    for (const [vid, b] of Object.entries(view.buildings)) {
      const v = view.board.vertices[Number(vid)];
      // Ni la maison solaire ni la maison de thé n'ont de cheminée.
      if (view.energy || view.hanami) continue;
      const flue = this.models === 'ready' ? markOf(packOf(view), b.kind, 'flue') : new THREE.Vector3(...FLUES[b.kind]);
      flues.push(flue.multiplyScalar(this.sizeOf(b.kind)).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yawOf(b.kind)).add(new THREE.Vector3(v.x, TOP, v.y)));
    }
    this.smoke.setFlues(flues);
  }

  /** Une planète, le numéro posé sur son sommet ; une nébuleuse tant qu'elle est inconnue. */
  private buildPlanet(id: number, terrain: Terrain, num: number | null, pirates?: number): TileObj {
    const group = new THREE.Group();
    const lift = new THREE.Group();
    group.add(lift);
    const ground = new THREE.MeshStandardMaterial({ roughness: 0.9, emissive: '#000000' });
    const base = { group, lift, mist: null as THREE.Object3D | null, sails: null as THREE.Object3D | null, flues: [], hover: 0, liftTarget: 0 };
    if (terrain === 'sea' || terrain === 'fog' || terrain === 'desert') {
      // Cible invisible : le vide se touche aussi, pour fermer la fiche d'une planète.
      const top = new THREE.Mesh(GEO.voidHex, ground);
      top.visible = false;
      top.userData = { kind: 'tile', id };
      lift.add(top);
      if (terrain === 'fog') {
        base.mist = nebula(id);
        lift.add(base.mist);
      } else if (terrain === 'desert') {
        const star = deadStar();
        star.position.y = TOP - 0.35;
        lift.add(star);
        base.sails = star.userData.clouds;
      }
      return { ...base, top, token: null };
    }
    const planet = planetMesh(terrain, id, ground);
    planet.position.y = TOP + 0.02 - PLANET_R;
    const top = planet.children[0] as THREE.Mesh;
    top.userData = { kind: 'tile', id };
    lift.add(planet);
    const token = num === null ? null : this.buildToken(num);
    if (token) lift.add(token);
    if (pirates) {
      const gang = new THREE.Group();
      const s = saucerMesh();
      outline(s, '#ffffff');
      s.scale.setScalar(1.25);
      s.position.set(0, TOP + 0.38, -0.42);
      const tag = textSprite(`Pirates ${pirates}`, '#fff4ea', { bg: '#9c2b2b', size: 0.26 });
      tag.position.set(0, TOP + 0.72, -0.5);
      this.keepLegible(tag, 14);
      gang.add(s, tag);
      // Tourné vers le joueur, comme les numéros.
      gang.userData.faces = true;
      lift.add(gang);
      this.gangs.push(gang);
    }
    if (this.light) planet.traverse((o) => void (o.userData.fancy && (o.visible = false)));
    return { ...base, sails: planet.userData.clouds ?? null, top, token };
  }
  private gangs: THREE.Group[] = [];

  /** Les numéros vus de loin perdent leurs points et grossissent un peu : c'est eux qu'on lit sur un téléphone. */
  private far = false;
  private sizeTokens(px: number) {
    // Hauteur du chiffre à l'écran, avec une marge pour ne pas hésiter entre les deux.
    const tall = 0.24 * px;
    if (tall < 13) this.far = true;
    else if (tall > 14.5) this.far = false;
    // Plus la carte est loin, plus il grossit, sans jamais atteindre les pièces posées aux sommets.
    const k = this.far ? THREE.MathUtils.clamp(1.22 * (7.6 / tall) ** 0.7, 1.06, 1.46) : 1;
    for (const { token } of this.tiles) {
      if (!token || (token.userData.far === this.far && Math.abs(token.scale.x - k) < 0.01)) continue;
      token.userData.far = this.far;
      token.scale.setScalar(k);
      ((token.userData.face as THREE.Mesh).material as THREE.MeshBasicMaterial).map = tokenTexture(token.userData.num, this.far);
    }
  }

  /** Garde une étiquette au-dessus de `min` pixels de haut, même quand la carte est vue de loin. */
  private keepLegible(sprite: THREE.Sprite, min: number) {
    // Rien ne passe devant une étiquette.
    sprite.material.depthTest = false;
    sprite.renderOrder = 5;
    this.labels.push({ sprite, w: sprite.scale.x, h: sprite.scale.y, min });
    return sprite;
  }

  /** Cités et Remparts : chevaliers, remparts, métropoles et marchand. */
  private syncCk(view: GameView, seen: Set<string>) {
    const ck = view.ck!;
    const at = (v: number) => view.board.vertices[v];
    const put = (key: string, make: () => THREE.Group, x: number, z: number) => {
      seen.add(key);
      if (this.pieceKeys.has(key)) return;
      const g = make();
      // Le contour n'a pas d'ombre à lui : celle de la pièce suffit.
      g.traverse((o) => (o.castShadow = o instanceof THREE.Mesh && o.material !== RIMS.light && o.material !== RIMS.dark));
      g.position.set(x, TOP, z);
      this.addPiece(key, g);
    };
    for (const [vid, k] of Object.entries(ck.knights)) {
      const v = at(Number(vid));
      put(
        `k${vid}:${k.owner}:${k.level}:${k.active}`,
        () => {
          const g = new THREE.Group();
          // Actif : or et épée levée ; inactif : métal terne, épée plantée.
          g.add(knightMesh(this.colors[k.owner], k.level, k.active));
          outline(g, this.colors[k.owner]);
          g.scale.setScalar(1.2 + k.level * 0.08);
          const badge = textSprite(String(k.level), '#33281f', { bg: k.active ? '#f6c650' : '#e0d6c4', size: 0.23 });
          badge.position.set(0, 0.6, -0.02);
          g.userData.faces = true;
          this.keepLegible(badge, 15);
          g.add(badge);
          return g;
        },
        v.x,
        v.y,
      );
    }
    for (const vid of ck.walls) {
      const v = at(vid);
      const color = this.colors[view.buildings[vid]?.owner ?? 0];
      put(
        `w${vid}:${color}`,
        () => {
          const g = new THREE.Group();
          g.add(rampartMesh(color));
          // Cernée comme les pièces : un château blanc ne se fond pas dans sa muraille.
          outline(g, color, 0.7);
          g.scale.setScalar(1.22);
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
          const tower = landmarkMesh(t);
          // À la place du donjon ; sans les modèles, derrière la ville pour que ses toits restent visibles.
          if (this.models === 'ready') tower.position.set(...METRO_AT);
          else tower.position.set(0.1, 0, -0.17);
          g.add(tower);
          outline(g, this.colors[view.buildings[vid]?.owner ?? 0]);
          g.scale.setScalar(this.models === 'ready' ? 1.12 : 1.02);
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
          g.add(merchantMesh(this.colors[owner]));
          outline(g, this.colors[owner]);
          g.scale.setScalar(1.15);
          const tag = textSprite('2:1', '#1d1608', { bg: '#e2b23c', size: 0.22 });
          tag.position.set(0, 0.5, 0);
          g.userData.faces = true;
          this.keepLegible(tag, 15);
          g.add(tag);
          return g;
        },
        // Dans le coin de la case, à l'écart du numéro.
        t.x - 0.5,
        t.y + 0.38,
      );
    }
  }

  private makeRoad(view: GameView, edge: number, color: string) {
    const e = view.board.edges[edge];
    const [ga, gb] = [this.roadGap(view, e.a), this.roadGap(view, e.b)];
    const a = view.board.vertices[e.a];
    const b = view.board.vertices[e.b];
    const m = this.view?.crossing ? trailMesh(color, 1 - ga - gb) : this.view?.energy ? streetMesh(color, 1 - ga - gb) : this.view?.hanami ? pathMesh(color, 1 - ga - gb) : this.view?.ck ? cobbleMesh(color, 1 - ga - gb) : roadMesh(color, 1 - ga - gb);
    const mid = (1 + ga - gb) / 2;
    m.position.set(a.x + (b.x - a.x) * mid, TOP + 0.05, a.y + (b.y - a.y) * mid);
    m.rotation.y = -Math.atan2(b.y - a.y, b.x - a.x);
    // Le lampadaire d'une rue se tient du côté du fond.
    if (this.view?.energy && Math.cos(m.rotation.y) < -0.01) m.rotation.y += Math.PI;
    m.scale.set(1, 1.15, 1.3);
    // Dessinée avant les bâtiments : leur liseré se détache sur elle.
    outline(m, color, 0.4);
    return m;
  }

  private makeShip(edge: number, color: string) {
    const spot = this.edgeSpot(edge, true);
    // Coque et bande de voile aux couleurs du joueur, cernées comme les autres pièces.
    const boat = new THREE.Group();
    // Le navire remonte ou descend l'arête : on choisit le sens et le brassage qui tournent la voile vers le joueur.
    const rot = Math.sin(spot.rot) > 0.01 ? spot.rot - Math.PI : spot.rot;
    boat.add(shipMesh(color, Math.cos(rot) < -0.1 ? 0.8 : Math.cos(rot) > 0.1 ? -0.8 : -0.45));
    outline(boat, color);
    boat.scale.setScalar(1.4);
    boat.position.set(spot.x, spot.y, spot.z);
    boat.rotation.y = rot;
    return boat;
  }

  private yawOf(kind: 'settlement' | 'city') {
    if (this.view?.crossing) return (kind === 'city' ? -0.1 : -0.42) + (this.side ? Math.PI / 2 : 0);
    const turn = (this.view?.hanami || this.view?.crossing) && this.side ? Math.PI / 2 : 0;
    if (this.view?.energy) return kind === 'city' ? -0.12 : -0.38;
    return (kind === 'settlement' && !this.space ? -0.55 : 0) + turn;
  }
  private sizeOf(kind: 'settlement' | 'city') {
    return (this.view?.hanami ? 1.22 : this.view?.ck ? (kind === 'city' ? 1.04 : 1.2) : this.space ? (kind === 'city' ? 1.2 : 1.4) : BUILDING_SCALE[kind]) * (this.space ? 1 : PIECE);
  }

  /** Une métropole de Cités et Remparts se tient à ce sommet. */
  private metroAt(vertex: number) {
    const m = this.view?.ck?.metropolis;
    return !!m && Object.values(m).includes(vertex);
  }

  private makeBuilding(vertex: number, kind: 'settlement' | 'city', color: string) {
    const v = this.board!.vertices[vertex];
    const g = new THREE.Group();
    g.add(this.models === 'ready' ? model(packOf(this.view!), kind === 'city' && this.metroAt(vertex) ? 'metropole' : kind, color) : this.view?.hanami ? homeMesh(kind, color) : !this.space ? buildingMesh(kind, color) : kind === 'city' ? stationMesh(color) : domeMesh(color));
    if (this.mood.snow) for (const o of g.children) snowed(o as THREE.Mesh, packOf(this.view!) !== 'classique');
    outline(g, color);
    if (this.space) g.add(groundGlow(color));
    // De biais, pour montrer façade et pignon ; une ville fortifiée reste dans l'axe de ses remparts.
    g.rotation.y = this.yawOf(kind);
    g.scale.setScalar(this.sizeOf(kind));
    g.position.set(v.x, TOP, v.y);
    return g;
  }

  /** Montre la pièce à l'endroit visé, à la place de celle qu'elle remplacerait. */
  private showGhost(eyed: { kind: string; id: number } | null) {
    const m = this.mode;
    const kind =
      !eyed || !this.view ? null : m.kind === 'city' || (m.kind === 'settlement' && m.city) ? 'city' : m.kind === 'settlement' ? 'settlement' : m.kind === 'road' && m.lay ? (m.edges.includes(eyed.id) ? 'road' : 'ship') : null;
    const key = kind ? `${kind}${eyed!.id}` : '';
    if ((this.ghost?.key ?? '') === key) return;
    if (this.ghost) {
      this.ghost.obj.traverse((o) => o instanceof THREE.Mesh && (o.material as THREE.Material).dispose());
      this.ghost.obj.removeFromParent();
      if (this.ghost.hides) this.ghost.hides.visible = true;
      this.ghost = null;
    }
    if (!kind) return;
    const id = eyed!.id;
    const obj = ghostly(kind === 'road' ? this.makeRoad(this.view!, id, this.pieceColor) : kind === 'ship' ? this.makeShip(id, this.pieceColor) : this.makeBuilding(id, kind, this.pieceColor));
    const hides = m.kind === 'city' ? [...this.pieceKeys].find(([k]) => k.startsWith(`settlement${id}:`))?.[1] : undefined;
    if (hides) hides.visible = false;
    this.world.add(obj);
    this.ghost = { key, obj, hides };
  }

  /** Recul d'une route au sommet `v`, selon ce qui s'y dresse. */
  private roadGap(view: GameView, v: number) {
    const b = view.buildings[v];
    if (b) return b.kind === 'city' && view.ck?.walls.includes(v) ? ROAD_GAP.wall : ROAD_GAP[b.kind];
    return view.ck?.knights[v] ? ROAD_GAP.knight : ROAD_GAP.free;
  }

  private addPiece(key: string, obj: THREE.Object3D, still = false) {
    this.pieceKeys.set(key, obj);
    this.pieces.add(obj);
    const y = obj.position.y;
    const fresh = !still && this.boardKeyAge() > 1.5;
    if (!fresh) return;
    obj.position.y = y + 1.6;
    obj.userData.rest = y;
    this.tween(
      600,
      (k) => (obj.position.y = y + 1.6 * (1 - easeOutBack(k))),
      () => delete obj.userData.rest,
    );
  }

  private bornAt = performance.now();
  private boardKeyAge() {
    return (performance.now() - this.bornAt) / 1000;
  }

  // ───────────────────── Modes et marqueurs ─────────────────────

  /** Endroit jouable survolé à la souris : l'interface dit ce qu'il vaut. */
  onSpot?: (id: number | null) => void;
  private eyed: number | null = null;

  /** Repère visé, en attente de confirmation. */
  private aim: number | null = null;
  setAim(id: number | null) {
    this.stir();
    this.aim = id;
  }

  /** `color` : repères, choisie pour ressortir ; `piece` : celle des pièces du joueur. */
  setMode(mode: Mode, color = '#ffb938', piece = color) {
    this.stir();
    this.showGhost(null);
    this.pieceColor = piece;
    this.markColor = color;
    this.mode = mode;
    this.aim = null;
    // L'endroit survolé appartenait à l'ancien choix.
    if (this.eyed !== null) this.onSpot?.((this.eyed = null));
    this.markers.clear();
    for (const { ring, edge } of this.rings) {
      ring.removeFromParent();
      edge.removeFromParent();
      ring.material.dispose();
      edge.material.dispose();
    }
    this.rings = [];
    if (!this.board) return;
    this.signs.clear();
    if (mode.kind === 'robber') this.ringTiles(mode.tiles, color);
    if (mode.kind === 'robber' && !mode.carry) this.nameStations();
    // Toujours devant : ni un arbre ni un bâtiment ne cache un endroit où jouer.
    const front = { depthTest: false, depthWrite: false };
    const markMat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.45, ...front });
    const seaMat = new THREE.MeshStandardMaterial({ color: '#c9f4ff', emissive: '#9be7ff', emissiveIntensity: 0.5, ...front });
    // Un liseré crème sous chaque repère : il se détache du blé comme de l'argile.
    const haloMat = new THREE.MeshBasicMaterial({ color: '#fffaf0', ...front });
    const mark = (geo: THREE.BufferGeometry, material: THREE.Material, back: THREE.Mesh, data: { kind: string; id: number; arrow?: number }) => {
      const m = new THREE.Mesh(geo, material);
      back.material = haloMat;
      back.renderOrder = 5;
      m.renderOrder = 5.5;
      back.raycast = () => {};
      m.add(back);
      m.userData = data;
      this.markers.add(m);
      return m;
    };
    const halo = (geo: THREE.BufferGeometry, sx: number, sz: number) => {
      const h = new THREE.Mesh(geo);
      h.scale.set(sx, 0.9, sz);
      h.position.y = -0.012;
      return h;
    };
    if (mode.kind === 'settlement' || mode.kind === 'city' || mode.kind === 'vertex') {
      // Une pièce s'y trouve déjà : une flèche la désigne d'en haut, et toute la pièce se touche.
      const over = mode.kind === 'city' || (mode.kind === 'vertex' && mode.high);
      for (const id of mode.vertices) {
        const v = this.board.vertices[id];
        if (!over) {
          mark(GEO.vertexMarker, markMat, halo(GEO.vertexMarker, 1.4, 1.4), { kind: 'vertex', id }).position.set(v.x, TOP + 0.04, v.y);
          continue;
        }
        const y = TOP + (mode.kind === 'city' ? 0.56 : 0.74);
        mark(GEO.arrow, markMat, new THREE.Mesh(GEO.arrowEdge), { kind: 'vertex', id, arrow: y }).position.set(v.x, y, v.y);
        const target = new THREE.Mesh(GEO.target, new THREE.MeshBasicMaterial({ visible: false }));
        target.position.set(v.x, TOP + 0.35, v.y);
        target.userData = { kind: 'vertex', id, still: true };
        this.markers.add(target);
      }
    } else if (mode.kind === 'road') {
      const sea = new Set(mode.shipEdges ?? []);
      for (const id of [...mode.edges, ...(mode.shipEdges ?? []).filter((e) => !mode.edges.includes(e))]) {
        const onSea = sea.has(id) && !mode.edges.includes(id);
        const spot = this.edgeSpot(id, onSea);
        const m = mark(GEO.edgeMarker, onSea ? seaMat : markMat, halo(GEO.edgeMarker, 1.13, 1.6), { kind: 'edge', id });
        m.position.set(spot.x, spot.y + 0.04, spot.z);
        m.rotation.y = spot.rot;
      }
    }
  }

  /** Hanami : pendant la pose d'un rail, le nom des gares encore à relier. */
  private signs = new THREE.Group();
  private nameStations() {
    const h = this.view?.hanami;
    if (!h) return;
    this.world.add(this.signs);
    for (const t of this.board!.tiles) {
      if (!t.station || h.open.includes(t.id)) continue;
      const sign = textSprite(t.station, '#33281f', { bg: '#fbf0d8', size: 0.3 });
      this.keepLegible(sign, 17);
      sign.material.depthTest = false;
      sign.renderOrder = 6;
      sign.position.set(t.x - 0.3, TOP + 0.5, t.y - 0.52);
      this.signs.add(sign);
    }
  }

  /** Entoure les cases qu'on peut choisir, à la couleur du joueur sur un liseré crème. */
  private ringTiles(ids: number[], color: string) {
    for (const id of ids) {
      const flat = (geo: THREE.BufferGeometry, c: string, y: number, order: number) => {
        const m = new THREE.Mesh(geo, lifted(new THREE.MeshBasicMaterial({ color: c, transparent: true, depthWrite: false })));
        m.position.y = (this.board!.tiles[id].terrain === 'sea' ? 0.06 : TOP + 0.012) + y;
        m.renderOrder = order;
        this.tiles[id].lift.add(m);
        return m;
      };
      this.rings.push({ id, edge: flat(GEO.tileRingEdge, '#fffaf0', 0, 0.1), ring: flat(GEO.tileRing, color, 0.004, 0.2) });
    }
  }

  selectTile(id: number | null) {
    this.stir();
    this.selectedTile = id;
  }

  // ───────────────────── Événements animés ─────────────────────

  playEvents(events: GameEvent[], view: GameView) {
    this.stir();
    // Rien ne dévoile le résultat avant que les dés de l'interface s'arrêtent.
    const wait = !this.calm && events.some((e) => e.type === 'roll') ? 600 : 0;
    for (const ev of events) {
      if (ev.type === 'build') {
        const s = ev.kind === 'road' || ev.kind === 'ship' ? this.edgeSpot(ev.at, ev.kind === 'ship') : { x: view.board.vertices[ev.at].x, z: view.board.vertices[ev.at].y };
        this.ripple(s.x, s.z, view.players[ev.player].color);
      } else if (ev.type === 'track') {
        const [a, b] = [view.board.tiles[ev.from], view.board.tiles[ev.to]];
        this.ripple((a.x + b.x) / 2, (a.y + b.y) / 2, view.players[ev.player].color);
      } else if (ev.type === 'convoy') this.drive(view, ev.player, ev.path);
      else if (ev.type === 'deliver') {
        const t = view.board.tiles[ev.tile];
        const go = 700;
        this.floatText(ev.first ? '+2 points' : '+1 point', view.players[ev.player].color, t.x, t.y, go);
        this.ripple(t.x, t.y, view.players[ev.player].color);
      } else if (ev.type === 'toll') {
        const c = view.board.vertices[view.crossing!.convoys[ev.from].at];
        this.floatText('Péage : +1 carte', view.players[ev.to].color, c.x, c.y, 200);
      } else if (ev.type === 'east') {
        const v = view.board.vertices[ev.at];
        this.floatText('Bout du monde ! +2 points', view.players[ev.player].color, v.x, v.y, 900);
      } else if (ev.type === 'plant') {
        const v = view.board.vertices[ev.at];
        this.ripple(v.x, v.y, view.players[ev.player].color);
      } else if (ev.type === 'flood') {
        const t = view.board.tiles[ev.tile];
        this.floatText('Grande marée !', '#2f97b8', t.x, t.y, wait + 300);
        this.ripple(t.x, t.y, '#2f97b8');
      } else if (ev.type === 'fly') this.fly(view, ev.ship, ev.path);
      else if (ev.type === 'chase') this.floatText('+1 point', '#ffb938', view.board.tiles[ev.tile].x, view.board.tiles[ev.tile].y, 500);
      else if (ev.type === 'station') {
        const t = view.board.tiles[ev.tile];
        this.tween(1, () => {}, () => this.pulseTile(ev.tile));
        this.floatText(t.station!, view.players[ev.player].color, t.x, t.y, 250);
      } else if (ev.type === 'volcano' && ev.ash) {
        const near = slopes(view.board).map((t) => t.id);
        const top = view.board.tiles.find((t) => t.volcano)!;
        this.floatText('Éruption !', '#f4702a', top.x, top.y, wait + 300);
        this.tween(2600, (k) => {
          if (this.volcano) this.volcano.burst = Math.sin(k * Math.PI);
          for (const id of near) this.tiles[id].liftTarget = Math.sin(k * 40 + id) * 0.025 * (1 - k);
        }, undefined, wait);
      } else if (ev.type === 'produce') {
        for (const tid of ev.tiles) this.tween(1, () => {}, () => this.pulseTile(tid), wait);
        for (const [p, gains] of Object.entries(ev.gains)) {
          for (const [res, n] of Object.entries(gains)) {
            const tid = n ? sourceOf(view, ev.tiles, Number(p), res) : undefined;
            if (tid === undefined) continue;
            const t = view.board.tiles[tid];
            this.floatText(`+${n} ${resLabel(view, res as Resource)}`, view.players[Number(p)].color, t.x, t.y, wait);
          }
        }
      } else if (ev.type === 'roll') {
        const sum = ev.dice[0] + ev.dice[1];
        for (const t of view.board.tiles) if (t.number === sum) this.tween(1, () => {}, () => this.bounceToken(t.id), wait);
      }
    }
  }

  /** Deux ondes à la couleur du joueur autour de la pièce qui vient d'être posée : l'œil va tout de suite dessus. */
  private ripple(x: number, z: number, color: string) {
    for (const wait of [350, 950]) {
      const ring = new THREE.Group();
      const mats = [['#fffaf0', 0.24, 0.42], [color, 0.28, 0.38]].map(([c, r0, r1], i) => {
        const m = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0, depthTest: false, depthWrite: false });
        const mesh = new THREE.Mesh(new THREE.RingGeometry(r0 as number, r1 as number, 40).rotateX(-Math.PI / 2), m);
        mesh.renderOrder = 0.2 + i * 0.05;
        ring.add(mesh);
        return m;
      });
      ring.position.set(x, TOP + 0.03, z);
      this.fx.add(ring);
      this.tween(1300, (k) => {
        ring.scale.setScalar(0.8 + 1.5 * k);
        for (const m of mats) m.opacity = Math.min(1, k * 8) * (1 - k) ** 0.8;
      }, () => {
        ring.removeFromParent();
        for (const o of ring.children as THREE.Mesh[]) o.geometry.dispose();
        for (const m of mats) m.dispose();
      }, wait);
    }
  }

  private pulseTile(id: number) {
    const t = this.tiles[id];
    if (!t) return;
    const m = t.top.material as THREE.MeshStandardMaterial;
    this.tween(1400, (k) => {
      const s = Math.sin(k * Math.PI);
      m.emissive.setRGB(s * 0.35, s * 0.28, s * 0.1);
      t.liftTarget = this.calm ? 0 : s * 0.12;
    });
  }

  private bounceToken(id: number) {
    const tok = this.tiles[id]?.token;
    if (!tok || this.calm) return;
    this.tween(700, (k) => {
      tok.position.y = TOP + 0.08 + Math.sin(k * Math.PI) * 0.35;
      tok.rotation.y = k * Math.PI * 2;
    });
  }

  /** Étiquettes de gains à l'écran, avec leur place dans le plan de la caméra. */
  private floats = new Set<{ x: number; y: number; w: number; h: number; rise: number }>();

  private floatText(text: string, color: string, x: number, z: number, delay: number) {
    const sp = textSprite(text, '#33281f', { bg: '#fbf0d8', size: 0.34, dot: color });
    sp.position.set(x, TOP + 0.6, z);
    sp.material.opacity = 0;
    sp.material.depthTest = false;
    sp.renderOrder = 6;
    this.fx.add(sp);
    let spot: { x: number; y: number; w: number; h: number; rise: number } | null = null;
    this.tween(
      1800,
      (k) => {
        if (!spot) {
          // Au moins 22 px de haut, même sur un téléphone.
          const px = this.el.clientHeight / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))) / this.camera.position.distanceTo(sp.position);
          sp.scale.multiplyScalar(THREE.MathUtils.clamp(22 / (sp.scale.y * px), 1, 2.2));
          const [right, up] = [new THREE.Vector3(), new THREE.Vector3()];
          this.camera.matrixWorld.extractBasis(right, up, new THREE.Vector3());
          spot = { x: sp.position.dot(right), y: sp.position.dot(up), w: sp.scale.x, h: sp.scale.y, rise: 0 };
          // Tant qu'une autre étiquette occupe la place, on monte juste au-dessus d'elle.
          const y0 = spot.y;
          for (let tries = 0; tries < 24; tries++) {
            const hit = [...this.floats].find((f) => Math.abs(f.x - spot!.x) < ((f.w + spot!.w) / 2) * 1.03 && Math.abs(f.y + f.rise - spot!.y) < ((f.h + spot!.h) / 2) * 1.08);
            if (!hit) break;
            spot.y = hit.y + hit.rise + ((hit.h + spot.h) / 2) * 1.1;
          }
          sp.center.y = 0.5 - (spot.y - y0) / spot.h;
          this.floats.add(spot);
        }
        spot.rise = k * 0.9 * this.camera.matrixWorld.elements[5];
        sp.position.y = TOP + 0.6 + k * 0.9;
        sp.material.opacity = k < 0.15 ? k / 0.15 : k > 0.75 ? (1 - k) / 0.25 : 1;
      },
      () => {
        if (spot) this.floats.delete(spot);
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

  /** Part de l'écran laissée libre par l'interface (centre et demi-tailles, de -1 à 1) : la mer va jusqu'aux bords, l'île reste au clair. */
  private free = { cx: 0, cy: 0, w: 1, h: 1, aspect: 1 };

  /** Une vue de l'île seule, sans l'interface, pour l'accueil. Rien tant que la vue est déplacée ou animée. */
  /** Pose tout de suite les pièces encore en l'air, pour ne pas attendre avant une prise de vue. */
  settle() {
    if (this.todo.length) this.raise(Infinity);
    for (let i = 0; i < 20 && this.tweens.length; i++) {
      const list = this.tweens;
      this.tweens = [];
      for (const tw of list) {
        tw.update(1);
        tw.done?.();
      }
    }
  }

  snapshot(): string | null {
    if (this.moved || this.tweens.length || this.todo.length || !this.board || this.models === 'waiting') return null;
    const src = this.renderer.domElement;
    const { cx, cy } = this.free;
    // Rayon, en pixels, du plus petit hexagone (côté plat en haut) qui contient toutes les terres et les ports.
    const v = new THREE.Vector3();
    const reach = (x: number, z: number) => {
      v.set(x, TOP, z).project(this.camera);
      const px = (Math.abs(v.x - cx) * src.width) / 2;
      const py = (Math.abs(v.y - cy) * src.height) / 2;
      return Math.max(px + py / Math.sqrt(3), (py * 2) / Math.sqrt(3));
    };
    const spots = [...this.board.tiles.filter((t) => t.terrain !== 'sea').flatMap((t) => [-0.9, 0.9].flatMap((dx) => [-0.6, 0.6].map((dz) => reach(t.x + dx, t.y + dz)))), ...this.board.ports.map((q) => reach(berth(q).ship.x, berth(q).ship.z))];
    const want = 2 * Math.max(...spots) * 1.18;
    // On recule si l'écran est trop étroit pour tout prendre.
    const zoom = Math.min(1, src.width / want, (src.height * 1.1547) / want);
    this.markers.visible = false;
    this.camera.zoom = zoom;
    this.camera.updateProjectionMatrix();
    this.renderer.render(this.scene, this.camera);
    this.camera.zoom = 1;
    this.camera.updateProjectionMatrix();
    this.markers.visible = true;
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = 554;
    const side = want * zoom;
    const sh = side / 1.1547;
    const left = THREE.MathUtils.clamp(((cx + 1) / 2) * src.width - side / 2, 0, Math.max(0, src.width - side));
    const top = THREE.MathUtils.clamp(((1 - cy) / 2) * src.height - sh / 2, 0, Math.max(0, src.height - sh));
    c.getContext('2d')!.drawImage(src, left, top, side, sh, 0, 0, c.width, c.height);
    return c.toDataURL('image/webp', 0.8);
  }

  /** Se place pour la fenêtre de l'accueil : plus près, presque au ras de l'eau, du ciel en haut et l'île qui déborde en bas. La vue se prend avec `still()`, quelques images plus tard. */
  pose() {
    const land = this.board?.tiles.filter((t) => t.terrain !== 'sea') ?? [];
    if (!land.length) return;
    // Toujours deux points par pixel : l'image s'étale sur tout l'écran.
    this.renderer.setPixelRatio(2);
    this.resize();
    this.settle();
    this.stir();
    this.moved = true;
    const wide = this.el.clientWidth > this.el.clientHeight * 1.4;
    // Tout en hauteur, pour l'entrée : le logo prend la moitié du haut, l'île reste en bas.
    const high = this.el.clientHeight > this.el.clientWidth * 1.4;
    // `u` va vers la droite de l'image, `v` vers celui qui regarde.
    const at = (t: { x: number; y: number }) => (this.side ? { u: -t.y, v: t.x } : { u: t.x, v: t.y });
    const range = (k: 'u' | 'v') => {
      const l = land.map((t) => at(t)[k]);
      return [Math.min(...l), Math.max(...l)];
    };
    const [[u0, u1], [v0, v1]] = [range('u'), range('v')];
    // Une grande carte ne tient pas : on regarde où ça joue, chez soi si on y est.
    const homes = Object.entries(this.view?.buildings ?? {});
    const mine = homes.filter(([, b]) => b.owner === this.view?.me);
    const spots = (mine.length ? mine : homes).map(([v]) => at(this.board!.vertices[Number(v)]));
    const mean = (k: 'u' | 'v', a: number, b: number) => (spots.length ? spots.reduce((n, p) => n + p[k], 0) / spots.length : (a + b) / 2);
    const [reach, deep] = this.space ? [6, 5.5] : wide ? [6.2, 3.6] : [3.6, 2.8];
    const aim = (k: 'u' | 'v', a: number, b: number, r: number) => (b - a <= r * 2 ? (a + b) / 2 : THREE.MathUtils.clamp(mean(k, a, b), a + r, b - r));
    const [u, v] = [aim('u', u0, u1, reach), aim('v', v0, v1, deep)];
    const far = this.space ? 21 : wide ? 13.6 : high ? 19 : 15.4;
    const tilt = wide ? 1.0 : 0.96;
    // Sur une image large, la fiche de la partie couvre la gauche.
    const [tu, tv] = [u - (wide ? 1.1 : 0), v + (wide ? 0.9 : high ? -2.3 : 0.5)];
    const ground = (a: number, b: number, y: number) => (this.side ? new THREE.Vector3(b, y, -a) : new THREE.Vector3(a, y, b));
    this.camera.clearViewOffset();
    this.camera.fov = 30;
    this.camera.updateProjectionMatrix();
    this.controls.minDistance = 1;
    this.controls.maxDistance = 60;
    this.controls.target.copy(ground(tu, tv, 0.2));
    this.camera.position.copy(ground(tu, tv + Math.sin(tilt) * far, 0.2 + Math.cos(tilt) * far));
    this.controls.update();
  }

  /** L'image de la fenêtre, une fois en place. */
  still(): string {
    const src = this.renderer.domElement;
    this.renderer.setPixelRatio(2);
    this.markers.visible = false;
    this.renderer.render(this.scene, this.camera);
    this.markers.visible = true;
    const c = document.createElement('canvas');
    const k = Math.min(1, 1800 / src.width);
    [c.width, c.height] = [Math.round(src.width * k), Math.round(src.height * k)];
    c.getContext('2d')!.drawImage(src, 0, 0, c.width, c.height);
    return c.toDataURL('image/webp', 0.78);
  }

  /** Où se trouve une case à l'écran, en pixels de page. */
  screenOf(tile: number) {
    const t = this.board!.tiles[tile];
    const v = new THREE.Vector3(t.x, TOP + 0.3, t.y).project(this.camera);
    const r = this.el.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  }

  private resize() {
    this.stir();
    const w = this.el.clientWidth;
    const h = this.el.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.camera.aspect = w / h;
    const all = this.el.getBoundingClientRect();
    const box = this.el.parentElement?.getBoundingClientRect() ?? all;
    const [fx, fy] = [box.left + box.width / 2 - all.left, box.top + box.height / 2 - all.top];
    this.free = { cx: (fx / w) * 2 - 1, cy: 1 - (fy / h) * 2, w: box.width / w, h: box.height / h, aspect: box.width / Math.max(1, box.height) };
    this.camera.setViewOffset(w, h, w / 2 - fx, h / 2 - fy, w, h);
    // Sur un écran étroit, on recule pour voir toute l'île.
    const fov = this.free.aspect < 0.9 ? 30 : 22;
    this.camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(fov / 2)) / this.free.h));
    this.camera.updateProjectionMatrix();
    this.heaven?.scale((h * this.renderer.getPixelRatio()) / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))));
    const was = this.side;
    if (!this.moved) this.resetCamera(false);
    // Hanami : le décor se range selon l'endroit d'où on regarde.
    if (this.side !== was && (this.view?.hanami || this.view?.crossing) && this.tiles.length) {
      this.boardKey = this.weather = '';
      this.sync(this.view);
      this.settle();
    }
  }

  private onMove = (e: PointerEvent) => {
    this.stir();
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
      if (this.mode.kind !== 'robber' && !(this.mode.kind === 'vertex' && this.mode.idle)) return null;
    }
    const targets = this.tiles.flatMap((t) => t.lift.children.filter((c) => c.userData.kind === 'tile'));
    const hits = this.raycaster.intersectObjects(targets, false);
    return hits[0]?.object ?? null;
  }

  /** On peut déplacer la vue partout au-dessus des terres, pas se perdre au large. */
  private bounds = new THREE.Box3();
  private holdView() {
    const { target } = this.controls;
    if (this.bounds.isEmpty()) return;
    const [x, z] = [target.x, target.z];
    target.x = THREE.MathUtils.clamp(x, this.bounds.min.x, this.bounds.max.x);
    target.z = THREE.MathUtils.clamp(z, this.bounds.min.z, this.bounds.max.z);
    this.camera.position.x += target.x - x;
    this.camera.position.z += target.z - z;
  }

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    this.gauge(now);
    // Au repos : une image par seconde en affichage simple (un dessin de port peut arriver en retard),
    // 30 par seconde sur un téléphone, où la mer et les oiseaux n'en demandent pas plus, et 60 sur un écran 120 Hz.
    const busy = this.tweens.length > 0 || this.todo.length > 0 || now < this.busyUntil || !!this.down;
    if (!busy && now - this.lastDraw < (this.light ? 1000 : this.touch ? 30 : 10)) return;
    this.lastDraw = now;
    if (this.todo.length) this.raise(10);
    const t = this.clock.getElapsedTime();
    const still = this.calm || this.light;

    // Interpolations en cours ; celles qu'une autre lance en finissant les rejoignent.
    const running = this.tweens;
    this.tweens = [];
    const left = running.filter((tw) => {
      if (now < tw.t0) return true;
      const k = Math.min(1, (now - tw.t0) / tw.dur);
      tw.update(k);
      if (k >= 1) {
        tw.done?.();
        return false;
      }
      return true;
    });
    this.tweens = [...left, ...this.tweens];

    // Survol.
    const hit = this.down ? null : busy ? this.pick() : this.hovered;
    if (hit !== this.hovered) {
      this.hovered = hit;
      this.renderer.domElement.style.cursor = hit ? 'pointer' : 'grab';
    }
    const hoverTile = hit?.userData.kind === 'tile' ? (hit.userData.id as number) : -1;
    const facing = this.controls.getAzimuthalAngle();
    this.tiles.forEach((obj, i) => {
      // Les numéros restent droits quand on tourne autour du plateau.
      if (obj.token) {
        (obj.token.userData.face as THREE.Mesh).rotation.z = facing;
        // Sous la brume, le numéro avance d'un pas : le rôdeur ne le cache plus.
        const ahead = i === this.view?.robber && !this.space ? 0.17 : 0;
        obj.token.position.x = Math.sin(facing) * ahead;
        obj.token.position.z = Math.cos(facing) * ahead;
      }
      if (obj.mist && !still) {
        obj.mist.position.y = TOP + Math.sin(t * 0.7 + i * 1.3) * 0.02;
        obj.mist.rotation.y = Math.sin(t * 0.22 + i) * 0.09;
      }
      if (obj.sails && !still) {
        if (this.space) obj.sails.rotation.y = t * 0.05 + i;
        else obj.sails.rotation.z = -t * obj.sails.userData.spin;
      }
      const robberable = this.mode.kind === 'robber' && this.mode.tiles.includes(i);
      const target = i === this.selectedTile || (robberable && i === this.aim) ? 0.2 : i === hoverTile && (this.mode.kind === 'none' || robberable) ? 0.14 : robberable ? 0.05 : 0;
      obj.hover += (target - obj.hover) * 0.18;
      obj.lift.position.y = obj.hover + obj.liftTarget;
    });

    // Marqueurs qui respirent ; la pièce apparaît à l'endroit visé.
    const spotted = this.aim ?? (hit && (hit.userData.kind === 'vertex' || hit.userData.kind === 'edge') ? (hit.userData.id as number) : null);
    this.showGhost(spotted !== null && this.markers.children.length ? { kind: this.mode.kind, id: spotted } : null);
    const under = this.mode.kind === 'none' ? null : this.mode.kind === 'robber' ? (this.mode.tiles.includes(hoverTile) ? hoverTile : null) : spotted;
    if (under !== this.eyed) this.onSpot?.((this.eyed = under));
    const beat = still ? 0 : Math.sin(t * 4);
    for (const m of this.markers.children) {
      if (m.userData.still) continue;
      const on = m.userData.id === spotted;
      if (m.userData.arrow !== undefined) {
        m.position.y = m.userData.arrow + 0.05 + beat * 0.05 + (on && this.ghost ? 0.2 : 0);
        m.quaternion.copy(this.camera.quaternion);
        m.scale.setScalar(on ? 1.3 : this.aim !== null ? 0.7 : 1);
        continue;
      }
      m.visible = !(on && this.ghost);
      const s = this.aim !== null ? (on ? 1.75 : 0.62) : 1 + beat * 0.12 + (on ? 0.35 : 0);
      m.scale.set(s, 1, s);
    }

    // Vagues et bateaux.
    if (!still) {
      this.seaUniforms.uTime.value = t;
      this.gulls.update(t);
      this.puffs.update(t);
      this.veil.update(t);
    }
    for (const b of this.boats) {
      if (still || b.userData.phase === undefined) continue;
      b.position.y = 0.02 + Math.sin(t * 1.4 + b.userData.phase) * 0.025;
      b.rotation.z = Math.sin(t * 1.1 + b.userData.phase) * 0.05;
    }

    // Cases à choisir : leur contour respire, et le pion se montre là où il irait.
    const picking = this.mode.kind === 'robber' ? this.mode : null;
    const eyed = picking ? (this.aim ?? (picking.tiles.includes(hoverTile) ? hoverTile : null)) : null;
    const breath = still ? 0.9 : 0.82 + Math.sin(t * 3.4) * 0.18;
    for (const { id, ring, edge } of this.rings) {
      // La mer compte beaucoup de cases : leur contour reste discret.
      const o = id === eyed ? 1 : (eyed === null ? breath : 0.3) * (this.board!.tiles[id].terrain === 'sea' ? 0.4 : 1);
      ring.material.opacity = o;
      edge.material.opacity = o * 0.9;
    }
    const eyedTile = picking?.carry && eyed !== null ? this.board!.tiles[eyed] : null;
    for (const [where, ghost] of Object.entries(this.ghosts)) {
      ghost.visible = !!eyedTile && (eyedTile.terrain === 'sea') === (where === 'sea');
      if (!eyedTile || !ghost.visible) continue;
      if (where === 'sea' && !ghost.children.length) ghost.add(ghostly(corsairMesh()));
      ghost.position.set(eyedTile.x, where === 'sea' ? 0 : ON_TOKEN + this.tiles[eyedTile.id].lift.position.y, eyedTile.y);
      if (where === 'land') ghost.rotation.y = facing;
    }
    // Il suit sa case quand elle se soulève, et flotte tant qu'il attend d'être déplacé.
    if (!this.robberFlying && this.robberTile >= 0) {
      const lift = this.tiles[this.robberTile]?.lift.position.y ?? 0;
      const goal = ON_TOKEN + lift + (picking?.carry ? 0.16 + (still ? 0 : Math.sin(t * 3.4) * 0.06) : 0);
      this.robber.position.y += (goal - this.robber.position.y) * 0.18;
    }

    if (this.space) {
      // Base et station ne bougent pas ; ce qui tourne le fait lentement.
      this.gangs = this.gangs.filter((g) => g.parent?.parent?.parent);
      for (const g of this.gangs) g.rotation.y = facing;
      for (const [k, o] of this.pieceKeys) if (/^(city|settlement)/.test(k)) o.rotation.y = facing;
      if (!still) {
        for (const w of this.spinners) w.rotation.y = -t * 0.7;
        this.heaven!.update(t);
        (this.robber.userData.spin as THREE.Object3D).rotation.y = t * 0.9;
        for (const [k, o] of this.pieceKeys) if (/^v\d/.test(k)) {
          const hull = o.children[0];
          hull.position.y = Math.sin(t * 1.7 + o.id) * 0.03;
          const jet = hull.children.at(-1)!;
          jet.scale.x = (this.flying.has(Number(k.slice(1))) ? 2.1 : 0.62) * (1 + Math.sin(t * 31 + o.id) * 0.16);
        }
      }
    }
    // La brume tourne lentement.
    this.robber.children.forEach((c) => {
      if (c.userData.phase === undefined) return;
      const a = c.userData.phase + t * 0.6;
      c.position.x = Math.cos(a) * 0.3;
      c.position.z = ROBBER_BACK + Math.sin(a) * 0.1;
    });

    // Étiquettes : grossies juste ce qu'il faut. Celles des pièces retirées sont oubliées.
    const unit = this.el.clientHeight / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)));
    const px = unit / this.camera.position.distanceTo(this.controls.target);
    this.labels = this.labels.filter((l) => l.sprite.parent?.parent);
    for (const l of this.labels) {
      const parent = l.sprite.parent!.scale.x;
      const k = THREE.MathUtils.clamp(l.min / (l.h * parent * px), 1, 2);
      l.sprite.scale.set(l.w * k, l.h * k, 1);
    }
    this.sizeTokens(px);
    this.smoke.update(t, unit * this.renderer.getPixelRatio());
    if (!still) {
      for (const a of this.air) a.update(t, unit * this.renderer.getPixelRatio());
      this.weeds?.update(t);
    }
    if (!this.light) this.halos.update(still ? 0 : t, unit * this.renderer.getPixelRatio());
    if (this.phare) {
      this.soot.update(t, unit * this.renderer.getPixelRatio());
      this.soot.points.visible = !still && this.soot.lit;
      if (!still) for (const o of this.pieces.children) if (o.userData.rotor) (o.userData.rotor as THREE.Object3D).rotation.z = -t * 1.6 - o.position.x;
    }
    if (!still && this.train) {
      this.train.update(t);
      this.volcano!.update(t);
    }

    // Pions et numéros se tournent vers le joueur.
    this.robber.rotation.y = facing;
    for (const p of this.pieces.children) if (p.userData.faces) p.rotation.y = facing;

    // Les ombres coûtent un second rendu du décor : au repos, une image sur trois suffit.
    // Pendant qu'on tourne la vue, l'affichage simple baisse la finesse ; elle revient dès qu'on s'arrête.
    if (this.light) this.setRatio(now < this.turningUntil ? 1 : 1.5);
    this.frame++;
    this.renderer.shadowMap.needsUpdate = this.light ? !busy || (this.tweens.length > 0 && this.frame % 2 === 0) : this.tweens.length > 0 || this.frame % (this.touch ? 6 : 3) === 0;
    this.controls.update();
    this.holdView();
    this.renderer.render(this.scene, this.camera);
  };
}
