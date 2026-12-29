// Les pions, modelés ici : chevaliers, marchand, rôdeur, remparts et métropoles.
// Tous regardent vers les z positifs, face au joueur.

import * as THREE from 'three';
import { Rng } from '../../shared/board';
import type { Track } from '../../shared/types';
import { TRACK_COLOR } from '../../shared/types';
import { fade, puff, turned } from './decor3d';
import { box, Kit, lightness, modelMesh, shade } from './pieces3d';

const TIMBER = '#6b4630';
const STONE = '#bdb3a1';
const SKIN = '#ecc7a0';
const GLOW = '#ffdf8a';

const cylinder = (top: number, bottom: number, h: number, seg = 12) => new THREE.CylinderGeometry(top, bottom, h, seg);
const limb = (r: number, len: number) => new THREE.CapsuleGeometry(r, len, 3, 8);
const ball = (r: number) => new THREE.SphereGeometry(r, 14, 10);

/** Teinte qui accompagne la couleur du joueur : plus sombre, ou sable quand il est blanc. */
const second = (color: string) => (lightness(color) > 0.6 ? new THREE.Color('#c9ab78') : shade(color, 0.6));

/**
 * Chevalier. Actif : acier et or, épée levée. Inactif : métal terne, épée plantée devant lui.
 * Le grade se lit aussi à la tenue : épaulières au rang 2, plumet haut et couronne au rang 3.
 */
function knight(color: string, level: number, active: boolean) {
  const k = new Kit();
  const metal = active ? '#f2c14e' : '#92949a';
  const steel = active ? '#dfe3e8' : '#a4a6ab';
  const dark = second(color);
  k.add(turned([[0.15, 0], [0.155, 0.018], [0.14, 0.036], [0, 0.036]], 20), lightness(color) > 0.6 ? color : dark);
  // Jambes, tunique évasée, ceinture.
  for (const x of [-0.034, 0.034]) k.add(limb(0.024, 0.03), steel, x, 0.066, 0.01);
  k.add(turned([[0.092, 0.08], [0.088, 0.11], [0.068, 0.17], [0.074, 0.215], [0.05, 0.25], [0, 0.258]], 16), fade(shade(color, 0.86), color, 0.08, 0.2));
  k.add(new THREE.TorusGeometry(0.071, 0.009, 6, 18), TIMBER, 0, 0.158, 0, Math.PI / 2);
  k.add(box(0.026, 0.02, 0.012, 0.004), metal, 0, 0.158, 0.076);
  // Cape dans le dos.
  k.add(turned([[0.105, 0.05], [0.092, 0.14], [0.06, 0.238], [0, 0.25]], 14), lightness(color) > 0.6 ? '#eadfca' : dark, 0, 0, -0.022);
  // Heaume : dôme, fente, arête et cimier.
  k.add(ball(0.066), steel, 0, 0.298, 0);
  k.add(turned([[0.066, 0], [0.07, 0.012], [0.066, 0.05], [0, 0.05]], 16), steel, 0, 0.25, 0);
  k.add(box(0.084, 0.015, 0.03, 0.005), '#2b2320', 0, 0.3, 0.052);
  k.add(box(0.013, 0.07, 0.02, 0.005), metal, 0, 0.296, 0.063);
  const plume = level === 3 ? 1.3 : level === 2 ? 1.05 : 0.8;
  for (const [y, z, r] of [[0.366, 0.012, 0.02], [0.382, -0.018, 0.026], [0.368, -0.052, 0.024], [0.336, -0.076, 0.018]]) k.add(ball(r * plume), color, 0, y + (plume - 1) * 0.02, z);
  if (level === 3) {
    k.add(new THREE.TorusGeometry(0.066, 0.009, 6, 18), metal, 0, 0.33, 0, Math.PI / 2);
    for (let i = 0; i < 7; i++) k.add(new THREE.ConeGeometry(0.011, 0.03, 5), metal, Math.sin((i / 7) * 6.283) * 0.066, 0.35, Math.cos((i / 7) * 6.283) * 0.066);
  }
  // Bras, et épaulières à partir du rang 2.
  for (const s of [-1, 1]) {
    k.add(limb(0.021, 0.055), steel, s * 0.088, 0.19, 0.022, -0.55, 0, s * 0.35);
    if (level >= 2) k.add(ball(0.034), metal, s * 0.078, 0.226, 0);
  }
  // Écu à la croix, tenu à gauche.
  const crest = new THREE.Shape();
  crest.moveTo(-0.052, 0.055);
  crest.quadraticCurveTo(0, 0.066, 0.052, 0.055);
  crest.quadraticCurveTo(0.054, -0.028, 0, -0.07);
  crest.quadraticCurveTo(-0.054, -0.028, -0.052, 0.055);
  const plate = (scale: number, depth: number) => new THREE.ExtrudeGeometry(crest, { depth, bevelEnabled: false, curveSegments: 5 }).scale(scale, scale, 1);
  k.add(plate(1.12, 0.012), metal, -0.1, 0.165, 0.07, 0, -0.35);
  k.add(plate(0.92, 0.018), lightness(color) > 0.6 ? '#c9ab78' : '#fff3d9', -0.1, 0.165, 0.07, 0, -0.35);
  k.add(new THREE.BoxGeometry(0.02, 0.1, 0.004), color, -0.107, 0.165, 0.09, 0, -0.35);
  k.add(new THREE.BoxGeometry(0.08, 0.02, 0.004), color, -0.107, 0.178, 0.09, 0, -0.35);
  // Épée.
  const blade = 0.13 + level * 0.022;
  const sword = new Kit()
    .add(new THREE.BoxGeometry(0.02, blade, 0.008), active ? '#f4f6f8' : '#a4a6ab', 0, blade / 2 + 0.012, 0)
    .add(new THREE.ConeGeometry(0.0142, 0.024, 4).rotateY(Math.PI / 4).scale(1, 1, 0.45), active ? '#f4f6f8' : '#a4a6ab', 0, blade + 0.023, 0)
    .add(box(0.062, 0.013, 0.016, 0.004), metal, 0, 0.008, 0)
    .add(limb(0.0075, 0.03), TIMBER, 0, -0.018, 0)
    .add(ball(0.011), metal, 0, -0.044, 0)
    .merge();
  k.include(active ? sword.rotateX(0.25).rotateZ(-0.35).translate(0.118, 0.2, 0.075) : sword.rotateX(Math.PI).translate(0.112, blade + 0.07, 0.085));
  return k.merge(0, 0, 0, 0.12);
}

