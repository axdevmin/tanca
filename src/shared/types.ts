// Types partagés entre le serveur (moteur de règles) et le client (rendu).

import type { Season } from './seasons';

export const RESOURCES = ['wood', 'brick', 'sheep', 'wheat', 'ore'] as const;
export type Resource = (typeof RESOURCES)[number];
/** Cités et Remparts : marchandises produites par les villes. */
export const COMMODITIES = ['paper', 'cloth', 'coin'] as const;
export type Commodity = (typeof COMMODITIES)[number];
/** Toute carte de la main : ressource ou marchandise. */
export const CARDS = [...RESOURCES, ...COMMODITIES] as const;
export type Card = Resource | Commodity;
/** Main ou banque ; les marchandises n'existent qu'avec Cités et Remparts. */
export type ResMap = Record<Resource, number> & Partial<Record<Commodity, number>>;

export type Track = 'trade' | 'politics' | 'science';
export const TRACKS: Track[] = ['science', 'trade', 'politics'];
export const TRACK_COMMODITY: Record<Track, Commodity> = { science: 'paper', trade: 'cloth', politics: 'coin' };
export const TRACK_LABEL: Record<Track, string> = { science: 'Science', trade: 'Commerce', politics: 'Politique' };
export const TRACK_COLOR: Record<Track, string> = { science: '#5fb36a', trade: '#e2b23c', politics: '#4f8fe0' };

export type ProgressCard =
  | 'alchemist' | 'inventor' | 'crane' | 'engineer' | 'irrigation' | 'medicine' | 'mining' | 'printer' | 'roadBuilding' | 'smith'
  | 'commercialHarbor' | 'masterMerchant' | 'merchant' | 'merchantFleet' | 'resourceMonopoly' | 'tradeMonopoly'
  | 'bishop' | 'constitution' | 'deserter' | 'diplomat' | 'intrigue' | 'saboteur' | 'spy' | 'warlord' | 'wedding';

export interface Knight {
  owner: number;
  level: 1 | 2 | 3;
  active: boolean;
  /** Tour où il a été activé (il n'agit pas ce tour-là). */
  activatedOn: number;
  /** Tour de sa dernière promotion (une seule par tour). */
  promotedOn: number;
}

/** Une réponse attendue d'un joueur (Cités et Remparts). */
export type CkRequest =
  /** Donner (ou défausser, ou prendre à la banque) exactement `count` cartes parmi `kinds`. */
  | { type: 'cards'; count: number; kinds: Card[]; to: number | null; take?: boolean; reason: string; then?: 'harbor' }
  /** Choisir une option dans une liste. */
  | { type: 'option'; options: { id: number; label: string }[]; reason: string; ctx: 'loseCity' | 'deserter' | 'displace' | 'defender' | 'progressDiscard' | 'metropolis'; data?: number[] };

export interface CkState {
  /** Position du navire barbare (0 à 7 ; à 7, il attaque). */
  barbarian: number;
  attacks: number;
  levels: Record<number, Record<Track, number>>;
  /** Métropoles : sommet de la ville qui la porte. */
  metropolis: Record<Track, number | null>;
  walls: number[];
  knights: Record<number, Knight>;
  /** Cartes progrès en main (secrètes). */
  progress: Record<number, ProgressCard[]>;
  decks: Record<Track, ProgressCard[]>;
  /** Cartes « Défenseur de l'île » (1 point chacune). */
  defender: Record<number, number>;
  /** Cartes progrès points de victoire révélées. */
  vpCards: Record<number, number>;
  merchant: { player: number; tile: number } | null;
  /** Dernier dé événement et dé rouge. */
  event: Track | 'barbarian' | null;
  red: number | null;
  /** Effets en cours pendant ce tour. */
  turn: { crane?: boolean; medicine?: boolean; fleet?: Card | null };
}

export type Terrain = 'forest' | 'hills' | 'pasture' | 'fields' | 'mountains' | 'desert' | 'sea' | 'gold' | 'fog';
/** Scénarios de l'extension Archipel. */
export type ScenarioId = 'shores' | 'fourIslands' | 'unknown' | 'stars' | 'hanami' | 'energies' | 'crossing';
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
  /** Constellations : force des pirates qui occupent la planète. */
  pirates?: number;
  /** Hanami : nom de la gare, volcan, source chaude. */
  station?: string;
  volcano?: boolean;
  spring?: boolean;
  /** Énergies : case recouverte par la mer, elle ne produit plus. */
  flooded?: boolean;
  /** Grande traversée : bourg, et la ressource qu'il attend. */
  town?: { name: string; wants: Resource };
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
  /** Constellations : les deux bouches du trou de ver. */
  wormhole?: [number, number];
}

