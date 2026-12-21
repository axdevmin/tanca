import { describe, expect, it } from 'vitest';
import {
  applyAction,
  autoPlay,
  createGame,
  edgeRoadable,
  edgeShippable,
  fateDeckCards,
  movableShips,
  roadAllowed,
  shipAllowed,
  GameError,
  longestRoadOf,
  validRoads,
  validSettlements,
  viewFor,
} from '../src/shared/engine';
import type { GameState } from '../src/shared/types';
import { SCENARIOS } from '../src/shared/scenarios';
import { resTotal } from '../src/shared/types';

const T0 = 1_700_000_000_000;
const players = [
  { seat: 0, name: 'Axel', color: '#f58b35' },
  { seat: 1, name: 'Léa', color: '#3d8fe6' },
  { seat: 2, name: 'Marc', color: '#f7f3ea' },
];

function setupDone(seed = 42): GameState {
  let s = createGame(players, seed, T0);
  let guard = 0;
  while (s.phase === 'setup' && guard++ < 20) {
    const p = s.current;
    s = applyAction(s, p, { type: 'placeSettlement', vertex: validSettlements(s, p)[0] }, T0).state;
    s = applyAction(s, p, { type: 'placeRoad', edge: validRoads(s, p)[0] }, T0).state;
  }
  return s;
}

describe('plateau', () => {
  it('génère 19 cases, 54 sommets, 72 arêtes et 9 ports', () => {
    const s = createGame(players, 1, T0);
    expect(s.board.tiles).toHaveLength(19);
    expect(s.board.vertices).toHaveLength(54);
    expect(s.board.edges).toHaveLength(72);
    expect(s.board.ports).toHaveLength(9);
    expect(s.board.tiles.filter((t) => t.terrain === 'desert')).toHaveLength(1);
    expect(s.board.vertices.filter((v) => v.port !== null)).toHaveLength(18);
  });

  it('ne met jamais deux 6/8 côte à côte', () => {
    for (let seed = 1; seed < 40; seed++) {
      const s = createGame(players, seed, T0);
      const hot = s.board.tiles.filter((t) => t.number === 6 || t.number === 8);
      for (const a of hot)
        for (const b of hot) {
          if (a === b) continue;
          const shared = a.vertices.filter((v) => b.vertices.includes(v));
          expect(shared.length).toBeLessThan(2);
        }
    }
  });
});

describe('mise en place', () => {
  it('suit l’ordre en serpent et donne les ressources de la seconde colonie', () => {
    let s = createGame(players, 7, T0);
    const order: number[] = [];
    while (s.phase === 'setup') {
      const p = s.current;
      order.push(p);
      s = applyAction(s, p, { type: 'placeSettlement', vertex: validSettlements(s, p)[0] }, T0).state;
      s = applyAction(s, p, { type: 'placeRoad', edge: validRoads(s, p)[0] }, T0).state;
    }
    expect(order).toEqual([0, 1, 2, 2, 1, 0]);
    expect(s.phase).toBe('main');
    expect(s.current).toBe(0);
    expect(s.players.some((p) => resTotal(p.resources) > 0)).toBe(true);
  });

  it('refuse un coup hors de son tour et la règle de distance', () => {
    const s = createGame(players, 3, T0);
    expect(() => applyAction(s, 1, { type: 'placeSettlement', vertex: 0 }, T0)).toThrow(GameError);
    const s2 = applyAction(s, 0, { type: 'placeSettlement', vertex: 0 }, T0).state;
    const neighbor = s2.board.vertices[0].neighbors[0];
    expect(validSettlements(s2, 1)).not.toContain(neighbor);
  });
});

