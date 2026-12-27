// Hanami : mode propre à Tanca. Un archipel en longueur, une ligne de train que tout le
// monde construit, un volcan qui fume à chaque 7 et des sources chaudes.

import { SQ3 } from './board';
import { addGold, assert, type BoardLike, type Ctx, log, name, pay } from './engine';
import type { Action, Board, GameState, HanamiState, ResMap, Tile } from './types';

export const TRACK_COST = { wood: 1, ore: 1 } satisfies Partial<ResMap>;
/** Tronçons à partir desquels on peut devenir Maître du rail. */
export const RAIL_MIN = 4;
/** Gares ouvertes à partir desquelles on échange à 2 contre 1. */
export const BUSY_LINE = 5;
/** Le volcan se réveille au troisième 7. */
export const SMOKE_MAX = 3;
export const SPRING_HAND = 9;

/** Gares, en [rangée, colonne] sur la carte ; la première est ouverte dès le départ. */
const STATIONS: [row: number, col: number, name: string][] = [
  [5, 3, 'Hanamori'],
  [1, 5, 'Yukizaka'],
  [2, 3, 'Hoshimura'],
  [4, 5, 'Kazemine'],
  [7, 1, 'Takenari'],
  [7, 4, 'Tsukihara'],
  [9, 3, 'Umikaze'],
  [10, 1, 'Momijisawa'],
];

export function initHanami(s: GameState) {
  const { tiles } = s.board;
  for (const [row, col, label] of STATIONS) tiles.find((t) => t.q === col && t.r === row - (col - (col & 1)) / 2)!.station = label;
  const start = tiles.find((t) => t.station === STATIONS[0][2])!;
  s.hanami = { track: [], open: [start.id], masters: {}, laid: false, smoke: 0, ash: false, rich: [] };
}

// ───────────────────────── Requêtes ─────────────────────────

type Land = BoardLike & { hanami?: HanamiState };

export const near = (board: Board, t: Tile) => board.tiles.filter((o) => o.id !== t.id && Math.hypot(o.x - t.x, o.y - t.y) < SQ3 + 0.01);
const volcanoOf = (board: Board) => board.tiles.find((t) => t.volcano)!;
/** Cases qui reçoivent les cendres. */
export const slopes = (board: Board) => near(board, volcanoOf(board)).filter((t) => t.terrain !== 'sea');

/** Un viaduc ne franchit la mer qu'entre deux îles. */
function strait(board: Board, t: Tile) {
  return new Set(near(board, t).flatMap((o) => (o.terrain !== 'sea' && o.island !== null ? [o.island] : []))).size > 1;
}

/** Prolongements possibles : depuis un bout de ligne ou une gare ouverte, vers une case encore sans rail. */
export function trackOptions(g: Land): { from: number; to: number }[] {
  const h = g.hanami!;
  const reached = new Set([...h.open, ...h.track.flatMap((t) => [t.from, t.to])]);
  return [...reached].flatMap((from) => {
    const tip = h.track.some((t) => t.to === from) && !h.track.some((t) => t.from === from);
    if (!tip && !h.open.includes(from)) return [];
    return near(g.board, g.board.tiles[from])
      .filter((t) => !reached.has(t.id) && !t.volcano && (t.terrain !== 'sea' || strait(g.board, t)))
      .map((t) => ({ from, to: t.id }));
  });
}

/** Tronçons du trajet qui mène à `tile`, depuis la gare précédente. */
export function sectionTo(h: HanamiState, tile: number) {
  const list: HanamiState['track'] = [];
  let step = h.track.find((t) => t.to === tile);
  while (step) {
    list.push(step);
    if (h.open.includes(step.from)) break;
    const at: number = step.from;
    step = h.track.find((t) => t.to === at);
  }
  return list;
}

export const tracksOf = (h: HanamiState, p: number) => h.track.filter((t) => t.owner === p).length;
export const hanamiPoints = (s: { hanami?: Pick<HanamiState, 'masters'> }, p: number) => Object.values(s.hanami?.masters ?? {}).filter((o) => o === p).length;

