// Illustrations de l'interface, rendues avec les mêmes formes et la même lumière que le plateau.
// Assemblé par esbuild puis exécuté dans une page servie par le jeu (il faut `/models/`) : `window.draw()` promet un objet { nom: image }.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { applyAction, createGame, viewFor } from '../src/shared/engine';
import { Rng } from '../src/shared/board';
import type { ModeKey } from '../src/client/modes';
import { SEASONS } from '../src/shared/seasons';
import { botMove } from '../src/shared/bots';
import { PLAYER_COLORS, type GameState, type ScenarioId, type Tile } from '../src/shared/types';
import { BoardView } from '../src/client/game/board3d';
import { shipMesh } from '../src/client/game/boats3d';
import { knightMesh } from '../src/client/game/pawns3d';
import { loadModels, model } from '../src/client/game/models3d';
import { roadMesh } from '../src/client/game/pieces3d';
import { archMesh, townMesh, trailMesh, wagonMesh } from '../src/client/game/crossing3d';
import { boltMesh, coalMesh, roofMesh, smogMesh, streetMesh, windMesh } from '../src/client/game/energies3d';
import { pathMesh, volcanoMesh } from '../src/client/game/hanami3d';
import { cobbleMesh } from '../src/client/game/remparts3d';
import { rocketMesh } from '../src/client/game/space3d';

const mat = (color: string, o: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });
const box = (x: number, y: number, z: number, r = 0.04) => new RoundedBoxGeometry(x, y, z, 4, r);

function put(g: THREE.Group, geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z);
  o.rotation.set(rx, ry, rz);
  g.add(o);
  return o;
}

/** Colonie ou ville d'un mode, telle que Blender l'a modelée. */
const pawn = (file: string, name: string) => (g: THREE.Group) => void g.add(model(file, name, '#c9462f'));
const ready = () => Promise.all(['classique', 'constellations', 'hanami', 'energies', 'traversee', 'remparts'].map(loadModels));

