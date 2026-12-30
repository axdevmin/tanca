// Les modes de jeu tels qu'on les présente : une image, un nom, une phrase.

import type { RoomSummary } from '../shared/api';
import { BOT_LEVEL_LABEL } from '../shared/bots';
import { ownWorld, SCENARIOS } from '../shared/scenarios';
import type { ScenarioId } from '../shared/types';

export type ModeKey = 'base' | 'stars' | 'hanami' | 'energies' | 'crossing' | 'ck' | 'isles';

export const ISLES = ['shores', 'fourIslands', 'unknown'] as const satisfies readonly ScenarioId[];

/** `always` : ce que le plateau garde en toute saison. */
export const MODES: { key: ModeKey; name: string; line: string; always?: string; max: number; pick: ScenarioId | '' | 'ck' }[] = [
  { key: 'base', name: 'Classique', line: 'Routes, colonies et villes sur une seule île.', max: 6, pick: '' },
  { key: 'ck', name: 'Cités et Remparts', line: 'Chevaliers contre barbares, villes à améliorer.', always: 'île ceinte d’une muraille, châteaux et feux allumés', max: 4, pick: 'ck' },
  { key: 'isles', name: 'Archipel', line: 'Des navires, un corsaire et des îles à conquérir.', always: 'lagon clair, récifs et palmiers', max: 4, pick: 'shores' },
  { key: 'stars', name: 'Constellations', line: 'Tes vaisseaux explorent l’espace et fondent des bases.', max: 4, pick: 'stars' },
  { key: 'hanami', name: 'Hanami', line: 'Un train à construire ensemble, sous un volcan, entre les cerisiers.', always: 'cerisiers en fleurs, pétales au vent et sable rosé', max: 4, pick: 'hanami' },
  { key: 'energies', name: 'Énergies', line: 'Charbon, vent ou soleil : fais du courant sans faire monter la mer.', always: 'quais gris, vitrines et réverbères allumés', max: 4, pick: 'energies' },
  { key: 'crossing', name: 'Grande traversée', line: 'Mène ton convoi vers l’est, de bourg en bourg, sur les routes de tous.', always: 'terres d’ocre, tournesols et peupliers dorés', max: 4, pick: 'crossing' },
];

type Choice = { ck: boolean; scenario: RoomSummary['scenario'] | '' };

export const modeOf = (r: Choice) => MODES.find((m) => m.key === (r.ck ? 'ck' : ownWorld(r.scenario) ? r.scenario : r.scenario ? 'isles' : 'base'))!;
export const modeName = (r: Choice) => modeOf(r).name + (modeOf(r).key === 'isles' ? ` : ${SCENARIOS[r.scenario as ScenarioId].name}` : '');
/** « contre 3 bots moyens », ou « contre 3 bots » s'ils n'ont pas tous le même niveau. */
export function against(r: Pick<RoomSummary, 'seats'>): string {
  const levels = r.seats.flatMap((s) => (s.bot ? [BOT_LEVEL_LABEL[s.bot]] : []));
  const s = levels.length > 1 ? 's' : '';
  return `contre ${levels.length} bot${s}${levels.every((l) => l === levels[0]) ? ` ${levels[0]}${s}` : ''}`;
}
/** Image du mode, en attendant la vraie carte de la partie. */
export const modeArt = (r: Choice) => `/art/modes/${r.ck ? 'ck' : r.scenario || 'base'}.webp`;
