import { describe, expect, it } from 'vitest';
import { applyAction, createGame, publicPoints, viewFor } from '../src/shared/engine';
import { convoyMap, demand, eastShore, parkConvoy, townsOf } from '../src/shared/crossing';
import { RESOURCES, type Action, type GameState } from '../src/shared/types';
import { simulate } from './simulate';

const fresh = (seed = 4) => {
  const s = createGame([0, 1, 2].map((i) => ({ seat: i, name: `J${i}`, color: '#fff' })), seed, 0, { scenario: 'crossing', vpToWin: 12 });
  Object.assign(s, { phase: 'main', setup: null, rolled: true, turnNumber: 1 });
  for (const p of s.players) for (const r of RESOURCES) p.resources[r] = 4;
  for (const r of RESOURCES) s.bank[r] = 7;
  return s;
};
const play = (s: GameState, p: number, a: Action) => applyAction(s, p, a, 1).state;
/** Une ligne de `n` routes au départ du premier bourg ; renvoie les intersections. */
const trail = (s: GameState, owner: number, n: number) => {
  const town = townsOf(s.board).sort((a, b) => a.x - b.x)[0];
  const line = [town.vertices.find((v) => s.board.vertices[v].tiles.some((t) => s.board.tiles[t].start))!];
  while (line.length <= n) {
    const v = line.at(-1)!;
    const e = s.board.vertices[v].edges.find((x) => {
      const w = s.board.edges[x].a === v ? s.board.edges[x].b : s.board.edges[x].a;
      return !line.includes(w) && !town.vertices.includes(w) && s.board.vertices[w].tiles.some((t) => s.board.tiles[t].start);
    })!;
    s.roads[e] = owner;
    line.push(s.board.edges[e].a === v ? s.board.edges[e].b : s.board.edges[e].a);
  }
  return { town, line };
};

