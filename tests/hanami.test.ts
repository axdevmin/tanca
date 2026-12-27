import { describe, expect, it } from 'vitest';
import { applyAction, createGame, publicPoints, settlementAllowed, tradeRate } from '../src/shared/engine';
import { harvest, slopes, trackOptions } from '../src/shared/hanami';
import { RESOURCES, type GameState } from '../src/shared/types';
import { simulate } from './simulate';

const fresh = (seed = 4) => {
  const s = createGame([0, 1, 2].map((i) => ({ seat: i, name: `J${i}`, color: '#fff' })), seed, 0, { scenario: 'hanami', vpToWin: 12 });
  Object.assign(s, { phase: 'main', setup: null, rolled: true, turnNumber: 1 });
  for (const p of s.players) for (const r of RESOURCES) p.resources[r] = 2;
  for (const r of RESOURCES) s.bank[r] = 13;
  return s;
};
/** Pose le tronçon `i` pour le joueur courant, puis passe au suivant. */
function lay(s: GameState, p: number, to: number) {
  s.current = p;
  s.hanami!.laid = false;
  s.players[p].resources.wood = s.players[p].resources.ore = 2;
  const o = trackOptions(s).find((x) => x.to === to)!;
  s = applyAction(s, p, { type: 'layTrack', ...o }, 1).state;
  return s;
}
const at = (s: GameState, row: number, col: number) => s.board.tiles.find((t) => t.q === col && t.r === row - (col - (col & 1)) / 2)!.id;

describe('Hanami', () => {
  it('dessine trois îles, huit gares, un volcan et deux sources', () => {
    for (let seed = 1; seed < 30; seed++) {
      const { tiles, ports } = fresh(seed).board;
      expect(new Set(tiles.flatMap((t) => (t.island !== null ? [t.island] : []))).size).toBe(3);
      expect([tiles.filter((t) => t.station).length, tiles.filter((t) => t.volcano).length, tiles.filter((t) => t.spring).length, ports.length]).toEqual([8, 1, 2, 7]);
      expect(tiles.filter((t) => t.terrain !== 'sea' && t.terrain !== 'desert').every((t) => t.number)).toBe(true);
    }
  });

  it('ouvre une gare : un point au plus grand poseur, une ressource à chacun', () => {
    let s = fresh();
    s = lay(s, 0, at(s, 4, 3));
    expect(() => applyAction(s, 0, { type: 'layTrack', ...trackOptions(s)[0] }, 1)).toThrow(/Un seul/);
    s = lay(s, 1, at(s, 3, 3));
    s = lay(s, 0, at(s, 2, 3));
    expect(s.hanami!.open).toHaveLength(2);
    expect([publicPoints(s, 0), publicPoints(s, 1)]).toEqual([1, 0]);
    expect(s.pending).toEqual({ kind: 'gold', amounts: { 0: 1, 1: 1 } });
  });

  it('laisse fonder sans route et échanger moins cher le long du train', () => {
    const s = fresh();
    const [a, b] = [s.board.tiles[at(s, 5, 3)], s.board.tiles[at(s, 1, 5)]];
    s.buildings[a.vertices[0]] = { owner: 0, kind: 'settlement' };
    expect(settlementAllowed(s, 0, b.vertices[3])).toBe(false);
    expect(tradeRate(s, 0, 'wood')).toBeLessThanOrEqual(3);
    s.hanami!.open.push(b.id);
    expect(settlementAllowed(s, 0, b.vertices[3])).toBe(true);
    expect(settlementAllowed(s, 1, b.vertices[3])).toBe(false);
    s.hanami!.open.push(at(s, 2, 3), at(s, 4, 5), at(s, 7, 1));
    expect(tradeRate(s, 0, 'wood')).toBe(2);
  });

  it('couvre les pentes de cendres, puis les rend fertiles une fois', () => {
    let s = fresh();
    const seven = () => {
      // Cherche un état du hasard qui donne 7.
      for (let r = 1; ; r++) {
        s.rng = r;
        Object.assign(s, { rolled: false, pending: null });
        for (const p of s.players) for (const k of RESOURCES) p.resources[k] = 0;
        const n = applyAction(s, s.current, { type: 'roll' }, 1).state;
        if (n.dice![0] + n.dice![1] === 7) return void (s = n);
      }
    };
    const slope = slopes(s.board).find((t) => t.number)!;
    seven();
    seven();
    expect([s.hanami!.smoke, harvest(s, slope)]).toEqual([2, 1]);
    seven();
    expect([s.hanami!.ash, harvest(s, slope)]).toEqual([true, 0]);
    seven();
    expect([s.hanami!.ash, s.hanami!.smoke, harvest(s, slope)]).toEqual([false, 0, 2]);
  });

  it('se termine entre bots, avec des trains qui servent', () => {
    const turns: number[] = [];
    const avg = { gares: 0, rails: 0, chef: 0, titre: 0, armee: 0, batiments: 0 };
    const wins = { easy: 0, medium: 0, hard: 0 };
    const N = 45;
    for (let i = 0; i < N; i++) {
      const levels = i % 3 === 0 ? (['hard', 'medium', 'easy'] as const) : i % 3 === 1 ? (['hard', 'hard'] as const) : (['hard', 'hard', 'medium', 'hard'] as const);
      const { s } = simulate([...levels], 300 + i, 'random', 12, 'dice', 'hanami');
      expect(s.phase).toBe('ended');
      for (const r of RESOURCES) expect(s.bank[r] + s.players.reduce((n, p) => n + p.resources[r], 0)).toBe(19);
      const w = s.winner!;
      turns.push(Math.round(s.turnNumber / s.players.length));
      avg.gares += (s.hanami!.open.length - 1) / N;
      avg.rails += s.hanami!.track.length / N;
      avg.chef += Object.values(s.hanami!.masters).filter((p) => p === w).length / N;
      avg.titre += Number(s.longestRoad?.player === w) / N;
      avg.armee += Number(s.largestArmy?.player === w) / N;
      avg.batiments += Object.values(s.buildings).filter((b) => b.owner === w).length / N;
      if (levels.length === 3) wins[levels[s.players[w].seat] as 'easy']++;
    }
    process.stderr.write(`Hanami : manches ${turns.sort((a, b) => a - b).join(' ')}\nMoyennes : ${JSON.stringify(avg, (_, v) => (typeof v === 'number' ? +v.toFixed(2) : v))}\nVictoires : ${JSON.stringify(wins)}\n`);
    expect(avg.gares).toBeGreaterThan(2);
  }, 120_000);
});
