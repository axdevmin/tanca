// Conseils pendant la partie : un seul à la fois, au moment où il sert, et une seule fois par appareil.

import { handLimit, improveCost, canImprove, knightsOf } from '../../shared/ck';
import { demand, depot, CONVOY_LOAD } from '../../shared/crossing';
import { PLANT_COST, plantSpots, POWER_PRICE, SMOG_MAX } from '../../shared/energies';
import { costsOf, validShips } from '../../shared/engine';
import { SMOKE_MAX, TRACK_COST, trackOptions } from '../../shared/hanami';
import { CARDS, RESOURCES, TRACK_COMMODITY, type GameView, type ResMap } from '../../shared/types';
import type { ModeKey } from '../modes';

export interface Tip {
  id: string;
  text: string;
  /** Présentation du mode : propose d'ouvrir l'aide en images. */
  hello?: boolean;
}

const has = (hand: ResMap, cost: Partial<ResMap>) => CARDS.every((r) => (hand[r] ?? 0) >= (cost[r] ?? 0));

/** Les conseils qui conviennent à cet instant, du plus utile au moins utile. */
export function tipsFor(view: GameView, mode: ModeKey, name: string): Tip[] {
  const me = view.me;
  if (me === null || view.phase === 'ended') return [];
  const out: Tip[] = [{ id: `hello-${mode}`, text: `Première partie en mode ${name} ?`, hello: true }];
  const tip = (id: string, when: boolean, text: string) => void (when && out.push({ id, text }));
  if (view.current !== me) return out;
  if (view.phase === 'setup') {
    tip('setup', !view.space && view.setup?.need === 'settlement', 'Cherche un coin qui touche trois cases différentes. Les numéros proches de 6 et 8 sortent le plus souvent.');
    return out;
  }
  if (!view.rolled || view.pending || view.specialBuild) return out;

  const hand = view.players[me].resources;
  if (!hand) return out;
  const { hanami, energy, crossing, ck } = view;
  if (hanami) {
    tip('hanami-smoke', !hanami.ash && hanami.smoke === SMOKE_MAX - 1, 'Encore un 7 et le volcan entre en éruption : les cases autour s’arrêteront un moment.');
    tip('hanami-rail', !hanami.laid && has(hand, TRACK_COST) && trackOptions(view).length > 0, 'Tu peux poser un rail avec «\u00a0Construire\u00a0». Même un seul te fait gagner une ressource quand la gare ouvre.');
  }
  if (energy) {
    tip('energies-smog', energy.smog >= SMOG_MAX - 2, `Pollution : ${energy.smog} sur ${SMOG_MAX}. À ${SMOG_MAX}, la mer prend une case. Convertir une centrale à charbon la fait baisser.`);
    tip('energies-power', (energy.power[me] ?? 0) >= POWER_PRICE, `Tu as assez de courant : touche l’éclair pour échanger ${POWER_PRICE} courants contre la ressource de ton choix.`);
    tip('energies-plant', plantSpots(view, me).length > 0 && (has(hand, PLANT_COST.coal) || has(hand, PLANT_COST.clean)), 'Tu peux poser une centrale avec «\u00a0Construire\u00a0». Elle te donnera du courant à chaque tour.');
  }
  const convoy = crossing?.convoys[me];
  if (convoy) {
    const wanted = demand(view, me);
    tip('crossing-load', depot(view, me, convoy.at) && convoy.load.length < CONVOY_LOAD && RESOURCES.some((r) => hand[r] > 0 && wanted[r] > convoy.load.filter((l) => l === r).length), 'Ton convoi est à quai. Touche sa pastille, en haut à droite, pour le charger de ce que les bourgs attendent.');
  }
  if (ck) {
    tip('ck-barbarians', ck.barbarian >= 5 && hand.wheat > 0 && knightsOf(ck, me).some(([, k]) => !k.active), 'Les barbares sont tout près. Pour 1 blé, active un chevalier : endormi, il ne défend rien.');
    tip('ck-improve', (['science', 'trade', 'politics'] as const).some((t) => improveCost(view, me, t) > 0 && (hand[TRACK_COMMODITY[t]] ?? 0) >= improveCost(view, me, t) && !canImprove(view, me, t)), 'Papier, étoffe et pièces servent à améliorer tes villes. C’est dans «\u00a0Construire\u00a0».');
  }
  const costs = costsOf(view);
  tip('isles-ship', !!view.ships && has(hand, costs.ship) && validShips(view, me).length > 0, 'Tu peux mettre un navire à l’eau : une ligne de navires mène aux autres îles.');
  const cards = CARDS.reduce((n, r) => n + (hand[r] ?? 0), 0);
  const limit = handLimit(view, me);
  tip('hand', cards > limit, `Tu as ${cards} cartes. Si un 7 sort, tu en perdras la moitié : construis ou échange avant de finir ton tour.`);
  tip('trade', !view.space && RESOURCES.some((r) => hand[r] >= 4) && !has(hand, costs.settlement) && !has(hand, costs.city), 'Trop d’une même ressource ? «\u00a0Échanger\u00a0» la troque avec les joueurs ou avec la banque.');
  return out;
}

const KEY = 'tanca.conseils';
/** Liste des conseils déjà lus ; « off » : le joueur n'en veut plus. */
const read = () => localStorage.getItem(KEY) ?? '';
export const tipsOn = () => read() !== 'off';
export const seenTips = () => new Set(read().split(',').filter(Boolean));
export const markTip = (id: string) => void (tipsOn() && localStorage.setItem(KEY, [...seenTips().add(id)].join(',')));
/** Les remettre en route les remontre tous. */
export const setTips = (on: boolean) => localStorage.setItem(KEY, on ? '' : 'off');
