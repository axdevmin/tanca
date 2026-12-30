// Cités et Remparts : règles de l'extension officielle (marchandises, dé
// événement et barbares, chevaliers, remparts, améliorations de ville et
// métropoles, cartes progrès). Branché sur le moteur par quelques crochets.

import { bathes, SPRING_HAND } from './hanami';
import type { Rng } from './board';
import {
  assert,
  type Ctx,
  fmtRes,
  give,
  hasRes,
  log,
  name,
  pay,
  publicPoints,
  sanitize,
  startTurnClock,
  updateLongestRoad,
  canPlaceFreeRoad,
} from './engine';
import {
  type Action,
  CARDS,
  type Card,
  type CkRequest,
  type CkState,
  COMMODITIES,
  type Commodity,
  type GameState,
  type Knight,
  PROGRESS_LABEL,
  PROGRESS_TRACK,
  type ProgressCard,
  RESOURCE_LABEL,
  RESOURCES,
  type ResMap,
  type Resource,
  resTotal,
  TERRAIN_RESOURCE,
  type Track,
  TRACK_COMMODITY,
  TRACK_LABEL,
  TRACKS,
} from './types';

export const CK_VP = 13;
export const KNIGHT_PIECES = 2; // par niveau
export const MAX_WALLS = 3;
export const PROGRESS_HAND = 4;

export const CK_COSTS = {
  wall: { brick: 2 },
  knight: { sheep: 1, ore: 1 },
  activate: { wheat: 1 },
  promote: { sheep: 1, ore: 1 },
  medicineCity: { wheat: 1, ore: 2 },
} satisfies Record<string, Partial<ResMap>>;

const PROGRESS_DECKS: Record<Track, [ProgressCard, number][]> = {
  science: [
    ['alchemist', 2], ['inventor', 2], ['crane', 2], ['engineer', 1], ['irrigation', 2],
    ['medicine', 2], ['mining', 2], ['printer', 1], ['roadBuilding', 2], ['smith', 2],
  ],
  trade: [['commercialHarbor', 2], ['masterMerchant', 2], ['merchant', 6], ['merchantFleet', 2], ['resourceMonopoly', 4], ['tradeMonopoly', 2]],
  politics: [
    ['bishop', 2], ['constitution', 1], ['deserter', 2], ['diplomat', 2], ['intrigue', 2],
    ['saboteur', 2], ['spy', 3], ['warlord', 2], ['wedding', 2],
  ],
};

/** Faces du dé événement : trois navires barbares, une porte par voie. */
const EVENT_FACES: (Track | 'barbarian')[] = ['barbarian', 'barbarian', 'barbarian', 'science', 'trade', 'politics'];

export function initCk(s: GameState, rng: Rng) {
  const decks = {} as Record<Track, ProgressCard[]>;
  for (const t of TRACKS) decks[t] = rng.shuffle(PROGRESS_DECKS[t].flatMap(([c, n]) => Array<ProgressCard>(n).fill(c)));
  const levels: CkState['levels'] = {};
  s.players.forEach((_, i) => (levels[i] = { science: 0, trade: 0, politics: 0 }));
  s.ck = {
    barbarian: 0,
    attacks: 0,
    levels,
    metropolis: { science: null, trade: null, politics: null },
    walls: [],
    knights: {},
    progress: Object.fromEntries(s.players.map((_, i) => [i, []])),
    decks,
    defender: {},
    vpCards: {},
    merchant: null,
    event: null,
    red: null,
    turn: {},
  };
  for (const c of COMMODITIES) s.bank[c] = 12;
  for (const p of s.players) for (const c of COMMODITIES) p.resources[c] = 0;
  s.devDeck = [];
}

// ───────────────────────── Requêtes ─────────────────────────

const ck = (s: GameState) => s.ck!;

export function ckPoints(s: Pick<GameState, 'buildings'> & { ck?: Pick<CkState, 'metropolis' | 'defender' | 'vpCards' | 'merchant'> }, p: number): number {
  const c = s.ck;
  if (!c) return 0;
  let pts = (c.defender[p] ?? 0) + (c.vpCards[p] ?? 0);
  for (const t of TRACKS) {
    const v = c.metropolis[t];
    if (v !== null && s.buildings[v]?.owner === p) pts += 2;
  }
  if (c.merchant?.player === p) pts += 1;
  return pts;
}

export function knightsOf(c: Pick<CkState, 'knights'>, p: number): [number, Knight][] {
  return Object.entries(c.knights)
    .filter(([, k]) => k.owner === p)
    .map(([v, k]) => [Number(v), k]);
}

export function knightStrength(c: Pick<CkState, 'knights'>, p: number): number {
  return knightsOf(c, p).reduce((n, [, k]) => n + (k.active ? k.level : 0), 0);
}

export function knightPiecesLeft(c: Pick<CkState, 'knights'>, p: number, level: 1 | 2 | 3): number {
  return KNIGHT_PIECES - knightsOf(c, p).filter(([, k]) => k.level === level).length;
}

type Board = GameState['board'];
type Pieces = Pick<GameState, 'board' | 'buildings' | 'roads'> & { ck?: Pick<CkState, 'knights'> };

const occupied = (g: Pieces, v: number) => !!g.buildings[v] || !!g.ck?.knights[v];

/** Sommets atteignables depuis `from` par les routes de `p`, sans traverser les pièces adverses. */
export function reachable(g: Pieces, p: number, from: number): Set<number> {
  const seen = new Set<number>([from]);
  const stack = [from];
  while (stack.length) {
    const v = stack.pop()!;
    if (v !== from) {
      const b = g.buildings[v];
      const k = g.ck?.knights[v];
      if ((b && b.owner !== p) || (k && k.owner !== p)) continue;
    }
    for (const e of g.board.vertices[v].edges) {
      if (g.roads[e] !== p) continue;
      const edge = g.board.edges[e];
      const w = edge.a === v ? edge.b : edge.a;
      if (!seen.has(w)) {
        seen.add(w);
        stack.push(w);
      }
    }
  }
  seen.delete(from);
  return seen;
}

