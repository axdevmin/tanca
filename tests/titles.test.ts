import { describe, expect, it } from 'vitest';
import { homesOf, titlesOf } from '../src/client/game/titles';
import { viewFor } from '../src/shared/engine';
import type { ScenarioId } from '../src/shared/types';
import { simulate } from './simulate';

/** Ce que le classement final explique doit valoir exactement le total affiché. */
describe('Détail des points', () => {
  const modes: [string, ScenarioId | null, boolean][] = [
    ['Classique', null, false],
    ['Cités et Remparts', null, true],
    ['Archipel', 'shores', false],
    ['Constellations', 'stars', false],
    ['Hanami', 'hanami', false],
    ['Énergies', 'energies', false],
    ['Grande traversée', 'crossing', false],
  ];
  it.each(modes)('%s : la somme tombe juste pour chaque joueur', (_, scenario, ck) => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 4; seed++) {
      const { s } = simulate(['medium', 'hard', 'medium'], seed, 'random', ck ? 13 : 10, 'dice', scenario, ck);
      const view = viewFor(s, 0);
      view.players.forEach((p, i) => {
        const lines = [...homesOf(view, i), ...titlesOf(view, i)];
        lines.forEach((l) => seen.add(l.text));
        expect(lines.reduce((n, l) => n + l.points, 0), `${p.name}, graine ${seed} : ${lines.map((l) => l.text).join(' · ')}`).toBe(p.points);
      });
    }
    expect(seen.size).toBeGreaterThan(2);
  });

  it('pendant la partie, les cartes point des autres restent secrètes', () => {
    const { s } = simulate(['medium', 'hard', 'medium'], 1);
    s.phase = 'main';
    s.players[1].dev = [{ card: 'victory', boughtOnTurn: 1 }];
    const text = (me: number) => titlesOf(viewFor(s, me), 1).map((t) => t.text);
    expect(text(1)).toContain('1 carte point');
    expect(text(0)).not.toContain('1 carte point');
  });
});