/** Constellations : un vaisseau, à une intersection. */
export interface SpaceShip {
  id: number;
  owner: number;
  at: number;
  /** Pas déjà faits ce tour. */
  used: number;
}

export interface SpaceState {
  ships: SpaceShip[];
  nextShip: number;
  engines: Record<number, number>;
  shields: Record<number, number>;
  /** Pirates chassés : 1 point chacun. */
  medals: Record<number, number>;
  /** Carte Hyperespace jouée ce tour. */
  hyper: boolean;
}

export interface HanamiState {
  /** Tronçons posés, de case en case, dans l'ordre. */
  track: { from: number; to: number; owner: number }[];
  /** Cases des gares ouvertes. */
  open: number[];
  /** Chef de chaque gare : 1 point. */
  masters: Record<number, number>;
  /** Un tronçon a déjà été posé ce tour. */
  laid: boolean;
  smoke: number;
  ash: boolean;
  /** Cases dont la prochaine récolte est doublée. */
  rich: number[];
}

/** Énergies : une centrale par colonie ou ville, rangées par sommet. */
export interface EnergyState {
  plants: Record<number, { owner: number; kind: 'coal' | 'clean' }>;
  /** Courant en réserve de chaque joueur. */
  power: Record<number, number>;
  smog: number;
  /** Ciel clair : le plus de centrales propres. */
  clear: { player: number; size: number } | null;
}

/** Grande traversée. */
export interface CrossingState {
  /** Un convoi par joueur : sa place, son chargement, et ce qu'il a fait ce tour. */
  convoys: Record<number, { at: number; load: Resource[]; used: number; fed: boolean; paid: number[] }>;
  /** Joueurs ayant livré chaque bourg, dans l'ordre. */
  delivered: Record<number, number[]>;
  /** Premier arrivé sur la côte est. */
  east: number | null;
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
  | { kind: 'robber'; reason: 'seven' | 'knight' | 'bishop' }
  | { kind: 'roadBuilding'; remaining: number }
  /** Archipel : ressources au choix à prendre (champs d'or, découverte). */
  | { kind: 'gold'; amounts: Record<number, number> }
  /** Cités et Remparts : réponses attendues ; `produce` reprend la production après une attaque. */
  | { kind: 'respond'; requests: Record<number, CkRequest>; produce?: [number, number] | null; follow?: { kind: 'placeKnight'; level: 1 | 2 | 3; active: boolean } | null }
  /** Maître marchand / espion : le joueur actif choisit chez `target`. */
  | { kind: 'pick'; card: 'masterMerchant' | 'spy'; target: number }
  /** Déserteur : placer gratuitement un chevalier de ce niveau. */
  | { kind: 'placeKnight'; level: 1 | 2 | 3; active: boolean };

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
  /** « small » : petite île de la Partie éclair. */
  board: 'random' | 'classic' | 'small';
  /** « deck » : Paquet du destin, 36 cartes à la place des dés. */
  dice?: 'dice' | 'deck';
  /** Extension Archipel : scénario joué. */
  scenario?: ScenarioId | null;
  /** Points rapportés par chaque nouvelle île colonisée. */
  islandBonus?: number;
  /** Découvrir une terre sous le brouillard rapporte sa ressource. */
  discoveryBonus?: boolean;
  /** Extension Cités et Remparts. */
  ck?: boolean;
  /** Brume clémente : elle épargne qui n'a que ses points de départ. */
  gentle?: boolean;
  /** Saison du plateau ; absente : la plus naturelle pour lui (anciennes parties, Constellations). */
  season?: Season;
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
  /** Cités et Remparts. */
  ck?: CkState;
  /** Constellations. */
  space?: SpaceState;
  hanami?: HanamiState;
  energy?: EnergyState;
  crossing?: CrossingState;
  /** Partie en pause : chrono, bots et coups arrêtés. */
  paused?: { at: number; by: number } | null;
}

