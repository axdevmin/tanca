import { describe, expect, it } from 'vitest';
import { generateBoard, Rng, tilesAdjacent } from '../src/shared/board';
import { applyAction, createGame, robberSpots, sheltered } from '../src/shared/engine';
import { botMove } from '../src/shared/bots';
import { isLand } from '../src/shared/scenarios';
import { simulate } from './simulate';

const players = [0, 1, 2].map((seat) => ({ seat, name: `J${seat}`, color: '#fff' }));

describe('Partie éclair', () => {
  it('petite île : 14 cases reliées, 7 ports distincts, jamais deux 6/8 voisins', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const b = generateBoard(new Rng(seed), 'small');
      expect(b.tiles.length).toBe(14);
      expect(b.tiles.filter((t) => t.number === null).map((t) => t.terrain)).toEqual(['desert']);
      expect(new Set(b.ports.map((p) => p.edge)).size).toBe(7);
      expect(b.vertices.filter((v) => v.port !== null).length).toBe(14); // aucun port n'en touche un autre
      const hot = b.tiles.filter((t) => t.number === 6 || t.number === 8);
      expect(hot.some((a) => hot.some((c) => a !== c && tilesAdjacent(a, c)))).toBe(false);
      const ys = b.tiles.map((t) => t.y);
      expect(Math.max(...ys) + Math.min(...ys)).toBeCloseTo(0);
    }
  });

  it('des bots la finissent à 2, 3 et 4, bien plus vite que la partie classique', () => {
    let quick = 0;
    let full = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const levels = Array(2 + (seed % 3)).fill('hard');
      const a = simulate(levels, seed, 'small', 7);
      const b = simulate(levels, seed);
      expect(a.s.phase).toBe('ended');
      quick += a.s.turnNumber;
      full += b.s.turnNumber;
    }
    expect(quick).toBeLessThan(full * 0.65);
  }, 40_000);
});

describe('Brume clémente', () => {
  /** Joueur 1 : deux colonies. Joueur 2 : une ville et une colonie. */
  function game(gentle: boolean) {
    const s = createGame(players, 5, 0, { gentle, board: 'classic' });
    const far = (v: number, taken: number[]) => taken.every((t) => !s.board.tiles.some((x) => x.vertices.includes(v) && x.vertices.includes(t)));
    const spots: number[] = [];
    for (const v of s.board.vertices) if (spots.length < 4 && v.tiles.every((t) => t !== s.robber) && far(v.id, spots)) spots.push(v.id);
    expect(spots.length).toBe(4);
    s.phase = 'main';
    s.current = 0;
    s.rolled = true;
    s.pending = { kind: 'robber', reason: 'seven' };
    s.buildings = { [spots[0]]: { owner: 1, kind: 'settlement' }, [spots[1]]: { owner: 1, kind: 'settlement' }, [spots[2]]: { owner: 2, kind: 'city' }, [spots[3]]: { owner: 2, kind: 'settlement' } };
    return { s, weak: s.board.vertices[spots[0]].tiles[0], strong: s.board.vertices[spots[2]].tiles[0] };
  }

  it('épargne qui n’a que ses points de départ, pas les autres', () => {
    const { s, weak, strong } = game(true);
    expect(sheltered(s, 0)).toEqual([1]);
    expect(() => applyAction(s, 0, { type: 'moveRobber', tile: weak }, 1)).toThrow('protégé');
    expect(applyAction(s, 0, { type: 'moveRobber', tile: strong }, 1).state.robber).toBe(strong);
    const free = game(false);
    expect(applyAction(free.s, 0, { type: 'moveRobber', tile: free.weak }, 1).state.robber).toBe(free.weak);
  });

  it('s’efface quand toutes les cases touchent un joueur protégé', () => {
    const { s } = game(true);
    for (const v of s.board.vertices) s.buildings[v.id] = { owner: 9, kind: 'settlement' };
    const one = s.board.tiles.map((t) => t.vertices[0]);
    s.players = Array.from({ length: 20 }, (_, i) => ({ ...s.players[0], seat: i }));
    one.forEach((v, i) => (s.buildings[v] = { owner: 1 + (i % 19), kind: 'settlement' }));
    s.buildings = Object.fromEntries(Object.entries(s.buildings).filter(([, b]) => b.owner !== 9 || one.length === 0));
    expect(robberSpots(s, 0).length).toBe(s.board.tiles.length - 1);
  });

  it('laisse toujours une terre à la brume, même quand seule la mer est libre', () => {
    const s = createGame(players, 3, 0, { gentle: true, scenario: 'unknown' });
    // Chaque terre connue touche une colonie d'un joueur protégé (la règle des distances ne compte pas ici).
    s.players = Array.from({ length: 41 }, (_, i) => ({ ...s.players[0], seat: i }));
    s.board.tiles.filter(isLand).forEach((t, i) => (s.buildings[t.vertices[0]] = { owner: 1 + i, kind: 'settlement' }));
    const spots = robberSpots(s, 0).map((id) => s.board.tiles[id]);
    expect(spots.some(isLand)).toBe(true);
    s.phase = 'main';
    s.setup = null;
    s.current = 0;
    s.rolled = true;
    s.pending = { kind: 'robber', reason: 'seven' };
    expect(botMove(s, 0, 'hard', new Rng(1))?.type).toBe('moveRobber');
  });

  it('parties entières de bots avec la règle, dans tous les modes', () => {
    for (const [i, sc] of ([null, 'shores', 'stars', 'hanami'] as const).entries()) expect(simulate(['easy', 'medium', 'hard'], 30 + i, 'random', 10, 'dice', sc, false, true).s.phase).toBe('ended');
    expect(simulate(['easy', 'medium', 'hard'], 40, 'random', 13, 'dice', null, true, true).s.phase).toBe('ended');
    expect(simulate(['medium', 'hard'], 41, 'small', 7, 'deck', null, false, true).s.phase).toBe('ended');
  }, 40_000);
});
