// Habillage de la partie affichée : mêmes règles internes, autres noms et autres images.

import { SPACE_DEV_HELP, SPACE_DEV_LABEL, SPACE_TERRAIN_LABEL } from '../shared/space';
import { resLabel } from '../shared/engine';
import { DEV_HELP, DEV_LABEL, TERRAIN_LABEL, type Card, type DevCard, type Terrain, type Tile } from '../shared/types';

export type Skin = 'space' | 'hanami' | 'energies' | null;
let skin: Skin = null;
/** Une seule partie est affichée à la fois : `Game` choisit l'habillage, et le retire en partant. */
export const setSkin = (s: Skin) => void (skin = s);
export const inSpace = () => skin === 'space';
export const inHanami = () => skin === 'hanami';
export const inEnergies = () => skin === 'energies';

const HANAMI_TERRAIN: Partial<Record<Terrain, string>> = { forest: 'Bambouseraie', fields: 'Rizière', hills: 'Vallée d’argile', mountains: 'Pic enneigé' };
/** Images propres à Hanami ; les autres sont celles du jeu classique. */
const HANAMI_ART = new Set(['wheat', 'settlement', 'city', 'rail', 'volcano']);

const ENERGY_ART = new Set(['coal', 'wind', 'power', 'smog']);

export const label = (r: Card) => resLabel({ [skin ?? 'base']: true }, r);
export const terrainLabel = (t: Tile) =>
  inSpace() ? SPACE_TERRAIN_LABEL[t.terrain] : t.volcano ? 'Volcan' : t.spring ? 'Source chaude' : ((inHanami() && HANAMI_TERRAIN[t.terrain]) || (inEnergies() && t.terrain === 'desert' && 'Vieille usine') || TERRAIN_LABEL[t.terrain]);
export const devName = (c: DevCard) => (inSpace() ? SPACE_DEV_LABEL : DEV_LABEL)[c];
export const devHelp = (c: DevCard) => (inSpace() ? SPACE_DEV_HELP : DEV_HELP)[c];
export const artOf = (name: string) => `/art/${inSpace() ? 'space/' : inHanami() && HANAMI_ART.has(name) ? 'hanami/' : inEnergies() && ENERGY_ART.has(name) ? 'energies/' : ''}${name}.webp`;
