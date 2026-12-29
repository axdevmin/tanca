import { mkdtempSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Store } from '../src/server/db';

let dir: string;
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'tanca-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const COLORS = ['a', 'b', 'c', 'd', 'e', 'f'];
const room = { id: 'r1', name: 'Jeudi', password_hash: '', owner_hash: null, seats_count: 3, turn_hours: 1, mode: 'live' as const, turn_seconds: 90, board: 'random' as const, vp: 10, dice: 'dice' as const, scenario: null, ck: 0, gentle: 0, season: 'random' as const, created_at: 1 };

describe('base de données', () => {
  it('réagencer les sièges garde les joueurs assis et leurs notifications', () => {
    const s = new Store(dir);
    s.createRoom(room, COLORS, [null, null, null]);
    s.claimSeat('r1', 0, 'Axel', 'h0');
    s.claimSeat('r1', 2, 'Marc', 'h2');
    for (const seat of [0, 2]) s.addPush('r1', seat, { endpoint: `https://push/${seat}`, keys: { p256dh: 'p', auth: 'a' } });
    // Axel laisse sa place à un bot, Marc passe du troisième au premier siège.
    const moved = s.replaceSeats('r1', [{ from: 2, bot: null }, { from: 0, bot: { level: 'easy', name: 'Bot' } }], COLORS);
    expect([...moved]).toEqual([[2, 0]]);
    expect(s.seats('r1').map((x) => [x.idx, x.name, x.token_hash, x.bot])).toEqual([
      [0, 'Marc', 'h2', null],
      [1, 'Bot', 'bot', 'easy'],
    ]);
    expect(s.pushSubs('r1', 0).map((x) => x.endpoint)).toEqual(['https://push/2']);
    expect(s.pushSubs('r1', 1)).toEqual([]);
  });

  it('supprimer un salon efface sièges et abonnements', () => {
    const s = new Store(dir);
    s.createRoom(room, COLORS, [null, null, null]);
    s.claimSeat('r1', 0, 'Axel', 'h0');
    s.addPush('r1', 0, { endpoint: 'https://push/0', keys: { p256dh: 'p', auth: 'a' } });
    s.deleteRoom('r1');
    expect(s.getRoom('r1')).toBeUndefined();
    expect(s.seats('r1')).toEqual([]);
    expect(s.pushSubs('r1', 0)).toEqual([]);
  });

  it('met à jour une base de la version en production sans perdre ses salons', () => {
    const s = new Store(dir);
    s.createRoom({ ...room, password_hash: 'scrypt:x:y' }, COLORS, [null, null, null]);
    const db = new DatabaseSync(join(dir, 'tanca.sqlite'));
    db.exec('ALTER TABLE rooms DROP COLUMN owner_hash; ALTER TABLE rooms DROP COLUMN ck; ALTER TABLE rooms DROP COLUMN gentle; ALTER TABLE rooms DROP COLUMN season; PRAGMA user_version = 5');
    db.close();
    expect(new Store(dir).getRoom('r1')).toMatchObject({ name: 'Jeudi', password_hash: 'scrypt:x:y', owner_hash: null, ck: 0, gentle: 0, season: 'random' });
  });

  it('traduit les anciennes météos des salons en saisons', () => {
    const s = new Store(dir);
    for (const [id, season] of [['r1', 'rain'], ['r2', 'tropics'], ['r3', 'winter']]) s.createRoom({ ...room, id, season: season as 'winter' }, COLORS, [null, null, null]);
    const db = new DatabaseSync(join(dir, 'tanca.sqlite'));
    db.exec('PRAGMA user_version = 11');
    db.close();
    const now = new Store(dir);
    expect(['r1', 'r2', 'r3'].map((id) => now.getRoom(id)!.season)).toEqual(['spring', 'summer', 'winter']);
  });
});