/** Marchand : robe à la couleur du joueur, barbe, large chapeau, balluchon et caisse. */
function merchant(color: string) {
  const k = new Kit();
  const dark = second(color);
  k.add(turned([[0.13, 0], [0.126, 0.03], [0.1, 0.12], [0.092, 0.17], [0.07, 0.23], [0, 0.25]], 18), fade(shade(color, 0.8), color, 0, 0.16));
  k.add(new THREE.TorusGeometry(0.099, 0.01, 6, 20), '#e2b23c', 0, 0.128, 0, Math.PI / 2);
  k.add(turned([[0.076, 0.2], [0.08, 0.222], [0.05, 0.25], [0, 0.25]], 16), dark);
  k.add(ball(0.06), SKIN, 0, 0.285, 0.006);
  k.add(puff(0.044, 5, 1), '#f3ead8', 0, 0.252, 0.044);
  k.add(ball(0.012), '#dda67c', 0, 0.287, 0.068);
  for (const x of [-0.022, 0.022]) k.add(ball(0.0065), '#33281f', x, 0.304, 0.06);
  // Chapeau à large bord, avec sa plume.
  k.add(turned([[0.075, 0.004], [0.118, 0], [0.12, 0.01], [0.062, 0.022], [0.054, 0.066], [0.03, 0.078], [0, 0.08]], 18), '#e2b23c', 0, 0.322, 0, -0.14);
  k.add(new THREE.TorusGeometry(0.06, 0.008, 6, 18), dark, 0, 0.348, -0.003, Math.PI / 2 - 0.14);
  k.add(limb(0.011, 0.07), '#fff3d9', 0.062, 0.396, -0.03, -0.5, 0, -0.5);
  for (const s of [-1, 1]) {
    k.add(limb(0.025, 0.06), color, s * 0.092, 0.172, 0.036, -0.8, 0, s * 0.3);
    k.add(ball(0.02), SKIN, s * 0.084, 0.14, 0.084);
  }
  // Marchandises à ses pieds, bourse à la main.
  k.add(box(0.095, 0.075, 0.08, 0.008), '#b98a5e', 0.158, 0.038, 0.03, 0, -0.3);
  k.add(new THREE.BoxGeometry(0.1, 0.012, 0.085), TIMBER, 0.158, 0.05, 0.03, 0, -0.3);
  k.add(turned([[0.04, 0], [0.056, 0.026], [0.044, 0.064], [0.014, 0.078], [0.024, 0.094], [0, 0.094]], 12), '#d9b98a', -0.155, 0, 0.045);
  k.add(new THREE.TorusGeometry(0.016, 0.005, 5, 12), TIMBER, -0.155, 0.078, 0.045, Math.PI / 2);
  k.add(puff(0.024, 9, 1), '#a0673a', 0.084, 0.118, 0.092);
  return k.merge();
}

