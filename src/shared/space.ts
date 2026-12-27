// Constellations : mode spatial propre à Tanca. Pas de routes : des vaisseaux voyagent
// d'intersection en intersection et fondent des bases entre deux planètes.
//
// Le moteur garde ses noms internes (« wood », « settlement »…) ; ici, ils prennent un
// autre sens : colonie = base, ville = station orbitale, île = système, brume = trou noir.

import { buildGraph, hexCenter, placeNumbers, Rng } from './board';
import { addGold, assert, type BoardLike, type Ctx, log, name, pay } from './engine';
import {
  type Action,
  type Board,
  type Card,
  type DevCard,
  type GameState,
  type ResMap,
  type Resource,
  type SpaceShip,
  type Terrain,
  type Tile,
} from './types';

export const SPACE_COSTS = {
  road: {},
  /** S'étendre, c'est construire un vaisseau : fonder la base est ensuite gratuit. */
  settlement: { wood: 1, brick: 1, sheep: 1, ore: 1 },
  ship: { wood: 1, brick: 1, sheep: 1, ore: 1 },
  city: { wheat: 3, wood: 2 },
  dev: { sheep: 1, wheat: 1, ore: 1 },
  engine: { brick: 2, wheat: 1 },
  shield: { ore: 2, sheep: 1 },
} satisfies Record<string, Partial<ResMap>>;

export const SPACE_LIMITS = { road: 0, settlement: 7, city: 4, ship: 3 };
export const SPACE_VP = 12;
export const BASE_RANGE = 3;
export const MAX_UPGRADE = 3;
/** Systèmes habités à partir desquels on peut devenir Grand explorateur. */
export const EXPLORER_MIN = 4;
export const HYPER_BONUS = 3;

export const SPACE_RESOURCE_LABEL: Record<Resource, string> = { wood: 'Vivres', brick: 'Carburant', sheep: 'Eau', wheat: 'Cristal', ore: 'Métal' };

export const SPACE_TERRAIN_LABEL: Record<Terrain, string> = {
  forest: 'Planète fertile',
  hills: 'Géante gazeuse',
  pasture: 'Planète océan',
  fields: 'Planète de cristal',
  mountains: 'Planète de métal',
  desert: 'Étoile morte',
  sea: 'Vide',
  gold: 'Planète rare',
  fog: 'Nébuleuse',
};

export const SPACE_DEV_LABEL: Record<DevCard, string> = {
  knight: 'Patrouille',
  victory: 'Point de victoire',
  roadBuilding: 'Hyperespace',
  yearOfPlenty: 'Ravitaillement',
  monopoly: 'Monopole',
};

export const SPACE_DEV_HELP: Record<DevCard, string> = {
  knight: 'Déplace le trou noir et vole une carte à un voisin.',
  victory: 'Rapporte 1 point de victoire, gardé secret.',
  roadBuilding: `Ce tour, tous tes vaisseaux avancent de ${HYPER_BONUS} pas de plus.`,
  yearOfPlenty: 'Prends deux ressources de ton choix à la banque.',
  monopoly: 'Choisis une ressource : tous les autres te donnent la leur.',
};

// ───────────────────────── Carte ─────────────────────────

/** Systèmes de trois planètes, en cases du réseau (pas de 3) ; `home` : visibles, où l'on démarre. */
const SYSTEMS: { i: number; j: number; home: boolean }[] = [
  { i: 1, j: -1, home: true },
  { i: 1, j: 0, home: true },
  { i: -1, j: 0, home: true },
  { i: -1, j: 1, home: true },
  { i: 0, j: -1, home: false },
  { i: 0, j: 1, home: false },
  { i: 1, j: -2, home: false },
  { i: 1, j: 1, home: false },
  { i: -1, j: -1, home: false },
  { i: -1, j: 2, home: false },
];
const TRIO = [[0, 0], [1, 0], [0, 1]] as const;

const HOME_POOL: Terrain[] = ['forest', 'forest', 'forest', 'hills', 'hills', 'pasture', 'pasture', 'fields', 'fields', 'mountains', 'mountains', 'mountains'];
const FAR_POOL: Terrain[] = [
  'forest', 'forest', 'forest', 'hills', 'hills', 'hills', 'hills', 'pasture', 'pasture', 'pasture', 'fields', 'fields', 'fields', 'fields', 'mountains', 'mountains', 'gold', 'gold',
];
const HOME_NUMBERS = [3, 4, 4, 5, 6, 6, 8, 8, 9, 10, 10, 11];
const FAR_NUMBERS = [2, 3, 3, 4, 5, 5, 5, 6, 6, 8, 8, 9, 9, 9, 10, 11, 11, 12];
/** Force des pirates cachés dans les systèmes lointains : un par système, au plus. */
const PIRATES = [1, 2, 2, 3];

