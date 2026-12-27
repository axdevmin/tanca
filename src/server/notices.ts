// Ce qu'on annonce en plus du tour : les offres d'échange et la fin du délai.
// Fonctions pures : l'envoi (qui est à l'écran, abonnements) reste dans index.ts.

import { fmtRes, hasRes } from '../shared/engine';
import type { GameEvent, GameState } from '../shared/types';

export interface Notice {
  player: number;
  body: string;
  /** Nouvelle offre : celles qui se suivent de près ne refont pas sonner le téléphone. */
  offer?: boolean;
}

/** Offre reçue, acceptée ou conclue pendant l'absence de l'intéressé. */
export function tradeNotices(prev: GameState | null, next: GameState, events: GameEvent[]): Notice[] {
  const before = prev?.trade ?? null;
  const t = next.trade;
  const same = !!before && !!t && JSON.stringify([before.from, before.give, before.get]) === JSON.stringify([t.from, t.give, t.get]);
  if (t && !same) {
    // Ceux qui n'ont pas de quoi payer ne peuvent qu'attendre : inutile de les déranger.
    return next.players.flatMap((p, i) =>
      i !== t.from && hasRes(p.resources, t.get) ? [{ player: i, offer: true, body: `${next.players[t.from].name} te propose ${fmtRes(t.give, next)} contre ${fmtRes(t.get, next)}.` }] : [],
    );
  }
  if (before?.auto && !t) {
    const done = events.find((e) => e.type === 'trade');
    if (done?.type === 'trade' && typeof done.b === 'number') return [{ player: before.from, body: `${next.players[done.b].name} accepte ton échange : tu reçois ${fmtRes(before.get)}.` }];
  }
  if (same && !t.auto) {
    const yes = next.players.findIndex((_, i) => t.responses[i] === true && before.responses[i] !== true);
    if (yes >= 0) return [{ player: t.from, body: `${next.players[yes].name} accepte ton échange : à toi de conclure.` }];
  }
  return [];
}

const HOUR = 3600_000;

/** Quand rappeler : 2 h avant la fin, ou au dernier quart d'un délai plus court. Rien en direct. */
export function remindAt(s: Pick<GameState, 'deadline' | 'turnStartedAt'>, mode: 'live' | 'async'): number | null {
  if (mode === 'live') return null;
  return s.deadline - Math.min(2 * HOUR, (s.deadline - s.turnStartedAt) / 4);
}

export function reminderText(left: number, own: boolean): string {
  const min = Math.max(1, Math.round(left / 60_000));
  const time = min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 >= 5 ? ` ${String(min % 60).padStart(2, '0')}` : ''}`;
  return `Il te reste ${time} pour ${own ? 'jouer' : 'répondre'}. Après, le jeu décidera à ta place.`;
}