/** Le rôdeur de la brume : manteau à plis, capuche creuse, yeux pâles et lanterne. */
function prowler() {
  const k = new Kit();
  const [low, high] = ['#1f1929', '#463a57'];
  const folds = (n: number, amount: number) => (a: number, t: number): [number, number] => [1 + Math.cos(a * n) * amount * (1 - t), 0];
  k.add(turned([[0.158, 0], [0.144, 0.05], [0.112, 0.16], [0.09, 0.25], [0.05, 0.31], [0, 0.32]], 28, folds(7, 0.1)), fade(low, high, 0, 0.3));
  k.add(turned([[0.108, 0.215], [0.1, 0.25], [0.06, 0.315], [0, 0.32]], 20, folds(5, 0.06)), fade('#33293f', '#574869', 0.21, 0.31));
  // Capuche : pointe rabattue en arrière, visage dans l'ombre.
  k.add(turned([[0.05, 0], [0.084, 0.03], [0.088, 0.066], [0.062, 0.12], [0.022, 0.165], [0, 0.178]], 18), fade('#3a2f49', '#5d4e72', 0, 0.16), 0, 0.29, 0, -0.16);
  k.add(ball(0.06).scale(0.95, 1.06, 0.7), '#120e18', 0, 0.35, 0.05);
  k.add(new THREE.TorusGeometry(0.06, 0.012, 7, 20).scale(1, 1.1, 1), '#6a5a80', 0, 0.35, 0.076, -0.1);
  for (const x of [-0.021, 0.021]) k.add(ball(0.0115), '#fff2a6', x, 0.354, 0.09);
  // Bâton et lanterne.
  k.add(limb(0.026, 0.06), '#3a2f49', 0.112, 0.225, 0.045, -0.7, 0, 0.7);
  k.add(cylinder(0.0085, 0.011, 0.44, 7), '#5b4130', 0.158, 0.22, 0.075);
  k.add(new THREE.TorusGeometry(0.03, 0.0075, 6, 12, Math.PI), '#5b4130', 0.128, 0.44, 0.075);
  k.glow(cylinder(0.02, 0.02, 0.036, 8), GLOW, 0.098, 0.39, 0.075);
  k.add(new THREE.ConeGeometry(0.029, 0.022, 8), '#2b2320', 0.098, 0.419, 0.075);
  k.add(cylinder(0.025, 0.025, 0.008, 8), '#2b2320', 0.098, 0.369, 0.075);
  return k.merge();
}

/** Remparts : quatre courtines crénelées, tours rondes, porte devant, fanions du joueur. */
function rampart(color: string) {
  const k = new Kit();
  const r = 0.24;
  // Autour d'une ville blanche, une pierre plus sombre : la neige et les toits s'en détachent.
  const stone = (c: string) => shade(c, lightness(color) > 0.6 ? 0.5 : 1);
  const wall = fade(stone('#a0968a'), stone('#c9c0ae'), 0, 0.13);
  for (let side = 0; side < 4; side++) {
    const a = (side * Math.PI) / 2;
    const at = (u: number, y: number, out: number): [number, number, number] => [Math.cos(a) * u + Math.sin(a) * (r + out), y, -Math.sin(a) * u + Math.cos(a) * (r + out)];
    k.add(new THREE.BoxGeometry(r * 2, 0.11, 0.05), (_x, y) => stone(y > 0 ? '#c9c0ae' : '#a0968a'), ...at(0, 0.055, 0), 0, a);
    for (let i = -2; i <= 2; i++) k.add(new THREE.BoxGeometry(0.046, 0.034, 0.05), stone('#cfc6b4'), ...at(i * 0.082, 0.126, 0), 0, a);
    for (const [u, y] of side === 0 ? [[-0.13, 0.07], [0.14, 0.04]] : [[-0.1, 0.07], [0.03, 0.035], [0.13, 0.075]]) k.add(new THREE.BoxGeometry(0.05, 0.022, 0.006), stone('#958b7e'), ...at(u, y, 0.026), 0, a);
  }
  // Porte de bois sous son arc.
  k.add(box(0.12, 0.13, 0.07, 0.008), stone(STONE), 0, 0.065, r);
  k.add(new THREE.BoxGeometry(0.066, 0.06, 0.012), TIMBER, 0, 0.034, r + 0.034);
  k.add(cylinder(0.033, 0.033, 0.012, 14), TIMBER, 0, 0.064, r + 0.034, Math.PI / 2);
  for (const x of [-1, 1])
    for (const z of [-1, 1]) {
      k.add(turned([[0.07, 0], [0.062, 0.03], [0.055, 0.14], [0.068, 0.155], [0.068, 0.178], [0, 0.178]], 14), wall, x * r, 0, z * r);
      for (let i = 0; i < 5; i++) k.add(new THREE.BoxGeometry(0.026, 0.026, 0.02), stone('#cfc6b4'), x * r + Math.sin(i * 1.2566) * 0.056, 0.19, z * r + Math.cos(i * 1.2566) * 0.056, 0, i * 1.2566);
      if (z < 0) continue;
      k.add(cylinder(0.004, 0.004, 0.13, 5), TIMBER, x * r, 0.24, z * r);
      const flag = new THREE.Shape([new THREE.Vector2(0, 0.022), new THREE.Vector2(0.07, 0), new THREE.Vector2(0, -0.022)]);
      k.add(new THREE.ExtrudeGeometry(flag, { depth: 0.005, bevelEnabled: false }), color, x * r, 0.28, z * r);
    }
  return k.merge();
}