export function generateSpaceBoard(rng: Rng): { board: Board; robber: number } {
  const planets = new Map<string, { island: number; home: boolean }>();
  SYSTEMS.forEach((sy, island) => {
    for (const [dq, dr] of TRIO) planets.set(`${sy.i * 3 + dq},${sy.j * 3 + dr}`, { island, home: sy.home });
  });
  const home = rng.shuffle([...HOME_POOL]);
  const far = rng.shuffle([...FAR_POOL]);
  const cols = [...planets.keys()].map((k) => Number(k.split(',')[0]));
  const tiles: Tile[] = [];
  let star = -1;
  for (let q = -6; q <= 6; q++) {
    for (let r = -12; r <= 12; r++) {
      const c = hexCenter(q, r);
      const p = planets.get(`${q},${r}`);
      // Une bande de vide autour des systèmes, où l'on peut voler.
      const near = [...planets.keys()].some((k) => {
        const [a, b] = k.split(',').map(Number);
        const o = hexCenter(a, b);
        return Math.hypot(o.x - c.x, o.y - c.y) < 1.8;
      });
      const isStar = q === 0 && r === 0;
      // Rien au-delà des planètes, à gauche et à droite : la carte tient en grand sur un téléphone.
      if (q < Math.min(...cols) || q > Math.max(...cols)) continue;
      if (!p && !near && !isStar) continue;
      const id = tiles.length;
      if (isStar) star = id;
      tiles.push({
        id,
        q,
        r,
        x: c.x,
        y: c.y,
        terrain: p ? (p.home ? home.pop()! : far.pop()!) : isStar ? 'desert' : 'sea',
        number: null,
        vertices: [],
        edges: [],
        hidden: p ? !p.home : false,
        start: !!p?.home,
        island: p?.island ?? null,
      });
    }
  }
  const land = tiles.filter((t) => t.island !== null);
  const cx = (Math.min(...land.map((t) => t.x)) + Math.max(...land.map((t) => t.x))) / 2;
  const cy = (Math.min(...land.map((t) => t.y)) + Math.max(...land.map((t) => t.y))) / 2;
  for (const t of tiles) {
    t.x -= cx;
    t.y -= cy;
  }
  const { vertices, edges } = buildGraph(tiles);
  placeNumbers(tiles.filter((t) => t.start), rng, HOME_NUMBERS);
  placeNumbers(tiles.filter((t) => t.island !== null && !t.start), rng, FAR_NUMBERS);

  const lairs = rng.shuffle(SYSTEMS.flatMap((sy, i) => (sy.home ? [] : [i]))).slice(0, PIRATES.length);
  lairs.forEach((island, k) => {
    rng.pick(tiles.filter((t) => t.island === island)).pirates = PIRATES[k];
  });

  // Le trou de ver relie les deux bouts de la carte, en plein vide.
  const lonely = vertices.filter((v) => v.tiles.length === 3 && v.tiles.every((t) => tiles[t].terrain === 'sea'));
  const far2 = (dir: number) => lonely.reduce((a, b) => (Math.abs(b.x) * 0.8 - b.y * dir < Math.abs(a.x) * 0.8 - a.y * dir ? b : a));
  return { board: { tiles, vertices, edges, ports: [], zoned: true, wormhole: [far2(-1).id, far2(1).id] }, robber: star };
}

export function initSpace(s: GameState) {
  s.space = { ships: [], nextShip: 1, engines: {}, shields: {}, medals: {}, hyper: false };
}

// ───────────────────────── Requêtes ─────────────────────────

type Space = BoardLike;

/** Une base s'installe entre exactement deux planètes connues, libérées de leurs pirates. */
export function isSite(g: Space, v: number): boolean {
  const tiles = g.board.vertices[v].tiles.map((t) => g.board.tiles[t]);
  const planets = tiles.filter((t) => t.terrain !== 'sea' && t.terrain !== 'desert');
  return planets.length === 2 && planets.every((t) => !t.hidden && !t.pirates);
}

export const shipsOf = (g: Space, p: number): SpaceShip[] => g.space!.ships.filter((x) => x.owner === p);
export const spaceRange = (g: Space, p: number) => BASE_RANGE + (g.space!.engines[p] ?? 0) + (g.space!.hyper ? HYPER_BONUS : 0);
export const stepsLeft = (g: Space, ship: SpaceShip) => Math.max(0, spaceRange(g, ship.owner) - ship.used);