describe('Grande traversée', () => {
  it('dessine une seule terre, six bourgs qui demandent les cinq ressources, et un est caché', () => {
    for (let seed = 1; seed < 30; seed++) {
      const s = fresh(seed);
      const towns = townsOf(s.board);
      expect([new Set(s.board.tiles.flatMap((t) => t.island ?? [])).size, towns.length, new Set(towns.map((t) => t.town!.wants)).size, s.board.tiles.filter((t) => t.number).length]).toEqual([1, 6, 5, 31]);
      expect(viewFor(s, 0).board.tiles.filter((t) => t.terrain === 'fog').length).toBe(18);
      expect(eastShore(s.board).length).toBeGreaterThan(1);
    }
  });

  it('charge, roule et livre : 2 points au premier, 1 au suivant', () => {
    let s = fresh();
    const { town, line } = trail(s, 0, 3);
    const want = town.town!.wants;
    s.buildings[line[3]] = { owner: 0, kind: 'settlement' };
    parkConvoy(s, 0, line[3]);
    s.crossing!.delivered[town.id] = [];
    expect(demand(s, 0)[want]).toBeGreaterThan(0);
    const bank = s.bank[want];
    s = play(s, 0, { type: 'loadConvoy', resources: { [want]: 1 } });
    s = play(s, 0, { type: 'moveConvoy', to: line[0] });
    expect([s.crossing!.delivered[town.id], s.crossing!.convoys[0].load, publicPoints(s, 0), s.bank[want]]).toEqual([[0], [], 3, bank + 1]);
    expect(() => play(s, 0, { type: 'moveConvoy', to: line[1] })).toThrow(/pas si loin/);
    s.crossing!.delivered[town.id] = [1, 0];
    expect(publicPoints(s, 0)).toBe(2);
  });

  it('fait payer un péage par joueur et par tour, et avance plus loin contre un blé', () => {
    let s = fresh();
    const { line } = trail(s, 1, 5);
    s.buildings[line[5]] = { owner: 0, kind: 'settlement' };
    parkConvoy(s, 0, line[5]);
    s = play(s, 0, { type: 'moveConvoy', to: line[3] });
    s = play(s, 0, { type: 'moveConvoy', to: line[2] });
    const total = (p: number) => RESOURCES.reduce((n, r) => n + s.players[p].resources[r], 0);
    expect([total(0), total(1)]).toEqual([19, 21]);
    expect(convoyMap(s, 0, 0).size).toBe(1);
    s = play(s, 0, { type: 'feedConvoy' });
    expect(() => play(s, 0, { type: 'feedConvoy' })).toThrow(/Une fois/);
    s = play(s, 0, { type: 'moveConvoy', to: line[0] });
    expect([total(0), total(1), s.crossing!.convoys[0].at]).toEqual([18, 21, line[0]]);
  });

  it('choisit le trajet qui paie le moins de péages, même un peu plus long', () => {
    const s = fresh();
    const hex = s.board.tiles.find((t) => t.start && t.terrain !== 'desert')!;
    const [a, , c, d] = hex.vertices;
    const side = (i: number) => s.board.edges.find((e) => [e.a, e.b].includes(hex.vertices[i]) && [e.a, e.b].includes(hex.vertices[(i + 1) % 6]))!.id;
    // a-c par le joueur 1 puis d chez le joueur 2 ; ou le tour par ses propres routes, puis d.
    for (const i of [0, 1]) s.roads[side(i)] = 1;
    s.roads[side(2)] = 2;
    for (const i of [5, 4]) s.roads[side(i)] = 0;
    s.roads[side(3)] = 2;
    parkConvoy(s, 0, a);
    expect(convoyMap(s, 0, 3).get(d)).toMatchObject({ d: 3, tolls: [2] });
    expect(convoyMap(s, 0, 4, 1).get(c)).toMatchObject({ d: 2, tolls: [1] });
    s.crossing!.convoys[0].paid = [2];
    expect(convoyMap(s, 0, 4, 1).get(c)).toMatchObject({ d: 4, tolls: [] });
  });

  it('ne donne rien d’une case encore sous la brume à la mise en place', () => {
    for (let seed = 1; seed < 12; seed++) {
      let s = createGame([0, 1].map((i) => ({ seat: i, name: `J${i}`, color: '#fff' })), seed, 0, { scenario: 'crossing' });
      const spot = s.board.vertices.find((v) => v.tiles.some((t) => s.board.tiles[t].start && s.board.tiles[t].number) && v.tiles.some((t) => s.board.tiles[t].hidden))!;
      Object.assign(s.setup!, { round: 2 });
      const known = spot.tiles.filter((t) => !s.board.tiles[t].hidden && s.board.tiles[t].number).length;
      const { state, events } = applyAction(s, 0, { type: 'placeSettlement', vertex: spot.id }, 1);
      expect(RESOURCES.reduce((n, r) => n + state.players[0].resources[r], 0)).toBe(known);
      expect(events.flatMap((e) => (e.type === 'produce' ? e.tiles : [])).some((t) => s.board.tiles[t].hidden)).toBe(false);
    }
  });

  it('donne 2 points au premier convoi sur la côte est', () => {
    let s = fresh();
    const v = eastShore(s.board)[0];
    const e = s.board.vertices[v].edges.find((x) => s.board.edges[x].tiles.some((t) => s.board.tiles[t].terrain !== 'sea'))!;
    s.roads[e] = 0;
    parkConvoy(s, 0, s.board.edges[e].a === v ? s.board.edges[e].b : s.board.edges[e].a);
    s = play(s, 0, { type: 'moveConvoy', to: v });
    expect([s.crossing!.east, publicPoints(s, 0)]).toEqual([0, 2]);
  });

  it('se termine entre bots, avec des livraisons', () => {
    const turns: number[] = [];
    const avg = { livraisons: 0, gagnant: 0, est: 0, routes: 0, caches: 0, batiments: 0 };
    const wins = { easy: 0, medium: 0, hard: 0 };
    const N = 36;
    for (let i = 0; i < N; i++) {
      const levels = i % 3 === 0 ? (['hard', 'medium', 'easy'] as const) : i % 3 === 1 ? (['hard', 'hard'] as const) : (['hard', 'hard', 'medium', 'hard'] as const);
      const { s } = simulate([...levels], 500 + i, 'random', 12, 'dice', 'crossing');
      expect(s.phase).toBe('ended');
      const x = s.crossing!;
      for (const r of RESOURCES) expect(s.bank[r] + s.players.reduce((n, p) => n + p.resources[r], 0) + Object.values(x.convoys).flatMap((c) => c.load).filter((l) => l === r).length).toBe(19);
      const w = s.winner!;
      turns.push(Math.round(s.turnNumber / s.players.length));
      const lists = Object.values(x.delivered);
      avg.livraisons += lists.flat().length / N;
      avg.gagnant += lists.filter((l) => l.includes(w)).length / N;
      avg.est += Number(x.east !== null) / N;
      avg.routes += Object.values(s.roads).filter((o) => o === w).length / N;
      avg.caches += s.board.tiles.filter((t) => t.hidden).length / N;
      avg.batiments += Object.values(s.buildings).filter((b) => b.owner === w).length / N;
      if (levels.length === 3) wins[levels[s.players[w].seat] as 'easy']++;
    }
    process.stderr.write(`Traversée : manches ${turns.sort((a, b) => a - b).join(' ')}\nMoyennes : ${JSON.stringify(avg, (_, v) => (typeof v === 'number' ? +v.toFixed(2) : v))}\nVictoires : ${JSON.stringify(wins)}\n`);
    expect(avg.gagnant).toBeGreaterThan(1);
  }, 120_000);
});
