// Habillage de la partie affichée : mêmes règles internes, autres noms et autres images.

import { SPACE_DEV_HELP, SPACE_DEV_LABEL, SPACE_RESOURCE_LABEL, SPACE_TERRAIN_LABEL } from '../shared/space';
import { DEV_HELP, DEV_LABEL, RESOURCE_LABEL, TERRAIN_LABEL, type Card, type DevCard, type Resource, type Terrain } from '../shared/types';

let space = false;
/** Une seule partie est affichée à la fois : `Game` choisit l'habillage, et le retire en partant. */
export const setSkin = (on: boolean) => void (space = on);
export const inSpace = () => space;

export const label = (r: Card) => (space ? (SPACE_RESOURCE_LABEL[r as Resource] ?? RESOURCE_LABEL[r]) : RESOURCE_LABEL[r]);
export const terrainLabel = (t: Terrain) => (space ? SPACE_TERRAIN_LABEL : TERRAIN_LABEL)[t];
export const devName = (c: DevCard) => (space ? SPACE_DEV_LABEL : DEV_LABEL)[c];
export const devHelp = (c: DevCard) => (space ? SPACE_DEV_HELP : DEV_HELP)[c];
export const artOf = (name: string) => `/art/${space ? 'space/' : ''}${name}.webp`;
