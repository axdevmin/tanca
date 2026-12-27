// Moteur de règles du jeu de base. Pur : (état, joueur, action) -> nouvel état + événements.
// Toute la validation vit ici ; le serveur ne fait que l'appeler et le client s'en sert
// pour savoir où proposer de construire.

import { generateBoard, Rng } from './board';
import { ownWorld, generateScenarioBoard, isLand, isSea, SCENARIOS } from './scenarios';
import { TRAIL_COST, CROSSING_ROADS, crossingMain, crossingNextTurn, crossingPoints, initCrossing, parkConvoy } from './crossing';
import { energyMain, energyNextTurn, energyPoints, energySeven, initEnergy } from './energies';
import { bathes, byTrain, hanamiMain, hanamiNextTurn, hanamiPoints, harvest, initHanami, railRate, volcanoSeven } from './hanami';
import { foundable, generateSpaceBoard, HYPER_BONUS, initSpace, launch, shipsOf, SPACE_COSTS, SPACE_DEV_LABEL, SPACE_LIMITS, spaceLabel, spaceMain, spaceNextTurn, spacePoints } from './space';
import { CK_COSTS, ckAutoRespond, ckEndTurn, ckMain, ckPickFrom, ckPlaceKnight, ckPoints, ckRate, ckRespond, ckRoll, initCk } from './ck';
import {
  de,
  PLAYER_COLORS,
  type Action,
  type Card,
  type CkState,
  CARDS,
  type Board,
  type Building,
  type DevCard,
  type GameConfig,
  type GameEvent,
  type GameState,
  type GameView,
  type PlayerView,
  type ResMap,
  type CrossingState,
  type EnergyState,
  type HanamiState,
  type SpaceState,
  type Resource,
  type Tile,
  RESOURCES,
  RESOURCE_LABEL,
  DEV_LABEL,
  TERRAIN_LABEL,
  TERRAIN_RESOURCE,
  emptyRes,
  resTotal,
} from './types';

export class GameError extends Error {}

export function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new GameError(msg);
}

export const COSTS = {
  road: { wood: 1, brick: 1 },
  settlement: { wood: 1, brick: 1, sheep: 1, wheat: 1 },
  city: { wheat: 2, ore: 3 },
  dev: { sheep: 1, wheat: 1, ore: 1 },
  ship: { wood: 1, sheep: 1 },
} satisfies Record<string, Partial<ResMap>>;

export const LIMITS = { road: 15, settlement: 5, city: 4, ship: 15 };

export const DEV_DECK: DevCard[] = [
  ...Array<DevCard>(14).fill('knight'),
  ...Array<DevCard>(5).fill('victory'),
  ...Array<DevCard>(2).fill('roadBuilding'),
  ...Array<DevCard>(2).fill('yearOfPlenty'),
  ...Array<DevCard>(2).fill('monopoly'),
];

/** Grande tablée : 34 cartes. */
export const LARGE_DEV_DECK: DevCard[] = [
  ...Array<DevCard>(20).fill('knight'),
  ...Array<DevCard>(5).fill('victory'),
  ...Array<DevCard>(3).fill('roadBuilding'),
  ...Array<DevCard>(3).fill('yearOfPlenty'),
  ...Array<DevCard>(3).fill('monopoly'),
];

export const DEFAULT_CONFIG: GameConfig = { vpToWin: 10, turnMs: 24 * 3600 * 1000, board: 'random', dice: 'dice' };

/** À partir de 5 joueurs : grand plateau et phase de construction spéciale. */
export const isLarge = (s: { players: unknown[] }) => s.players.length >= 5;

/** Durée maximale de la phase de construction spéciale pour chaque joueur. */
export const SPECIAL_BUILD_MS = { live: 30_000, async: 2 * 3600_000 };

// ───── Paquet du destin ─────
// 36 cartes, autant de chaque somme que de façons de l'obtenir avec deux dés.
// La carte Nouvel An est glissée parmi les 5 dernières ; quand elle sort, on
// rebat tout le paquet.

export function fateDeckCards(): number[] {
  const out: number[] = [];
  for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) out.push(a + b);
  return out;
}

function shuffleFate(rng: Rng): number[] {
  const cards = rng.shuffle(fateDeckCards());
  // On pioche par la fin du tableau : la carte Nouvel An va parmi les 5 premières cases.
  cards.splice(rng.int(5), 0, 0);
  return cards;
}

/** Deux faces de dé qui donnent cette somme, pour l'affichage. */
function facesFor(sum: number, rng: Rng): [number, number] {
  const pairs: [number, number][] = [];
  for (let a = 1; a <= 6; a++) if (sum - a >= 1 && sum - a <= 6) pairs.push([a, sum - a]);
  return rng.pick(pairs);
}

const LOG_MAX = 200;

export interface NewPlayer {
  seat: number;
  name: string;
  color: string;
}

export function createGame(players: NewPlayer[], seed: number, now: number, config: Partial<GameConfig> = {}): GameState {
  const rng = new Rng(seed);
  const cfg = { ...DEFAULT_CONFIG, ...config };
  const large = players.length >= 5 && !cfg.scenario;
  let board: Board;
  let robber: number;
  let pirate: number | null = null;
  if (cfg.scenario === 'stars') ({ board, robber } = generateSpaceBoard(rng));
  else if (cfg.scenario) {
    const sc = SCENARIOS[cfg.scenario];
    cfg.islandBonus ??= sc.islandBonus;
    cfg.discoveryBonus ??= sc.discoveryBonus;
    const g = generateScenarioBoard(rng, cfg.scenario);
    board = g.board;
    robber = g.robber;
    pirate = g.pirate;
  } else {
    board = generateBoard(rng, cfg.board, large ? 'large' : 'base');
    robber = rng.pick(board.tiles.filter((t) => t.terrain === 'desert')).id;
  }
  const order = rng.shuffle([...players]);
  const state: GameState = {
    config: cfg,
    rng: 0,
    board,
    players: order.map((p) => ({ ...p, resources: emptyRes(), dev: [], knights: 0, lastActionAt: now })),
    phase: 'setup',
    current: 0,
    turnNumber: 0,
    setup: { round: 1, need: 'settlement', lastVertex: null },
    rolled: false,
    dice: null,
    devPlayedThisTurn: false,
    pending: null,
    buildings: {},
    roads: {},
    robber,
    bank: large ? { wood: 24, brick: 24, sheep: 24, wheat: 24, ore: 24 } : { wood: 19, brick: 19, sheep: 19, wheat: 19, ore: 19 },
    devDeck: rng.shuffle([...(large ? LARGE_DEV_DECK : DEV_DECK)]),
    trade: null,
    longestRoad: null,
    largestArmy: null,
    winner: null,
    turnStartedAt: now,
    deadline: now + cfg.turnMs,
    diceHistory: Array(13).fill(0),
    log: [],
    fateDeck: cfg.dice === 'deck' ? shuffleFate(rng) : null,
    specialBuild: null,
    ...(cfg.scenario && !ownWorld(cfg.scenario) ? { ships: {}, pirate, shipMoved: false, newShips: [], homeIslands: {} } : {}),
  };
  if (cfg.ck) initCk(state, rng);
  if (cfg.scenario === 'stars') initSpace(state);
  if (cfg.scenario === 'hanami') initHanami(state);
  if (cfg.scenario === 'energies') initEnergy(state);
  if (cfg.scenario === 'crossing') initCrossing(state, rng);
  state.rng = rng.state;
  if (cfg.gentle) log(state, now, 'Brume clémente : elle épargne les joueurs qui n’ont que leurs points de départ.');
  log(state, now, `La partie commence. Ordre : ${state.players.map((p) => p.name).join(', ')}.`);
  return state;
}

// ───────────────────────── Requêtes sur le plateau ─────────────────────────

/** Forme minimale commune à l'état serveur et à la vue client. */
export interface BoardLike {
  board: Board;
  buildings: Record<number, Building>;
  roads: Record<number, number>;
  phase: GameState['phase'];
  setup: GameState['setup'];
  ships?: Record<number, number>;
  pirate?: number | null;
  ck?: Pick<CkState, 'knights'>;
  space?: SpaceState;
  hanami?: HanamiState;
  energy?: EnergyState;
  crossing?: CrossingState;
}

/** Pièce adverse (bâtiment ou chevalier) qui coupe les routes. */
function blocks(g: BoardLike, v: number, player: number): boolean {
  const b = g.buildings[v];
  const k = g.ck?.knights[v];
  return (!!b && b.owner !== player) || (!!k && k.owner !== player);
}

