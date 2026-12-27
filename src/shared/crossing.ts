// Grande traversée : mode propre à Tanca. Une longue terre d'ouest en est, un convoi par
// joueur qui roule sur les routes de tous, et six bourgs qui attendent chacun leur livraison.

import { RESOURCES, type Action, type Board, type CrossingState, type GameState, type ResMap, type Resource, type Tile } from './types';
import { assert, type BoardLike, type Ctx, fmtRes, log, name, pay } from './engine';
import type { Rng } from './board';

/** Tronçons de route parcourus par tour ; un blé en ajoute deux, une fois par tour. */
export const CONVOY_STEPS = 3;
export const CONVOY_FED = 2;
export const CONVOY_LOAD = 3;
export const FEED_COST = { wheat: 1 } satisfies Partial<ResMap>;
export const FIRST_POINTS = 2;
export const NEXT_POINTS = 1;
export const EAST_POINTS = 2;
/** La terre est longue : chacun a plus de routes que d'habitude. */
export const CROSSING_ROADS = 20;
/** Une simple piste : la route ne coûte que du bois. */
export const TRAIL_COST: Partial<ResMap> = { wood: 1 };

/** Noms des bourgs, d'ouest en est. */
const TOWNS = ['Bellerive', 'Trois-Puits', 'Combe-Rousse', 'Hautevent', 'Pierrelune', 'Port-Levant'];

export function initCrossing(s: GameState, rng: Rng) {
  const towns = s.board.tiles.filter((t) => t.town !== undefined).sort((a, b) => a.x - b.x || a.y - b.y);
  // Chaque ressource est demandée une fois, et l'une d'elles deux fois.
  const wants = rng.shuffle([...RESOURCES, rng.pick(RESOURCES)]);
  towns.forEach((t, i) => (t.town = { name: TOWNS[i], wants: wants[i] }));
  s.crossing = { convoys: {}, delivered: Object.fromEntries(towns.map((t) => [t.id, []])), east: null };
}

/** Le convoi attend devant la première colonie de son joueur. */
export function parkConvoy(s: GameState, p: number, vertex: number) {
  if (s.crossing && !s.crossing.convoys[p]) s.crossing.convoys[p] = { at: vertex, load: [], used: 0, fed: false, paid: [] };
}

// ───────────────────────── Requêtes ─────────────────────────

type Land = Pick<BoardLike, 'board' | 'buildings' | 'roads'> & { crossing?: CrossingState };

export const townsOf = (board: Board) => board.tiles.filter((t) => t.town);
/** Bourgs que le joueur n'a pas encore livrés. */
export const townsLeft = (g: Land, p: number) => townsOf(g.board).filter((t) => !g.crossing!.delivered[t.id].includes(p));
export const crossingPoints = (s: { crossing?: Pick<CrossingState, 'delivered' | 'east'> }, p: number) =>
  !s.crossing ? 0 : Object.values(s.crossing.delivered).reduce((n, list) => n + (list[0] === p ? FIRST_POINTS : list.includes(p) ? NEXT_POINTS : 0), 0) + (s.crossing.east === p ? EAST_POINTS : 0);
export const stepsOf = (g: Land, p: number) => {
  const c = g.crossing!.convoys[p];
  return c ? CONVOY_STEPS + (c.fed ? CONVOY_FED : 0) - c.used : 0;
};

/** Côte est : les derniers coins de la terre. */
export function eastShore(board: Board): number[] {
  const end = Math.max(...board.tiles.filter((t) => t.terrain !== 'sea').map((t) => t.x));
  return board.vertices.filter((v) => v.x > end + 0.4 && v.tiles.some((t) => board.tiles[t].terrain !== 'sea')).map((v) => v.id);
}

/** On charge dans une de ses colonies ou villes, à l'ouest ou au bord d'un bourg (un relais). */
export function depot(g: Land, p: number, v: number): boolean {
  return g.buildings[v]?.owner === p && g.board.vertices[v].tiles.some((t) => g.board.tiles[t].start || g.board.tiles[t].town);
}

/** Ce que les bourgs attendent encore de ce joueur : le convoi ne prend rien d'autre. */
export function demand(g: Land, p: number): ResMap {
  const out: ResMap = { wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 };
  for (const t of townsLeft(g, p)) out[t.town!.wants]++;
  return out;
}

export interface Stop {
  d: number;
  prev: number | null;
  /** Joueurs à qui payer un péage pour venir jusqu'ici. */
  tolls: number[];
}

/** Où un convoi peut aller par les routes, et à quel prix. Un trajet sans péage passe avant un trajet payant. */
export function convoyMap(g: Land, p: number, max: number, purse = Infinity): Map<number, Stop> {
  const c = g.crossing!.convoys[p];
  const run = (free: boolean) => {
    const out = new Map<number, Stop>([[c.at, { d: 0, prev: null, tolls: [] }]]);
    const queue = [c.at];
    while (queue.length) {
      const v = queue.shift()!;
      const here = out.get(v)!;
      if (here.d >= max) continue;
      for (const e of g.board.vertices[v].edges) {
        const owner = g.roads[e];
        if (owner === undefined) continue;
        const due = owner !== p && !c.paid.includes(owner) && !here.tolls.includes(owner);
        if (due && (free || here.tolls.length >= purse)) continue;
        const edge = g.board.edges[e];
        const to = edge.a === v ? edge.b : edge.a;
        if (out.has(to)) continue;
        out.set(to, { d: here.d + 1, prev: v, tolls: due ? [...here.tolls, owner] : here.tolls });
        queue.push(to);
      }
    }
    return out;
  };
  const all = run(false);
  // Le trajet gratuit garde ses propres étapes : on ne mélange pas les deux cartes.
  const free = run(true);
  const best = new Map<number, Stop>();
  for (const v of all.keys()) best.set(v, free.get(v) ?? all.get(v)!);
  routes.set(best, { free, all });
  return best;
}
const routes = new WeakMap<Map<number, Stop>, { free: Map<number, Stop>; all: Map<number, Stop> }>();