/** Un chevalier se recrute sur un sommet libre relié à une de ses routes. */
export function knightSpots(g: Pieces, p: number): number[] {
  return g.board.vertices.filter((v) => !occupied(g, v.id) && v.edges.some((e) => g.roads[e] === p)).map((v) => v.id);
}

/** Destinations d'un chevalier : sommets libres, ou chevalier adverse plus faible à chasser. */
export function knightMoves(g: Pieces, from: number): { move: number[]; displace: number[] } {
  const k = g.ck!.knights[from];
  const move: number[] = [];
  const displace: number[] = [];
  for (const v of reachable(g, k.owner, from)) {
    const other = g.ck!.knights[v];
    if (!g.buildings[v] && !other) move.push(v);
    else if (other && other.owner !== k.owner && other.level < k.level && !g.buildings[v]) displace.push(v);
  }
  return { move, displace };
}

export function canAct(s: Pick<GameState, 'turnNumber'>, k: Knight) {
  return k.active && k.activatedOn < s.turnNumber;
}

/** Coût d'une amélioration au niveau suivant. */
export function improveCost(s: { ck?: Pick<CkState, 'levels' | 'turn'> }, p: number, t: Track): number {
  const lvl = s.ck!.levels[p][t];
  return Math.max(0, lvl + 1 - (s.ck!.turn.crane ? 1 : 0));
}

export function citiesOf(s: Pick<GameState, 'buildings'> & { ck?: Pick<CkState, 'metropolis'> }, p: number, withMetropolis = true): number[] {
  return Object.entries(s.buildings)
    .filter(([, b]) => b.owner === p && b.kind === 'city')
    .map(([v]) => Number(v))
    .filter((v) => withMetropolis || !isMetropolis(s, v));
}

function isMetropolis(s: { ck?: Pick<CkState, 'metropolis'> }, v: number) {
  return TRACKS.some((t) => s.ck!.metropolis[t] === v);
}

/** Ce qu'il faut lire pour juger une amélioration : l'état serveur ou la vue du joueur. */
type CityLike = Pick<GameState, 'buildings'> & { ck?: Pick<CkState, 'levels' | 'turn' | 'metropolis' | 'walls'>; players: { resources: ResMap | null }[] };

export function canImprove(s: CityLike, p: number, t: Track): string | null {
  const c = s.ck!;
  const lvl = c.levels[p][t];
  if (lvl >= 5) return 'Niveau maximal atteint.';
  if (!citiesOf(s, p).length) return 'Il faut au moins une ville.';
  if (lvl + 1 >= 4) {
    const holder = c.metropolis[t] !== null ? s.buildings[c.metropolis[t]!]?.owner : null;
    if (holder !== p && !citiesOf(s, p, false).length) return 'Il faut une ville sans métropole pour viser la métropole.';
  }
  const com = TRACK_COMMODITY[t];
  if ((s.players[p].resources?.[com] ?? 0) < improveCost(s, p, t)) return `Il faut ${improveCost(s, p, t)} ${RESOURCE_LABEL[com].toLowerCase()}.`;
  return null;
}

/** Taux d'échange avec la banque : ports, maison de commerce, marchand, flotte marchande. */
export function ckRate(s: GameState | (Pick<GameState, 'board' | 'buildings'> & { ck?: Pick<CkState, 'levels' | 'merchant' | 'turn'> }), p: number, card: Card, base: number): number {
  const c = s.ck;
  if (!c) return base;
  let rate = base;
  const isCom = (COMMODITIES as readonly string[]).includes(card);
  if (isCom && c.levels[p]?.trade >= 3) rate = Math.min(rate, 2);
  if (c.merchant?.player === p && TERRAIN_RESOURCE[s.board.tiles[c.merchant.tile].terrain] === card) rate = Math.min(rate, 2);
  if (c.turn.fleet === card) rate = Math.min(rate, 2);
  return rate;
}

/** Limite de main sur un 7 : 7, plus 2 par rempart. */
export function handLimit(s: Pick<GameState, 'buildings' | 'board'> & { ck?: Pick<CkState, 'walls'>; hanami?: unknown }, p: number): number {
  if (s.hanami && bathes(s, p)) return SPRING_HAND;
  if (!s.ck) return 7;
  return 7 + 2 * s.ck.walls.filter((v) => s.buildings[v]?.owner === p).length;
}

// ───────────────────────── Lancer et production ─────────────────────────

export function ckRoll(ctx: Ctx, chosen?: [number, number]) {
  const { s, rng, now, player } = ctx;
  const c = ck(s);
  assert(!s.rolled, 'Les dés ont déjà été lancés.');
  const dice: [number, number] = chosen ?? [1 + rng.int(6), 1 + rng.int(6)];
  const event = rng.pick(EVENT_FACES);
  const [red] = dice;
  const sum = dice[0] + dice[1];
  s.dice = dice;
  s.rolled = true;
  s.diceHistory[sum]++;
  c.event = event;
  c.red = red;
  ctx.ev.push({ type: 'roll', dice, player });
  ctx.ev.push({ type: 'event', event, red });

  const requests: Record<number, CkRequest> = {};
  if (event === 'barbarian') {
    c.barbarian++;
    log(s, now, `Dé événement : le navire barbare avance (${c.barbarian}/7).`);
    if (c.barbarian >= 7) barbarianAttack(ctx, requests);
  } else {
    const winners: string[] = [];
    for (let i = 0; i < s.players.length; i++) {
      const p = (s.current + i) % s.players.length;
      const lvl = c.levels[p][event];
      if (lvl > 0 && red <= lvl + 1 && c.decks[event].length) {
        drawProgress(ctx, p, event, requests);
        winners.push(name(s, p));
      }
    }
    log(s, now, `Dé événement : porte ${TRACK_LABEL[event].toLowerCase()} (dé rouge ${red})${winners.length ? ` : ${winners.join(', ')} pioche${winners.length > 1 ? 'nt' : ''} une carte progrès` : ''}.`);
  }
  if (Object.keys(requests).length) {
    s.pending = { kind: 'respond', requests, produce: dice };
    return;
  }
  afterEvent(ctx, sum);
}

