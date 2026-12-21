import { describe, expect, it } from 'vitest';
import { Rng } from '../src/shared/board';
import { BOT_MAX_ACTIONS_PER_TURN, botMove, type BotLevel } from '../src/shared/bots';
import { applyAction, createGame } from '../src/shared/engine';
import { CARDS, COMMODITIES, type Action, type GameState, type ScenarioId } from '../src/shared/types';
import { SCENARIOS } from '../src/shared/scenarios';

const T0 = 1_700_000_000_000;

/** Fait jouer une partie entière à des bots ; renvoie l'état final. */
export function simulate(
  levels: BotLevel[],
  seed: number,
  board: 'random' | 'classic' = 'random',
  vpToWin = 10,
  dice: 'dice' | 'deck' = 'dice',
  scenario: ScenarioId | null = null,
  ck = false,
) {
  let s: GameState = createGame(
    levels.map((_, i) => ({ seat: i, name: `B${i}`, color: '#fff' })),
    seed,
    T0,
    { board, vpToWin: scenario ? SCENARIOS[scenario].vp : vpToWin, dice, scenario, ck },
  );
  const level = (p: number) => levels[s.players[p].seat];
  const rng = new Rng(seed * 7 + 1);
  let steps = 0;
  let turnSteps = 0;
  let lastTurn = -1;
  while (s.phase !== 'ended' && steps < 20000) {
    if (s.turnNumber !== lastTurn) {
      lastTurn = s.turnNumber;
      turnSteps = 0;
    }
    let acted = false;
    for (let p = 0; p < s.players.length && !acted; p++) {
      let a: Action | null = botMove(s, p, level(p), rng);
      if (!a) continue;
      if (p === s.current && ++turnSteps > BOT_MAX_ACTIONS_PER_TURN * 6 && s.rolled && !s.pending) a = { type: 'endTurn' };
      s = applyAction(s, p, a, T0 + steps).state; // une erreur ici fait échouer le test
      acted = true;
    }
    if (!acted) throw new Error(`Partie bloquée au pas ${steps} : ${JSON.stringify({ pending: s.pending, phase: s.phase, trade: s.trade })}`);
    steps++;
  }
  return { s, steps };
}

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
