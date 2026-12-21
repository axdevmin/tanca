import type { RoomSummary } from '../shared/api';

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export async function api<T>(method: string, url: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError((data as { error?: string }).error ?? `Erreur ${res.status}`, res.status);
  return data as T;
}

// ───── Accès mémorisés sur cet appareil ─────

export interface SeatCred {
  seat: number;
  token: string;
  name: string;
}

const SEATS = 'tanca.seats';
const ACCESS = 'tanca.access';

function read<T>(key: string): Record<string, T> {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '{}');
  } catch {
    return {};
  }
}

export const creds = {
  seat(roomId: string): SeatCred | undefined {
    return read<SeatCred>(SEATS)[roomId];
  },
  setSeat(roomId: string, c: SeatCred) {
    const all = read<SeatCred>(SEATS);
    all[roomId] = c;
    localStorage.setItem(SEATS, JSON.stringify(all));
  },
  dropSeat(roomId: string) {
    const all = read<SeatCred>(SEATS);
    delete all[roomId];
    localStorage.setItem(SEATS, JSON.stringify(all));
  },
  allSeats(): Record<string, SeatCred> {
    return read<SeatCred>(SEATS);
  },
  access(roomId: string): string | undefined {
    return read<string>(ACCESS)[roomId];
  },
  setAccess(roomId: string, a: string) {
    const all = read<string>(ACCESS);
    all[roomId] = a;
    localStorage.setItem(ACCESS, JSON.stringify(all));
  },
  dropAccess(roomId: string) {
    const all = read<string>(ACCESS);
    delete all[roomId];
    localStorage.setItem(ACCESS, JSON.stringify(all));
  },
};

/** Jeton du créateur : l'appareil qui a créé un salon l'administre sans mot de passe. */
const OWNER = 'tanca.owner';
export const owners = {
  has: (roomId: string) => !!read<string>(OWNER)[roomId],
  set(roomId: string, token: string) {
    localStorage.setItem(OWNER, JSON.stringify({ ...read<string>(OWNER), [roomId]: token }));
  },
  drop(roomId: string) {
    const { [roomId]: _, ...rest } = read<string>(OWNER);
    localStorage.setItem(OWNER, JSON.stringify(rest));
  },
  headers(roomId: string): Record<string, string> {
    const t = read<string>(OWNER)[roomId];
    return t ? { 'x-room-owner': t } : {};
  },
};

export function roomHeaders(roomId: string): Record<string, string> {
  const h: Record<string, string> = {};
  const s = creds.seat(roomId);
  const a = creds.access(roomId);
  if (s) h['x-seat-token'] = s.token;
  if (a) h['x-room-access'] = a;
  return h;
}

export const listRooms = () => api<RoomSummary[]>('GET', '/api/rooms');

// ───── Navigation minimale (history API) ─────

export function navigate(to: string) {
  history.pushState(null, '', to);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

// ───── Temps ─────

export function ago(ts: number | null | undefined, now = Date.now()): string {
  if (!ts) return 'jamais';
  const m = Math.round((now - ts) / 60000);
  if (m < 1) return "à l'instant";
  if (m < 60) return `il y a ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `il y a ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? 'hier' : `il y a ${d} jours`;
}

/** « 1 min 30 par tour » ou « un tour toutes les 24 h ». */
export function turnLabel(r: { mode: 'live' | 'async'; turnSeconds: number }): string {
  if (r.mode === 'async') return `un tour toutes les ${Math.round(r.turnSeconds / 3600)} h`;
  const m = Math.floor(r.turnSeconds / 60);
  const sec = r.turnSeconds % 60;
  return `${m ? `${m} min` : ''}${sec ? ` ${sec} s` : ''} par tour`.trim();
}

export function remaining(ms: number, live = false): string {
  if (live) {
    const t = Math.max(0, Math.ceil(ms / 1000));
    return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
  }
  if (ms <= 0) return '0 min';
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  if (h >= 1) return `${h} h ${String(m).padStart(2, '0')}`;
  return `${m} min`;
}