/** Après le dé événement : production ou 7. */
function afterEvent(ctx: Ctx, sum: number) {
  const { s, now, player } = ctx;
  const c = ck(s);
  if (sum === 7) {
    const amounts: Record<number, number> = {};
    s.players.forEach((p, i) => {
      const n = resTotal(p.resources);
      if (n > handLimit(s, i)) amounts[i] = Math.floor(n / 2);
    });
    log(s, now, `${name(s, player)} fait 7${c.attacks ? ' : la brume se lève' : ' (la brume reste au cratère tant que les barbares n’ont pas attaqué)'}.`, { player });
    if (Object.keys(amounts).length) {
      s.pending = { kind: 'discard', amounts };
      startTurnClock(s, now);
    } else s.pending = c.attacks ? { kind: 'robber', reason: 'seven' } : null;
    return;
  }
  const tiles = s.board.tiles.filter((t) => t.number === sum && t.id !== s.robber);
  const owed: Record<number, Partial<ResMap>> = {};
  for (const t of tiles) {
    const res = TERRAIN_RESOURCE[t.terrain];
    if (!res) continue;
    for (const v of t.vertices) {
      const b = s.buildings[v];
      if (!b) continue;
      const o = (owed[b.owner] ??= {});
      if (b.kind === 'settlement') o[res] = (o[res] ?? 0) + 1;
      else {
        const com: Commodity | null = t.terrain === 'forest' ? 'paper' : t.terrain === 'pasture' ? 'cloth' : t.terrain === 'mountains' ? 'coin' : null;
        if (com) {
          o[res] = (o[res] ?? 0) + 1;
          o[com] = (o[com] ?? 0) + 1;
        } else o[res] = (o[res] ?? 0) + 2;
      }
    }
  }
  const gains: Record<number, Partial<ResMap>> = {};
  for (const k of CARDS) {
    const who = Object.keys(owed).map(Number).filter((p) => (owed[p][k] ?? 0) > 0);
    const demand = who.reduce((n, p) => n + (owed[p][k] ?? 0), 0);
    if (!demand) continue;
    const stock = s.bank[k] ?? 0;
    if (demand <= stock) who.forEach((p) => ((gains[p] ??= {})[k] = owed[p][k]));
    else if (who.length === 1 && stock > 0) (gains[who[0]] ??= {})[k] = stock;
  }
  for (const [p, g] of Object.entries(gains)) give(s, Number(p), g);
  ctx.ev.push({ type: 'produce', tiles: tiles.map((t) => t.id), gains });
  const parts = Object.entries(gains).map(([p, g]) => `${name(s, Number(p))} reçoit ${fmtRes(g)}`);
  log(s, now, `Dés : ${sum}. ${parts.length ? parts.join(' · ') + '.' : 'Personne ne produit.'}`, { player });

  // Aqueduc (science 3) : qui ne reçoit rien prend une ressource au choix.
  const requests: Record<number, CkRequest> = {};
  s.players.forEach((_, p) => {
    if (c.levels[p].science >= 3 && !gains[p] && RESOURCES.some((r) => s.bank[r] > 0)) {
      requests[p] = { type: 'cards', count: 1, kinds: [...RESOURCES], to: null, take: true, reason: 'Aqueduc : prends une ressource de ton choix.' };
    }
  });
  if (Object.keys(requests).length) s.pending = { kind: 'respond', requests };
}

function drawProgress(ctx: Ctx, p: number, t: Track, requests: Record<number, CkRequest>) {
  const { s, now } = ctx;
  const c = ck(s);
  const card = c.decks[t].pop();
  if (!card) return;
  if (card === 'printer' || card === 'constitution') {
    c.vpCards[p] = (c.vpCards[p] ?? 0) + 1;
    log(s, now, `${name(s, p)} révèle « ${PROGRESS_LABEL[card]} » : +1 point.`, { player: p });
    return;
  }
  c.progress[p].push(card);
  log(s, now, `Tu pioches « ${PROGRESS_LABEL[card]} ».`, { to: [p] });
  if (c.progress[p].length > PROGRESS_HAND) {
    requests[p] = {
      type: 'option',
      ctx: 'progressDiscard',
      reason: `Tu as plus de ${PROGRESS_HAND} cartes progrès : défausses-en une.`,
      options: c.progress[p].map((x, i) => ({ id: i, label: PROGRESS_LABEL[x] })),
    };
  }
}

/** Paquets où l'on peut encore piocher. */
const deckOptions = (c: CkState) => TRACKS.filter((t) => c.decks[t].length).map((t) => ({ id: TRACKS.indexOf(t), label: TRACK_LABEL[t] }));

