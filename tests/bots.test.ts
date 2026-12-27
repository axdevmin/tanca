import { describe, expect, it } from 'vitest';
import type { BotLevel } from '../src/shared/bots';
import { CARDS, COMMODITIES, type ScenarioId } from '../src/shared/types';
import { simulate } from './simulate';

describe('bots', () => {
  it('terminent des centaines de parties sans erreur ni blocage', () => {
    const mixes: BotLevel[][] = [
      ['easy', 'medium', 'hard'],
      ['hard', 'hard', 'hard', 'hard'],
      ['easy', 'easy'],
      ['medium', 'hard', 'easy', 'medium'],
    ];
    let games = 0;
    for (let seed = 1; seed <= 75; seed++) {
      for (const mix of mixes) {
        const { s } = simulate(mix, seed, seed % 3 === 0 ? 'classic' : 'random');
        expect(s.phase).toBe('ended');
        expect(s.winner).not.toBeNull();
        games++;
      }
    }
    expect(games).toBe(300);
  }, 120_000);

  it('le niveau difficile bat le niveau facile la plupart du temps', () => {
    const wins = { easy: 0, hard: 0 };
    for (let seed = 1; seed <= 120; seed++) {
      const { s } = simulate(['easy', 'hard'], seed);
      const lvl = s.players[s.winner!].seat === 0 ? 'easy' : 'hard';
      wins[lvl]++;
    }
    expect(wins.hard).toBeGreaterThan(wins.easy * 2);
  }, 120_000);

  it('terminent des parties à 5 et 6 joueurs, avec le Paquet du destin', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const mix: BotLevel[] = seed % 2 ? ['easy', 'medium', 'hard', 'medium', 'hard'] : ['hard', 'medium', 'easy', 'hard', 'medium', 'easy'];
      const { s } = simulate(mix, seed, 'random', 10, seed % 3 ? 'deck' : 'dice');
      expect(s.phase).toBe('ended');
      expect(s.board.tiles).toHaveLength(30);
    }
  }, 120_000);

  it('terminent les trois scénarios de l’Archipel', () => {
    const turns: Record<string, number[]> = {};
    const ships: Record<string, number> = {};
    for (const sc of ['shores', 'fourIslands', 'unknown'] as ScenarioId[]) {
      for (let seed = 1; seed <= 12; seed++) {
        const mix: BotLevel[] = seed % 2 ? ['hard', 'medium', 'easy'] : ['hard', 'hard', 'medium', 'medium'];
        const { s } = simulate(mix, seed, 'random', 10, 'dice', sc);
        expect(s.phase).toBe('ended');
        (turns[sc] ??= []).push(s.turnNumber);
        ships[sc] = (ships[sc] ?? 0) + Object.keys(s.ships!).length;
      }
      expect(ships[sc]).toBeGreaterThan(0);
    }
    process.stderr.write(`Archipel, tours par partie : ${JSON.stringify(turns)}\n`);
  }, 180_000);

  it('terminent des parties de Cités et Remparts, cartes conservées', () => {
    let attacks = 0;
    let metros = 0;
    let knights = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const mix: BotLevel[] = seed % 2 ? ['hard', 'medium', 'easy'] : ['hard', 'hard', 'medium', 'easy'];
      const { s } = simulate(mix, seed, 'random', 13, 'dice', null, true);
      expect(s.phase).toBe('ended');
      attacks += s.ck!.attacks;
      metros += Object.values(s.ck!.metropolis).filter((v) => v !== null).length;
      knights += Object.keys(s.ck!.knights).length;
      // Aucune carte créée ni perdue, et jamais de main négative.
      for (const k of CARDS) {
        const hands = s.players.map((p) => p.resources[k] ?? 0);
        expect(Math.min(...hands, s.bank[k] ?? 0)).toBeGreaterThanOrEqual(0);
        expect(hands.reduce((a, b) => a + b, 0) + (s.bank[k] ?? 0)).toBe((COMMODITIES as readonly string[]).includes(k) ? 12 : 19);
      }
    }
    expect(attacks).toBeGreaterThan(40);
    expect(metros).toBeGreaterThan(0);
    expect(knights).toBeGreaterThan(0);
  }, 180_000);

  it('respecte un objectif de points personnalisé', () => {
    const { s } = simulate(['medium', 'medium', 'medium'], 3, 'random', 6);
    expect(s.phase).toBe('ended');
  });
});
