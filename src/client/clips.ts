// Écrit par scripts/sons.mjs : où commence chaque bruitage dans sounds/effects.m4a, et sa durée, en secondes.

/** L'adresse change avec le fichier : les repères ci-dessous ne valent que pour lui. */
export const EFFECTS = '/sounds/effects.m4a?v=d41cfb43';

export const CLIPS = {
  dice1: [0.05, 0.565],
  dice2: [0.705, 0.395],
  dice3: [1.19, 0.53],
  slide1: [1.81, 0.15],
  slide2: [2.05, 0.59],
  slide3: [2.73, 0.505],
  place1: [3.325, 0.23],
  place2: [3.645, 0.28],
  fan: [4.015, 0.74],
  coins1: [4.845, 0.765],
  coins2: [5.7, 0.36],
  chop: [6.15, 0.23],
  thud1: [6.47, 0.225],
  thud2: [6.785, 0.24],
  thud3: [7.115, 0.225],
  door: [7.43, 0.505],
  cloth: [8.025, 0.55],
  creak1: [8.665, 0.485],
  creak2: [9.24, 0.765],
  leather: [10.095, 0.3],
  hoof1: [10.485, 0.24],
  hoof2: [10.815, 0.275],
  blade: [11.18, 0.41],
  click: [11.68, 0.415],
  latch: [12.185, 0.19],
  hit: [12.465, 0.37],
  boom: [12.925, 1.275],
  crunch: [14.29, 0.81],
  thruster: [15.19, 1.66],
} as const satisfies Record<string, readonly [at: number, length: number]>;

export type Clip = keyof typeof CLIPS;