function barbarianAttack(ctx: Ctx, requests: Record<number, CkRequest>) {
  const { s, now } = ctx;
  const c = ck(s);
  const cities = Object.values(s.buildings).filter((b) => b.kind === 'city').length;
  const strength = s.players.map((_, p) => knightStrength(c, p));
  const total = strength.reduce((a, b) => a + b, 0);
  if (cities > total) {
    ctx.ev.push({ type: 'barbarians', won: true });
    const candidates = s.players.map((_, p) => p).filter((p) => citiesOf(s, p, false).length > 0);
    const min = Math.min(...candidates.map((p) => strength[p]));
    const losers = candidates.filter((p) => strength[p] === min);
    log(s, now, `Les barbares attaquent (${cities} contre ${total}) et l’emportent${losers.length ? ` : ${losers.map((p) => name(s, p)).join(', ')} perd${losers.length > 1 ? 'ent' : ''} une ville` : ''}.`);
    for (const p of losers) {
      const list = citiesOf(s, p, false);
      if (list.length === 1) reduceCity(ctx, list[0]);
      else
        requests[p] = {
          type: 'option',
          ctx: 'loseCity',
          reason: 'Les barbares pillent une de tes villes : laquelle redevient une colonie ?',
          options: list.map((v) => ({ id: v, label: vertexLabel(s.board, v) })),
        };
    }
  } else {
    ctx.ev.push({ type: 'barbarians', won: false });
    const max = Math.max(...strength);
    const tops = s.players.map((_, p) => p).filter((p) => strength[p] === max && max > 0);
    log(s, now, `Les barbares attaquent (${cities} contre ${total}) et sont repoussés.`);
    if (tops.length === 1) {
      c.defender[tops[0]] = (c.defender[tops[0]] ?? 0) + 1;
      log(s, now, `${name(s, tops[0])} devient Défenseur de l’île : +1 point.`, { player: tops[0] });
    } else if (tops.length) {
      const options = deckOptions(c);
      if (!options.length) log(s, now, 'Égalité de défense, mais il ne reste aucune carte progrès à piocher.');
      else
        for (const p of tops)
          requests[p] = { type: 'option', ctx: 'defender', reason: 'Égalité de défense : choisis le paquet où piocher une carte progrès.', options: [...options] };
    }
  }
  for (const k of Object.values(c.knights)) k.active = false;
  c.barbarian = 0;
  c.attacks++;
}

function reduceCity(ctx: Ctx, v: number) {
  const { s, now } = ctx;
  const b = s.buildings[v];
  b.kind = 'settlement';
  ck(s).walls = ck(s).walls.filter((w) => w !== v);
  ctx.ev.push({ type: 'build', kind: 'settlement', at: v, player: b.owner });
  log(s, now, `Une ville de ${name(s, b.owner)} redevient une colonie.`, { player: b.owner });
}

export function vertexLabel(board: Board, v: number): string {
  const parts = board.vertices[v].tiles
    .map((t) => board.tiles[t])
    .filter((t) => t.number !== null)
    .map((t) => `${TERRAIN_SHORT[t.terrain] ?? t.terrain} ${t.number}`);
  return parts.length ? parts.join(' · ') : 'au bord de la mer';
}

const TERRAIN_SHORT: Partial<Record<string, string>> = { forest: 'Forêt', hills: 'Argile', pasture: 'Prairie', fields: 'Blé', mountains: 'Montagne', gold: 'Or' };

// ───────────────────────── Réponses ─────────────────────────

export function ckRespond(ctx: Ctx, action: Extract<Action, { type: 'respond' }>) {
  const { s, player, now } = ctx;
  const p = s.pending;
  assert(p?.kind === 'respond' && p.requests[player], "Rien ne t’est demandé.");
  const req = p.requests[player];
  let follow: Extract<GameState['pending'], { kind: 'placeKnight' }> | null = null;
  if (req.type === 'cards') {
    const cards = sanitize(action.cards);
    assert(Object.keys(cards).every((k) => req.kinds.includes(k as Card)), 'Ces cartes ne conviennent pas.');
    const avail = req.take ? req.kinds.reduce((n, k) => n + (s.bank[k] ?? 0), 0) : req.kinds.reduce((n, k) => n + (s.players[player].resources[k] ?? 0), 0);
    const want = Math.min(req.count, avail);
    assert(resTotal(cards) === want, `Choisis ${want} carte${want > 1 ? 's' : ''}.`);
    if (req.take) {
      assert(CARDS.every((k) => (s.bank[k] ?? 0) >= (cards[k] ?? 0)), 'La banque est à court.');
      give(s, player, cards);
      log(s, now, `${name(s, player)} prend ${fmtRes(cards)}.`, { player });
    } else if (req.to === null) {
      pay(s, player, cards);
      log(s, now, `${name(s, player)} défausse ${resTotal(cards)} carte${resTotal(cards) > 1 ? 's' : ''}.`, { player });
    } else {
      assert(hasRes(s.players[player].resources, cards), "Tu n’as pas ces cartes.");
      for (const k of CARDS) {
        const n = cards[k] ?? 0;
        if (!n) continue;
        s.players[player].resources[k] = (s.players[player].resources[k] ?? 0) - n;
        s.players[req.to].resources[k] = (s.players[req.to].resources[k] ?? 0) + n;
      }
      log(s, now, `${name(s, player)} donne ${resTotal(cards)} carte${resTotal(cards) > 1 ? 's' : ''} à ${name(s, req.to)}.`, { player });
      log(s, now, `Cartes données : ${fmtRes(cards)}.`, { to: [player, req.to] });
    }
  } else if (req.options.length) {
    // Une question sans aucune réponse possible (vieille partie enregistrée) se passe d'elle-même.
    const opt = req.options.find((o) => o.id === action.option);
    assert(opt, 'Choix inconnu.');
    const c = ck(s);
    switch (req.ctx) {
      case 'loseCity':
        reduceCity(ctx, opt.id);
        break;
      case 'metropolis':
        setMetropolis(ctx, TRACKS[req.data![0]], opt.id);
        break;
      case 'progressDiscard': {
        const [card] = c.progress[player].splice(opt.id, 1);
        log(s, now, `${name(s, player)} défausse une carte progrès.`, { player });
        log(s, now, `Carte défaussée : ${PROGRESS_LABEL[card]}.`, { to: [player] });
        break;
      }
      case 'defender': {
        const more: Record<number, CkRequest> = {};
        drawProgress(ctx, player, TRACKS[opt.id], more);
        // Il a pu prendre la dernière carte d'un paquet : les autres choisissent parmi ce qui reste.
        for (const [who, r] of Object.entries(p.requests)) {
          if (Number(who) === player || r.type !== 'option' || r.ctx !== 'defender') continue;
          r.options = deckOptions(c);
          if (!r.options.length) delete p.requests[Number(who)];
        }
        if (more[player]) {
          p.requests[player] = more[player];
          return;
        }
        break;
      }
      case 'deserter': {
        const k = c.knights[opt.id];
        delete c.knights[opt.id];
        log(s, now, `${name(s, player)} perd un chevalier, qui déserte.`, { player });
        updateLongestRoad(ctx);
        const thief = req.data![0];
        if (knightPiecesLeft(c, thief, k.level) > 0 && knightSpots(s, thief).length) follow = { kind: 'placeKnight', level: k.level, active: k.active };
        break;
      }
      case 'displace': {
        const [level, active] = req.data!;
        c.knights[opt.id] = { owner: player, level: level as 1 | 2 | 3, active: !!active, activatedOn: s.turnNumber - 1, promotedOn: -1 };
        log(s, now, `${name(s, player)} replie son chevalier.`, { player });
        updateLongestRoad(ctx);
        break;
      }
    }
  }
  delete p.requests[player];
  if (follow) p.follow = follow;
  if (Object.keys(p.requests).length === 0) {
    const produce = p.produce;
    s.pending = p.follow ?? null;
    if (produce) afterEvent({ ...ctx, player: s.current }, produce[0] + produce[1]);
  }
}

