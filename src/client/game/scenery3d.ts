// Mise en scène des cases : chaque terrain a sa petite histoire, et la saison du plateau en change les accessoires.
// Le hasard ne dépend que du numéro de la case : tous les joueurs voient le même décor.

import * as THREE from 'three';
import { Rng } from '../../shared/board';
import type { Tile } from '../../shared/types';
import { decorate as decoratePlains } from './crossing3d';
import { decor, HAMLET_FLUE, leafTree, massifOf, MILL_HUB, mountain, palmTree, pineTree, terracesOf } from './decor3d';
import { oldPlant } from './energies3d';
import { inHex, tinted, type Painter } from './ground3d';
import { decorate as decorateHanami } from './hanami3d';
import { modelShape, modelsReady } from './models3d';
import type { Mood } from './moods';

const TOP = 0.32;
const Y0 = TOP + 0.015;
const WHITE = '#ffffff';

const matCache = new Map<string, THREE.MeshStandardMaterial>();
/** Teinte d'un modèle avant fusion : elle multiplie les couleurs de ses sommets. */
const tone = (color: string) => {
  let m = matCache.get(color);
  if (!m) matCache.set(color, (m = new THREE.MeshStandardMaterial({ color })));
  return m;
};

/** Pose un modèle ; `sx` seul : même échelle partout. */
export type Add = (geo: THREE.BufferGeometry, color: string, x: number, y: number, z: number, sx?: number, sy?: number, sz?: number, ry?: number) => THREE.Mesh;

/** Milieu du ruisseau des prés, d'un bord à l'autre. */
const brook = (x: number) => 0.55 + Math.sin(x * 5.2) * 0.045;
/** Ruban posé à plat, taillé selon la pente des bords de la case. */
function ribbon(width: number, height: number) {
  const pts: THREE.Vector2[] = [];
  const n = 18;
  const end = (z: number) => (0.815 - z * 0.5) / 0.866;
  for (const s of [-1, 1])
    for (let i = 0; i <= n; i++) {
      const u = (i / n) * 2 - 1;
      const x = -s * u * 0.62;
      const z = brook(x) + (s * width) / 2;
      pts.push(new THREE.Vector2(Math.abs(u) === 1 ? Math.sign(x) * end(z) : x, -z));
    }
  return new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: height, bevelEnabled: false }).rotateX(-Math.PI / 2);
}
const BANK = ribbon(0.2, 0.007);
const STREAM = ribbon(0.13, 0.012);
const POND = new THREE.CylinderGeometry(1, 1, 0.01, 30);

