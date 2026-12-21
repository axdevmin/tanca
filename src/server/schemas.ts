import { z } from 'zod';
import type { Action } from '../shared/types';

const res = z.enum(['wood', 'brick', 'sheep', 'wheat', 'ore']);
const qty = z.number().int().min(0).max(19);
const resMap = z
  .object({ wood: qty, brick: qty, sheep: qty, wheat: qty, ore: qty })
  .partial()
  .strict();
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
  z.object({ type: z.literal('bankTrade'), give: res, get: res, count: z.number().int().min(1).max(10).optional() }),
  z.object({ type: z.literal('offerTrade'), give: resMap, get: resMap, auto: z.boolean().optional() }),
  z.object({ type: z.literal('respondTrade'), accept: z.boolean() }),
  z.object({ type: z.literal('confirmTrade'), with: id }),
  z.object({ type: z.literal('cancelTrade') }),
  z.object({ type: z.literal('placeShip'), edge: id }),
  z.object({ type: z.literal('moveShip'), from: id, to: id }),
  z.object({ type: z.literal('pickGold'), resources: resMap }),
  z.object({ type: z.literal('endTurn') }),
]);
export const actionSchema: z.ZodType<Action> = actionUnion;
// Garde-fou : toute action du moteur doit être acceptée par le serveur.
type Missing = Exclude<Action['type'], z.infer<typeof actionUnion>['type']>;
export const allActionsCovered: [Missing] extends [never] ? true : Missing = true;

export const createRoomSchema = z
  .object({
    name: z.string().trim().min(1).max(40),
    password: z.string().min(3).max(100),
    /** Un élément par siège : humain ou niveau de bot. */
    seats: z.array(z.enum(['human', 'easy', 'medium', 'hard'])).min(2).max(6),
    mode: z.enum(['live', 'async']),
    /** Durée d'un tour : 30 s à 10 min en direct, 1 h à 72 h en différé. */
    turnSeconds: z.number().int().min(30).max(72 * 3600),
    board: z.enum(['random', 'classic']),
    dice: z.enum(['dice', 'deck']).default('dice'),
    scenario: z.enum(['shores', 'fourIslands', 'unknown']).nullable().default(null),
    vp: z.number().int().min(5).max(20),
  })
  .refine((r) => r.seats.includes('human'), { message: 'Il faut au moins un joueur humain.' })
  .refine((r) => !r.scenario || r.seats.length <= 4, { message: "L'Archipel se joue à 4 au plus." })
  .refine((r) => (r.mode === 'live' ? r.turnSeconds <= 600 : r.turnSeconds >= 3600), { message: 'Durée de tour incohérente avec le mode.' });

export const claimSchema = z.object({ name: z.string().trim().min(1).max(20) });
export const passwordSchema = z.object({ password: z.string().min(1).max(200) });
