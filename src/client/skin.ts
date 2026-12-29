// Habillage de la partie affichée : mêmes règles internes, autres noms et autres images.

import { SPACE_DEV_HELP, SPACE_DEV_LABEL, SPACE_TERRAIN_LABEL } from '../shared/space';
import { resLabel } from '../shared/engine';
import { DEV_HELP, DEV_LABEL, TERRAIN_LABEL, type Card, type DevCard, type Terrain, type Tile } from '../shared/types';

export type Skin = 'space' | 'hanami' | 'energies' | 'crossing' | 'ck' | null;
let skin: Skin = null;
/** Une seule partie est affichée à la fois : `Game` choisit l'habillage, et le retire en partant. */
export const setSkin = (s: Skin) => void (skin = s);
export const inSpace = () => skin === 'space';
export const inHanami = () => skin === 'hanami';
export const inEnergies = () => skin === 'energies';
export const inCrossing = () => skin === 'crossing';

const HANAMI_TERRAIN: Partial<Record<Terrain, string>> = { forest: 'Bambouseraie', fields: 'Rizière', hills: 'Vallée d’argile', mountains: 'Pic enneigé' };
/** Images propres à Hanami ; les autres sont celles du jeu classique. */
const HANAMI_ART = new Set(['wheat', 'settlement', 'city', 'road', 'rail', 'volcano']);

const CROSSING_TERRAIN: Partial<Record<Terrain, string>> = { forest: 'Bois de trembles', pasture: 'Prairie', fields: 'Champ de tournesols', hills: 'Roches rouges', desert: 'Terres sèches' };
const CROSSING_ART = new Set(['settlement', 'city', 'road', 'convoy', 'arch', 'town']);
/** Cités et Remparts : châteaux et routes pavées. */
const CK_ART = new Set(['settlement', 'city', 'road']);
/** Dessins que Constellations emprunte au jeu classique. */
const SPACE_PLAIN = new Set(['knight', 'road', 'wall']);
const ENERGY_ART = new Set(['settlement', 'city', 'road', 'coal', 'wind', 'power', 'smog']);

export const label = (r: Card) => resLabel({ [skin ?? 'base']: true }, r);
export const terrainLabel = (t: Tile) =>
  inSpace() ? SPACE_TERRAIN_LABEL[t.terrain] : t.town ? t.town.name : t.volcano ? 'Volcan' : t.spring ? 'Source chaude' : ((inHanami() && HANAMI_TERRAIN[t.terrain]) || (inEnergies() && t.terrain === 'desert' && 'Vieille usine') || (inCrossing() && CROSSING_TERRAIN[t.terrain]) || TERRAIN_LABEL[t.terrain]);
export const devName = (c: DevCard) => (inSpace() ? SPACE_DEV_LABEL : DEV_LABEL)[c];
export const devHelp = (c: DevCard) => (inSpace() ? SPACE_DEV_HELP : DEV_HELP)[c];
/** Image d'un objet du jeu ; `as` : habillage voulu, sinon celui de la partie affichée. */
export const artOf = (name: string, as: Skin = skin) => `/art/${as === 'space' ? (SPACE_PLAIN.has(name) ? '' : 'space/') : as === 'hanami' && HANAMI_ART.has(name) ? 'hanami/' : as === 'energies' && ENERGY_ART.has(name) ? 'energies/' : as === 'crossing' && CROSSING_ART.has(name) ? 'crossing/' : as === 'ck' && CK_ART.has(name) ? 'ck/' : ''}${name}.webp`;