/** Une route se pose le long d'une terre connue ; un navire le long de la mer. */
export function edgeRoadable(g: BoardLike, edge: number): boolean {
  // Grande traversée : sous la brume de l'est, il n'y a que de la terre.
  return g.board.edges[edge].tiles.some((t) => isLand(g.board.tiles[t]) || (!!g.crossing && !!g.board.tiles[t].hidden));
}

export function edgeShippable(g: BoardLike, edge: number): boolean {
  return g.board.edges[edge].tiles.some((t) => isSea(g.board.tiles[t]));
}

function vertexOnLand(g: BoardLike, v: number): boolean {
  return g.board.vertices[v].tiles.some((t) => isLand(g.board.tiles[t]));
}

/** L'île d'un sommet (terre connue), ou null. */
export function islandOf(g: BoardLike, v: number): number | null {
  for (const t of g.board.vertices[v].tiles) {
    const tile = g.board.tiles[t];
    if (isLand(tile) && tile.island !== undefined && tile.island !== null) return tile.island;
  }
  return null;
}

function otherEnd(board: Board, edge: number, v: number) {
  const e = board.edges[edge];
  return e.a === v ? e.b : e.a;
}

export function settlementAllowed(g: BoardLike, player: number, v: number): boolean {
  if (g.space) return foundable(g, player, v);
  if (g.buildings[v] || g.ck?.knights[v]) return false;
  const vert = g.board.vertices[v];
  if (vert.neighbors.some((n) => g.buildings[n])) return false;
  if (!vertexOnLand(g, v)) return false;
  if (g.phase === 'setup') return !g.board.zoned || vert.tiles.some((t) => g.board.tiles[t].start && isLand(g.board.tiles[t]));
  return vert.edges.some((e) => g.roads[e] === player || g.ships?.[e] === player) || byTrain(g, player, v);
}

export function roadAllowed(g: BoardLike, player: number, edge: number): boolean {
  if (g.space) return false;
  if (g.roads[edge] !== undefined || g.ships?.[edge] !== undefined) return false;
  if (!edgeRoadable(g, edge)) return false;
  const e = g.board.edges[edge];
  if (g.phase === 'setup') {
    const last = g.setup?.lastVertex;
    return last !== null && last !== undefined && (e.a === last || e.b === last);
  }
  return [e.a, e.b].some((v) => {
    // Grande traversée : le convoi ouvre la voie, même au bout de la route d'un autre.
    if (g.crossing?.convoys[player]?.at === v) return true;
    const b = g.buildings[v];
    if (b && b.owner === player) return true;
    if (blocks(g, v, player)) return false;
    return g.board.vertices[v].edges.some((x) => x !== edge && g.roads[x] === player);
  });
}

/**
 * Un navire se pose le long de la mer, hors des eaux du corsaire, à partir d'une
 * de ses colonies ou au bout d'un de ses navires (jamais directement au bout d'une route).
 */
export function shipAllowed(g: BoardLike, player: number, edge: number, ignore: number | null = null): boolean {
  if (!g.ships) return false;
  if (g.roads[edge] !== undefined || (g.ships[edge] !== undefined && edge !== ignore)) return false;
  if (!edgeShippable(g, edge)) return false;
  const e = g.board.edges[edge];
  if (g.pirate !== null && g.pirate !== undefined && e.tiles.includes(g.pirate)) return false;
  if (g.phase === 'setup') {
    const last = g.setup?.lastVertex;
    return last !== null && last !== undefined && (e.a === last || e.b === last);
  }
  return [e.a, e.b].some((v) => {
    const b = g.buildings[v];
    if (b && b.owner === player) return true;
    if (b && b.owner !== player) return false;
    return g.board.vertices[v].edges.some((x) => x !== edge && x !== ignore && g.ships![x] === player);
  });
}

export function validShips(g: BoardLike, player: number): number[] {
  if (!g.ships) return [];
  return g.board.edges.filter((e) => shipAllowed(g, player, e.id)).map((e) => e.id);
}

/** Navires déplaçables : au bout ouvert d'une ligne, pas construits ce tour, hors des eaux du corsaire. */
export function movableShips(g: BoardLike & { newShips?: number[]; shipMoved?: boolean }, player: number): number[] {
  if (!g.ships || g.shipMoved) return [];
  return Object.keys(g.ships)
    .map(Number)
    .filter((edge) => {
      if (g.ships![edge] !== player || g.newShips?.includes(edge)) return false;
      const e = g.board.edges[edge];
      if (g.pirate !== null && g.pirate !== undefined && e.tiles.includes(g.pirate)) return false;
      return [e.a, e.b].some((v) => {
        const b = g.buildings[v];
        if (b && b.owner === player) return false;
        return !g.board.vertices[v].edges.some((x) => x !== edge && g.ships![x] === player);
      });
    });
}

export function validSettlements(g: BoardLike, player: number): number[] {
  return g.board.vertices.filter((v) => settlementAllowed(g, player, v.id)).map((v) => v.id);
}

export function validRoads(g: BoardLike, player: number): number[] {
  return g.board.edges.filter((e) => roadAllowed(g, player, e.id)).map((e) => e.id);
}

export function validCities(g: BoardLike, player: number): number[] {
  return Object.entries(g.buildings)
    .filter(([, b]) => b.owner === player && b.kind === 'settlement')
    .map(([v]) => Number(v));
}

export function tradeRate(g: BoardLike & { ck?: Pick<CkState, 'levels' | 'merchant' | 'turn'> }, player: number, res: Card): number {
  return ckRate(g, player, res, portRate(g, player, res));
}

function portRate(g: BoardLike, player: number, res: Card): number {
  let rate = railRate(g, player);
  for (const [v, b] of Object.entries(g.buildings)) {
    if (b.owner !== player) continue;
    const port = g.board.vertices[Number(v)].port;
    if (port === null) continue;
    const kind = g.board.ports[port].kind;
    if (kind === res) rate = Math.min(rate, 2);
    else if (kind === 'any') rate = Math.min(rate, 3);
  }
  return rate;
}

export function countPieces(g: BoardLike, player: number) {
  let roads = 0,
    settlements = 0,
    cities = 0;
  let ships = 0;
  for (const p of Object.values(g.roads)) if (p === player) roads++;
  for (const p of Object.values(g.ships ?? {})) if (p === player) ships++;
  if (g.space) ships = shipsOf(g, player).length;
  for (const b of Object.values(g.buildings)) {
    if (b.owner !== player) continue;
    if (b.kind === 'city') cities++;
    else settlements++;
  }
  return { roads, settlements, cities, ships };
}

/** Route commerciale la plus longue : routes et navires, qui ne se relaient que sur une de ses colonies. */
export function longestRoadOf(g: BoardLike, player: number): number {
  const kind = (e: number): 'road' | 'ship' | null => (g.roads[e] === player ? 'road' : g.ships?.[e] === player ? 'ship' : null);
  const owned = g.board.edges.filter((e) => kind(e.id) !== null).map((e) => e.id);
  if (!owned.length) return 0;
  const used = new Set<number>();
  let best = 0;
  const dfs = (v: number, len: number, last: 'road' | 'ship' | null) => {
    if (len > best) best = len;
    const b = g.buildings[v];
    if (len > 0 && blocks(g, v, player)) return;
    const mine = !!b && b.owner === player;
    for (const e of g.board.vertices[v].edges) {
      const k = kind(e);
      if (!k || used.has(e)) continue;
      if (last && k !== last && !mine) continue;
      used.add(e);
      dfs(otherEnd(g.board, e, v), len + 1, k);
      used.delete(e);
    }
  };
  const starts = new Set<number>();
  for (const e of owned) {
    starts.add(g.board.edges[e].a);
    starts.add(g.board.edges[e].b);
  }
  for (const v of starts) dfs(v, 0, null);
  return best;
}

