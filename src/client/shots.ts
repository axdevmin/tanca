/** Vue de chaque partie, gardée par l'appareil avec l'état qu'elle montre : le hall affiche l'île telle qu'elle est maintenant. */
const KEY = 'tanca.vue.';
const KEEP = 24;

interface Shot {
  at: number;
  url: string;
  /** `updatedAt` du salon au moment de la vue. */
  state?: number;
}

const read = (room: string): Shot | null => {
  try {
    return JSON.parse(localStorage.getItem(KEY + room) ?? 'null') as Shot | null;
  } catch {
    return null;
  }
};

export const boardShot = (room: string): string | null => read(room)?.url ?? null;
export const shotState = (room: string): number => read(room)?.state ?? 0;

export function keepShot(room: string, url: string, state: number) {
  try {
    localStorage.setItem(KEY + room, JSON.stringify({ at: Date.now(), url, state } satisfies Shot));
    const all = Object.keys(localStorage)
      .filter((k) => k.startsWith(KEY))
      .map((k) => [k, (JSON.parse(localStorage.getItem(k)!) as Shot).at] as const)
      .sort((a, b) => b[1] - a[1]);
    for (const [k] of all.slice(KEEP)) localStorage.removeItem(k);
  } catch {
    // Stockage plein ou refusé : le hall garde l'île générique.
  }
}
