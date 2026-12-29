// La saison d'une partie : lumière, ciel et végétation, sans effet sur les règles. L'ambiance du plateau, elle, ne change jamais.

import type { ScenarioId } from './types';

export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;
export type Season = (typeof SEASONS)[number];
/** Au hasard : tirée au départ, la même pour toute la table. */
export type SeasonChoice = Season | 'random';

export const SEASON_NAMES: Record<SeasonChoice, string> = {
  random: 'Au hasard',
  spring: 'Printemps',
  summer: 'Été',
  autumn: 'Automne',
  winter: 'Hiver',
};
/** Chaque saison vient avec son temps. */
export const SEASON_SKIES: Record<SeasonChoice, string> = {
  random: 'surprise',
  spring: 'averses',
  summer: 'soleil',
  autumn: 'feuilles',
  winter: 'neige',
};

/** Les premières parties avaient une météo : on garde la saison la plus proche. */
const FORMER: Record<string, Season> = { tropics: 'summer', rain: 'spring' };
export const seasonNow = (saved: string) => FORMER[saved] ?? saved;

/** La saison du calendrier, pour décorer ce qui n'appartient à aucune partie. */
export const seasonOf = (d: Date): Season => SEASONS[Math.floor(((d.getMonth() + 10) % 12) / 3)];

/** Constellations se joue dans l'espace : il n'y a pas de saison. */
export const hasSeason = (scenario: ScenarioId | null | '') => scenario !== 'stars';

/** La saison d'une partie qui commence ; `draw` est un entier tiré au sort. */
export function seasonFor(choice: SeasonChoice, scenario: ScenarioId | null, draw: number): Season | undefined {
  if (!hasSeason(scenario)) return undefined;
  return choice === 'random' ? SEASONS[draw % SEASONS.length] : choice;
}
