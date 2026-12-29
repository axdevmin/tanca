// Les saisons de Tanca. Lumière, eau, sable, sols, arbres et ce qui flotte dans l'air sont réglés ici.
// La météo se choisit (ou se tire au sort) à la création ; sans choix, chaque mode garde la sienne.
// Sous une autre météo, il garde quand même son caractère : voir `Soul`.

import * as THREE from 'three';
import type { Season } from '../../shared/seasons';
import type { GameView, Terrain } from '../../shared/types';

/** Ce qui traverse l'air. */
export type Air = 'pollen' | 'petals' | 'leaves' | 'snow' | 'rain' | 'glints';
/** Ce qui se pose sur l'eau. */
export type Drift = 'none' | 'petals' | 'leaves' | 'rain' | 'ice' | 'reef';

export interface Ground {
  top: string;
  side: string;
}

export interface Mood {
  name: Season | 'night';
  sky: string;
  bounce: string;
  skyPower: number;
  sun: string;
  sunPower: number;
  sunAt: [number, number, number];
  sand: string;
  /** Eau : au bord, sur le haut-fond, plus loin, puis au large. */
  water: [string, string, string, string];
  foam: string;
  drift: Drift;
  /** Force des filets de lumière au fond de l'eau, de 0 à 1. */
  web: number;
  birds: string;
  clouds: string;
  /** Bords de l'image : teinte, force, puis lumière qui entre du côté du soleil. */
  veil: { shade: string; amount: number; leak: string; glow: number };
  air: Air;
  /** Une seconde chose dans l'air, plus légère. */
  also?: Air;
  /** Force des halos autour des fenêtres et des lanternes. */
  lamps: number;
  /** Neige posée sur tout ce qui regarde le ciel, de 0 à 1. */
  snow: number;
  /** Cadre et face des numéros. */
  token: { rim: string; edge: string; face: string };
  trees: { pine: string[]; leaf: string[]; share: number };
  /** Part des palmiers parmi les arbres. */
  palms: number;
  ground: Record<Terrain, Ground>;
}

const SEA: Ground = { top: '#2f97b8', side: '#2f97b8' };
const FOG: Ground = { top: '#e6e3dc', side: '#a19b96' };

/** Classique : matin d'été, campagne au bord de l'eau. */
const SUMMER: Mood = {
  name: 'summer',
  sky: '#dfeaff', bounce: '#d8b083', skyPower: 1.75,
  sun: '#ffe7bd', sunPower: 2.7, sunAt: [-8, 11, 5],
  sand: '#f3e0b4',
  water: ['#c3ecd9', '#74cfc2', '#43adb3', '#318fa0'],
  foam: '#fffdf3', drift: 'none', web: 0.5,
  birds: '#ffffff', clouds: '#ffffff',
  veil: { shade: '#1d4a5c', amount: 0.4, leak: '#ffdc9a', glow: 0.15 },
  air: 'pollen', lamps: 0.3, snow: 0,
  token: { rim: '#8a5f3e', edge: '#6e4a30', face: '#fdf3dc' },
  trees: { pine: ['#4d8a50', '#5b9853', '#417a4a'], leaf: ['#8fbc4c', '#a8c957', '#7bad48'], share: 0.55 },
  palms: 0,
  ground: {
    fields: { top: '#ecc260', side: '#a06b3c' },
    forest: { top: '#7bab54', side: '#7d5637' },
    pasture: { top: '#aace62', side: '#8d6039' },
    hills: { top: '#e09a68', side: '#9a5637' },
    mountains: { top: '#b9b8a6', side: '#77716c' },
    desert: { top: '#dcb98d', side: '#8f684c' },
    gold: { top: '#a3c75c', side: '#8d6039' },
    fog: FOG, sea: SEA,
  },
};

