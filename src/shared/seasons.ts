// La météo d'une partie : une ambiance, sans effet sur les règles.

import type { ScenarioId } from './types';

export const SEASONS = ['summer', 'winter', 'tropics', 'spring', 'rain', 'autumn'] as const;
export type Season = (typeof SEASONS)[number];
/** Au hasard : tirée au départ, la même pour toute la table. */
export type SeasonChoice = Season | 'random';

export const SEASON_NAMES: Record<SeasonChoice, string> = {
  random: 'Aléatoire',
  summer: 'Soleil',
  winter: 'Neige',
  tropics: 'Tropiques',
  spring: 'Pétales',
  rain: 'Pluie',
  autumn: 'Automne',
};

/** Constellations se joue dans l'espace : il n'y a pas de temps qu'il fait. */
export const hasSeason = (scenario: ScenarioId | null | '') => scenario !== 'stars';

/** La météo d'une partie qui commence ; `draw` est un entier tiré au sort. */
export function seasonFor(choice: SeasonChoice, scenario: ScenarioId | null, draw: number): Season | undefined {
  if (!hasSeason(scenario)) return undefined;
  return choice === 'random' ? SEASONS[draw % SEASONS.length] : choice;
}
