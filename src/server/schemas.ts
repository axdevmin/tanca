import { z } from 'zod';
import { ownWorld, SCENARIOS } from '../shared/scenarios';
import { seasonNow, SEASONS } from '../shared/seasons';
import { PLAYER_COLORS, type Action, type ScenarioId } from '../shared/types';

const res = z.enum(['wood', 'brick', 'sheep', 'wheat', 'ore']);
const qty = z.number().int().min(0).max(19);
const card = z.enum(['wood', 'brick', 'sheep', 'wheat', 'ore', 'paper', 'cloth', 'coin']);
const resMap = z
  .object({ wood: qty, brick: qty, sheep: qty, wheat: qty, ore: qty, paper: qty, cloth: qty, coin: qty })
  .partial()
  .strict();
const track = z.enum(['science', 'trade', 'politics']);
const progressCard = z.enum([
  'alchemist', 'inventor', 'crane', 'engineer', 'irrigation', 'medicine', 'mining', 'printer', 'roadBuilding', 'smith',
  'commercialHarbor', 'masterMerchant', 'merchant', 'merchantFleet', 'resourceMonopoly', 'tradeMonopoly',
  'bishop', 'constitution', 'deserter', 'diplomat', 'intrigue', 'saboteur', 'spy', 'warlord', 'wedding',
]);
const die = z.number().int().min(1).max(6);
const id = z.number().int().min(0).max(1000);

const actionUnion = z.discriminatedUnion('type', [
  z.object({ type: z.literal('roll') }),
  z.object({ type: z.literal('placeSettlement'), vertex: id }),
  z.object({ type: z.literal('placeRoad'), edge: id }),
  z.object({ type: z.literal('buildCity'), vertex: id }),
  z.object({ type: z.literal('buyDev') }),
  z.object({
    type: z.literal('playDev'),
    card: z.enum(['knight', 'roadBuilding', 'yearOfPlenty', 'monopoly']),
    resources: z.array(res).max(2).optional(),
    resource: res.optional(),
  }),
  z.object({ type: z.literal('moveRobber'), tile: id, victim: id.nullable().optional() }),
  z.object({ type: z.literal('discard'), resources: resMap }),
  z.object({ type: z.literal('bankTrade'), give: card, get: card, count: z.number().int().min(1).max(10).optional() }),
  z.object({ type: z.literal('offerTrade'), give: resMap, get: resMap, auto: z.boolean().optional() }),
  z.object({ type: z.literal('respondTrade'), accept: z.boolean() }),
  z.object({ type: z.literal('confirmTrade'), with: id }),
  z.object({ type: z.literal('cancelTrade') }),
  z.object({ type: z.literal('placeShip'), edge: id }),
  z.object({ type: z.literal('moveShip'), from: id, to: id }),
  z.object({ type: z.literal('pickGold'), resources: resMap }),
  z.object({ type: z.literal('buildShip'), vertex: id }),
  z.object({ type: z.literal('flyShip'), ship: id, to: id }),
  z.object({ type: z.literal('layTrack'), from: id, to: id }),
  z.object({ type: z.literal('buildPlant'), vertex: id, kind: z.enum(['coal', 'clean']) }),
  z.object({ type: z.literal('cleanPlant'), vertex: id }),
  z.object({ type: z.literal('spendPower'), resource: res }),
  z.object({ type: z.literal('moveConvoy'), to: id }),
  z.object({ type: z.literal('loadConvoy'), resources: resMap }),
  z.object({ type: z.literal('feedConvoy') }),
  z.object({ type: z.literal('upgrade'), kind: z.enum(['engine', 'shield']) }),
  z.object({ type: z.literal('buildWall'), vertex: id }),
  z.object({ type: z.literal('improve'), track }),
  z.object({ type: z.literal('recruitKnight'), vertex: id }),
  z.object({ type: z.literal('activateKnight'), vertex: id }),
  z.object({ type: z.literal('promoteKnight'), vertex: id }),
  z.object({ type: z.literal('moveKnight'), from: id, to: id }),
  z.object({ type: z.literal('chaseRobber'), vertex: id }),
  z.object({ type: z.literal('respond'), cards: resMap.optional(), option: id.optional() }),
  z.object({ type: z.literal('pickFrom'), cards: resMap.optional(), progress: z.number().int().min(0).max(10).optional() }),
  z.object({ type: z.literal('placeKnight'), vertex: id.nullable() }),
  z.object({
    type: z.literal('playProgress'),
    card: progressCard,
    dice: z.tuple([die, die]).optional(),
    tiles: z.array(id).max(2).optional(),
    vertex: id.optional(),
    vertices: z.array(id).max(2).optional(),
    edge: id.optional(),
    player: id.optional(),
    kind: card.optional(),
    gives: z.record(z.string().regex(/^[0-5]$/), res).optional(),
  }),
  z.object({ type: z.literal('endTurn') }),
]);
export const actionSchema: z.ZodType<Action> = actionUnion;
// Garde-fou : toute action du moteur doit être acceptée par le serveur.
type Missing = Exclude<Action['type'], z.infer<typeof actionUnion>['type']>;
export const allActionsCovered: [Missing] extends [never] ? true : Missing = true;