export type Action =
  | { type: 'roll' }
  | { type: 'placeSettlement'; vertex: number }
  | { type: 'placeRoad'; edge: number }
  | { type: 'placeShip'; edge: number }
  | { type: 'moveShip'; from: number; to: number }
  | { type: 'pickGold'; resources: Partial<ResMap> }
  // ───── Constellations ─────
  | { type: 'buildShip'; vertex: number }
  | { type: 'flyShip'; ship: number; to: number }
  | { type: 'upgrade'; kind: 'engine' | 'shield' }
  // ───── Hanami ─────
  | { type: 'layTrack'; from: number; to: number }
  // ───── Énergies ─────
  | { type: 'buildPlant'; vertex: number; kind: 'coal' | 'clean' }
  | { type: 'cleanPlant'; vertex: number }
  | { type: 'spendPower'; resource: Resource }
  // ───── Grande traversée ─────
  | { type: 'moveConvoy'; to: number }
  | { type: 'loadConvoy'; resources: Partial<ResMap> }
  | { type: 'feedConvoy' }
  | { type: 'buildCity'; vertex: number }
  | { type: 'buyDev' }
  | { type: 'playDev'; card: Exclude<DevCard, 'victory'>; resources?: Resource[]; resource?: Resource }
  | { type: 'moveRobber'; tile: number; victim?: number | null }
  | { type: 'discard'; resources: Partial<ResMap> }
  | { type: 'bankTrade'; give: Card; get: Card; count?: number }
  // ───── Cités et Remparts ─────
  | { type: 'buildWall'; vertex: number }
  | { type: 'improve'; track: Track }
  | { type: 'recruitKnight'; vertex: number }
  | { type: 'activateKnight'; vertex: number }
  | { type: 'promoteKnight'; vertex: number }
  | { type: 'moveKnight'; from: number; to: number }
  | { type: 'chaseRobber'; vertex: number }
  | { type: 'respond'; cards?: Partial<ResMap>; option?: number }
  | { type: 'pickFrom'; cards?: Partial<ResMap>; progress?: number }
  | { type: 'placeKnight'; vertex: number | null }
  | {
      type: 'playProgress';
      card: ProgressCard;
      dice?: [number, number];
      tiles?: number[];
      vertex?: number;
      vertices?: number[];
      edge?: number;
      player?: number;
      kind?: Card;
      gives?: Record<number, Resource>;
    }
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
  | { type: 'fly'; ship: number; path: number[]; player: number }
  | { type: 'chase'; tile: number; player: number }
  | { type: 'upgrade'; kind: 'engine' | 'shield'; player: number }
  | { type: 'track'; from: number; to: number; player: number }
  | { type: 'station'; tile: number; player: number }
  | { type: 'plant'; at: number; kind: 'coal' | 'clean'; player: number }
  | { type: 'smog'; level: number }
  | { type: 'flood'; tile: number }
  | { type: 'convoy'; path: number[]; player: number }
  | { type: 'load'; player: number; at: number }
  | { type: 'toll'; from: number; to: number }
  | { type: 'deliver'; tile: number; player: number; first: boolean }
  | { type: 'east'; at: number; player: number }
  | { type: 'volcano'; smoke: number; ash: boolean }
  | { type: 'event'; event: Track | 'barbarian'; red: number }
  | { type: 'barbarians'; won: boolean }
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
  /** Cités et Remparts : marchandises, cartes progrès (miennes seulement), compteur. */
  progress: ProgressCard[] | null;
  progressCount: number;
}

export interface GameView extends Omit<GameState, 'rng' | 'players' | 'devDeck' | 'log' | 'fateDeck' | 'ck'> {
  /** Cités et Remparts, sans les paquets ni les mains des autres. */
  ck?: Omit<CkState, 'decks' | 'progress'> & { deckCounts: Record<Track, number>; reveal?: { hand?: ResMap; progress?: ProgressCard[] } };
  players: PlayerView[];
  devDeckCount: number;
  /** Cartes restantes du Paquet du destin, null si on joue aux dés. */
  fateCount: number | null;
  log: LogEntry[];
  me: number | null;
}

export const RESOURCE_LABEL: Record<Card, string> = {
  wood: 'Bois',
  brick: 'Argile',
  sheep: 'Laine',
  wheat: 'Blé',
  ore: 'Minerai',
  paper: 'Papier',
  cloth: 'Étoffe',
  coin: 'Pièces',
};

export const PROGRESS_TRACK: Record<ProgressCard, Track> = {
  alchemist: 'science', inventor: 'science', crane: 'science', engineer: 'science', irrigation: 'science',
  medicine: 'science', mining: 'science', printer: 'science', roadBuilding: 'science', smith: 'science',
  commercialHarbor: 'trade', masterMerchant: 'trade', merchant: 'trade', merchantFleet: 'trade', resourceMonopoly: 'trade', tradeMonopoly: 'trade',
  bishop: 'politics', constitution: 'politics', deserter: 'politics', diplomat: 'politics', intrigue: 'politics',
  saboteur: 'politics', spy: 'politics', warlord: 'politics', wedding: 'politics',
};

