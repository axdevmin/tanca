// Joueurs ordinateur. Un bot ne lit que ce qu'un humain verrait : sa propre main,
// le plateau, et les compteurs publics des autres (nombre de cartes, points visibles).
//
//  - facile : joue des coups valables, souvent au hasard, n'échange pas avec la banque ;
//  - moyen  : vise la meilleure intersection, construit dans un ordre sensé, échange
//             avec la banque pour finir une construction ;
//  - dur    : comme moyen, en pondérant les ressources rares, en visant les ports, en
//             gênant le meneur et en jouant ses cartes développement à bon escient.

import { Rng } from './board';
import {
  COSTS,
  countPieces,
  LIMITS,
  publicPoints,
  robberVictims,
  roadAllowed,
  settlementAllowed,
  tradeRate,
  validCities,
  validRoads,
  validSettlements,
} from './engine';
import { RESOURCES, TERRAIN_RESOURCE, resTotal, type Action, type GameState, type ResMap, type Resource } from './types';

export type BotLevel = 'easy' | 'medium' | 'hard';

export const BOT_LEVEL_LABEL: Record<BotLevel, string> = { easy: 'facile', medium: 'moyen', hard: 'difficile' };

const pips = (n: number | null) => (n === null ? 0 : 6 - Math.abs(7 - n));

/** Prochaine action du bot `p`, ou null s'il n'a rien à faire maintenant. */
export function botMove(s: GameState, p: number, level: BotLevel, rng: Rng): Action | null {
  if (s.phase === 'ended') return null;
  const pend = s.pending;

  if (pend?.kind === 'discard') {
    if (pend.amounts[p] === undefined) return null;
    return { type: 'discard', resources: chooseDiscard(s, p, pend.amounts[p], level, rng) };
  }
  if (s.trade && s.trade.from !== p && s.trade.responses[p] === undefined && s.current !== p) {
    return { type: 'respondTrade', accept: acceptTrade(s, p, level, rng) };
  }
  if (s.current !== p) return null;

  if (s.phase === 'setup') {
    if (s.setup!.need === 'settlement') return { type: 'placeSettlement', vertex: chooseSettlement(s, p, level, rng, validSettlements(s, p)) };
    return { type: 'placeRoad', edge: chooseRoad(s, p, level, rng) };
  }

  if (pend?.kind === 'robber') return chooseRobber(s, p, level, rng);
  if (pend?.kind === 'roadBuilding') return { type: 'placeRoad', edge: chooseRoad(s, p, level, rng) };
  if (s.trade?.from === p) return { type: 'cancelTrade' };

  const me = s.players[p];
  const playable = (card: string) => !s.devPlayedThisTurn && me.dev.some((d) => d.card === card && d.boughtOnTurn < s.turnNumber);

  // Phase de construction spéciale : construire si possible, sinon passer.
  if (s.specialBuild) return mainPhase(s, p, level, rng, () => false, true);

  if (!s.rolled) {
    if (playable('knight') && level !== 'easy' && (robberOnMe(s, p) || (level === 'hard' && wouldTakeArmy(s, p)))) return { type: 'playDev', card: 'knight' };
    if (playable('knight') && level === 'easy' && rng.next() < 0.3) return { type: 'playDev', card: 'knight' };
    return { type: 'roll' };
  }

  return mainPhase(s, p, level, rng, playable);
}

// ───────────────────────── Évaluation du plateau ─────────────────────────

/** Valeur relative de chaque ressource : les plus rares sur ce plateau valent plus. */
function resourceWeights(s: GameState, level: BotLevel): ResMap {
  const w: ResMap = { wood: 1, brick: 1, sheep: 1, wheat: 1, ore: 1 };
  if (level !== 'hard') return w;
  const supply: ResMap = { wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 };
  for (const t of s.board.tiles) {
    const r = TERRAIN_RESOURCE[t.terrain];
    if (r) supply[r] += pips(t.number);
  }
  const avg = RESOURCES.reduce((n, r) => n + supply[r], 0) / 5;
  for (const r of RESOURCES) w[r] = Math.min(1.6, Math.max(0.7, avg / Math.max(1, supply[r])));
  // En début de partie, bois et argile comptent plus ; ensuite blé et minerai.
  w.wheat *= 1.1;
  w.ore *= 1.05;
  return w;
}

