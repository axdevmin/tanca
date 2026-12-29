// « Rejouer » : la même table, les mêmes réglages, une nouvelle partie.

import type { RoomSummary } from '../shared/api';
import { api, creds, navigate, owners, roomHeaders } from './api';
import { followPush } from './pwa';

/** Où en est la suite d'une partie terminée, pour ce joueur. */
export type Rematch = 'none' | 'invited' | 'seated' | 'missed';

export function rematchState(room: RoomSummary): Rematch {
  if (!room.next) return 'none';
  if (creds.seat(room.next.id)) return 'seated';
  return room.next.status === 'waiting' ? 'invited' : 'missed';
}

export const REMATCH_LABEL: Record<Rematch, string> = { none: 'Rejouer', invited: 'Reprendre ma place', seated: 'Aller à la nouvelle partie', missed: 'Voir la nouvelle partie' };

/** Plus court, pour la barre du bas. */
export const REMATCH_SHORT: Record<Rematch, string> = { none: 'Rejouer', invited: 'Rejouer', seated: 'Nouvelle partie', missed: 'Nouvelle partie' };

/** Lance la partie suivante, ou rejoint celle qu'un autre a lancée, et l'ouvre. */
export async function replay(room: RoomSummary) {
  if (room.next && creds.seat(room.next.id)) return navigate(`/r/${room.next.id}`);
  const r = await api<{ id: string; access: string; owner?: string; seat?: number; token?: string; name?: string }>('POST', `/api/rooms/${room.id}/rematch`, {}, roomHeaders(room.id));
  creds.setAccess(r.id, r.access);
  if (r.owner) owners.set(r.id, r.owner);
  if (r.token) creds.setSeat(r.id, { seat: r.seat!, token: r.token, name: r.name! });
  followPush(room.id, r.id);
  navigate(`/r/${r.id}`);
}

/** Invitations écartées sur cet appareil. */
const PASSED = 'tanca.sansmoi';
const passed = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(PASSED) ?? '[]');
  } catch {
    return [];
  }
};
export const declineRematch = (nextId: string) => localStorage.setItem(PASSED, JSON.stringify([...passed().slice(-30), nextId]));

/** Parties terminées que quelqu'un veut rejouer avec toi. */
export function rematchInvites(rooms: RoomSummary[]): RoomSummary[] {
  const no = passed();
  return rooms.filter((r) => creds.seat(r.id) && rematchState(r) === 'invited' && !no.includes(r.next!.id));
}

/** « Lou », « Lou et Sacha », « Lou, Sacha et Noa ». */
export const listNames = (n: string[]) => (n.length > 1 ? `${n.slice(0, -1).join(', ')} et ${n[n.length - 1]}` : (n[0] ?? ''));