export const PROGRESS_LABEL: Record<ProgressCard, string> = {
  alchemist: 'Alchimiste', inventor: 'Inventeur', crane: 'Grue', engineer: 'Ingénieur', irrigation: 'Irrigation',
  medicine: 'Médecine', mining: 'Mines', printer: 'Imprimerie', roadBuilding: 'Construction de routes', smith: 'Forgeron',
  commercialHarbor: 'Port marchand', masterMerchant: 'Maître marchand', merchant: 'Marchand', merchantFleet: 'Flotte marchande',
  resourceMonopoly: 'Monopole de ressource', tradeMonopoly: 'Monopole commercial',
  bishop: 'Évêque', constitution: 'Constitution', deserter: 'Déserteur', diplomat: 'Diplomate', intrigue: 'Intrigue',
  saboteur: 'Saboteur', spy: 'Espion', warlord: 'Seigneur de guerre', wedding: 'Mariage',
};

export const PROGRESS_HELP: Record<ProgressCard, string> = {
  alchemist: 'À jouer avant de lancer : tu choisis la valeur des deux dés de production.',
  inventor: 'Échange deux jetons numérotés (ni 2, ni 12, ni 6, ni 8).',
  crane: 'Ta prochaine amélioration de ville ce tour coûte une marchandise de moins.',
  engineer: 'Construis gratuitement un rempart sous une de tes villes.',
  irrigation: 'Reçois 2 blé par champ de blé voisin d’une de tes colonies ou villes.',
  medicine: 'Ce tour, transforme une colonie en ville pour 2 minerai et 1 blé.',
  mining: 'Reçois 2 minerai par montagne voisine d’une de tes colonies ou villes.',
  printer: '1 point de victoire, révélé aussitôt.',
  roadBuilding: 'Pose gratuitement deux routes.',
  smith: 'Promeus gratuitement jusqu’à deux chevaliers.',
  commercialHarbor: 'Chaque adversaire te donne une marchandise de son choix contre une ressource que tu lui donnes.',
  masterMerchant: 'Regarde la main d’un joueur qui a plus de points que toi et prends-lui 2 cartes.',
  merchant: 'Place le marchand près d’une de tes colonies : échange 2:1 de cette ressource, et 1 point tant que tu le gardes.',
  merchantFleet: 'Ce tour, échange 2:1 avec la banque une ressource ou marchandise de ton choix.',
  resourceMonopoly: 'Nomme une ressource : chaque adversaire t’en donne 2 (s’il les a).',
  tradeMonopoly: 'Nomme une marchandise : chaque adversaire t’en donne 1 (s’il l’a).',
  bishop: 'Déplace la brume et vole une carte à chaque joueur qui borde la case.',
  constitution: '1 point de victoire, révélé aussitôt.',
  deserter: 'Un adversaire retire un de ses chevaliers ; tu peux en placer un de même force.',
  diplomat: 'Retire une route ouverte ; si c’est la tienne, repose-la ailleurs.',
  intrigue: 'Chasse un chevalier adverse posé sur une de tes routes.',
  saboteur: 'Chaque joueur qui a au moins autant de points que toi défausse la moitié de sa main.',
  spy: 'Regarde les cartes progrès d’un adversaire et prends-en une.',
  warlord: 'Active gratuitement tous tes chevaliers.',
  wedding: 'Chaque joueur qui a plus de points que toi te donne 2 cartes de son choix.',
};

export const RESOURCE_COLOR: Record<Card, string> = {
  wood: '#6fae6a',
  brick: '#dd7f55',
  sheep: '#a9d070',
  wheat: '#efc255',
  ore: '#a4aab8',
  paper: '#f1ead6',
  cloth: '#c98bcb',
  coin: '#7fa9ea',
};

export const TERRAIN_LABEL: Record<Terrain, string> = {
  forest: 'Forêt',
  hills: "Carrière d’argile",
  pasture: 'Prairie',
  fields: 'Champ de blé',
  mountains: 'Montagne',
  desert: 'Cratère',
  sea: 'Mer',
  gold: "Rivière d’or",
  fog: 'Brouillard',
};

/** Chance qu'un nombre sorte avec deux dés, en pour cent. */
export const rollChance = (n: number) => Math.round(((6 - Math.abs(7 - n)) / 36) * 100);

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

/** Teintes absentes des terrains, avec des clartés bien étagées. Une couleur par siège. */
export const PLAYER_COLORS = ['#8a3fd6', '#2b8cf0', '#fbf8f0', '#d92435', '#2f2d38', '#f06aa8'];
export const PLAYER_COLOR_NAMES = ['Violet', 'Bleu', 'Blanc', 'Rouge', 'Noir', 'Rose'];

/** « de Léa », « d'Axel ». */
export const de = (name: string) => (/^[aeiouyhàâäéèêëîïôöùûü]/i.test(name) ? `d'${name}` : `de ${name}`);

export function emptyRes(): ResMap {
  return { wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 };
}

/** Nombre de cartes, marchandises comprises. */
export function resTotal(r: Partial<ResMap>): number {
  let n = 0;
  for (const k of CARDS) n += r[k] ?? 0;
  return n;
}
