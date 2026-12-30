// Qui s'assoit autour de la table : sa couleur, ses joueurs, ses bots.

import type { BotLevel } from './bots';

export type SeatKind = 'human' | BotLevel;
/** Une place à créer ; sa couleur est aussi son numéro de siège. */
export interface Place {
  color: number;
  kind: SeatKind;
}

/** Un prénom par couleur : on retrouve le même bot d'une partie à l'autre. */
export const BOT_NAMES = ['Ada', 'Basile', 'Capucine', 'Dorian', 'Élise', 'Félix'];

/** Une seule personne à table : personne n'attend personne, donc ni chrono, ni notification. */
export const isSolo = (seats: readonly { bot: unknown }[]) => seats.filter((s) => !s.bot).length === 1;

/** La table du créateur, à la couleur `me` : les autres joueurs, puis les bots, prennent les couleurs qui restent, dans l'ordre. */
export function placesFor(me: number, others: number, bots: readonly BotLevel[]): Place[] {
  const free = BOT_NAMES.map((_, i) => i).filter((i) => i !== me);
  const rest: SeatKind[] = [...Array<SeatKind>(others).fill('human'), ...bots];
  return [{ color: me, kind: 'human' as const }, ...rest.slice(0, free.length).map((kind, i) => ({ color: free[i], kind }))];
}

/** Le prénom de chaque bot, d'après sa couleur ; si un joueur le porte déjà, le bot en prend un autre. */
export function botNames(colors: readonly number[], players: readonly string[]): string[] {
  const same = (a: string, b: string) => a.toLowerCase() === b.trim().toLowerCase();
  const usual = colors.map((c) => (players.some((p) => same(BOT_NAMES[c], p)) ? null : BOT_NAMES[c]));
  const spare = BOT_NAMES.filter((n) => !usual.includes(n) && !players.some((p) => same(n, p)));
  return usual.map((n) => n ?? spare.shift()!);
}

/** Réduit la table à `max` places sans déranger l'ordre : les places libres partent d'abord, puis les bots, et les joueurs assis en dernier. */
export function trimSeats<T extends { kind: SeatKind; player?: string }>(seats: T[], max: number): T[] {
  const rank = (s: T) => (s.player && s.kind === 'human' ? 0 : s.kind === 'human' ? 2 : 1);
  const kept = new Set([...seats].sort((a, b) => rank(a) - rank(b)).slice(0, max));
  return seats.filter((s) => kept.has(s));
}
