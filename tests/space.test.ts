import { describe, expect, it } from 'vitest';
import { applyAction, autoPlay, createGame, publicPoints, validSettlements, viewFor } from '../src/shared/engine';
import { flightMap, flightsOf, isSite, lanes, shipsOf } from '../src/shared/space';
import { RESOURCES, type GameState } from '../src/shared/types';
import type { BotLevel } from '../src/shared/bots';
import { simulate } from './simulate';

const T0 = 1_700_000_000_000;
const seats = [0, 1, 2].map((seat) => ({ seat, name: `J${seat}`, color: '#fff' }));

/** Partie lancée, dés déjà jetés, main pleine pour le joueur actif. */
function started(seed = 4): GameState {
  let s = createGame(seats, seed, T0, { scenario: 'stars', vpToWin: 12 });
  while (s.phase === 'setup') s = applyAction(s, s.current, { type: 'placeSettlement', vertex: validSettlements(s, s.current)[0] }, T0).state;
  s = structuredClone(s);
  s.rolled = true;
  for (const r of RESOURCES) s.players[s.current].resources[r] = 6;
  return s;
}

describe('Constellations', () => {
  it('la carte : dix systèmes de trois planètes, dont six cachés', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const s = createGame(seats, seed, T0, { scenario: 'stars' });
      const planets = s.board.tiles.filter((t) => t.island !== null);
      expect(planets).toHaveLength(30);
      expect(planets.filter((t) => t.hidden)).toHaveLength(18);
      expect(planets.every((t) => t.number)).toBe(true);
      expect(s.board.tiles.filter((t) => t.pirates)).toHaveLength(4);
      // Douze places visibles, trois par système.
      expect(s.board.vertices.filter((v) => isSite(s, v.id))).toHaveLength(12);
      // Tout l'espace est relié, et le trou de ver aussi.
      expect(flightMap(s.board, 0).size).toBe(s.board.vertices.length);
      const [a, b] = s.board.wormhole!;
      expect(lanes(s.board, a)).toContain(b);
      expect(s.board.vertices[a].neighbors).not.toContain(b);
    }
  });

  it('la mise en place donne une base, une station et un vaisseau', () => {
    const s = started();
    for (let p = 0; p < 3; p++) {
      expect(publicPoints(s, p)).toBe(3);
      expect(shipsOf(s, p)).toHaveLength(1);
    }
    expect(Object.keys(s.roads)).toHaveLength(0);
  });

  it('un vaisseau vole de 3 pas, en plusieurs fois, puis attend le tour suivant', () => {
    let s = started();
    const p = s.current;
    const ship = shipsOf(s, p)[0];
    const map = flightMap(s.board, ship.at);
    const far = [...map].find(([, x]) => x.d === 4)![0];
    expect(() => applyAction(s, p, { type: 'flyShip', ship: ship.id, to: far }, T0)).toThrow('Trop loin');
    const near = flightsOf(s, ship).find((v) => map.get(v)!.d === 1)!;
    s = applyAction(s, p, { type: 'flyShip', ship: ship.id, to: near }, T0).state;
    expect(shipsOf(s, p)[0].used).toBe(1);
    s.pending = null;
    s = applyAction(s, p, { type: 'upgrade', kind: 'engine' }, T0).state;
    expect(Math.max(...flightsOf(s, shipsOf(s, p)[0]).map((v) => flightMap(s.board, near).get(v)!.d))).toBe(3);
    expect(() => applyAction(s, (p + 1) % 3, { type: 'flyShip', ship: ship.id, to: near }, T0)).toThrow();
  });

  it('explorer dévoile tout le système et donne une ressource au choix ; la vue garde le secret', () => {
    let s = started();
    const p = s.current;
    const v = viewFor(s, p);
    const secret = v.board.tiles.filter((t) => t.hidden);
    expect(secret.every((t) => t.terrain === 'fog' && t.number === null && t.pirates === undefined)).toBe(true);
    const hidden = s.board.tiles.find((t) => t.hidden)!;
    const ship = s.space!.ships.find((x) => x.owner === p)!;
    const edge = s.board.vertices.find((x) => x.tiles.includes(hidden.id) && x.neighbors.some((n) => !s.board.vertices[n].tiles.some((t) => s.board.tiles[t].hidden)))!;
    ship.at = edge.neighbors.find((n) => !s.board.vertices[n].tiles.some((t) => s.board.tiles[t].hidden))!;
    s = applyAction(s, p, { type: 'flyShip', ship: ship.id, to: edge.id }, T0).state;
    expect(s.board.tiles.filter((t) => t.island === hidden.island).every((t) => !t.hidden)).toBe(true);
    expect(s.pending).toEqual({ kind: 'gold', amounts: { [p]: 1 } });
    s = applyAction(s, p, { type: 'pickGold', resources: { ore: 1 } }, T0).state;
    expect(s.pending).toBeNull();
  });

  it('les pirates bloquent la place jusqu’à ce que les boucliers suffisent, et rapportent 1 point', () => {
    let s = started();
    const p = s.current;
    const lair = s.board.tiles.find((t) => t.pirates === 1)!;
    for (const t of s.board.tiles) if (t.island === lair.island) t.hidden = false;
    const planets = (v: number) => s.board.vertices[v].tiles.filter((t) => s.board.tiles[t].island !== null).length;
    const spot = lair.vertices.find((v) => planets(v) === 2)!;
    s.space!.ships.find((x) => x.owner === p)!.at = spot;
    expect(() => applyAction(s, p, { type: 'placeSettlement', vertex: spot }, T0)).toThrow('Une base se fonde');
    const before = publicPoints(s, p);
    s = applyAction(s, p, { type: 'upgrade', kind: 'shield' }, T0).state;
    expect(publicPoints(s, p)).toBe(before + 1);
    s = applyAction(s, p, { type: 'placeSettlement', vertex: spot }, T0).state;
    // Troisième système : pas encore assez pour le Grand explorateur.
    expect(publicPoints(s, p)).toBe(before + 2);
    expect(shipsOf(s, p)).toHaveLength(0);
  });

  it('le journal parle la langue de l’espace', () => {
    let s = started();
    s = applyAction(s, s.current, { type: 'bankTrade', give: 'wood', get: 'ore' }, T0).state;
    expect(s.log.at(-1)!.text).toContain('4 vivres contre 1 métal');
  });

  it('le délai dépassé joue toujours quelque chose', () => {
    let s = createGame(seats, 9, T0, { scenario: 'stars' });
    for (let i = 0; i < 40; i++) s = autoPlay(s, T0 + i).state;
    expect(s.phase).toBe('main');
    expect(s.turnNumber).toBeGreaterThan(5);
  });

  it('les bots terminent, cartes conservées, et le difficile domine', () => {
    const turns: number[] = [];
    const sum = { bases: 0, stations: 0, medals: 0, explorer: 0, army: 0, seen: 0, engines: 0, shields: 0 };
    const wins: Record<BotLevel, number> = { easy: 0, medium: 0, hard: 0 };
    const mixes: BotLevel[][] = [['hard', 'medium', 'easy'], ['hard', 'hard', 'medium', 'medium'], ['medium', 'hard']];
    for (let seed = 1; seed <= 60; seed++) {
      const mix = mixes[seed % 3];
      const { s } = simulate(mix, seed, 'random', 12, 'dice', 'stars');
      expect(s.phase).toBe('ended');
      for (const r of RESOURCES) expect(s.players.reduce((n, p) => n + p.resources[r], s.bank[r])).toBe(19);
      const w = s.winner!;
      if (seed % 3 === 0) wins[mix[s.players[w].seat]]++;
      turns.push(Math.round(s.turnNumber / mix.length));
      const mine = Object.values(s.buildings).filter((b) => b.owner === w);
      sum.bases += mine.filter((b) => b.kind === 'settlement').length;
      sum.stations += mine.filter((b) => b.kind === 'city').length;
      sum.medals += s.space!.medals[w] ?? 0;
      sum.explorer += +(s.longestRoad?.player === w);
      sum.army += +(s.largestArmy?.player === w);
      sum.engines += s.space!.engines[w] ?? 0;
      sum.shields += s.space!.shields[w] ?? 0;
      sum.seen += s.board.tiles.filter((t) => t.island !== null && !t.hidden && !t.start).length / 3;
    }
    process.stderr.write(`Constellations : manches ${turns.sort((a, b) => a - b).join(' ')}\nMoyennes du gagnant : ${JSON.stringify(Object.fromEntries(Object.entries(sum).map(([k, v]) => [k, +(v / 60).toFixed(2)])))}\nVictoires (difficile, moyen, facile à trois) : ${JSON.stringify(wins)}\n`);
    expect(wins.hard + wins.medium).toBeGreaterThan(wins.easy * 3);
  }, 120_000);
});
