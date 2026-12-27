// L'atmosphère de chaque mode : lumière, eau, sable et teintes du sol. On doit savoir où l'on joue d'un coup d'œil.

import * as THREE from 'three';
import type { GameView, Terrain } from '../../shared/types';

export interface Mood {
  sky: string;
  bounce: string;
  skyPower: number;
  sun: string;
  sunPower: number;
  sunAt: [number, number, number];
  sand: string;
  /** Eau : au bord, au milieu, et les deux tons du large (couleurs linéaires). */
  water: [number, number, number][];
  far: string;
  birds: string;
  tints?: Partial<Record<Terrain, { top: string; side: string }>>;
}

/** Plein été sur un lagon. */
const SUMMER: Mood = {
  sky: '#e9f6ff', bounce: '#b99a72', skyPower: 1.7,
  sun: '#fff0d2', sunPower: 2.75, sunAt: [-8, 12, 5],
  sand: '#f2dfae',
  water: [[0.24, 0.8, 0.69], [0.025, 0.43, 0.5], [0.01, 0.205, 0.3], [0.016, 0.275, 0.365]],
  far: '#5fb6c4', birds: '#ffffff',
};
/** Matin de printemps, eau de jade et lumière rosée. */
const SPRING: Mood = {
  sky: '#ffedf5', bounce: '#c79f92', skyPower: 1.8,
  sun: '#ffe6da', sunPower: 2.65, sunAt: [-7, 12, 6],
  sand: '#f8e6d6',
  water: [[0.5, 0.86, 0.74], [0.13, 0.55, 0.5], [0.05, 0.34, 0.38], [0.085, 0.41, 0.43]],
  far: '#8fc9c4', birds: '#fff1f4',
};
/** Mer du Nord : air vif, eau bleu ardoise, grève de galets. */
const NORTH: Mood = {
  sky: '#e3efff', bounce: '#93a08f', skyPower: 1.85,
  sun: '#fff9ee', sunPower: 2.6, sunAt: [-6, 12, 7],
  sand: '#d6d2c4',
  water: [[0.33, 0.63, 0.66], [0.07, 0.32, 0.45], [0.018, 0.135, 0.25], [0.03, 0.19, 0.32]],
  far: '#5d8fae', birds: '#ffffff',
  tints: {
    fields: { top: '#e3cf4a', side: '#7c6240' },
    forest: { top: '#4f8d5e', side: '#5c4b3a' },
    pasture: { top: '#86c069', side: '#6d5a3f' },
    hills: { top: '#cf8f6c', side: '#7a4f3c' },
    mountains: { top: '#9facb8', side: '#5d6570' },
    desert: { top: '#b8a792', side: '#6b5a4c' },
  },
};
/** Grand soleil sur les plaines, sable d'ocre, eau chaude. */
const FRONTIER: Mood = {
  sky: '#fff4df', bounce: '#c98f5c', skyPower: 1.6,
  sun: '#ffe4b2', sunPower: 2.95, sunAt: [-9, 11, 4],
  sand: '#eec585',
  water: [[0.45, 0.82, 0.58], [0.075, 0.47, 0.42], [0.014, 0.23, 0.25], [0.03, 0.31, 0.31]],
  far: '#6fb8a8', birds: '#a87f5c',
};

export const moodOf = (view: Pick<GameView, 'hanami' | 'energy' | 'crossing'>): Mood => (view.hanami ? SPRING : view.energy ? NORTH : view.crossing ? FRONTIER : SUMMER);
export const waterOf = (m: Mood) => m.water.map((c) => new THREE.Vector3(...c));
export { SUMMER };