/** Tour de métropole, différente pour chaque voie : observatoire, halle à dôme doré, donjon. */
function landmark(track: Track) {
  const k = new Kit();
  const roof = TRACK_COLOR[track];
  const trim = shade(roof, 0.7);
  const cream = fade('#e6d6b8', '#fbf1dd', 0, 0.5);
  const windows = (r: number, ys: number[]) => {
    for (const y of ys)
      for (const a of [-0.75, 0, 0.75]) {
        k.add(box(0.032, 0.06, 0.014, 0.004), TIMBER, Math.sin(a) * r, y, Math.cos(a) * r, 0, a);
        k.glow(box(0.02, 0.044, 0.018, 0.004), GLOW, Math.sin(a) * r, y, Math.cos(a) * r, 0, a);
      }
  };
  k.add(turned([[0.115, 0], [0.11, 0.05], [0.095, 0.065], [0, 0.065]], 18), STONE);
  if (track === 'politics') {
    // Donjon carré à échauguettes et toit d'ardoise.
    k.add(box(0.17, 0.56, 0.17, 0.012), cream, 0, 0.32, 0);
    k.add(box(0.21, 0.05, 0.21, 0.01), STONE, 0, 0.6, 0);
    for (const x of [-0.09, 0.09]) for (const z of [-0.09, 0.09]) {
      k.add(turned([[0.012, -0.06], [0.036, 0], [0.036, 0.09], [0, 0.09]], 12), STONE, x, 0.58, z);
      k.add(turned([[0.046, 0], [0.026, 0.045], [0.006, 0.1], [0, 0.105]], 12), roof, x, 0.665, z);
    }
    k.add(turned([[0.125, 0], [0.085, 0.07], [0.04, 0.17], [0.008, 0.25], [0, 0.255]], 4), roof, 0, 0.625, 0, 0, Math.PI / 4);
    for (const y of [0.24, 0.44]) for (const x of [-0.04, 0.04]) {
      k.add(box(0.034, 0.066, 0.014, 0.004), TIMBER, x, y, 0.086);
      k.glow(box(0.022, 0.05, 0.018, 0.004), GLOW, x, y, 0.086);
    }
    k.add(new THREE.BoxGeometry(0.075, 0.17, 0.008), roof, 0, 0.34, 0.09);
  } else {
    k.add(turned([[0.094, 0.06], [0.082, 0.3], [0.08, 0.52], [0, 0.52]], 20), cream);
    windows(0.083, [0.22, 0.4]);
    k.add(turned([[0.08, 0], [0.112, 0.022], [0.112, 0.045], [0, 0.045]], 20), trim, 0, 0.51, 0);
    if (track === 'trade') {
      // Colonnade et dôme doré en bulbe.
      for (let i = 0; i < 8; i++) k.add(cylinder(0.011, 0.011, 0.1, 7), '#fbf1dd', Math.sin((i / 8) * 6.283) * 0.082, 0.605, Math.cos((i / 8) * 6.283) * 0.082);
      k.glow(cylinder(0.05, 0.05, 0.1, 12), GLOW, 0, 0.605, 0);
      k.add(cylinder(0.104, 0.104, 0.02, 20), trim, 0, 0.663, 0);
      k.add(turned([[0.086, 0], [0.108, 0.04], [0.098, 0.09], [0.054, 0.14], [0.018, 0.18], [0, 0.22]], 20), (x, _y, z) => shade(roof, Math.floor(((Math.atan2(x, z) + Math.PI) / 6.284) * 12) % 2 ? 1 : 0.86), 0, 0.67, 0);
      k.add(ball(0.017), '#fff3c9', 0, 0.9, 0);
    } else {
      // Coupole d'observatoire et sa lunette.
      k.add(cylinder(0.09, 0.09, 0.05, 20), '#fbf1dd', 0, 0.575, 0);
      k.add(new THREE.SphereGeometry(0.102, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), (_x, y) => shade(roof, y > 0.055 ? 1 : 0.88), 0, 0.6, 0);
      k.add(box(0.036, 0.09, 0.07, 0.01), '#2f3b38', 0.03, 0.66, 0.062, -0.75, 0.45);
      k.add(cylinder(0.023, 0.018, 0.17, 12), '#c98a3a', 0.055, 0.71, 0.1, 0.85, 0, -0.35);
      k.add(cylinder(0.029, 0.029, 0.02, 12), '#8a5a2a', 0.083, 0.764, 0.161, 0.85, 0, -0.35);
      k.add(cylinder(0.012, 0.02, 0.05, 10), trim, 0, 0.715, 0);
    }
  }
  return k.merge();
}

