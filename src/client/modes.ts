// Les modes de jeu tels qu'on les présente : une image, un nom, une phrase.

import type { RoomSummary } from '../shared/api';
import { SCENARIOS } from '../shared/scenarios';
import type { ScenarioId } from '../shared/types';

export type ModeKey = 'base' | 'stars' | 'hanami' | 'ck' | 'isles';

export const ISLES = ['shores', 'fourIslands', 'unknown'] as const satisfies readonly ScenarioId[];

export const MODES: { key: ModeKey; name: string; line: string; max: number; pick: ScenarioId | '' | 'ck' }[] = [
  { key: 'base', name: 'Classique', line: 'Routes, colonies et villes sur une seule île.', max: 6, pick: '' },
  { key: 'ck', name: 'Cités et Remparts', line: 'Chevaliers contre barbares, villes à améliorer.', max: 4, pick: 'ck' },
  { key: 'isles', name: 'Archipel', line: 'Des navires, un corsaire et des îles à conquérir.', max: 4, pick: 'shores' },
  { key: 'stars', name: 'Constellations', line: 'Tes vaisseaux explorent l’espace et fondent des bases.', max: 4, pick: 'stars' },
  { key: 'hanami', name: 'Hanami', line: 'Un train à construire ensemble, sous un volcan, entre les cerisiers.', max: 4, pick: 'hanami' },
];

type Choice = { ck: boolean; scenario: RoomSummary['scenario'] | '' };

export const modeOf = (r: Choice) => MODES.find((m) => m.key === (r.ck ? 'ck' : r.scenario === 'stars' || r.scenario === 'hanami' ? r.scenario : r.scenario ? 'isles' : 'base'))!;
export const modeName = (r: Choice) => modeOf(r).name + (modeOf(r).key === 'isles' ? ` : ${SCENARIOS[r.scenario as ScenarioId].name}` : '');
/** Image du mode, en attendant la vraie carte de la partie. */
export const modeArt = (r: Choice) => `/art/modes/${r.ck ? 'ck' : r.scenario || 'base'}.webp`;