describe('tour de jeu', () => {
  it('lance les dés puis passe la main', () => {
    let s = setupDone();
    expect(() => applyAction(s, 0, { type: 'endTurn' }, T0)).toThrow(/dés/);
    s = applyAction(s, 0, { type: 'roll' }, T0).state;
    if (s.pending?.kind === 'discard') return; // tirage improbable, le test de 7 le couvre
    if (s.pending?.kind === 'robber') {
      const tile = s.board.tiles.find((t) => t.id !== s.robber)!;
      const victims = s.board.tiles[tile.id].vertices.map((v) => s.buildings[v]?.owner).filter((o) => o !== undefined && o !== 0);
      s = applyAction(s, 0, { type: 'moveRobber', tile: tile.id, victim: victims.length ? (victims[0] as number) : null }, T0).state;
    }
    s = applyAction(s, 0, { type: 'endTurn' }, T0).state;
    expect(s.current).toBe(1);
    expect(s.turnNumber).toBe(2);
  });

  it('un 7 fait défausser les mains de plus de 7 cartes', () => {
    let s = setupDone();
    s.players[1].resources = { wood: 4, brick: 4, sheep: 1, wheat: 0, ore: 0 };
    // Force un 7 en cherchant une graine qui le donne.
    for (let seed = 0; seed < 500; seed++) {
      const r = applyAction({ ...s, rng: seed }, 0, { type: 'roll' }, T0).state;
      if (r.dice![0] + r.dice![1] === 7) {
        s = r;
        break;
      }
    }
    expect(s.pending).toEqual({ kind: 'discard', amounts: expect.objectContaining({ 1: 4 }) });
    expect(() => applyAction(s, 1, { type: 'discard', resources: { wood: 3 } }, T0)).toThrow(/exactement 4/);
    s = applyAction(s, 1, { type: 'discard', resources: { wood: 2, brick: 2 } }, T0).state;
    const pend = s.pending;
    if (pend?.kind === 'discard') {
      for (const who of Object.keys(pend.amounts).map(Number)) {
        const p = s.players[who].resources;
        const need = pend.amounts[who];
        const drop: Record<string, number> = {};
        let left = need;
        for (const k of ['wood', 'brick', 'sheep', 'wheat', 'ore'] as const) {
          const n = Math.min(p[k], left);
          if (n) drop[k] = n;
          left -= n;
        }
        s = applyAction(s, who, { type: 'discard', resources: drop }, T0).state;
      }
    }
    expect(s.pending?.kind).toBe('robber');
  });

  it('échange avec la banque à 4:1', () => {
    let s = setupDone();
    s.rolled = true;
    s.players[0].resources = { wood: 4, brick: 0, sheep: 0, wheat: 0, ore: 0 };
    // Sans port pour le bois, le taux est de 4 ou moins.
    s = applyAction(s, 0, { type: 'bankTrade', give: 'wood', get: 'ore' }, T0).state;
    expect(s.players[0].resources.ore).toBe(1);
  });

  it('négocie entre joueurs', () => {
    let s = setupDone();
    s.rolled = true;
    s.players[0].resources = { wood: 2, brick: 0, sheep: 0, wheat: 0, ore: 0 };
    s.players[1].resources = { wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 1 };
    s = applyAction(s, 0, { type: 'offerTrade', give: { wood: 2 }, get: { ore: 1 } }, T0).state;
    s = applyAction(s, 1, { type: 'respondTrade', accept: true }, T0).state;
    expect(() => applyAction(s, 0, { type: 'confirmTrade', with: 2 }, T0)).toThrow();
    s = applyAction(s, 0, { type: 'confirmTrade', with: 1 }, T0).state;
    expect(s.players[0].resources.ore).toBe(1);
    expect(s.players[1].resources.wood).toBe(2);
    expect(s.trade).toBeNull();
  });
});

describe('route la plus longue', () => {
  it('compte une chaîne et se coupe sur une colonie adverse', () => {
    const s = createGame(players, 5, T0);
    s.phase = 'main';
    // Chemin de 5 arêtes le long du bord d'une case puis de la suivante.
    const t = s.board.tiles[0];
    const path = t.edges.slice(0, 5);
    path.forEach((e) => (s.roads[e] = 0));
    expect(longestRoadOf(s, 0)).toBe(5);
    const e2 = s.board.edges[path[2]];
    s.buildings[e2.a] = { owner: 1, kind: 'settlement' };
    expect(longestRoadOf(s, 0)).toBeLessThan(5);
  });
});

describe('délai dépassé', () => {
  it('joue la mise en place à la place du joueur absent', () => {
    const s = createGame(players, 9, T0);
    const r = autoPlay(s, T0 + 25 * 3600e3);
    expect(Object.keys(r.state.buildings)).toHaveLength(1);
    expect(Object.keys(r.state.roads)).toHaveLength(1);
    expect(r.state.current).toBe(1);
  });

  it('lance les dés et passe le tour', () => {
    const s = setupDone();
    const r = autoPlay(s, T0 + 25 * 3600e3);
    expect(r.state.current).toBe(1);
    expect(r.state.pending).toBeNull();
  });
});