/**
 * Nappe de brume sur une terre inconnue : une seule surface moutonnée, claire aux crêtes, lilas dans les creux.
 * Elle déborde de la case pour se fondre avec ses voisines.
 */
function fogBank(variant: number) {
  const [rings, seg] = [22, 60];
  const rng = new Rng(70 + variant);
  const bumps = [[0, 0, 0.34, 0.26]];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + rng.next() * 0.6;
    bumps.push([Math.cos(a) * 0.52, Math.sin(a) * 0.52, 0.25 + rng.next() * 0.07, 0.15 + rng.next() * 0.09]);
    bumps.push([Math.cos(a + 0.5) * 0.8, Math.sin(a + 0.5) * 0.8, 0.19 + rng.next() * 0.05, 0.1 + rng.next() * 0.06]);
  }
  const height = (x: number, z: number) => {
    // Union adoucie de dômes ronds : des volutes lisibles, sans arête vive.
    let sum = 1;
    for (const [bx, bz, r, h] of bumps) {
      const d = ((x - bx) ** 2 + (z - bz) ** 2) / (r * r * 1.25);
      if (d < 1) sum += Math.exp(26 * h * Math.sqrt(1 - d)) - 1;
    }
    return Math.log(sum) / 26;
  };
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= rings; i++)
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      const t = i / rings;
      const edge = 0.97 + Math.sin(a * 6 + variant) * 0.045 + Math.sin(a * 11 + variant * 2) * 0.02;
      const r = Math.sin((t * Math.PI) / 2) * edge;
      const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
      const fall = t > 0.7 ? Math.pow((t - 0.7) / 0.3, 2) : 0;
      pos.push(x, 0.05 + height(x, z) * 1.25 * (1 - fall * 0.6) - fall * 0.24, z);
      if (i < rings) {
        const [p, q] = [i * seg + j, i * seg + ((j + 1) % seg)];
        idx.push(p, q, p + seg, q, q + seg, p + seg);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return new Kit().add(g, fade('#a3a6cc', '#fffaf2', -0.04, 0.27)).merge();
}

const cache = new Map<string, THREE.BufferGeometry>();
function model(key: string, build: () => THREE.BufferGeometry, piece = true) {
  let g = cache.get(key);
  if (!g) cache.set(key, (g = build()));
  return modelMesh(g, piece);
}

export const knightMesh = (color: string, level: number, active: boolean) => model(`knight${color}${level}${active}`, () => knight(color, level, active));
export const merchantMesh = (color: string) => model(`merchant${color}`, () => merchant(color));
export const prowlerMesh = () => model('prowler', prowler);
export const rampartMesh = (color: string) => model(`rampart${color}`, () => rampart(color));
export const landmarkMesh = (track: Track) => model(`landmark${track}`, () => landmark(track));
export const fogMesh = (id: number) => model(`fog${id % 3}`, () => fogBank(id % 3), false);
