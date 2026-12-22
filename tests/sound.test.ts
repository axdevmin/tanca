import { describe, expect, it } from 'vitest';
import { cuesFor } from '../src/client/sound';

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
