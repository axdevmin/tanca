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
  costsOf,
  countPieces,
  LIMITS,
  limitsOf,
  publicPoints,
  edgeRoadable,
  edgeShippable,
  islandOf,
  robberSpots,
  robberVictims,
  roadAllowed,
  settlementAllowed,
  shipAllowed,
  validShips,
  tradeRate,
  validCities,
  validRoads,
  validSettlements,
} from './engine';
import { CONVOY_LOAD, convoyMap, depot, eastShore, stepsOf, townsLeft } from './crossing';
import { CLEAR_MIN, PLANT_COST, plantsOf, plantSpots, POWER_PRICE, SMOG_MAX, SWITCH_COST } from './energies';
import { near, sectionTo, TRACK_COST, trackOptions } from './hanami';
import { isLand, isSea } from './scenarios';
import { flightMap, flightsOf, isSite, MAX_UPGRADE, shipsOf, shipyards, SPACE_COSTS, SPACE_LIMITS, spaceRange, stepsLeft } from './space';
import {
  canAct,
  canImprove,
  CK_COSTS,
  isOpenRoad,
  knightMoves,
  knightPiecesLeft,
  knightsOf,
  knightSpots,
  knightStrength,
  MAX_WALLS,
} from './ck';
import {
  CARDS,
  COMMODITIES,
  RESOURCES,
  TERRAIN_RESOURCE,
  TRACK_COMMODITY,
  TRACKS,
  resTotal,
  type Action,
  type Card,
  type GameState,
  type ProgressCard,
  type ResMap,
  type SpaceShip,
  type Resource,
  type Track,
} from './types';

export type BotLevel = 'easy' | 'medium' | 'hard';

export const BOT_LEVEL_LABEL: Record<BotLevel, string> = { easy: 'facile', medium: 'moyen', hard: 'difficile' };

const pips = (n: number | null) => (n === null ? 0 : 6 - Math.abs(7 - n));
/** Ce qu'une case rapporte encore : rien si la mer l'a prise. */
const worth = (t: { number: number | null; flooded?: boolean }) => (t.flooded ? 0 : pips(t.number));

/** Prochaine action du bot `p`, ou null s'il n'a rien à faire maintenant. */
export function botMove(s: GameState, p: number, level: BotLevel, rng: Rng): Action | null {
  if (s.phase === 'ended') return null;
  const pend = s.pending;

  if (pend?.kind === 'discard') {
    if (pend.amounts[p] === undefined) return null;
    return { type: 'discard', resources: chooseDiscard(s, p, pend.amounts[p], level, rng) };
  }
  if (pend?.kind === 'gold') {
    if (pend.amounts[p] === undefined) return null;
    return { type: 'pickGold', resources: chooseGold(s, p, pend.amounts[p], level, rng) };
  }
  if (s.ck) {
    const a = ckPending(s, p, level, rng);
    if (a !== undefined) return a;
  }
  if (s.trade && s.trade.from !== p && s.trade.responses[p] === undefined && s.current !== p) {
    return { type: 'respondTrade', accept: acceptTrade(s, p, level, rng) };
  }
  if (s.current !== p) return null;

  if (s.phase === 'setup') {
    if (s.setup!.need === 'settlement') return { type: 'placeSettlement', vertex: chooseSettlement(s, p, level, rng, validSettlements(s, p)) };
    return chooseLink(s, p, level, rng);
  }

  if (pend?.kind === 'robber') return chooseRobber(s, p, level, rng);
  if (pend?.kind === 'roadBuilding') return chooseLink(s, p, level, rng);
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

  if (s.ck) {
    const a = ckMainMove(s, p, level, rng);
    if (a) return a;
  }
  if (s.space) return spacePhase(s, p, level, rng, playable);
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
    if (r) supply[r] += worth(t);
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
      if (r) prod[r] += worth(tile) * (b.kind === 'city' ? 2 : 1);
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
    if (tile.hidden) {
      score += 0.8; // promesse du brouillard
      continue;
    }
    if (tile.terrain === 'gold') {
      score += pips(tile.number) * (level === 'easy' ? 1 : 1.4);
      continue;
    }
    const r = TERRAIN_RESOURCE[tile.terrain];
    if (!r || tile.flooded) continue;
    let val = pips(tile.number) * w[r];
    if (tile.id === s.robber) val *= 0.4;
    // Une ressource qu'on ne produit pas encore vaut davantage.
    if (level !== 'easy' && prod[r] === 0) val *= 1.25;
    score += val;
    kinds.add(r);
  }
  if (level !== 'easy') score += kinds.size * 0.8;
  // Archipel : une nouvelle île rapporte des points.
  const bonus = s.config.islandBonus ?? 0;
  if (bonus && level !== 'easy' && s.phase === 'main') {
    const isl = islandOf(s, v);
    if (isl !== null && !s.homeIslands?.[p]?.includes(isl) && !s.players[p].bonusIslands?.includes(isl)) score += bonus * (level === 'hard' ? 3 : 2);
  }
  // Un relais au bord d'un bourg évite au convoi de revenir charger à l'ouest.
  if (s.crossing && level !== 'easy' && s.phase === 'main' && vert.tiles.some((t) => s.board.tiles[t].town)) score += level === 'hard' ? 7 : 4;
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

type Link = { edge: number; kind: 'road' | 'ship' };

/**
 * Premier maillon (route ou navire) d'un plus court chemin vers une belle
 * intersection libre. Une ligne ne passe de la route au navire que sur une de
 * nos colonies.
 */