const MODELS: Record<string, (g: THREE.Group) => void> = {
  wood(g) {
    for (const [x, y] of [[-0.24, 0.22], [0.24, 0.22], [0, 0.62]]) {
      put(g, new THREE.CylinderGeometry(0.23, 0.23, 1, 24), mat('#8a5a36'), x, y, 0, Math.PI / 2);
      put(g, new THREE.CylinderGeometry(0.185, 0.185, 0.02, 24), mat('#e8c08a'), x, y, 0.505, Math.PI / 2);
      put(g, new THREE.TorusGeometry(0.095, 0.012, 8, 24), mat('#bd8c56'), x, y, 0.515);
    }
    put(g, new THREE.SphereGeometry(0.11, 12, 8), mat('#6fa548'), 0.2, 0.84, 0.15).scale.y = 0.55;
  },
  brick(g) {
    const c = ['#d2673f', '#c05632', '#dd7a50'];
    [[-0.29, 0.13, 0], [0.29, 0.13, 0.04], [0, 0.39, 0.02]].forEach(([x, y, z], i) => put(g, box(0.55, 0.24, 0.42, 0.05), mat(c[i]), x, y, z, 0, i === 2 ? 0.25 : 0));
  },
  sheep(g) {
    const wool = mat('#fffaf0');
    for (const [x, y, z, r] of [[0, 0.5, 0, 0.36], [0.24, 0.52, 0.1, 0.25], [-0.26, 0.48, 0.08, 0.27], [0, 0.66, 0.05, 0.27], [0.08, 0.44, 0.22, 0.25], [-0.14, 0.62, -0.14, 0.24]]) put(g, new THREE.IcosahedronGeometry(r, 3), wool, x, y, z);
    put(g, box(0.27, 0.3, 0.25, 0.11), mat('#5d4a44'), 0.44, 0.56, 0.2, 0, 0.5);
    for (const z of [0.02, 0.36]) put(g, box(0.06, 0.09, 0.15, 0.03), mat('#5d4a44'), 0.38, 0.66, z, 0, 0.5);
    for (const [x, z] of [[0.2, 0.2], [-0.2, 0.2], [0.2, -0.16], [-0.2, -0.16]]) put(g, new THREE.CylinderGeometry(0.05, 0.05, 0.26, 12), mat('#5d4a44'), x, 0.13, z);
  },
  wheat(g) {
    for (let i = 0; i < 15; i++) {
      const a = (i / 15) * Math.PI * 2;
      const r = i % 3 ? 0.17 : 0.07;
      const s = new THREE.Group();
      put(s, new THREE.CylinderGeometry(0.022, 0.022, 0.7, 6), mat('#d99b2b'), 0, 0.35, 0);
      put(s, new THREE.CapsuleGeometry(0.062, 0.22, 5, 10), mat(i % 2 ? '#f6c645' : '#ffdb72'), 0, 0.82, 0);
      s.position.set(Math.cos(a) * r * 0.55, 0, Math.sin(a) * r * 0.55);
      s.rotation.set(Math.sin(a) * r * 2, 0, -Math.cos(a) * r * 2);
      g.add(s);
    }
    put(g, new THREE.TorusGeometry(0.15, 0.05, 10, 24), mat('#b8452f'), 0, 0.36, 0, Math.PI / 2);
  },
  ore(g) {
    const rock = (r: number, c: string, x: number, y: number, z: number, ry: number) => put(g, new THREE.IcosahedronGeometry(r, 0), mat(c, { flatShading: true }), x, y, z, 0.3, ry);
    rock(0.42, '#8791a3', -0.08, 0.34, 0, 0.4);
    rock(0.28, '#6e788b', 0.36, 0.22, 0.2, 1.2);
    rock(0.22, '#a3acbb', -0.36, 0.17, 0.3, 2);
    for (const [x, y, z, s, t] of [[0.05, 0.72, 0.05, 1, 0.1], [0.22, 0.6, 0.16, 0.7, -0.4], [-0.16, 0.66, 0.12, 0.65, 0.5]]) put(g, new THREE.OctahedronGeometry(0.13 * s, 0), mat('#8fd0e6', { flatShading: true, roughness: 0.3 }), x, y, z, 0, 0.4, t).scale.y = 1.9;
  },
  paper(g) {
    for (const [i, c] of ['#efe0be', '#fbf1d8', '#f3e6c6'].entries()) put(g, box(0.86, 0.07, 0.62, 0.02), mat(c), 0, 0.05 + i * 0.075, 0, 0, i * 0.12 - 0.1);
    put(g, new THREE.CylinderGeometry(0.13, 0.13, 0.86, 24), mat('#fff6df'), 0, 0.36, 0, 0, 0.25, Math.PI / 2);
    put(g, new THREE.CylinderGeometry(0.138, 0.138, 0.11, 24), mat('#b8452f'), 0, 0.36, 0, 0, 0.25, Math.PI / 2);
  },
  cloth(g) {
    put(g, box(0.92, 0.17, 0.62, 0.075), mat('#7f3f86'), 0, 0.09, 0);
    put(g, box(0.88, 0.17, 0.58, 0.075), mat('#a35fa8'), 0.01, 0.26, 0);
    put(g, new THREE.CylinderGeometry(0.17, 0.17, 0.84, 28), mat('#93509a'), 0, 0.51, -0.02, 0, 0, Math.PI / 2);
    for (const x of [-0.43, 0.43]) put(g, new THREE.CylinderGeometry(0.06, 0.06, 0.05, 16), mat('#e8c08a'), x, 0.51, -0.02, 0, 0, Math.PI / 2);
    put(g, box(0.12, 0.36, 0.6, 0.02), mat('#f2c14e'), 0.24, 0.19, 0.015);
  },
  coin(g) {
    const pile = (x: number, z: number, n: number) => {
      for (let i = 0; i < n; i++) put(g, new THREE.CylinderGeometry(0.25, 0.25, 0.095, 28), mat(i % 2 ? '#f0b93a' : '#f9cf5c', { roughness: 0.45 }), x + Math.sin(i * 2) * 0.02, 0.055 + i * 0.1, z);
      put(g, new THREE.TorusGeometry(0.17, 0.02, 8, 28), mat('#d1942a'), x + Math.sin((n - 1) * 2) * 0.02, 0.105 + (n - 1) * 0.1, z, Math.PI / 2);
    };
    pile(-0.2, -0.14, 6);
    pile(0.27, 0.0, 4);
    pile(-0.08, 0.36, 2);
  },
  road: (g) => void g.add(roadMesh('#c9462f')),
  settlement: pawn('classique', 'settlement'),
  city: pawn('classique', 'city'),
  ship: (g) => void g.add(shipMesh('#c9462f', -0.45)),
  card(g) {
    put(g, box(0.62, 0.9, 0.05, 0.02), mat('#5b4030'), -0.12, 0.5, -0.09, -0.1, 0.25, 0.16);
    put(g, box(0.62, 0.9, 0.05, 0.02), mat('#fbf0d8'), 0.08, 0.5, 0.03, -0.1, 0.25, -0.06);
    put(g, new THREE.CylinderGeometry(0.2, 0.2, 0.05, 6), mat('#bf4a34'), 0.09, 0.52, 0.07, Math.PI / 2 - 0.1, 0, 0);
  },
  knight: (g) => void g.add(knightMesh('#c9462f', 2, true)),
  wall(g) {
    const s = mat('#b8b0a2');
    put(g, box(1, 0.46, 0.26, 0.03), s, 0, 0.23, 0);
    for (const x of [-0.36, 0, 0.36]) put(g, box(0.2, 0.18, 0.26, 0.03), s, x, 0.53, 0);
    for (const [x, y] of [[-0.25, 0.3], [0.2, 0.32], [-0.05, 0.14], [0.35, 0.13]]) put(g, box(0.22, 0.09, 0.02, 0.01), mat('#9b9385'), x, y, 0.13);
  },
};

const lathe = (pts: [number, number][], n = 32) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), n);

