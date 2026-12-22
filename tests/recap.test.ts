import { describe, expect, it } from 'vitest';
import { createGame, viewFor } from '../src/shared/engine';
import { recap } from '../src/shared/recap';

function game(entries: { at: number; text: string; player?: number; to?: number[] }[]) {
  const s = createGame(['Al', 'Alice', 'Bob'].map((name, seat) => ({ seat, name, color: '#fff' })), 5, 1000, {});
  const at = (n: string) => s.players.findIndex((p) => p.name === n);
  s.log = entries.map((e) => ({ ...e, player: e.player === undefined ? undefined : at(['Al', 'Alice', 'Bob'][e.player]), to: e.to?.map((i) => at(['Al', 'Alice', 'Bob'][i])) }));
  const me = at('Al');
  return { s, me, at };
}

describe('pendant ton absence', () => {
  it('regroupe par joueur, écarte le bruit et mes propres coups', () => {
    const { s, me, at } = game([
      { at: 10, text: 'Bob fonde une colonie.', player: 2 },
      { at: 30, text: 'Au tour de Bob.' },
      { at: 31, text: 'Dés : 8. Bob reçoit 1 blé.', player: 2 },
      { at: 32, text: 'Bob construit une route.', player: 2 },
      { at: 33, text: 'Bob construit une route.', player: 2 },
      { at: 34, text: 'Al construit une route.', player: 0 },
      { at: 35, text: "Alice refuse l'offre.", player: 1 },
      { at: 36, text: 'Plus personne ne détient la route la plus longue.' },
    ]);
    const r = recap(viewFor(s, me), me, { at: 20 })!;
    expect(r.players).toEqual([{ player: at('Bob'), acts: ['construit une route (2 fois)'] }]);
    expect(r.island).toEqual(['Plus personne ne détient la route la plus longue']);
    expect(r.mine).toEqual([]);
  });

  it('met à part ce qui me touche, sans confondre Al et Alice', () => {
    const { s, me, at } = game([
      { at: 30, text: 'Bob déplace la brume et vole une carte à Al.', player: 2 },
      { at: 31, text: 'Bob déplace la brume et vole une carte à Alice.', player: 2 },
      { at: 32, text: 'Délai dépassé : Al joue automatiquement.' },
      { at: 33, text: 'Délai dépassé : Alice joue automatiquement.' },
      { at: 34, text: 'Secret de Bob.', to: [2] },
    ]);
    const r = recap(viewFor(s, me), me, { at: 20 })!;
    expect(r.mine).toEqual(['Bob déplace la brume et vole une carte à Al', 'Ton délai est passé : Tanca a joué à ta place']);
    expect(r.players).toEqual([{ player: at('Bob'), acts: ['déplace la brume et vole une carte à Alice'] }]);
  });

  it('compare la main et les points, et se tait quand rien ne s’est passé', () => {
    const { s, me } = game([{ at: 30, text: 'Bob construit une route.', player: 2 }]);
    s.players[me].resources.wood = 3;
    const v = viewFor(s, me);
    const r = recap(v, me, { at: 20, points: v.players.map((p) => p.points - 1), hand: { wood: 1, ore: 2 } })!;
    expect(r.hand).toEqual([{ card: 'wood', n: 2 }, { card: 'ore', n: -2 }]);
    expect(r.points).toHaveLength(3);
    expect(recap(v, me, { at: 40, points: v.players.map((p) => p.points), hand: v.players[me].resources })).toBeNull();
  });
});