/** Habille une case. Rend ses cheminées et les marques à peindre au sol dans `parent.userData`. */
export function dressTile(parent: THREE.Group, tile: Tile, mood: Mood, opts: { hanami: boolean; plains: boolean; modern: boolean; side: boolean; pack: string; dress: THREE.Material }) {
  const { terrain, id } = tile;
  const { side, plains, pack } = opts;
  const rng = new Rng(1000 + id * 31);
  const season = mood.name;
  const isles = mood.place === 'isles';
  const marks: Painter[] = (parent.userData.marks = []);
  const mark = (p: Painter) => marks.push(p);

  const add: Add = (geo, color, x, y, z, sx = 1, sy = sx, sz = sx, ry = 0) => {
    const m = new THREE.Mesh(geo, tone(color));
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.rotation.y = ry;
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const taken: [number, number, number][] = [];
  /** Réserve une place : rien d'autre n'y poussera. */
  const keep = (x: number, z: number, r: number) => void taken.push([x, z, r]);
  const spots = (n: number, rMin = 0.42, rMax = 0.7, gap = 0.17) => {
    const out: [number, number][] = [];
    for (let guard = 0; out.length < n && guard < 400; guard++) {
      const a = rng.next() * Math.PI * 2;
      const r = rMin + rng.next() * (rMax - rMin);
      const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
      // À l'intérieur de l'hexagone, et pas trop serrés.
      if (Math.abs(z) > 0.74 || Math.abs(x) * 0.866 + Math.abs(z) * 0.5 > 0.74) continue;
      if (out.some(([px, pz]) => Math.hypot(px - x, pz - z) < gap) || taken.some(([px, pz, k]) => Math.hypot(px - x, pz - z) < k)) continue;
      out.push([x, z]);
    }
    return out;
  };

  if (opts.hanami) {
    decorateHanami(parent, tile, add, side, mood);
    if (!tile.volcano && !tile.spring) for (const o of parent.children) if (o.castShadow && o.position.y > TOP && o.position.length() > 0.45) o.scale.multiplyScalar(0.84);
    return;
  }
  if (plains && decoratePlains(tile, add, spots, side, mood)) return;

  // Énergies : ferme, tracteur, pelleteuse et pylônes, au lieu des moulins et des chaumières.
  const modern = opts.modern && modelsReady('energies');
  const rich = modelsReady(pack);
  // Cités et Remparts : tour de guet, chapelle et camp des chevaliers.
  const kingdom = mood.place === 'ck' && rich;
  const scene = (name: string, x: number, z: number, s: number, ry: number) => add(modelShape(pack, name), WHITE, x, Y0, z, s, s, s, ry + (plains && side ? Math.PI / 2 : 0));
  const flip = rng.next() < 0.5 ? -1 : 1;
  const flue = (m: THREE.Mesh, at: readonly [number, number, number]) => {
    m.updateMatrix();
    (parent.userData.flues ??= []).push(new THREE.Vector3(...at).applyMatrix4(m.matrix));
  };
  const dirt = tinted(mood.sand, -0.05, 0, -0.08);
  const water = mood.snow ? '#dcebf2' : mood.water[1];

  /** Un arbre de la saison ; les plus bas devant, pour ne rien cacher. */
  const tree = (x: number, z: number, s: number, kind = rng.next()) => {
    const ry = rng.next() * 6;
    if (kind < mood.palms) return add(palmTree(rng.int(4)), WHITE, x, Y0, z, s * 1.05, s * (z > 0.3 ? 0.8 : 1.05), s * 1.05, ry);
    const share = mood.palms + (1 - mood.palms) * mood.trees.share;
    if (kind < share) return add(pineTree(rng.pick(mood.trees.pine)), WHITE, x, Y0, z, s, s, s, ry);
    return add(leafTree(rng.pick(mood.trees.leaf)), WHITE, x, Y0, z, s * 1.12, s * 1.12, s * 1.12, ry);
  };
  /** Au printemps, deux fois plus. */
  const flowers = (list: [number, number][], hues: string[], n = 3) => {
    for (const [x, z] of list)
      for (let i = 0; i < (season === 'spring' ? n * 2 : n); i++) add(decor('flower'), rng.pick(hues), x + (rng.next() - 0.5) * 0.09, Y0 + 0.018, z + (rng.next() - 0.5) * 0.07, 1.25);
  };
  const tufts = (list: [number, number][], hue: string) => {
    for (const [x, z] of list) add(decor('tuft'), hue, x, Y0 - 0.005, z, 0.95 + rng.next() * 0.4, 1, 1, rng.next() * 3);
  };

  switch (terrain) {
    case 'forest': {
      // Une clairière au fond : abri de bûcherons, ou tour de guet. Un sentier y mène.
      const [cx, cz] = [0.37 * flip, -0.44];
      if (rich) scene(modern ? 'lookout' : kingdom && id % 2 ? 'watch' : 'lumber', cx, cz, kingdom && id % 2 ? 1.3 : 1.2, -0.3 * flip);
      keep(cx, cz, 0.25);
      const way = [[-0.62 * flip, 0.52], [-0.5 * flip, 0.36], [-0.53 * flip, 0.06], [-0.4 * flip, -0.28], [-0.08 * flip, -0.47], [cx * 0.7, cz + 0.04]];
      mark((b) => b.path(way, 0.075, dirt));
      for (const [x, z] of way.slice(0, 5)) keep(x, z, 0.105);
      const deep: [number, number][] = [[-0.66 * flip, -0.22], [-0.36 * flip, -0.64], [0.02, -0.68], [0.68 * flip, -0.12]];
      for (const [x, z] of deep) {
        keep(x, z, 0.17);
        tree(x, z, 1.02 + rng.next() * 0.2);
      }
      for (const [x, z] of spots(11, 0.5, 0.76, 0.18)) tree(x, z, (z > 0.3 ? 0.62 : 0.84) + rng.next() * 0.26);
      add(decor('stump'), WHITE, -0.38 * flip, Y0, 0.46, 1);
      if (season !== 'winter') for (const [x, z] of spots(3, 0.42, 0.66, 0.2)) add(decor('mushrooms'), WHITE, x, Y0, z, 1.1, 1.1, 1.1, rng.next() * 6);
      if (!rich) for (const [dx, dy] of [[-0.028, 0], [0.028, 0], [0, 0.046]]) add(decor('log'), WHITE, 0.3 * flip + dx, Y0 + 0.026 + dy, 0.62).rotation.x = Math.PI / 2;
      break;
    }
    case 'pasture': {
      // Le hameau du logo : deux chaumières, un ruisseau et son petit pont.
      add(BANK, tinted(mood.sand, -0.03), 0, Y0 - 0.002, 0);
      add(STREAM, water, 0, Y0 - 0.002, 0);
      const bx = -0.12;
      const [hx, hz] = [0.44 * flip, -0.4];
      mark((b) => b.path([[bx, 0.86], [bx, 0.42], [0.42 * flip, 0.36], [0.56 * flip, 0.02], [hx + 0.02 * flip, hz + 0.14]], 0.066, dirt));
      if (rich && plains) scene('ranch', side ? -0.44 : 0.3 * flip, side ? 0.3 * flip : -0.45, 1.25, -0.2 * flip);
      else if (modern) add(modelShape('energies', 'barn'), WHITE, 0.36 * flip, Y0, -0.46, 1.25, 1.25, 1.25, -0.3 * flip);
      else if (kingdom) {
        scene('chapel', hx, hz + 0.02, 1.25, -0.35 * flip);
        flue(add(decor('hamlet'), WHITE, 0.12 * flip, Y0, -0.6, 0.86, 0.86, 0.86, 0.12 * flip), HAMLET_FLUE);
      } else
        for (const [x, z, s, r] of [[hx, hz, 1.06, -0.35 * flip], [0.14 * flip, -0.6, 0.86, 0.12 * flip]]) flue(add(decor('hamlet'), WHITE, x, Y0, z, s, s, s, r), HAMLET_FLUE);
      keep(0.3 * flip, -0.5, 0.3);
      keep(0.56 * flip, 0.02, 0.1);
      if (rich && !modern && !plains) scene('well', -0.2 * flip, -0.52, 1.1, 0.3);
      keep(-0.2 * flip, -0.52, 0.14);
      add(decor('bridge'), WHITE, bx, Y0, brook(bx));
      // Un pommier et sa barrière, de l'autre côté du hameau.
      if (isles) add(palmTree(id % 4), WHITE, -0.58 * flip, Y0, -0.34, 1.15, 1.15, 1.15, flip > 0 ? 0.4 : 2.6);
      else add(leafTree(rng.pick(mood.trees.leaf), mood.snow || season === 'spring' ? undefined : '#e8734a'), WHITE, -0.55 * flip, Y0, -0.34, 1.22);
      keep(-0.55 * flip, -0.34, 0.2);
      if (!plains) add(decor('fence'), WHITE, -0.63 * flip, Y0, -0.06, 1, 1, 1, flip * 1.05);
      keep(-0.63 * flip, -0.06, 0.14);
      if (season === 'winter') {
        add(decor('snowman'), WHITE, 0.4 * flip, Y0, 0.35, 1.1, 1.1, 1.1, -0.2 * flip);
        keep(0.4 * flip, 0.35, 0.14);
      }
      for (const [x, z] of spots(9, 0.45, 0.64, 0.19).filter(([, z]) => z > -0.3 && z < 0.36).slice(0, 4)) add(decor('sheep'), WHITE, x, Y0, z, 1.16, 1.16, 1.16, rng.next() * Math.PI * 2);
      for (const [x, z] of [[0.3, 0.42], [-0.42, 0.67], [0.16, 0.69]]) add(decor('rock'), '#b3aea8', x, Y0 + 0.012, z, 0.45, 0.4, 0.45);
      if (season !== 'winter') {
        tufts(spots(5, 0.45, 0.74), mood.trees.leaf[0]);
        flowers(spots(4, 0.44, 0.74), ['#fff8e2', '#ffdc6a', '#f6a78e']);
      }
      break;
    }
    case 'fields': {
      // Des rangs de blé parallèles, coupés au bord de l'hexagone ; un coin est déjà moissonné.
      const ang = (rng.next() - 0.5) * 0.7;
      const [mx, mz] = [0.44 * flip, -0.4];
      const [cos, sin] = [Math.cos(ang), Math.sin(ang)];
      const place = (u: number, v: number) => [u * cos + v * sin, -u * sin + v * cos];
      const cut = (x: number, z: number) => Math.hypot(x + 0.5 * flip, (z - 0.42) * 1.1) < 0.26;
      mark((b) => {
        for (let i = -7; i <= 7; i++) {
          const ends = [place(-1, i * 0.128 + 0.064), place(1, i * 0.128 + 0.064)];
          b.line(ends, 0.045, tinted(mood.ground.fields.top, -0.13, -0.012), 0.6);
          b.line([place(-1, i * 0.128), place(1, i * 0.128)], 0.03, tinted(mood.ground.fields.top, 0.06), 0.45);
        }
        b.soft(-0.5 * flip, 0.42, 0.34, tinted(mood.ground.fields.top, 0.1, 0, -0.1), 0.85);
        b.path([[mx, mz + 0.1], [mx + 0.12 * flip, mz + 0.26], [mx + 0.32 * flip, mz + 0.4]], 0.06, dirt);
      });
      const gold = modern ? ['#ffe056', '#f9d748', '#ffea85'] : season === 'winter' ? ['#edca7c', '#e2b964', '#f4dca0'] : season === 'spring' ? ['#e8e06a', '#d9d95c', '#f1e87c'] : ['#f9d35f', '#f3c149', '#eab03c', '#fce08a'];
      for (let i = -6; i <= 6; i++)
        for (let k = -11; k <= 11; k++) {
          const [x, z] = place(k * 0.082 + (i % 2) * 0.04, i * 0.128);
          if (inHex(x, z) > 0.87 || Math.hypot(x, z) < 0.43 || Math.hypot(x - mx, z - mz) < 0.2 || cut(x, z)) continue;
          const h = 0.86 + rng.next() * 0.34;
          add(decor('wheat'), modern && i % 3 === 0 ? rng.pick(['#9ccb5c', '#aed66a']) : rng.pick(gold), x, Y0 - 0.006, z, 1.12, h * (z > 0.35 ? 0.88 : 1.05), 1.12, rng.next() * 6);
        }
      for (const [dx, dz, s] of [[0, 0, 1.05], [0.13 * flip, 0.1, 0.9], [-0.1 * flip, 0.02, 0.85]]) if (inHex(-0.5 * flip + dx, 0.4 + dz) < 0.88) add(decor('sheaf'), WHITE, -0.5 * flip + dx, Y0, 0.4 + dz, s, s, s, rng.next() * 6);
      if (modern) add(modelShape('energies', 'tractor'), WHITE, mx, Y0, mz, 1.7, 1.7, 1.7, ang);
      else {
        add(decor('mill'), WHITE, mx, Y0, mz, 1.12);
        const sails = new THREE.Mesh(decor('millSails'), opts.dress);
        sails.position.set(mx + MILL_HUB[0] * 1.12, Y0 + MILL_HUB[1] * 1.12, mz + MILL_HUB[2] * 1.12);
        sails.scale.setScalar(1.12);
        sails.userData.spin = 0.35 + rng.next() * 0.2;
        sails.castShadow = true;
        parent.add(sails);
        if (isles) add(palmTree((id + 1) % 4), WHITE, -0.4 * flip, Y0, -0.6, 1.05, 1.05, 1.05, 2);
        else if (id % 2) add(decor('scarecrow'), WHITE, -0.5 * flip, Y0, -0.3, 1.15, 1.15, 1.15, 0.3 * flip);
      }
      break;
    }
    case 'hills': {
      // Des gradins d'argile au fond, la briqueterie sur le côté, des cyprès et des coquelicots.
      add(terracesOf(id % 3), WHITE, 0.05 * flip, Y0 - 0.012, -0.44, 1, 1, 1);
      keep(0, -0.5, 0.3);
      const kx = 0.56 * flip;
      if (modern) add(modelShape('energies', 'digger'), WHITE, kx, Y0, 0.12, 1.45, 1.45, 1.45, flip > 0 ? Math.PI - 0.5 : 0.5);
      else if (rich) scene('brickyard', kx, 0.16, 1.02, -0.45 * flip);
      else flue(add(decor('kiln'), WHITE, kx, Y0, 0.12), [0, 0.28, 0]);
      keep(kx, 0.14, 0.24);
      mark((b) => {
        const { top } = mood.ground.hills;
        b.path([[kx, 0.2], [0.44 * flip, 0.4], [0.1 * flip, 0.56], [-0.3 * flip, 0.62], [-0.62 * flip, 0.5]], 0.085, tinted(top, 0.1, 0.012, -0.08));
        for (const [x, z, r] of [[-0.62 * flip, -0.02, 0.2], [-0.44 * flip, 0.42, 0.17], [0.34 * flip, 0.66, 0.16], [0.7 * flip, -0.22, 0.16]]) {
          b.soft(x, z, r * 1.25, '#a9bb62', 0.75, 0.75);
          b.soft(x, z, r * 0.7, '#bccb70', 0.6, 0.75);
        }
      });
      for (const [x, z, s] of [[-0.66 * flip, -0.12, 0.95], [-0.56 * flip, -0.29, 0.76], [0.66 * flip, -0.25, 0.8]]) {
        if (isles) add(palmTree((id + Math.round(s * 10)) % 4), WHITE, x, Y0, z, s, s, s, rng.next() * 6);
        else add(decor('cypress'), WHITE, x, Y0, z, s, s, s, rng.next() * 6);
        keep(x, z, 0.12);
      }
      for (const [x, z, r] of [[-0.42 * flip, 0.44, 0.5], [-0.58 * flip, 0.26, 1.9]]) {
        add(decor('bricks'), WHITE, x, Y0, z, 1.12, 1.12, 1.12, r);
        keep(x, z, 0.13);
      }
      add(decor('bush'), WHITE, 0.36 * flip, Y0, 0.62, 0.85);
      if (season !== 'winter') flowers([[-0.6 * flip, 0.05], [0.24 * flip, 0.7], [-0.28 * flip, 0.7], ...spots(2, 0.5, 0.74)], ['#ffb08a', '#fff1d8', '#ffd27a'], 4);
      break;
    }
    case 'mountains': {
      add(massifOf(id % 4), WHITE, 0, Y0 - 0.02, -0.53, 0.98, 1, 1);
      keep(0, -0.55, 0.34);
      // Une galerie de mine à flanc de montagne, ou un canal de lavage de l'or.
      const mine = plains && side ? -1 : 1;
      if (modern) add(modelShape('energies', 'pylon'), WHITE, 0.6, Y0, -0.02, 1.35, 1.35, 1.35, 0.4);
      else if (rich) scene(plains ? 'flume' : 'mine', 0.57 * mine, plains && side ? 0 : -0.04, plains ? 1 : 1.02, plains ? 0 : -0.35);
      else add(mountain(id % 3), WHITE, 0.6, Y0 - 0.02, 0, 0.45);
      keep(0.57 * mine, -0.04, 0.24);
      // Un petit lac d'altitude, devant à gauche.
      const [lx, lz] = [-0.46, 0.36];
      if (!plains) {
        add(POND, tinted(mood.sand, -0.04), lx, Y0 - 0.002, lz, 0.17, 1, 0.115);
        add(POND, water, lx, Y0 + 0.002, lz, 0.145, 1, 0.093);
        for (const [dx, dz, s] of [[-0.16, 0.03, 0.62], [0.13, -0.075, 0.5], [0.08, 0.1, 0.42]]) add(decor('rock'), '#aaa5a6', lx + dx, Y0 + 0.018, lz + dz, s, s * 0.85, s, dx * 30);
        keep(lx, lz, 0.22);
      }
      mark((b) => b.path([[0.5, 0.12], [0.44, 0.34], [0.2, 0.56], [0.12, 0.84]], 0.07, tinted(mood.ground.mountains.top, 0.09, 0.01, 0.04)));
      for (const [x, z, s] of [[0.4, 0.44, 1.15], [-0.68, -0.08, 0.95], [0.34, -0.3, 0.9]]) {
        add(decor('crystals'), WHITE, x, Y0 - 0.004, z, s, s, s, rng.next() * 6);
        keep(x, z, 0.1);
      }
      for (const [x, z] of spots(6, 0.52, 0.74, 0.19).filter(([, z]) => z > -0.25)) add(pineTree(rng.pick(mood.trees.pine), 2), WHITE, x, Y0, z, 0.62 + rng.next() * 0.22, undefined, undefined, rng.next() * 3);
      for (const [x, z] of spots(3, 0.5, 0.74)) add(decor('rock'), '#aaa5a6', x, Y0 + 0.024, z, 0.7 + rng.next() * 0.5, 0.65, 0.9, rng.next() * 3);
      if (season !== 'winter') flowers(spots(3, 0.46, 0.74), ['#ffffff', '#f3ecff'], 3);
      break;
    }
    case 'gold': {
      // La rivière contourne le jeton par la gauche ; à droite, le campement du chercheur d'or.
      add(decor('goldRiver'), WHITE, 0, Y0, 0);
      add(decor('barrow'), WHITE, 0.53, Y0, 0.2, 1.15, 1.15, 1.15, 2.6);
      for (const [x, z, s] of [[0.36, 0.42, 1.1], [0.44, 0.47, 0.8], [0.38, 0.52, 0.7], [-0.68, 0.12, 0.8], [-0.36, 0.6, 0.95], [-0.14, 0.36, 0.7], [0.05, 0.53, 0.75], [-0.44, 0.33, 0.6]]) add(decor('nugget'), WHITE, x, Y0 + 0.014, z, s, s, s, rng.next() * 3);
      for (const [x, z, s] of [[0.36, -0.56, 0.95], [0.54, -0.36, 0.8], [0.16, -0.66, 0.74], [0.67, -0.12, 0.62], [-0.62, -0.32, 0.66]]) tree(x, z, s);
      for (const [x, z, s] of [[-0.64, 0.24, 0.7], [0.3, 0.66, 0.6], [-0.16, 0.66, 0.6]]) add(decor('rock'), '#b0a69c', x, Y0 + 0.018, z, s, s * 0.8, s, rng.next() * 3);
      tufts([[0.62, 0.02], [0.5, -0.12], [0.02, 0.68], [-0.7, -0.08], [0.46, -0.24]], mood.trees.leaf[0]);
      flowers([[0.42, -0.2], [0.58, -0.02], [-0.5, 0.52], [0.44, 0.06]], ['#fff6dc', '#f7d35e'], 2);
      break;
    }
    case 'desert': {
      if (opts.modern) {
        add(oldPlant(), WHITE, 0, Y0, 0);
        tufts(spots(9, 0.45, 0.76), '#b7bf6c');
        break;
      }
      if (kingdom) {
        // La lice : les chevaliers s'y entraînent, sur un sol battu.
        scene('camp', 0.02, -0.44, 1.35, 0);
        mark((b) => {
          b.soft(0, -0.36, 0.5, tinted(mood.ground.desert.top, 0.07), 0.75, 0.6);
          b.path([[-0.1, -0.24], [-0.5, 0.06], [-0.44, 0.44], [-0.06, 0.84]], 0.08, tinted(mood.ground.desert.top, 0.09));
        });
        for (const [x, z, s] of [[-0.68, -0.1, 0.72], [0.66, 0.1, 0.74], [0.5, 0.5, 0.62]]) tree(x, z, s);
        for (const [x, z] of [[-0.52, 0.42], [0.6, -0.12]]) add(decor('stump'), WHITE, x, Y0, z);
        for (const [x, z] of spots(3, 0.5, 0.74)) add(decor('rock'), '#aaa5a6', x, Y0 + 0.02, z, 0.6, 0.55, 0.7, rng.next() * 3);
        if (season !== 'winter') tufts(spots(5, 0.48, 0.76), mood.trees.leaf[0]);
        break;
      }
      if (season === 'winter') {
        // La place du village sous la neige : une mare gelée et le grand sapin.
        add(POND, '#ffffff', -0.02, Y0 - 0.001, 0.13, 0.42, 1, 0.3);
        add(POND, '#cfe6f0', -0.02, Y0 + 0.004, 0.13, 0.385, 1, 0.268);
        mark((b) => b.path([[0.34, -0.36], [0.56, -0.1], [0.6, 0.24], [0.44, 0.56]], 0.08, '#e9e2dc'));
        add(decor('festiveTree'), WHITE, 0.3, Y0, -0.46, 1.02);
        for (const [x, z, s] of [[-0.2, -0.62, 0.9], [-0.5, -0.46, 1.05], [0.64, -0.26, 0.74], [-0.68, -0.1, 0.72]]) tree(x, z, s, 0);
        add(decor('snowman'), WHITE, -0.42, Y0, -0.2, 1.2, 1.2, 1.2, 0.35);
        add(decor('campfire'), WHITE, 0.56, Y0, 0.16, 1.25);
        for (const [x, z] of [[0.68, 0.06], [0.54, 0.32]]) add(decor('stump'), WHITE, x, Y0, z);
        break;
      }
      if (isles) {
        // Une plage sans rien à récolter : parasol, hamac et feu pour ce soir.
        const [px, pz] = [-0.34, -0.48];
        add(palmTree(1), WHITE, px - 0.2, Y0, pz, 1.15, 1.15, 1.15, 2.9);
        add(palmTree(2), WHITE, px + 0.2, Y0, pz - 0.02, 1.2, 1.2, 1.2, 0.2);
        add(decor('hammock'), WHITE, px, Y0, pz);
        add(palmTree(3), WHITE, 0.62, Y0, -0.2, 0.95, 0.95, 0.95, 1.2);
        add(decor('parasol'), WHITE, 0.4, Y0, -0.38, 1.25, 1.25, 1.25, 0.5);
        add(decor('campfire'), WHITE, -0.36, Y0, 0.4, 1.1);
        for (const [x, z] of [[-0.52, 0.36], [-0.32, 0.56]]) add(decor('stump'), WHITE, x, Y0, z);
        mark((b) => {
          b.dab(0.44, -0.25, 0.11, 0.05, 0.2, '#fff3dc', 0.95);
          for (const k of [-0.06, 0, 0.06]) b.dab(0.44 + k, -0.25 + k * 0.2, 0.012, 0.048, 0.2, '#f0a878', 0.95);
        });
        for (const [x, z] of spots(5, 0.45, 0.76)) add(decor('rock'), '#e9d5b5', x, Y0 + 0.012, z, 0.4 + rng.next() * 0.3, 0.35, 0.45, rng.next() * 3);
        tufts(spots(5, 0.5, 0.76), '#a9c46a');
        break;
      }
      // Une lande sèche où l'on a planté la tente : feu, souches et lampions.
      add(decor('tent'), WHITE, -0.34, Y0, -0.46, 1.5, 1.5, 1.5, 0.35);
      add(decor('campfire'), WHITE, 0.16, Y0, -0.42, 1.35);
      (parent.userData.flues ??= []).push(new THREE.Vector3(0.16, Y0 + 0.1, -0.42));
      for (const [x, z] of [[0.33, -0.44], [0.24, -0.58], [0.04, -0.58]]) add(decor('stump'), WHITE, x, Y0, z);
      add(decor('lampions'), WHITE, 0.52, Y0, -0.18, 1.05, 1.05, 1.05, -0.9);
      add(leafTree('#c2b457'), WHITE, -0.63, Y0, -0.18, 1);
      mark((b) => {
        b.soft(0, 0.02, 0.5, tinted(mood.ground.desert.top, 0.07), 0.7, 0.8);
        b.path([[0.12, -0.34], [0.5, 0.02], [0.4, 0.44], [0.05, 0.84]], 0.08, tinted(mood.ground.desert.top, 0.09));
        for (const [x, z, r] of [[-0.6, -0.1, 0.2], [0.5, 0.5, 0.16], [-0.5, 0.5, 0.18]]) b.soft(x, z, r, '#b9b766', 0.55, 0.7);
      });
      for (const [x, z, s] of [[-0.62, 0.16, 1.1], [-0.52, 0.3, 0.7], [0.64, 0.24, 0.9], [-0.14, 0.7, 0.8]]) add(decor('rock'), '#c8ab92', x, Y0 + 0.028 * s, z, s, s * 0.75, s, x * 20);
      tufts(spots(6, 0.5, 0.76), '#c3be6c');
      flowers(spots(2, 0.5, 0.74), ['#fff1d8', '#ffc98a'], 3);
      break;
    }
  }
}