/** Constellations : à ranger dans `art/space/`. */
const SPACE_MODELS: Record<string, (g: THREE.Group) => void> = {
  // Une jeune pousse sous sa cloche de serre.
  wood(g) {
    put(g, lathe([[0, 0], [0.4, 0], [0.46, 0.08], [0.44, 0.2], [0, 0.2]]), mat('#e9e2f2'), 0, 0, 0);
    put(g, new THREE.CylinderGeometry(0.36, 0.36, 0.05, 28), mat('#7a5136'), 0, 0.21, 0);
    put(g, new THREE.CylinderGeometry(0.03, 0.04, 0.4, 8), mat('#5d9e3a'), 0, 0.42, 0);
    for (const [a, y, s] of [[0.3, 0.5, 1], [2.4, 0.46, 1.1], [4.5, 0.62, 0.9], [1.4, 0.68, 0.7]]) {
      const leaf = put(g, new THREE.SphereGeometry(0.2 * s, 16, 10), mat(s > 1 ? '#4f8f33' : '#7cc04c'), Math.cos(a) * 0.19, y, Math.sin(a) * 0.19, 0, -a, 0.55);
      leaf.scale.set(1, 0.3, 0.55);
    }
  },
  // Un bidon.
  brick(g) {
    put(g, lathe([[0, 0], [0.33, 0], [0.37, 0.05], [0.37, 0.62], [0.3, 0.74], [0, 0.74]]), mat('#ee8a3c'));
    for (const y of [0.16, 0.5]) put(g, new THREE.TorusGeometry(0.37, 0.028, 8, 32), mat('#b85a1c'), 0, y, 0, Math.PI / 2);
    put(g, new THREE.CylinderGeometry(0.11, 0.13, 0.12, 20), mat('#584c66'), 0.1, 0.79, 0);
    put(g, new THREE.TorusGeometry(0.12, 0.035, 8, 20, Math.PI), mat('#584c66'), -0.12, 0.74, 0);
  },
  sheep(g) {
    const drop = lathe([[0, 0], [0.2, 0.03], [0.34, 0.14], [0.39, 0.3], [0.34, 0.48], [0.2, 0.7], [0.08, 0.9], [0, 1]], 40);
    put(g, drop, mat('#3aa6d8', { roughness: 0.25 }));
    put(g, new THREE.SphereGeometry(0.07, 14, 10), mat('#e8faff', { roughness: 0.2 }), 0.02, 0.5, 0.31).scale.set(0.8, 1.6, 0.4);
  },
  wheat(g) {
    for (const [x, z, s, t, c] of [[0, 0, 1, 0, '#e07fc9'], [0.27, 0.1, 0.65, -0.4, '#f3a6e0'], [-0.27, 0.06, 0.7, 0.42, '#c85fb0'], [0.05, 0.28, 0.45, -0.1, '#ffc4f0']] as [number, number, number, number, string][])
      put(g, new THREE.CylinderGeometry(0, 0.16, 0.3, 6).translate(0, 0.62, 0), mat(c, { flatShading: true, roughness: 0.3 }), x, 0, z, 0, 0.3, t).scale.setScalar(s),
        put(g, new THREE.CylinderGeometry(0.16, 0.12, 0.47, 6).translate(0, 0.235, 0), mat(c, { flatShading: true, roughness: 0.3 }), x, 0, z, 0, 0.3, t).scale.setScalar(s);
  },
  // Trois lingots.
  ore(g) {
    const bar = new THREE.CylinderGeometry(0.2, 0.28, 0.24, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 2);
    for (const [x, y, c] of [[-0.24, 0.12, '#8d8c9c'], [0.24, 0.12, '#a3a2b2'], [0, 0.36, '#bdbccb']] as [number, number, string][]) put(g, bar, mat(c, { flatShading: true, roughness: 0.45 }), x, y, 0);
  },
  settlement: pawn('constellations', 'settlement'),
  city: pawn('constellations', 'city'),
  ship: (g) => {
    const r = rocketMesh('#c9462f');
    r.rotation.set(0, 0.9, 0.6);
    g.add(r);
  },
  engine(g) {
    put(g, lathe([[0, 0.5], [0.2, 0.5], [0.3, 0.12], [0.36, 0], [0.4, 0.02], [0.25, 0.55], [0.25, 0.8], [0, 0.8]]), mat('#6f6680', { side: THREE.DoubleSide }), 0, 0.3, 0);
    put(g, new THREE.TorusGeometry(0.25, 0.04, 8, 28), mat('#c9462f'), 0, 0.86, 0, Math.PI / 2);
    put(g, lathe([[0, -0.75], [0.13, -0.42], [0.3, -0.08], [0.22, 0.16], [0, 0.2]]), mat('#ff9a3c', { emissive: '#ff7a1a', emissiveIntensity: 0.6 }), 0, 0.3, 0);
    put(g, lathe([[0, -0.52], [0.08, -0.3], [0.17, -0.08], [0, 0.1]]), mat('#ffe38a', { emissive: '#ffd24a', emissiveIntensity: 0.7 }), 0, 0.28, 0.13);
  },
  shield(g) {
    const s = (k: number) => {
      const p = new THREE.Shape();
      p.moveTo(0, 0.5 * k);
      p.quadraticCurveTo(0.22 * k, 0.4 * k, 0.42 * k, 0.4 * k);
      p.quadraticCurveTo(0.46 * k, -0.2 * k, 0, -0.52 * k);
      p.quadraticCurveTo(-0.46 * k, -0.2 * k, -0.42 * k, 0.4 * k);
      p.quadraticCurveTo(-0.22 * k, 0.4 * k, 0, 0.5 * k);
      return p;
    };
    const cut = (k: number, d: number) => new THREE.ExtrudeGeometry(s(k), { depth: d, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3 });
    put(g, cut(1, 0.12), mat('#e9e2f2'), 0, 0.6, -0.06, -0.15, 0.35);
    put(g, cut(0.76, 0.15), mat('#3f7fd6'), 0.01, 0.61, -0.03, -0.15, 0.35);
    put(g, new THREE.OctahedronGeometry(0.15), mat('#ffcf5e'), 0.07, 0.63, 0.15, 0, 0.35).scale.set(1, 1.3, 0.4);
  },
  card(g) {
    put(g, box(0.62, 0.9, 0.05, 0.02), mat('#3c3570'), -0.12, 0.5, -0.09, -0.1, 0.25, 0.16);
    put(g, box(0.62, 0.9, 0.05, 0.02), mat('#f4effc'), 0.08, 0.5, 0.03, -0.1, 0.25, -0.06);
    put(g, new THREE.OctahedronGeometry(0.2), mat('#7a5ad0'), 0.09, 0.52, 0.07, -0.1, 0.25).scale.set(0.8, 1.35, 0.25);
  },
};

