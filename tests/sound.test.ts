import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CLIPS, EFFECTS } from '../src/client/clips';
import { MODES } from '../src/client/modes';
import { SEASONS } from '../src/shared/seasons';
import { bedsOf, cuesFor } from '../src/client/sound';

describe('sons du plateau', () => {
  it('attendent les dés avant de faire sonner les gains, une note par carte', () => {
    const cues = cuesFor([{ type: 'roll', dice: [3, 5], player: 1 }, { type: 'produce', tiles: [2], gains: { 0: { wood: 2, ore: 1 }, 1: { ore: 4 } } }], 0);
    expect(cues.map((c) => c.effect)).toEqual(['dice', 'gain']);
    expect(cues[1]).toMatchObject({ n: 3, level: 1 });
    expect(cues[1].at).toBeGreaterThan(1);
    expect(cues[0].level).toBeLessThan(1);
  });
  it('restent muets pour les gains des autres et distinguent victoire et défaite', () => {
    expect(cuesFor([{ type: 'produce', tiles: [], gains: { 1: { ore: 1 } } }], 0)).toEqual([]);
    expect(cuesFor([{ type: 'win', player: 0 }], 0)[0].effect).toBe('win');
    expect(cuesFor([{ type: 'win', player: 1 }], 0)[0].effect).toBe('end');
    expect(cuesFor([{ type: 'win', player: 1 }], null)[0].effect).toBe('end');
  });
});

describe('enregistrements', () => {
  const file = (name: string) => `src/client/public/sounds/${name}.m4a`;

  it('une musique par plateau, et la nature de chaque saison', () => {
    for (const { key } of MODES) expect(existsSync(file(`music-${key}`))).toBe(true);
    for (const f of ['sea', 'shore', 'rain', 'wind']) expect(existsSync(file(f))).toBe(true);
  });

  it('jamais de pluie sur Hanami, et une nature plus lointaine qu’ailleurs', () => {
    for (const season of SEASONS) {
      const here = bedsOf('hanami', season);
      expect(here.map((b) => b.file)).not.toContain('rain');
      expect(here.length).toBeGreaterThan(0);
      for (const b of here) expect(b.level).toBeLessThan(bedsOf('base', season).find((x) => x.file === b.file)!.level);
    }
    expect(bedsOf('base', 'spring').map((b) => b.file)).toContain('rain');
  });

  it('les repères des bruitages vont avec le fichier livré, sans se chevaucher', () => {
    expect(EFFECTS).toContain(createHash('sha1').update(readFileSync(file('effects'))).digest('hex').slice(0, 8));
    let end = 0;
    for (const [at, length] of Object.values(CLIPS)) {
      expect(at).toBeGreaterThanOrEqual(end);
      end = at + length;
    }
  });
});
