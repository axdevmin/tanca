// Coups annulables de chaque partie, gardés en mémoire le temps du tour.

import { GameError, log, name } from '../shared/engine';
import { canTakeBack, takebackName, type Takeback } from '../shared/takeback';
import type { Action, GameState } from '../shared/types';

const MAX = 12;

export class Takebacks {
  private rooms = new Map<string, { player: number; steps: { type: Takeback; before: GameState }[] }>();

  /** À chaque coup joué. Celui qu'on ne peut pas annuler engage aussi tous les précédents. */
  note(roomId: string, prev: GameState, next: GameState, player: number, type: Action['type']) {
    if (!canTakeBack(prev, next, player, type)) return this.forget(roomId);
    const steps = this.rooms.get(roomId)?.steps ?? [];
    this.rooms.set(roomId, { player, steps: [...steps, { type, before: prev }].slice(-MAX) });
  }

  forget(roomId: string) {
    this.rooms.delete(roomId);
  }

  /** Coup que ce joueur peut annuler maintenant. */
  last(roomId: string, player: number | null): Takeback | null {
    const r = this.rooms.get(roomId);
    return r && r.player === player ? r.steps.at(-1)!.type : null;
  }

  /** L'état d'avant le dernier coup, avec une trace dans le journal. */
  undo(roomId: string, player: number, now: number): GameState {
    const r = this.rooms.get(roomId);
    if (!r || r.player !== player) throw new GameError('Ce coup ne peut plus être annulé.');
    const { type, before } = r.steps.pop()!;
    if (!r.steps.length) this.forget(roomId);
    const s = structuredClone(before);
    s.players[player].lastActionAt = now;
    log(s, now, `${name(s, player)} annule ${takebackName(s, type)}.`, { player });
    return s;
  }
}