export function publicPoints(
  s: Pick<GameState, 'buildings' | 'longestRoad' | 'largestArmy'> & {
    players?: { bonusIslands?: number[] }[];
    config?: Pick<GameConfig, 'islandBonus'>;
    ck?: Pick<CkState, 'metropolis' | 'defender' | 'vpCards' | 'merchant'>;
    space?: Pick<SpaceState, 'medals'>;
    hanami?: Pick<HanamiState, 'masters'>;
    energy?: Pick<EnergyState, 'clear'>;
    crossing?: Pick<CrossingState, 'delivered' | 'east'>;
  },
  player: number,
): number {
  let pts = (s.players?.[player]?.bonusIslands?.length ?? 0) * (s.config?.islandBonus ?? 0) + ckPoints(s, player) + spacePoints(s, player) + hanamiPoints(s, player) + energyPoints(s, player) + crossingPoints(s, player);
  for (const b of Object.values(s.buildings)) if (b.owner === player) pts += b.kind === 'city' ? 2 : 1;
  if (s.longestRoad?.player === player) pts += 2;
  if (s.largestArmy?.player === player) pts += 2;
  return pts;
}

export function totalPoints(s: GameState, player: number): number {
  return publicPoints(s, player) + s.players[player].dev.filter((d) => d.card === 'victory').length;
}

// ───────────────────────────── Application ─────────────────────────────

export interface ApplyResult {
  state: GameState;
  events: GameEvent[];
}

export function applyAction(prev: GameState, player: number, action: Action, now: number): ApplyResult {
  assert(prev.phase !== 'ended', 'La partie est terminée.');
  assert(!prev.paused, 'La partie est en pause.');
  assert(player >= 0 && player < prev.players.length, 'Joueur inconnu.');
  const s: GameState = structuredClone(prev);
  const rng = new Rng(s.rng);
  const ev: GameEvent[] = [];
  const ctx = { s, rng, ev, now, player };

  switch (action.type) {
    case 'discard':
      doDiscard(ctx, action.resources);
      break;
    case 'respondTrade':
      doRespondTrade(ctx, action.accept);
      break;
    case 'pickGold':
      doPickGold(ctx, action.resources);
      break;
    case 'respond':
      assert(s.ck, 'Action impossible.');
      ckRespond(ctx, action);
      break;
    default:
      assert(player === s.current, "Ce n'est pas ton tour.");
      if (s.phase === 'setup') doSetup(ctx, action);
      else doMain(ctx, action);
  }

  // Une réponse attendue d'autres joueurs a son propre délai, puis le tour reprend avec un délai neuf.
  if ((prev.pending?.kind === 'respond') !== (s.pending?.kind === 'respond')) startTurnClock(s, now);
  s.players[player].lastActionAt = now;
  s.rng = rng.state;
  checkWinner(ctx);
  return { state: s, events: ev };
}

/** Met la partie en pause ou la relance ; le temps restant du tour est conservé. */
export function setPaused(prev: GameState, player: number, paused: boolean, now: number): GameState {
  assert(prev.phase !== 'ended', 'La partie est terminée.');
  assert(!!prev.paused !== paused, paused ? 'La partie est déjà en pause.' : "La partie n'est pas en pause.");
  const s = structuredClone(prev);
  if (paused) s.paused = { at: now, by: player };
  else {
    const spent = now - s.paused!.at;
    s.turnStartedAt += spent;
    s.deadline += spent;
    s.paused = null;
  }
  log(s, now, `${name(s, player)} ${paused ? 'met la partie en pause' : 'relance la partie'}.`, { player });
  return s;
}

export interface Ctx {
  s: GameState;
  rng: Rng;
  ev: GameEvent[];
  now: number;
  player: number;
}

export function name(s: GameState, p: number) {
  return s.players[p].name;
}

export function log(s: GameState, now: number, text: string, extra: { to?: number[]; player?: number } = {}) {
  s.log.push({ at: now, text, ...extra });
  if (s.log.length > LOG_MAX) s.log.splice(0, s.log.length - LOG_MAX);
}

type World = { space?: unknown; hanami?: unknown; crossing?: unknown };
export const resLabel = (s: World, k: Card) => (s.space ? spaceLabel(k) : s.hanami && k === 'wheat' ? 'Riz' : RESOURCE_LABEL[k]);
export const devLabel = (s: World, c: DevCard) => (s.space ? SPACE_DEV_LABEL[c] : DEV_LABEL[c]);
export const costsOf = (s: World): Record<keyof typeof COSTS, Partial<ResMap>> => (s.space ? SPACE_COSTS : s.crossing ? { ...COSTS, road: TRAIL_COST } : COSTS);
export const limitsOf = (s: World) => (s.space ? SPACE_LIMITS : s.crossing ? { ...LIMITS, road: CROSSING_ROADS } : LIMITS);

export function fmtRes(r: Partial<ResMap>, s: World = {}): string {
  const parts = CARDS.filter((k) => (r[k] ?? 0) > 0).map((k) => `${r[k]} ${resLabel(s, k).toLowerCase()}`);
  return parts.length ? parts.join(', ') : 'rien';
}

export function hasRes(have: ResMap, need: Partial<ResMap>) {
  return CARDS.every((k) => (have[k] ?? 0) >= (need[k] ?? 0));
}

export function pay(s: GameState, p: number, cost: Partial<ResMap>) {
  assert(hasRes(s.players[p].resources, cost), 'Ressources insuffisantes.');
  for (const k of CARDS) {
    const n = cost[k] ?? 0;
    if (!n) continue;
    s.players[p].resources[k] = (s.players[p].resources[k] ?? 0) - n;
    s.bank[k] = (s.bank[k] ?? 0) + n;
  }
}

export function give(s: GameState, p: number, gain: Partial<ResMap>) {
  for (const k of CARDS) {
    const n = gain[k] ?? 0;
    if (!n) continue;
    s.players[p].resources[k] = (s.players[p].resources[k] ?? 0) + n;
    s.bank[k] = (s.bank[k] ?? 0) - n;
  }
}

export function sanitize(r: Partial<ResMap> | undefined): Partial<ResMap> {
  const out: Partial<ResMap> = {};
  for (const k of CARDS) {
    const n = r?.[k] ?? 0;
    assert(Number.isInteger(n) && n >= 0 && n <= 19, 'Quantité invalide.');
    if (n > 0) out[k] = n;
  }
  return out;
}

export function startTurnClock(s: GameState, now: number) {
  s.turnStartedAt = now;
  s.deadline = now + s.config.turnMs;
}

// ───── Mise en place ─────

function doSetup(ctx: Ctx, action: Action) {
  const { s, now, player } = ctx;
  const st = s.setup!;
  assert(s.pending?.kind !== 'gold', "On attend le choix de l'or.");
  if (action.type === 'placeShip') {
    assert(st.need === 'road', "Pose d'abord ta colonie.");
    assert(s.board.edges[action.edge], 'Emplacement inconnu.');
    assert(shipAllowed(s, player, action.edge), 'Le navire doit partir de la colonie que tu viens de poser, en mer.');
    s.ships![action.edge] = player;
    ctx.ev.push({ type: 'build', kind: 'ship', at: action.edge, player });
    revealAround(ctx, action.edge);
    return finishSetupRoad(ctx);
  }
  if (action.type === 'placeSettlement') {
    assert(st.need === 'settlement', "Pose d'abord ta route.");
    assert(s.board.vertices[action.vertex], 'Emplacement inconnu.');
    assert(settlementAllowed(s, player, action.vertex), 'Emplacement interdit (règle de distance).');
    const city = startsWithCity(s) && st.round === 2;
    s.buildings[action.vertex] = { owner: player, kind: city ? 'city' : 'settlement' };
    ctx.ev.push({ type: 'build', kind: city ? 'city' : 'settlement', at: action.vertex, player });
    st.need = 'road';
    st.lastVertex = action.vertex;
    parkConvoy(s, player, action.vertex);
    if (st.round === 2) {
      const gain: Partial<ResMap> = {};
      // Une case encore sous la brume garde son secret, et ne donne rien.
      const near = s.board.vertices[action.vertex].tiles.filter((t) => !s.board.tiles[t].hidden);
      for (const t of near) {
        const res = TERRAIN_RESOURCE[s.board.tiles[t].terrain];
        if (res) gain[res] = (gain[res] ?? 0) + 1;
      }
      give(s, player, gain);
      ctx.ev.push({ type: 'produce', tiles: near, gains: { [player]: gain } });
      log(s, now, `${name(s, player)} pose ${s.space ? 'sa station' : city ? 'sa ville' : 'sa seconde colonie'} et reçoit ${fmtRes(gain, s)}.`, { player });
      const gold = s.board.vertices[action.vertex].tiles.filter((t) => s.board.tiles[t].terrain === 'gold' && isLand(s.board.tiles[t])).length;
      if (gold) addGold(ctx, player, gold);
    } else {
      log(s, now, `${name(s, player)} pose une ${s.space ? 'base' : 'colonie'}.`, { player });
    }
    if (s.homeIslands) {
      const isl = islandOf(s, action.vertex);
      const home = (s.homeIslands[player] ??= []);
      if (isl !== null && !home.includes(isl)) home.push(isl);
    }
    // Constellations : pas de route à poser ; le premier vaisseau attend à la station.
    if (s.space) {
      if (st.round === 2) launch(ctx, action.vertex);
      finishSetupRoad(ctx);
    }
    return;
  }
  if (action.type === 'placeRoad') {
    assert(st.need === 'road', "Pose d'abord ta colonie.");
    assert(s.board.edges[action.edge], 'Emplacement inconnu.');
    assert(roadAllowed(s, player, action.edge), 'La route doit partir de la colonie que tu viens de poser.');
    s.roads[action.edge] = player;
    ctx.ev.push({ type: 'build', kind: 'road', at: action.edge, player });
    revealAround(ctx, action.edge);
    return finishSetupRoad(ctx);
  }
  throw new GameError('Action impossible pendant la mise en place.');
}

