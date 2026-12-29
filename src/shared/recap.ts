// « Pendant ton absence » : ce que le journal raconte depuis la dernière visite, trié pour un joueur.

import { CARDS, type Card, type GameView, type ResMap } from './types';

/** Ce que le joueur a vu en dernier ; points et main manquent sur un appareil neuf. */
export interface Seen {
  at: number;
  points?: number[];
  hand?: Partial<ResMap> | null;
}

export interface Recap {
  at: number;
  /** Écart de la main depuis la dernière visite. */
  hand: { card: Card; n: number }[];
  points: { player: number; from: number; to: number }[];
  /** Ce qui touche directement le joueur. */
  mine: string[];
  players: { player: number; acts: string[] }[];
  /** Événements sans auteur : barbares, défense, métropoles perdues… */
  island: string[];
}

/** Lignes qui n'apprennent rien après coup. */
const NOISE = [/^(Dés|Carte) : \d/, /^Au tour /, /^Dé événement : le navire/, / (refuse|accepte) l['’]offre$/, / propose /, /^Construction spéciale/, / annule (la|le|l’)/, /^La partie commence/, /^Mise en place/];

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function recap(view: GameView, me: number, seen: Seen): Recap | null {
  const myName = new RegExp(`(?<![\\p{L}\\p{N}])${escape(view.players[me].name)}(?![\\p{L}\\p{N}])`, 'u');
  const mine: string[] = [];
  const island: string[] = [];
  const acts = new Map<number, Map<string, number>>();
  for (const e of view.log) {
    if (e.at <= seen.at) continue;
    const text = e.text.replace(/\.$/, '');
    if (e.to) {
      mine.push(text);
      continue;
    }
    if (text.startsWith('Délai dépassé')) {
      if (myName.test(text)) mine.push('Ton délai est passé : Tanca a joué à ta place');
      continue;
    }
    if (e.player === me || NOISE.some((r) => r.test(text))) continue;
    if (myName.test(text)) mine.push(text);
    else if (e.player === undefined) island.push(text);
    else {
      const name = view.players[e.player].name;
      const act = text.startsWith(`${name} `) ? text.slice(name.length + 1) : text;
      const list = acts.get(e.player) ?? new Map<string, number>();
      list.set(act, (list.get(act) ?? 0) + 1);
      acts.set(e.player, list);
    }
  }
  const now = view.players[me].resources;
  const hand = seen.hand && now ? CARDS.map((card) => ({ card, n: (now[card] ?? 0) - (seen.hand![card] ?? 0) })).filter((x) => x.n) : [];
  const points = view.players.flatMap((p, player) => {
    const from = seen.points?.[player];
    return from !== undefined && from !== p.points ? [{ player, from, to: p.points }] : [];
  });
  const players = [...acts].map(([player, list]) => ({ player, acts: [...list].map(([t, n]) => (n > 1 ? `${t} (${n} fois)` : t)) }));
  if (!mine.length && !players.length && !island.length && !points.length) return null;
  return { at: seen.at, hand, points, mine, players, island };
}
