// Types partagés entre le serveur (moteur de règles) et le client (rendu).

export const RESOURCES = ['wood', 'brick', 'sheep', 'wheat', 'ore'] as const;
export type Resource = (typeof RESOURCES)[number];
export type ResMap = Record<Resource, number>;

export type Terrain = 'forest' | 'hills' | 'pasture' | 'fields' | 'mountains' | 'desert' | 'sea' | 'gold' | 'fog';
/** Scénarios de l'extension Archipel. */
export type ScenarioId = 'shores' | 'fourIslands' | 'unknown';
export type DevCard = 'knight' | 'victory' | 'roadBuilding' | 'yearOfPlenty' | 'monopoly';

export interface Tile {
  id: number;
  q: number;
  r: number;
  x: number;
  y: number;
  terrain: Terrain;
  number: number | null;
  /** Archipel : case encore cachée sous le brouillard (son contenu reste secret). */
  hidden?: boolean;
  /** Archipel : numéro de l'île (cases de terre reliées), null en mer. */
  island?: number | null;
  /** Archipel : case où l'on peut s'installer pendant la mise en place. */
  start?: boolean;
  /** Les six sommets, dans l'ordre des coins (0° puis tous les 60°). */
  vertices: number[];
  edges: number[];
}

export interface Vertex {
  id: number;
  x: number;
  y: number;
  tiles: number[];
  edges: number[];
  neighbors: number[];
  port: number | null;
}

export interface Edge {
  id: number;
  a: number;
  b: number;
  tiles: number[];
}

export interface Port {
  id: number;
  kind: Resource | 'any';
  edge: number;
  /** Position du bateau, en mer, et orientation vers le large. */
  x: number;
  y: number;
  angle: number;
}

export interface Board {
  tiles: Tile[];
  vertices: Vertex[];
  edges: Edge[];
  ports: Port[];
  /** Archipel : la mise en place est limitée aux cases `start`. */
  zoned?: boolean;
}

export interface Building {
  owner: number;
  kind: 'settlement' | 'city';
}

export interface OwnedDevCard {
  card: DevCard;
  boughtOnTurn: number;
}

export interface PlayerState {
  /** Siège dans le salon (stable), distinct de l'ordre de jeu. */
  seat: number;
  name: string;
  color: string;
  resources: ResMap;
  dev: OwnedDevCard[];
  knights: number;
  lastActionAt: number;
  /** Archipel : îles qui ont rapporté un bonus à ce joueur. */
  bonusIslands?: number[];
}

export type Pending =
  | { kind: 'discard'; amounts: Record<number, number> }
  | { kind: 'robber'; reason: 'seven' | 'knight' }
  | { kind: 'roadBuilding'; remaining: number }
  /** Archipel : ressources au choix à prendre (champs d'or, découverte). */
  | { kind: 'gold'; amounts: Record<number, number> };

export interface TradeOffer {
  from: number;
  give: Partial<ResMap>;
  get: Partial<ResMap>;
  responses: Record<number, boolean>;
  /** Conclure d'office avec le premier qui accepte : utile en différé. */
  auto: boolean;
}

export interface LogEntry {
  at: number;
  text: string;
  /** Joueurs autorisés à voir l'entrée ; absent = public. */
  to?: number[];
  player?: number;
}

export interface GameConfig {
  vpToWin: number;
  turnMs: number;
  board: 'random' | 'classic';
  /** « deck » : Paquet du destin, 36 cartes à la place des dés. */
  dice?: 'dice' | 'deck';
  /** Extension Archipel : scénario joué. */
  scenario?: ScenarioId | null;
  /** Points rapportés par chaque nouvelle île colonisée. */
  islandBonus?: number;
  /** Découvrir une terre sous le brouillard rapporte sa ressource. */
  discoveryBonus?: boolean;
}

/** Phase de construction spéciale (Grande tablée, 5-6 joueurs). */
export interface SpecialBuild {
  /** Joueur dont le tour vient de se terminer. */
  after: number;
  /** Joueurs qui construiront ensuite, dans l'ordre. */
  queue: number[];
}

export interface SetupStep {
  round: 1 | 2;
  need: 'settlement' | 'road';
  lastVertex: number | null;
}

export interface GameState {
  config: GameConfig;
  rng: number;
  board: Board;
  players: PlayerState[];
  phase: 'setup' | 'main' | 'ended';
  current: number;
  turnNumber: number;
  setup: SetupStep | null;
  rolled: boolean;
  dice: [number, number] | null;
  devPlayedThisTurn: boolean;
  pending: Pending | null;
  buildings: Record<number, Building>;
  roads: Record<number, number>;
  robber: number;
  bank: ResMap;
  devDeck: DevCard[];
  trade: TradeOffer | null;
  longestRoad: { player: number; length: number } | null;
  largestArmy: { player: number; size: number } | null;
  winner: number | null;
  turnStartedAt: number;
  deadline: number;
  diceHistory: number[];
  log: LogEntry[];
  /** Paquet du destin : sommes restantes, 0 = carte Nouvel An. Secret. */
  fateDeck?: number[] | null;
  /** Phase de construction spéciale en cours ; `current` est alors le constructeur. */
  specialBuild?: SpecialBuild | null;
  /** Archipel : navires posés (arête → joueur). */
  ships?: Record<number, number>;
  /** Archipel : case de mer du corsaire. */
  pirate?: number | null;
  /** Archipel : navire déjà déplacé ce tour. */
  shipMoved?: boolean;
  /** Archipel : navires construits ce tour (ils ne peuvent pas bouger). */
  newShips?: number[];
  /** Archipel : îles de départ de chaque joueur (sans bonus). */
  homeIslands?: Record<number, number[]>;
}

