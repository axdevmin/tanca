import { describe, expect, it } from 'vitest';
import { moodOf } from '../src/client/game/moods';
import { SEASONS } from '../src/shared/seasons';
import type { GameView } from '../src/shared/types';

const view = (mode: Partial<Record<'space' | 'hanami' | 'energy' | 'crossing' | 'ck', object>>, season?: string, scenario?: string) => ({ ...mode, config: { season, scenario } }) as unknown as GameView;

describe('caractère des plateaux', () => {
  it('Hanami garde ses pétales et ses numéros laqués par tous les temps', () => {
    const home = moodOf(view({ hanami: {} }));
    for (const s of SEASONS) {
      const m = moodOf(view({ hanami: {} }, s));
      expect([m.air, m.also]).toContain('petals');
      expect(m.token).toEqual(home.token);
    }
  });

  it('la météo choisie reste celle qu’on voit', () => {
    for (const mode of [{ hanami: {} }, { energy: {} }, { crossing: {} }, { ck: {} }])
      for (const s of SEASONS) {
        const m = moodOf(view(mode, s));
        expect(m.name).toBe(s);
        expect(m.snow > 0).toBe(s === 'winter');
        if (s === 'winter' || s === 'rain') expect(m.air).toBe(s === 'winter' ? 'snow' : 'rain');
      }
  });

  it('un plateau sous sa propre météo est celui d’origine, et le classique suit la météo seule', () => {
    expect(moodOf(view({ hanami: {} }, 'spring'))).toBe(moodOf(view({ hanami: {} })));
    expect(moodOf(view({ crossing: {} }, 'autumn'))).toBe(moodOf(view({ crossing: {} })));
    expect(moodOf(view({}, 'winter'))).toBe(moodOf(view({ ck: {} })));
    expect(moodOf(view({ space: {} }, 'rain')).name).toBe('night');
  });

  it('rend toujours le même objet : le plateau n’est pas repeint à chaque coup', () => {
    expect(moodOf(view({ hanami: {} }, 'rain'))).toBe(moodOf(view({ hanami: {} }, 'rain')));
  });

  it('l’Archipel garde des palmiers, sauf sous la neige', () => {
    expect(moodOf(view({}, 'summer', 'shores')).palms).toBeGreaterThan(0);
    expect(moodOf(view({}, 'winter', 'shores')).palms).toBe(0);
    expect(moodOf(view({}, 'summer')).palms).toBe(0);
  });
});