function finishSetupRoad(ctx: Ctx) {
  const { s, now } = ctx;
  const st = s.setup!;
  {
    const n = s.players.length;
    const lastOfRound1 = st.round === 1 && s.current === n - 1;
    const lastOfRound2 = st.round === 2 && s.current === 0;
    if (lastOfRound2) {
      s.phase = 'main';
      s.setup = null;
      s.current = 0;
      s.turnNumber = 1;
      s.rolled = false;
      log(s, now, `Mise en place terminée. ${name(s, 0)} ouvre la partie.`);
    } else {
      if (lastOfRound1) st.round = 2;
      else s.current += st.round === 1 ? 1 : -1;
      st.need = 'settlement';
      st.lastVertex = null;
    }
    startTurnClock(s, now);
    ctx.ev.push({ type: 'turn', player: s.current });
  }
}

// ───── Tour principal ─────

function doMain(ctx: Ctx, action: Action) {
  const { s, player, now } = ctx;
  const pending = s.pending;

  if (pending?.kind === 'discard') throw new GameError('On attend que les joueurs défaussent.');
  if (pending?.kind === 'gold') throw new GameError("On attend que les joueurs choisissent leur or.");
  if (pending?.kind === 'respond') throw new GameError('On attend la réponse des joueurs.');
  if (pending?.kind === 'pick') {
    assert(action.type === 'pickFrom', 'Choisis d’abord les cartes à prendre.');
    return ckPickFrom(ctx, action);
  }
  if (pending?.kind === 'placeKnight') {
    assert(action.type === 'placeKnight', 'Place d’abord le chevalier déserteur.');
    return ckPlaceKnight(ctx, action.vertex);
  }
  if (pending?.kind === 'robber') {
    assert(action.type === 'moveRobber', "Déplace d'abord la brume.");
    return doMoveRobber(ctx, action.tile, action.victim ?? null);
  }
  if (pending?.kind === 'roadBuilding') {
    assert(action.type === 'placeRoad' || action.type === 'placeShip', s.ships ? 'Pose tes routes ou navires gratuits.' : 'Pose tes routes gratuites.');
    const ship = action.type === 'placeShip';
    const pieces = countPieces(s, player);
    if (ship) {
      assert(pieces.ships < LIMITS.ship && shipAllowed(s, player, action.edge), 'Navire impossible ici.');
      s.ships![action.edge] = player;
      s.newShips?.push(action.edge);
    } else {
      assert(pieces.roads < limitsOf(s).road && roadAllowed(s, player, action.edge), 'Route impossible ici.');
      s.roads[action.edge] = player;
    }
    ctx.ev.push({ type: 'build', kind: ship ? 'ship' : 'road', at: action.edge, player });
    pending.remaining--;
    if (pending.remaining <= 0 || !canPlaceFreeRoad(s, player)) s.pending = null;
    log(s, now, `${name(s, player)} pose ${ship ? 'un navire gratuit' : 'une route gratuite'}.`, { player });
    revealAround(ctx, action.edge);
    updateLongestRoad(ctx);
    return;
  }

  if (s.specialBuild) {
    // Phase de construction spéciale : construire ou acheter, rien d'autre.
    const allowed = ['placeRoad', 'placeShip', 'placeSettlement', 'buildCity', 'buyDev', 'endTurn'];
    assert(allowed.includes(action.type), 'Pendant la phase de construction spéciale, on peut seulement construire ou acheter une carte.');
    if (action.type === 'endTurn') return nextSpecialBuilder(ctx);
  }

  if (s.ck && action.type === 'playProgress' && action.card === 'alchemist') {
    ckMain(ctx, action);
    return;
  }

  switch (action.type) {
    case 'roll':
      return s.ck ? ckRoll(ctx) : doRoll(ctx);
    case 'playDev':
      return doPlayDev(ctx, action);
    case 'endTurn':
      assert(s.rolled, 'Lance les dés avant de finir ton tour.');
      return endTurn(ctx);
  }

  assert(s.rolled, "Lance d'abord les dés.");
  if (s.ck && ckMain(ctx, action)) return;
  if (s.space && spaceMain(ctx, action)) return;
  if (s.hanami && hanamiMain(ctx, action)) return;
  if (s.energy && energyMain(ctx, action)) return;
  if (s.crossing && crossingMain(ctx, action)) return;

  switch (action.type) {
    case 'placeRoad': {
      assert(s.board.edges[action.edge], 'Emplacement inconnu.');
      assert(countPieces(s, player).roads < limitsOf(s).road, 'Plus de route disponible.');
      assert(roadAllowed(s, player, action.edge), 'La route doit prolonger ton réseau.');
      pay(s, player, costsOf(s).road);
      s.roads[action.edge] = player;
      ctx.ev.push({ type: 'build', kind: 'road', at: action.edge, player });
      log(s, now, `${name(s, player)} construit une route.`, { player });
      revealAround(ctx, action.edge);
      updateLongestRoad(ctx);
      return;
    }
    case 'placeShip': {
      assert(s.ships, "Pas de navires dans cette partie.");
      assert(s.board.edges[action.edge], 'Emplacement inconnu.');
      assert(countPieces(s, player).ships < LIMITS.ship, 'Plus de navire disponible.');
      assert(shipAllowed(s, player, action.edge), 'Le navire doit prolonger ta ligne maritime, hors des eaux du corsaire.');
      pay(s, player, COSTS.ship);
      s.ships[action.edge] = player;
      s.newShips?.push(action.edge);
      ctx.ev.push({ type: 'build', kind: 'ship', at: action.edge, player });
      log(s, now, `${name(s, player)} construit un navire.`, { player });
      revealAround(ctx, action.edge);
      updateLongestRoad(ctx);
      return;
    }
    case 'moveShip': {
      assert(s.ships, "Pas de navires dans cette partie.");
      assert(!s.specialBuild, 'Pas de déplacement pendant la construction spéciale.');
      assert(movableShips(s, player).includes(action.from), s.shipMoved ? 'Un seul navire déplacé par tour.' : 'Ce navire ne peut pas bouger : il doit être au bout ouvert de ta ligne et ne pas avoir été construit ce tour.');
      assert(action.to !== action.from && s.board.edges[action.to], 'Choisis un autre emplacement.');
      assert(shipAllowed(s, player, action.to, action.from), 'Le navire doit rester relié à ta ligne maritime.');
      delete s.ships[action.from];
      s.ships[action.to] = player;
      s.shipMoved = true;
      ctx.ev.push({ type: 'build', kind: 'ship', at: action.to, player });
      log(s, now, `${name(s, player)} déplace un navire.`, { player });
      revealAround(ctx, action.to);
      updateLongestRoad(ctx);
      return;
    }
    case 'placeSettlement': {
      assert(s.board.vertices[action.vertex], 'Emplacement inconnu.');
      assert(countPieces(s, player).settlements < LIMITS.settlement, 'Plus de colonie disponible.');
      assert(settlementAllowed(s, player, action.vertex), 'Emplacement interdit : il faut une route à toi et aucun voisin direct.');
      pay(s, player, COSTS.settlement);
      s.buildings[action.vertex] = { owner: player, kind: 'settlement' };
      ctx.ev.push({ type: 'build', kind: 'settlement', at: action.vertex, player });
      log(s, now, `${name(s, player)} fonde une colonie.`, { player });
      awardIsland(ctx, action.vertex);
      updateLongestRoad(ctx);
      return;
    }
    case 'buildCity': {
      const b = s.buildings[action.vertex];
      assert(b && b.owner === player && b.kind === 'settlement', 'Il faut une de tes colonies.');
      assert(countPieces(s, player).cities < LIMITS.city, 'Plus de ville disponible.');
      // Médecine : la ville coûte 2 minerai et 1 blé, une fois.
      if (s.ck?.turn.medicine && hasRes(s.players[player].resources, CK_COSTS.medicineCity)) {
        pay(s, player, CK_COSTS.medicineCity);
        s.ck.turn.medicine = false;
      } else pay(s, player, COSTS.city);
      b.kind = 'city';
      ctx.ev.push({ type: 'build', kind: 'city', at: action.vertex, player });
      log(s, now, `${name(s, player)} transforme une colonie en ville.`, { player });
      return;
    }
    case 'buyDev': {
      assert(!s.ck, 'Pas de cartes développement avec Cités et Remparts : les cartes progrès viennent du dé événement.');
      assert(s.devDeck.length > 0, 'La pioche de cartes est vide.');
      pay(s, player, COSTS.dev);
      const card = s.devDeck.pop()!;
      s.players[player].dev.push({ card, boughtOnTurn: s.turnNumber });
      ctx.ev.push({ type: 'dev', player, card: null });
      log(s, now, `${name(s, player)} achète une carte développement.`, { player });
      log(s, now, `Tu as pioché : ${devLabel(s, card)}.`, { to: [player] });
      return;
    }
    case 'bankTrade': {
      const count = action.count ?? 1;
      assert(Number.isInteger(count) && count >= 1 && count <= 10, 'Quantité invalide.');
      const kinds: readonly Card[] = s.ck ? CARDS : RESOURCES;
      assert(kinds.includes(action.give) && kinds.includes(action.get), 'Ressource inconnue.');
      assert(action.give !== action.get, 'Choisis deux ressources différentes.');
      const rate = tradeRate(s, player, action.give);
      assert((s.bank[action.get] ?? 0) >= count, 'La banque est à court.');
      pay(s, player, { [action.give]: rate * count });
      give(s, player, { [action.get]: count });
      ctx.ev.push({ type: 'trade', a: player, b: 'bank' });
      log(s, now, `${name(s, player)} échange ${rate * count} ${resLabel(s, action.give).toLowerCase()} contre ${count} ${resLabel(s, action.get).toLowerCase()} (${rate}:1).`, { player });
      return;
    }
    case 'offerTrade': {
      const giveR = sanitize(action.give);
      const getR = sanitize(action.get);
      assert(resTotal(giveR) > 0 && resTotal(getR) > 0, 'Il faut donner et recevoir quelque chose.');
      assert(CARDS.every((k) => !(giveR[k] && getR[k])), 'Une même ressource ne peut pas être des deux côtés.');
      assert(hasRes(s.players[player].resources, giveR), "Tu n'as pas ces ressources.");
      s.trade = { from: player, give: giveR, get: getR, responses: {}, auto: !!action.auto };
      log(s, now, `${name(s, player)} propose ${fmtRes(giveR, s)} contre ${fmtRes(getR, s)}${action.auto ? ' (conclu avec le premier qui accepte)' : ''}.`, { player });
      return;
    }
    case 'confirmTrade': {
      const t = s.trade;
      assert(t, 'Aucune offre en cours.');
      assert(t.responses[action.with] === true, "Ce joueur n'a pas accepté.");
      assert(hasRes(s.players[player].resources, t.give), "Tu n'as plus ces ressources.");
      assert(hasRes(s.players[action.with].resources, t.get), "L'autre joueur n'a plus ces ressources.");
      executeTrade(ctx, action.with);
      return;
    }
    case 'cancelTrade':
      s.trade = null;
      return;
  }
  throw new GameError('Action impossible maintenant.');
}