/** Cités et Remparts : première neige, cheminées allumées. */
const WINTER: Mood = {
  name: 'winter',
  sky: '#e4ecff', bounce: '#c4b7bd', skyPower: 2.0,
  sun: '#ffe9d2', sunPower: 2.3, sunAt: [-9, 10, 5],
  sand: '#e6e2dc',
  water: ['#d3e9ea', '#9cc6d0', '#6fa3b6', '#54869f'],
  foam: '#ffffff', drift: 'ice', web: 0.12,
  birds: '#f4f6fa', clouds: '#f6f8ff',
  veil: { shade: '#33496b', amount: 0.4, leak: '#ffe3cb', glow: 0.18 },
  air: 'snow', lamps: 0.75, snow: 0.62,
  token: { rim: '#6f5a50', edge: '#544239', face: '#fdf6e8' },
  trees: { pine: ['#4b7f66', '#587f62', '#3f7059'], leaf: ['#b98a55', '#a87b52', '#c49a62'], share: 0.82 },
  palms: 0,
  ground: {
    fields: { top: '#e3bd6c', side: '#8f6a4a' },
    forest: { top: '#7f9f76', side: '#6d5443' },
    pasture: { top: '#aec389', side: '#7b6048' },
    hills: { top: '#d0906d', side: '#87533f' },
    mountains: { top: '#aeb2bb', side: '#6d6d78' },
    desert: { top: '#c9b5a0', side: '#7c6656' },
    gold: { top: '#a9bf78', side: '#7b6048' },
    fog: FOG, sea: SEA,
  },
};

/** Archipel : lagon des tropiques, palmiers et récifs. */
const TROPICS: Mood = {
  name: 'tropics',
  sky: '#e2f4ff', bounce: '#e6c69a', skyPower: 1.85,
  sun: '#fff0cf', sunPower: 2.75, sunAt: [-6, 13, 5],
  sand: '#fbeccb',
  water: ['#d3f5dc', '#7fe0cd', '#37bcc2', '#2196b4'],
  foam: '#ffffff', drift: 'reef', web: 1,
  birds: '#fff4e6', clouds: '#ffffff',
  veil: { shade: '#0f5170', amount: 0.36, leak: '#fff0bd', glow: 0.16 },
  air: 'glints', lamps: 0.24, snow: 0,
  token: { rim: '#b07f4f', edge: '#8a5f39', face: '#fff6e0' },
  trees: { pine: ['#4c9a63', '#5aa65c', '#3f8c5b'], leaf: ['#93c64f', '#76b84f', '#b3cf56'], share: 0.4 },
  palms: 0.55,
  ground: {
    fields: { top: '#f2cb62', side: '#a87442' },
    forest: { top: '#6fb45a', side: '#81593a' },
    pasture: { top: '#a6d765', side: '#8f643b' },
    hills: { top: '#ea9c6e', side: '#a25c3c' },
    mountains: { top: '#b7b6ad', side: '#77736f' },
    desert: { top: '#e8c594', side: '#9a7150' },
    gold: { top: '#9ed15e', side: '#8f643b' },
    fog: FOG, sea: SEA,
  },
};

/** Hanami : aube de printemps, eau nacrée, pétales au fil du vent. */
const SPRING: Mood = {
  name: 'spring',
  sky: '#ffe6f1', bounce: '#cfa79f', skyPower: 1.95,
  sun: '#ffe2d0', sunPower: 2.45, sunAt: [-7, 11, 6],
  sand: '#f9e7dc',
  water: ['#f0e4e2', '#bfdcd8', '#8cc3c4', '#6fa9b4'],
  foam: '#fffafa', drift: 'petals', web: 0.16,
  birds: '#fff1f4', clouds: '#ffeef3',
  veil: { shade: '#5b4a78', amount: 0.36, leak: '#ffc9d3', glow: 0.24 },
  air: 'petals', lamps: 0.55, snow: 0,
  token: { rim: '#a8473a', edge: '#4a3330', face: '#fff7ea' },
  trees: { pine: ['#5b9168', '#6a9c67'], leaf: ['#f58fb0', '#f9a9c2', '#ee7aa2'], share: 0.5 },
  palms: 0,
  ground: {
    fields: { top: '#ccd87a', side: '#876a45' },
    forest: { top: '#93bd6b', side: '#74563f' },
    pasture: { top: '#b6d885', side: '#866646' },
    hills: { top: '#e3a27c', side: '#8f5840' },
    mountains: { top: '#b3b8bd', side: '#6d7079' },
    desert: { top: '#e6cbb0', side: '#8f6c5a' },
    gold: { top: '#b0d07c', side: '#866646' },
    fog: FOG, sea: SEA,
  },
};