export function ckPickFrom(ctx: Ctx, action: Extract<Action, { type: 'pickFrom' }>) {
  const { s, player, now } = ctx;
  const p = s.pending;
  assert(p?.kind === 'pick' && player === s.current, 'Rien à prendre.');
  const c = ck(s);
  if (p.card === 'masterMerchant') {
    const cards = sanitize(action.cards);
    const avail = resTotal(s.players[p.target].resources);
    assert(resTotal(cards) === Math.min(2, avail), 'Prends 2 cartes.');
    assert(hasRes(s.players[p.target].resources, cards), "Il n’a pas ces cartes.");
    for (const k of CARDS) {
      const n = cards[k] ?? 0;
      if (!n) continue;
      s.players[p.target].resources[k] = (s.players[p.target].resources[k] ?? 0) - n;
      s.players[player].resources[k] = (s.players[player].resources[k] ?? 0) + n;
    }
    log(s, now, `${name(s, player)} prend 2 cartes à ${name(s, p.target)}.`, { player });
    log(s, now, `Cartes prises : ${fmtRes(cards)}.`, { to: [player, p.target] });
  } else {
    const hand = c.progress[p.target];
    assert(action.progress !== undefined && hand[action.progress], 'Choisis une carte.');
    const [card] = hand.splice(action.progress, 1);
    c.progress[player].push(card);
    log(s, now, `${name(s, player)} espionne ${name(s, p.target)} et lui prend une carte progrès.`, { player });
    log(s, now, `Carte prise : ${PROGRESS_LABEL[card]}.`, { to: [player, p.target] });
    if (c.progress[player].length > PROGRESS_HAND) {
      s.pending = {
        kind: 'respond',
        requests: {
          [player]: {
            type: 'option',
            ctx: 'progressDiscard',
            reason: `Tu as plus de ${PROGRESS_HAND} cartes progrès : défausses-en une.`,
            options: c.progress[player].map((x, i) => ({ id: i, label: PROGRESS_LABEL[x] })),
          },
        },
      };
      return;
    }
  }
  s.pending = null;
}

export function ckPlaceKnight(ctx: Ctx, vertex: number | null) {
  const { s, player, now } = ctx;
  const p = s.pending;
  assert(p?.kind === 'placeKnight' && player === s.current, 'Rien à placer.');
  if (vertex !== null) {
    assert(knightSpots(s, player).includes(vertex), 'Le chevalier doit être sur un sommet libre relié à tes routes.');
    ck(s).knights[vertex] = { owner: player, level: p.level, active: p.active, activatedOn: s.turnNumber, promotedOn: -1 };
    log(s, now, `${name(s, player)} accueille le déserteur.`, { player });
    updateLongestRoad(ctx);
  }
  s.pending = null;
}

// ───────────────────────── Actions du tour ─────────────────────────

/** Actions propres à Cités et Remparts pendant le tour (après le lancer). Renvoie false si l'action n'en est pas une. */
export function ckMain(ctx: Ctx, action: Action): boolean {
  const { s, player, now } = ctx;
  const c = ck(s);
  const me = s.players[player];
  switch (action.type) {
    case 'buildWall': {
      const b = s.buildings[action.vertex];
      assert(b && b.owner === player && b.kind === 'city', 'Un rempart se construit sous une de tes villes.');
      assert(!c.walls.includes(action.vertex), 'Cette ville a déjà son rempart.');
      assert(c.walls.filter((v) => s.buildings[v]?.owner === player).length < MAX_WALLS, `${MAX_WALLS} remparts au plus.`);
      pay(s, player, CK_COSTS.wall);
      c.walls.push(action.vertex);
      ctx.ev.push({ type: 'build', kind: 'city', at: action.vertex, player });
      log(s, now, `${me.name} élève un rempart.`, { player });
      return true;
    }
    case 'improve': {
      const why = canImprove(s, player, action.track);
      assert(!why, why ?? '');
      const com = TRACK_COMMODITY[action.track];
      pay(s, player, { [com]: improveCost(s, player, action.track) });
      c.turn.crane = false;
      const lvl = ++c.levels[player][action.track];
      log(s, now, `${me.name} améliore sa ville : ${TRACK_LABEL[action.track].toLowerCase()} niveau ${lvl}.`, { player });
      checkMetropolis(ctx, action.track);
      return true;
    }
    case 'recruitKnight': {
      assert(knightPiecesLeft(c, player, 1) > 0, 'Plus de chevalier simple disponible.');
      assert(knightSpots(s, player).includes(action.vertex), 'Le chevalier doit être sur un sommet libre relié à tes routes.');
      pay(s, player, CK_COSTS.knight);
      c.knights[action.vertex] = { owner: player, level: 1, active: false, activatedOn: -1, promotedOn: -1 };
      log(s, now, `${me.name} recrute un chevalier.`, { player });
      updateLongestRoad(ctx);
      return true;
    }
    case 'activateKnight': {
      const k = c.knights[action.vertex];
      assert(k && k.owner === player && !k.active, 'Choisis un de tes chevaliers inactifs.');
      pay(s, player, CK_COSTS.activate);
      k.active = true;
      k.activatedOn = s.turnNumber;
      log(s, now, `${me.name} active un chevalier.`, { player });
      return true;
    }
    case 'promoteKnight': {
      promote(ctx, action.vertex, false);
      return true;
    }
    case 'moveKnight': {
      const k = c.knights[action.from];
      assert(k && k.owner === player, 'Choisis un de tes chevaliers.');
      assert(canAct(s, k), k.active ? 'Un chevalier activé ce tour ne peut pas encore agir.' : "Ce chevalier n’est pas actif.");
      const { move, displace } = knightMoves(s, action.from);
      if (move.includes(action.to)) {
        delete c.knights[action.from];
        c.knights[action.to] = { ...k, active: false };
        log(s, now, `${me.name} déplace un chevalier.`, { player });
      } else {
        assert(displace.includes(action.to), 'Destination impossible : il faut un chemin de tes routes, et un chevalier adverse plus faible pour le chasser.');
        const victim = c.knights[action.to];
        delete c.knights[action.from];
        c.knights[action.to] = { ...k, active: false };
        log(s, now, `${me.name} chasse un chevalier de ${name(s, victim.owner)}.`, { player });
        relocate(ctx, action.to, victim);
      }
      updateLongestRoad(ctx);
      return true;
    }
    case 'chaseRobber': {
      const k = c.knights[action.vertex];
      assert(k && k.owner === player, 'Choisis un de tes chevaliers.');
      assert(canAct(s, k), k.active ? 'Un chevalier activé ce tour ne peut pas encore agir.' : "Ce chevalier n’est pas actif.");
      assert(c.attacks > 0, 'La brume ne bouge pas avant la première attaque barbare.');
      assert(s.board.vertices[action.vertex].tiles.includes(s.robber), 'Le chevalier doit border la case de la brume.');
      k.active = false;
      s.pending = { kind: 'robber', reason: 'knight' };
      log(s, now, `${me.name} envoie un chevalier chasser la brume.`, { player });
      return true;
    }
    case 'playProgress':
      playProgress(ctx, action);
      return true;
  }
  return false;
}