function myProduction(s: GameState, p: number): ResMap {
  const prod: ResMap = { wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 };
  for (const [v, b] of Object.entries(s.buildings)) {
    if (b.owner !== p) continue;
    for (const t of s.board.vertices[Number(v)].tiles) {
      const tile = s.board.tiles[t];
      const r = TERRAIN_RESOURCE[tile.terrain];
      if (r) prod[r] += pips(tile.number) * (b.kind === 'city' ? 2 : 1);
    }
  }
  return prod;
}

function vertexScore(s: GameState, p: number, v: number, level: BotLevel): number {
  const w = resourceWeights(s, level);
  const prod = myProduction(s, p);
  const vert = s.board.vertices[v];
  let score = 0;
  const kinds = new Set<Resource>();
  for (const t of vert.tiles) {
    const tile = s.board.tiles[t];
    const r = TERRAIN_RESOURCE[tile.terrain];
    if (!r) continue;
    let val = pips(tile.number) * w[r];
    if (tile.id === s.robber) val *= 0.4;
    // Une ressource qu'on ne produit pas encore vaut davantage.
    if (level !== 'easy' && prod[r] === 0) val *= 1.25;
    score += val;
    kinds.add(r);
  }
  if (level !== 'easy') score += kinds.size * 0.8;
  if (vert.port !== null && level !== 'easy') {
    const kind = s.board.ports[vert.port].kind;
    if (kind === 'any') score += level === 'hard' ? 1.5 : 0.8;
    else score += level === 'hard' ? prod[kind] * 0.25 + 0.5 : 0.5;
  }
  return score;
}

function chooseSettlement(s: GameState, p: number, level: BotLevel, rng: Rng, options: number[]): number {
  const ranked = options.map((v) => ({ v, sc: vertexScore(s, p, v, level) })).sort((a, b) => b.sc - a.sc);
  if (level === 'easy') return ranked[rng.int(Math.min(ranked.length, 10))].v;
  if (level === 'medium') return ranked[rng.int(Math.min(ranked.length, 2))].v;
  return ranked[0].v;
}

/** Sommets d'où le réseau du joueur peut s'étendre. */
function networkVertices(s: GameState, p: number): Set<number> {
  const set = new Set<number>();
  for (const [e, owner] of Object.entries(s.roads)) {
    if (owner !== p) continue;
    const edge = s.board.edges[Number(e)];
    for (const v of [edge.a, edge.b]) {
      const b = s.buildings[v];
      if (!b || b.owner === p) set.add(v);
    }
  }
  for (const [v, b] of Object.entries(s.buildings)) if (b.owner === p) set.add(Number(v));
  return set;
}

/** Première route d'un plus court chemin vers une belle intersection libre. */
function roadTowardBest(s: GameState, p: number, level: BotLevel): number | null {
  const start = networkVertices(s, p);
  const prev = new Map<number, { v: number; e: number } | null>();
  const queue: { v: number; d: number }[] = [];
  for (const v of start) {
    prev.set(v, null);
    queue.push({ v, d: 0 });
  }
  let best: { v: number; sc: number } | null = null;
  const free = (v: number) => !s.buildings[v] && !s.board.vertices[v].neighbors.some((n) => s.buildings[n]);
  while (queue.length) {
    const { v, d } = queue.shift()!;
    if (d > 0 && free(v)) {
      const sc = vertexScore(s, p, v, level) - d * 1.6;
      if (!best || sc > best.sc) best = { v, sc };
    }
    if (d >= 4) continue;
    const b = s.buildings[v];
    if (d > 0 && b && b.owner !== p) continue;
    for (const e of s.board.vertices[v].edges) {
      const owner = s.roads[e];
      if (owner !== undefined && owner !== p) continue;
      const edge = s.board.edges[e];
      const w = edge.a === v ? edge.b : edge.a;
      if (prev.has(w)) continue;
      prev.set(w, { v, e });
      queue.push({ v: w, d: d + 1 });
    }
  }
  if (!best) return null;
  // On remonte le chemin jusqu'à la première arête qui n'est pas encore à nous.
  let cur = best.v;
  let firstFree: number | null = null;
  while (prev.get(cur)) {
    const step = prev.get(cur)!;
    if (s.roads[step.e] === undefined) firstFree = step.e;
    cur = step.v;
  }
  return firstFree !== null && roadAllowed(s, p, firstFree) ? firstFree : null;
}