describe('vue', () => {
  it('cache la main des adversaires et la pioche', () => {
    const s = setupDone();
    const v = viewFor(s, 0);
    expect(v.players[0].resources).not.toBeNull();
    expect(v.players[1].resources).toBeNull();
    expect((v as unknown as Record<string, unknown>).devDeck).toBeUndefined();
    expect((v as unknown as Record<string, unknown>).rng).toBeUndefined();
  });
});

describe('plateau classique', () => {
  it('est identique d’une partie à l’autre et sans 6/8 voisins', () => {
    const a = createGame(players, 1, T0, { board: 'classic' });
    const b = createGame(players, 999, T0, { board: 'classic' });
    expect(a.board.tiles.map((t) => [t.terrain, t.number])).toEqual(b.board.tiles.map((t) => [t.terrain, t.number]));
    expect(a.board.ports.map((p) => [p.kind, p.edge])).toEqual(b.board.ports.map((p) => [p.kind, p.edge]));
    const hot = a.board.tiles.filter((t) => t.number === 6 || t.number === 8);
    for (const x of hot) for (const y of hot) if (x !== y) expect(x.vertices.filter((v) => y.vertices.includes(v)).length).toBeLessThan(2);
    expect(a.board.tiles.find((t) => t.q === 0 && t.r === 0)!.terrain).toBe('desert');
  });
});

describe('échange automatique', () => {
  it('se conclut dès la première acceptation', () => {
    let s = setupDone();
    s.rolled = true;
    s.players[0].resources = { wood: 1, brick: 0, sheep: 0, wheat: 0, ore: 0 };
    s.players[1].resources = { wood: 0, brick: 0, sheep: 0, wheat: 1, ore: 0 };
    s = applyAction(s, 0, { type: 'offerTrade', give: { wood: 1 }, get: { wheat: 1 }, auto: true }, T0).state;
    s = applyAction(s, 1, { type: 'respondTrade', accept: true }, T0).state;
    expect(s.trade).toBeNull();
    expect(s.players[0].resources.wheat).toBe(1);
    expect(s.players[1].resources.wood).toBe(1);
  });
});

describe('Paquet du destin', () => {
  it('suit la répartition des deux dés et se rebat au Nouvel An', () => {
    let s = createGame(players, 5, T0, { dice: 'deck' });
    expect(s.fateDeck).toHaveLength(37);
    expect(s.fateDeck!.slice(0, 5)).toContain(0);
    // 32 tirages au plus avant la carte Nouvel An : la répartition est exacte.
    const counts = Array(13).fill(0);
    const deck = [...s.fateDeck!];
    while (deck.length && deck[deck.length - 1] !== 0) counts[deck.pop()!]++;
    const full = Array(13).fill(0);
    for (const c of fateDeckCards()) full[c]++;
    for (let n = 2; n <= 12; n++) expect(counts[n]).toBeLessThanOrEqual(full[n]);
    expect(full[7]).toBe(6);
    expect(full[2]).toBe(1);
    expect(viewFor(s, 0)).not.toHaveProperty('fateDeck');
    while (s.phase === 'setup') s = autoPlay(s, T0).state;
    const before = s.fateDeck!.length;
    s = applyAction(s, s.current, { type: 'roll' }, T0).state;
    expect(s.fateDeck!.length).toBe(before - 1);
  });
});

