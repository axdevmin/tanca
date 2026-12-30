import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Store } from '../src/server/db';
import { openRematch } from '../src/server/rematch';
import { createRoomSchema, editWaitingSchema } from '../src/server/schemas';
import { botNames, isSolo, placesFor, trimSeats } from '../src/shared/table';
import { PLAYER_COLORS } from '../src/shared/types';

const human = { bot: null };
const bot = { bot: 'easy' };

describe('la table', () => {
  it('un solo, c’est une seule personne face à des bots', () => {
    expect(isSolo([human, bot, bot])).toBe(true);
    expect(isSolo([human, human, bot])).toBe(false);
    expect(isSolo([human, human])).toBe(false);
  });

  it('laisse sa couleur au créateur ; les autres prennent celles qui restent', () => {
    expect(placesFor(3, 0, ['hard', 'easy'])).toEqual([
      { color: 3, kind: 'human' },
      { color: 0, kind: 'hard' },
      { color: 1, kind: 'easy' },
    ]);
    expect(placesFor(0, 2, ['medium']).map((p) => [p.color, p.kind])).toEqual([[0, 'human'], [1, 'human'], [2, 'human'], [3, 'medium']]);
    expect(placesFor(5, 3, ['easy', 'easy', 'easy'])).toHaveLength(6);
  });

  it('donne à chaque bot le prénom de sa couleur, jamais celui d’un joueur', () => {
    expect(botNames([0, 1, 4], ['Axel'])).toEqual(['Ada', 'Basile', 'Élise']);
    expect(botNames([0, 1], ['ada '])).toEqual(['Capucine', 'Basile']);
    expect(botNames([0, 1, 2, 3, 4], ['Félix'])).toEqual(['Ada', 'Basile', 'Capucine', 'Dorian', 'Élise']);
  });

  it('en passant à moins de places, garde les joueurs assis, puis les bots', () => {
    const free = (color: number) => ({ color, kind: 'human' as const });
    const lou = { color: 5, kind: 'human' as const, player: 'Lou' };
    const robot = { color: 4, kind: 'easy' as const };
    const six = [free(0), free(1), free(2), free(3), robot, lou];
    expect(trimSeats(six, 4).map((s) => s.color)).toEqual([0, 1, 4, 5]);
    expect(trimSeats(six, 6)).toEqual(six);
    // Un joueur dont on a donné la place à un bot n'est plus assis.
    expect(trimSeats([{ ...lou, kind: 'easy' as const }, { ...lou, color: 1 }], 1).map((s) => s.color)).toEqual([1]);
  });
});

const ask = { name: 'Classique', mode: 'async', turnSeconds: 86400, board: 'random', vp: 10, dice: 'dice', scenario: null, ck: false, gentle: false, season: 'random' };

describe('création', () => {
  it('place le créateur à la couleur choisie', () => {
    const r = createRoomSchema.safeParse({ ...ask, seats: placesFor(4, 0, ['easy']), me: { name: ' Lou ', color: 4 } });
    expect(r.success && r.data.me).toEqual({ name: 'Lou', color: 4 });
  });
  it('comprend encore une page ouverte avant la mise à jour', () => {
    const r = createRoomSchema.safeParse({ ...ask, seats: ['human', 'easy'] });
    expect(r.success && r.data.seats).toEqual([{ color: 0, kind: 'human' }, { color: 1, kind: 'easy' }]);
    const e = editWaitingSchema.safeParse({ ...ask, seats: [{ from: 1, kind: 'human' }, { from: null, kind: 'easy' }] });
    expect(e.success && e.data.seats.map((s) => s.color)).toEqual([0, 1]);
  });
  it('refuse deux fois la même couleur, une couleur prise par un bot, une table sans humain', () => {
    const bad = (seats: unknown[], me?: unknown) => {
      const r = createRoomSchema.safeParse({ ...ask, seats, me });
      return r.success ? null : r.error.issues[0].message;
    };
    expect(bad([{ color: 1, kind: 'human' }, { color: 1, kind: 'easy' }])).toMatch(/même couleur/);
    expect(bad([{ color: 1, kind: 'human' }, { color: 2, kind: 'easy' }], { name: 'Lou', color: 2 })).toMatch(/Ta couleur/);
    expect(bad(['easy', 'easy'])).toMatch(/joueur humain/);
  });
});

describe('sièges et liste', () => {
  let dir: string;
  let s: Store;
  const room = { id: 'r1', name: 'Classique', password_hash: '', owner_hash: 'o', seats_count: 3, turn_hours: 24, mode: 'async' as const, turn_seconds: 86400, board: 'random' as const, vp: 10, dice: 'dice' as const, scenario: null, ck: 0, gentle: 0, season: 'random' as const, created_at: 1 };
  const bots = [null, { level: 'easy' as const, name: 'Ada' }, { level: 'easy' as const, name: 'Basile' }];
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'tanca-'));
    s = new Store(dir);
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('garde les couleurs choisies, aussi en rejouant, sans numéroter un solo', () => {
    s.createRoom(room, PLAYER_COLORS, bots, [5, 0, 1]);
    const at = (id: string) => s.seats(id).map((x) => [x.idx, x.color, x.name]);
    expect(at('r1')).toEqual([[0, PLAYER_COLORS[0], 'Ada'], [1, PLAYER_COLORS[1], 'Basile'], [5, PLAYER_COLORS[5], null]]);
    const next = openRematch(s, s.getRoom('r1')!, 'r2', 'o2', 2);
    expect(at('r2')).toEqual(at('r1'));
    expect(next.name).toBe('Classique');
  });

  it('déplace un joueur vers la couleur demandée', () => {
    s.createRoom(room, PLAYER_COLORS, [null, null, null], [0, 1, 4]);
    s.claimSeat('r1', 4, 'Lou', 'h');
    const moved = s.replaceSeats('r1', [{ from: 4, color: 4, bot: null }, { from: null, color: 2, bot: bots[1] }], PLAYER_COLORS);
    expect([...moved]).toEqual([[4, 4]]);
    expect(s.seats('r1').map((x) => [x.idx, x.name])).toEqual([[2, 'Ada'], [4, 'Lou']]);
  });

  it('les solos ne chassent pas les salons de la liste', () => {
    s.createRoom({ ...room, id: 'multi' }, PLAYER_COLORS, [null, null, null]);
    for (let i = 0; i < 5; i++) s.createRoom({ ...room, id: `solo${i}`, created_at: 10 + i }, PLAYER_COLORS, bots);
    const ids = s.listRooms(3).map((r) => r.id);
    expect(ids).toHaveLength(4);
    expect(ids).toContain('multi');
  });
});