/** Énergies : jour de pluie sur le Nord, vitrines et réverbères allumés. */
const RAIN: Mood = {
  name: 'rain',
  sky: '#e4eef6', bounce: '#a9b3a6', skyPower: 2.6,
  sun: '#fff1d6', sunPower: 2.1, sunAt: [-5, 12, 6],
  sand: '#d5cfc0',
  water: ['#cde4da', '#93c8c6', '#5fa3b0', '#467f98'],
  foam: '#f2f8f6', drift: 'rain', web: 0,
  birds: '#eef3f4', clouds: '#d9e2e8',
  veil: { shade: '#24404f', amount: 0.4, leak: '#e9efe6', glow: 0.2 },
  air: 'rain', lamps: 0.85, snow: 0,
  token: { rim: '#5d7078', edge: '#46565e', face: '#fbf6ea' },
  trees: { pine: ['#3f7a5a', '#4b8761', '#366d52'], leaf: ['#7fae6a', '#93b86c', '#d6a24f'], share: 0.7 },
  palms: 0,
  ground: {
    fields: { top: '#e3cb62', side: '#7f6749' },
    forest: { top: '#66a06b', side: '#655241' },
    pasture: { top: '#93c86f', side: '#735f47' },
    hills: { top: '#d68e6a', side: '#7d5444' },
    mountains: { top: '#a5b1bb', side: '#626a73' },
    desert: { top: '#c4b096', side: '#6e6052' },
    gold: { top: '#93bf74', side: '#735f47' },
    fog: FOG, sea: SEA,
  },
};

/** Grande traversée : automne doré, feuilles qui tournent, air tiède. */
const AUTUMN: Mood = {
  name: 'autumn',
  sky: '#ffeed8', bounce: '#d39a68', skyPower: 1.7,
  sun: '#ffd79c', sunPower: 2.85, sunAt: [-10, 9.5, 5],
  sand: '#f0d09a',
  water: ['#e4ede0', '#93cbd0', '#4c9cb6', '#37799c'],
  foam: '#fff8e4', drift: 'leaves', web: 0.3,
  birds: '#a87f5c', clouds: '#fff3de',
  veil: { shade: '#432c42', amount: 0.42, leak: '#ffc27a', glow: 0.22 },
  air: 'leaves', lamps: 0.34, snow: 0,
  token: { rim: '#9a5f34', edge: '#6e4022', face: '#fdf0d2' },
  trees: { pine: ['#6d8a4a', '#7c944c', '#5e7d48'], leaf: ['#f0a52c', '#e8842a', '#f3c04a', '#d8622c'], share: 0.3 },
  palms: 0,
  ground: {
    fields: { top: '#ecc058', side: '#9c6635' },
    forest: { top: '#b0a052', side: '#7a5134' },
    pasture: { top: '#cfc866', side: '#8f6836' },
    hills: { top: '#dc8656', side: '#8b482f' },
    mountains: { top: '#c0b09c', side: '#786b63' },
    desert: { top: '#e6c28c', side: '#96694a' },
    gold: { top: '#c6c161', side: '#8f6836' },
    fog: { top: '#f0e4cf', side: '#b59d80' }, sea: SEA,
  },
};

/** Constellations : nuit douce. Le ciel a ses propres réglages (`space3d.ts`). */
const NIGHT: Mood = {
  ...SUMMER,
  name: 'night',
  lamps: 0.3,
  sky: '#e6e4ff', bounce: '#8f79cf', skyPower: 1.7,
  sun: '#ffe6cf', sunPower: 2.4,
  veil: { shade: '#120d33', amount: 0.55, leak: '#8f7bff', glow: 0.1 },
  token: { rim: '#6a5aa0', edge: '#443a72', face: '#fbf6ff' },
};

const MOODS: Record<Season, Mood> = { summer: SUMMER, winter: WINTER, tropics: TROPICS, spring: SPRING, rain: RAIN, autumn: AUTUMN };

/**
 * Ce qu'un plateau garde de son ambiance d'origine quand la météo change. Chaque part va de 0 (la météo seule)
 * à 1 (comme à l'origine) ; le cadre des numéros, lui, ne change jamais.
 */
interface Soul {
  home: Mood;
  sand: number;
  water: number;
  /** Lumière, oiseaux et nuages. */
  light: number;
  ground: number;
  /** Terrains plus fidèles que les autres. */
  own?: Partial<Record<Terrain, number>>;
  /** Arbres mêlés à ceux de la saison. */
  leaf?: string[];
  /** Part de palmiers hors des tropiques. */
  palms?: number;
  /** Ce qui vole et flotte par tous les temps. */
  petals?: boolean;
}

