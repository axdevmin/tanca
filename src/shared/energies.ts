// Énergies : mode propre à Tanca. Des centrales donnent du courant ; le charbon est bon
// marché mais il remplit la jauge de pollution, et quand elle déborde la mer monte.

import { RESOURCES, type Action, type Board, type EnergyState, type GameState, type ResMap, type Tile } from './types';
import { assert, type BoardLike, type Ctx, fmtRes, give, log, name, pay } from './engine';

export const PLANT_COST = {
  coal: { wood: 1, brick: 1 },
  clean: { ore: 1, sheep: 1, wheat: 1 },
} satisfies Record<string, Partial<ResMap>>;
/** Passer du charbon au vent ou au soleil. */
export const SWITCH_COST = { ore: 1, sheep: 1 } satisfies Partial<ResMap>;
export const PLANT_POWER = { coal: 2, clean: 1 };
export const POWER_MAX = 6;
/** Courant à dépenser pour une ressource au choix. */
export const POWER_PRICE = 3;
export const SMOG_MAX = 10;
export const SMOG_AFTER = 5;
export const CLEAR_MIN = 3;

export function initEnergy(s: GameState) {
  s.energy = { plants: {}, power: Object.fromEntries(s.players.map((_, i) => [i, 0])), smog: 0, clear: null };
}

// ───────────────────────── Requêtes ─────────────────────────

type Land = Pick<BoardLike, 'buildings'> & { energy?: EnergyState };

export const energyPoints = (s: { energy?: Pick<EnergyState, 'clear'> }, p: number) => (s.energy?.clear?.player === p ? 2 : 0);
export const plantsOf = (e: EnergyState, p: number, kind?: 'coal' | 'clean') =>
  Object.entries(e.plants).flatMap(([v, x]) => (x.owner === p && (!kind || x.kind === kind) ? [Number(v)] : []));
/** Colonies et villes encore sans centrale. */
export const plantSpots = (g: Land, p: number) => Object.entries(g.buildings).flatMap(([v, b]) => (b.owner === p && !g.energy!.plants[Number(v)] ? [Number(v)] : []));
/** Courant reçu au début de chaque tour. */
export const powerIncome = (e: EnergyState, p: number) => plantsOf(e, p).reduce((n, v) => n + PLANT_POWER[e.plants[v].kind], 0);

/** Une case touche l'eau si l'un de ses côtés donne sur la mer, ou sur une case déjà prise par elle. */
const wet = (t: Tile) => t.terrain === 'sea' || !!t.flooded;
const coastal = (board: Board, t: Tile) => t.edges.some((e) => board.edges[e].tiles.length < 2 || board.edges[e].tiles.some((o) => o !== t.id && wet(board.tiles[o])));

/** Cases que la prochaine marée peut prendre : les côtières les plus entourées de charbon. */
export function atRisk(g: Pick<BoardLike, 'board'> & { energy?: EnergyState }): number[] {
  const shore = g.board.tiles.filter((t) => t.number !== null && !wet(t) && coastal(g.board, t));
  const coal = (t: Tile) => t.vertices.filter((v) => g.energy!.plants[v]?.kind === 'coal').length;
  const most = Math.max(0, ...shore.map(coal));
  return shore.filter((t) => coal(t) === most).map((t) => t.id);
}

// ───────────────────────── Actions ─────────────────────────

/** Vrai si l'action appartient à ce mode et a été jouée. */
export function energyMain(ctx: Ctx, action: Action): boolean {
  const { s, player, now, ev } = ctx;
  const e = s.energy!;
  switch (action.type) {
    case 'buildPlant':
      assert(plantSpots(s, player).includes(action.vertex), 'Une centrale se pose près d’une de tes colonies ou villes, une seule par bâtiment.');
      pay(s, player, PLANT_COST[action.kind]);
      e.plants[action.vertex] = { owner: player, kind: action.kind };
      ev.push({ type: 'plant', at: action.vertex, kind: action.kind, player });
      log(s, now, `${name(s, player)} construit une centrale ${action.kind === 'coal' ? 'à charbon' : 'propre'}.`, { player });
      if (action.kind === 'coal') pollute(ctx, 1);
      else updateClear(ctx);
      return true;
    case 'cleanPlant': {
      const plant = e.plants[action.vertex];
      assert(plant && plant.owner === player && plant.kind === 'coal', 'Choisis une de tes centrales à charbon.');
      pay(s, player, SWITCH_COST);
      plant.kind = 'clean';
      e.smog = Math.max(0, e.smog - 1);
      ev.push({ type: 'plant', at: action.vertex, kind: 'clean', player }, { type: 'smog', level: e.smog });
      log(s, now, `${name(s, player)} remplace son charbon par une centrale propre : la pollution baisse.`, { player });
      updateClear(ctx);
      return true;
    }
    case 'spendPower':
      assert(RESOURCES.includes(action.resource), 'Choisis une ressource.');
      assert((e.power[player] ?? 0) >= POWER_PRICE, `Il faut ${POWER_PRICE} courants.`);
      assert(s.bank[action.resource] > 0, 'La banque est à court.');
      e.power[player] -= POWER_PRICE;
      give(s, player, { [action.resource]: 1 });
      ev.push({ type: 'produce', tiles: [], gains: { [player]: { [action.resource]: 1 } } });
      log(s, now, `${name(s, player)} change ${POWER_PRICE} courants contre ${fmtRes({ [action.resource]: 1 }, s)}.`, { player });
      return true;
  }
  return false;
}

function updateClear(ctx: Ctx) {
  const { s, now } = ctx;
  const e = s.energy!;
  const counts = s.players.map((_, i) => plantsOf(e, i, 'clean').length);
  const max = Math.max(...counts);
  if (max < CLEAR_MIN) return;
  const holder = e.clear?.player;
  const next = holder !== undefined && counts[holder] === max ? holder : counts.indexOf(max);
  if (next !== holder) log(s, now, `${name(s, next)} prend le titre Ciel clair (${max} centrales propres) : 2 points.`, { player: next });
  e.clear = { player: next, size: max };
}

/** Fait monter la pollution ; pleine, elle fait déborder la mer sur une case. */
function pollute(ctx: Ctx, n: number) {
  const { s, now, ev, rng } = ctx;
  const e = s.energy!;
  e.smog += n;
  if (e.smog < SMOG_MAX) return void ev.push({ type: 'smog', level: e.smog });
  e.smog = SMOG_AFTER;
  ev.push({ type: 'smog', level: e.smog });
  const risk = atRisk(s);
  if (!risk.length) return;
  const tile = s.board.tiles[rng.pick(risk)];
  tile.flooded = true;
  ev.push({ type: 'flood', tile: tile.id });
  log(s, now, `Grande marée : la mer recouvre une case ${tile.number}, elle ne produira plus.`);
}

/** À chaque 7, la pollution monte d'un cran par joueur qui brûle du charbon. */
export function energySeven(ctx: Ctx) {
  const { s, now } = ctx;
  if (!s.energy) return;
  const burners = s.players.filter((_, i) => plantsOf(s.energy!, i, 'coal').length).length;
  if (!burners) return;
  log(s, now, `Les fumées s’accumulent : pollution +${burners}.`);
  pollute(ctx, burners);
}

export function energyNextTurn(s: GameState) {
  const e = s.energy;
  if (e) e.power[s.current] = Math.min(POWER_MAX, (e.power[s.current] ?? 0) + powerIncome(e, s.current));
}
