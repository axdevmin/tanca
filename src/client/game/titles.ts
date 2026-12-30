// Ce qui rapporte des points à un joueur, en mots : volet des joueurs et classement final.

import { crossingPoints, townsOf } from '../../shared/crossing';
import { energyPoints } from '../../shared/energies';
import { hanamiPoints } from '../../shared/hanami';
import { TRACK_LABEL, TRACKS, type GameView } from '../../shared/types';

export interface Title {
  text: string;
  points: number;
}

const many = (n: number, one: string, more = `${one}s`) => `${n} ${n > 1 ? more : one}`;

export function homesOf(view: GameView, i: number): Title[] {
  const mine = Object.values(view.buildings).filter((b) => b.owner === i);
  const cities = mine.filter((b) => b.kind === 'city').length;
  const homes = mine.length - cities;
  const [home, city] = view.space ? ['base', 'station'] : ['colonie', 'ville'];
  return [
    { text: many(homes, home), points: homes },
    { text: many(cities, city), points: 2 * cities },
  ].filter((t) => t.points);
}

/** Tout ce qui s'ajoute aux constructions. Les cartes point d'un autre restent secrètes jusqu'à la fin. */
export function titlesOf(view: GameView, i: number): Title[] {
  const { space, hanami, energy, crossing, ck, longestRoad: road } = view;
  const out: Title[] = [];
  const add = (points: number, text: string) => void (points > 0 && out.push({ text, points }));

  if (road?.player === i) add(2, space ? `Grand explorateur, ${road.length} systèmes` : hanami ? `Maître du rail, ${road.length} tronçons` : `Route ${road.length}`);
  if (view.largestArmy?.player === i) add(2, space ? 'Escorte' : 'Armée');
  const islands = view.players[i].bonusIslands.length;
  add(islands * (view.config.islandBonus ?? 0), many(islands, 'nouvelle île', 'nouvelles îles'));
  if (ck) {
    for (const t of TRACKS) if (ck.metropolis[t] !== null && view.buildings[ck.metropolis[t]]?.owner === i) add(2, `Métropole ${TRACK_LABEL[t].toLowerCase()}`);
    if (ck.merchant?.player === i) add(1, 'Marchand');
    add(ck.defender[i] ?? 0, `Défenseur ×${ck.defender[i]}`);
  }
  if (crossing) {
    const towns = townsOf(view.board).filter((t) => crossing.delivered[t.id].includes(i)).length;
    add(crossingPoints({ crossing: { ...crossing, east: null } }, i), many(towns, 'bourg livré', 'bourgs livrés'));
    add(crossingPoints({ crossing: { ...crossing, delivered: {} } }, i), 'Bout du monde');
  }
  add(energyPoints(view, i), `Ciel clair, ${energy?.clear?.size} centrales`);
  const stations = hanamiPoints(view, i);
  add(stations, `Chef de ${many(stations, 'gare')}`);
  add(space?.medals[i] ?? 0, many(space?.medals[i] ?? 0, 'repaire de pirates', 'repaires de pirates'));
  const cards = (view.players[i].dev?.filter((d) => d.card === 'victory').length ?? 0) + (ck?.vpCards[i] ?? 0);
  add(cards, many(cards, 'carte point', 'cartes point'));
  return out;
}