describe('Grande tablée', () => {
  const six = Array.from({ length: 6 }, (_, i) => ({ seat: i, name: `P${i}`, color: '#fff' }));
  it('utilise le grand plateau et les réserves agrandies', () => {
    const s = createGame(six, 9, T0);
    expect(s.board.tiles).toHaveLength(30);
    expect(s.board.tiles.filter((t) => t.terrain === 'desert')).toHaveLength(2);
    expect(s.board.ports).toHaveLength(11);
    expect(new Set(s.board.ports.flatMap((p) => [s.board.edges[p.edge].a, s.board.edges[p.edge].b])).size).toBe(22);
    expect(s.devDeck).toHaveLength(34);
    expect(s.bank.wood).toBe(24);
    const nums = s.board.tiles.map((t) => t.number).filter((n) => n !== null).sort((a, b) => a! - b!);
    expect(nums).toHaveLength(28);
    const hot = s.board.tiles.filter((t) => t.number === 6 || t.number === 8);
    for (const x of hot) for (const y of hot) if (x !== y) expect(x.vertices.filter((v) => y.vertices.includes(v)).length).toBeLessThan(2);
  });

  it('ouvre une phase de construction spéciale après chaque tour', () => {
    let s = createGame(six, 9, T0);
    // Mise en place automatique.
    while (s.phase === 'setup') s = autoPlay(s, T0).state;
    s.rolled = true;
    s.pending = null;
    s.players.forEach((p) => (p.resources = { wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 }));
    s.players[2].resources = { wood: 0, brick: 0, sheep: 1, wheat: 1, ore: 1 };
    s.players[4].resources = { wood: 0, brick: 0, sheep: 1, wheat: 1, ore: 1 };
    s = applyAction(s, 0, { type: 'endTurn' }, T0).state;
    // Le joueur 1 ne peut rien construire : il passe d'office.
    expect(s.specialBuild).toBeTruthy();
    expect(s.current).toBe(2);
    expect(() => applyAction(s, 2, { type: 'bankTrade', give: 'sheep', get: 'ore' }, T0)).toThrow();
    s = applyAction(s, 2, { type: 'buyDev' }, T0).state;
    s = applyAction(s, 2, { type: 'endTurn' }, T0).state;
    expect(s.current).toBe(4);
    s = applyAction(s, 4, { type: 'endTurn' }, T0).state;
    expect(s.specialBuild).toBeNull();
    expect(s.current).toBe(1);
    expect(s.rolled).toBe(false);
    // La carte achetée en phase spéciale se joue au tour suivant du joueur.
    expect(s.players[2].dev[0].boughtOnTurn).toBeLessThan(s.turnNumber);
  });
});