/** Hanami : à ranger dans `art/hanami/`. */
const HANAMI_MODELS: Record<string, (g: THREE.Group) => void> = {
  // Un bol de riz.
  wheat(g) {
    put(g, lathe([[0, 0], [0.2, 0], [0.21, 0.07], [0.34, 0.16], [0.47, 0.34], [0.52, 0.52], [0.48, 0.52], [0.4, 0.36], [0, 0.3]], 40), mat('#c8402f', { roughness: 0.4 }));
    put(g, new THREE.TorusGeometry(0.5, 0.022, 8, 40), mat('#f0b93a'), 0, 0.52, 0, Math.PI / 2);
    put(g, new THREE.SphereGeometry(0.44, 32, 16), mat('#fffaf0'), 0, 0.5, 0).scale.y = 0.72;
    for (let i = 0; i < 70; i++) {
      const a = i * 2.4;
      const r = Math.sqrt(i / 70) * 0.41;
      put(g, new THREE.CapsuleGeometry(0.022, 0.045, 3, 6), mat(i % 3 ? '#ffffff' : '#f3e9d2'), Math.cos(a) * r, 0.5 + 0.32 * Math.sqrt(Math.max(0, 1 - (r / 0.44) ** 2)), Math.sin(a) * r, i, i * 2, i * 3);
    }
  },
  settlement: pawn('hanami', 'settlement'),
  city: pawn('hanami', 'city'),
  road: (g) => void g.add(pathMesh('#c9462f', 0.7)),
  volcano: (g) => {
    const v = volcanoMesh();
    v.scale.y = 1.35;
    g.add(v);
    put(g, new THREE.CylinderGeometry(0.1, 0.1, 0.02, 18), mat('#ffb03a', { emissive: '#ff8a1a', emissiveIntensity: 0.8 }), 0, 0.93, 0);
  },
  rail(g) {
    for (let i = 0; i < 5; i++) put(g, box(0.17, 0.09, 0.86, 0.025), mat(i % 2 ? '#c9462f' : '#b53d28'), -0.56 + i * 0.28, 0.05, 0);
    for (const z of [-0.24, 0.24]) {
      put(g, box(1.42, 0.05, 0.13, 0.015), mat('#6d727c'), 0, 0.115, z);
      put(g, box(1.42, 0.1, 0.055, 0.015), mat('#a9b0bb', { roughness: 0.4 }), 0, 0.17, z);
    }
  },
};

/** Cités et Remparts : à ranger dans `art/ck/`. */
const CK_MODELS: Record<string, (g: THREE.Group) => void> = {
  settlement: pawn('remparts', 'settlement'),
  city: pawn('remparts', 'city'),
  road: (g) => void g.add(cobbleMesh('#c9462f', 0.7)),
};

/** Énergies : à ranger dans `art/energies/`. */
const ENERGY_MODELS: Record<string, (g: THREE.Group) => void> = {
  coal: (g) => void g.add(coalMesh('#dc4a4a')),
  wind: (g) => void g.add(windMesh('#3d8fe6')),
  settlement: (g) => void g.add(model('energies', 'settlement', '#c9462f'), roofMesh('settlement', '#c9462f')),
  city: (g) => void g.add(model('energies', 'city', '#c9462f'), roofMesh('city', '#c9462f')),
  road: (g) => void g.add(streetMesh('#c9462f', 0.7)),
  power: (g) => void g.add(boltMesh()),
  smog: (g) => void g.add(smogMesh()),
};

/** Grande traversée : à ranger dans `art/crossing/`. */
const CROSSING_MODELS: Record<string, (g: THREE.Group) => void> = {
  settlement: pawn('traversee', 'settlement'),
  city: pawn('traversee', 'city'),
  road: (g) => void g.add(trailMesh('#c9462f', 0.7)),
  convoy: (g) => void g.add(wagonMesh('#3d8fe6')),
  arch: (g) => void g.add(archMesh()),
  town: (g) => void g.add(townMesh()),
};

function lights(scene: THREE.Scene) {
  scene.add(new THREE.HemisphereLight('#fff4e2', '#c08c62', 2.1));
  const sun = new THREE.DirectionalLight('#ffe8c2', 2.6);
  sun.position.set(-4, 6, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.radius = 5;
  sun.shadow.bias = -0.001;
  sun.shadow.normalBias = 0.02;
  Object.assign(sun.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2 });
  scene.add(sun);
}