export type Action =
  | { type: 'roll' }
  | { type: 'placeSettlement'; vertex: number }
  | { type: 'placeRoad'; edge: number }
  | { type: 'placeShip'; edge: number }
  | { type: 'moveShip'; from: number; to: number }
  | { type: 'pickGold'; resources: Partial<ResMap> }
  | { type: 'buildCity'; vertex: number }
  | { type: 'buyDev' }
  | { type: 'playDev'; card: Exclude<DevCard, 'victory'>; resources?: Resource[]; resource?: Resource }
  | { type: 'moveRobber'; tile: number; victim?: number | null }
  | { type: 'discard'; resources: Partial<ResMap> }
  | { type: 'bankTrade'; give: Resource; get: Resource; count?: number }
  | { type: 'offerTrade'; give: Partial<ResMap>; get: Partial<ResMap>; auto?: boolean }
  | { type: 'respondTrade'; accept: boolean }
  | { type: 'confirmTrade'; with: number }
  | { type: 'cancelTrade' }
  | { type: 'endTurn' };

/** Événements produits par une action, pour animer le client. */
export type GameEvent =
  | { type: 'roll'; dice: [number, number]; player: number }
  | { type: 'produce'; tiles: number[]; gains: Record<number, Partial<ResMap>> }
  | { type: 'build'; kind: 'road' | 'settlement' | 'city' | 'ship'; at: number; player: number }
  | { type: 'reveal'; tile: number; player: number }
  | { type: 'robber'; tile: number; player: number; victim: number | null }
  | { type: 'dev'; player: number; card: DevCard | null }
  | { type: 'trade'; a: number; b: number | 'bank' }
  | { type: 'turn'; player: number }
  | { type: 'win'; player: number };

/** Vue d'un joueur : la main des autres est réduite à des compteurs. */
export interface PlayerView {
  seat: number;
  name: string;
  color: string;
  resources: ResMap | null;
  resourceCount: number;
  dev: OwnedDevCard[] | null;
  devCount: number;
  knights: number;
  points: number;
  lastActionAt: number;
  roadsLeft: number;
  settlementsLeft: number;
  citiesLeft: number;
  shipsLeft: number;
  bonusIslands: number[];
}

export interface GameView extends Omit<GameState, 'rng' | 'players' | 'devDeck' | 'log' | 'fateDeck'> {
  players: PlayerView[];
  devDeckCount: number;
  /** Cartes restantes du Paquet du destin, null si on joue aux dés. */
  fateCount: number | null;
  log: LogEntry[];
  me: number | null;
}

export const RESOURCE_LABEL: Record<Resource, string> = {
  wood: 'Bois',
  brick: 'Argile',
  sheep: 'Laine',
  wheat: 'Blé',
  ore: 'Minerai',
};

export const RESOURCE_COLOR: Record<Resource, string> = {
  wood: '#6fae6a',
  brick: '#dd7f55',
  sheep: '#a9d070',
  wheat: '#efc255',
  ore: '#a4aab8',
};

export const TERRAIN_LABEL: Record<Terrain, string> = {
  forest: 'Forêt',
  hills: "Carrière d'argile",
  pasture: 'Prairie',
  fields: 'Champ de blé',
  mountains: 'Montagne',
  desert: 'Cratère',
  sea: 'Mer',
  gold: "Rivière d'or",
  fog: 'Brouillard',
};

export const TERRAIN_RESOURCE: Record<Terrain, Resource | null> = {
  forest: 'wood',
  hills: 'brick',
  pasture: 'sheep',
  fields: 'wheat',
  mountains: 'ore',
  desert: null,
  sea: null,
  gold: null,
  fog: null,
};

export const DEV_LABEL: Record<DevCard, string> = {
  knight: 'Chevalier',
  victory: 'Point de victoire',
  roadBuilding: 'Construction de routes',
  yearOfPlenty: 'Abondance',
  monopoly: 'Monopole',
};

export const DEV_HELP: Record<DevCard, string> = {
  knight: 'Déplace la brume et vole une carte à un voisin.',
  victory: 'Rapporte 1 point de victoire, gardé secret.',
  roadBuilding: 'Pose gratuitement deux routes (ou navires, dans l’Archipel).',
  yearOfPlenty: 'Prends deux ressources de ton choix à la banque.',
  monopoly: 'Choisis une ressource : tous les autres te donnent la leur.',
};

export const PLAYER_COLORS = ['#f58b35', '#3d8fe6', '#f7f3ea', '#dc4a4a', '#2fb58a', '#9a6ee0'];
export const PLAYER_COLOR_NAMES = ['Orange', 'Bleu', 'Blanc', 'Rouge', 'Vert', 'Violet'];

export function emptyRes(): ResMap {
  return { wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 };
}

export function resTotal(r: Partial<ResMap>): number {
  let n = 0;
  for (const k of RESOURCES) n += r[k] ?? 0;
  return n;
}
