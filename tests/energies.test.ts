import { describe, expect, it } from 'vitest';
import { applyAction, createGame, publicPoints } from '../src/shared/engine';
import { atRisk, SMOG_AFTER, SMOG_MAX } from '../src/shared/energies';
import { RESOURCES, type GameState } from '../src/shared/types';
import { simulate } from './simulate';

const fresh = (seed = 4) => {
  const s = createGame([0, 1, 2].map((i) => ({ seat: i, name: `J${i}`, color: '#fff' })), seed, 0, { scenario: 'energies', vpToWin: 10 });
  Object.assign(s, { phase: 'main', setup: null, rolled: true, turnNumber: 1 });
  for (const p of s.players) for (const r of RESOURCES) p.resources[r] = 4;
  for (const r of RESOURCES) s.bank[r] = 7;
  return s;
};
/** Une case côtière et trois de ses coins, assez loin les uns des autres. */
const shore = (s: GameState) => s.board.tiles[atRisk(s)[0]];

describe('Énergies', () => {
  it('dessine une île de 21 cases productives, 8 ports et une baie', () => {
    for (let seed = 1; seed < 30; seed++) {
      const { tiles, ports } = fresh(seed).board;
      expect([tiles.filter((t) => t.number).length, tiles.filter((t) => t.terrain === 'desert').length, ports.length]).toEqual([21, 1, 8]);
    }
  });

  it('donne du courant au début du tour, plafonné, contre une ressource au choix', () => {
    let s = fresh();
    const [a, b, c] = [0, 2, 4].map((i) => shore(s).vertices[i]);
    for (const v of [a, b, c]) s.buildings[v] = { owner: 0, kind: 'settlement' };
    s = applyAction(s, 0, { type: 'buildPlant', vertex: a, kind: 'coal' }, 1).state;
    expect(() => applyAction(s, 0, { type: 'buildPlant', vertex: a, kind: 'clean' }, 1)).toThrow(/une seule/);
    s = applyAction(s, 0, { type: 'buildPlant', vertex: b, kind: 'clean' }, 1).state;
    expect(s.energy!.smog).toBe(1);
    const round = () => {
      for (let i = 0; i < 3; i++) (s = applyAction(s, s.current, { type: 'endTurn' }, 1).state), (s.rolled = true);
    };
    round();
    expect(s.energy!.power[0]).toBe(3);
    const wood = s.players[0].resources.wood;
    const t = applyAction(s, 0, { type: 'spendPower', resource: 'wood' }, 1).state;
    expect([t.energy!.power[0], t.players[0].resources.wood]).toEqual([0, wood + 1]);
    expect(() => applyAction(t, 0, { type: 'spendPower', resource: 'wood' }, 1)).toThrow(/3 courants/);
    round();
    round();
    expect(s.energy!.power[0]).toBe(6);
  });

  it('noie la case côtière la plus entourée de charbon quand la jauge déborde', () => {
    let s = fresh();
    const t = shore(s);
    for (const i of [0, 2, 4]) s.buildings[t.vertices[i]] = { owner: 0, kind: 'settlement' };
    for (const i of [0, 2]) s.energy!.plants[t.vertices[i]] = { owner: 0, kind: 'coal' };
    s.energy!.smog = SMOG_MAX - 1;
    s = applyAction(s, 0, { type: 'buildPlant', vertex: t.vertices[4], kind: 'coal' }, 1).state;
    expect([s.board.tiles[t.id].flooded, s.energy!.smog]).toEqual([true, SMOG_AFTER]);
    // Elle ne produit plus, même sur son chiffre.
    for (let r = 1; r < 400; r++) {
      const x = structuredClone(s);
      Object.assign(x, { rng: r, rolled: false });
      x.buildings = { [t.vertices[0]]: { owner: 0, kind: 'settlement' } };
      const { events } = applyAction(x, 0, { type: 'roll' }, 1);
      const got = events.find((e) => e.type === 'produce');
      if (got) expect(got.tiles).not.toContain(t.id);
    }
  });

  it('récompense la conversion : pollution en baisse et titre Ciel clair', () => {
    let s = fresh();
    const spots = [0, 2, 4].map((i) => shore(s).vertices[i]);
    for (const v of spots) Object.assign(s, { buildings: { ...s.buildings, [v]: { owner: 0, kind: 'settlement' } } }), (s.energy!.plants[v] = { owner: 0, kind: 'coal' });
    s.energy!.smog = 4;
    for (const v of spots) s = applyAction(s, 0, { type: 'cleanPlant', vertex: v }, 1).state;
    expect([s.energy!.smog, s.energy!.clear, publicPoints(s, 0)]).toEqual([1, { player: 0, size: 3 }, 5]);
  });

  it('se termine entre bots, avec des marées et des titres', () => {
    const turns: number[] = [];
    const avg = { charbon: 0, propre: 0, marees: 0, titre: 0, batiments: 0 };
    const wins = { easy: 0, medium: 0, hard: 0 };
    const N = 45;
    for (let i = 0; i < N; i++) {
      const levels = i % 3 === 0 ? (['hard', 'medium', 'easy'] as const) : i % 3 === 1 ? (['hard', 'hard'] as const) : (['hard', 'hard', 'medium', 'hard'] as const);
      const { s } = simulate([...levels], 300 + i, 'random', 10, 'dice', 'energies');
      expect(s.phase).toBe('ended');
      for (const r of RESOURCES) expect(s.bank[r] + s.players.reduce((n, p) => n + p.resources[r], 0)).toBe(19);
      const w = s.winner!;
      turns.push(Math.round(s.turnNumber / s.players.length));
      for (const x of Object.values(s.energy!.plants)) avg[x.kind === 'coal' ? 'charbon' : 'propre'] += 1 / N;
      avg.marees += s.board.tiles.filter((t) => t.flooded).length / N;
      avg.titre += Number(s.energy!.clear?.player === w) / N;
      avg.batiments += Object.values(s.buildings).filter((b) => b.owner === w).length / N;
      if (levels.length === 3) wins[levels[s.players[w].seat] as 'easy']++;
    }
    process.stderr.write(`Énergies : manches ${turns.sort((a, b) => a - b).join(' ')}\nMoyennes : ${JSON.stringify(avg, (_, v) => (typeof v === 'number' ? +v.toFixed(2) : v))}\nVictoires : ${JSON.stringify(wins)}\n`);
    expect(avg.marees).toBeGreaterThan(0.3);
  }, 120_000);
});