/** Le chevalier chassé se replie sur un sommet libre relié à ses routes, sinon il quitte le plateau. */
function relocate(ctx: Ctx, from: number, k: Knight) {
  const { s, now } = ctx;
  const spots = [...reachable({ ...s, ck: { knights: { ...ck(s).knights } } }, k.owner, from)].filter((v) => !occupied(s, v));
  if (!spots.length) {
    log(s, now, `Le chevalier de ${name(s, k.owner)} n’a nulle part où aller : il quitte le plateau.`);
    return;
  }
  const req: CkRequest = {
    type: 'option',
    ctx: 'displace',
    reason: 'Ton chevalier est chassé : où se replie-t-il ?',
    options: spots.map((v) => ({ id: v, label: vertexLabel(s.board, v) })),
    data: [k.level, k.active ? 1 : 0],
  };
  if (s.pending?.kind === 'respond') s.pending.requests[k.owner] = req;
  else s.pending = { kind: 'respond', requests: { [k.owner]: req } };
}

function promote(ctx: Ctx, vertex: number, free: boolean) {
  const { s, player, now } = ctx;
  const c = ck(s);
  const k = c.knights[vertex];
  assert(k && k.owner === player, 'Choisis un de tes chevaliers.');
  assert(k.level < 3, 'Ce chevalier est déjà au plus haut.');
  assert(k.promotedOn !== s.turnNumber, 'Un chevalier ne monte qu’une fois par tour.');
  const next = (k.level + 1) as 2 | 3;
  if (next === 3) assert(c.levels[player].politics >= 3, 'Il faut la forteresse (politique niveau 3) pour un chevalier puissant.');
  assert(knightPiecesLeft(c, player, next) > 0, 'Plus de pièce de ce niveau.');
  if (!free) pay(s, player, CK_COSTS.promote);
  k.level = next;
  k.promotedOn = s.turnNumber;
  log(s, now, `${name(s, player)} promeut un chevalier (niveau ${next}).`, { player });
}

function checkMetropolis(ctx: Ctx, t: Track) {
  const { s, player, now } = ctx;
  const c = ck(s);
  const lvl = c.levels[player][t];
  if (lvl < 4) return;
  const at = c.metropolis[t];
  const holder = at !== null ? s.buildings[at]?.owner : null;
  if (holder === player) return;
  if (at === null || (lvl === 5 && c.levels[holder!][t] < 5)) {
    const cities = citiesOf(s, player, false);
    if (!cities.length) return;
    log(s, now, `${name(s, player)} ${at === null ? 'fonde' : 'prend'} la métropole ${TRACK_LABEL[t].toLowerCase()} : +2 points.`, { player });
    // La métropole change de main tout de suite ; son propriétaire choisit ensuite la ville.
    setMetropolis(ctx, t, cities[0]);
    if (cities.length > 1)
      s.pending = {
        kind: 'respond',
        requests: {
          [player]: {
            type: 'option',
            ctx: 'metropolis',
            reason: 'Quelle ville devient métropole ? (elle ne craint plus les barbares)',
            options: cities.map((v) => ({ id: v, label: vertexLabel(s.board, v) })),
            data: [TRACKS.indexOf(t)],
          },
        },
      };
  }
}

function setMetropolis(ctx: Ctx, t: Track, city: number) {
  ck(ctx.s).metropolis[t] = city;
  ctx.ev.push({ type: 'build', kind: 'city', at: city, player: ctx.s.buildings[city].owner });
}

// ───────────────────────── Cartes progrès ─────────────────────────