export function convoyPath(map: Map<number, Stop>, to: number): number[] {
  const { free, all } = routes.get(map)!;
  const from = free.has(to) ? free : all;
  const path = [to];
  while (from.get(path[0])!.prev !== null) path.unshift(from.get(path[0])!.prev!);
  return path;
}

/** Arrêts possibles ce tour. */
export const convoyStops = (g: Land, p: number, cards: number) => {
  const map = convoyMap(g, p, stepsOf(g, p), cards);
  return [...map.keys()].filter((v) => v !== g.crossing!.convoys[p].at).map((v) => ({ v, ...map.get(v)! }));
};

// ───────────────────────── Actions ─────────────────────────

/** Vrai si l'action appartient à ce mode et a été jouée. */
export function crossingMain(ctx: Ctx, action: Action): boolean {
  const { s, player, now, ev } = ctx;
  const c = s.crossing!.convoys[player];
  const hand = s.players[player].resources;
  switch (action.type) {
    case 'moveConvoy': {
      assert(s.board.vertices[action.to] && action.to !== c.at, 'Choisis une autre étape.');
      const map = convoyMap(s, player, stepsOf(s, player), RESOURCES.reduce((n, r) => n + hand[r], 0));
      assert(map.has(action.to), 'Ton convoi roule sur les routes, et pas si loin ce tour-ci.');
      const path = convoyPath(map, action.to);
      for (const owner of map.get(action.to)!.tolls) {
        // Le péage prend la ressource que l'on a en plus grand nombre.
        const r = RESOURCES.reduce((a, b) => (hand[b] > hand[a] ? b : a));
        hand[r]--;
        s.players[owner].resources[r]++;
        c.paid.push(owner);
        ev.push({ type: 'toll', from: player, to: owner });
        log(s, now, `${name(s, player)} paie le péage à ${name(s, owner)} : ${fmtRes({ [r]: 1 }, s)}.`, { player });
      }
      c.used += path.length - 1;
      c.at = action.to;
      ev.push({ type: 'convoy', path, player });
      for (const v of path.slice(1)) deliver(ctx, v);
      if (s.crossing!.east === null && path.some((v) => eastShore(s.board).includes(v))) {
        s.crossing!.east = player;
        ev.push({ type: 'east', at: path.find((v) => eastShore(s.board).includes(v))!, player });
        log(s, now, `${name(s, player)} atteint le Bout du monde : ${EAST_POINTS} points.`, { player });
      }
      return true;
    }
    case 'loadConvoy': {
      // On choisit tout le chargement d'un coup : ce qui n'y est plus revient en main.
      const room = demand(s, player);
      const want = Object.fromEntries(RESOURCES.map((r) => [r, action.resources[r] ?? 0])) as ResMap;
      const had = Object.fromEntries(RESOURCES.map((r) => [r, c.load.filter((x) => x === r).length])) as ResMap;
      assert(depot(s, player, c.at), 'On charge dans une de tes colonies de l’ouest, ou au bord d’un bourg.');
      assert(RESOURCES.reduce((n, r) => n + want[r], 0) <= CONVOY_LOAD, `Le convoi porte ${CONVOY_LOAD} ressources au plus.`);
      assert(RESOURCES.some((r) => want[r] !== had[r]), 'Le convoi porte déjà cela.');
      assert(RESOURCES.every((r) => want[r] <= room[r]), 'Aucun bourg n’attend cela de toi.');
      assert(RESOURCES.every((r) => hand[r] + had[r] >= want[r]), 'Tu n’as pas ces ressources.');
      for (const r of RESOURCES) hand[r] += had[r] - want[r];
      c.load = RESOURCES.flatMap((r) => Array<Resource>(want[r]).fill(r));
      ev.push({ type: 'load', player, at: c.at });
      log(s, now, `${name(s, player)} ${c.load.length ? `charge son convoi : ${fmtRes(want, s)}` : 'vide son convoi'}.`, { player });
      deliver(ctx, c.at);
      return true;
    }
    case 'feedConvoy':
      assert(!c.fed, 'Une fois par tour.');
      pay(s, player, FEED_COST);
      c.fed = true;
      log(s, now, `${name(s, player)} nourrit son attelage : ${CONVOY_FED} étapes de plus.`, { player });
      return true;
  }
  return false;
}

/** Livre tout ce que les bourgs voisins attendent encore de ce joueur. */
function deliver(ctx: Ctx, v: number) {
  const { s, player, now, ev } = ctx;
  const x = s.crossing!;
  const c = x.convoys[player];
  for (const id of s.board.vertices[v].tiles) {
    const t: Tile = s.board.tiles[id];
    const at = t.town ? c.load.indexOf(t.town.wants) : -1;
    if (at < 0 || x.delivered[id].includes(player)) continue;
    const [r] = c.load.splice(at, 1) as [Resource];
    s.bank[r]++;
    x.delivered[id].push(player);
    const first = x.delivered[id].length === 1;
    const pts = first ? FIRST_POINTS : NEXT_POINTS;
    ev.push({ type: 'deliver', tile: id, player, first });
    log(s, now, `${name(s, player)} livre ${fmtRes({ [r]: 1 }, s)} à ${t.town!.name}${first ? ', en premier' : ''} : ${pts} point${pts > 1 ? 's' : ''}.`, { player });
  }
}

export function crossingNextTurn(s: GameState) {
  const c = s.crossing?.convoys[s.current];
  if (c) Object.assign(c, { used: 0, fed: false, paid: [] });
}
