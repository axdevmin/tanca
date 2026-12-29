// Les pions modelés dans Blender (scripts/modeles/) : un fichier par mode, lu une fois puis gardé.
// La couleur du joueur, les ombres des creux, les reflets et les fenêtres allumées sont dans les sommets.

import * as THREE from 'three';
import { box, Kit, lightness, modelMesh } from './pieces3d';

type Head = Record<string, { n: number; i: number; at: number; marks: Record<string, number[]> }>;
interface Pack {
  head: Head;
  body: ArrayBuffer;
}

declare const __VERSION__: string;
const version = typeof __VERSION__ === 'string' ? __VERSION__ : '';

const packs = new Map<string, Pack>();
const waiting = new Map<string, Promise<boolean>>();
const built = new Map<string, THREE.BufferGeometry>();

export const modelsReady = (file: string) => packs.has(file);

/** Lit les modèles d'un mode. Rend faux s'ils n'ont pas pu venir : le jeu garde alors ses pions de secours. */
export function loadModels(file: string): Promise<boolean> {
  let p = waiting.get(file);
  if (!p) {
    // Réseau trop lent : au bout de huit secondes, on joue sans attendre avec les pions de secours.
    const late = new Promise<never>((_, no) => setTimeout(() => no(new Error('trop long')), 8000));
    p = Promise.race([fetch(`/models/${file}.bin?${version}`).then(async (r) => {
      if (!r.ok) throw new Error(String(r.status));
      return r.arrayBuffer();
    }), late])
      .then((raw) => {
        const size = new DataView(raw).getUint32(0, true);
        packs.set(file, { head: JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, size))) as Head, body: raw.slice(4 + size) });
        return true;
      })
      .catch(() => {
        waiting.delete(file);
        return false;
      });
    waiting.set(file, p);
  }
  return p;
}

/** Point repéré sur un modèle : bouche d'une cheminée, moyeu d'une éolienne. */
export const markOf = (file: string, name: string, mark: string) => new THREE.Vector3(...((packs.get(file)?.head[name].marks[mark] ?? [0, 0.3, 0]) as [number, number, number]));

const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const LINEAR = Float32Array.from({ length: 256 }, (_, i) => linear(i / 255));

function read(file: string, name: string, color: string) {
  const { head, body } = packs.get(file)!;
  const { n, i, at } = head[name];
  const pad = (x: number) => (x + 3) & ~3;
  let o = at;
  const pos = new Int16Array(body, o, 3 * n);
  o += pad(6 * n);
  const index = new Uint16Array(body, o, i);
  o += pad(2 * i);
  const normal = new Int8Array(body, o, 3 * n);
  o += pad(3 * n);
  const hue = new Uint8Array(body, o, 4 * n);
  o += 4 * n;
  const extra = new Uint8Array(body, o, 3 * n);
  const team = new THREE.Color(color);
  // Cités et Remparts : sous un toit blanc, les murs de pierre s'assombrissent, sinon tout se confond avec la neige.
  const wall = file === 'remparts' && /^(settlement|city|metropole)$/.test(name) && lightness(color) > 0.6 ? 0.5 : 1;
  const p = new Float32Array(3 * n);
  const c = new Float32Array(3 * n);
  const surf = new Uint8Array(2 * n);
  for (let v = 0; v < n; v++) {
    const t = hue[4 * v + 3] / 255;
    const k = extra[3 * v] / 200;
    for (let a = 0; a < 3; a++) {
      p[3 * v + a] = pos[3 * v + a] / 8192;
      const own = LINEAR[hue[4 * v + a]] * (extra[3 * v + 2] ? 1 : wall);
      c[3 * v + a] = (own * (1 - t) + team.toArray()[a] * t) * k;
    }
    surf[2 * v] = extra[3 * v + 1];
    surf[2 * v + 1] = extra[3 * v + 2];
  }
  const g = new THREE.BufferGeometry();
  g.setIndex(new THREE.BufferAttribute(index.slice(), 1));
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(normal, (x) => x / 127), 3));
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.setAttribute('surf', new THREE.BufferAttribute(surf, 2, true));
  return g;
}

function shape(file: string, name: string, color: string) {
  const key = `${file}/${name}${color}`;
  let g = built.get(key);
  if (!g) built.set(key, (g = read(file, name, color)));
  return g;
}
const spare = (color: string) => new Kit().add(box(0.14, 0.14, 0.14), color, 0, 0.07, 0).merge();

/** Un pion à la couleur d'un joueur ; un simple cube si le modèle manque, pour que la partie reste jouable. */
export const model = (file: string, name: string, color: string) => modelMesh(packs.has(file) ? shape(file, name, color) : spare(color));
/** Fichier de pions du mode affiché. */
export const packOf = (v: { space?: unknown; hanami?: unknown; energy?: unknown; crossing?: unknown; ck?: unknown }) =>
  v.space ? 'constellations' : v.hanami ? 'hanami' : v.energy ? 'energies' : v.crossing ? 'traversee' : v.ck ? 'remparts' : 'classique';
/** Un élément de décor, à fondre avec le reste de sa case. */
export const modelShape = (file: string, name: string) => shape(file, name, '#ffffff');