async function draw() {
  await ready();
  const out: Record<string, string> = {};
  const r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  r.shadowMap.enabled = true;
  r.setClearAlpha(0);
  r.setSize(160, 160, false);
  for (const [name, build] of [...Object.entries(MODELS), ...Object.entries(SPACE_MODELS).map(([k, f]) => [`space/${k}`, f] as const), ...Object.entries(HANAMI_MODELS).map(([k, f]) => [`hanami/${k}`, f] as const), ...Object.entries(ENERGY_MODELS).map(([k, f]) => [`energies/${k}`, f] as const), ...Object.entries(CROSSING_MODELS).map(([k, f]) => [`crossing/${k}`, f] as const), ...Object.entries(CK_MODELS).map(([k, f]) => [`ck/${k}`, f] as const)]) {
    const scene = new THREE.Scene();
    lights(scene);
    const g = new THREE.Group();
    build(g);
    g.rotation.y = -0.6;
    g.traverse((o) => (o.castShadow = o.receiveShadow = true));
    scene.add(g);
    // Caméra isométrique, cadrée au plus près.
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 50);
    cam.position.set(0, 6, 7.5);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    g.updateMatrixWorld(true);
    const b = new THREE.Box3();
    const v = new THREE.Vector3();
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const p = m.geometry.getAttribute('position');
      for (let i = 0; i < p.count; i++) b.expandByPoint(v.fromBufferAttribute(p as THREE.BufferAttribute, i).applyMatrix4(m.matrixWorld).applyMatrix4(cam.matrixWorldInverse));
    });
    const s = (Math.max(b.max.x - b.min.x, b.max.y - b.min.y) / 2) * 1.04;
    const cx = (b.max.x + b.min.x) / 2;
    const cy = (b.max.y + b.min.y) / 2;
    Object.assign(cam, { left: cx - s, right: cx + s, top: cy + s, bottom: cy - s });
    cam.updateProjectionMatrix();
    r.render(scene, cam);
    out[name] = r.domElement.toDataURL('image/webp', 0.92);
  }
  return out;
}

/** Hanami est tout en longueur : on cadre l'île du milieu, autour du volcan. `ahead` : avance vers le bord de l'île. */
function closeUp(view: BoardView, zoom = 0.5, ahead = 0) {
  const { camera, controls, renderer, scene } = view as unknown as { camera: THREE.PerspectiveCamera; controls: { target: THREE.Vector3 }; renderer: THREE.WebGLRenderer; scene: THREE.Scene };
  camera.position.sub(controls.target).multiplyScalar(zoom).add(controls.target);
  camera.position.z += ahead;
  camera.updateMatrixWorld();
  renderer.render(scene, camera);
  const c = document.createElement('canvas');
  [c.width, c.height] = [640, 554];
  c.getContext('2d')!.drawImage(renderer.domElement, 0, 0, c.width, c.height);
  return c.toDataURL('image/webp', 0.8);
}

/** Une vraie partie entre robots, bien avancée. */
function played(scenario: ScenarioId | null, ck: boolean) {
  const colors = [PLAYER_COLORS[0], PLAYER_COLORS[1], PLAYER_COLORS[3]];
  let s = createGame(colors.map((color, i) => ({ seat: i, name: `J${i}`, color })), 12, Date.now(), { scenario, ck, vpToWin: 20 });
  const rng = new Rng(5);
  for (let n = 0; s.turnNumber < 42 && n < 4000; n++) {
    const p = s.players.findIndex((_, i) => botMove(s, i, 'hard', new Rng(n)));
    if (p < 0) break;
    s = applyAction(s, p, botMove(s, p, 'hard', rng)!, Date.now()).state;
  }
  return s;
}

/** Une vraie partie de chaque mode, bien avancée, cadrée comme les vues de l'accueil. */
async function drawModes(only?: string) {
  await ready();
  const box = document.createElement('div');
  const el = document.createElement('div');
  box.style.cssText = 'position:fixed;left:0;top:0;width:760px;height:660px';
  el.style.cssText = 'position:absolute;inset:0';
  box.append(el);
  document.body.append(box);
  const out: Record<string, string> = {};
  for (const [name, scenario] of [['base', null], ['ck', null], ['stars', 'stars'], ['hanami', 'hanami'], ['energies', 'energies'], ['crossing', 'crossing'], ['shores', 'shores'], ['fourIslands', 'fourIslands'], ['unknown', 'unknown']] as const) {
    if (only && !only.split(',').includes(name)) continue;
    const s = played(scenario, name === 'ck');
    const view = new BoardView(el, { onVertex() {}, onEdge() {}, onTile() {} }, false, scenario === 'stars');
    view.sync(viewFor(s, null));
    await new Promise((f) => setTimeout(f, 1500));
    view.settle();
    out[name] = name === 'ck' ? closeUp(view, 0.55, 1.75) : scenario === 'hanami' || scenario === 'energies' || scenario === 'crossing' ? closeUp(view) : view.snapshot()!;
    view.dispose(true);
  }
  return out;
}

/** Tailles à l'écran ; l'image a deux points par pixel sur un écran fin. */
const VISTA_SIZES = [[400, 470, ''], [900, 380, '-large'], [400, 620, '-entree']] as const;

/** Chaque plateau là où on le reconnaît, à montrer à chaque saison : la case visée, et de près ou de loin. */
const CORNERS: Record<Exclude<ModeKey, 'stars'>, [scenario: ScenarioId | null, look: (t: Tile) => unknown, near: number]> = {
  base: [null, (t) => t.terrain === 'pasture', 7],
  ck: [null, (t) => t.terrain === 'pasture', 7],
  isles: ['shores', (t) => t.terrain === 'forest', 7],
  hanami: ['hanami', (t) => t.volcano, 9],
  energies: ['energies', (t) => t.terrain === 'desert', 7.5],
  crossing: ['crossing', (t) => t.terrain === 'fields' && t.number === 5, 7.5],
};