const seatKind = z.enum(['human', 'easy', 'medium', 'hard']);
const color = z.number().int().min(0).max(PLAYER_COLORS.length - 1);
const roomName = z.string().trim().min(1).max(40);
const playerName = z.string().trim().min(1).max(20);
const roomPassword = z.string().min(3).max(100);
/** Absent : inchangé ; null : le salon devient ouvert. */
const newPassword = roomPassword.nullable().optional();
/** Durée d'un tour : 30 s à 10 min en direct, 1 h à 72 h en différé. */
const turnSeconds = z.number().int().min(30).max(72 * 3600);

const settings = {
  name: roomName,
  mode: z.enum(['live', 'async']),
  turnSeconds,
  board: z.enum(['random', 'classic', 'small']),
  dice: z.enum(['dice', 'deck']).default('dice'),
  scenario: z.enum(Object.keys(SCENARIOS) as [ScenarioId, ...ScenarioId[]]).nullable().default(null),
  ck: z.boolean().default(false),
  gentle: z.boolean().default(false),
  // Un onglet ouvert avant les saisons peut encore envoyer une ancienne météo.
  season: z.preprocess((s) => (typeof s === 'string' ? seasonNow(s) : s), z.enum([...SEASONS, 'random']).default('random')),
  vp: z.number().int().min(5).max(20),
};

interface Combo {
  kinds: string[];
  colors: number[];
  mode: 'live' | 'async';
  turnSeconds: number;
  dice: 'dice' | 'deck';
  scenario: ScenarioId | null;
  ck: boolean;
  board: 'random' | 'classic' | 'small';
}
/** Réglages incompatibles entre eux ; null si tout va bien. */
function comboError(r: Combo): string | null {
  if (!r.kinds.includes('human')) return 'Il faut au moins un joueur humain.';
  if (new Set(r.colors).size !== r.colors.length) return 'Deux sièges ont la même couleur.';
  if (r.scenario && r.kinds.length > 4) return `${ownWorld(r.scenario) ? SCENARIOS[r.scenario].name : 'L’Archipel'} se joue à 4 au plus.`;
  if (r.ck && (r.kinds.length > 4 || r.scenario || r.dice !== 'dice')) return 'Cités et Remparts se joue à 4 au plus, aux dés, sans Archipel.';
  if (r.board === 'small' && (r.kinds.length > 4 || r.scenario || r.ck)) return 'La Partie éclair se joue à 4 au plus, en mode Classique.';
  if (r.mode === 'live' ? r.turnSeconds > 600 : r.turnSeconds < 3600) return 'Durée de tour incohérente avec le mode.';
  return null;
}

export const createRoomSchema = z
  .object({
    ...settings,
    /** Absent : salon ouvert à tous ceux qui ont accès au site. */
    password: roomPassword.optional(),
    /** Un élément par siège : sa couleur, et humain ou niveau de bot. Un onglet ouvert avant le choix des couleurs n'envoie que le second. */
    seats: z
      .array(z.union([seatKind, z.object({ color, kind: seatKind })]))
      .min(2)
      .max(6)
      .transform((l) => l.map((s, i) => (typeof s === 'string' ? { color: i, kind: s } : s))),
    /** Celui qui crée la partie s'y assoit aussitôt. */
    me: z.object({ name: playerName, color }).optional(),
  })
  .superRefine((r, ctx) => {
    const message = comboError({ ...r, kinds: r.seats.map((s) => s.kind), colors: r.seats.map((s) => s.color) });
    if (message) ctx.addIssue({ code: 'custom', message });
    if (r.me && !r.seats.some((s) => s.color === r.me!.color && s.kind === 'human')) ctx.addIssue({ code: 'custom', message: 'Ta couleur n’est pas à cette table.' });
  });

/** Avant le départ, tout se règle ; `from` est l'ancien numéro du siège, null pour un nouveau. */
export const editWaitingSchema = z
  .object({
    ...settings,
    newPassword,
    seats: z
      .array(z.object({ from: color.nullable(), color: color.optional(), kind: seatKind }))
      .min(2)
      .max(6)
      .transform((l) => l.map((s, i) => ({ ...s, color: s.color ?? i }))),
  })
  .superRefine((r, ctx) => {
    const message = comboError({ ...r, kinds: r.seats.map((x) => x.kind), colors: r.seats.map((x) => x.color) });
    if (message) ctx.addIssue({ code: 'custom', message });
    const from = r.seats.flatMap((x) => (x.from === null ? [] : [x.from]));
    if (new Set(from).size !== from.length) ctx.addIssue({ code: 'custom', message: 'Siège en double.' });
  });

/** Partie lancée : seuls le nom, le mot de passe et le temps par tour changent. */
export const editPlayingSchema = z.object({ name: roomName, newPassword, turnSeconds });

export const claimSchema = z.object({ name: playerName });
export const passwordSchema = z.object({ password: z.string().min(1).max(200) });

export const pushSubSchema = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(8).max(100) }),
});
export const pushEndpointSchema = z.object({ endpoint: z.string().max(1000) });