export function lanes(board: Board, v: number): number[] {
  const w = board.wormhole;
  const n = board.vertices[v].neighbors;
  return w && (w[0] === v || w[1] === v) ? [...n, w[0] === v ? w[1] : w[0]] : n;
}

/** Distances depuis une intersection, avec le chemin. */
export function flightMap(board: Board, from: number, max = Infinity): Map<number, { d: number; prev: number | null }> {
  const out = new Map([[from, { d: 0, prev: null as number | null }]]);
  const queue = [from];
  while (queue.length) {
    const v = queue.shift()!;
    const d = out.get(v)!.d;
    if (d >= max) continue;
    for (const n of lanes(board, v)) {
      if (out.has(n)) continue;
      out.set(n, { d: d + 1, prev: v });
      queue.push(n);
    }
  }
  return out;
}

/** On survole tout le monde, mais on ne s'arrête ni sur un vaisseau, ni chez un autre. */
export function canStop(g: Space, ship: SpaceShip, v: number): boolean {
  const b = g.buildings[v];
  if (b) return b.owner === ship.owner;
  return !g.space!.ships.some((o) => o.id !== ship.id && o.at === v);
}

export function flightsOf(g: Space, ship: SpaceShip): number[] {
  return [...flightMap(g.board, ship.at, stepsLeft(g, ship)).keys()].filter((v) => v !== ship.at && canStop(g, ship, v));
}

/** Bases d'où lancer un vaisseau. */
export const shipyards = (g: Space, p: number): number[] =>
  Object.entries(g.buildings)
    .filter(([, b]) => b.owner === p)
    .map(([v]) => Number(v));

/** Systèmes où un joueur a au moins une base. */
export function systemsOf(g: Space, p: number): number {
  const set = new Set<number>();
  for (const v of shipyards(g, p)) for (const t of g.board.vertices[v].tiles) if (g.board.tiles[t].island !== null) set.add(g.board.tiles[t].island!);
  return set.size;
}

export const spacePoints = (s: { space?: { medals: Record<number, number> } }, p: number) => s.space?.medals[p] ?? 0;

// ───────────────────────── Actions ─────────────────────────

/** Vrai si l'action appartient à ce mode et a été jouée. */
export function spaceMain(ctx: Ctx, action: Action): boolean {
  const { s, player, now, ev } = ctx;
  const sp = s.space!;
  switch (action.type) {
    case 'buildShip': {
      const b = s.buildings[action.vertex];
      assert(b?.owner === player, 'Un vaisseau part d’une de tes bases.');
      assert(shipsOf(s, player).length < SPACE_LIMITS.ship, 'Trois vaisseaux en vol au plus : fonde d’abord une base.');
      pay(s, player, SPACE_COSTS.ship);
      launch(ctx, action.vertex);
      log(s, now, `${name(s, player)} construit un vaisseau.`, { player });
      return true;
    }
    case 'flyShip': {
      const ship = sp.ships.find((x) => x.id === action.ship);
      assert(ship?.owner === player, 'Ce vaisseau n’est pas à toi.');
      assert(s.board.vertices[action.to] && action.to !== ship.at, 'Choisis une autre destination.');
      const map = flightMap(s.board, ship.at, stepsLeft(s, ship));
      assert(map.has(action.to), 'Trop loin pour ce tour.');
      assert(canStop(s, ship, action.to), 'La place est prise.');
      const path = [action.to];
      while (map.get(path[0])!.prev !== null) path.unshift(map.get(path[0])!.prev!);
      ship.used += path.length - 1;
      ship.at = action.to;
      ev.push({ type: 'fly', ship: ship.id, path, player });
      explore(ctx, path);
      chase(ctx);
      return true;
    }
    case 'upgrade': {
      const list = action.kind === 'engine' ? sp.engines : sp.shields;
      const lvl = list[player] ?? 0;
      assert(lvl < MAX_UPGRADE, 'Déjà au maximum.');
      pay(s, player, SPACE_COSTS[action.kind]);
      list[player] = lvl + 1;
      ev.push({ type: 'upgrade', kind: action.kind, player });
      log(s, now, `${name(s, player)} améliore ses ${action.kind === 'engine' ? 'moteurs' : 'boucliers'} (niveau ${lvl + 1}).`, { player });
      chase(ctx);
      return true;
    }
    case 'placeSettlement': {
      const at = sp.ships.findIndex((x) => x.owner === player && x.at === action.vertex);
      assert(at >= 0, 'Amène d’abord un vaisseau à cet endroit.');
      assert(foundable(s, player, action.vertex), 'Une base se fonde entre deux planètes libres, sans base voisine.');
      const n = Object.values(s.buildings).filter((b) => b.owner === player && b.kind === 'settlement').length;
      assert(n < SPACE_LIMITS.settlement, 'Plus de base disponible.');
      sp.ships.splice(at, 1);
      s.buildings[action.vertex] = { owner: player, kind: 'settlement' };
      ev.push({ type: 'build', kind: 'settlement', at: action.vertex, player });
      log(s, now, `${name(s, player)} fonde une base.`, { player });
      updateExplorer(ctx);
      return true;
    }
    case 'buildCity': {
      const b = s.buildings[action.vertex];
      assert(b?.owner === player && b.kind === 'settlement', 'Il faut une de tes bases.');
      const n = Object.values(s.buildings).filter((x) => x.owner === player && x.kind === 'city').length;
      assert(n < SPACE_LIMITS.city, 'Plus de station disponible.');
      pay(s, player, SPACE_COSTS.city);
      b.kind = 'city';
      ev.push({ type: 'build', kind: 'city', at: action.vertex, player });
      log(s, now, `${name(s, player)} transforme une base en station orbitale.`, { player });
      return true;
    }
  }
  return false;
}