function chooseRoad(s: GameState, p: number, level: BotLevel, rng: Rng): number {
  const options = validRoads(s, p);
  if (s.phase === 'setup') {
    if (level === 'easy') return rng.pick(options);
    // Vers l'intersection voisine la plus prometteuse.
    const last = s.setup!.lastVertex!;
    const ranked = options
      .map((e) => {
        const edge = s.board.edges[e];
        const other = edge.a === last ? edge.b : edge.a;
        const next = s.board.vertices[other].neighbors.filter((n) => n !== last && settlementAllowed(s, p, n));
        return { e, sc: Math.max(0, ...next.map((n) => vertexScore(s, p, n, level))) };
      })
      .sort((a, b) => b.sc - a.sc);
    return ranked[0].e;
  }
  if (level !== 'easy') {
    const e = roadTowardBest(s, p, level);
    if (e !== null) return e;
  }
  return rng.pick(options);
}

// ───────────────────────── Brume ─────────────────────────

function robberOnMe(s: GameState, p: number): boolean {
  const t = s.board.tiles[s.robber];
  return t.number !== null && t.vertices.some((v) => s.buildings[v]?.owner === p);
}

function wouldTakeArmy(s: GameState, p: number): boolean {
  const k = s.players[p].knights + 1;
  return k >= 3 && (!s.largestArmy || (s.largestArmy.player !== p && k > s.largestArmy.size));
}

function chooseRobber(s: GameState, p: number, level: BotLevel, rng: Rng): Action {
  const tiles = s.board.tiles.filter((t) => t.id !== s.robber);
  let tile = rng.pick(tiles);
  if (level !== 'easy') {
    const points = s.players.map((_, i) => publicPoints(s, i));
    const leader = Math.max(...points.filter((_, i) => i !== p));
    let best = -Infinity;
    for (const t of tiles) {
      if (t.vertices.some((v) => s.buildings[v]?.owner === p)) continue;
      let sc = 0;
      for (const v of t.vertices) {
        const b = s.buildings[v];
        if (!b) continue;
        let w = b.kind === 'city' ? 2 : 1;
        if (level === 'hard' && points[b.owner] === leader) w *= 1.8;
        sc += w * pips(t.number);
      }
      if (sc > best) {
        best = sc;
        tile = t;
      }
    }
  }
  const victims = robberVictims(s, tile.id, p);
  let victim: number | null = null;
  if (victims.length) {
    if (level === 'easy') victim = rng.pick(victims);
    else if (level === 'medium') victim = victims.reduce((a, b) => (resTotal(s.players[b].resources) > resTotal(s.players[a].resources) ? b : a));
    else victim = victims.reduce((a, b) => (publicPoints(s, b) > publicPoints(s, a) ? b : a));
  }
  return { type: 'moveRobber', tile: tile.id, victim };
}

// ───────────────────────── Tour principal ─────────────────────────

type Goal = 'city' | 'settlement' | 'road' | 'dev';

function missing(hand: ResMap, cost: Partial<ResMap>): Partial<ResMap> {
  const out: Partial<ResMap> = {};
  for (const r of RESOURCES) {
    const m = (cost[r] ?? 0) - hand[r];
    if (m > 0) out[r] = m;
  }
  return out;
}

function goals(s: GameState, p: number): Goal[] {
  const pieces = countPieces(s, p);
  const list: Goal[] = [];
  if (pieces.cities < LIMITS.city && validCities(s, p).length) list.push('city');
  if (pieces.settlements < LIMITS.settlement && validSettlements(s, p).length) list.push('settlement');
  else if (pieces.roads < LIMITS.road && pieces.settlements < LIMITS.settlement) list.push('road');
  if (s.devDeck.length) list.push('dev');
  return list;
}