function linkTowardBest(s: GameState, p: number, level: BotLevel): Link | null {
  type St = { v: number; mode: 0 | 1 | 2; d: number }; // 0 : sur une colonie, 1 : route, 2 : navire
  const key = (v: number, m: number) => v * 3 + m;
  const prev = new Map<number, { k: number; e: number; kind: 'road' | 'ship' } | null>();
  const queue: St[] = [];
  const push = (st: St, from: { k: number; e: number; kind: 'road' | 'ship' } | null) => {
    const k = key(st.v, st.mode);
    if (prev.has(k)) return;
    prev.set(k, from);
    queue.push(st);
  };
  for (const [v, b] of Object.entries(s.buildings)) if (b.owner === p) push({ v: Number(v), mode: 0, d: 0 }, null);
  for (const [e, o] of Object.entries(s.roads)) if (o === p) for (const v of [s.board.edges[+e].a, s.board.edges[+e].b]) push({ v, mode: 1, d: 0 }, null);
  for (const [e, o] of Object.entries(s.ships ?? {})) if (o === p) for (const v of [s.board.edges[+e].a, s.board.edges[+e].b]) push({ v, mode: 2, d: 0 }, null);
  const pirateEdges = new Set(s.pirate !== null && s.pirate !== undefined ? s.board.tiles[s.pirate].edges : []);
  const free = (v: number) => !s.buildings[v] && !s.board.vertices[v].neighbors.some((n) => s.buildings[n]) && s.board.vertices[v].tiles.some((t) => isLand(s.board.tiles[t]));
  let best: { k: number; sc: number } | null = null;
  const maxD = s.ships ? 7 : 4;
  while (queue.length) {
    const st = queue.shift()!;
    if (st.d > 0 && free(st.v)) {
      const sc = vertexScore(s, p, st.v, level) - st.d * (s.ships ? 1.2 : 1.6);
      if (!best || sc > best.sc) best = { k: key(st.v, st.mode), sc };
    }
    if (st.d >= maxD) continue;
    const b = s.buildings[st.v];
    if (st.d > 0 && b && b.owner !== p) continue;
    const onMine = !!b && b.owner === p;
    for (const e of s.board.vertices[st.v].edges) {
      const edge = s.board.edges[e];
      const w = edge.a === st.v ? edge.b : edge.a;
      for (const kind of ['road', 'ship'] as const) {
        const mode = kind === 'road' ? 1 : 2;
        if (st.mode !== 0 && st.mode !== mode && !onMine) continue;
        const owner = kind === 'road' ? s.roads[e] : s.ships?.[e];
        const other = kind === 'road' ? s.ships?.[e] : s.roads[e];
        if (other !== undefined || (owner !== undefined && owner !== p)) continue;
        if (kind === 'road' && !edgeRoadable(s, e)) continue;
        if (kind === 'ship' && (!s.ships || !edgeShippable(s, e) || pirateEdges.has(e))) continue;
        push({ v: w, mode, d: st.d + (owner === p ? 0 : 1) }, { k: key(st.v, st.mode), e, kind });
      }
    }
  }
  if (!best) return null;
  let cur = best.k;
  let first: Link | null = null;
  while (prev.get(cur)) {
    const step = prev.get(cur)!;
    const owned = step.kind === 'road' ? s.roads[step.e] === p : s.ships?.[step.e] === p;
    if (!owned) first = { edge: step.e, kind: step.kind };
    cur = step.k;
  }
  if (!first) return null;
  const ok = first.kind === 'road' ? roadAllowed(s, p, first.edge) : shipAllowed(s, p, first.edge);
  return ok ? first : null;
}

function anyLink(s: GameState, p: number, rng: Rng): Link | null {
  const pieces = countPieces(s, p);
  const roads = pieces.roads < limitsOf(s).road ? validRoads(s, p) : [];
  const ships = pieces.ships < LIMITS.ship ? validShips(s, p) : [];
  const all: Link[] = [...roads.map((edge) => ({ edge, kind: 'road' as const })), ...ships.map((edge) => ({ edge, kind: 'ship' as const }))];
  return all.length ? rng.pick(all) : null;
}

const linkAction = (l: Link): Action => (l.kind === 'road' ? { type: 'placeRoad', edge: l.edge } : { type: 'placeShip', edge: l.edge });

/** Route ou navire : mise en place, carte de construction de routes. */
function chooseLink(s: GameState, p: number, level: BotLevel, rng: Rng): Action {
  if (s.phase === 'setup') {
    const last = s.setup!.lastVertex!;
    const options: Link[] = [
      ...validRoads(s, p).map((edge) => ({ edge, kind: 'road' as const })),
      ...validShips(s, p).map((edge) => ({ edge, kind: 'ship' as const })),
    ];
    if (level === 'easy') return linkAction(rng.pick(options));
    const ranked = options
      .map((l) => {
        const edge = s.board.edges[l.edge];
        const other = edge.a === last ? edge.b : edge.a;
        const next = s.board.vertices[other].neighbors.filter((n) => n !== last && settlementAllowed(s, p, n));
        // On préfère la terre : une route mène plus vite à une colonie.
        return { l, sc: Math.max(0, ...next.map((n) => vertexScore(s, p, n, level))) + (l.kind === 'road' ? 0.5 : 0) };
      })
      .sort((a, b) => b.sc - a.sc);
    return linkAction(ranked[0].l);
  }
  const pieces = countPieces(s, p);
  if (level !== 'easy') {
    const l = linkTowardBest(s, p, level);
    if (l && (l.kind === 'road' ? pieces.roads < limitsOf(s).road : pieces.ships < LIMITS.ship)) return linkAction(l);
  }
  return linkAction(anyLink(s, p, rng)!);
}

// ───────────────────────── Brume ─────────────────────────

void isSea;

function robberOnMe(s: GameState, p: number): boolean {
  const t = s.board.tiles[s.robber];
  return t.number !== null && t.vertices.some((v) => s.buildings[v]?.owner === p);
}

function wouldTakeArmy(s: GameState, p: number): boolean {
  const k = s.players[p].knights + 1;
  return k >= 3 && (!s.largestArmy || (s.largestArmy.player !== p && k > s.largestArmy.size));
}