/** Le même coin de chaque plateau aux quatre saisons (`<plateau>-<saison>`) ; « random » : une bande de chacune. */
async function drawSeasons(only?: string) {
  await ready();
  const box = document.createElement('div');
  const el = document.createElement('div');
  const [w, h] = [260, 208];
  box.style.cssText = `position:fixed;left:0;top:0;width:${w * 2}px;height:${h * 2}px`;
  el.style.cssText = 'position:absolute;inset:0';
  box.append(el);
  document.body.append(box);
  const out: Record<string, string> = {};
  for (const [place, [scenario, look, near]] of Object.entries(CORNERS)) {
    if (only && !only.split(',').includes(place)) continue;
    const s = played(scenario, place === 'ck');
    const at = s.board.tiles.filter(look).sort((a, b) => b.y - a.y)[0];
    const all = document.createElement('canvas');
    // Le bandeau est large : il s'étale au-dessus des quatre autres sur un téléphone.
    [all.width, all.height] = [w * 2, h];
    for (const [i, season] of SEASONS.entries()) {
      const view = new BoardView(el, { onVertex() {}, onEdge() {}, onTile() {} }, false, false);
      view.sync(viewFor({ ...s, config: { ...s.config, season } }, null));
      await new Promise((f) => setTimeout(f, 900));
      view.settle();
      const { camera, controls, renderer, scene, side } = view as unknown as { camera: THREE.PerspectiveCamera; controls: { target: THREE.Vector3; minDistance: number }; renderer: THREE.WebGLRenderer; scene: THREE.Scene; side: boolean };
      camera.clearViewOffset();
      camera.fov = 30;
      camera.updateProjectionMatrix();
      const far = Math.sin(0.85) * near;
      controls.minDistance = 1;
      controls.target.set(at.x, 0.1, at.y);
      camera.position.set(at.x + (side ? far : 0), 0.1 + Math.cos(0.85) * near, at.y + (side ? 0 : far));
      camera.lookAt(controls.target);
      // Lueurs, flocons et numéros prennent leur taille à l'image suivante.
      await new Promise((f) => setTimeout(f, 250));
      renderer.render(scene, camera);
      const c = document.createElement('canvas');
      [c.width, c.height] = [w, h];
      c.getContext('2d')!.drawImage(renderer.domElement, 0, 0, w, h);
      out[`${place}-${season}`] = c.toDataURL('image/webp', 0.8);
      all.getContext('2d')!.drawImage(c, w / 4, 0, w / 2, h, (w / 2) * i, 0, w / 2, h);
      view.dispose(true);
    }
    out[`${place}-random`] = all.toDataURL('image/webp', 0.8);
  }
  return out;
}

/** La fenêtre de l'accueil et du salon : chaque plateau à chaque saison (`<plateau>-<saison>`), en hauteur pour un téléphone et en largeur (`-large`) pour un grand écran ; le Classique aussi avec un grand ciel, pour l'entrée (`-entree`). */
async function drawVistas(only?: string) {
  await ready();
  const out: Record<string, string> = {};
  for (const [place, scenario] of [['base', null], ['ck', null], ['isles', 'shores'], ['hanami', 'hanami'], ['energies', 'energies'], ['crossing', 'crossing'], ['stars', 'stars']] as const) {
    if (only && !only.split(',').includes(place)) continue;
    const s = played(scenario, place === 'ck');
    for (const season of place === 'stars' ? ([undefined] as const) : SEASONS)
      for (const [w, h, end] of VISTA_SIZES) {
        if (end === '-entree' && place !== 'base') continue;
        const box = document.createElement('div');
        const el = document.createElement('div');
        box.style.cssText = `position:fixed;left:0;top:0;width:${w}px;height:${h}px`;
        el.style.cssText = 'position:absolute;inset:0';
        box.append(el);
        document.body.append(box);
        const view = new BoardView(el, { onVertex() {}, onEdge() {}, onTile() {} }, false, place === 'stars');
        view.sync(viewFor({ ...s, config: { ...s.config, season } }, null));
        await new Promise((f) => setTimeout(f, 700));
        view.pose();
        await new Promise((f) => setTimeout(f, 300));
        out[`${place}${season ? `-${season}` : ''}${end}`] = view.still();
        view.dispose(true);
        box.remove();
      }
  }
  return out;
}

type Spot = { x: number; y: number } | undefined;
/** Une étape de l'aide : où regarder dans la partie (rien : la partie ne la montre pas encore), et de près ou de loin. */
type Scene = [look: (s: GameState) => Spot, near?: number, scenario?: ScenarioId];
const tileOf = (s: GameState, f: (t: Tile) => unknown): Spot => s.board.tiles.find(f);
const homeOf = (s: GameState, f: (v: number, kind: string) => unknown): Spot => {
  const v = Object.entries(s.buildings).find(([v, b]) => f(Number(v), b.kind))?.[0];
  return v === undefined ? undefined : s.board.vertices[Number(v)];
};
const around = (s: GameState, v: number) => s.board.vertices[v].tiles.map((t) => s.board.tiles[t]);
const edgeOf = (s: GameState, e: string | undefined): Spot => (e === undefined ? undefined : { x: (s.board.vertices[s.board.edges[Number(e)].a].x + s.board.vertices[s.board.edges[Number(e)].b].x) / 2, y: (s.board.vertices[s.board.edges[Number(e)].a].y + s.board.vertices[s.board.edges[Number(e)].b].y) / 2 });
const plant = (s: GameState, kind: string, two = false): Spot => {
  // Le ciel s'assombrit avec la pollution : on ne le montre que pour en parler.
  if (kind === 'clean' && s.energy!.smog > 5) return undefined;
  const list = Object.entries(s.energy!.plants).filter(([, p]) => p.kind === kind).map(([v]) => Number(v));
  const v = list.find((a) => !two || list.some((b) => b !== a && Math.hypot(s.board.vertices[a].x - s.board.vertices[b].x, s.board.vertices[a].y - s.board.vertices[b].y) < 2.2));
  return v === undefined ? undefined : s.board.vertices[v];
};
const middle: Scene = [(s) => (s.turnNumber < 30 ? undefined : tileOf(s, (t) => t.terrain !== 'sea' && Math.hypot(t.x, t.y) < 1.2)), 11];

