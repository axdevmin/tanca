import { Rng } from '../src/shared/board';
import { BOT_MAX_ACTIONS_PER_TURN, botMove, type BotLevel } from '../src/shared/bots';
import { applyAction, createGame } from '../src/shared/engine';
import type { Action, GameState, ScenarioId } from '../src/shared/types';
import { SCENARIOS } from '../src/shared/scenarios';

const T0 = 1_700_000_000_000;

/** Fait jouer une partie entière à des bots ; renvoie l'état final. */
export function simulate(
  levels: BotLevel[],
  seed: number,
  board: 'random' | 'classic' | 'small' = 'random',
  vpToWin = 10,
  dice: 'dice' | 'deck' = 'dice',
  scenario: ScenarioId | null = null,
  ck = false,
  gentle = false,
  onMove?: (prev: GameState, next: GameState, player: number, action: Action) => void,
) {
  let s: GameState = createGame(
    levels.map((_, i) => ({ seat: i, name: `B${i}`, color: '#fff' })),
    seed,
    T0,
    { board, vpToWin: scenario ? SCENARIOS[scenario].vp : vpToWin, dice, scenario, ck, gentle },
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
      const next = applyAction(s, p, a, T0 + steps).state; // une erreur ici fait échouer le test
      onMove?.(s, next, p, a);
      s = next;
      acted = true;
    }
    if (!acted) throw new Error(`Partie bloquée au pas ${steps} : ${JSON.stringify({ pending: s.pending, phase: s.phase, trade: s.trade })}`);
    steps++;
  }
  return { s, steps };
}