function chooseRobber(s: GameState, p: number, level: BotLevel, rng: Rng): Action {
  const spots = robberSpots(s, p);
  const tiles = s.board.tiles.filter((t) => isLand(t) && spots.includes(t.id));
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
        sc += w * worth(t);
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

type Goal = 'city' | 'settlement' | 'road' | 'ship' | 'dev';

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
  if (s.space) {
    if (pieces.cities < SPACE_LIMITS.city && pieces.settlements) list.push('city');
    if (pieces.ships < 2 && pieces.settlements + pieces.ships < SPACE_LIMITS.settlement) list.push('ship');
    if (s.devDeck.length) list.push('dev');
    return list;
  }
  if (pieces.cities < LIMITS.city && validCities(s, p).length) list.push('city');
  if (pieces.settlements < LIMITS.settlement && validSettlements(s, p).length) list.push('settlement');
  else if (pieces.settlements < LIMITS.settlement) {
    const l = linkTowardBest(s, p, 'medium');
    if (l?.kind === 'ship' && pieces.ships < LIMITS.ship) list.push('ship');
    else if (pieces.roads < limitsOf(s).road) list.push('road');
  }
  if (s.crossing && !list.includes('road') && pieces.roads < limitsOf(s).road && trail(s, p)) list.unshift('road');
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
    if (playable('roadBuilding') && validSettlements(s, p).length === 0 && anyLink(s, p, rng))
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
      if (card === 'roadBuilding' && !anyLink(s, p, rng)) continue;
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

  if (s.energy && !special) {
    const a = energyMove(s, p, level, rng, can);
    if (a) return a;
  }

  if (s.crossing && !special) {
    const a = convoyMove(s, p, level, rng);
    if (a) return a;
  }

  // Constructions, par ordre de priorité.
  if (can(COSTS.city) && pieces.cities < LIMITS.city) {
    const options = validCities(s, p);
    if (options.length) {
      const v = level === 'easy' ? rng.pick(options) : options.reduce((a, b) => (vertexScore(s, p, b, level) > vertexScore(s, p, a, level) ? b : a));
      return { type: 'buildCity', vertex: v };
    }
  }
  if (s.crossing && level !== 'easy' && can(costsOf(s).road) && pieces.roads < limitsOf(s).road) {
    // La route du prochain bourg passe avant un détour vers une simple place libre.
    const edge = trailEdge(s, p);
    if (edge !== null) return { type: 'placeRoad', edge };
  }
  if (can(COSTS.settlement) && pieces.settlements < LIMITS.settlement) {
    const options = validSettlements(s, p);
    if (options.length) return { type: 'placeSettlement', vertex: chooseSettlement(s, p, level, rng, options) };
  }
  const wantLink = validSettlements(s, p).length === 0 || level === 'easy';
  if (wantLink) {
    const l = level === 'easy' ? anyLink(s, p, rng) : (linkTowardBest(s, p, level) ?? anyLink(s, p, rng));
    if (l && can(l.kind === 'road' ? costsOf(s).road : COSTS.ship) && (l.kind === 'road' ? pieces.roads < limitsOf(s).road : pieces.ships < LIMITS.ship)) return linkAction(l);
  }
  if (s.hanami && !special && !s.hanami.laid && can(TRACK_COST)) {
    const t = trackMove(s, p, level, rng);
    if (t) return t;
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

// ───────────────────────── Grande traversée ─────────────────────────

/** Prochaine route à poser vers le bourg à livrer le plus proche, si aucune route n'y mène encore. */
function trail(s: GameState, p: number): { edge: number; from: number } | null {
  const reach = convoyMap(s, p, Infinity);
  const goals = new Set(townsLeft(s, p).filter((t) => !t.vertices.some((v) => reach.has(v))).flatMap((t) => t.vertices));
  if (!goals.size && s.crossing!.east === null && townsLeft(s, p).length < 3) for (const v of eastShore(s.board)) goals.add(v);
  if (!goals.size) return null;
  const from = new Map<number, number | null>([...[...networkVertices(s, p)].filter((v) => reach.has(v)), ...reach.keys()].map((v) => [v, null]));
  const queue = [...from.keys()];
  while (queue.length) {
    const v = queue.shift()!;
    if (goals.has(v)) {
      // On remonte jusqu'à la première route qui manque.
      let at = v;
      let edge: number | null = null;
      while (from.get(at) !== null) {
        edge = from.get(at)!;
        at = s.board.edges[edge].a === at ? s.board.edges[edge].b : s.board.edges[edge].a;
      }
      return edge === null ? null : { edge, from: at };
    }
    const b = s.buildings[v];
    if (b && b.owner !== p && from.get(v) !== null) continue;
    for (const e of s.board.vertices[v].edges) {
      if (s.roads[e] !== undefined || !s.board.edges[e].tiles.some((t) => s.board.tiles[t].terrain !== 'sea')) continue;
      const w = s.board.edges[e].a === v ? s.board.edges[e].b : s.board.edges[e].a;
      if (from.has(w)) continue;
      from.set(w, e);
      queue.push(w);
    }
  }
  return null;
}

/** La même route, si on peut la poser tout de suite. */
const trailEdge = (s: GameState, p: number) => {
  const t = trail(s, p);
  return t && roadAllowed(s, p, t.edge) ? t.edge : null;
};

/** Charger, rouler vers une livraison, ou revenir chercher ce qui manque. */
function convoyMove(s: GameState, p: number, level: BotLevel, rng: Rng): Action | null {
  const x = s.crossing!;
  const c = x.convoys[p];
  if (!c) return null;
  const hand = s.players[p].resources;
  const left = townsLeft(s, p);
  const reach = convoyMap(s, p, Infinity);
  const far = (t: { vertices: number[] }) => Math.min(...t.vertices.map((v) => reach.get(v)?.d ?? Infinity));
  if (level === 'easy' && rng.next() < 0.4) return null;

  // Charger d'abord pour les bourgs qu'on peut atteindre, puis pour les suivants.
  if (depot(s, p, c.at)) {
    const here = s.board.vertices[c.at];
    const away = (t: { x: number; y: number }) => Math.hypot(t.x - here.x, t.y - here.y);
    const order = [...left].sort((a, b) => Math.min(far(a), 99) - Math.min(far(b), 99) || away(a) - away(b)).map((t) => t.town!.wants);
    const stock = Object.fromEntries(RESOURCES.map((r) => [r, hand[r] + c.load.filter((x) => x === r).length])) as ResMap;
    const best: Resource[] = [];
    for (const r of order) if (best.length < CONVOY_LOAD && stock[r] > 0) stock[r]--, best.push(r);
    if ([...best].sort().join() !== [...c.load].sort().join()) return { type: 'loadConvoy', resources: Object.fromEntries(RESOURCES.map((r) => [r, best.filter((x) => x === r).length])) };
    // La marchandise du prochain bourg manque : on l'échange contre un surplus.
    const miss = order[0];
    if (miss && !c.load.includes(miss) && s.bank[miss] > 0) {
      const extra = RESOURCES.find((r) => r !== miss && hand[r] > tradeRate(s, p, r));
      if (extra) return { type: 'bankTrade', give: extra, get: miss };
    }
  }

  const steps = stepsOf(s, p);
  const cards = resTotal(hand);
  const now = convoyMap(s, p, steps, cards);
  const drops = left.filter((t) => c.load.includes(t.town!.wants));
  let goals = drops.flatMap((t) => t.vertices.filter((v) => reach.has(v)));
  if (x.east === null) goals.push(...eastShore(s.board).filter((v) => reach.has(v)));
  if (!goals.length && c.load.length < CONVOY_LOAD && left.length) {
    // Rien à livrer d'ici : on va charger dans une colonie proche.
    if (!depot(s, p, c.at)) goals = Object.keys(s.buildings).map(Number).filter((v) => depot(s, p, v) && reach.has(v));
  }
  if (!goals.length) {
    // On avance jusqu'au bout de la route, là où elle reste à prolonger.
    const t = drops.length ? trail(s, p) : null;
    if (!t || t.from === c.at) return null;
    goals = [t.from];
  }
  const goal = goals.reduce((a, b) => (reach.get(b)!.d < reach.get(a)!.d ? b : a));
  const d = reach.get(goal)!.d;
  if (!d) return null;
  if (d > steps && d <= steps + 2 && !c.fed && hand.wheat > 1) return { type: 'feedConvoy' };
  if (!steps) return null;
  // L'étape de ce tour qui rapproche le plus du but.
  const back = new Map([[goal, 0]]);
  const queue = [goal];
  while (queue.length) {
    const v = queue.shift()!;
    for (const e of s.board.vertices[v].edges) {
      if (s.roads[e] === undefined) continue;
      const w = s.board.edges[e].a === v ? s.board.edges[e].b : s.board.edges[e].a;
      if (!back.has(w)) back.set(w, back.get(v)! + 1), queue.push(w);
    }
  }
  const to = [...now.keys()].reduce((a, b) => {
    const [da, db] = [back.get(a) ?? Infinity, back.get(b) ?? Infinity];
    return db < da || (db === da && now.get(b)!.tolls.length < now.get(a)!.tolls.length) ? b : a;
  }, c.at);
  return to === c.at ? null : { type: 'moveConvoy', to };
}

// ───────────────────────── Énergies ─────────────────────────

/** Courant à dépenser, puis centrale à poser, sans gêner une ville ou une colonie toute prête. */
function energyMove(s: GameState, p: number, level: BotLevel, rng: Rng, can: (c: Partial<ResMap>) => boolean): Action | null {
  const e = s.energy!;
  if ((e.power[p] ?? 0) >= POWER_PRICE) {
    const want = RESOURCES.find((r) => chooseGold(s, p, 1, level, rng)[r]);
    if (want && s.bank[want] > 0) return { type: 'spendPower', resource: want };
  }
  if ((can(COSTS.city) && validCities(s, p).length) || (can(COSTS.settlement) && validSettlements(s, p).length)) return null;
  const spots = plantSpots(s, p);
  if (level === 'easy' && rng.next() < 0.5) return null;
  const clean = plantsOf(e, p, 'clean').length;
  const top = Math.max(CLEAR_MIN - 1, ...s.players.map((_, i) => (i === p ? 0 : plantsOf(e, i, 'clean').length)));
  const coal = plantsOf(e, p, 'coal');
  // Le titre est à portée : on convertit, ou on construit propre.
  if (coal.length && can(SWITCH_COST) && (e.clear?.player !== p ? clean + coal.length + spots.length > top : e.smog >= SMOG_MAX - 3)) return { type: 'cleanPlant', vertex: rng.pick(coal) };
  if (!spots.length) return null;
  if (can(PLANT_COST.clean)) return { type: 'buildPlant', vertex: rng.pick(spots), kind: 'clean' };
  // Bois et argile manquent pour les routes au début : le charbon attend d'avoir une place où s'étendre.
  const spare = validSettlements(s, p).length === 0 || resTotal(s.players[p].resources) >= 6;
  if (can(PLANT_COST.coal) && spare && (level !== 'hard' || e.smog < SMOG_MAX - 1)) return { type: 'buildPlant', vertex: rng.pick(spots), kind: 'coal' };
  return null;
}

// ───────────────────────── Hanami ─────────────────────────

/** Tronçon à poser : vers la gare fermée la plus proche, surtout si elle nous revient. */
function trackMove(s: GameState, p: number, level: BotLevel, rng: Rng): Action | null {
  const options = trackOptions(s);
  if (!options.length) return null;
  if (level === 'easy') return rng.next() < 0.5 ? { type: 'layTrack', ...rng.pick(options) } : null;
  const h = s.hanami!;
  const used = new Set([...h.open, ...h.track.flatMap((t) => [t.from, t.to])]);
  /** Tronçons restants entre une case et une gare fermée. */
  const away = (from: number) => {
    const seen = new Set([from]);
    let ring = [from];
    for (let d = 0; ring.length && d < 6; d++) {
      if (ring.some((t) => s.board.tiles[t].station && !h.open.includes(t))) return d;
      ring = ring.flatMap((t) => near(s.board, s.board.tiles[t]).filter((o) => !seen.has(o.id) && !used.has(o.id) && !o.volcano && (seen.add(o.id), true)).map((o) => o.id));
    }
    return 9;
  };
  let best: { o: (typeof options)[number]; sc: number } | null = null;
  for (const o of options) {
    const d = away(o.to);
    if (d === 9) continue;
    const before = h.open.includes(o.from) ? [] : sectionTo(h, o.from);
    const mine = before.filter((t) => t.owner === p).length + 1;
    const rival = Math.max(0, ...s.players.map((_, i) => (i === p ? 0 : before.filter((t) => t.owner === i).length)));
    // Arriver rapporte tout de suite ; amener la ligne à une case de la gare l'offre au suivant.
    const sc = d === 0 ? (mine >= rival ? 10 : 4) : (mine > rival ? 3 : 1) - d + (level === 'hard' && d === 1 && mine < 2 ? -1.5 : 0) + rng.next() * 0.3;
    if (!best || sc > best.sc) best = { o, sc };
  }
  if (!best) return null;
  // Le bois et le minerai servent aussi à bâtir : on ne pose que si le coup vaut la carte.
  const rich = resTotal(s.players[p].resources) >= 5;
  return best.sc >= 4 || best.sc >= (rich ? -1 : 1) ? { type: 'layTrack', ...best.o } : null;
}

// ───────────────────────── Constellations ─────────────────────────

/** Intérêt d'une destination : une base possible, un repaire à prendre, un système à dévoiler. */
function spotScore(s: GameState, p: number, v: number, level: BotLevel): number {
  if (s.buildings[v] || s.board.vertices[v].neighbors.some((n) => s.buildings[n])) return 0;
  const tiles = s.board.vertices[v].tiles.map((t) => s.board.tiles[t]);
  if (tiles.some((t) => t.hidden)) return 9;
  const lair = tiles.find((t) => t.pirates);
  const shield = s.space!.shields[p] ?? 0;
  if (lair) return shield >= lair.pirates! ? 14 : 0;
  if (!isSite(s, v)) return 0;
  const mine = new Set(shipyards(s, p).flatMap((x) => s.board.vertices[x].tiles.map((t) => s.board.tiles[t].island)));
  // S'installer dans un nouveau système rapproche du Grand explorateur.
  const fresh = tiles.some((t) => t.island !== null && !mine.has(t.island)) ? (level === 'hard' ? 3 : 1.5) : 0;
  return 3 + vertexScore(s, p, v, level) + fresh;
}

function flyTowardBest(s: GameState, p: number, ship: SpaceShip, level: BotLevel, rng: Rng, taken: Set<number>): Action | null {
  const stops = flightsOf(s, ship);
  if (!stops.length) return null;
  if (level === 'easy') {
    const sites = stops.filter((v) => isSite(s, v) && !s.buildings[v]);
    return { type: 'flyShip', ship: ship.id, to: rng.pick(sites.length ? sites : stops) };
  }
  const range = spaceRange(s, p);
  let best = { v: -1, sc: 0 };
  for (const [v, { d }] of flightMap(s.board, ship.at)) {
    if (taken.has(v)) continue;
    const w = spotScore(s, p, v, level);
    if (!w) continue;
    const sc = w - Math.max(0, Math.ceil((d - stepsLeft(s, ship)) / range)) * 3.5;
    if (best.v < 0 || sc > best.sc) best = { v, sc };
  }
  if (best.v < 0) return null;
  taken.add(best.v);
  if (best.v === ship.at) return null;
  const back = flightMap(s.board, best.v);
  const here = back.get(ship.at)?.d ?? Infinity;
  const to = stops.reduce((a, b) => ((back.get(b)?.d ?? Infinity) < (back.get(a)?.d ?? Infinity) ? b : a));
  return (back.get(to)?.d ?? Infinity) < here ? { type: 'flyShip', ship: ship.id, to } : null;
}

function spacePhase(s: GameState, p: number, level: BotLevel, rng: Rng, playable: (c: string) => boolean): Action {
  const hand = s.players[p].resources;
  const pieces = countPieces(s, p);
  const sp = s.space!;
  const can = (cost: Partial<ResMap>) => RESOURCES.every((r) => hand[r] >= (cost[r] ?? 0));

  const sites = pieces.settlements < SPACE_LIMITS.settlement ? validSettlements(s, p) : [];
  if (sites.length) return { type: 'placeSettlement', vertex: chooseSettlement(s, p, level, rng, sites) };

  if (level !== 'easy' || rng.next() < 0.5) {
    const waiting = shipsOf(s, p).some((x) => !flightsOf(s, x).some((v) => isSite(s, v) && !s.buildings[v]));
    if (playable('roadBuilding') && pieces.ships && waiting) return { type: 'playDev', card: 'roadBuilding' };
    if (playable('yearOfPlenty')) {
      for (const g of ['city', 'ship'] as const) {
        if (!goals(s, p).includes(g)) continue;
        const miss = missing(hand, SPACE_COSTS[g]);
        if (resTotal(miss) === 2 && RESOURCES.every((r) => s.bank[r] >= (miss[r] ?? 0))) return { type: 'playDev', card: 'yearOfPlenty', resources: RESOURCES.flatMap((r) => Array<Resource>(miss[r] ?? 0).fill(r)) };
      }
    }
    if (level === 'hard' && playable('monopoly')) {
      const miss = missing(hand, SPACE_COSTS.city);
      const r = RESOURCES.find((x) => (miss[x] ?? 0) >= 2);
      if (r && s.players.some((o, i) => i !== p && resTotal(o.resources) >= 4)) return { type: 'playDev', card: 'monopoly', resource: r };
    }
    if (playable('knight') && (level !== 'hard' || wouldTakeArmy(s, p))) return { type: 'playDev', card: 'knight' };
  }

  const taken = new Set<number>();
  for (const ship of shipsOf(s, p)) {
    if (!stepsLeft(s, ship)) continue;
    const a = flyTowardBest(s, p, ship, level, rng, taken);
    if (a) return a;
  }

  if (can(SPACE_COSTS.city) && pieces.cities < SPACE_LIMITS.city) {
    const options = validCities(s, p);
    if (options.length) return { type: 'buildCity', vertex: level === 'easy' ? rng.pick(options) : options.reduce((a, b) => (vertexScore(s, p, b, level) > vertexScore(s, p, a, level) ? b : a)) };
  }
  if (can(SPACE_COSTS.ship) && goals(s, p).includes('ship')) {
    // Le chantier le plus proche d'une belle place.
    const yards = shipyards(s, p);
    const worth = (y: number) => Math.max(0, ...[...flightMap(s.board, y, 8)].map(([v, { d }]) => spotScore(s, p, v, level) - d));
    return { type: 'buildShip', vertex: level === 'easy' ? rng.pick(yards) : yards.reduce((a, b) => (worth(b) > worth(a) ? b : a)) };
  }
  // Boucliers : s'il reste des pirates connus qu'on pourrait chasser au prochain niveau.
  const shield = sp.shields[p] ?? 0;
  const prey = s.board.tiles.some((t) => t.pirates && !t.hidden && t.pirates > shield);
  if (level !== 'easy' && prey && shield < MAX_UPGRADE && can(SPACE_COSTS.shield)) return { type: 'upgrade', kind: 'shield' };
  if ((sp.engines[p] ?? 0) < (level === 'easy' ? MAX_UPGRADE : 2) && can(SPACE_COSTS.engine) && (level !== 'easy' || rng.next() < 0.4)) return { type: 'upgrade', kind: 'engine' };
  if (can(SPACE_COSTS.dev) && s.devDeck.length) {
    const cityClose = level === 'hard' && pieces.settlements > 0 && resTotal(missing(hand, SPACE_COSTS.city)) <= 1;
    if (!cityClose) return { type: 'buyDev' };
  }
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
    const cost = costsOf(s)[g];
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
  const keep: Partial<ResMap> = level === 'easy' ? {} : goals(s, p).includes('city') ? costsOf(s).city : costsOf(s).settlement;
  const drop: Partial<ResMap> = {};
  for (let i = 0; i < n; i++) {
    const options = CARDS.filter((r) => (hand[r] ?? 0) > 0);
    if (!options.length) break;
    let r: Card;
    if (level === 'easy') r = rng.pick(options);
    else r = options.reduce((a, b) => ((hand[b] ?? 0) - (keep[b] ?? 0) > (hand[a] ?? 0) - (keep[a] ?? 0) ? b : a));
    hand[r] = (hand[r] ?? 0) - 1;
    drop[r] = (drop[r] ?? 0) + 1;
  }
  return drop;
}

/** Or : on prend ce qui manque à l'objectif principal, sinon ce qu'on produit le moins. */
function chooseGold(s: GameState, p: number, n: number, level: BotLevel, rng: Rng): Partial<ResMap> {
  const want = Math.min(n, RESOURCES.reduce((k, r) => k + s.bank[r], 0));
  const hand = { ...s.players[p].resources };
  const bank = { ...s.bank };
  const out: Partial<ResMap> = {};
  const target = level === 'easy' ? {} : goals(s, p).includes('city') ? costsOf(s).city : costsOf(s).settlement;
  const prod = myProduction(s, p);
  for (let i = 0; i < want; i++) {
    const avail = RESOURCES.filter((r) => bank[r] > 0);
    let r: Resource;
    if (level === 'easy') r = rng.pick(avail);
    else {
      const need = avail.filter((x) => hand[x] < ((target as Partial<ResMap>)[x] ?? 0));
      r = need.length ? need[0] : avail.reduce((a, b) => (prod[b] < prod[a] ? b : a));
    }
    bank[r]--;
    hand[r]++;
    out[r] = (out[r] ?? 0) + 1;
  }
  return out;
}

function acceptTrade(s: GameState, p: number, level: BotLevel, rng: Rng): boolean {
  const t = s.trade!;
  const hand = s.players[p].resources;
  if (!CARDS.every((r) => (hand[r] ?? 0) >= (t.get[r] ?? 0))) return false;
  // Les marchandises servent aux améliorations : on ne les cède pas.
  if (COMMODITIES.some((c) => (t.get[c] ?? 0) > 0) && level !== 'easy') return false;
  if (level === 'easy') return rng.next() < 0.35;
  // Ce que je reçois (t.give) doit m'aider, ce que je cède (t.get) doit être du surplus.
  const target = goals(s, p).includes('city') ? costsOf(s).city : costsOf(s).settlement;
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

// ───────────────────────── Cités et Remparts ─────────────────────────

/** Réponses attendues (hors tour aussi). `undefined` : rien de propre à l'extension. */
function ckPending(s: GameState, p: number, level: BotLevel, rng: Rng): Action | null | undefined {
  const pend = s.pending;
  const c = s.ck!;
  if (pend?.kind === 'respond') {
    const req = pend.requests[p];
    if (!req) return s.current === p ? null : undefined;
    if (req.type === 'option') {
      if (!req.options.length) return { type: 'respond' };
      let pick = req.options[0];
      if (level !== 'easy') {
        if (req.ctx === 'loseCity') pick = req.options.reduce((a, b) => (vertexScore(s, p, b.id, level) < vertexScore(s, p, a.id, level) ? b : a));
        else if (req.ctx === 'deserter') pick = req.options.reduce((a, b) => (c.knights[b.id].level < c.knights[a.id].level ? b : a));
        else if (req.ctx === 'progressDiscard') {
          const hand = c.progress[p];
          pick = req.options.reduce((a, b) => (progressValue(hand[b.id]) < progressValue(hand[a.id]) ? b : a));
        } else if (req.ctx === 'defender') pick = req.options.reduce((a, b) => (c.levels[p][TRACKS[b.id]] > c.levels[p][TRACKS[a.id]] ? b : a));
      } else pick = rng.pick(req.options);
      return { type: 'respond', option: pick.id };
    }
    const src = req.take ? s.bank : s.players[p].resources;
    const avail = req.kinds.reduce((n, k) => n + (src[k] ?? 0), 0);
    const want = Math.min(req.count, avail);
    const cards: Partial<ResMap> = {};
    const left = { ...src };
    for (let i = 0; i < want; i++) {
      const opts = req.kinds.filter((k) => (left[k] ?? 0) > 0);
      // On prend ce qui manque pour une ville ; on cède ou défausse ce qu'on a en trop.
      const k = req.take
        ? (opts.find((x) => (s.players[p].resources[x] ?? 0) < ((COSTS.city as Partial<ResMap>)[x] ?? 0)) ?? rng.pick(opts))
        : level === 'easy'
          ? rng.pick(opts)
          : opts.reduce((a, b) => (cardKeep(s, p, b) < cardKeep(s, p, a) ? b : a));
      left[k] = (left[k] ?? 0) - 1;
      cards[k] = (cards[k] ?? 0) + 1;
    }
    return { type: 'respond', cards };
  }
  if (s.current !== p) return undefined;
  if (pend?.kind === 'pick') {
    if (pend.card === 'spy') {
      const hand = c.progress[pend.target];
      const best = hand.reduce((bi, x, i) => (progressValue(x) > progressValue(hand[bi]) ? i : bi), 0);
      return { type: 'pickFrom', progress: best };
    }
    const hand = { ...s.players[pend.target].resources };
    const cards: Partial<ResMap> = {};
    const want = Math.min(2, resTotal(hand));
    for (let i = 0; i < want; i++) {
      const k = CARDS.filter((x) => (hand[x] ?? 0) > 0).reduce((a, b) => (cardKeep(s, p, b) > cardKeep(s, p, a) ? b : a));
      hand[k] = (hand[k] ?? 0) - 1;
      cards[k] = (cards[k] ?? 0) + 1;
    }
    return { type: 'pickFrom', cards };
  }
  if (pend?.kind === 'placeKnight') {
    const spots = knightSpots(s, p);
    return { type: 'placeKnight', vertex: spots.length ? rng.pick(spots) : null };
  }
  return undefined;
}

/** Envie de garder une carte : plus c'est haut, moins on la lâche. */
function cardKeep(s: GameState, p: number, k: Card): number {
  const hand = s.players[p].resources;
  if ((COMMODITIES as readonly string[]).includes(k)) return 3 - (hand[k] ?? 0) * 0.3;
  return 1.5 + ((COSTS.city as Partial<ResMap>)[k] ?? 0) * 0.3 - (hand[k] ?? 0) * 0.25;
}

function progressValue(c: ProgressCard): number {
  const v: Partial<Record<ProgressCard, number>> = { warlord: 3, medicine: 4, crane: 3, resourceMonopoly: 4, tradeMonopoly: 3, wedding: 3, merchant: 3, smith: 2, engineer: 2, irrigation: 3, mining: 3, roadBuilding: 2, saboteur: 2, spy: 2, masterMerchant: 3, bishop: 2, deserter: 2 };
  return v[c] ?? 1;
}

const ckCan = (s: GameState, p: number, cost: Partial<ResMap>) => CARDS.every((k) => (s.players[p].resources[k] ?? 0) >= (cost[k] ?? 0));

/** Coups propres à l'extension pendant le tour, avant les constructions classiques. */
function ckMainMove(s: GameState, p: number, level: BotLevel, rng: Rng): Action | null {
  const c = s.ck!;
  const hand = s.players[p].resources;
  const points = s.players.map((_, i) => publicPoints(s, i));
  const mine = points[p];

  // Cartes progrès.
  const others = s.players.map((_, i) => i).filter((i) => i !== p);
  const myCities = Object.entries(s.buildings).filter(([, b]) => b.owner === p && b.kind === 'city').map(([v]) => Number(v));
  for (const card of [...c.progress[p]]) {
    if (level === 'easy' && rng.next() < 0.5) continue;
    const play = playProgressMove(s, p, card, level, rng, { others, myCities, points, mine });
    if (play) return play;
  }

  // Le chevalier qui borde la brume la chasse.
  if (c.attacks > 0 && level !== 'easy') {
    const t = s.board.tiles[s.robber];
    if (t.number !== null && t.vertices.some((v) => s.buildings[v]?.owner === p)) {
      const k = knightsOf(c, p).find(([v, k]) => canAct(s, k) && t.vertices.includes(v));
      if (k) return { type: 'chaseRobber', vertex: k[0] };
    }
  }

  // Défense : plus les barbares approchent, plus on arme.
  const cities = Object.values(s.buildings).filter((b) => b.kind === 'city').length;
  const total = s.players.reduce((n, _, i) => n + knightStrength(c, i), 0);
  const mineK = knightsOf(c, p);
  const threat = c.barbarian >= (level === 'hard' ? 3 : 4) && myCities.length > 0;
  if (threat || (level === 'hard' && total < cities)) {
    const idle = mineK.find(([, k]) => !k.active);
    if (idle && ckCan(s, p, CK_COSTS.activate)) return { type: 'activateKnight', vertex: idle[0] };
    const spots = knightSpots(s, p);
    if (mineK.length < 3 && spots.length && knightPiecesLeft(c, p, 1) > 0 && ckCan(s, p, CK_COSTS.knight))
      return { type: 'recruitKnight', vertex: level === 'easy' ? rng.pick(spots) : spots.reduce((a, b) => (vertexScore(s, p, b, level) > vertexScore(s, p, a, level) ? b : a)) };
  }

  // Améliorations de ville : on pousse la voie la plus avancée.
  const tracks = TRACKS.filter((t) => !canImprove(s, p, t));
  if (tracks.length) {
    const t = level === 'easy' ? rng.pick(tracks) : tracks.reduce((a, b) => (c.levels[p][b] > c.levels[p][a] ? b : a));
    return { type: 'improve', track: t };
  }
  // Promotion utile : forteresse acquise ou chevalier simple.
  if (level !== 'easy' && ckCan(s, p, CK_COSTS.promote) && (hand.sheep ?? 0) + (hand.ore ?? 0) >= 4) {
    const k = mineK.find(([, k]) => k.promotedOn !== s.turnNumber && ((k.level === 1 && knightPiecesLeft(c, p, 2) > 0) || (k.level === 2 && c.levels[p].politics >= 3 && knightPiecesLeft(c, p, 3) > 0)));
    if (k) return { type: 'promoteKnight', vertex: k[0] };
  }
  // Rempart quand l'argile dort.
  const walls = c.walls.filter((v) => s.buildings[v]?.owner === p).length;
  const bare = myCities.filter((v) => !c.walls.includes(v));
  if (bare.length && walls < MAX_WALLS && (hand.brick ?? 0) >= (level === 'hard' ? 3 : 4)) return { type: 'buildWall', vertex: bare[0] };
  // Échange des marchandises en trop (maison de commerce : 2:1).
  for (const com of COMMODITIES) {
    const track = TRACKS.find((t) => TRACK_COMMODITY[t] === com)!;
    const need = c.levels[p][track] + 1;
    const rate = tradeRate(s, p, com);
    if (level !== 'easy' && c.levels[p][track] >= 5 && (hand[com] ?? 0) >= rate) {
      const get = RESOURCES.find((r) => (hand[r] ?? 0) < ((COSTS.city as Partial<ResMap>)[r] ?? 0) && s.bank[r] > 0);
      if (get) return { type: 'bankTrade', give: com, get };
    }
    void need;
  }
  return null;
}

function playProgressMove(
  s: GameState,
  p: number,
  card: ProgressCard,
  level: BotLevel,
  rng: Rng,
  ctx: { others: number[]; myCities: number[]; points: number[]; mine: number },
): Action | null {
  const c = s.ck!;
  const hand = s.players[p].resources;
  const { others, myCities, points, mine } = ctx;
  const touches = (terrain: string) => s.board.tiles.some((t) => t.terrain === terrain && t.vertices.some((v) => s.buildings[v]?.owner === p));
  switch (card) {
    case 'warlord':
      return knightsOf(c, p).some(([, k]) => !k.active) ? { type: 'playProgress', card } : null;
    case 'irrigation':
      return touches('fields') ? { type: 'playProgress', card } : null;
    case 'mining':
      return touches('mountains') ? { type: 'playProgress', card } : null;
    case 'medicine':
      return validCities(s, p).length && ckCan(s, p, CK_COSTS.medicineCity) && !ckCan(s, p, COSTS.city) && countPieces(s, p).cities < LIMITS.city
        ? { type: 'playProgress', card }
        : null;
    case 'crane':
      return TRACKS.some((t) => (hand[TRACK_COMMODITY[t]] ?? 0) === c.levels[p][t] && c.levels[p][t] > 0 && c.levels[p][t] < 5 && myCities.length)
        ? { type: 'playProgress', card }
        : null;
    case 'engineer': {
      const v = myCities.find((x) => !c.walls.includes(x));
      return v !== undefined && c.walls.filter((w) => s.buildings[w]?.owner === p).length < MAX_WALLS ? { type: 'playProgress', card, vertex: v } : null;
    }
    case 'roadBuilding':
      return validSettlements(s, p).length === 0 && anyLink(s, p, rng) ? { type: 'playProgress', card } : null;
    case 'smith': {
      const ks = knightsOf(c, p)
        .filter(([, k]) => k.promotedOn !== s.turnNumber && ((k.level === 1 && knightPiecesLeft(c, p, 2) > 0) || (k.level === 2 && c.levels[p].politics >= 3 && knightPiecesLeft(c, p, 3) > 0)))
        .slice(0, 1)
        .map(([v]) => v);
      return ks.length ? { type: 'playProgress', card, vertices: ks } : null;
    }
    case 'resourceMonopoly':
      return { type: 'playProgress', card, kind: level === 'easy' ? rng.pick(RESOURCES) : 'ore' };
    case 'tradeMonopoly': {
      const t: Track = TRACKS.reduce((a, b) => (c.levels[p][b] > c.levels[p][a] ? b : a));
      return { type: 'playProgress', card, kind: TRACK_COMMODITY[t] };
    }
    case 'wedding':
      return others.some((o) => points[o] > mine && resTotal(s.players[o].resources) > 0) ? { type: 'playProgress', card } : null;
    case 'saboteur':
      return others.some((o) => points[o] >= mine && resTotal(s.players[o].resources) >= 4) ? { type: 'playProgress', card } : null;
    case 'masterMerchant': {
      const t = others.filter((o) => points[o] > mine && resTotal(s.players[o].resources) > 0);
      return t.length ? { type: 'playProgress', card, player: t.reduce((a, b) => (resTotal(s.players[b].resources) > resTotal(s.players[a].resources) ? b : a)) } : null;
    }
    case 'spy': {
      const t = others.filter((o) => c.progress[o].length > 0);
      return t.length && c.progress[p].length <= 3 ? { type: 'playProgress', card, player: rng.pick(t) } : null;
    }
    case 'merchant': {
      const tiles = s.board.tiles.filter((t) => TERRAIN_RESOURCE[t.terrain] && t.vertices.some((v) => s.buildings[v]?.owner === p));
      if (!tiles.length || c.merchant?.player === p) return null;
      return { type: 'playProgress', card, tiles: [tiles.reduce((a, b) => (pips(b.number) > pips(a.number) ? b : a)).id] };
    }
    case 'bishop':
      return c.attacks > 0 ? { type: 'playProgress', card } : null;
    case 'deserter': {
      const t = others.filter((o) => knightsOf(c, o).length > 0);
      return t.length && level !== 'easy' ? { type: 'playProgress', card, player: t.reduce((a, b) => (knightStrength(c, b) > knightStrength(c, a) ? b : a)) } : null;
    }
    case 'diplomat': {
      const e = Object.keys(s.roads).map(Number).find((x) => s.roads[x] !== p && isOpenRoad(s, x) && s.longestRoad?.player === s.roads[x]);
      return e !== undefined ? { type: 'playProgress', card, edge: e } : null;
    }
    case 'intrigue': {
      const v = Object.keys(c.knights).map(Number).find((x) => c.knights[x].owner !== p && s.board.vertices[x].edges.some((e) => s.roads[e] === p));
      return v !== undefined ? { type: 'playProgress', card, vertex: v } : null;
    }
    case 'commercialHarbor': {
      const gives: Record<number, Resource> = {};
      const left = { ...hand };
      for (const o of others) {
        if (!COMMODITIES.some((k) => (s.players[o].resources[k] ?? 0) > 0)) continue;
        const r = RESOURCES.find((x) => (left[x] ?? 0) > ((COSTS.city as Partial<ResMap>)[x] ?? 0) + 1);
        if (!r) break;
        left[r]--;
        gives[o] = r;
      }
      return Object.keys(gives).length ? { type: 'playProgress', card, gives } : null;
    }
    case 'merchantFleet':
    case 'inventor':
    case 'alchemist':
    case 'printer':
    case 'constitution':
      return null;
  }
}

void knightMoves;
