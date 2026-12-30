// « Rejouer » : la même table et les mêmes réglages, dans un nouveau salon.
// Les bots reviennent d'office ; chaque joueur, lui, reprend sa place quand il le décide.

import { isSolo } from '../shared/table';
import { PLAYER_COLORS } from '../shared/types';
import type { RoomRow, SeatRow, Store } from './db';
import { sha256 } from './security';

const NAME_MAX = 40;

/** « Jeudi » devient « Jeudi (2) », puis « Jeudi (3) ». */
export function rematchName(name: string): string {
  const m = name.match(/^(.+) \((\d{1,3})\)$/);
  const tail = ` (${m ? Number(m[2]) + 1 : 2})`;
  const base = [...(m ? m[1] : name)];
  while (base.join('').length + tail.length > NAME_MAX) base.pop();
  return base.join('').trimEnd() + tail;
}

/** La partie qui suit celle-ci, si elle a été lancée et n'a pas été supprimée. */
export const rematchOf = (store: Store, room: RoomRow): RoomRow | undefined => (room.next_id ? store.getRoom(room.next_id) : undefined);

export function openRematch(store: Store, old: RoomRow, id: string, ownerHash: string, now: number): RoomRow {
  const seats = store.seats(old.id);
  store.createRoom(
    { ...old, id, name: isSolo(seats) ? old.name : rematchName(old.name), owner_hash: ownerHash, created_at: now },
    PLAYER_COLORS,
    seats.map((s) => (s.bot ? { level: s.bot, name: s.name! } : null)),
    seats.map((s) => s.idx),
  );
  store.setNext(old.id, id);
  return store.getRoom(id)!;
}

/**
 * Rassied un joueur de l'ancienne partie, à la même place si elle est libre.
 * Son jeton est toujours le même pour un salon donné : un second appui, ou un autre appareil, retrouve le siège.
 * Null : partie déjà commencée, ou quelqu'un porte ce nom. Il entre alors sans siège.
 */
export function joinRematch(store: Store, next: RoomRow, was: SeatRow, token: string): number | null {
  const hash = sha256(token);
  const already = store.seatByToken(next.id, hash);
  if (already) return already.idx;
  if (next.status !== 'waiting') return null;
  const seats = store.seats(next.id);
  const name = was.name!;
  if (seats.some((s) => !s.bot && s.name?.toLowerCase() === name.toLowerCase())) return null;
  const free = seats.filter((s) => !s.token_hash).sort((a, b) => Number(b.idx === was.idx) - Number(a.idx === was.idx));
  return free.length && store.claimSeat(next.id, free[0].idx, name, hash) ? free[0].idx : null;
}
