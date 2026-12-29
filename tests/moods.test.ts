import { describe, expect, it } from 'vitest';
import { moodOf } from '../src/client/game/moods';
import { SEASONS } from '../src/shared/seasons';
import type { GameView } from '../src/shared/types';

const view = (mode: object, season?: string, scenario?: string) => ({ ...mode, config: { season, scenario } }) as unknown as GameView;
const PLACES: [string, object, string?][] = [['base', {}], ['ck', { ck: {} }], ['isles', {}, 'shores'], ['hanami', { hanami: {} }, 'hanami'], ['energies', { energy: {} }, 'energies'], ['crossing', { crossing: {} }, 'crossing']];
const at = ([, mode, scenario]: (typeof PLACES)[number], season?: string) => moodOf(view(mode, season, scenario));

describe('lieux et saisons', () => {
  it('la saison choisie se voit sur tous les plateaux', () => {
    for (const p of PLACES)
      for (const s of SEASONS) {
        const m = at(p, s);
        expect([m.place, m.name]).toEqual([p[0], s]);
        expect(m.snow > 0).toBe(s === 'winter');
        const sky = { spring: 'rain', autumn: 'leaves', winter: 'snow' }[s as 'spring'];
        // Au printemps, l'averse de Hanami est une pluie de pétales.
        if (sky && !(p[0] === 'hanami' && s === 'spring')) expect(m.air).toBe(sky);
      }
  });

  it('un plateau garde ses numéros, et une côte à lui, en toute saison', () => {
    for (const p of PLACES) expect(new Set(SEASONS.map((s) => JSON.stringify(at(p, s).token))).size).toBe(1);
    for (const s of SEASONS) {
      expect(new Set(PLACES.map((p) => at(p, s).sand)).size).toBe(PLACES.length);
      expect(new Set(PLACES.map((p) => at(p, s).water[0])).size).toBe(PLACES.length);
    }
  });

  it('Hanami garde ses pétales, l’Archipel son lagon et ses palmiers', () => {
    for (const s of SEASONS) {
      const [isles, hanami] = [at(PLACES[2], s), at(PLACES[3], s)];
      expect([hanami.air, hanami.also]).toContain('petals');
      expect(isles.drift).toBe('reef');
      expect(isles.palms).toBeGreaterThan(0);
      expect(at(PLACES[0], s).palms).toBe(0);
    }
  });

  it('sans saison choisie, chaque plateau se montre à la sienne', () => {
    expect(PLACES.map((p) => at(p).name)).toEqual(['summer', 'winter', 'summer', 'spring', 'spring', 'autumn']);
    for (const p of PLACES) expect(at(p)).toBe(at(p, at(p).name));
    expect(moodOf(view({ space: {} }, 'winter')).name).toBe('night');
  });

  it('une partie commencée avec une ancienne météo garde la saison la plus proche', () => {
    expect(at(PLACES[0], 'rain')).toBe(at(PLACES[0], 'spring'));
    expect(at(PLACES[3], 'tropics')).toBe(at(PLACES[3], 'summer'));
  });

  it('rend toujours le même objet : le plateau n’est pas repeint à chaque coup', () => {
    for (const p of PLACES) for (const s of SEASONS) expect(at(p, s)).toBe(at(p, s));
  });
});
