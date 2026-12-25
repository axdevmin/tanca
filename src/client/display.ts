// Affichage du plateau : complet, ou simple pour les téléphones qui peinent.

const CHOICE = 'tanca.affichage';
const SLOW = 'tanca.lent';

/** Sans choix du joueur, on suit ce qu'on a mesuré sur cet appareil. */
export function simpleDisplay(): boolean {
  const c = localStorage.getItem(CHOICE);
  if (c) return c === 'simple';
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return localStorage.getItem(SLOW) === '1' || (memory !== undefined && memory <= 2);
}

export const chooseDisplay = (simple: boolean) => localStorage.setItem(CHOICE, simple ? 'simple' : 'complet');

/** Le plateau rame. Rend vrai s'il faut passer en affichage simple ; un choix du joueur l'emporte. */
export function reportSlow(): boolean {
  if (localStorage.getItem(CHOICE)) return false;
  localStorage.setItem(SLOW, '1');
  return true;
}