function doRoll(ctx: Ctx) {
  const { s, rng, now, player } = ctx;
  assert(!s.rolled, 'Les dés ont déjà été lancés.');
  let dice: [number, number];
  if (s.fateDeck) {
    let card = s.fateDeck.pop();
    if (card === 0 || card === undefined) {
      log(s, now, 'Carte Nouvel An : le Paquet du destin est rebattu.');
      s.fateDeck = shuffleFate(rng);
      card = s.fateDeck.pop()!;
    }
    dice = facesFor(card, rng);
  } else dice = [1 + rng.int(6), 1 + rng.int(6)];
  const sum = dice[0] + dice[1];
  s.dice = dice;
  s.rolled = true;
  s.diceHistory[sum]++;
  ctx.ev.push({ type: 'roll', dice, player });

  if (sum === 7) {
    const amounts: Record<number, number> = {};
    s.players.forEach((p, i) => {
      const n = resTotal(p.resources);
      if (n > (s.hanami && bathes(s, i) ? 9 : 7)) amounts[i] = Math.floor(n / 2);
    });
    log(s, now, `${name(s, player)} fait 7 : ${s.space ? 'le trou noir se réveille' : 'la brume se lève'}.`, { player });
    volcanoSeven(ctx);
    energySeven(ctx);
    if (Object.keys(amounts).length) {
      s.pending = { kind: 'discard', amounts };
      log(s, now, `${Object.keys(amounts).map((i) => name(s, Number(i))).join(', ')} doi${Object.keys(amounts).length > 1 ? 'vent' : 't'} défausser la moitié de sa main.`);
      // Les joueurs qui défaussent disposent eux aussi d'un délai complet.
      startTurnClock(s, now);
    } else {
      s.pending = { kind: 'robber', reason: 'seven' };
    }
    return;
  }

  const tiles = s.board.tiles.filter((t) => t.number === sum && t.id !== s.robber && !t.hidden && !t.flooded && harvest(s, t) > 0);
  const owed: Record<number, Partial<ResMap>> = {};
  for (const t of tiles) {
    const res = TERRAIN_RESOURCE[t.terrain];
    if (!res) continue;
    for (const v of t.vertices) {
      const b = s.buildings[v];
      if (!b) continue;
      const o = (owed[b.owner] ??= {});
      o[res] = (o[res] ?? 0) + (b.kind === 'city' ? 2 : 1) * harvest(s, t);
    }
  }
  if (s.hanami) s.hanami.rich = s.hanami.rich.filter((id) => !tiles.some((t) => t.id === id));
  // Pénurie : si la banque ne peut servir tout le monde, personne ne reçoit
  // cette ressource, sauf s'il n'y a qu'un seul bénéficiaire.
  const gains: Record<number, Partial<ResMap>> = {};
  for (const k of RESOURCES) {
    const who = Object.keys(owed).map(Number).filter((p) => (owed[p][k] ?? 0) > 0);
    const demand = who.reduce((n, p) => n + (owed[p][k] ?? 0), 0);
    if (!demand) continue;
    if (demand <= s.bank[k]) who.forEach((p) => ((gains[p] ??= {})[k] = owed[p][k]));
    else if (who.length === 1 && s.bank[k] > 0) (gains[who[0]] ??= {})[k] = s.bank[k];
  }
  for (const [p, g] of Object.entries(gains)) give(s, Number(p), g);
  ctx.ev.push({ type: 'produce', tiles: tiles.map((t) => t.id), gains });
  const parts = Object.entries(gains).map(([p, g]) => `${name(s, Number(p))} reçoit ${fmtRes(g, s)}`);
  // Rivières d'or : une ressource au choix par colonie, deux par ville.
  const gold: Record<number, number> = {};
  for (const t of tiles) {
    if (t.terrain !== 'gold' || t.hidden) continue;
    for (const v of t.vertices) {
      const b = s.buildings[v];
      if (b) gold[b.owner] = (gold[b.owner] ?? 0) + (b.kind === 'city' ? 2 : 1);
    }
  }
  for (const [p, n] of Object.entries(gold)) parts.push(`${name(s, Number(p))} ${s.space ? `choisit ${n} ressource${n > 1 ? 's' : ''} rare${n > 1 ? 's' : ''}` : `trouve ${n} pépite${n > 1 ? 's' : ''} d'or`}`);
  log(s, now, `${s.fateDeck ? 'Carte' : 'Dés'} : ${sum}. ${parts.length ? parts.join(' · ') + '.' : 'Personne ne produit.'}`, { player });
  for (const [p, n] of Object.entries(gold)) addGold(ctx, Number(p), n);
}

function doDiscard(ctx: Ctx, resources: Partial<ResMap>) {
  const { s, player, now } = ctx;
  const p = s.pending;
  assert(p?.kind === 'discard' && p.amounts[player] !== undefined, "Tu n'as rien à défausser.");
  const r = sanitize(resources);
  assert(resTotal(r) === p.amounts[player], `Il faut défausser exactement ${p.amounts[player]} cartes.`);
  pay(s, player, r);
  delete p.amounts[player];
  log(s, now, `${name(s, player)} défausse ${resTotal(r)} cartes.`, { player });
  if (Object.keys(p.amounts).length === 0) {
    // Cités et Remparts : la brume ne bouge qu'après la première attaque barbare.
    s.pending = s.ck && !s.ck.attacks ? null : { kind: 'robber', reason: 'seven' };
    startTurnClock(s, now);
  }
}

function doMoveRobber(ctx: Ctx, tile: number, victim: number | null) {
  const { s, rng, now, player } = ctx;
  const target = s.board.tiles[tile];
  assert(target, 'Case inconnue.');
  const pirate = isSea(target);
  assert(!target.hidden, 'Case encore sous le brouillard.');
  if (pirate) {
    assert(s.pirate !== undefined && s.pirate !== null, 'La brume ne va pas en mer.');
    assert(tile !== s.pirate, 'Le corsaire doit changer de case.');
  } else assert(tile !== s.robber, 'La brume doit changer de case.');
  assert(robberSpots(s, player).includes(tile), 'Brume clémente : cette case touche un joueur protégé.');
  const victims = robberVictims(s, tile, player);
  const bishop = s.pending?.kind === 'robber' && s.pending.reason === 'bishop';
  if (bishop) victim = null;
  else if (victims.length) {
    assert(victim !== null && victims.includes(victim), 'Choisis un joueur à voler.');
  } else victim = null;
  if (pirate) s.pirate = tile;
  else s.robber = tile;
  s.pending = null;
  ctx.ev.push({ type: 'robber', tile, player, victim });
  log(s, now, `${name(s, player)} déplace ${pirate ? 'le corsaire' : s.space ? 'le trou noir' : 'la brume'}${victim !== null ? ` et vole une carte à ${name(s, victim)}` : bishop && victims.length ? ` et vole une carte à ${victims.map((v) => name(s, v)).join(', ')}` : ''}.`, { player });
  for (const v of bishop ? victims : victim !== null ? [victim] : []) stealFrom(ctx, v);
}

/** Vole une carte au hasard (marchandises comprises). */
function stealFrom(ctx: Ctx, victim: number) {
  const { s, rng, now, player } = ctx;
  const hand = CARDS.flatMap((k) => Array<Card>(s.players[victim].resources[k] ?? 0).fill(k));
  if (!hand.length) return;
  const stolen = rng.pick(hand);
  s.players[victim].resources[stolen] = (s.players[victim].resources[stolen] ?? 0) - 1;
  s.players[player].resources[stolen] = (s.players[player].resources[stolen] ?? 0) + 1;
  log(s, now, `Carte volée à ${name(s, victim)} : ${resLabel(s, stolen)}.`, { to: [player, victim] });
}

/** Cités et Remparts, Constellations, Partie éclair : la seconde pièce de la mise en place est une ville. */
export const startsWithCity = (s: { ck?: unknown; space?: unknown; config: GameConfig }) => !!s.ck || !!s.space || s.config.board === 'small';

/** Joueurs que la Brume clémente protège de `player` : ceux qui n'ont que leurs points de départ. */
export function sheltered(s: BoardLike & Parameters<typeof publicPoints>[0] & { config: GameConfig; players: unknown[] }, player: number): number[] {
  if (!s.config.gentle) return [];
  const start = startsWithCity(s) ? 3 : 2;
  return s.players.flatMap((_, i) => (i !== player && publicPoints(s, i) <= start ? [i] : []));
}

/** Cases où `player` peut mener la brume (ou le corsaire). */
export function robberSpots(s: Parameters<typeof sheltered>[0] & { robber: number }, player: number): number[] {
  const pirate = s.pirate !== undefined && s.pirate !== null;
  const all = s.board.tiles.filter((t) => (isLand(t) && !t.town && t.id !== s.robber) || (pirate && isSea(t) && t.id !== s.pirate));
  const safe = sheltered(s, player);
  const open = all.filter((t) => !(isSea(t) ? t.edges.map((e) => s.ships?.[e]) : t.vertices.map((v) => s.buildings[v]?.owner)).some((o) => o !== undefined && safe.includes(o)));
  // Plus aucune terre libre de joueur protégé : la règle s'efface à terre, la brume doit pouvoir bouger.
  return (open.some(isLand) ? open : all.filter((t) => isLand(t) || open.includes(t))).map((t) => t.id);
}

export function robberVictims(s: BoardLike & { players: { resources?: ResMap | null; resourceCount?: number }[] }, tile: number, player: number): number[] {
  const set = new Set<number>();
  const t = s.board.tiles[tile];
  // Le corsaire vole les navires qui bordent sa case ; la brume, les colonies.
  const owners = isSea(t) ? t.edges.map((e) => s.ships?.[e]).filter((o) => o !== undefined) : t.vertices.map((v) => s.buildings[v]?.owner).filter((o) => o !== undefined);
  for (const o of owners as number[]) {
    if (o === player) continue;
    const p = s.players[o];
    const count = p.resources ? resTotal(p.resources) : (p.resourceCount ?? 0);
    if (count > 0) set.add(o);
  }
  return [...set];
}

function doPlayDev(ctx: Ctx, action: Extract<Action, { type: 'playDev' }>) {
  const { s, player, now } = ctx;
  assert(!s.ck, 'Pas de cartes développement avec Cités et Remparts.');
  assert(!s.devPlayedThisTurn, 'Une seule carte développement par tour.');
  const me = s.players[player];
  const idx = me.dev.findIndex((d) => d.card === action.card && d.boughtOnTurn < s.turnNumber);
  assert(idx >= 0, me.dev.some((d) => d.card === action.card) ? 'Carte achetée ce tour-ci : joue-la au prochain.' : "Tu n'as pas cette carte.");

  switch (action.card) {
    case 'knight':
      me.knights++;
      s.pending = { kind: 'robber', reason: 'knight' };
      if (me.knights >= 3 && (!s.largestArmy || me.knights > s.largestArmy.size)) {
        if (s.largestArmy?.player !== player) log(s, now, `${me.name} ${s.space ? 'a la plus grande escorte' : "prend l'armée la plus puissante"}.`, { player });
        s.largestArmy = { player, size: me.knights };
      }
      break;
    case 'roadBuilding': {
      if (s.space) {
        assert(shipsOf(s, player).length > 0, 'Il te faut un vaisseau en vol.');
        s.space.hyper = true;
        log(s, now, `${me.name} ouvre l’hyperespace : ${HYPER_BONUS} pas de plus ce tour.`, { player });
        break;
      }
      assert(canPlaceFreeRoad(s, player), s.ships ? 'Aucune route ni aucun navire ne peut être posé.' : 'Aucune route ne peut être posée.');
      s.pending = { kind: 'roadBuilding', remaining: 2 };
      break;
    }
    case 'yearOfPlenty': {
      const list = action.resources ?? [];
      assert(list.length === 2 && list.every((r) => RESOURCES.includes(r)), 'Choisis deux ressources.');
      const want: Partial<ResMap> = {};
      for (const r of list) want[r] = (want[r] ?? 0) + 1;
      assert(RESOURCES.every((k) => s.bank[k] >= (want[k] ?? 0)), 'La banque est à court.');
      give(s, player, want);
      log(s, now, `${me.name} reçoit ${fmtRes(want, s)}.`, { player });
      break;
    }
    case 'monopoly': {
      const r = action.resource;
      assert(r && RESOURCES.includes(r), 'Choisis une ressource.');
      let total = 0;
      s.players.forEach((p, i) => {
        if (i === player) return;
        total += p.resources[r];
        p.resources[r] = 0;
      });
      me.resources[r] += total;
      log(s, now, `${me.name} rafle ${total} ${resLabel(s, r).toLowerCase()}.`, { player });
      break;
    }
    default:
      throw new GameError('Carte inconnue.');
  }
  me.dev.splice(idx, 1);
  s.devPlayedThisTurn = true;
  ctx.ev.push({ type: 'dev', player, card: action.card });
  log(s, now, `${me.name} joue « ${devLabel(s, action.card)} ».`, { player });
}

function executeTrade(ctx: Ctx, other: number) {
  const { s, now } = ctx;
  const t = s.trade!;
  for (const k of CARDS) {
    const a = t.give[k] ?? 0;
    const b = t.get[k] ?? 0;
    if (!a && !b) continue;
    s.players[t.from].resources[k] = (s.players[t.from].resources[k] ?? 0) + b - a;
    s.players[other].resources[k] = (s.players[other].resources[k] ?? 0) + a - b;
  }
  s.trade = null;
  ctx.ev.push({ type: 'trade', a: t.from, b: other });
  log(s, now, `${name(s, t.from)} et ${name(s, other)} concluent l'échange : ${fmtRes(t.give, s)} contre ${fmtRes(t.get, s)}.`, { player: t.from });
}

function doRespondTrade(ctx: Ctx, accept: boolean) {
  const { s, player, now } = ctx;
  const t = s.trade;
  assert(s.phase === 'main' && t, 'Aucune offre en cours.');
  assert(player !== t.from, 'Tu ne peux pas répondre à ta propre offre.');
  if (accept) assert(hasRes(s.players[player].resources, t.get), "Tu n'as pas les ressources demandées.");
  t.responses[player] = accept;
  log(s, now, `${name(s, player)} ${accept ? 'accepte' : 'refuse'} l'offre.`, { player });
  // Offre « automatique » : l'échange se fait sans attendre le retour de celui qui l'a proposée.
  if (accept && t.auto && hasRes(s.players[t.from].resources, t.give)) executeTrade(ctx, player);
}

function endTurn(ctx: Ctx) {
  const { s } = ctx;
  s.trade = null;
  ckEndTurn(s);
  if (isLarge(s)) {
    const n = s.players.length;
    const queue = Array.from({ length: n - 1 }, (_, i) => (s.current + 1 + i) % n);
    s.specialBuild = { after: s.current, queue };
    return nextSpecialBuilder(ctx);
  }
  startNextTurn(ctx, (s.current + 1) % s.players.length);
}

/** Un joueur peut-il construire ou acheter quoi que ce soit ? */
export function canBuildAnything(s: GameState, p: number): boolean {
  const have = s.players[p].resources;
  const pieces = countPieces(s, p);
  if (hasRes(have, costsOf(s).road) && pieces.roads < limitsOf(s).road && validRoads(s, p).length) return true;
  if (hasRes(have, COSTS.settlement) && pieces.settlements < LIMITS.settlement && validSettlements(s, p).length) return true;
  if (hasRes(have, COSTS.city) && pieces.cities < LIMITS.city && validCities(s, p).length) return true;
  return hasRes(have, COSTS.dev) && s.devDeck.length > 0;
}

/** Passe au constructeur suivant ; ceux qui ne peuvent rien construire passent d'office. */
function nextSpecialBuilder(ctx: Ctx) {
  const { s, now } = ctx;
  const sb = s.specialBuild!;
  while (sb.queue.length) {
    const p = sb.queue.shift()!;
    if (!canBuildAnything(s, p)) continue;
    s.current = p;
    s.turnStartedAt = now;
    s.deadline = now + Math.min(s.config.turnMs, s.config.turnMs <= 600_000 ? SPECIAL_BUILD_MS.live : SPECIAL_BUILD_MS.async);
    ctx.ev.push({ type: 'turn', player: p });
    log(s, now, `Construction spéciale : ${name(s, p)} peut construire.`);
    return;
  }
  const next = (sb.after + 1) % s.players.length;
  s.specialBuild = null;
  startNextTurn(ctx, next);
}

function startNextTurn(ctx: Ctx, next: number) {
  const { s, now } = ctx;
  s.current = next;
  s.turnNumber++;
  s.rolled = false;
  s.devPlayedThisTurn = false;
  spaceNextTurn(s);
  hanamiNextTurn(s);
  energyNextTurn(s);
  crossingNextTurn(s);
  if (s.ships) {
    s.shipMoved = false;
    s.newShips = [];
  }
  startTurnClock(s, now);
  ctx.ev.push({ type: 'turn', player: s.current });
  log(s, now, `Au tour ${de(name(s, s.current))}.`);
}

export function canPlaceFreeRoad(s: GameState, player: number): boolean {
  const pieces = countPieces(s, player);
  return (pieces.roads < limitsOf(s).road && validRoads(s, player).length > 0) || (pieces.ships < LIMITS.ship && validShips(s, player).length > 0);
}

/** Ressources au choix à prendre (or) : s'ajoute à un choix déjà en attente. */
export function addGold(ctx: Ctx, player: number, n: number) {
  const { s } = ctx;
  const avail = RESOURCES.reduce((k, r) => k + s.bank[r], 0);
  if (avail <= 0) return;
  if (s.pending && s.pending.kind !== 'gold') {
    // Ne devrait pas arriver : l'or tombe hors des autres attentes.
    return;
  }
  const p = (s.pending ??= { kind: 'gold', amounts: {} }) as Extract<GameState['pending'], { kind: 'gold' }>;
  p.amounts[player] = (p.amounts[player] ?? 0) + n;
}

function doPickGold(ctx: Ctx, resources: Partial<ResMap>) {
  const { s, player, now } = ctx;
  const p = s.pending;
  assert(p?.kind === 'gold' && p.amounts[player] !== undefined, "Tu n'as pas d'or à échanger.");
  const r = sanitize(resources);
  const bankTotal = RESOURCES.reduce((k, x) => k + s.bank[x], 0);
  const want = Math.min(p.amounts[player], bankTotal);
  assert(resTotal(r) === want, `Choisis ${want} ressource${want > 1 ? 's' : ''}.`);
  assert(RESOURCES.every((k) => s.bank[k] >= (r[k] ?? 0)), 'La banque est à court de cette ressource.');
  give(s, player, r);
  delete p.amounts[player];
  ctx.ev.push({ type: 'produce', tiles: [], gains: { [player]: r } });
  log(s, now, `${name(s, player)} ${s.space || s.hanami ? 'choisit' : 'change son or contre'} ${fmtRes(r, s)}.`, { player });
  if (Object.keys(p.amounts).length === 0) s.pending = null;
}

/** Révèle les cases de brouillard qui bordent une arête ; une terre découverte peut rapporter. */
function revealAround(ctx: Ctx, edge: number) {
  const { s, now, player } = ctx;
  for (const t of s.board.edges[edge].tiles) {
    const tile: Tile = s.board.tiles[t];
    if (!tile.hidden) continue;
    tile.hidden = false;
    ctx.ev.push({ type: 'reveal', tile: t, player });
    const res = TERRAIN_RESOURCE[tile.terrain];
    let bonus = '';
    if (s.config.discoveryBonus && res && s.bank[res] > 0) {
      give(s, player, { [res]: 1 });
      bonus = ` et reçoit 1 ${RESOURCE_LABEL[res].toLowerCase()}`;
    } else if (s.config.discoveryBonus && tile.terrain === 'gold' && (!s.pending || s.pending.kind === 'gold')) {
      addGold(ctx, player, 1);
      bonus = " et trouve une pépite d'or";
    }
    const what = tile.terrain === 'sea' ? 'de la mer' : `une terre : ${TERRAIN_LABEL[tile.terrain].toLowerCase()}${tile.number ? ` (${tile.number})` : ''}`;
    log(s, now, `${name(s, player)} découvre ${what}${bonus}.`, { player });
  }
}

/** Première colonie d'un joueur sur une île qui n'est pas une de ses îles de départ. */
function awardIsland(ctx: Ctx, vertex: number) {
  const { s, now, player } = ctx;
  const pts = s.config.islandBonus ?? 0;
  if (!pts || !s.homeIslands) return;
  const isl = islandOf(s, vertex);
  if (isl === null || s.homeIslands[player]?.includes(isl)) return;
  const me = s.players[player];
  me.bonusIslands ??= [];
  if (me.bonusIslands.includes(isl)) return;
  me.bonusIslands.push(isl);
  log(s, now, `${me.name} s'installe sur une nouvelle île : +${pts} points.`, { player });
}

export function updateLongestRoad(ctx: Ctx) {
  const { s, now } = ctx;
  // Hanami : le titre va au plus grand poseur de rails.
  if (s.hanami) return;
  const lengths = s.players.map((_, i) => longestRoadOf(s, i));
  const max = Math.max(...lengths);
  const holder = s.longestRoad?.player;
  let next: GameState['longestRoad'] = null;
  if (holder !== undefined && lengths[holder] >= 5 && lengths[holder] === max) {
    next = { player: holder, length: max };
  } else if (max >= 5) {
    const top = lengths.flatMap((l, i) => (l === max ? [i] : []));
    if (top.length === 1) next = { player: top[0], length: max };
  }
  if (next?.player !== holder) {
    if (next) log(s, now, `${name(s, next.player)} prend la route la plus longue (${next.length}).`, { player: next.player });
    else if (holder !== undefined) log(s, now, `Plus personne ne détient la route la plus longue.`);
  }
  s.longestRoad = next;
}

function checkWinner(ctx: Ctx) {
  const { s, now } = ctx;
  if (s.phase !== 'main') return;
  // On ne gagne que pendant son propre tour, pas en construction spéciale.
  if (s.specialBuild) return;
  const p = s.current;
  if (totalPoints(s, p) >= s.config.vpToWin) {
    s.phase = 'ended';
    s.winner = p;
    s.pending = null;
    s.trade = null;
    ctx.ev.push({ type: 'win', player: p });
    log(s, now, `${name(s, p)} remporte la partie avec ${totalPoints(s, p)} points !`, { player: p });
  }
}

// ─────────────────────── Délai dépassé : jeu automatique ───────────────────────

/** Fait jouer automatiquement ce qui bloque la partie, jusqu'au joueur suivant. */
export function autoPlay(prev: GameState, now: number): ApplyResult {
  let s = prev;
  const events: GameEvent[] = [];
  const startPlayer = s.current;
  const startPhase = s.phase;
  const rng = new Rng(s.rng ^ now);
  const run = (p: number, a: Action) => {
    const r = applyAction(s, p, a, now);
    s = r.state;
    events.push(...r.events);
  };
  // Si l'on n'attendait que d'autres joueurs, le joueur actif garde son tour.
  const others = waitingOn(s).every((p) => p !== s.current);
  s = structuredClone(s);
  log(s, now, others ? `Délai dépassé : réponse automatique de ${waitingOn(s).map((p) => name(s, p)).join(', ')}.` : `Délai dépassé : ${name(s, s.current)} joue automatiquement.`);

  for (let guard = 0; guard < 40 && s.phase !== 'ended'; guard++) {
    const p = s.pending;
    if (others && waitingOn(s).includes(s.current)) {
      startTurnClock(s, now);
      break;
    }
    if (p?.kind === 'discard') {
      for (const who of Object.keys(p.amounts).map(Number)) {
        const hand = CARDS.flatMap((k) => Array<Card>(s.players[who].resources[k] ?? 0).fill(k));
        rng.shuffle(hand);
        const drop: Partial<ResMap> = {};
        for (const r of hand.slice(0, p.amounts[who])) drop[r] = (drop[r] ?? 0) + 1;
        run(who, { type: 'discard', resources: drop });
      }
      continue;
    }
    if (p?.kind === 'gold') {
      for (const who of Object.keys(p.amounts).map(Number)) {
        const want = Math.min(p.amounts[who], RESOURCES.reduce((k, r) => k + s.bank[r], 0));
        const pick: Partial<ResMap> = {};
        const bank = { ...s.bank };
        for (let i = 0; i < want; i++) {
          const r = rng.pick(RESOURCES.filter((x) => bank[x] > 0));
          bank[r]--;
          pick[r] = (pick[r] ?? 0) + 1;
        }
        run(who, { type: 'pickGold', resources: pick });
      }
      continue;
    }
    if (p?.kind === 'robber') {
      const me = s.current;
      const spots = robberSpots(s, me);
      const land = s.board.tiles.filter((t) => isLand(t) && spots.includes(t.id));
      const options = land.filter((t) => !t.vertices.some((v) => s.buildings[v]?.owner === me));
      const tile = rng.pick(options.length ? options : land);
      const victims = robberVictims(s, tile.id, me);
      run(me, { type: 'moveRobber', tile: tile.id, victim: victims.length ? rng.pick(victims) : null });
      continue;
    }
    if (p?.kind === 'roadBuilding') {
      s = structuredClone(s);
      s.pending = null;
      continue;
    }
    if (p?.kind === 'respond' || p?.kind === 'pick' || p?.kind === 'placeKnight') {
      for (const { player: who, action } of ckAutoRespond(s, rng)) run(who, action);
      continue;
    }
    if (s.phase === 'setup') {
      if (s.current !== startPlayer || startPhase !== 'setup') break;
      const st = s.setup!;
      if (st.need === 'settlement') run(s.current, { type: 'placeSettlement', vertex: rng.pick(validSettlements(s, s.current)) });
      else {
        const roads = validRoads(s, s.current);
        if (roads.length) run(s.current, { type: 'placeRoad', edge: rng.pick(roads) });
        else run(s.current, { type: 'placeShip', edge: rng.pick(validShips(s, s.current)) });
        if (s.pending?.kind === 'gold') continue;
        break;
      }
      continue;
    }
    if (!s.rolled) {
      run(s.current, { type: 'roll' });
      continue;
    }
    run(s.current, { type: 'endTurn' });
    break;
  }
  return { state: s, events };
}

// ───────────────────────────── Vue redigée ─────────────────────────────

export function viewFor(s: GameState, me: number | null): GameView {
  const players: PlayerView[] = s.players.map((p, i) => {
    const mine = i === me || s.phase === 'ended';
    const pieces = countPieces(s, i);
    return {
      seat: p.seat,
      name: p.name,
      // La couleur suit le siège : les parties commencées avant un changement de teintes en profitent aussi.
      color: PLAYER_COLORS[p.seat] ?? p.color,
      resources: mine ? p.resources : null,
      resourceCount: resTotal(p.resources),
      dev: mine ? p.dev : null,
      devCount: p.dev.length,
      knights: p.knights,
      points: mine ? totalPoints(s, i) : publicPoints(s, i),
      lastActionAt: p.lastActionAt,
      roadsLeft: limitsOf(s).road - pieces.roads,
      settlementsLeft: limitsOf(s).settlement - pieces.settlements,
      citiesLeft: limitsOf(s).city - pieces.cities,
      shipsLeft: s.ships || s.space ? limitsOf(s).ship - pieces.ships : 0,
      bonusIslands: p.bonusIslands ?? [],
      progress: s.ck && mine ? s.ck.progress[i] : null,
      progressCount: s.ck?.progress[i].length ?? 0,
    };
  });
  const { rng: _rng, devDeck, log: fullLog, players: _p, fateDeck, ck, ...rest } = s;
  let ckView: GameView['ck'];
  if (ck) {
    const { decks, progress, ...pub } = ck;
    ckView = { ...pub, deckCounts: { science: decks.science.length, trade: decks.trade.length, politics: decks.politics.length } };
    // Maître marchand / espion : le joueur actif voit la main visée.
    const pk = s.pending;
    if (pk?.kind === 'pick' && me === s.current)
      ckView.reveal = pk.card === 'spy' ? { progress: progress[pk.target] } : { hand: s.players[pk.target].resources };
  }
  // Les cases sous le brouillard restent secrètes.
  const board = rest.board.tiles.some((t) => t.hidden)
    ? { ...rest.board, tiles: rest.board.tiles.map((t) => (t.hidden ? { ...t, terrain: 'fog' as const, number: null, pirates: undefined, island: s.space ? t.island : null } : t)) }
    : rest.board;
  // Une demande adressée à un autre ne montre ni ses cartes ni ses choix.
  if (rest.pending?.kind === 'respond') {
    const requests = Object.fromEntries(
      Object.entries(rest.pending.requests).map(([p, r]) => [p, Number(p) === me ? r : r.type === 'cards' ? { ...r, kinds: [] } : { ...r, options: [] }]),
    );
    rest.pending = { ...rest.pending, requests };
  }
  return {
    ...rest,
    board,
    players,
    ...(ckView ? { ck: ckView } : {}),
    devDeckCount: devDeck.length,
    fateCount: fateDeck ? fateDeck.filter((c) => c !== 0).length : null,
    log: fullLog.filter((l) => !l.to || (me !== null && l.to.includes(me))).slice(-80),
    me,
  };
}

/** Qui doit agir maintenant (pour les notifications et l'affichage). */
export function waitingOn(s: Pick<GameState, 'phase' | 'pending' | 'current'>): number[] {
  if (s.phase === 'ended') return [];
  if (s.pending?.kind === 'discard' || s.pending?.kind === 'gold') return Object.keys(s.pending.amounts).map(Number);
  if (s.pending?.kind === 'respond') return Object.keys(s.pending.requests).map(Number);
  return [s.current];
}