function playProgress(ctx: Ctx, action: Extract<Action, { type: 'playProgress' }>) {
  const { s, player, now } = ctx;
  const c = ck(s);
  const hand = c.progress[player];
  const idx = hand.indexOf(action.card);
  assert(idx >= 0, "Tu n’as pas cette carte.");
  if (action.card === 'alchemist') assert(!s.rolled, "L’alchimiste se joue avant de lancer les dés.");
  else assert(s.rolled, "Lance d’abord les dés.");
  const others = s.players.map((_, i) => i).filter((i) => i !== player);
  const mine = publicPoints(s, player);
  const use = () => {
    hand.splice(idx, 1);
    log(s, now, `${name(s, player)} joue « ${PROGRESS_LABEL[action.card]} ».`, { player });
  };
  switch (action.card) {
    case 'alchemist': {
      const d = action.dice;
      assert(d && d.length === 2 && d.every((x) => Number.isInteger(x) && x >= 1 && x <= 6), 'Choisis la valeur des deux dés.');
      use();
      return ckRoll(ctx, [d[0], d[1]]);
    }
    case 'inventor': {
      const [a, b] = action.tiles ?? [];
      const ta = s.board.tiles[a];
      const tb = s.board.tiles[b];
      const ok = (n: number | null) => n !== null && ![2, 12, 6, 8].includes(n);
      assert(ta && tb && a !== b && ok(ta.number) && ok(tb.number), 'Choisis deux jetons (ni 2, ni 12, ni 6, ni 8).');
      use();
      [ta.number, tb.number] = [tb.number, ta.number];
      log(s, now, `Les jetons ${tb.number} et ${ta.number} changent de place.`);
      return;
    }
    case 'crane':
      use();
      c.turn.crane = true;
      return;
    case 'medicine':
      use();
      c.turn.medicine = true;
      return;
    case 'engineer': {
      const v = action.vertex!;
      const b = s.buildings[v];
      assert(b && b.owner === player && b.kind === 'city' && !c.walls.includes(v), 'Choisis une de tes villes sans rempart.');
      assert(c.walls.filter((w) => s.buildings[w]?.owner === player).length < MAX_WALLS, `${MAX_WALLS} remparts au plus.`);
      use();
      c.walls.push(v);
      ctx.ev.push({ type: 'build', kind: 'city', at: v, player });
      return;
    }
    case 'irrigation':
    case 'mining': {
      use();
      const terrain = action.card === 'irrigation' ? 'fields' : 'mountains';
      const res: Resource = action.card === 'irrigation' ? 'wheat' : 'ore';
      const tiles = s.board.tiles.filter((t) => t.terrain === terrain && t.vertices.some((v) => s.buildings[v]?.owner === player));
      const n = Math.min(tiles.length * 2, s.bank[res]);
      give(s, player, { [res]: n });
      log(s, now, `${name(s, player)} reçoit ${n} ${RESOURCE_LABEL[res].toLowerCase()}.`, { player });
      return;
    }
    case 'roadBuilding':
      assert(canPlaceFreeRoad(s, player), 'Aucune route ne peut être posée.');
      use();
      s.pending = { kind: 'roadBuilding', remaining: 2 };
      return;
    case 'smith': {
      const list = [...new Set(action.vertices ?? [])];
      assert(list.length >= 1 && list.length <= 2, 'Choisis un ou deux chevaliers.');
      use();
      for (const v of list) promote(ctx, v, true);
      return;
    }
    case 'commercialHarbor': {
      const gives = action.gives ?? {};
      const requests: Record<number, CkRequest> = {};
      for (const o of others) {
        const r = gives[o];
        const coms = COMMODITIES.filter((k) => (s.players[o].resources[k] ?? 0) > 0);
        if (!r || !coms.length) continue;
        assert(RESOURCES.includes(r), 'Ressource inconnue.');
        requests[o] = { type: 'cards', count: 1, kinds: [...coms], to: player, reason: `Port marchand : ${name(s, player)} te donne 1 ${RESOURCE_LABEL[r].toLowerCase()} ; donne-lui une marchandise.`, then: 'harbor' };
      }
      const need: Partial<ResMap> = {};
      for (const o of Object.keys(requests)) need[gives[+o]] = (need[gives[+o]] ?? 0) + 1;
      assert(hasRes(s.players[player].resources, need), "Tu n’as pas les ressources à offrir.");
      use();
      for (const o of Object.keys(requests).map(Number)) {
        s.players[player].resources[gives[o]]--;
        s.players[o].resources[gives[o]]++;
      }
      if (Object.keys(requests).length) s.pending = { kind: 'respond', requests };
      return;
    }
    case 'masterMerchant': {
      const t = action.player!;
      assert(others.includes(t) && publicPoints(s, t) > mine, 'Choisis un joueur qui a plus de points que toi.');
      assert(resTotal(s.players[t].resources) > 0, "Ce joueur n’a aucune carte.");
      use();
      s.pending = { kind: 'pick', card: 'masterMerchant', target: t };
      return;
    }
    case 'merchant': {
      const t = s.board.tiles[action.tiles?.[0] ?? -1];
      assert(t && TERRAIN_RESOURCE[t.terrain] && t.vertices.some((v) => s.buildings[v]?.owner === player), 'Place le marchand sur une case de ressource voisine d’une de tes colonies.');
      use();
      c.merchant = { player, tile: t.id };
      log(s, now, `Le marchand s’installe près de ${name(s, player)} : 2:1 en ${RESOURCE_LABEL[TERRAIN_RESOURCE[t.terrain]!].toLowerCase()}.`, { player });
      return;
    }
    case 'merchantFleet': {
      assert(action.kind && CARDS.includes(action.kind), 'Choisis une ressource ou une marchandise.');
      use();
      c.turn.fleet = action.kind;
      return;
    }
    case 'resourceMonopoly':
    case 'tradeMonopoly': {
      const k = action.kind!;
      const res = action.card === 'resourceMonopoly';
      assert(res ? RESOURCES.includes(k as Resource) : COMMODITIES.includes(k as Commodity), res ? 'Choisis une ressource.' : 'Choisis une marchandise.');
      use();
      let total = 0;
      for (const o of others) {
        const n = Math.min(res ? 2 : 1, s.players[o].resources[k] ?? 0);
        s.players[o].resources[k] = (s.players[o].resources[k] ?? 0) - n;
        s.players[player].resources[k] = (s.players[player].resources[k] ?? 0) + n;
        total += n;
      }
      log(s, now, `${name(s, player)} récupère ${total} ${RESOURCE_LABEL[k].toLowerCase()}.`, { player });
      return;
    }
    case 'bishop':
      assert(c.attacks > 0, 'La brume ne bouge pas avant la première attaque barbare.');
      use();
      s.pending = { kind: 'robber', reason: 'bishop' };
      return;
    case 'deserter': {
      const t = action.player!;
      const ks = knightsOf(c, t);
      assert(others.includes(t) && ks.length, 'Choisis un adversaire qui a des chevaliers.');
      use();
      s.pending = {
        kind: 'respond',
        requests: {
          [t]: {
            type: 'option',
            ctx: 'deserter',
            reason: `Déserteur : ${name(s, player)} débauche un de tes chevaliers. Lequel part ?`,
            options: ks.map(([v, k]) => ({ id: v, label: `Niveau ${k.level}${k.active ? ', actif' : ''} · ${vertexLabel(s.board, v)}` })),
            data: [player],
          },
        },
      };
      return;
    }
    case 'diplomat': {
      const e = action.edge!;
      const owner = s.roads[e];
      assert(owner !== undefined && isOpenRoad(s, e), 'Choisis une route ouverte (un bout sans route ni bâtiment de son propriétaire).');
      use();
      delete s.roads[e];
      log(s, now, `${name(s, player)} fait retirer une route de ${name(s, owner)}.`, { player });
      updateLongestRoad(ctx);
      if (owner === player && canPlaceFreeRoad(s, player)) s.pending = { kind: 'roadBuilding', remaining: 1 };
      return;
    }
    case 'intrigue': {
      const v = action.vertex!;
      const k = c.knights[v];
      assert(k && k.owner !== player && s.board.vertices[v].edges.some((e) => s.roads[e] === player), 'Choisis un chevalier adverse posé sur une de tes routes.');
      use();
      delete c.knights[v];
      log(s, now, `${name(s, player)} chasse un chevalier de ${name(s, k.owner)}.`, { player });
      relocate(ctx, v, k);
      updateLongestRoad(ctx);
      return;
    }
    case 'saboteur': {
      use();
      const requests: Record<number, CkRequest> = {};
      for (const o of others) {
        const n = Math.floor(resTotal(s.players[o].resources) / 2);
        if (publicPoints(s, o) >= mine && n > 0) requests[o] = { type: 'cards', count: n, kinds: [...CARDS], to: null, reason: `Saboteur : défausse ${n} carte${n > 1 ? 's' : ''}.` };
      }
      if (Object.keys(requests).length) s.pending = { kind: 'respond', requests };
      return;
    }
    case 'spy': {
      const t = action.player!;
      assert(others.includes(t) && c.progress[t].length > 0, 'Choisis un adversaire qui a des cartes progrès.');
      use();
      s.pending = { kind: 'pick', card: 'spy', target: t };
      return;
    }
    case 'warlord':
      use();
      for (const [, k] of knightsOf(c, player))
        if (!k.active) {
          k.active = true;
          k.activatedOn = s.turnNumber;
        }
      return;
    case 'wedding': {
      use();
      const requests: Record<number, CkRequest> = {};
      for (const o of others)
        if (publicPoints(s, o) > mine && resTotal(s.players[o].resources) > 0)
          requests[o] = { type: 'cards', count: 2, kinds: [...CARDS], to: player, reason: `Mariage : offre 2 cartes de ton choix à ${name(s, player)}.` };
      if (Object.keys(requests).length) s.pending = { kind: 'respond', requests };
      return;
    }
    case 'printer':
    case 'constitution':
      throw new Error('Carte révélée à la pioche.');
  }
}