function mainPhase(s: GameState, p: number, level: BotLevel, rng: Rng, playable: (c: string) => boolean, special = false): Action {
  const me = s.players[p];
  const hand = me.resources;
  const pieces = countPieces(s, p);
  const can = (cost: Partial<ResMap>) => RESOURCES.every((r) => hand[r] >= (cost[r] ?? 0));

  // Cartes développement utiles maintenant.
  if (level !== 'easy') {
    if (playable('roadBuilding') && pieces.roads < LIMITS.road - 1 && validSettlements(s, p).length === 0 && validRoads(s, p).length)
      return { type: 'playDev', card: 'roadBuilding' };
    if (playable('yearOfPlenty')) {
      for (const g of ['city', 'settlement'] as Goal[]) {
        if (!goals(s, p).includes(g)) continue;
        const miss = missing(hand, COSTS[g]);
        if (resTotal(miss) === 2 && RESOURCES.every((r) => s.bank[r] >= (miss[r] ?? 0))) {
          return { type: 'playDev', card: 'yearOfPlenty', resources: RESOURCES.flatMap((r) => Array<Resource>(miss[r] ?? 0).fill(r)) };
        }
      }
    }
    if (level === 'hard' && playable('monopoly')) {
      // Sans voir les mains adverses, on vise la ressource qui manque pour une ville.
      const miss = missing(hand, COSTS.city);
      const r = RESOURCES.find((x) => (miss[x] ?? 0) >= 2);
      if (r && s.players.some((o, i) => i !== p && resTotal(o.resources) >= 4)) return { type: 'playDev', card: 'monopoly', resource: r };
    }
    if (level === 'hard' && playable('knight') && wouldTakeArmy(s, p)) return { type: 'playDev', card: 'knight' };
  } else if (rng.next() < 0.5) {
    for (const card of ['roadBuilding', 'yearOfPlenty', 'monopoly'] as const) {
      if (!playable(card)) continue;
      if (card === 'roadBuilding' && (!validRoads(s, p).length || pieces.roads >= LIMITS.road)) continue;
      if (card === 'yearOfPlenty') {
        const avail = RESOURCES.filter((r) => s.bank[r] >= 2);
        if (avail.length) {
          const r = rng.pick(avail);
          return { type: 'playDev', card, resources: [r, r] };
        }
        continue;
      }
      if (card === 'monopoly') return { type: 'playDev', card, resource: rng.pick(RESOURCES) };
      return { type: 'playDev', card };
    }
  }

  // Constructions, par ordre de priorité.
  if (can(COSTS.city) && pieces.cities < LIMITS.city) {
    const options = validCities(s, p);
    if (options.length) {
      const v = level === 'easy' ? rng.pick(options) : options.reduce((a, b) => (vertexScore(s, p, b, level) > vertexScore(s, p, a, level) ? b : a));
      return { type: 'buildCity', vertex: v };
    }
  }
  if (can(COSTS.settlement) && pieces.settlements < LIMITS.settlement) {
    const options = validSettlements(s, p);
    if (options.length) return { type: 'placeSettlement', vertex: chooseSettlement(s, p, level, rng, options) };
  }
  if (can(COSTS.road) && pieces.roads < LIMITS.road) {
    const wantRoad = validSettlements(s, p).length === 0 || level === 'easy';
    if (wantRoad && validRoads(s, p).length) {
      const e = chooseRoad(s, p, level, rng);
      if (e !== null) return { type: 'placeRoad', edge: e };
    }
  }
  if (can(COSTS.dev) && s.devDeck.length) {
    // Le dur garde son blé et son minerai pour une ville toute proche.
    const cityClose = level === 'hard' && validCities(s, p).length > 0 && resTotal(missing(hand, COSTS.city)) <= 1;
    if (!cityClose) return { type: 'buyDev' };
  }

  if (special) return { type: 'endTurn' };

  // Échange avec la banque pour terminer un objectif.
  if (level !== 'easy') {
    const trade = bankTradeFor(s, p, level);
    if (trade) return trade;
  } else if (resTotal(hand) > 7) {
    const give = RESOURCES.find((r) => hand[r] >= 4);
    const get = RESOURCES.filter((r) => r !== give && s.bank[r] > 0);
    if (give && get.length) return { type: 'bankTrade', give, get: rng.pick(get) };
  }

  return { type: 'endTurn' };
}