describe('Archipel', () => {
  const three = Array.from({ length: 3 }, (_, i) => ({ seat: i, name: `P${i}`, color: '#fff' }));
  const fresh = (scenario: 'shores' | 'fourIslands' | 'unknown', seed = 3) => createGame(three, seed, T0, { scenario, vpToWin: SCENARIOS[scenario].vp });

  it('génère les cartes des trois scénarios', () => {
    const a = fresh('shores');
    expect(new Set(a.board.tiles.filter((t) => t.terrain !== 'sea').map((t) => t.island)).size).toBe(4);
    expect(a.board.ports).toHaveLength(9);
    expect(a.board.tiles[a.robber].terrain).toBe('desert');
    expect(a.board.tiles[a.pirate!].terrain).toBe('sea');
    expect(a.board.tiles.filter((t) => t.terrain === 'gold')).toHaveLength(1);
    const b = fresh('fourIslands');
    expect(new Set(b.board.tiles.filter((t) => t.terrain !== 'sea').map((t) => t.island)).size).toBe(4);
    const c = fresh('unknown');
    expect(c.board.tiles.filter((t) => t.hidden)).toHaveLength(22);
    const view = viewFor(c, 0);
    expect(view.board.tiles.filter((t) => t.terrain === 'fog' && t.number === null)).toHaveLength(22);
    // Mise en place limitée à l'île de départ.
    for (const v of validSettlements(a, 0)) expect(a.board.vertices[v].tiles.some((t) => a.board.tiles[t].start)).toBe(true);
  });

  it('navires : depuis une colonie côtière, jamais au bout d’une route, déplaçables au bout ouvert', () => {
    let tested = 0;
    for (let seed = 1; seed <= 15 && !tested; seed++) {
    let s = fresh('shores', seed);
    while (s.phase === 'setup') s = autoPlay(s, T0).state;
    s.pending = null;
    s.rolled = true;
    const p = s.current;
    // Une colonie côtière du joueur.
    const coast = Object.entries(s.buildings)
      .filter(([, b]) => b.owner === p)
      .map(([v]) => Number(v))
      .find((v) => s.board.vertices[v].edges.some((e) => edgeShippable(s, e)));
    if (coast === undefined) continue; // pas de colonie côtière pour cette graine
    const e1 = s.board.vertices[coast].edges.find((e) => shipAllowed(s, p, e));
    if (e1 === undefined) continue;
    s.players[p].resources = { wood: 5, brick: 5, sheep: 5, wheat: 0, ore: 0 };
    s = applyAction(s, p, { type: 'placeShip', edge: e1 }, T0).state;
    expect(s.ships![e1]).toBe(p);
    // Navire construit ce tour : il ne bouge pas.
    expect(movableShips(s, p)).not.toContain(e1);
    // Une route ne prolonge pas un navire : au bout du navire, sans colonie, aucune route n'est possible.
    const far = s.board.edges[e1].a === coast ? s.board.edges[e1].b : s.board.edges[e1].a;
    const viaShipOnly = s.board.vertices[far].edges.filter((e) => e !== e1 && edgeRoadable(s, e));
    for (const e of viaShipOnly) {
      const other = s.board.edges[e].a === far ? s.board.edges[e].b : s.board.edges[e].a;
      const linked = s.buildings[other]?.owner === p || s.board.vertices[other].edges.some((x) => x !== e && s.roads[x] === p);
      if (!linked) expect(roadAllowed(s, p, e)).toBe(false);
    }
    s = applyAction(s, p, { type: 'endTurn' }, T0).state;
    while (s.current !== p) {
      s.rolled = true;
      s.pending = null;
      s = applyAction(s, s.current, { type: 'endTurn' }, T0).state;
    }
    s.rolled = true;
    expect(movableShips(s, p)).toContain(e1);
    const target = s.board.edges.map((e) => e.id).find((e) => e !== e1 && shipAllowed(s, p, e, e1));
    if (target === undefined) continue;
    s = applyAction(s, p, { type: 'moveShip', from: e1, to: target }, T0).state;
    expect(s.ships![target]).toBe(p);
    expect(s.ships![e1]).toBeUndefined();
    expect(() => applyAction(s, p, { type: 'moveShip', from: target, to: e1 }, T0)).toThrow();
    tested++;
    }
    expect(tested).toBe(1);
  });

  it('or : choix d’une ressource à la production', () => {
    let s = fresh('shores');
    while (s.phase === 'setup') s = autoPlay(s, T0).state;
    const gold = s.board.tiles.find((t) => t.terrain === 'gold')!;
    s.buildings[gold.vertices[0]] = { owner: 1, kind: 'city' };
    s.pending = null;
    s.rolled = false;
    s.current = 0;
    // On force le résultat en réglant le dé via l'historique : on rejoue jusqu'au bon numéro.
    for (let i = 0; i < 400; i++) {
      const r = applyAction(s, 0, { type: 'roll' }, T0).state;
      if (r.dice![0] + r.dice![1] === gold.number) {
        s = r;
        break;
      }
      s.rng = r.rng;
    }
    expect(s.pending).toEqual({ kind: 'gold', amounts: { 1: 2 } });
    expect(() => applyAction(s, 0, { type: 'endTurn' }, T0)).toThrow();
    const before = s.players[1].resources.ore;
    s = applyAction(s, 1, { type: 'pickGold', resources: { ore: 2 } }, T0).state;
    expect(s.players[1].resources.ore).toBe(before + 2);
    expect(s.pending).toBeNull();
  });

  it('brouillard : une route le long d’une case cachée la révèle', () => {
    let s = fresh('unknown');
    while (s.phase === 'setup') s = autoPlay(s, T0).state;
    const hidden = s.board.tiles.find((t) => t.hidden)!;
    const edge = hidden.edges.find((e) => edgeRoadable(s, e) || edgeShippable(s, e));
    if (edge === undefined) return;
    s.rolled = true;
    s.pending = null;
    const p = s.current;
    // Pose directe (on contourne la règle de connexion pour tester la révélation).
    const r = applyAction({ ...s, roads: { ...s.roads }, buildings: { ...s.buildings, [s.board.edges[edge].a]: { owner: p, kind: 'settlement' } }, players: s.players.map((pl, i) => (i === p ? { ...pl, resources: { wood: 2, brick: 2, sheep: 2, wheat: 0, ore: 0 } } : pl)) }, p, edgeRoadable(s, edge) ? { type: 'placeRoad', edge } : { type: 'placeShip', edge }, T0);
    expect(r.state.board.tiles[hidden.id].hidden).toBe(false);
    expect(r.events.some((e) => e.type === 'reveal')).toBe(true);
  });
});