export function foundable(g: Space, player: number, v: number): boolean {
  if (g.buildings[v] || !isSite(g, v)) return false;
  if (g.board.vertices[v].neighbors.some((n) => g.buildings[n])) return false;
  if (g.phase === 'setup') return g.board.vertices[v].tiles.some((t) => g.board.tiles[t].start);
  return g.space!.ships.some((x) => x.owner === player && x.at === v);
}

export function launch(ctx: Ctx, vertex: number) {
  const sp = ctx.s.space!;
  sp.ships.push({ id: sp.nextShip++, owner: ctx.player, at: vertex, used: 0 });
  ctx.ev.push({ type: 'build', kind: 'ship', at: vertex, player: ctx.player });
}

/** Un système caché se dévoile en entier dès qu'un vaisseau le frôle ; le premier choisit une ressource. */
function explore(ctx: Ctx, path: number[]) {
  const { s, now, player, ev } = ctx;
  for (const v of path) {
    const seen = s.board.vertices[v].tiles.map((t) => s.board.tiles[t]).find((t) => t.hidden);
    if (!seen) continue;
    const system = s.board.tiles.filter((t) => t.hidden && t.island === seen.island);
    for (const t of system) {
      t.hidden = false;
      ev.push({ type: 'reveal', tile: t.id, player });
    }
    const lair = system.find((t) => t.pirates);
    log(s, now, `${name(s, player)} découvre un système${lair ? `, gardé par des pirates de force ${lair.pirates}` : ''} et choisit une ressource.`, { player });
    addGold(ctx, player, 1);
  }
}

/** Les pirates fuient devant un vaisseau assez protégé : 1 point. */
function chase(ctx: Ctx) {
  const { s, now, player, ev } = ctx;
  const sp = s.space!;
  for (const ship of shipsOf(s, player)) {
    for (const t of s.board.vertices[ship.at].tiles.map((x) => s.board.tiles[x])) {
      if (!t.pirates || t.hidden || (sp.shields[player] ?? 0) < t.pirates) continue;
      delete t.pirates;
      sp.medals[player] = (sp.medals[player] ?? 0) + 1;
      ev.push({ type: 'chase', tile: t.id, player });
      log(s, now, `${name(s, player)} chasse les pirates : 1 point.`, { player });
    }
  }
}

/** Grand explorateur : le plus de systèmes habités (2 points). Il faut dépasser pour le prendre. */
export function updateExplorer(ctx: Ctx) {
  const { s, now } = ctx;
  const counts = s.players.map((_, i) => systemsOf(s, i));
  const max = Math.max(...counts);
  const holder = s.longestRoad?.player;
  if (max < EXPLORER_MIN) return;
  if (holder !== undefined && counts[holder] === max) {
    s.longestRoad = { player: holder, length: max };
    return;
  }
  const top = counts.indexOf(max);
  s.longestRoad = { player: top, length: max };
  log(s, now, `${name(s, top)} devient Grand explorateur (${max} systèmes).`, { player: top });
}

export function spaceNextTurn(s: GameState) {
  if (!s.space) return;
  s.space.hyper = false;
  for (const x of s.space.ships) x.used = 0;
}

export const spaceLabel = (k: Card) => SPACE_RESOURCE_LABEL[k as Resource] ?? k;