function bankTradeFor(s: GameState, p: number, level: BotLevel): Action | null {
  const hand = s.players[p].resources;
  for (const g of goals(s, p)) {
    const cost = COSTS[g === 'road' ? 'road' : g];
    const miss = missing(hand, cost);
    const need = RESOURCES.find((r) => (miss[r] ?? 0) > 0 && s.bank[r] > 0);
    if (!need) continue;
    // On ne cède que du surplus, pour ne jamais défaire l'objectif.
    const total = resTotal(miss);
    if (total > (level === 'hard' ? 2 : 1)) continue;
    const surplus = RESOURCES.filter((r) => r !== need && hand[r] - (cost[r as keyof typeof cost] ?? 0) >= tradeRate(s, p, r)).sort(
      (a, b) => hand[b] - (cost[b as keyof typeof cost] ?? 0) - (hand[a] - (cost[a as keyof typeof cost] ?? 0)),
    );
    if (surplus.length) return { type: 'bankTrade', give: surplus[0], get: need };
  }
  return null;
}

// ───────────────────────── Défausse et échanges ─────────────────────────

function chooseDiscard(s: GameState, p: number, n: number, level: BotLevel, rng: Rng): Partial<ResMap> {
  const hand = { ...s.players[p].resources };
  const keep: Partial<ResMap> = level === 'easy' ? {} : goals(s, p).includes('city') ? COSTS.city : COSTS.settlement;
  const drop: Partial<ResMap> = {};
  for (let i = 0; i < n; i++) {
    const options = RESOURCES.filter((r) => hand[r] > 0);
    let r: Resource;
    if (level === 'easy') r = rng.pick(options);
    else r = options.reduce((a, b) => (hand[b] - (keep[b] ?? 0) > hand[a] - (keep[a] ?? 0) ? b : a));
    hand[r]--;
    drop[r] = (drop[r] ?? 0) + 1;
  }
  return drop;
}

function acceptTrade(s: GameState, p: number, level: BotLevel, rng: Rng): boolean {
  const t = s.trade!;
  const hand = s.players[p].resources;
  if (!RESOURCES.every((r) => hand[r] >= (t.get[r] ?? 0))) return false;
  if (level === 'easy') return rng.next() < 0.35;
  // Ce que je reçois (t.give) doit m'aider, ce que je cède (t.get) doit être du surplus.
  const target = goals(s, p).includes('city') ? COSTS.city : COSTS.settlement;
  const helps = RESOURCES.some((r) => (t.give[r] ?? 0) > 0 && hand[r] < (target[r as keyof typeof target] ?? 0));
  const surplus = RESOURCES.every((r) => !(t.get[r] ?? 0) || hand[r] - (t.get[r] ?? 0) >= (target[r as keyof typeof target] ?? 0));
  const fair = resTotal(t.give) >= resTotal(t.get);
  if (level === 'hard') {
    // Ne pas aider le meneur à finir la partie.
    if (publicPoints(s, t.from) >= s.config.vpToWin - 3) return false;
    return helps && surplus && fair;
  }
  return helps && (surplus || fair);
}

/** Garde-fou : au-delà, le bot termine son tour quoi qu'il arrive. */
export const BOT_MAX_ACTIONS_PER_TURN = 30;

/** Délai d'attente « humain » avant que le bot joue, en millisecondes. */
export function botDelay(a: Action): number {
  switch (a.type) {
    case 'roll':
      return 900;
    case 'endTurn':
      return 1100;
    case 'respondTrade':
      return 1500;
    default:
      return 1300;
  }
}