/** Hanami : pétales, sable rosé, eau nacrée, rizières vertes. */
const HANAMI: Soul = { home: SPRING, sand: 0.62, water: 0.5, light: 0.5, ground: 0.4, own: { fields: 0.85 }, petals: true };
/** Énergies : quais gris, vitrines et réverbères allumés. */
const ENERGY: Soul = { home: RAIN, sand: 0.5, water: 0.15, light: 0, ground: 0.2 };
/** Grande traversée : plaines d'ocre, peupliers dorés. */
const CROSSING: Soul = { home: AUTUMN, sand: 0.6, water: 0.1, light: 0.35, ground: 0.3, own: { fields: 0.7, hills: 0.7, desert: 0.7 }, leaf: ['#f0a52c', '#f3c04a'] };
/** Archipel : hauts-fonds de lagon, quelques palmiers. */
const ISLES: Soul = { home: TROPICS, sand: 0.4, water: 0.4, light: 0, ground: 0.15, palms: 0.28 };
/** Cités et Remparts : foyers allumés. */
const REALM: Soul = { home: WINTER, sand: 0, water: 0, light: 0, ground: 0 };

const mixed = (a: string, b: string, k: number) => (k ? `#${new THREE.Color(a).lerp(new THREE.Color(b), k).getHexString()}` : a);
/** Le large suit la météo, le bord garde davantage de sa couleur d'origine. */
const DEPTHS = [1, 0.8, 0.5, 0.3];

function wear(m: Mood, soul: Soul): Mood {
  const { home } = soul;
  const lit = (k: 'sky' | 'bounce' | 'birds' | 'clouds', part = 1) => mixed(m[k], home[k], soul.light * part);
  const ground = Object.fromEntries(
    (Object.keys(m.ground) as Terrain[]).map((t) => {
      const k = soul.own?.[t] ?? soul.ground;
      return [t, { top: mixed(m.ground[t].top, home.ground[t].top, k), side: mixed(m.ground[t].side, home.ground[t].side, k) }];
    }),
  ) as Mood['ground'];
  const calm = m.air === 'pollen' || m.air === 'glints';
  return {
    ...m,
    sky: lit('sky', 0.6), bounce: lit('bounce', 0.6), birds: lit('birds'), clouds: lit('clouds'),
    sand: mixed(m.sand, home.sand, soul.sand),
    water: m.water.map((c, i) => mixed(c, home.water[i], soul.water * DEPTHS[i])) as Mood['water'],
    veil: { ...m.veil, leak: mixed(m.veil.leak, home.veil.leak, soul.light) },
    lamps: Math.max(m.lamps, home.lamps * 0.85),
    token: home.token,
    trees: { ...m.trees, leaf: [...m.trees.leaf, ...(soul.leaf ?? [])] },
    // Un palmier sous la neige n'a pas l'air d'aller bien.
    palms: m.snow ? 0 : Math.max(m.palms, soul.palms ?? 0),
    ground,
    // Les pétales prennent la place du pollen, ou se mêlent à la neige, à la pluie et aux feuilles.
    ...(soul.petals && { air: calm ? 'petals' : m.air, also: calm ? undefined : 'petals', drift: m.drift === 'none' ? 'petals' : m.drift }),
  };
}

const soulOf = (v: Pick<GameView, 'hanami' | 'energy' | 'crossing' | 'ck' | 'config'>) =>
  v.hanami ? HANAMI : v.energy ? ENERGY : v.crossing ? CROSSING : v.ck ? REALM : v.config?.scenario ? ISLES : null;

/** Ambiances déjà composées : la même partie retrouve toujours le même objet. */
const worn = new Map<Soul, Partial<Record<Season, Mood>>>();

/** La météo de la partie, teintée par le caractère du plateau ; sans météo choisie, celle du mode. */
export function moodOf(v: Pick<GameView, 'space' | 'hanami' | 'energy' | 'crossing' | 'ck' | 'config'>): Mood {
  if (v.space) return NIGHT;
  const soul = soulOf(v);
  const season = v.config?.season;
  if (!soul) return season ? MOODS[season] : SUMMER;
  if (!season || season === soul.home.name) return soul.home;
  let list = worn.get(soul);
  if (!list) worn.set(soul, (list = {}));
  return (list[season] ??= wear(MOODS[season], soul));
}
export const waterOf = (m: Mood) => m.water.map((c) => new THREE.Vector3(...new THREE.Color(c).toArray()));
export { NIGHT, SUMMER };