/** Route ouverte : à un bout au moins, ni route ni bâtiment de son propriétaire. */
export function isOpenRoad(s: Pick<GameState, 'board' | 'buildings' | 'roads'>, e: number): boolean {
  const owner = s.roads[e];
  const edge = s.board.edges[e];
  return [edge.a, edge.b].some((v) => s.buildings[v]?.owner !== owner && !s.board.vertices[v].edges.some((x) => x !== e && s.roads[x] === owner));
}

export function ckEndTurn(s: GameState) {
  if (s.ck) s.ck.turn = {};
}

/** Jeu automatique (délai dépassé) : réponses au hasard. */
export function ckAutoRespond(s: GameState, rng: Rng): { player: number; action: Action }[] {
  const p = s.pending;
  const out: { player: number; action: Action }[] = [];
  if (p?.kind === 'respond') {
    for (const [who, req] of Object.entries(p.requests)) {
      const pl = Number(who);
      if (req.type === 'option') out.push({ player: pl, action: { type: 'respond', option: req.options.length ? rng.pick(req.options).id : undefined } });
      else {
        const src = req.take ? s.bank : s.players[pl].resources;
        const pool = req.kinds.flatMap((k) => Array<Card>(src[k] ?? 0).fill(k));
        rng.shuffle(pool);
        const cards: Partial<ResMap> = {};
        for (const k of pool.slice(0, req.count)) cards[k] = (cards[k] ?? 0) + 1;
        out.push({ player: pl, action: { type: 'respond', cards } });
      }
    }
  } else if (p?.kind === 'pick') {
    if (p.card === 'spy') out.push({ player: s.current, action: { type: 'pickFrom', progress: 0 } });
    else {
      const pool = CARDS.flatMap((k) => Array<Card>(s.players[p.target].resources[k] ?? 0).fill(k));
      rng.shuffle(pool);
      const cards: Partial<ResMap> = {};
      for (const k of pool.slice(0, 2)) cards[k] = (cards[k] ?? 0) + 1;
      out.push({ player: s.current, action: { type: 'pickFrom', cards } });
    }
  } else if (p?.kind === 'placeKnight') out.push({ player: s.current, action: { type: 'placeKnight', vertex: null } });
  return out;
}

