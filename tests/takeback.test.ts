import { describe, expect, it } from 'vitest';
import { Takebacks } from '../src/server/takebacks';
import { applyAction, createGame, validRoads, validSettlements, viewFor } from '../src/shared/engine';
import { canTakeBack, takebackName } from '../src/shared/takeback';
import type { Action, GameState, ScenarioId } from '../src/shared/types';
import { simulate } from './simulate';

const T0 = 1_700_000_000_000;
const names = ['Axel', 'Léa', 'Marc'];

/** Une table qui joue comme le serveur : chaque coup est noté. */
class Table {
  back = new Takebacks();
  s: GameState;
  constructor(seed = 42) {
    this.s = createGame(names.map((name, seat) => ({ seat, name, color: '#fff' })), seed, T0);
  }
  play(a: Action, p = this.s.current) {
    const next = applyAction(this.s, p, a, T0).state;
    this.back.note('r', this.s, next, p, a.type);
    this.s = next;
  }
  undo(p = this.s.current) {
    this.s = this.back.undo('r', p, T0 + 5);
  }
  last(p = this.s.current) {
    return this.back.last('r', p);
  }
}
/** Mise en place finie, dés lancés, et de quoi construire. */
function ready() {
  const t = new Table();
  while (t.s.phase === 'setup') {
    t.play({ type: 'placeSettlement', vertex: validSettlements(t.s, t.s.current)[0] });
    t.play({ type: 'placeRoad', edge: validRoads(t.s, t.s.current)[0] });
  }
  t.s.rolled = true;
  Object.assign(t.s.players[t.s.current].resources, { wood: 6, brick: 6, sheep: 6, wheat: 6, ore: 6 });
  return t;
}
const road = (s: GameState): Action => ({ type: 'placeRoad', edge: validRoads(s, s.current)[0] });
/** Tout sauf le journal et l'heure du dernier coup. */
const bare = (s: GameState) => ({ ...s, log: null, players: s.players.map((p) => ({ ...p, lastActionAt: 0 })) });

describe('annuler un coup', () => {
  it('rend la pièce, les cartes et le titre, et le dit dans le journal', () => {
    const t = ready();
    const [before, me] = [structuredClone(t.s), t.s.current];
    t.play(road(t.s));
    expect(t.last()).toBe('placeRoad');
    expect(t.last((me + 1) % 3)).toBeNull();
    t.undo();
    expect(bare(t.s)).toEqual(bare(before));
    expect(t.s.deadline).toBe(before.deadline);
    expect(t.s.log.at(-1)).toMatchObject({ text: `${t.s.players[me].name} annule la route.`, player: me });
    expect(t.last()).toBeNull();
    expect(() => t.undo()).toThrow(/ne peut plus/);
  });

  it('remonte coup par coup, puis permet de rejouer autrement', () => {
    const t = ready();
    const before = structuredClone(t.s);
    t.play(road(t.s));
    t.play({ type: 'bankTrade', give: 'wood', get: 'ore' });
    t.play(road(t.s));
    t.undo();
    expect(t.last()).toBe('bankTrade');
    t.undo();
    t.undo();
    expect(bare(t.s)).toEqual(bare(before));
    t.play({ type: 'placeRoad', edge: validRoads(t.s, t.s.current)[1] });
    expect(t.last()).toBe('placeRoad');
  });

  it('refuse après une carte piochée, une offre, ou la fin du tour', () => {
    for (const a of [{ type: 'buyDev' }, { type: 'offerTrade', give: { wood: 1 }, get: { ore: 1 } }, { type: 'endTurn' }] as Action[]) {
      const t = ready();
      const me = t.s.current;
      t.play(road(t.s));
      t.play(a, me);
      expect(t.last(me)).toBeNull();
      expect(() => t.undo(me)).toThrow(/ne peut plus/);
    }
  });

  it('refuse dès qu’un autre a joué, et refuse le coup d’un autre', () => {
    const t = ready();
    const me = t.s.current;
    t.play(road(t.s));
    expect(() => t.undo((me + 1) % 3)).toThrow(/ne peut plus/);
    t.back.forget('r');
    expect(() => t.undo(me)).toThrow(/ne peut plus/);
  });

  it('pendant la mise en place : la colonie oui, plus rien une fois la main passée', () => {
    const t = new Table();
    const me = t.s.current;
    t.play({ type: 'placeSettlement', vertex: validSettlements(t.s, me)[0] });
    expect(t.last()).toBe('placeSettlement');
    t.undo();
    expect(t.s.setup).toMatchObject({ need: 'settlement' });
    t.play({ type: 'placeSettlement', vertex: validSettlements(t.s, me)[3] });
    t.play(road(t.s));
    expect(t.s.current).not.toBe(me);
    expect(t.last(me)).toBeNull();
  });

  it('nomme les pièces comme le mode', () => {
    expect(takebackName({}, 'placeSettlement')).toBe('la colonie');
    expect(takebackName({ space: {} }, 'placeSettlement')).toBe('la base');
  });

  it('aucun coup annulable ne révèle quoi que ce soit, sur aucun plateau', () => {
    const seen = new Set<string>();
    const boards: [ScenarioId | null, boolean][] = [[null, false], [null, true], ['shores', false], ['unknown', false], ['stars', false], ['hanami', false], ['energies', false], ['crossing', false]];
    for (const [scenario, ck] of boards)
      for (let seed = 1; seed <= 3; seed++)
        simulate(['hard', 'medium', 'hard'], seed, 'random', ck ? 13 : 10, seed % 2 ? 'dice' : 'deck', scenario, ck, false, (prev, next, p, a) => {
          if (!canTakeBack(prev, next, p, a.type)) return;
          seen.add(a.type);
          // Pioches, paquets et cartes secrètes n'ont pas bougé.
          expect([next.devDeck, next.fateDeck, next.ck?.decks, next.ck?.progress]).toEqual([prev.devDeck, prev.fateDeck, prev.ck?.decks, prev.ck?.progress]);
          expect(next.players[p].dev).toEqual(prev.players[p].dev);
          // Le plateau vu par les autres n'a rien appris de nouveau.
          const other = (p + 1) % next.players.length;
          // (Chasser des pirates déjà en vue n'apprend rien.)
          const land = (s: GameState) => viewFor(s, other).board.tiles.map((x) => [x.terrain, x.number]);
          expect(land(next)).toEqual(land(prev));
        });
    for (const type of ['placeRoad', 'placeSettlement', 'buildCity', 'bankTrade', 'placeShip', 'buildShip', 'flyShip', 'layTrack', 'buildPlant', 'moveConvoy', 'recruitKnight']) expect(seen).toContain(type);
  }, 60_000);
});
