import { mkdtempSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Store } from '../src/server/db';
import { joinRematch, openRematch, rematchName, rematchOf } from '../src/server/rematch';
import { sha256 } from '../src/server/security';
import { PLAYER_COLORS } from '../src/shared/types';

let dir: string;
let s: Store;
const room = { id: 'r1', name: 'Jeudi', password_hash: 'scrypt:x:y', owner_hash: 'o1', seats_count: 4, turn_hours: 24, mode: 'async' as const, turn_seconds: 86400, board: 'random' as const, vp: 12, dice: 'dice' as const, scenario: 'hanami' as const, ck: 0, gentle: 1, season: 'autumn' as const, created_at: 1 };

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'tanca-'));
  s = new Store(dir);
  s.createRoom(room, PLAYER_COLORS, [null, { level: 'hard', name: 'Basile' }, null, null]);
  s.claimSeat('r1', 0, 'Axel', 'h0');
  s.claimSeat('r1', 2, 'Marc', 'h2');
  s.claimSeat('r1', 3, 'Lou', 'h3');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const open = () => openRematch(s, s.getRoom('r1')!, 'r2', 'o2', 50);
const was = (idx: number) => s.seats('r1')[idx];
const table = (id: string) => s.seats(id).map((x) => x.name);

describe('rejouer', () => {
  it('numérote le nom sans dépasser la longueur permise', () => {
    expect(rematchName('Jeudi')).toBe('Jeudi (2)');
    expect(rematchName('Jeudi (2)')).toBe('Jeudi (3)');
    expect(rematchName('Jeudi (9)')).toBe('Jeudi (10)');
    expect(rematchName('Été 2026')).toBe('Été 2026 (2)');
    expect(rematchName('(4)')).toBe('(4) (2)');
    const long = rematchName('🌸'.repeat(20));
    expect(long.length).toBeLessThanOrEqual(40);
    expect(long).toBe(`${'🌸'.repeat(18)} (2)`);
  });

  it('reprend les réglages et les bots, et laisse les joueurs revenir', () => {
    const next = open();
    const { id, name, owner_hash, created_at, ...same } = room;
    expect(next).toMatchObject({ ...same, id: 'r2', name: 'Jeudi (2)', owner_hash: 'o2', created_at: 50, status: 'waiting', state: null, next_id: null });
    expect(s.seats('r2').map((x) => [x.name, x.bot])).toEqual([[null, null], ['Basile', 'hard'], [null, null], [null, null]]);
    expect(rematchOf(s, s.getRoom('r1')!)?.id).toBe('r2');
    expect(s.previousRoom('r2')).toBe('r1');
    expect(s.previousRoom('r1')).toBeNull();
  });

  it('rend sa place à chacun, une seule fois', () => {
    const next = open();
    expect(joinRematch(s, next, was(2), 'marc')).toBe(2);
    expect(joinRematch(s, next, was(2), 'marc')).toBe(2);
    expect(table('r2')).toEqual([null, 'Basile', 'Marc', null]);
    expect(s.seatByToken('r2', sha256('marc'))?.idx).toBe(2);
  });

  it('donne une autre place si la sienne est prise, et rien si la table est pleine', () => {
    const next = open();
    s.claimSeat('r2', 2, 'Noa', 'n');
    expect(joinRematch(s, next, was(2), 'marc')).toBe(0);
    expect(joinRematch(s, next, was(0), 'axel')).toBe(3);
    expect(joinRematch(s, next, was(3), 'lou')).toBeNull();
    expect(table('r2')).toEqual(['Marc', 'Basile', 'Noa', 'Axel']);
  });

  it('ne rassied personne en double, ni dans une partie commencée', () => {
    const next = open();
    s.claimSeat('r2', 0, 'marc', 'n');
    expect(joinRematch(s, next, was(2), 'marc')).toBeNull();
    expect(joinRematch(s, { ...next, status: 'playing' }, was(3), 'lou')).toBeNull();
  });

  it('un bot du même nom ne prive pas un joueur de sa place', () => {
    s.releaseSeat('r1', 3);
    s.claimSeat('r1', 3, 'Basile', 'h3');
    expect(joinRematch(s, open(), was(3), 'b')).toBe(3);
  });

  it('se relève puis revient', () => {
    const next = open();
    joinRematch(s, next, was(2), 'marc');
    s.releaseSeat('r2', 2);
    expect(joinRematch(s, next, was(2), 'marc')).toBe(2);
  });

  it('une suite supprimée peut être relancée', () => {
    open();
    s.deleteRoom('r2');
    expect(rematchOf(s, s.getRoom('r1')!)).toBeUndefined();
    openRematch(s, s.getRoom('r1')!, 'r3', 'o3', 60);
    expect(rematchOf(s, s.getRoom('r1')!)?.id).toBe('r3');
  });

  it('met à jour une base déjà en ligne', () => {
    const db = new DatabaseSync(join(dir, 'tanca.sqlite'));
    db.exec('DROP INDEX rooms_next; ALTER TABLE rooms DROP COLUMN next_id; PRAGMA user_version = 9');
    db.close();
    const again = new Store(dir);
    expect(again.getRoom('r1')).toMatchObject({ name: 'Jeudi', next_id: null });
    expect(again.previousRoom('r2')).toBeNull();
  });
});
