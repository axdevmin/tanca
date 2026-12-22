import { describe, expect, it } from 'vitest';
import { applyAction, createGame } from '../src/shared/engine';
import { emptyRes, type Action, type GameState } from '../src/shared/types';
import { remindAt, reminderText, tradeNotices } from '../src/server/notices';

const T0 = 1_700_000_000_000;
const H = 3600_000;

/** Axel joue, Léa peut payer un minerai, Marc non. */
function table(): GameState {
  const s = createGame(['Axel', 'Léa', 'Marc'].map((name, seat) => ({ seat, name, color: '#fff' })), 3, T0);
  s.phase = 'main';
  s.current = 0;
  s.rolled = true;
  s.setup = null;
  // L'ordre de jeu est tiré au sort : on renomme pour savoir qui est où.
  ['Axel', 'Léa', 'Marc'].forEach((name, i) => (s.players[i].name = name));
  s.players[0].resources = { ...emptyRes(), sheep: 2 };
  s.players[1].resources = { ...emptyRes(), ore: 1 };
  s.players[2].resources = emptyRes();
  return s;
}
const play = (s: GameState, p: number, a: Action) => {
  const r = applyAction(s, p, a, T0 + 1000);
  return { s: r.state, n: tradeNotices(s, r.state, r.events) };
};
const offer = (auto: boolean): Action => ({ type: 'offerTrade', give: { sheep: 1 }, get: { ore: 1 }, auto });

describe('notifications d’échange', () => {
  it('préviennent seulement celui qui peut payer', () => {
    const a = play(table(), 0, offer(false));
    expect(a.n).toEqual([{ player: 1, offer: true, body: 'Axel te propose 1 laine contre 1 minerai.' }]);
    // La même offre répétée, ou retirée, ne redit rien.
    expect(play(a.s, 0, offer(false)).n).toEqual([]);
    expect(play(a.s, 0, { type: 'cancelTrade' }).n).toEqual([]);
  });

  it('préviennent l’auteur quand on accepte, pas quand on refuse', () => {
    const a = play(table(), 0, offer(false)).s;
    expect(play(a, 1, { type: 'respondTrade', accept: false }).n).toEqual([]);
    const yes = play(a, 1, { type: 'respondTrade', accept: true });
    expect(yes.n).toEqual([{ player: 0, body: 'Léa accepte ton échange : à toi de conclure.' }]);
    expect(play(yes.s, 0, { type: 'confirmTrade', with: 1 }).n).toEqual([]);
  });

  it('annoncent un échange conclu d’office', () => {
    const a = play(table(), 0, offer(true)).s;
    expect(play(a, 1, { type: 'respondTrade', accept: true }).n).toEqual([{ player: 0, body: 'Léa accepte ton échange : tu reçois 1 minerai.' }]);
  });
});

describe('rappel avant la fin du délai', () => {
  const at = (h: number, mode: 'live' | 'async' = 'async') => remindAt({ turnStartedAt: T0, deadline: T0 + h * H }, mode);
  it('part 2 h avant, plus tard si le délai est court, jamais en direct', () => {
    expect(at(24)).toBe(T0 + 22 * H);
    expect(at(72)).toBe(T0 + 70 * H);
    expect(at(1)).toBe(T0 + 0.75 * H);
    expect(at(0.1, 'live')).toBeNull();
  });
  it('dit le temps restant', () => {
    expect(reminderText(2 * H, true)).toBe('Il te reste 2 h pour jouer. Après, le jeu décidera à ta place.');
    expect(reminderText(1.5 * H, true)).toContain('1 h 30');
    expect(reminderText(15 * 60_000, false)).toContain('15 min pour répondre');
  });
});