/** Aide en images (`guide.tsx`) : dans l'ordre des étapes de chaque mode. À ranger dans `art/guide/`. */
const GUIDE_SCENES: Record<string, { scenario: ScenarioId | null; ck?: boolean; scenes: Scene[] }> = {
  base: {
    scenario: null,
    scenes: [
      [(s) => {
        for (const t of s.board.tiles.filter((t) => (t.number === 8 || t.number === 6) && t.id !== s.robber)) {
          const v = t.vertices.find((v) => s.buildings[v]);
          if (v !== undefined) return { x: (t.x + s.board.vertices[v].x) / 2, y: (t.y + s.board.vertices[v].y) / 2 };
        }
      }],
      [(s) => homeOf(s, (v, k) => k === 'settlement' && s.board.vertices[v].edges.filter((e) => s.roads[e] !== undefined).length > 1)],
      [(s) => { const p = s.board.ports.find((p) => s.buildings[s.board.edges[p.edge].a] || s.buildings[s.board.edges[p.edge].b]); return p && edgeOf(s, String(p.edge)); }],
      [(s) => tileOf(s, (t) => t.id === s.robber && t.terrain !== 'desert')],
      middle,
    ],
  },
  ck: {
    scenario: null,
    ck: true,
    scenes: [
      [(s) => homeOf(s, (v, k) => k === 'city' && !s.ck!.walls.includes(v) && !Object.keys(s.ck!.knights).some((n) => Math.hypot(s.board.vertices[Number(n)].x - s.board.vertices[v].x, s.board.vertices[Number(n)].y - s.board.vertices[v].y) < 1.5) && around(s, v).some((t) => ['forest', 'pasture', 'mountains'].includes(t.terrain)))],
      [(s) => { const v = Object.values(s.ck!.metropolis).find((v) => v !== null); return v === undefined || v === null ? undefined : s.board.vertices[v]; }],
      [(s) => { const v = Object.entries(s.ck!.knights).find(([, k]) => k.active)?.[0]; return v ? s.board.vertices[Number(v)] : undefined; }],
      // Deux chevaliers actifs de joueurs différents, côte à côte.
      [(s) => {
        const up = Object.entries(s.ck!.knights).filter(([, k]) => k.active).map(([v, k]) => ({ ...s.board.vertices[Number(v)], owner: k.owner }));
        for (const a of up) for (const b of up) if (a.owner < b.owner && Math.hypot(a.x - b.x, a.y - b.y) < 3.2) return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      }, 6.5],
      middle,
    ],
  },
  isles: {
    scenario: 'shores',
    scenes: [
      [(s) => edgeOf(s, Object.keys(s.ships!)[1]), 6.5],
      [(s) => homeOf(s, (v) => around(s, v).some((t) => typeof t.island === 'number' && !s.homeIslands![s.buildings[v].owner]?.includes(t.island))), 7, 'fourIslands'],
      [(s) => (s.turnNumber > 8 ? tileOf(s, (t) => t.id === s.pirate) : undefined), 6.5],
      [(s) => tileOf(s, (t) => t.terrain === 'gold'), 6],
      [(s) => tileOf(s, (t) => t.hidden && t.vertices.some((v) => s.board.vertices[v].edges.some((e) => s.ships![e] !== undefined || s.roads[e] !== undefined))) ?? tileOf(s, (t) => t.hidden), 8, 'unknown'],
    ],
  },
  stars: {
    scenario: 'stars',
    scenes: [
      [(s) => { const x = s.space!.ships.find((x) => !s.buildings[x.at]); return x && s.board.vertices[x.at]; }],
      [(s) => homeOf(s, (_, k) => k === 'settlement')],
      [(s) => tileOf(s, (t) => t.hidden && s.space!.ships.some((x) => Math.hypot(s.board.vertices[x.at].x - t.x, s.board.vertices[x.at].y - t.y) < 3)), 9],
      [(s) => tileOf(s, (t) => t.pirates && !t.hidden), 7.5],
      [(s) => homeOf(s, (_, k) => k === 'city')],
    ],
  },
  hanami: {
    scenario: 'hanami',
    scenes: [
      [(s) => (s.hanami!.track.length > 4 ? s.board.tiles[s.hanami!.track[3].to] : undefined), 7],
      [(s) => tileOf(s, (t) => s.hanami!.masters[t.id] !== undefined), 6],
      [(s) => homeOf(s, (v) => around(s, v).some((t) => s.hanami!.open.includes(t.id)))],
      [(s) => tileOf(s, (t) => t.volcano && s.hanami!.smoke > 0), 7],
      [(s) => tileOf(s, (t) => t.spring), 5.5],
    ],
  },
  energies: {
    scenario: 'energies',
    scenes: [
      [(s) => (s.energy!.smog < 5 && Object.values(s.energy!.plants).some((p) => p.kind === 'clean') ? plant(s, 'coal') : undefined)],
      [(s) => plant(s, 'clean')],
      [(s) => plant(s, 'coal', true), 6.5],
      [(s) => tileOf(s, (t) => t.flooded), 7],
      [(s) => plant(s, 'clean', true), 7],
    ],
  },
  crossing: {
    scenario: 'crossing',
    scenes: [
      [(s) => { const c = Object.values(s.crossing!.convoys).find((c) => s.buildings[c.at] && !around(s, c.at).some((t) => t.id === s.robber)); return c && s.board.vertices[c.at]; }],
      [(s) => { const c = Object.values(s.crossing!.convoys).find((c) => !s.buildings[c.at] && c.load.length); return c && s.board.vertices[c.at]; }, 6],
      [(s) => tileOf(s, (t) => t.town && !t.hidden), 6],
      [(s) => { const e = Object.keys(s.roads).find((e) => s.board.edges[Number(e)].tiles.length > 1 && [s.board.edges[Number(e)].a, s.board.edges[Number(e)].b].some((v) => around(s, v).some((t) => t.hidden && t.terrain !== 'sea'))); return edgeOf(s, e); }, 7.5],
      [(s) => (s.turnNumber > 20 ? { x: Math.max(...s.board.tiles.filter((t) => t.terrain !== 'sea').map((t) => t.x)) + 1, y: 0 } : undefined), 7.5],
    ],
  },
};

