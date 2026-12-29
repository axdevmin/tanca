// Annuler un coup : possible tant qu'il n'a rien révélé et n'a touché personne d'autre.

import type { Action, GameState } from './types';

/** Coups qu'on peut annuler, tels qu'on les nomme (« Annuler la route »). */
const NAMES = {
  placeRoad: 'la route',
  placeShip: 'le navire',
  moveShip: 'le déplacement',
  placeSettlement: 'la colonie',
  buildCity: 'la ville',
  bankTrade: 'l’échange',
  layTrack: 'le rail',
  buildPlant: 'la centrale',
  cleanPlant: 'le remplacement',
  spendPower: 'l’échange',
  buildShip: 'le vaisseau',
  flyShip: 'le vol',
  upgrade: 'l’amélioration',
  moveConvoy: 'le trajet',
  loadConvoy: 'le chargement',
  feedConvoy: 'le ravitaillement',
  buildWall: 'le rempart',
  improve: 'l’amélioration',
  recruitKnight: 'le chevalier',
  activateKnight: 'l’activation',
  promoteKnight: 'la promotion',
  moveKnight: 'le déplacement',
} satisfies Partial<Record<Action['type'], string>>;

export type Takeback = keyof typeof NAMES;

export const takebackName = (s: { space?: unknown }, t: Takeback) =>
  s.space && t === 'placeSettlement' ? 'la base' : s.space && t === 'buildCity' ? 'la station' : NAMES[t];

const veiled = (s: GameState) => s.board.tiles.filter((t) => t.hidden).length;

/** Ce coup, qui mène de `prev` à `next`, peut-il être annulé ? */
export function canTakeBack(prev: GameState, next: GameState, player: number, type: Action['type']): type is Takeback {
  return (
    type in NAMES &&
    // Toujours le même joueur, au même moment de son tour.
    next.phase === prev.phase &&
    next.current === player &&
    prev.current === player &&
    next.turnNumber === prev.turnNumber &&
    // Personne d'autre n'a de réponse à donner ; un choix à faire engage le coup.
    (!next.pending || next.pending.kind === 'roadBuilding') &&
    // Ni tirage, ni terre découverte.
    next.rng === prev.rng &&
    veiled(next) === veiled(prev) &&
    // Personne n'a rien reçu ni perdu.
    next.players.every((p, i) => i === player || JSON.stringify(p) === JSON.stringify(prev.players[i]))
  );
}
