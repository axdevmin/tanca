import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { GameState } from '../shared/types';

export interface RoomRow {
  id: string;
  name: string;
  password_hash: string;
  seats_count: number;
  turn_hours: number;
  status: 'waiting' | 'playing' | 'ended';
  state: string | null;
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
      PRAGMA user_version = 1;
    `);
  }

  createRoom(r: Omit<RoomRow, 'state' | 'status' | 'updated_at'>, colors: string[]) {
    this.db
      .prepare(`INSERT INTO rooms (id, name, password_hash, seats_count, turn_hours, status, state, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'waiting', NULL, ?, ?)`)
      .run(r.id, r.name, r.password_hash, r.seats_count, r.turn_hours, r.created_at, r.created_at);
    const ins = this.db.prepare(`INSERT INTO seats (room_id, idx, color) VALUES (?, ?, ?)`);
    for (let i = 0; i < r.seats_count; i++) ins.run(r.id, i, colors[i]);
  }

  listRooms(): RoomRow[] {
    return this.db.prepare(`SELECT * FROM rooms ORDER BY updated_at DESC LIMIT 200`).all() as unknown as RoomRow[];
  }

  playingRooms(): RoomRow[] {
    return this.db.prepare(`SELECT * FROM rooms WHERE status = 'playing'`).all() as unknown as RoomRow[];
  }

  getRoom(id: string): RoomRow | undefined {
    return this.db.prepare(`SELECT * FROM rooms WHERE id = ?`).get(id) as unknown as RoomRow | undefined;
  }

  deleteRoom(id: string) {
    this.db.prepare(`DELETE FROM rooms WHERE id = ?`).run(id);
  }

  saveState(id: string, state: GameState, status: RoomRow['status']) {
    this.db.prepare(`UPDATE rooms SET state = ?, status = ?, updated_at = ? WHERE id = ?`).run(JSON.stringify(state), status, Date.now(), id);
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