async function drawGuides(only?: string) {
  await ready();
  const box = document.createElement('div');
  const el = document.createElement('div');
  box.style.cssText = 'position:fixed;left:0;top:0;width:720px;height:405px';
  el.style.cssText = 'position:absolute;inset:0';
  box.append(el);
  document.body.append(box);
  const out: Record<string, string> = {};
  const colors = [PLAYER_COLORS[3], PLAYER_COLORS[1], PLAYER_COLORS[0]];
  for (const [mode, { scenario, ck, scenes }] of Object.entries(GUIDE_SCENES).filter(([m]) => !only || only.split(',').includes(m))) {
    // Une même partie sert à plusieurs étapes ; on garde l'état de chaque début de tour.
    const games = new Map<string, GameState[]>();
    const play = (map: ScenarioId | null, seed: number) => {
      const key = `${map}-${seed}`;
      if (games.has(key)) return games.get(key)!;
      let s = createGame(colors.map((color, i) => ({ seat: i, name: `J${i}`, color })), seed, Date.now(), { scenario: map, ck: !!ck, vpToWin: 20 });
      const rng = new Rng(5);
      const list: GameState[] = [];
      for (let n = 0; s.turnNumber < (ck ? 90 : 60) && s.phase !== 'ended' && n < 9000; n++) {
        const p = s.players.findIndex((_, i) => botMove(s, i, 'hard', new Rng(n)));
        if (p < 0) break;
        const turn = s.turnNumber;
        s = applyAction(s, p, botMove(s, p, 'hard', rng)!, Date.now()).state;
        if (s.turnNumber !== turn && s.turnNumber > 6) list.push(s);
      }
      games.set(key, list);
      return list;
    };
    for (const [i, [look, near = 5, map]] of scenes.entries()) {
      let shot: GameState | undefined;
      for (let seed = 12; !shot && seed < 18; seed++) shot = play(map ?? scenario, seed).findLast((s) => look(s));
      if (!shot) {
        console.error(`Aide : rien à montrer pour ${mode}, étape ${i + 1}.`);
        continue;
      }
      const at = look(shot)!;
      const view = new BoardView(el, { onVertex() {}, onEdge() {}, onTile() {} }, false, scenario === 'stars');
      view.sync(viewFor(shot, null));
      await new Promise((f) => setTimeout(f, 900));
      view.settle();
      const { camera, controls, renderer, scene, side } = view as unknown as { camera: THREE.PerspectiveCamera; controls: { target: THREE.Vector3; minDistance: number }; renderer: THREE.WebGLRenderer; scene: THREE.Scene; side: boolean };
      camera.clearViewOffset();
      controls.minDistance = 1;
      controls.target.set(at.x, 0.1, at.y);
      // Certaines cartes se lisent depuis leur grand côté.
      const far = Math.sin(0.85) * near;
      camera.position.set(at.x + (side ? far : 0), 0.1 + Math.cos(0.85) * near, at.y + (side ? 0 : far));
      camera.lookAt(controls.target);
      camera.updateMatrixWorld();
      // Numéros et étals prennent leur taille à l'image suivante.
      await new Promise((f) => setTimeout(f, 250));
      renderer.render(scene, camera);
      const c = document.createElement('canvas');
      [c.width, c.height] = [720, 405];
      c.getContext('2d')!.drawImage(renderer.domElement, 0, 0, c.width, c.height);
      out[`${mode}-${i + 1}`] = c.toDataURL('image/webp', 0.78);
      view.dispose(true);
    }
  }
  return out;
}

Object.assign(window, { draw, drawModes, drawVistas, drawSeasons, drawGuides });