const atStation = (g: Land, v: number) => g.board.vertices[v].tiles.some((t) => g.hanami!.open.includes(t));
export const rides = (g: Land, p: number) => !!g.hanami && Object.entries(g.buildings).some(([v, b]) => b.owner === p && atStation(g, Number(v)));
/** On fonde sans route près d'une gare ouverte quand on habite déjà près d'une autre. */
export const byTrain = (g: Land, p: number, v: number) => !!g.hanami && atStation(g, v) && rides(g, p);
/** Taux d'échange offert par le train, ou 4. */
export const railRate = (g: Land, p: number) => (!rides(g, p) ? 4 : g.hanami!.open.length >= BUSY_LINE ? 2 : 3);

export const bathes = (g: Pick<BoardLike, 'board' | 'buildings'>, p: number) =>
  Object.entries(g.buildings).some(([v, b]) => b.owner === p && g.board.vertices[Number(v)].tiles.some((t) => g.board.tiles[t].spring));

/** Combien une case produit : 0 sous les cendres, 2 à la première récolte qui suit. */
export function harvest(s: GameState, t: Tile): number {
  const h = s.hanami;
  if (!h) return 1;
  if (h.ash && slopes(s.board).some((x) => x.id === t.id)) return 0;
  return h.rich.includes(t.id) ? 2 : 1;
}

// ───────────────────────── Actions ─────────────────────────

/** Vrai si l'action appartient à ce mode et a été jouée. */
export function hanamiMain(ctx: Ctx, action: Action): boolean {
  if (action.type !== 'layTrack') return false;
  const { s, player, now, ev } = ctx;
  const h = s.hanami!;
  assert(!h.laid, 'Un seul tronçon par tour.');
  assert(trackOptions(s).some((o) => o.from === action.from && o.to === action.to), 'Le rail part d’un bout de la ligne ou d’une gare ouverte.');
  pay(s, player, TRACK_COST);
  h.laid = true;
  h.track.push({ from: action.from, to: action.to, owner: player });
  ev.push({ type: 'track', from: action.from, to: action.to, player });
  log(s, now, `${name(s, player)} pose un tronçon de rail.`, { player });
  updateRail(ctx);

  const stop = s.board.tiles[action.to];
  if (!stop.station) return true;
  const count = new Map<number, number>();
  for (const t of sectionTo(h, stop.id)) count.set(t.owner, (count.get(t.owner) ?? 0) + 1);
  const most = Math.max(...count.values());
  // À égalité, le dernier tronçon l'emporte s'il compte parmi les premiers ; sinon le plus récent d'entre eux.
  const master = sectionTo(h, stop.id).find((t) => count.get(t.owner) === most)!.owner;
  h.open.push(stop.id);
  h.masters[stop.id] = master;
  ev.push({ type: 'station', tile: stop.id, player: master });
  log(s, now, `Le train arrive à ${stop.station}. ${name(s, master)} devient chef de gare : 1 point.`, { player: master });
  for (const p of count.keys()) addGold(ctx, p, 1);
  return true;
}

function updateRail(ctx: Ctx) {
  const { s, now } = ctx;
  const counts = s.players.map((_, i) => tracksOf(s.hanami!, i));
  const max = Math.max(...counts);
  const holder = s.longestRoad?.player;
  if (max < RAIL_MIN) return;
  const next = holder !== undefined && counts[holder] === max ? holder : counts.indexOf(max);
  if (next !== holder) log(s, now, `${name(s, next)} devient Maître du rail (${max} tronçons).`, { player: next });
  s.longestRoad = { player: next, length: max };
}

/** Chaque 7 fait monter la fumée ; au troisième, les cendres tombent jusqu'au 7 suivant. */
export function volcanoSeven(ctx: Ctx) {
  const { s, now, ev } = ctx;
  const h = s.hanami;
  if (!h) return;
  if (h.ash) {
    h.ash = false;
    h.smoke = 0;
    h.rich = slopes(s.board).filter((t) => t.number !== null).map((t) => t.id);
    log(s, now, 'Les cendres se dissipent : la prochaine récolte autour du volcan sera doublée.');
  } else if (++h.smoke >= SMOKE_MAX) {
    h.ash = true;
    h.rich = [];
    log(s, now, 'Le volcan entre en éruption : ses cases voisines ne produisent plus jusqu’au prochain 7.');
  } else log(s, now, `Le volcan fume (${h.smoke} sur ${SMOKE_MAX}).`);
  ev.push({ type: 'volcano', smoke: h.smoke, ash: h.ash });
}

export function hanamiNextTurn(s: GameState) {
  if (s.hanami) s.hanami.laid = false;
}
