import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { tipsFor } from '../src/client/game/tips';
import { GUIDES } from '../src/client/guide';
import { MODES } from '../src/client/modes';
import { applyAction, createGame, viewFor } from '../src/shared/engine';
import { botMove } from '../src/shared/bots';
import { Rng } from '../src/shared/board';
import type { GameState, ScenarioId } from '../src/shared/types';

const start = (scenario: ScenarioId | null, ck = false) =>
  createGame([0, 1, 2].map((i) => ({ seat: i, name: `J${i}`, color: '#000' })), 4, 0, { scenario, ck, vpToWin: 12 });

describe('aide en images', () => {
  it('chaque étape de chaque mode a son image', () => {
    for (const { key } of MODES) {
      expect(GUIDES[key].tips.length).toBeGreaterThan(2);
      GUIDES[key].cards.forEach((_, i) => expect(existsSync(`src/client/public/art/guide/${key}-${i + 1}.webp`), `${key}-${i + 1}`).toBe(true));
    }
  });
});

describe('conseils pendant la partie', () => {
  it('ne disent rien à qui regarde, et présentent le mode à qui joue', () => {
    const s = start('hanami');
    expect(tipsFor(viewFor(s, null), 'hanami', 'Hanami')).toEqual([]);
    const other = (s.current + 1) % 3;
    expect(tipsFor(viewFor(s, other), 'hanami', 'Hanami').map((t) => t.id)).toEqual(['hello-hanami']);
    expect(tipsFor(viewFor(s, s.current), 'hanami', 'Hanami').map((t) => t.id)).toContain('setup');
  });

  it.each([
    ['base', null, ['hand', 'trade']],
    ['isles', 'shores', ['isles-ship']],
    ['hanami', 'hanami', ['hanami-rail', 'hanami-smoke']],
    ['energies', 'energies', ['energies-plant', 'energies-power', 'energies-smog']],
    ['crossing', 'crossing', ['crossing-load']],
    ['ck', null, ['ck-improve', 'ck-barbarians']],
    ['stars', 'stars', ['hand']],
  ] as const)('chaque conseil du mode %s arrive au cours d’une partie', (mode, scenario, wanted) => {
    let s: GameState = start(scenario, mode === 'ck');
    const rng = new Rng(2);
    const met = new Set<string>();
    for (let n = 0; n < 1500 && s.phase !== 'ended' && !wanted.every((w) => met.has(w)); n++) {
      tipsFor(viewFor(s, s.current), mode, '').forEach((t) => met.add(t.id));
      for (let p = 0; p < 3; p++) {
        const a = botMove(s, p, 'medium', rng);
        if (!a) continue;
        s = applyAction(s, p, a, 0).state;
        break;
      }
    }
    expect([...met]).toEqual(expect.arrayContaining([...wanted]));
  });
});
