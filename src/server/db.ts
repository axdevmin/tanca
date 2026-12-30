import type { SeasonChoice } from '../shared/seasons';
import type { ScenarioId } from '../shared/types';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { GameState } from '../shared/types';

export interface RoomRow {
  id: string;
  name: string;
  /** Vide : salon ouvert, sans mot de passe. */
  password_hash: string;
  /** Jeton de l'appareil qui a créé le salon ; null pour les anciens salons. */
  owner_hash: string | null;
  seats_count: number;
  turn_hours: number;
  /** « live » : partie en direct, tours courts ; « async » : un tour par jour. */
  mode: 'live' | 'async';
  turn_seconds: number;
  board: 'random' | 'classic' | 'small';
  vp: number;
  dice: 'dice' | 'deck';
  scenario: ScenarioId | null;
  /** Cités et Remparts (0 ou 1). */
  ck: number;
  /** Brume clémente (0 ou 1). */
  gentle: number;
  /** Saison demandée. */
  season: SeasonChoice;
  status: 'waiting' | 'playing' | 'ended';
  state: string | null;
  /** Échéance pour laquelle le rappel est déjà parti. */
  reminded_for: number | null;
  /** « Rejouer » : le salon de la partie suivante. */
  next_id: string | null;
  created_at: number;
  updated_at: number;
}

export interface SeatRow {
  room_id: string;
  idx: number;
  name: string | null;
  color: string;
  token_hash: string | null;
  claimed_at: number | null;
  last_seen: number | null;
  bot: 'easy' | 'medium' | 'hard' | null;
}

export interface PushSub {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export interface MessageRow {
  id: number;
  room_id: string;
  seat: number | null;
  author: string;
  text: string;
  at: number;
}

export class Store {
  db: DatabaseSync;

