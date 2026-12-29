import { existsSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { vistaArt } from '../src/client/vista';
import { MODES } from '../src/client/modes';
import { SEASONS, seasonOf } from '../src/shared/seasons';

const file = (url: string) => `src/client/public${url}`;

describe('la fenêtre', () => {
  it('a une image pour chaque mode, chaque saison et chaque forme', () => {
    for (const m of MODES)
      for (const season of SEASONS)
        for (const shape of ['tall', 'wide'] as const) {
          const url = vistaArt({ ck: m.pick === 'ck', scenario: m.pick === 'ck' || !m.pick ? null : m.pick, season }, shape);
          expect(existsSync(file(url)), url).toBe(true);
        }
  });

  it('suit le calendrier à l’entrée et pour une saison au hasard', () => {
    vi.useFakeTimers();
    for (const [month, season] of [[0, 'winter'], [2, 'spring'], [5, 'summer'], [8, 'autumn'], [11, 'winter']] as const) {
      vi.setSystemTime(new Date(2026, month, 15));
      expect(seasonOf(new Date())).toBe(season);
      expect(vistaArt({ ck: false, scenario: null, season: 'random' }, 'tall')).toBe(`/art/vues/base-${season}.webp`);
      for (const shape of ['tall', 'wide'] as const) expect(existsSync(file(vistaArt(null, shape, true)))).toBe(true);
    }
    vi.useRealTimers();
  });
});
