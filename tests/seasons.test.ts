import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createRoomSchema, editWaitingSchema } from '../src/server/schemas';
import { createGame, viewFor } from '../src/shared/engine';
import { hasSeason, SEASON_NAMES, seasonFor, SEASONS } from '../src/shared/seasons';

const players = [0, 1, 2].map((seat) => ({ seat, name: `J${seat}`, color: '#fff' }));
const body = { name: 'Jeudi', mode: 'live', turnSeconds: 90, board: 'random', vp: 10, seats: ['human', 'easy'] };

describe('météo', () => {
  it('au hasard, chaque saison sort aussi souvent', () => {
    const seen = SEASONS.map(() => 0);
    for (let n = 0; n < 600; n++) seen[SEASONS.indexOf(seasonFor('random', null, n)!)]++;
    expect(seen).toEqual(SEASONS.map(() => 100));
  });

  it('un choix est respecté sur tous les plateaux, sauf dans l’espace', () => {
    for (const scenario of [null, 'shores', 'hanami', 'energies', 'crossing'] as const) expect(seasonFor('winter', scenario, 4)).toBe('winter');
    expect(seasonFor('winter', 'stars', 4)).toBeUndefined();
    expect(seasonFor('random', 'stars', 4)).toBeUndefined();
    expect(hasSeason('')).toBe(true);
  });

  it('ne change ni l’île, ni l’ordre, ni les cartes', () => {
    const strip = (season?: (typeof SEASONS)[number]) => {
      const { config, ...rest } = createGame(players, 7, 0, { season });
      return rest;
    };
    for (const s of SEASONS) expect(strip(s)).toEqual(strip());
  });

  it('arrive jusqu’aux joueurs et aux spectateurs', () => {
    const s = createGame(players, 7, 0, { season: 'rain' });
    expect(viewFor(s, 0).config.season).toBe('rain');
    expect(viewFor(s, null).config.season).toBe('rain');
  });

  it('est au hasard par défaut, et refuse une valeur inconnue', () => {
    expect(createRoomSchema.parse(body).season).toBe('random');
    expect(createRoomSchema.parse({ ...body, season: 'autumn' }).season).toBe('autumn');
    expect(createRoomSchema.safeParse({ ...body, season: 'night' }).success).toBe(false);
    expect(editWaitingSchema.parse({ ...body, seats: [{ from: 0, kind: 'human' }, { from: null, kind: 'easy' }], season: 'spring' }).season).toBe('spring');
  });

  it('a un nom et une image pour chaque choix', () => {
    for (const s of ['random', ...SEASONS] as const) {
      expect(SEASON_NAMES[s]).toBeTruthy();
      expect(existsSync(`src/client/public/art/seasons/${s}.webp`)).toBe(true);
    }
  });
});