  constructor(dataDir: string) {
    mkdirSync(dataDir, { recursive: true });
    this.db = new DatabaseSync(path.join(dataDir, 'tanca.sqlite'));
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS rooms (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        seats_count INTEGER NOT NULL,
        turn_hours INTEGER NOT NULL,
        status TEXT NOT NULL,
        state TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS seats (
        room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
        idx INTEGER NOT NULL,
        name TEXT,
        color TEXT NOT NULL,
        token_hash TEXT,
        claimed_at INTEGER,
        last_seen INTEGER,
        PRIMARY KEY (room_id, idx)
      );
      CREATE TABLE IF NOT EXISTS messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
        seat INTEGER,
        author TEXT NOT NULL,
        text TEXT NOT NULL,
        at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS messages_room ON messages(room_id, id);
    `);
    this.migrate();
  }

  /** Migrations successives, repérées par user_version. */
  private migrate() {
    const version = (this.db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
    if (version < 2) {
      const cols = (t: string) => (this.db.prepare(`PRAGMA table_info(${t})`).all() as { name: string }[]).map((c) => c.name);
      const rooms = cols('rooms');
      if (!rooms.includes('mode')) this.db.exec(`ALTER TABLE rooms ADD COLUMN mode TEXT NOT NULL DEFAULT 'async'`);
      if (!rooms.includes('turn_seconds')) {
        this.db.exec(`ALTER TABLE rooms ADD COLUMN turn_seconds INTEGER NOT NULL DEFAULT 0`);
        this.db.exec(`UPDATE rooms SET turn_seconds = turn_hours * 3600`);
      }
      if (!rooms.includes('board')) this.db.exec(`ALTER TABLE rooms ADD COLUMN board TEXT NOT NULL DEFAULT 'random'`);
      if (!rooms.includes('vp')) this.db.exec(`ALTER TABLE rooms ADD COLUMN vp INTEGER NOT NULL DEFAULT 10`);
      if (!cols('seats').includes('bot')) this.db.exec(`ALTER TABLE seats ADD COLUMN bot TEXT`);
      this.db.exec('PRAGMA user_version = 2');
    }
    if (version < 3) {
      const rooms = (this.db.prepare('PRAGMA table_info(rooms)').all() as { name: string }[]).map((c) => c.name);
      if (!rooms.includes('dice')) this.db.exec(`ALTER TABLE rooms ADD COLUMN dice TEXT NOT NULL DEFAULT 'dice'`);
      this.db.exec('PRAGMA user_version = 3');
    }
    if (version < 4) {
      const rooms = (this.db.prepare('PRAGMA table_info(rooms)').all() as { name: string }[]).map((c) => c.name);
      if (!rooms.includes('scenario')) this.db.exec(`ALTER TABLE rooms ADD COLUMN scenario TEXT`);
      this.db.exec('PRAGMA user_version = 4');
    }
    if (version < 5) {
      // Abonnements aux notifications push : un appareil par siège (ou plusieurs).
      this.db.exec(`
        CREATE TABLE IF NOT EXISTS push_subs (
          room_id TEXT NOT NULL,
          seat INTEGER NOT NULL,
          endpoint TEXT NOT NULL,
          p256dh TEXT NOT NULL,
          auth TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          PRIMARY KEY (endpoint, room_id),
          FOREIGN KEY (room_id, seat) REFERENCES seats(room_id, idx) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS push_subs_seat ON push_subs(room_id, seat);
      `);
      this.db.exec('PRAGMA user_version = 5');
    }
    if (version < 6) {
      const rooms = (this.db.prepare('PRAGMA table_info(rooms)').all() as { name: string }[]).map((c) => c.name);
      if (!rooms.includes('ck')) this.db.exec(`ALTER TABLE rooms ADD COLUMN ck INTEGER NOT NULL DEFAULT 0`);
      this.db.exec('PRAGMA user_version = 6');
    }
    if (version < 7) {
      const rooms = (this.db.prepare('PRAGMA table_info(rooms)').all() as { name: string }[]).map((c) => c.name);
      if (!rooms.includes('owner_hash')) this.db.exec(`ALTER TABLE rooms ADD COLUMN owner_hash TEXT`);
      this.db.exec('PRAGMA user_version = 7');
    }
    if (version < 8) {
      const rooms = (this.db.prepare('PRAGMA table_info(rooms)').all() as { name: string }[]).map((c) => c.name);
      if (!rooms.includes('reminded_for')) this.db.exec(`ALTER TABLE rooms ADD COLUMN reminded_for INTEGER`);
      this.db.exec('PRAGMA user_version = 8');
    }
    if (version < 9) {
      const rooms = (this.db.prepare('PRAGMA table_info(rooms)').all() as { name: string }[]).map((c) => c.name);
      if (!rooms.includes('gentle')) this.db.exec(`ALTER TABLE rooms ADD COLUMN gentle INTEGER NOT NULL DEFAULT 0`);
      this.db.exec('PRAGMA user_version = 9');
    }
    if (version < 10) {
      const rooms = (this.db.prepare('PRAGMA table_info(rooms)').all() as { name: string }[]).map((c) => c.name);
      if (!rooms.includes('next_id')) this.db.exec(`ALTER TABLE rooms ADD COLUMN next_id TEXT`);
      this.db.exec('CREATE INDEX IF NOT EXISTS rooms_next ON rooms(next_id)');
      this.db.exec('PRAGMA user_version = 10');
    }
    if (version < 11) {
      const rooms = (this.db.prepare('PRAGMA table_info(rooms)').all() as { name: string }[]).map((c) => c.name);
      if (!rooms.includes('season')) this.db.exec(`ALTER TABLE rooms ADD COLUMN season TEXT NOT NULL DEFAULT 'random'`);
      this.db.exec('PRAGMA user_version = 11');
    }
    if (version < 12) {
      // Six météos deviennent quatre saisons ; les parties en cours sont traduites à l'affichage.
      this.db.exec(`UPDATE rooms SET season = 'summer' WHERE season = 'tropics'; UPDATE rooms SET season = 'spring' WHERE season = 'rain'; PRAGMA user_version = 12`);
    }
  }

  addPush(roomId: string, seat: number, sub: PushSub) {
    this.db
      .prepare(
        `INSERT INTO push_subs (room_id, seat, endpoint, p256dh, auth, created_at) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(endpoint, room_id) DO UPDATE SET seat = excluded.seat, p256dh = excluded.p256dh, auth = excluded.auth`,
      )
      .run(roomId, seat, sub.endpoint, sub.keys.p256dh, sub.keys.auth, Date.now());
  }

  pushSubs(roomId: string, seat: number): PushSub[] {
    const rows = this.db.prepare(`SELECT endpoint, p256dh, auth FROM push_subs WHERE room_id = ? AND seat = ?`).all(roomId, seat) as {
      endpoint: string;
      p256dh: string;
      auth: string;
    }[];
    return rows.map((r) => ({ endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } }));
  }

  removePush(endpoint: string, roomId?: string) {
    if (roomId) this.db.prepare(`DELETE FROM push_subs WHERE endpoint = ? AND room_id = ?`).run(endpoint, roomId);
    else this.db.prepare(`DELETE FROM push_subs WHERE endpoint = ?`).run(endpoint);
  }

  removeSeatPush(roomId: string, seat: number) {
    this.db.prepare(`DELETE FROM push_subs WHERE room_id = ? AND seat = ?`).run(roomId, seat);
  }

  /** `at` : numéro de chaque siège, qui est aussi sa couleur ; à la suite par défaut. */
  createRoom(r: Omit<RoomRow, 'state' | 'status' | 'updated_at' | 'reminded_for' | 'next_id'>, colors: string[], bots: ({ level: SeatRow['bot']; name: string } | null)[], at: number[] = bots.map((_, i) => i)) {
    this.db
      .prepare(
        `INSERT INTO rooms (id, name, password_hash, owner_hash, seats_count, turn_hours, mode, turn_seconds, board, vp, dice, scenario, ck, gentle, season, status, state, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'waiting', NULL, ?, ?)`,
      )
      .run(r.id, r.name, r.password_hash, r.owner_hash, r.seats_count, r.turn_hours, r.mode, r.turn_seconds, r.board, r.vp, r.dice, r.scenario, r.ck, r.gentle, r.season, r.created_at, r.created_at);
    const ins = this.db.prepare(`INSERT INTO seats (room_id, idx, color, name, token_hash, claimed_at, bot) VALUES (?, ?, ?, ?, ?, ?, ?)`);
    for (let i = 0; i < r.seats_count; i++) {
      const b = bots[i];
      // Un siège bot est « pris » d'office ; son jeton ne correspond à aucun jeton réel.
      ins.run(r.id, at[i], colors[at[i]], b ? b.name : null, b ? 'bot' : null, b ? r.created_at : null, b ? b.level : null);
    }
  }

  /** Les derniers actifs. Les solos sont comptés à part : ils bougent sans cesse et chasseraient les salons qui attendent des joueurs. */
  listRooms(max = 200): RoomRow[] {
    const alone = `(SELECT COUNT(*) FROM seats WHERE room_id = rooms.id AND bot IS NULL) = 1`;
    const pick = (where: string) => this.db.prepare(`SELECT * FROM rooms WHERE ${where} ORDER BY updated_at DESC LIMIT ?`).all(max) as unknown as RoomRow[];
    return [...pick(`NOT ${alone}`), ...pick(alone)].sort((a, b) => b.updated_at - a.updated_at);
  }

  playingRooms(): RoomRow[] {
    return this.db.prepare(`SELECT * FROM rooms WHERE status = 'playing'`).all() as unknown as RoomRow[];
  }

  getRoom(id: string): RoomRow | undefined {
    return this.db.prepare(`SELECT * FROM rooms WHERE id = ?`).get(id) as unknown as RoomRow | undefined;
  }

  updateRoom(id: string, r: Partial<Pick<RoomRow, 'name' | 'password_hash' | 'mode' | 'turn_seconds' | 'turn_hours' | 'board' | 'vp' | 'dice' | 'scenario' | 'ck' | 'gentle' | 'season' | 'seats_count'>>) {
    const keys = Object.keys(r) as (keyof typeof r)[];
    if (!keys.length) return;
    this.db.prepare(`UPDATE rooms SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`).run(...keys.map((k) => r[k] ?? null), Date.now(), id);
  }

  /**
   * Refait les sièges d'un salon en attente. Un joueur assis garde sa place si son siège reste humain.
   * Renvoie, pour chaque ancien siège, son nouveau numéro (absent s'il a été libéré).
   */
  replaceSeats(roomId: string, list: { from: number | null; color?: number; bot: { level: NonNullable<SeatRow['bot']>; name: string } | null }[], colors: string[]): Map<number, number> {
    const old = this.seats(roomId);
    const moved = new Map<number, number>();
    const subs = this.db.prepare(`SELECT * FROM push_subs WHERE room_id = ?`).all(roomId) as { seat: number; endpoint: string; p256dh: string; auth: string; created_at: number }[];
    this.db.exec('BEGIN');
    try {
      this.db.prepare(`DELETE FROM seats WHERE room_id = ?`).run(roomId);
      const ins = this.db.prepare(`INSERT INTO seats (room_id, idx, color, name, token_hash, claimed_at, last_seen, bot) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
      list.forEach((x, n) => {
        const i = x.color ?? n;
        const prev = old.find((o) => o.idx === x.from && !o.bot && o.token_hash);
        if (x.bot) ins.run(roomId, i, colors[i], x.bot.name, 'bot', Date.now(), null, x.bot.level);
        else if (prev) {
          ins.run(roomId, i, colors[i], prev.name, prev.token_hash, prev.claimed_at, prev.last_seen, null);
          moved.set(prev.idx, i);
        } else ins.run(roomId, i, colors[i], null, null, null, null, null);
      });
      // Effacer les sièges emporte leurs abonnements push : on les rend à ceux qui restent.
      const sub = this.db.prepare(`INSERT INTO push_subs (room_id, seat, endpoint, p256dh, auth, created_at) VALUES (?, ?, ?, ?, ?, ?)`);
      for (const x of subs) if (moved.has(x.seat)) sub.run(roomId, moved.get(x.seat)!, x.endpoint, x.p256dh, x.auth, x.created_at);
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
    return moved;
  }

  deleteRoom(id: string) {
    this.db.prepare(`DELETE FROM rooms WHERE id = ?`).run(id);
  }

  saveState(id: string, state: GameState, status: RoomRow['status']) {
    this.db.prepare(`UPDATE rooms SET state = ?, status = ?, updated_at = ? WHERE id = ?`).run(JSON.stringify(state), status, Date.now(), id);
  }

  setNext(id: string, next: string) {
    this.db.prepare(`UPDATE rooms SET next_id = ? WHERE id = ?`).run(next, id);
  }

  /** La partie terminée dont ce salon est la suite. */
  previousRoom(id: string): string | null {
    return (this.db.prepare(`SELECT id FROM rooms WHERE next_id = ?`).get(id) as { id: string } | undefined)?.id ?? null;
  }

  setReminded(id: string, deadline: number) {
    this.db.prepare(`UPDATE rooms SET reminded_for = ? WHERE id = ?`).run(deadline, id);
  }

  seats(roomId: string): SeatRow[] {
    return this.db.prepare(`SELECT * FROM seats WHERE room_id = ? ORDER BY idx`).all(roomId) as unknown as SeatRow[];
  }

  claimSeat(roomId: string, idx: number, name: string, tokenHash: string): boolean {
    const r = this.db
      .prepare(`UPDATE seats SET name = ?, token_hash = ?, claimed_at = ?, last_seen = ? WHERE room_id = ? AND idx = ? AND token_hash IS NULL`)
      .run(name, tokenHash, Date.now(), Date.now(), roomId, idx);
    return Number(r.changes) === 1;
  }

  releaseSeat(roomId: string, idx: number) {
    this.db.prepare(`UPDATE seats SET name = NULL, token_hash = NULL, claimed_at = NULL WHERE room_id = ? AND idx = ?`).run(roomId, idx);
  }

  resetSeatToken(roomId: string, idx: number, tokenHash: string) {
    this.db.prepare(`UPDATE seats SET token_hash = ? WHERE room_id = ? AND idx = ?`).run(tokenHash, roomId, idx);
  }

  seatByToken(roomId: string, tokenHash: string): SeatRow | undefined {
    return this.db.prepare(`SELECT * FROM seats WHERE room_id = ? AND token_hash = ?`).get(roomId, tokenHash) as unknown as SeatRow | undefined;
  }

  touchSeat(roomId: string, idx: number) {
    this.db.prepare(`UPDATE seats SET last_seen = ? WHERE room_id = ? AND idx = ?`).run(Date.now(), roomId, idx);
  }

  addMessage(roomId: string, seat: number | null, author: string, text: string): MessageRow {
    const at = Date.now();
    const r = this.db.prepare(`INSERT INTO messages (room_id, seat, author, text, at) VALUES (?, ?, ?, ?, ?)`).run(roomId, seat, author, text, at);
    return { id: Number(r.lastInsertRowid), room_id: roomId, seat, author, text, at };
  }

  messages(roomId: string, limit = 150): MessageRow[] {
    const rows = this.db.prepare(`SELECT * FROM messages WHERE room_id = ? ORDER BY id DESC LIMIT ?`).all(roomId, limit) as unknown as MessageRow[];
    return rows.reverse();
  }
}
