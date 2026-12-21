import { describe, expect, it } from 'vitest';
import { applyAction, createGame, setPaused, validSettlements } from '../src/shared/engine';

const T0 = 1_700_000_000_000;
const game = () => createGame([0, 1, 2].map((seat) => ({ seat, name: `J${seat}`, color: '#fff' })), 3, T0, { turnMs: 90_000 });

describe('pause', () => {
  it('refuse les coups et garde le temps restant à la reprise', () => {
    const s = game();
    const left = s.deadline - (T0 + 20_000);
    const p = setPaused(s, 1, true, T0 + 20_000);
    expect(p.paused).toEqual({ at: T0 + 20_000, by: 1 });
    expect(() => applyAction(p, p.current, { type: 'placeSettlement', vertex: validSettlements(p, p.current)[0] }, T0 + 30_000)).toThrow(/pause/);
    expect(() => setPaused(p, 0, true, T0 + 30_000)).toThrow(/déjà/);
    const later = T0 + 3_600_000;
    const r = setPaused(p, 2, false, later);
    expect(r.paused).toBeNull();
    expect(r.deadline - later).toBe(left);
    expect(() => setPaused(r, 0, false, later)).toThrow();
    expect(() => applyAction(r, r.current, { type: 'placeSettlement', vertex: validSettlements(r, r.current)[0] }, later)).not.toThrow();
  });
});
